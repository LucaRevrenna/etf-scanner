"""GitHub runner: public diagnostic only unless owner's secret is configured.
Raw OHLCV stays in a disposable local workspace. Encrypted history may be hosted.
No external provider account created; Yahoo probe only, no automatic official scraping.
"""
import argparse, csv, json, os, tempfile, math
from pathlib import Path
from scanner import scan, safe_symbol, valid_isin, ROOT, save_snapshot
from shared import atomic
from data_vault import seal, unseal, key_for
from catalog_discovery import import_xetra, download, write_status, STATUS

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

def public_diagnostics(result,private_available=False,sealed_updated_at=None,mode='probe',public_symbols=None):
    # Explicit allowlist: never include bars, prices, NAV, volume, provider payload or secrets.
    allowed=('expected_sessions','observed_sessions','missing_sessions','missing_recent_252','missing_recent_20','longest_gap','coverage_pct','latest_expected_session','latest_available_session','rejected_price_bars','acquisition_mode','repair_attempted','repair_reported_rows','repair_changed_rows','repair_changed_fields_counts','repair_latest_changed_fields','repair_latest_marked','repair_error','reference_status')
    attempts=[]
    for a in result['attempts']:
        if public_symbols is not None and a['symbol'] not in public_symbols:continue
        q=a.get('quality') or {}
        item={'symbol':a['symbol'],'status':a['status']}
        if a.get('reason'):item['reason']=str(a['reason'])[:180]
        if q:item['quality']={k:q[k] for k in allowed if k in q}
        attempts.append(item)
    return {'schema':1,'project':'etf-scanner','data_mode':'diagnostic','collection_mode':mode,'private_available':bool(private_available),'sealed_updated_at':sealed_updated_at,'updated_at':result['updated_at'],'benchmark':result['benchmark'],'requested_symbols':{s:c for s,c in result['requested_symbols'].items() if public_symbols is None or s in public_symbols},'funds':[],'attempts':attempts,'collection_totals':{k:sum(a['status']==k for a in result['attempts']) for k in ('ok','repaired','stale','error','pending')}}

def batch_order(cfg,prior,extra,core_symbols,research_limit=25):
    """Keep the 50 reviewed instruments in the daily run; rotate up to 25 new candidates.
    Never retry a recent failed listing ahead of an unattempted listing.
    """
    last=prior.get('last_attempt',{})
    candidates=[r['symbol'] for r in cfg['universe'] if r.get('research_only')]
    queue=sorted(candidates,key=lambda s:(last.get(s,''),s))
    return list(dict.fromkeys([cfg['benchmark'],*queue[:min(research_limit,5)],*core_symbols,*extra[:40],*queue[5:research_limit]]))


def main():
    p=argparse.ArgumentParser();p.add_argument('--probe-limit',type=int,default=50);p.add_argument('--research-probe-limit',type=int,default=5);p.add_argument('--tickers',default='');p.add_argument('--reference',type=Path);args=p.parse_args()
    seed=validate_catalog(json.loads(CATALOG.read_text()));cfg=seed;core_symbols=[r['symbol'] for r in seed['universe']]
    key=os.environ.get('ETF_DATA_PASSPHRASE','')
    # No passphrase -> only a limited diagnostics probe; no raw snapshots published.
    if key:key_for(key,b'\0'*16)
    tickers=[safe_symbol(s) for s in args.tickers.split(',') if s.strip()]
    if len(tickers)>40:raise ValueError('Massimo 40 ticker aggiuntivi')
    old_public=json.loads(PUBLIC.read_text()) if PUBLIC.exists() else {}
    with tempfile.TemporaryDirectory(prefix='etf-private-') as tmp:
        tmp=Path(tmp);path=tmp/'market.json'
        prior={}
        if key and SEALED.exists():
            prior=unseal(json.loads(SEALED.read_text()),key)
            save_snapshot(prior,path,tmp/'archive')
        try:
            cfg,summary=import_xetra(download(),seed)
            write_status(summary)
            print('ETF_CATALOG',json.dumps(summary,ensure_ascii=False),flush=True)
        except Exception as exc:
            print('ETF_CATALOG_ERROR',type(exc).__name__,flush=True)
            # Keep the last known summary visibly marked as stale; don't scan expired reference rows.
            summary=json.loads(STATUS.read_text()) if STATUS.exists() else {'schema':1,'curated':len(core_symbols)}
            summary.update(status='stale',error=type(exc).__name__);write_status(summary)
            cfg={**seed,'universe':[*seed['universe'],*[r for r in prior.get('catalog',[]) if r.get('research_only')]]}
        if key:
            extra=list(dict.fromkeys([*tickers,*[s for s in prior.get('requested_symbols',{}) if s not in {r['symbol'] for r in cfg['universe']} and s not in {r['symbol'] for r in prior.get('catalog',[]) if r.get('research_only')}]]))
            selected=batch_order(cfg,prior,extra,core_symbols,research_limit=25 if summary.get('status')=='ok' else 0)
        else:
            # Without a secret, test the reviewed catalogue and a bounded Xetra sample; no raw publication.
            research=[r for r in cfg['universe'] if r.get('research_only') and r.get('ucits_name_hint')]
            probe=sorted(research,key=lambda r:r['symbol'])[:max(0,min(5,args.research_probe_limit))] if summary.get('status')=='ok' else []
            cfg={**seed,'universe':[*seed['universe'],*probe]}
            selected=[*core_symbols[:max(1,min(50,args.probe_limit))],*[r['symbol'] for r in probe]]
        result=scan(cfg,tickers,path=path,archive_dir=tmp/'archive',limit=None,selected_symbols=selected,max_seconds=900)
        result['catalog_summary']=summary
        if args.reference:
            checks=compare_reference(result,args.reference)
            for outcome in checks:
                for item in [*result['funds'],*result['attempts']]:
                    q=item.get('quality') or {}
                    if item['symbol']==outcome['symbol'] and q.get('latest_expected_session')==outcome['date']:
                        q['reference_status']=outcome['status'];item['quality']=q
            print('ETF_REFERENCE',json.dumps(checks),flush=True)
        private_available=SEALED.exists();sealed_updated_at=old_public.get('sealed_updated_at')
        if key:
            atomic(SEALED,json.dumps(seal(result,key),separators=(',',':')).encode());private_available=True;sealed_updated_at=result['updated_at']
        public=public_diagnostics(result,private_available,sealed_updated_at,'private' if key else 'probe',set(core_symbols))
        private_research={r['symbol'] for r in cfg['universe'] if r.get('research_only')}
        public['research_totals']={k:sum(a['symbol'] in private_research and a['status']==k for a in result['attempts']) for k in ('ok','repaired','stale','error','pending')}
        atomic(PUBLIC,json.dumps(public,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode())
    print('ETF_PUBLIC_DIAGNOSTICS',json.dumps(public['collection_totals']),public['collection_mode'],flush=True)

if __name__=='__main__':main()
