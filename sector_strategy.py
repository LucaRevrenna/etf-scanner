"""Tactical ETF research: sector proxies, bounded dynamic discovery, durable radar.

No orders or predictions. Prices are raw MiFID-II observations, not adjusted
returns. All candidate identities, observations and charts remain encrypted.
"""
import datetime as dt
import email.utils
import json
import math
import re
import statistics
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from sparcero_collect import (ROOT, DIR, REPORT, UTC, key, universe, report_load,
    load_archive, save_archive, collect, make_report, json_bytes)
from sparcero_probe import ProbeError, positive
from sparcero_quality import expected_sessions
from sparcero_feed import VENUE_START, ATTRIBUTION
from data_vault import seal, unseal
from shared import atomic

PLAN=ROOT/"archive/sparcero-sector-plan.sealed.json"
DASH=ROOT/"docs/booster-watch.sealed.json"
LIMIT=150
WATCH_DAYS=180
EXPLORATION=30
PLAN_VERSION=3
NEWS={
    "BCE":"https://www.ecb.europa.eu/rss/press.html",
    "Federal Reserve":"https://www.federalreserve.gov/feeds/press_monetary.xml",
}
# Name-based hypotheses are NOT issuer verification, UCITS verification or holdings.
ALIASES={
 "Difesa":r"defen[cs]|aero.?space",
 "Uranio":r"uranium|uran\.?\b|nuclear|nucle",
 "Semiconduttori":r"semicond|semicon|semic\.?\b|chipmakers",
 "Cybersecurity":r"cyber",
 "Intelligenza artificiale":r"artif(?:icial)?[. ]+intell|\bai\b",
 "Quantum computing":r"quantum",
 "Biotecnologie":r"bio[. ]?tech|biopharma|pharma breakthrough",
 "Energia pulita":r"clean[. ]+energ|renewab|solar|hydrogen",
 "Minatori oro":r"gold[. ]+min",
 "Minatori rame":r"copper[. ]+min",
 "Minatori argento":r"silver[. ]+min",
 "Terre rare":r"rare[. ]+earth|strategic[. ]+met",
 "Litio e batterie":r"lithium|battery|batteries",
 "Spazio":r"space innovat|space tech",
 "Robotica":r"robot|automat",
 "Infrastrutture digitali":r"data cent[er]+|digital infrastructure",
 "Cloud":r"cloud computing",
 "Infrastrutture":r"infrastructure",
 "Sanità":r"health[. ]?care|health[. ]?c\b",
 "Finanziari":r"financial|finan[. ]|banks",
 "Industriali":r"industr",
 "Energia":r"\benergy\b|oil and gas",
 "Acqua":r"water",
 "India":r"\bindia\b",
 "Taiwan":r"\btaiwan\b",
 "Giappone":r"japan",
 "Corea del Sud":r"\bkorea\b",
 "Brasile":r"brazil",
 "Messico":r"mexico",
 "USA small cap":r"russell 2000|us small cap|usa small cap",
 "Europa small cap":r"europe small cap",
 "Vietnam":r"vietnam",
}
EXCLUDED=re.compile(r"\b(?:leveraged|leverage|inverse|short|daily [2345]x|[2345]x|china|china a|etn|etc|certificate|bond|treasury|money market)\b",re.I)
def theme(row):
    cat=row.get("category") or ""
    if row.get("listing_mic")=="ETFP":
        if cat in {"Azionario globale","Monetario","Obbligazionario"}:
            return None,"reference_only"
        if cat=="Energia / uranio":return "Uranio","catalogue"
        if cat=="Tecnologia / Nasdaq":return "Tecnologia / Nasdaq","catalogue"
        return cat.split(": ",1)[-1],"catalogue"
    name=row.get("name","")
    if row.get("product_type")!="ETF" or "RENTEN" in row.get("source_group","").upper() or EXCLUDED.search(name):
        return None,"unclassified"
    for label,pat in ALIASES.items():
        if re.search(pat,name,re.I):return label,"name_hypothesis"
    return None,"unclassified"

def technical(record, expected):
    """Short observation metrics, not predictions. Require complete recent raw bars."""
    if not record:return None
    bars=record.get("raw_ohlcv") or []
    q=record.get("quality") or {}
    if (len(bars)<61 or not expected or bars[-1]["date"]!=expected[-1]
        or [b["date"] for b in bars[-61:]]!=expected[-61:]
        or q.get("large_raw_moves",0)>0
        or any(b["v"]<=0 for b in bars[-61:])):
        return None
    v=[b["c"] for b in bars[-61:]]
    ret=lambda n:100*(v[-1]/v[-1-n]-1)
    sma=statistics.mean(v[-20:])
    prev_sma=statistics.mean(v[-25:-5])
    acceleration=ret(20)-100*(v[-21]/v[-41]-1)
    base_vol=statistics.mean(b["v"] for b in bars[-25:-5])
    rvol=statistics.mean(b["v"] for b in bars[-5:])/base_vol if base_vol else None
    drawdown=100*(v[-1]/max(v)-1)
    vol=statistics.stdev(math.log(b/a) for a,b in zip(v,v[1:]))*math.sqrt(252)*100
    turnover=statistics.median(b["v"]*b["c"] for b in bars[-20:])
    spikes=[]
    for end in range(max(1,len(bars)-44),len(bars)):
        best=None
        for start in range(max(0,end-5),end):
            x=100*(bars[end]["c"]/bars[start]["c"]-1)
            if x>=10 and (best is None or x>best["change"]):
                best={"from":bars[start]["date"],"to":bars[end]["date"],"change":round(x,2)}
        if best:spikes.append(best)
    best_spike=max(spikes,key=lambda x:x["change"],default=None)
    # A prior 30/60-day loss and stabilization may qualify without past outperformance.
    r30=ret(21);r60=ret(42)
    hype=ret(5)>1 and acceleration>2 and v[-1]>sma and v[-1]/sma<1.18 and rvol>=1.15
    recovery=(r30<=-12 or r60<=-18) and ret(5)>0 and v[-6]<=prev_sma and v[-1]>sma
    return {"date":bars[-1]["date"],"r5":round(ret(5),2),"r20":round(ret(20),2),"r60":round(ret(60),2),
            "r30d_proxy":round(r30,2),"r60d_proxy":round(r60,2),"acc":round(acceleration,2),
            "rvol":round(rvol,2),"drawdown":round(drawdown,2),"volatility":round(vol,2),
            "turnover":round(turnover,2),"hype":hype,"recovery":recovery,
            "spike":best_spike,"overextended":v[-1]/sma>=1.18}

def session_dates(cutoff, calendar):
    return {mic:[str(d) for d in calendar(mic,str(start),cutoff)] for mic,start in VENUE_START.items()}

def sectors(meta, funds, sessions):
    grouped={}
    for k,row in meta.items():
        if row["listing"].mic!="XMIL" or not row["theme"]:continue
        m=technical(funds.get(k),sessions["XMIL"])
        if m:grouped.setdefault(row["theme"],[]).append(m)
    result=[]
    for name,ms in grouped.items():
        med=lambda f:round(statistics.median(x[f] for x in ms),2)
        result.append({"name":name,"count":len(ms),"r5":med("r5"),"r20":med("r20"),
            "acc":med("acc"),"recoveries":sum(x["recovery"] for x in ms),
            "hype":sum(x["hype"] for x in ms)})
    return sorted(result,key=lambda r:(r["recoveries"]+r["hype"],r["acc"],r["r5"]),reverse=True)

def latest_moves(api, candidates, sessions, delay=time.sleep):
    """Lightweight delayed quote screen only. Match MIC/ISIN/EUR and completed sessions."""
    moves={}
    for i in range(0,len(candidates),100):
        batch=candidates[i:i+100]
        data=api.request("last-prices-pc",{"pairs":",".join(key(x) for x in batch)})
        if not isinstance(data,dict):raise ProbeError("Unexpected quote schema")
        for x in batch:
            dates=sessions[x.mic]
            if len(dates)<2:continue
            try:
                r=data[x.isin][x.mic]["EUR"]
                if not all(positive(r.get(p)) for p in ("p","t")):continue
                date=lambda t:dt.datetime.fromtimestamp(t,UTC).date().isoformat()
                if date(r["t"])!=dates[-1]:continue
                # On a holiday the prior close may refer to the SAME completed day.
                # This proves recent coverage, not a daily return.
                moves[key(x)]=None
                if positive(r.get("pcp")) and positive(r.get("pcpt")) and date(r["pcpt"])==dates[-2]:
                    change=100*(r["p"]/r["pcp"]-1)
                    if math.isfinite(change) and abs(change)<20:moves[key(x)]=round(change,2)
            except (KeyError,TypeError,AttributeError,ValueError,OverflowError,OSError):continue
        delay(.55)
    return moves

def metadata(config):
    by={(r["listing_mic"],r["isin"]):r for r in config["universe"]}
    out={}
    for x in universe(config):
        r=by[("ETFP" if x.mic=="XMIL" else "XETR",x.isin)]
        label,quality=theme(r)
        out[key(x)]={"listing":x,"name":r["name"],"theme":label,"classification":quality}
    return out

def make_plan(meta, funds, watch, sessions, moves, cutoff, limit=LIMIT, attempts=None):
    """Keep live radar first; remaining slots are diversified thematic research."""
    s=sectors(meta,funds,sessions)
    sector_rank={v["name"]:len(s)-i for i,v in enumerate(s)}
    core=[k for k,r in meta.items() if r["listing"].mic=="XMIL"]
    # Preserve watch candidates even when they lose momentum; no silent replacement.
    pinned=[k for k in watch if k in meta and meta[k]["listing"].mic=="XETR"
            and not watch[k].get("archived") and meta[k]["theme"]]
    pinned=sorted(pinned,key=lambda k:watch[k]["first_observed_at"])
    dynamic=pinned[:limit]
    ranks={};explore={};attempts=attempts or {}
    for k,r in meta.items():
        if r["listing"].mic!="XETR" or not r["theme"] or k in dynamic:continue
        m=technical(funds.get(k),sessions["XETR"])
        if k not in moves and m is None:
            # Small rotating sample from relevant themes only, even without quotes.
            # No score/return inferred from missing data.
            explore.setdefault(r["theme"],[]).append((attempts.get(k,{}).get("at",""),k))
            continue
        # Ranking is triage, neither probability nor requirement for past outperformance.
        score=(10 if m and (m["hype"] or m["recovery"]) else 0)+abs(moves.get(k) or 0)*2
        score+=min(8,sector_rank.get(r["theme"],0)*.25)
        ranks.setdefault(r["theme"],[]).append((score,k))
    for group in ranks.values():group.sort(key=lambda t:(-t[0],t[1]))
    for group in explore.values():group.sort()
    # Reserve exploration budget when available, preserving pinned observations.
    reserve=min(EXPLORATION,max(0,limit-len(dynamic))) if explore else 0
    while len(dynamic)<limit-reserve and any(ranks.values()):
        ordered=sorted((g for g in ranks if ranks[g]),key=lambda g:(-ranks[g][0][0],g))
        for g in ordered:
            if len(dynamic)>=limit-reserve:break
            dynamic.append(ranks[g].pop(0)[1])
    sampled=0
    while len(dynamic)<limit and sampled<reserve and any(explore.values()):
        ordered=sorted((g for g in explore if explore[g]),key=lambda g:(-sector_rank.get(g,0),explore[g][0][0],g))
        for g in ordered:
            if len(dynamic)>=limit or sampled>=reserve:break
            dynamic.append(explore[g].pop(0)[1]);sampled+=1
    while len(dynamic)<limit and any(ranks.values()):
        ordered=sorted((g for g in ranks if ranks[g]),key=lambda g:(-ranks[g][0][0],g))
        for g in ordered:
            if len(dynamic)>=limit:break
            dynamic.append(ranks[g].pop(0)[1])
    return {"version":PLAN_VERSION,"cutoff":str(cutoff),"reference":core,"dynamic":dynamic,
            "probed":sum(v is not None for v in moves.values()),"quote_recent":len(moves),"exploratory":sampled}
def safe_load(path,phrase):
    if not path.exists():return {"project":"etf-scanner","schema":1,"kind":"sparcero-sector-plan","funds":[],"attempts":[],"watch":{},"plan":None}
    d=unseal(json.loads(path.read_text()),phrase)
    if d.get("kind")!="sparcero-sector-plan" or not isinstance(d.get("watch"),dict):
        raise ValueError("Invalid sector checkpoint")
    return d

def secure_write(path,data,phrase):
    envelope=seal(data,phrase)
    if unseal(envelope,phrase)!=data:raise ValueError("Sector archive roundtrip")
    atomic(path,json_bytes(envelope))

def news_feed(now, fetch=None):
    """Official RSS only: headline, original link and publication time; no text scraping.
    Macro context is not mapped automatically to an ETF or included in a signal.
    """
    result=[];statuses={}
    for source,url in NEWS.items():
        try:
            if fetch:
                raw=fetch(url)
            else:
                req=urllib.request.Request(url,headers={"User-Agent":"ETF-Scanner research/2.1","Accept":"application/rss+xml,application/xml,text/xml"})
                with urllib.request.urlopen(req,timeout=12) as res:
                    if urllib.parse.urlsplit(res.geturl()).hostname!=urllib.parse.urlsplit(url).hostname:raise ValueError()
                    raw=res.read(1000001)
            if len(raw)>1000000 or b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():raise ValueError()
            root=ET.fromstring(raw);count=0
            local=lambda tag:tag.split("}")[-1]
            for item in [x for x in root.iter() if local(x.tag) in ("item","entry")][:30]:
                try:
                    children={local(c.tag):c for c in item}
                    title=("".join(children["title"].itertext())).strip()[:180]
                    link_el=children["link"];link=(link_el.get("href") or link_el.text or "").strip()
                    link=urllib.parse.urljoin(url,link)
                    date_text=next((children[k].text for k in ("pubDate","date","published","updated") if k in children),None)
                    if not date_text:continue
                    try:date=email.utils.parsedate_to_datetime(date_text)
                    except (ValueError,TypeError):date=dt.datetime.fromisoformat(date_text.replace("Z","+00:00"))
                    if date.tzinfo is None:continue
                    date=date.astimezone(UTC)
                    u=urllib.parse.urlsplit(link)
                    if not title or u.scheme!="https" or u.hostname!=urllib.parse.urlsplit(url).hostname or date>now or date<now-dt.timedelta(days=30):continue
                    result.append({"source":source,"title":title,"url":link,"published_at":date.isoformat()});count+=1
                except (KeyError,AttributeError,TypeError,ValueError,OverflowError):continue
            statuses[source]={"state":"ok","count":count}
        except Exception:
            statuses[source]={"state":"unavailable","count":0}
    result.sort(key=lambda r:r["published_at"],reverse=True)
    return {"items":result[:12],"status":statuses,"checked_at":now.isoformat()}

def guard_for(exc,now):
    seconds=max(21600,int(getattr(exc,"retry_after",0) or 0))
    if getattr(exc,"status",None) in (401,403,410):seconds=max(seconds,86400)
    return {"resume_after":(now+dt.timedelta(seconds=seconds)).isoformat(),
            "reason":"provider_http_"+str(exc.status) if getattr(exc,"status",None) else "provider_or_network"}

def advance_watch(meta, funds, watch, plan, sessions, now, benchmark_key):
    active=set(plan["reference"]+plan["dynamic"])
    bm=funds.get(benchmark_key) or {}
    reference={r["date"]:r["c"] for r in bm.get("raw_ohlcv",[])}
    for k,w in watch.items():
        if now.date()>dt.date.fromisoformat(w["first_observed_at"][:10])+dt.timedelta(days=WATCH_DAYS):
            w["archived"]=True;w["archive_reason"]="Orizzonte di ricerca terminato"
        elif k not in meta or not meta[k]["theme"]:
            w["archived"]=True;w["archive_reason"]="Listing o tema non più in catalogo"
    for k in active:
        r=meta[k]
        if not r["theme"]:continue
        f=funds.get(k)
        m=technical(f,sessions[r["listing"].mic])
        w=watch.get(k)
        if w and w.get("archived"):continue
        if not w and m and m["turnover"]>=50000 and (m["hype"] or m["recovery"] or m["r5"]>=5):
            if sum(not x.get("archived") and x.get("mic")=="XETR" for x in watch.values())>=LIMIT-EXPLORATION and r["listing"].mic=="XETR":continue
            w={"first_observed_at":now.isoformat(),"reference_session":m["date"],
                "name":r["name"],"mic":r["listing"].mic,"archived":False,"points":[]}
            watch[k]=w
        if not w or not m:continue
        price=f["raw_ohlcv"][-1]["c"]
        # Never backdate a signal or rebuild an old observed point from revised prices.
        if not w["points"] or m["date"]>w["points"][-1]["date"]:
            w["points"].append({"date":m["date"],"observed_at":now.isoformat(),"close":price,
                               "benchmark":reference.get(m["date"])})
    return watch

def portfolio_closes(record):
    """Bounded raw EUR closes, only inside the sealed radar. No extra API calls."""
    return [{"date": row["date"], "price": row["c"]} for row in (record or {}).get("raw_ohlcv", [])[-250:]]

def dashboard(meta,funds,watch,plan,sessions,now,news,benchmark_key,guard):
    rows=[]
    for k in plan["reference"]+plan["dynamic"]:
        if k not in meta:continue
        r=meta[k];x=r["listing"];f=funds.get(k);w=watch.get(k);m=technical(f,sessions[x.mic])
        if not r["theme"]:continue
        points=w.get("points",[]) if w else []
        # Render only confirmed raw period observations; never estimate missing points.
        chart=[]
        if points:
            start=points[0]["close"];bm=points[0].get("benchmark")
            chart=[{"date":p["date"],"r":round(100*(p["close"]/start-1),2),
                    "swda":round(100*(p["benchmark"]/bm-1),2) if bm and p.get("benchmark") else None} for p in points]
        state="Dati da verificare" if m is None else "Recupero tecnico" if m["recovery"] else "Momentum tecnico" if m["hype"] else "Rialzo rapido" if m["r5"]>=5 else "In osservazione"
        if w and w.get("archived"):state="Osservazione conclusa"
        if guard:state="Provider in pausa"
        latest=f["raw_ohlcv"][-1] if f and f.get("raw_ohlcv") else None
        rows.append({"id":k,"symbol":x.symbol,"isin":x.isin,"mic":x.mic,"name":r["name"],
            "theme":r["theme"],"currency":"EUR","classification":r["classification"],"state":state,"metrics":m,
            "portfolio_closes":portfolio_closes(f),
            "latest":latest["date"] if latest else None,"close":latest["c"] if latest else None,
            "first_observed_at":w.get("first_observed_at") if w else None,"reference_session":w.get("reference_session") if w else None,
            "archived":bool(w and w.get("archived")),"chart":chart,"reference_close":points[0]["close"] if points else None,"probabilities":None,
            "entry":None,"exit":{"state":"Non validata","targets":[30,40,50],"trailing_example":10},
            "quality":f.get("quality") if f else None})
    rows.sort(key=lambda r:(not bool(r["first_observed_at"] and not r["archived"]),
                           not bool(r["metrics"] and (r["metrics"]["hype"] or r["metrics"]["recovery"])),
                           -(r["metrics"] or {}).get("acc",0),r["symbol"]))
    bm=technical(funds.get(benchmark_key),sessions["XMIL"])
    market={"phase":"Accelerazione tecnica" if bm and bm["r20"]>0 and bm["acc"]>0 else "Tentativo di recupero" if bm and bm["r20"]<0 and bm["r5"]>0 else "Debolezza tecnica" if bm and bm["r20"]<0 else "Trend non accelerato" if bm else "Non disponibile","benchmark":bm,"macro_cycle_verified":False}
    return {"schema":1,"project":"etf-scanner","kind":"booster-sector-watch","funds":rows,"attempts":[],
            "updated_at":now.isoformat(),"cutoff":plan["cutoff"],"operational":False,
            "attribution":ATTRIBUTION,"price_adjustment":"unadjusted","market":market,
            "portfolio_benchmark":{"symbol":"SWDA.MI","currency":"EUR","closes":portfolio_closes(funds.get(benchmark_key))},
            "sectors":sectors(meta,funds,sessions),"news":news,
            "archived_count":sum(w.get("archived",False) for w in watch.values()),
            "archived_watch":[{"id":k,"name":w["name"],"first_observed_at":w["first_observed_at"],"reason":w.get("archive_reason",""),"points_count":len(w.get("points",[]))} for k,w in watch.items() if w.get("archived")],
            "active_watch":sum(not w.get("archived") for w in watch.values()),
            "source_quality":"research_only"}

def run_sector(phrase,api,config,catalogue,now,policy,directory=DIR,report_path=REPORT,
               plan_path=PLAN,dash_path=DASH,calendar=expected_sessions,delay=time.sleep,news_fetch=None):
    previous=report_load(report_path)
    until=(previous.get("provider_guard") or {}).get("resume_after")
    if until and dt.datetime.fromisoformat(until)>now:return None
    funds,attempts=load_archive(directory,phrase)
    if previous.get("archive_active") and previous.get("stored_histories",0)+previous.get("archived_inactive_histories",0)>len(funds):raise ValueError("Missing shards")
    if previous.get("archive_active") and previous.get("attempted_distinct",0)>len(attempts):raise ValueError("Missing attempts")
    if previous.get("strategy")=="sector_dynamic" and not plan_path.exists():raise ValueError("Missing sector checkpoint")
    state=safe_load(plan_path,phrase);watch=state["watch"];plan=state.get("plan")
    cutoff=now.date()-dt.timedelta(days=1);sessions=session_dates(cutoff,calendar)
    meta=metadata(config);all_listings=[r["listing"] for r in meta.values()]
    bench=next(k for k,r in meta.items() if r["listing"].symbol==config["benchmark"])
    guard=None
    # Fixed shortlist per cutoff. No repeated broad quote sweep within a day.
    replanned=not plan or plan.get("cutoff")!=str(cutoff) or plan.get("version")!=PLAN_VERSION
    if replanned:
        candidates=[r["listing"] for r in meta.values() if r["listing"].mic=="XETR" and r["theme"]]
        try:moves=latest_moves(api,candidates,sessions,delay)
        except ProbeError as exc:
            guard=guard_for(exc,now);moves={}
        plan=make_plan(meta,funds,watch,sessions,moves,cutoff,policy["dynamic_limit"],attempts)
        state["plan"]=plan
        state["news"]=news_feed(now,news_fetch)
    # Catalogue changes during the day are isolated; do not add unplanned identities.
    chosen=[k for k in plan["reference"]+plan["dynamic"] if k in meta]
    def needs(k):
        a=attempts.get(k,{})
        if a.get("cutoff")==str(cutoff):return False
        return True
    targets=[k for k in chosen if needs(k)]
    limit=policy["batch_target"]
    last=previous.get("last_batch") or {}
    if (last.get("completed",0)>=20 and last.get("empty",0)/last["completed"]>=.9) or last.get("deferred",0)>=10:limit=min(limit,20)
    batch=[meta[k]["listing"] for k in targets[:limit]] if not guard else []
    if not batch and not guard and not replanned and previous.get("strategy")=="sector_dynamic" and previous.get("cutoff")==str(cutoff) and previous.get("provider_guard") is None:
        return None
    changes,stats,g=collect(api,batch,funds,attempts,cutoff,now,calendar,delay)
    guard=guard or g
    # If lightweight screening failed, invalidate the plan so it is retried after cooldown.
    if guard and not batch:state["plan"]=None
    advance_watch(meta,funds,watch,plan,sessions,now,bench)
    dash=dashboard(meta,funds,watch,plan,sessions,now,state.get("news",{}),bench,guard)
    report=make_report(all_listings,funds,attempts,stats,guard,cutoff,now,previous,catalogue)
    report.update({"strategy":"sector_dynamic","reference_count":len(plan["reference"]),
        "dynamic_count":len(plan["dynamic"]),"light_quote_matches":plan["probed"],
        "quote_recent":plan["quote_recent"],"exploratory_count":plan["exploratory"],
        "eligible_theme_count":sum(r["listing"].mic=="XETR" and bool(r["theme"]) for r in meta.values()),
        "daily_target":len(chosen),"daily_attempted":sum(attempts.get(k,{}).get("cutoff")==str(cutoff) for k in chosen),
        "daily_stored":sum(k in funds and funds[k].get("cutoff")==str(cutoff) for k in chosen),
        "active_watch":dash["active_watch"],"archived_watch":dash["archived_count"],
        "sectors_with_data":len(dash["sectors"]),"news_sources":state.get("news",{}).get("status",{}),
        "watch_available":True,"watch_updated_at":dash["updated_at"],"batch_target":limit})
    save_archive(directory,phrase,funds,attempts,changes)
    secure_write(plan_path,state,phrase)
    secure_write(dash_path,dash,phrase)
    atomic(report_path,json_bytes(report))
    return report
