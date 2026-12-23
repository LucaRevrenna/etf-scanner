"""GitHub runner: public diagnostic only unless owner's secret is configured.
Raw OHLCV stays in a disposable local workspace. Encrypted history may be hosted.
No external provider account created; Yahoo probe only, no automatic official scraping.
"""
import argparse, csv, json, os, tempfile, math, hashlib, re, statistics
from collections import Counter
from pathlib import Path
from scanner import scan, safe_symbol, valid_isin, ROOT, save_snapshot
from shared import atomic, provider_guard
from feed_policy import require_authorized
from data_vault import seal, unseal, key_for
from catalog_discovery import import_xetra, download, write_status, STATUS
from paper_runner import advance_paper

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

def adaptive_limit(previous_batch, target):
    """Conservative next batch after high failures or deferrals, in both modes.
    Target is a reviewed upper bound, not a rate-limit entitlement."""
    batch=previous_batch or {}
    attempted=sum(batch.get(k,0) for k in ('ok','repaired','stale','error'))
    if (attempted>=20 and batch.get('error',0)/attempted>=.9) or batch.get('pending',0)>=10:
        return min(target,20)
    return target


def batch_order(cfg,prior,extra,core_symbols,research_limit=60):
    """Keep the 50 reviewed instruments in each run; rotate a bounded research batch.
    Never retry a recent failed listing ahead of an unattempted listing.
    """
    last=prior.get('last_attempt',{})
    candidates=[r['symbol'] for r in cfg['universe'] if r.get('research_only')]
    queue=sorted(candidates,key=lambda s:(last.get(s,''),s))
    return list(dict.fromkeys([cfg['benchmark'],*queue[:min(research_limit,5)],*core_symbols,*extra[:40],*queue[5:research_limit]]))


# Stable order independent of the exchange's row order. Persist one opaque cursor
# and aggregate counts only, never the Xetra reference rows or price observations.
RESULT_STATES=('ok','repaired','stale','error','pending')
IDENTITY_POLICY=2

def cursor_key(row):
    return hashlib.sha256(('etf-scanner-cursor-v1:'+row['isin']).encode()).hexdigest()


def rotating_probe(rows,previous,limit=60):
    """Plan an explicit scan cycle; newly inserted IDs before the cursor wait for next cycle.
    A source change never forces a reset to the first ticker. No wrap mid-batch."""
    previous=previous if isinstance(previous,dict) and previous.get('mode')=='diagnostic_rotation' else {}
    # One explicit restart when the identity rule changes. Previous failures
    # were not tested under this policy; retain their aggregate audit summary.
    previous_probe=previous.get('previous_identity_probe')
    if previous and previous.get('identity_policy')!=IDENTITY_POLICY:
        previous_probe={'attempted':sum(max(0,int(previous.get('cycle_counts',{}).get(k,0))) for k in RESULT_STATES if k!='pending'),'errors':max(0,int(previous.get('cycle_counts',{}).get('error',0)))}
        previous={}
    cursor=previous.get('cursor','')
    if not isinstance(cursor,str) or (cursor and not re.fullmatch('[a-f0-9]{64}',cursor)):cursor=''
    cycle=max(1,int(previous.get('cycle',1)))
    ordered=sorted(rows,key=cursor_key)
    tail=[r for r in ordered if cursor_key(r)>cursor]
    if ordered and (previous.get('complete') or not tail):
        cycle+=bool(previous);cursor='';tail=ordered;previous={}
    counts={k:max(0,int(previous.get('cycle_counts',{}).get(k,0))) for k in RESULT_STATES if k!='pending'}
    # Slow down after a large high-error batch; allow later success to restore throughput.
    limit=adaptive_limit(previous.get("last_batch"),max(0,min(120,limit)))
    selected=tail[:limit]
    state={'mode':'diagnostic_rotation','identity_policy':IDENTITY_POLICY,'cycle':cycle,'cursor':cursor,'cycle_counts':counts,'catalog_count':len(ordered),'remaining_at_start':len(tail),'complete':False,'batch_limit':limit}
    if previous_probe is not None:state['previous_identity_probe']=previous_probe
    return selected,state


def finish_rotation(selected,state,attempts):
    """Only a contiguous actually-attempted prefix advances the cursor.
    Pending due to deadlines or provider cooldown is retried next time."""
    by_symbol={a['symbol']:a for a in attempts};batch=Counter();advanced=0
    for row in selected:
        a=by_symbol.get(row['symbol'],{});status=a.get('status','pending');batch[status]+=1
    for row in selected:
        a=by_symbol.get(row['symbol'],{});status=a.get('status','pending')
        if status not in ('ok','repaired','stale','error'):break
        state['cycle_counts'][status]+=1;state['cursor']=cursor_key(row);advanced+=1
    state.update(last_batch={k:batch[k] for k in RESULT_STATES},last_batch_advanced=advanced,
                 attempted_in_cycle=sum(state['cycle_counts'].values()),
                 remaining_after_batch=max(0,state.pop('remaining_at_start')-advanced))
    state['complete']=state['remaining_after_batch']==0
    return state


def research_error_counts(attempts,symbols):
    counts=Counter()
    for a in attempts:
        if a['symbol'] not in symbols or a['status']!='error':continue
        reason=str(a.get('reason','')).lower()
        if 'isin' in reason:kind='isin'
        elif 'tipologia' in reason:kind='instrument_type'
        elif 'valuta' in reason or 'eur' in reason:kind='currency'
        elif 'mercato' in reason or 'borsa non supportata' in reason:kind='exchange'
        elif '429' in reason or 'sospeso' in reason:kind='provider_limit'
        elif 'copertura' in reason or 'storico' in reason or 'seduta' in reason:kind='history_quality'
        elif 'yahoo' in reason or 'provider' in reason:kind='provider_error'
        else:kind='other'
        counts[kind]+=1
    return dict(counts)


def research_history_stats(result, planned_symbols):
    """Report only aggregate history quality for this planned block, never
    identifiers, actual prices, volume, or old cached series after a failed attempt.
    Counts describe successful downloads/repairs, not independent validation."""
    histories=[a for a in result['attempts'] if a['symbol'] in planned_symbols and a['status'] in ('ok','repaired','stale') and isinstance(a.get('history_bars'),int) and a['history_bars']>0]
    lengths=[a['history_bars'] for a in histories]
    coverage=[v for a in histories if isinstance(v:=(a.get('quality') or {}).get('coverage_pct'),(int,float)) and math.isfinite(v) and 0<=v<=100]
    dates=[d for a in histories if isinstance(d:=(a.get('quality') or {}).get('latest_available_session'),str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}',d)]
    return {'accepted_histories':len(histories),'bars_total':sum(lengths),
            'bars_min':min(lengths) if lengths else None,'bars_median':statistics.median(lengths) if lengths else None,'bars_max':max(lengths) if lengths else None,
            'coverage_min_pct':min(coverage) if coverage else None,'coverage_median_pct':statistics.median(coverage) if coverage else None,
            'latest_session_min':min(dates) if dates else None,'latest_session_max':max(dates) if dates else None}


def main():
    policy=require_authorized()
    p=argparse.ArgumentParser();p.add_argument('--probe-limit',type=int,default=50);p.add_argument('--research-probe-limit',type=int,default=None);p.add_argument('--tickers',default='');p.add_argument('--reference',type=Path);args=p.parse_args()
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
        rotation=old_public.get('rotation') or {};probe=[];rotation_state=None
        target=policy['batch_target']
        if args.research_probe_limit is not None:target=min(target,max(0,args.research_probe_limit))
        effective_limit=adaptive_limit(rotation.get('last_batch'),target)
        if key:
            extra=list(dict.fromkeys([*tickers,*[s for s in prior.get('requested_symbols',{}) if s not in {r['symbol'] for r in cfg['universe']} and s not in {r['symbol'] for r in prior.get('catalog',[]) if r.get('research_only')}]]))
            selected=batch_order(cfg,prior,extra,core_symbols,research_limit=effective_limit if summary.get('status')=='ok' else 0)
        else:
            # Catalogue-wide rotating diagnostics even without the private archive. The
            # published checkpoint holds only a cursor and aggregate counts, no listings.
            research=[r for r in cfg['universe'] if r.get('research_only')]
            if summary.get('status')=='ok':
                probe,rotation_state=rotating_probe(research,rotation,effective_limit)
            cfg={**seed,'universe':[*seed['universe'],*probe]}
            # Start a few research candidates before the reviewed core so the time cap
            # cannot starve the research queue completely.
            syms=[r['symbol'] for r in probe]
            selected=list(dict.fromkeys([seed['benchmark'],*syms[:5],*core_symbols[:max(1,min(50,args.probe_limit))],*syms[5:]]))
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
        virtual_status='waiting_archive'
        if key:
            try:
                result['virtual_boost']=advance_paper(result,prior.get('virtual_boost'))
                virtual_status=result['virtual_boost']['status']
            except Exception as exc:
                # The experimental portfolio must not interrupt market collection.
                # Preserve the last private ledger unchanged and expose only a status.
                if prior.get('virtual_boost') is not None:result['virtual_boost']=prior['virtual_boost']
                virtual_status='error'
                print('ETF_VIRTUAL_ERROR',type(exc).__name__,flush=True)
            atomic(SEALED,json.dumps(seal(result,key),separators=(',',':')).encode());private_available=True;sealed_updated_at=result['updated_at']
        public=public_diagnostics(result,private_available,sealed_updated_at,'private' if key else 'probe',set(core_symbols))
        public['virtual_boost_status']={'state':virtual_status,'engine':'virtual-boost-v1'}
        private_research={r['symbol'] for r in cfg['universe'] if r.get('research_only')}
        planned_research=set(selected)&private_research
        public['research_totals']={k:sum(a['symbol'] in planned_research and a['status']==k for a in result['attempts']) for k in RESULT_STATES}
        public['research_error_counts']=research_error_counts(result['attempts'],planned_research)
        public['research_history_stats']=research_history_stats(result,planned_research)
        public['research_history_stats']['stored_histories']=sum(f['symbol'] in private_research for f in result['funds']) if key else None if private_available else 0
        public['research_history_stats']['archive_active']=bool(key)
        public['research_history_stats']['archive_updated_at']=sealed_updated_at
        public['provider_guard']=dict(provider_guard)
        public['scan_plan']={'batch_target':target,'effective_limit':effective_limit,'planned_research':len(planned_research),'runs_per_day':4,'schedule_utc':['00:15','06:15','12:15','20:15']}
        # Only accepted series, no listing identifiers or prices.
        evidence={'provider+catalogo':'provider_isin','catalogo Xetra + listing Yahoo; ISIN non restituito':'catalog_quote_chart'}
        public['research_identity_counts']=dict(Counter(evidence[a['identity_status']] for a in result['attempts'] if a['symbol'] in planned_research and a['status'] in ('ok','repaired','stale') and a.get('identity_status') in evidence))
        if key:
            count=sum(s in result['last_attempt'] for s in private_research)
            public['rotation']={'mode':'private_rotation','catalog_count':len(private_research),'attempted_distinct':count,'remaining':len(private_research)-count,'last_batch':public['research_totals'],'stored_histories':sum(f['symbol'] in private_research for f in result['funds'])}
        elif rotation_state is not None:
            public['rotation']=finish_rotation(probe,rotation_state,result['attempts'])
        elif isinstance(rotation,dict) and rotation.get('mode')=='diagnostic_rotation':
            public['rotation']={**rotation,'catalog_status':'stale'}
        atomic(PUBLIC,json.dumps(public,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode())
    print('ETF_PUBLIC_DIAGNOSTICS',json.dumps(public['collection_totals']),public['collection_mode'],flush=True)

if __name__=='__main__':main()

