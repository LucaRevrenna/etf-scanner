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
    if not ISIN.fullmatch(s or ""): return False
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
    dates=pd.DatetimeIndex(df.index.date)
    df=df[dates<=expected].copy()
    if df.empty: raise ValueError("Storico vuoto")
    if df.index[-1].date()!=expected.date(): raise ValueError("Ultima seduta attesa mancante")
    if len(df)<220: raise ValueError("Meno di 220 sedute storiche")
    dates=pd.DatetimeIndex(df.index.date)
    if not dates.is_unique or not dates.is_monotonic_increasing: raise ValueError("Date duplicate o fuori ordine")
    missing=cal.sessions_in_range(dates[0],dates[-1]).difference(dates)
    if len(missing):
        df=df[pd.DatetimeIndex(df.index.date)>missing[-1]]
    if len(df)<220: raise ValueError("Storico continuo insufficiente")
    rows=[]
    for stamp,r in df.iterrows():
        vals=[float(r[k]) for k in ("Open","Close","Adj Close","High","Low","Volume")]
        o,c,a,h,l,v=vals
        if not all(math.isfinite(x) for x in vals) or min(o,c,a,h,l)<=0 or v<0 or l>min(o,c) or h<max(o,c):
            raise ValueError("Barra OHLCV anomala")
        rows.append([stamp.date().isoformat(),round(o,6),round(c,6),round(a,6),round(v)])
    isin=info.get("isin") or ""
    if not valid_isin(isin):
        try: isin=request("isin",ticker.get_isin)
        except Exception: isin=""
    isin=isin if valid_isin(isin) else None
    ter=info.get("annualReportExpenseRatio")
    aum=info.get("totalAssets")
    safe_num=lambda x: float(x) if isinstance(x,(int,float)) and math.isfinite(x) and x>=0 else None
    return {"symbol":symbol,"name":str(info.get("longName") or info.get("shortName") or symbol),"category":category,"isin":isin,"quote_type":quote_type,"currency":currency,"exchange":exchange,"aum":safe_num(aum),"ter":safe_num(ter),"verified_at":now.isoformat(),"source":"Yahoo Finance","status":"ok","retail_ucits":"non verificato","bars":rows}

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
            funds[symbol]=item
            attempts.append({"symbol":symbol,"status":"ok"})
        except (ValueError,ProviderError,KeyError,TypeError,IndexError) as exc:
            if symbol in funds: funds[symbol]={**funds[symbol],"status":"stale"}
            attempts.append({"symbol":symbol,"status":"error","reason":str(exc)[:180]})
        except Exception as exc:
            if symbol in funds: funds[symbol]={**funds[symbol],"status":"stale"}
            attempts.append({"symbol":symbol,"status":"error","reason":type(exc).__name__})
    result={"schema":1,"project":"etf-scanner","updated_at":now.isoformat(),"benchmark":benchmark,"requested_symbols":universe,"funds":[funds[s] for s in universe if s in funds],"attempts":attempts}
    save_snapshot(result,path,archive_dir)
    print(f"ETF: {sum(a['status']=='ok' for a in attempts)}/{len(attempts)} dati aggiornati")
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
