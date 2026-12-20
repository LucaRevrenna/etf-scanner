"""Daily, independent ETF market ingestion. Never sends orders or stores holdings."""
import argparse, datetime as dt, gzip, hashlib, json, math, re, sys
from pathlib import Path
from shared import atomic, request, ProviderError

ROOT = Path(__file__).resolve().parent
MARKET = ROOT / "docs" / "market.json"
SYMBOL = re.compile(r"^[A-Z0-9][A-Z0-9.=-]{0,29}$")
ISIN = re.compile(r"^[A-Z]{2}[A-Z0-9]{9}[0-9]$")
CALENDARS = {"MIL":"XMIL","GER":"XETR","PAR":"XPAR","AMS":"XAMS","LSE":"XLON","EBS":"XSWX","SWX":"XSWX","MCE":"XMAD"}

def valid_isin(s):
    if not isinstance(s,str) or not ISIN.fullmatch(s): return False
    digits = "".join(str(ord(x)-55) if x.isalpha() else x for x in s)
    return sum(int(x)*2-9 if i%2 and int(x)*2>9 else int(x)*2 if i%2 else int(x) for i,x in enumerate(reversed(digits)))%10==0

def safe_symbol(s):
    s=s.strip().upper()
    if not SYMBOL.fullmatch(s): raise ValueError("Ticker non valido")
    return s

def initial():
    return {"schema":1,"project":"etf-scanner","updated_at":None,"benchmark":"SWDA.MI","funds":[],"attempts":[]}

def read_market(path=MARKET):
    if not path.exists(): return initial()
    data=json.loads(path.read_text())
    if data.get("schema")!=1 or data.get("project")!="etf-scanner" or not isinstance(data.get("funds"),list): raise ValueError("Archivio non ETF SCANNER")
    return data

def save_snapshot(data,path=MARKET,archive_dir=ROOT/"archive"):
    raw=json.dumps(data,ensure_ascii=False,allow_nan=False,sort_keys=True,separators=(",",":")).encode()
    if path.exists():
        prev=path.read_bytes()
        digest=hashlib.sha256(prev).hexdigest()
        dest=archive_dir/f"{digest}.json.gz"
        if not dest.exists(): atomic(dest,gzip.compress(prev,mtime=0))
    atomic(path,raw)

def clean_price_bars(df):
    """Reject malformed OHLCV; tolerate only tiny floating-point/tick rounding."""
    valid=[]; rejected=[]
    for stamp,r in df.iterrows():
        try:
            o,c,a,h,l,v=[float(r[k]) for k in ("Open","Close","Adj Close","High","Low","Volume")]
            reason=None
            if not all(math.isfinite(x) for x in (o,c,a,h,l,v)): reason="non-finito"
            elif min(o,c,a,h,l)<=0 or v<0: reason="non-positivo"
            else:
                tolerance=max(1e-6,max(o,c)*0.0001)
                if l>min(o,c)+tolerance or h<max(o,c)-tolerance or l>h+tolerance:
                    reason="incoerenza-OHLC"
            if reason:
                rejected.append((str(stamp.date()),reason))
                valid.append(False)
            else: valid.append(True)
        except (ValueError,TypeError,KeyError):
            rejected.append((str(stamp.date()),"campo-assente"))
            valid.append(False)
    if rejected:
        print("Barre escluse",len(rejected),"su",len(df),"; ultime",rejected[-6:],flush=True)
    return df[valid].copy(),rejected

def check_coverage(df,cal,expected):
    """Compare local session labels, not Timestamp timezone/dtype; never fill gaps."""
    expected_day=expected.date()
    days=[stamp.date() for stamp in df.index]
    df=df[[day<=expected_day for day in days]].copy()
    if df.empty: raise ValueError("Storico vuoto")
    days=[stamp.date() for stamp in df.index]
    if days[-1]!=expected_day: raise ValueError("Ultima seduta attesa mancante: "+str(expected_day))
    if any(a>=b for a,b in zip(days,days[1:])): raise ValueError("Date duplicate o fuori ordine")
    if len(days)<220: raise ValueError("Meno di 220 sedute storiche")
    # Canonical exchange-local dates avoid timezone/dtype comparison mismatches.
    sessions=[stamp.date() for stamp in cal.sessions_in_range(str(days[0]),str(days[-1]))]
    session_set=set(sessions); observed=set(days)
    if len(sessions)<220: raise ValueError("Calendario storico insufficiente")
    extra=sorted(observed-session_set)
    # Retain only the trailing, usable history after a material historical gap.
    # This never adds missing rows, and makes a shortened backtest range explicit.
    original_start=days[0]
    cut=None; run=0
    for d in sessions:
        if d not in observed:
            run+=1
        else:
            if run>3: cut=d
            run=0
    if cut is not None:
        df=df[[d>=cut for d in days]].copy()
        days=[d for d in days if d>=cut]
        if len(days)<220: raise ValueError("Ultimo tratto dopo interruzione lunga insufficiente: "+str(cut))
        sessions=[d for d in sessions if d>=cut]
        session_set=set(sessions); observed=set(days)
        extra=sorted(observed-session_set)
    missing=[d for d in sessions if d not in observed]
    recent=sessions[-252:]
    missing_recent=[d for d in recent if d not in observed]
    missing_20=[d for d in sessions[-20:] if d not in observed]
    missing_5=[d for d in sessions[-5:] if d not in observed]
    longest=run=0
    for d in sessions:
        run=run+1 if d not in observed else 0
        longest=max(longest,run)
    # Calendar/feed differences can create isolated gaps, e.g. historical holidays.
    # Require high coverage, no missing observations in the last five expected sessions,
    # and reject long gaps rather than fabricating daily prices.
    summary=f"assenti {len(missing)}/{len(sessions)}; ultime 252: {len(missing_recent)}; ultime 20: {len(missing_20)}; sequenza max: {longest}"
    if missing_5 or len(missing_20)>1 or len(missing_recent)>5 or len(missing)/len(sessions)>0.03 or longest>3:
        raise ValueError("Copertura insufficiente: "+summary+"; ultimi assenti "+",".join(map(str,missing[-4:])))
    # Out-of-calendar OHLCV rows are not silently treated as valid trading sessions.
    # Permit calendar differences only when isolated and outside the last five labels.
    if extra and (len(extra)/len(sessions)>0.02 or any(d>=sessions[-5] for d in extra)):
        raise ValueError("Date fuori calendario: "+",".join(map(str,extra[-4:])))
    quality={"expected_sessions":len(sessions),"observed_sessions":len(observed&session_set),
             "missing_sessions":len(missing),"missing_recent_252":len(missing_recent),
             "missing_recent_20":len(missing_20),"longest_gap":longest,
             "coverage_pct":round(100*len(observed&session_set)/len(sessions),2),
             "calendar_extra_sessions":len(extra),"recent_missing_dates":[str(d) for d in missing_recent],
             "expected_date":str(expected_day),"original_start":str(original_start),
             "usable_start":str(days[0]),"truncated_for_gap":cut is not None}
    print("Copertura",summary,"date extra",len(extra),flush=True)
    return df,quality

def collect(symbol,category,now):
    import pandas as pd
    import exchange_calendars as xc
    import yfinance as yf
    ticker=yf.Ticker(symbol)
    info=request("metadata",ticker.get_info)
    quote_type=info.get("quoteType")
    if quote_type!="ETF": raise ValueError("Tipologia non confermata ETF: "+str(quote_type))
    currency=info.get("currency")
    if currency!="EUR": raise ValueError("Quotazione non EUR, conversione non implementata")
    exchange=info.get("exchange")
    if exchange not in CALENDARS: raise ValueError("Borsa non supportata")
    cal=xc.get_calendar(CALENDARS[exchange])
    expected=cal.date_to_session(now.tz_convert(cal.tz).date(),direction="previous")
    if cal.session_close(expected)>now: expected=cal.previous_session(expected)
    # Raw transaction prices and dividend/split adjusted analytical series.
    df=request("history",lambda:ticker.history(period="10y",interval="1d",auto_adjust=False,actions=True,timeout=18))
    # Record the exact missing field and try an independent short-window response.
    fields=["Open","High","Low","Close","Adj Close","Volume","Dividends","Stock Splits"]
    def last_row(frame):
        return [(str(stamp.date()), {k:(float(r[k]) if k in r and math.isfinite(float(r[k])) else None) for k in fields}) for stamp,r in frame.tail(2).iterrows()]
    print(symbol,"latest long history",last_row(df),flush=True)
    test,_=clean_price_bars(df.tail(1))
    if test.empty:
        try:
            short=request("history",lambda:ticker.history(period="1mo",interval="1d",auto_adjust=False,actions=True,timeout=18))
            print(symbol,"latest short history",last_row(short),flush=True)
            test_short,_=clean_price_bars(short.tail(1))
            if not test_short.empty and short.index[-1].date()==df.index[-1].date():
                # Accept the short-window row only when preceding adjusted/raw values agree.
                prior_short=short.iloc[-2]; prior_long=df.iloc[-2]
                if all(math.isclose(float(prior_short[k]),float(prior_long[k]),rel_tol=.001) for k in ("Close","Adj Close")):
                    df.loc[df.index[-1],short.columns.intersection(df.columns)]=short.iloc[-1][short.columns.intersection(df.columns)].values
        except Exception as exc:
            print(symbol,"short-window diagnostic",type(exc).__name__,flush=True)
    df,rejected=clean_price_bars(df)
    if df.empty: raise ValueError("Nessuna barra di prezzo valida")
    # Keep available past history for research without treating it as today's feed.
    df=df[[stamp.date()<=expected.date() for stamp in df.index]].copy()
    if df.empty: raise ValueError("Nessuna seduta valida conclusa")
    last_valid=cal.date_to_session(df.index[-1].date(),direction="none")
    stale=last_valid.date()!=expected.date()
    df,quality=check_coverage(df,cal,last_valid if stale else expected)
    quality["latest_expected_session"]=str(expected.date())
    quality["latest_available_session"]=str(last_valid.date())
    quality["rejected_price_bars"]=len(rejected)
    quality["recent_rejected_dates"]=[d for d,reason in rejected[-10:]]
    rows=[]
    for stamp,r in df.iterrows():
        o,c,a,v=[float(r[k]) for k in ("Open","Close","Adj Close","Volume")]
        rows.append([stamp.date().isoformat(),round(o,6),round(c,6),round(a,6),round(v)])
    isin=info.get("isin") or ""
    if not valid_isin(isin):
        try: isin=request("isin",ticker.get_isin)
        except Exception: isin=""
    isin=isin if valid_isin(isin) else None
    ter=info.get("annualReportExpenseRatio")
    aum=info.get("totalAssets")
    safe_num=lambda x: float(x) if isinstance(x,(int,float)) and math.isfinite(x) and x>=0 else None
    return {"symbol":symbol,"name":str(info.get("longName") or info.get("shortName") or symbol),"category":category,"isin":isin,"quote_type":quote_type,"currency":currency,"exchange":exchange,"aum":safe_num(aum),"ter":safe_num(ter),"verified_at":now.isoformat(),"source":"Yahoo Finance","status":"stale" if stale else "ok","retail_ucits":"non verificato","quality":quality,"bars":rows}

def scan(config,additional=(),collector=collect,now=None,path=MARKET,archive_dir=ROOT/"archive"):
    import pandas as pd
    now=now if now is not None else pd.Timestamp.now(tz="UTC")
    old=read_market(path)
    funds={x["symbol"]:x for x in old["funds"]}
    attempts=[]
    universe={safe_symbol(x["symbol"]):str(x.get("category") or "Non classificato") for x in config["universe"]}
    benchmark=safe_symbol(config["benchmark"])
    universe.setdefault(benchmark,"Benchmark")
    for symbol,category in old.get("requested_symbols",{}).items():
        universe.setdefault(safe_symbol(symbol),str(category))
    for s in additional: universe.setdefault(safe_symbol(s),"Da classificare")
    for symbol,category in universe.items():
        try:
            item=collector(symbol,category,now)
            if item.get("symbol")!=symbol or not item.get("bars"): raise ValueError("Risposta incoerente")
            status=item.get("status")
            if status not in ("ok","stale"): raise ValueError("Stato dati non valido")
            if status=="ok" or symbol not in funds or item["bars"][-1][0]>=funds[symbol]["bars"][-1][0]:
                funds[symbol]=item
            else:
                funds[symbol]={**funds[symbol],"status":"stale"}
            attempt={"symbol":symbol,"status":status,"quality":item.get("quality")}
            if status=="stale": attempt["reason"]="Chiusura della seduta attesa assente o non valida; storico disponibile solo per ricerca"
            attempts.append(attempt)
        except (ValueError,ProviderError,KeyError,TypeError,IndexError) as exc:
            if symbol in funds: funds[symbol]={**funds[symbol],"status":"stale"}
            attempts.append({"symbol":symbol,"status":"error","reason":str(exc)[:180]})
        except Exception as exc:
            if symbol in funds: funds[symbol]={**funds[symbol],"status":"stale"}
            attempts.append({"symbol":symbol,"status":"error","reason":type(exc).__name__})
    result={"schema":1,"project":"etf-scanner","updated_at":now.isoformat(),"benchmark":benchmark,"requested_symbols":universe,"funds":[funds[s] for s in universe if s in funds],"attempts":attempts}
    save_snapshot(result,path,archive_dir)
    print(f"ETF: {sum(a['status']=='ok' for a in attempts)}/{len(attempts)} dati aggiornati")
    for a in attempts:
        f=funds.get(a["symbol"])
        print("ETF_RESULT",json.dumps({"symbol":a["symbol"],"status":a["status"],"reason":a.get("reason"),
             "bars":len(f["bars"]) if f else 0,"last_date":f["bars"][-1][0] if f else None,
             "quality":a.get("quality")},ensure_ascii=False),flush=True)
    return result

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--config",default=str(ROOT/"config"/"universe.json"))
    parser.add_argument("--tickers",default="")
    args=parser.parse_args()
    cfg=json.loads(Path(args.config).read_text())
    tickers=[safe_symbol(s) for s in args.tickers.split(",") if s.strip()]
    if len(tickers)>40: parser.error("Massimo 40 ticker aggiuntivi")
    scan(cfg,tickers)

if __name__=="__main__": main()
