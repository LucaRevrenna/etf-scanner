"""Daily, independent ETF market ingestion. Never sends orders or stores holdings."""
import argparse, datetime as dt, gzip, hashlib, json, math, re, sys, time
from pathlib import Path
from shared import atomic, request, ProviderError, ProviderLimitError, failures

ROOT = Path(__file__).resolve().parent
MARKET = ROOT / "private-data" / "market.json"
SYMBOL = re.compile(r"^[A-Z0-9][A-Z0-9.=-]{0,29}$")
ISIN = re.compile(r"^[A-Z]{2}[A-Z0-9]{9}[0-9]$")
XETRA_SOURCE = "https://www.cashmarket.deutsche-boerse.com/resource/blob/1528/b52ea43a2edac92e8283d40645d1c076/data/t7-xetr-allTradableInstruments.csv"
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

def save_snapshot(data,path=MARKET,archive_dir=ROOT/"private-data"/"archive"):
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

def usable_history(df,cal,expected):
    """Use longest validated trailing interval if old defects alone prevent coverage.
    Recent-session requirements are unchanged; backtest start is reported honestly."""
    try:return check_coverage(df,cal,expected)
    except ValueError as original:
        initial_start=str(df.index[0].date()) if not df.empty else None
        if len(df)<220:raise
        sessions=cal.sessions_in_range(str(df.index[0].date()),str(expected.date()))
        for window in (1260,756,504,252):
            if len(sessions)<=window:continue
            start=sessions[-window].date();tail=df[[d.date()>=start for d in df.index]]
            if len(tail)<220:continue
            try:
                accepted,q=check_coverage(tail,cal,expected)
                q.update(original_start=initial_start,usable_start=str(accepted.index[0].date()),truncated_for_old_quality=True)
                return accepted,q
            except ValueError:continue
        raise original

def bar_fields_missing(frame):
    """Diagnostics only: missing field names, never quote values."""
    fields=("Open","Close","Adj Close","High","Low","Volume")
    if frame.empty: return list(fields)
    row=frame.iloc[-1]
    result=[]
    for key in fields:
        try:
            if not math.isfinite(float(row[key])): result.append(key)
        except (ValueError,TypeError,KeyError): result.append(key)
    return result

def merge_validated_history(prior, newer):
    """Combine old verified bars and new validated bars only after 5 overlapping
    closes (raw and adjusted) agree. Corporate actions/revisions force full reload.
    Stored old bars were validated on ingest; no High/Low is synthesized."""
    import pandas as pd
    if not prior or newer.empty: return None
    old=pd.DataFrame(prior,columns=["Date","Open","Close","Adj Close","Volume"]).set_index("Date")
    old.index=pd.to_datetime(old.index).normalize()
    cols=["Open","Close","Adj Close","Volume"]
    fresh=newer[cols].copy();fresh.index=pd.to_datetime([d.date() for d in fresh.index])
    if old.index.has_duplicates or fresh.index.has_duplicates or not old.index.is_monotonic_increasing or not fresh.index.is_monotonic_increasing:return None
    overlap=old.index.intersection(fresh.index)
    if len(overlap)<5:return None
    for col in ("Close","Adj Close"):
        if any(not math.isclose(float(old.loc[d,col]),float(fresh.loc[d,col]),rel_tol=.0001,abs_tol=1e-6) for d in overlap):return None
    # Replace overlap with the latest validated source, preserving older dates only.
    return pd.concat([old[old.index<fresh.index[0]],fresh]).sort_index()

def validated_series(df,cal,expected):
    """Return a validated trailing series and its exact closed-session status."""
    if df is None or df.empty:raise ValueError('Nessuna seduta valida conclusa')
    last=cal.date_to_session(df.index[-1].date(),direction='none')
    stale=last.date()!=expected.date()
    accepted,quality=usable_history(df,cal,last if stale else expected)
    return accepted,quality,last,stale


def repair_provenance(raw,repaired,accepted,expected):
    """Compare values privately; expose counts, not prices. Some Yahoo adjustments are
    not marked Repaired? by yfinance, so record changed/unavailable fields separately."""
    fields=('Open','Close','Adj Close','High','Low','Volume')
    accepted_days={d.date() for d in accepted.index}
    before={d.date():r for d,r in raw.iterrows()} if raw is not None else {}
    marked=changed=0;counts={k:0 for k in fields};latest=[];last_marked=False
    def value(r,k):
        try:return float(r[k])
        except (ValueError,TypeError,KeyError):return float('nan')
    for stamp,r in repaired.iterrows():
        day=stamp.date()
        if day not in accepted_days:continue
        try:flag=bool(r.get('Repaired?',False)==True)
        except (ValueError,TypeError):flag=False
        marked+=int(flag)
        changed_fields=[]
        for k in fields:
            x=value(before.get(day,{}),k);y=value(r,k)
            if math.isfinite(y) and (not math.isfinite(x) or not math.isclose(x,y,rel_tol=1e-8,abs_tol=1e-9)):
                counts[k]+=1;changed_fields.append(k)
        changed+=bool(changed_fields)
        if day==expected.date():latest=changed_fields;last_marked=bool(flag)
    return {'repair_attempted':True,'repair_reported_rows':marked,'repair_changed_rows':changed,'repair_changed_fields_counts':counts,'repair_latest_changed_fields':latest,'repair_latest_marked':last_marked,'reference_status':'not_checked'}


def can_increment(prior,isin,exchange,currency):
    # Never promote repaired history to original through an incremental merge.
    return bool(prior and prior.get('source')=='Yahoo Finance' and prior.get('data_origin')!='repaired' and 'repair' not in str(prior.get('quality',{}).get('acquisition_mode','')) and prior.get('status')!='repaired' and prior.get('isin')==isin and prior.get('exchange')==exchange and prior.get('currency')==currency)


def collect_with_repair(raw_clean,raw_full,cal,expected,fetch_repaired,clean_repaired):
    """Raw preferred; repair only after missing recent bar or rejected history.
    Returns validated series, origin, metadata and separate operational status.
    Never treats a reconstruction as independently confirmed market data."""
    raw_result=None;raw_error=None
    try:raw_result=validated_series(raw_clean,cal,expected)
    except (ValueError,KeyError,TypeError,IndexError) as exc:raw_error=exc
    if raw_result is not None and not raw_result[3]:
        return raw_result,'original',{'repair_attempted':False,'reference_status':'not_checked'},[]
    try:
        frame=fetch_repaired()
        valid,rejected=clean_repaired(frame)
        repaired_result=validated_series(valid,cal,expected)
        if not repaired_result[3] or raw_result is None:
            return repaired_result,'repaired',repair_provenance(raw_full,frame,repaired_result[0],expected),rejected
    except ProviderLimitError:raise
    except (ValueError,ProviderError,KeyError,IndexError,TypeError) as exc:
        repair_error=type(exc).__name__
    else:repair_error='expected_session_missing'
    if raw_result is not None:return raw_result,'original',{'repair_attempted':True,'repair_error':repair_error,'reference_status':'not_checked'},[]
    raise ValueError(f'Storico non utilizzabile; recupero repair fallito ({repair_error}): {str(raw_error)[:110]}')


class IdentityError(Exception):
    """Contradictory or insufficient listing evidence must not be repaired."""


def xetra_identity(symbol, info, provider_isin, expected_isin, catalog_entry, today):
    """Use a fresh official ISIN -> listing association, never a guessed ticker.
    A valid contradictory ISIN always blocks the instrument. A missing ISIN is
    not a disagreement; only the official, unique research listing may proceed
    and every downloaded history must also confirm its exact listing identity.
    """
    if expected_isin and provider_isin and expected_isin != provider_isin:
        raise IdentityError('ISIN provider diverso dal catalogo ufficiale')
    if not expected_isin:
        return 'provider/non confermato'
    if info.get('symbol') != symbol or info.get('exchange') != 'GER' or info.get('currency') != 'EUR' or info.get('quoteType') != 'ETF':
        raise IdentityError('ISIN Xetra: identità esatta del listing Yahoo non confermata')
    if provider_isin == expected_isin:
        return 'provider+catalogo'
    r = catalog_entry or {}
    if not (valid_isin(expected_isin) and r.get('symbol') == symbol
            and r.get('isin') == expected_isin and r.get('source') == XETRA_SOURCE
            and r.get('listing_mic') == 'XETR' and r.get('currency') == 'EUR'
            and r.get('product_type') == 'ETF' and r.get('research_only') is True
            and r.get('checked_on') == str(today) and r.get('name')):
        raise IdentityError('ISIN Xetra non confermato e catalogo ufficiale fresco non disponibile')
    try:
        source_date = dt.date.fromisoformat(r['source_date'])
    except (ValueError, KeyError, TypeError):
        raise IdentityError('ISIN Xetra: data catalogo non verificata')
    if not today-dt.timedelta(days=10) <= source_date <= today+dt.timedelta(days=3):
        raise IdentityError('ISIN Xetra: catalogo scaduto')
    return 'catalogo Xetra + listing Yahoo; ISIN non restituito'


def require_xetra_chart(symbol, meta):
    if (meta.get('symbol'), meta.get('exchangeName'), meta.get('currency'), meta.get('instrumentType')) != (symbol, 'GER', 'EUR', 'ETF'):
        raise IdentityError('ISIN Xetra: identità della serie prezzi non confermata')


def collect(symbol,category,now,prior=None,expected_isin=None,catalog_entry=None):
    import pandas as pd
    import exchange_calendars as xc
    import yfinance as yf
    # Keep errors visible to circuit breaker (yfinance 1.9).
    yf.config.debug.hide_exceptions=False
    ticker=yf.Ticker(symbol)
    info=request("metadata",ticker.get_info)
    quote_type=info.get("quoteType")
    if quote_type!="ETF": raise ValueError("Tipologia non confermata ETF: "+str(quote_type))
    currency=info.get("currency")
    if currency!="EUR": raise ValueError("Quotazione non EUR, conversione non implementata")
    exchange=info.get("exchange")
    if exchange not in CALENDARS: raise ValueError("Borsa non supportata")
    if symbol.endswith('.MI') and exchange!='MIL':raise ValueError('Mercato Yahoo diverso dal listing Milano')
    if symbol.endswith('.DE') and exchange!='GER':raise ValueError('Mercato Yahoo diverso dal listing Xetra')
    isin=info.get("isin") or ""
    if not valid_isin(isin):
        try: isin=request("isin",ticker.get_isin)
        except ProviderLimitError:raise
        except Exception: isin=""
    provider_isin=isin if valid_isin(isin) else None
    if expected_isin and provider_isin and expected_isin!=provider_isin: raise IdentityError('ISIN provider diverso dal catalogo ufficiale')
    verified_xetra = symbol.endswith('.DE') and bool(expected_isin)
    identity_status = xetra_identity(symbol,info,provider_isin,expected_isin,catalog_entry,now.tz_convert('UTC').date()) if verified_xetra else ('provider+catalogo' if expected_isin==provider_isin and expected_isin else 'catalogo ETFplus/listing' if expected_isin else 'provider/non confermato')
    isin=provider_isin or expected_isin
    cal=xc.get_calendar(CALENDARS[exchange])
    expected=cal.date_to_session(now.tz_convert(cal.tz).date(),direction="previous")
    if cal.session_close(expected)>now: expected=cal.previous_session(expected)
    def history(period=None, bounded=False, repair=False):
        opts=dict(interval='1d',auto_adjust=False,actions=True,timeout=18,repair=repair,keepna=True)
        if repair:
            opts.update(start=str((expected-pd.Timedelta(days=365*2)).date()),end=str((expected+pd.Timedelta(days=1)).date()))
        elif bounded:
            opts.update(start=str((expected-pd.Timedelta(days=60)).date()),end=str((expected+pd.Timedelta(days=1)).date()))
        else: opts['period']=period
        frame=request('history_repair' if repair else 'history',lambda:ticker.history(**opts))
        # Verify the actual history response, not just the requested ticker.
        # IdentityError intentionally bypasses the price-recovery fallbacks.
        if verified_xetra:
            require_xetra_chart(symbol,request("chart_metadata",lambda:ticker.get_history_metadata(repair=repair)))
        return frame
    def clean(frame,label):
        diagnostics.append({'method':label,'rows':len(frame),'missing_latest_fields':bar_fields_missing(frame)})
        print('ETF_FEED',json.dumps({'symbol':symbol,**diagnostics[-1]}),flush=True)
        validated,rejected=clean_price_bars(frame)
        return validated[[d.date()<=expected.date() for d in validated.index]].copy(),rejected
    def has_latest(frame):return not frame.empty and frame.index[-1].date()==expected.date()
    diagnostics=[];rejected=[];df=None;raw_full=None;mode='full'
    # Small incremental request first; never mix different listings, currencies or revised adjusted series.
    if can_increment(prior,isin,exchange,currency) and (not verified_xetra or prior.get('identity_status')==identity_status):
        try:
            tail,rej=clean(history(bounded=True),'incrementale-date');rejected.extend(rej)
            if has_latest(tail):
                combined=merge_validated_history(prior.get('bars'),tail)
                if combined is not None:
                    df,_=check_coverage(combined,cal,expected);mode='incremental'
        except ProviderLimitError:raise
        except (ValueError,ProviderError,KeyError,IndexError,TypeError):df=None
    if df is None:
        try:
            raw_full=history('2y' if symbol.endswith('.DE') else '10y');df,rej=clean(raw_full,'storico-Xetra-2y' if symbol.endswith('.DE') else 'storico-10y');rejected.extend(rej)
        except ProviderError as exc:
            if any(code in str(exc) for code in ('401','403','429','sospeso')):raise
            df=pd.DataFrame()
        if not has_latest(df):
            # Different date-bounded request; not an independent provider. Never infer a missing close.
            try:
                short,rej=clean(history(bounded=True),'recupero-date');rejected.extend(rej)
                if has_latest(short) and not df.empty:
                    cols=['Open','Close','Adj Close','Volume']
                    baseline=[[str(d.date()),*[float(row[c]) for c in cols]] for d,row in df.iterrows()]
                    merged=merge_validated_history(baseline,short)
                    if merged is not None:df=merged;mode='full+bounded'
            except ProviderLimitError:raise
            except (ValueError,ProviderError,KeyError,IndexError,TypeError):pass
    def fetch_repaired():
        # Repair can correct currency errors, so require a separately checked quote currency.
        frame=history(repair=True)
        if ticker.history_metadata.get('currency')!='EUR':raise ValueError('Valuta serie riparata non confermata EUR')
        return frame
    series,origin,provenance,repair_rejected=collect_with_repair(df,raw_full,cal,expected,fetch_repaired,lambda frame:clean(frame,'repair-2y'))
    df,quality,last_valid,stale=series
    if origin=='repaired':mode='repair-2y'
    quality.update(latest_expected_session=str(expected.date()),latest_available_session=str(last_valid.date()),rejected_price_bars=len(repair_rejected if origin=='repaired' else rejected),recent_rejected_dates=[d for d,reason in (repair_rejected if origin=='repaired' else rejected)[-10:]],acquisition_mode=mode,requests=diagnostics,**provenance)
    rows=[[stamp.date().isoformat(),*[round(float(r[k]),6) for k in ('Open','Close','Adj Close','Volume')]] for stamp,r in df.iterrows()]
    safe_num=lambda x: float(x) if isinstance(x,(int,float)) and math.isfinite(x) and x>=0 else None
    return {"symbol":symbol,"name":str(info.get("longName") or info.get("shortName") or symbol),"category":category,"isin":isin,"identity_status":identity_status,"quote_type":quote_type,"currency":currency,"exchange":exchange,"aum":safe_num(info.get('totalAssets')),"ter":safe_num(info.get('annualReportExpenseRatio')),"verified_at":now.isoformat(),"source":"Yahoo Finance","data_origin":origin,"status":"stale" if stale else "repaired" if origin=="repaired" else "ok","retail_ucits":"catalogo ETFplus, Fineco non verificato" if expected_isin else "non verificato","quality":quality,"bars":rows}

def scan(config,additional=(),collector=collect,now=None,path=MARKET,archive_dir=ROOT/"private-data"/"archive",limit=None,selected_symbols=None,max_seconds=None):
    import pandas as pd
    now=now if now is not None else pd.Timestamp.now(tz="UTC")
    old=read_market(path)
    funds={x["symbol"]:x for x in old["funds"]}
    attempts=[]
    universe={safe_symbol(x["symbol"]):str(x.get("category") or "Non classificato") for x in config["universe"]}
    benchmark=safe_symbol(config["benchmark"])
    universe.setdefault(benchmark,"Benchmark")
    old_research={x["symbol"] for x in old.get("catalog",[]) if x.get("research_only")}
    for symbol,category in old.get("requested_symbols",{}).items():
        if symbol not in old_research:universe.setdefault(safe_symbol(symbol),str(category))
    for s in additional: universe.setdefault(safe_symbol(s),"Da classificare")
    catalog={safe_symbol(x['symbol']):x for x in config['universe']}
    selected=set(selected_symbols) if selected_symbols is not None else None
    # The provided order permits a bounded research batch, while retaining the whole catalogue.
    ordered=([s for s in dict.fromkeys(selected_symbols) if s in universe]+[s for s in universe if s not in selected]) if selected is not None else list(universe)
    last_attempt=dict(old.get('last_attempt',{}))
    deadline=time.monotonic()+max_seconds if max_seconds is not None else float("inf")
    for idx,symbol in enumerate(ordered):
        category=universe[symbol]
        if (selected is not None and symbol not in selected) or (limit is not None and idx>=limit) or time.monotonic()>=deadline:
            if symbol in funds:funds[symbol]={**funds[symbol],"status":"stale"}
            attempts.append({"symbol":symbol,"status":"pending","reason":"In attesa di scansione completa"});continue
        if failures.get('global',(0,0))[1]>time.time() and collector is collect:
            if symbol in funds:funds[symbol]={**funds[symbol],'status':'stale'}
            attempts.append({'symbol':symbol,'status':'pending','reason':'Fornitore sospeso; tentativo rinviato'});continue
        previous_attempt=last_attempt.get(symbol)
        last_attempt[symbol]=now.isoformat()
        try:
            expected_isin=catalog.get(symbol,{}).get('isin')
            item=collector(symbol,category,now,prior=funds.get(symbol),expected_isin=expected_isin,catalog_entry=catalog.get(symbol)) if collector is collect else collector(symbol,category,now)
            if catalog.get(symbol,{}).get('research_only'):
                item={**item,'research_only':True,'retail_ucits':'UCITS e Fineco da verificare'}
            if expected_isin and item.get('isin')!=expected_isin:raise ValueError('ISIN non coerente con il catalogo')
            if item.get("symbol")!=symbol or not item.get("bars"): raise ValueError("Risposta incoerente")
            status=item.get("status")
            if status not in ("ok","stale","repaired"): raise ValueError("Stato dati non valido")
            if status=="ok" or symbol not in funds or item["bars"][-1][0]>=funds[symbol]["bars"][-1][0]:
                funds[symbol]=item
            else:
                funds[symbol]={**funds[symbol],"status":"stale"}
            attempt={"symbol":symbol,"status":status,"quality":item.get("quality"),"identity_status":item.get("identity_status"),"history_bars":len(item["bars"])}
            if status=="stale": attempt["reason"]="Chiusura della seduta attesa assente o non valida; storico disponibile solo per ricerca"
            if status=="repaired": attempt["reason"]="Seduta recuperata e coerente; fonte indipendente e rettifiche non confermate. Solo ricerca."
            attempts.append(attempt)
        except ProviderLimitError as exc:
            if previous_attempt is None:last_attempt.pop(symbol,None)
            else:last_attempt[symbol]=previous_attempt
            if symbol in funds:funds[symbol]={**funds[symbol],'status':'stale'}
            attempts.append({'symbol':symbol,'status':'pending','reason':str(exc)[:180]})
        except (ValueError,IdentityError,ProviderError,KeyError,TypeError,IndexError) as exc:
            if symbol in funds: funds[symbol]={**funds[symbol],"status":"stale"}
            attempts.append({"symbol":symbol,"status":"error","reason":str(exc)[:180]})
        except Exception as exc:
            if symbol in funds: funds[symbol]={**funds[symbol],"status":"stale"}
            attempts.append({"symbol":symbol,"status":"error","reason":type(exc).__name__})
    result={"schema":1,"project":"etf-scanner","updated_at":now.isoformat(),"benchmark":benchmark,"requested_symbols":universe,"funds":[funds[s] for s in universe if s in funds],"attempts":attempts,"last_attempt":{s:last_attempt[s] for s in universe if s in last_attempt},"catalog":list(catalog.values())}
    save_snapshot(result,path,archive_dir)
    print(f"ETF: {sum(a['status']=='ok' for a in attempts)}/{len(attempts)} dati originali aggiornati; {sum(a['status']=='repaired' for a in attempts)} recuperati da verificare")
    for a in attempts:
        if catalog.get(a["symbol"],{}).get("research_only"):continue
        f=funds.get(a["symbol"])
        print("ETF_RESULT",json.dumps({"symbol":a["symbol"],"status":a["status"],"reason":a.get("reason"),
             "bars":len(f["bars"]) if f else 0,"last_date":f["bars"][-1][0] if f else None,
             "quality":a.get("quality")},ensure_ascii=False),flush=True)
    return result

def main():
    from feed_policy import require_authorized
    require_authorized()
    parser=argparse.ArgumentParser()
    parser.add_argument("--config",default=str(ROOT/"config"/"universe.json"))
    parser.add_argument("--tickers",default="")
    parser.add_argument("--limit",type=int,default=None)
    args=parser.parse_args()
    cfg=json.loads(Path(args.config).read_text())
    tickers=[safe_symbol(s) for s in args.tickers.split(",") if s.strip()]
    if len(tickers)>40: parser.error("Massimo 40 ticker aggiuntivi")
    scan(cfg,tickers,limit=args.limit)

if __name__=="__main__": main()

