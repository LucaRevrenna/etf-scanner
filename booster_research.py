"""Build separate, non-operational Sparcero research archive and dashboard.
Free MiFID II post-trade data only; never Yahoo, order placement or portfolio data.
"""
import argparse, csv, datetime as dt, io, json, os, math, subprocess, urllib.request
from pathlib import Path
from sparcero_feed import Api, ingest, plan_batch, diagnostics, ATTRIBUTION, ProbeError
from data_vault import seal, unseal
from shared import atomic

ROOT=Path(__file__).resolve().parent
CAT=ROOT/"config/universe.json"
REPORT=ROOT/"docs/booster-research.json"
ARCHIVE=ROOT/"docs/booster-research.sealed.json"
ECB_URL="https://data-api.ecb.europa.eu/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?lastNObservations=3&format=csvdata"
LICENCE="https://sparcero.com/mifid-ii-data-licence/"

def ecb_rate(fetch=None):
    """ECB's own policy rate, not an assertion about global business cycle."""
    try:
        if fetch is None:
            def fetch():
                with urllib.request.urlopen(urllib.request.Request(ECB_URL,headers={"Accept":"text/csv","User-Agent":"ETF-Scanner research/2.0"}),timeout=15) as r:
                    if not r.geturl().startswith("https://data-api.ecb.europa.eu/"):raise ValueError()
                    return r.read(1000001)
        raw=fetch()
        if len(raw)>1000000:raise ValueError()
        obs=[]
        for r in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))):
            if r.get("KEY") not in (None,"FM.D.U2.EUR.4F.KR.DFR.LEV"):raise ValueError()
            d=dt.date.fromisoformat(r["TIME_PERIOD"]);value=float(r["OBS_VALUE"])
            if math.isfinite(value) and -20<=value<=50 and d<=dt.datetime.now(dt.timezone.utc).date():obs.append((d,value))
        obs.sort()
        if not obs:raise ValueError()
        return {"source":"ECB statistics","series":"FM.D.U2.EUR.4F.KR.DFR.LEV","date":str(obs[-1][0]),"rate":obs[-1][1],"unit":"% annuo","url":ECB_URL}
    except (OSError,ValueError,TypeError,KeyError,UnicodeError):
        return None

def eligible(category):
    return category in {"USA","Emergenti","Tecnologia / Nasdaq","Energia / uranio","Spazio","Finanziari","Tematico","Azionario regionale","Azionario settoriale","Azionario tematico"} or category.startswith(("Azionario tematico: ","Azionario settoriale: ","Azionario regionale: "))

def research_input(config, records):
    mapping={r["isin"]:r for r in config["universe"]}
    funds=[]
    for r in records:
        i=r["listing"];cat=mapping.get(i["isin"])
        if not cat or cat["symbol"]!=i["symbol"] or i["mic"]!="XMIL":continue
        quality=r["quality"]
        funds.append({"id":i["symbol"],"name":cat["name"],"sector":cat["category"],"eligible":eligible(cat["category"]),
          "calendarPass":quality["calendar_pass"],"reviewFlag":quality["large_raw_moves"]>0,
          "bars":[[b["date"],b["c"],b["v"]] for b in r["raw_ohlcv"]]})
    return {"mode":"research","provider":"Sparcero MiFID II","priceAdjustment":"unadjusted","benchmark":config["benchmark"],"funds":funds}

def make_report(config, batch, records, stopped, cutoff, macro=None, now=None):
    input_data=research_input(config, records)
    proc=subprocess.run(["node","-e","const fs=require('fs'),B=require('./docs/booster-v2.js');process.stdout.write(JSON.stringify(B.publicResearch(JSON.parse(fs.readFileSync(0,'utf8')))))"],input=json.dumps(input_data),text=True,capture_output=True,check=True,cwd=ROOT)
    result=json.loads(proc.stdout)
    return {"schema":1,"kind":"booster-research","generated_at":(now or dt.datetime.now(dt.timezone.utc)).isoformat(),"cutoff":str(cutoff),
       "attribution":ATTRIBUTION,"licence":LICENCE,"macro":macro,"diagnostics":diagnostics(batch,records,stopped),"operational":False,
       "analysis":result}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--validate-only",action="store_true",help="Validate and encrypt round-trip in memory; no files written")
    args=parser.parse_args()
    key=os.environ.get("SPARCERO_API_KEY")
    phrase=os.environ.get("ETF_DATA_PASSPHRASE")
    try:
        if not phrase or not 20<=len(phrase)<=256:raise ValueError("Missing archive secret")
        api=Api(key)
        config=json.loads(CAT.read_text())
        # Sector-first: curated Milan catalogue, no bulk scan of unclassified listings.
        selected={**config,"universe":[r for r in config["universe"] if r["symbol"]==config["benchmark"] or eligible(r["category"])]}
        batch=plan_batch(selected,milan_limit=min(50,len(selected["universe"])),xetra_limit=0)
        cutoff=dt.datetime.now(dt.timezone.utc).date()-dt.timedelta(days=1)
        records,stopped=ingest(api,batch,cutoff)
        if stopped or len(records)!=len(batch):raise ValueError("Incomplete batch; preserve previous snapshots")
        report=make_report(selected,batch,records,stopped,cutoff,ecb_rate())
        if not report["analysis"]["ready"]:raise ValueError("Benchmark unavailable; preserve previous snapshots")
        archive={"project":"etf-scanner","schema":1,"kind":"sparcero-raw-research","updated_at":report["generated_at"],"attribution":ATTRIBUTION,"funds":records,"attempts":[]}
        envelope=seal(archive,phrase)
        # New path, old Yahoo archive never opened or changed.
        if args.validate_only:
            if unseal(envelope,phrase)!=archive:raise ValueError("Archive round-trip failed")
        else:
            atomic(ARCHIVE,json.dumps(envelope,separators=(",",":")).encode())
            atomic(REPORT,json.dumps(report,ensure_ascii=False,allow_nan=False,separators=(",",":")).encode())
        print(json.dumps({"completed":len(records),"bars":sum(len(r["raw_ohlcv"]) for r in records),"calendar_pass":sum(r["quality"]["calendar_pass"] for r in records),"technical_observations":len(report["analysis"]["promising"]),"macro_available":report["macro"] is not None,"archive_written":not args.validate_only,"archive_roundtrip_verified":args.validate_only,"operational":False}))
        return 0
    except (OSError,ValueError,KeyError,TypeError,ProbeError,subprocess.SubprocessError):
        print("Research collection blocked; no new snapshot committed")
        return 1
if __name__=="__main__":raise SystemExit(main())
