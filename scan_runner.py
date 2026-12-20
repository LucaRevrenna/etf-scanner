"""GitHub runner: public diagnostic only unless owner's secret is configured.
Raw OHLCV stays in a disposable local workspace. Encrypted history may be hosted.
No external provider account created; Yahoo probe only, no automatic official scraping.
"""
import argparse, csv, json, os, tempfile, math
from pathlib import Path
from scanner import scan, safe_symbol, valid_isin, ROOT, save_snapshot
from shared import atomic
from data_vault import seal, unseal, key_for

PUBLIC=ROOT/'docs'/'market.json'
SEALED=ROOT/'docs'/'market.sealed.json'
CATALOG=ROOT/'config'/'universe.json'

def validate_catalog(cfg):
    seen=set(); ids=set()
    if cfg.get('schema')!=2 or not isinstance(cfg.get('universe'),list): raise ValueError('Catalogo ETF non valido')
    for row in cfg['universe']:
        symbol=safe_symbol(row['symbol']); isin=row['isin']
        if symbol in seen or isin in ids or not valid_isin(isin) or not symbol.endswith('.MI'):raise ValueError('Identità catalogo duplicata/non valida')
        if row.get('product_type')!='UCITS ETF' or row.get('currency')!='EUR' or row.get('listing_mic')!='ETFP':raise ValueError('Tipologia/listing catalogo non abilitato')
        if not row.get('source','').startswith('https://www.borsaitaliana.it/') or isin not in row['source']:raise ValueError('Fonte identità non valida')
        seen.add(symbol);ids.add(isin)
    if cfg['benchmark'] not in seen:raise ValueError('Benchmark assente')
    return cfg

def compare_reference(result, path):
    """Independent, manually supplied official close for the exact ISIN/date/listing.
    Never turns a missing adjusted close into a live bar. Values stay private."""
    funds={f.get('isin'):f for f in result['funds'] if f.get('isin')}
    outcomes=[]
    with open(path,newline='',encoding='utf-8-sig') as file:
        for row in csv.DictReader(file):
            isin=row['ISIN']; date=row['Date']; price=float(row['Close']); symbol=safe_symbol(row['Symbol'])
            if not valid_isin(isin) or not math.isfinite(price) or price<=0:raise ValueError('Riferimento non valido')
            f=funds.get(isin); status='missing'
            if f and f['symbol']==symbol and f.get('currency')=='EUR' and f.get('exchange')=='MIL':
                b=next((x for x in f['bars'] if x[0]==date),None)
                if b:status='match' if math.isclose(price,b[2],rel_tol=.001,abs_tol=.0001) else 'mismatch'
            outcomes.append({'symbol':symbol,'date':date,'status':status})
    return outcomes

def public_diagnostics(result,private_available=False,sealed_updated_at=None,mode='probe'):
    # Explicit allowlist: never include bars, prices, NAV, volume, provider payload or secrets.
    allowed=('expected_sessions','observed_sessions','missing_sessions','missing_recent_252','missing_recent_20','longest_gap','coverage_pct','latest_expected_session','latest_available_session','rejected_price_bars','acquisition_mode')
    attempts=[]
    for a in result['attempts']:
        q=a.get('quality') or {}
        item={'symbol':a['symbol'],'status':a['status']}
        if a.get('reason'):item['reason']=str(a['reason'])[:180]
        if q:item['quality']={k:q[k] for k in allowed if k in q}
        attempts.append(item)
    return {'schema':1,'project':'etf-scanner','data_mode':'diagnostic','collection_mode':mode,'private_available':bool(private_available),'sealed_updated_at':sealed_updated_at,'updated_at':result['updated_at'],'benchmark':result['benchmark'],'requested_symbols':result['requested_symbols'],'funds':[],'attempts':attempts}

def main():
    p=argparse.ArgumentParser();p.add_argument('--probe-limit',type=int,default=9);p.add_argument('--tickers',default='');p.add_argument('--reference',type=Path);args=p.parse_args()
    cfg=validate_catalog(json.loads(CATALOG.read_text()))
    key=os.environ.get('ETF_DATA_PASSPHRASE','')
    # No passphrase -> only a limited diagnostics probe; no raw snapshots published.
    if key:key_for(key,b'\0'*16)
    tickers=[safe_symbol(s) for s in args.tickers.split(',') if s.strip()]
    if len(tickers)>40:raise ValueError('Massimo 40 ticker aggiuntivi')
    old_public=json.loads(PUBLIC.read_text()) if PUBLIC.exists() else {}
    with tempfile.TemporaryDirectory(prefix='etf-private-') as tmp:
        tmp=Path(tmp);path=tmp/'market.json'
        if key and SEALED.exists():
            prior=unseal(json.loads(SEALED.read_text()),key)
            save_snapshot(prior,path,tmp/'archive')
        result=scan(cfg,tickers,path=path,archive_dir=tmp/'archive',limit=None if key else max(1,min(9,args.probe_limit)))
        if args.reference:print('ETF_REFERENCE',json.dumps(compare_reference(result,args.reference)),flush=True)
        private_available=SEALED.exists();sealed_updated_at=old_public.get('sealed_updated_at')
        if key:
            atomic(SEALED,json.dumps(seal(result,key),separators=(',',':')).encode());private_available=True;sealed_updated_at=result['updated_at']
        public=public_diagnostics(result,private_available,sealed_updated_at,'private' if key else 'probe')
        atomic(PUBLIC,json.dumps(public,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode())
    print('ETF_PUBLIC_DIAGNOSTICS',sum(a['status']=='ok' for a in public['attempts']),len(public['attempts']),public['collection_mode'],flush=True)

if __name__=='__main__':main()
