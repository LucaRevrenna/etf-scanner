"""Import the official Xetra reference list, not prices or UCITS eligibility.
Publish aggregate counts only; whole reference rows are not redistributed.
"""
import argparse, csv, datetime as dt, io, json, re, urllib.request
from collections import Counter, defaultdict
from pathlib import Path
from scanner import ROOT, safe_symbol, valid_isin
from shared import atomic

SOURCE='https://www.cashmarket.deutsche-boerse.com/resource/blob/1528/b52ea43a2edac92e8283d40645d1c076/data/t7-xetr-allTradableInstruments.csv'
STATUS=ROOT/'docs'/'catalog-status.json'
REQUIRED={'Product Status','Instrument Status','Instrument','ISIN','Mnemonic','MIC Code','Instrument Type','Currency','Product Assignment Group Description','First Trading Date','Last Trading Date'}
MAX_BYTES=16*1024*1024


def download():
    with urllib.request.urlopen(urllib.request.Request(SOURCE,headers={'User-Agent':'ETF-Scanner reference catalogue/1.0'}),timeout=30) as r:
        if not r.geturl().startswith('https://www.cashmarket.deutsche-boerse.com/'):raise ValueError('Redirect fonte inatteso')
        data=r.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES:raise ValueError('Dimensione catalogo eccessiva')
    return data


def import_xetra(raw,seed,today=None):
    today=today or dt.datetime.now(dt.timezone.utc).date()
    try: content=raw.decode('utf-8-sig')
    except UnicodeDecodeError:content=raw.decode('cp1252')
    reader=csv.reader(io.StringIO(content),delimiter=';')
    first=next(reader,[]);second=next(reader,[]);header=next(reader,[])
    if len(first)<2 or first[0].strip()!='Market:' or first[1].strip()!='XETR' or len(second)<2 or second[0].strip()!='Date Last Update:':raise ValueError('Intestazione Xetra inattesa')
    source_date=dt.datetime.strptime(second[1].strip(),'%d.%m.%Y').date()
    if not REQUIRED.issubset(header) or len(set(header))!=len(header):raise ValueError('Schema Xetra non riconosciuto')
    if source_date<today-dt.timedelta(days=10) or source_date>today+dt.timedelta(days=3):raise ValueError('Data di riferimento Xetra fuori intervallo')
    counts=Counter(); ids=set(); active_ids=set(); eur_ids=set(); candidates=defaultdict(list); by_symbol=defaultdict(set)
    for cells in reader:
        if not any(cells):continue
        if len(cells)!=len(header):raise ValueError('Riga Xetra con schema incoerente')
        r=dict(zip(header,cells))
        if r['Instrument Type']!='ETF':continue
        counts['etf_listings']+=1
        isin=r['ISIN'].strip().upper()
        if not valid_isin(isin) or r['MIC Code']!='XETR':counts['invalid_identity']+=1;continue
        ids.add(isin)
        if r['Product Status']!='Active' or r['Instrument Status']!='Active':counts['inactive_listings']+=1;continue
        # First/last trading dates are checked against the actual scan day, not the next session file date.
        try:
            if (r['First Trading Date'] and dt.date.fromisoformat(r['First Trading Date'])>today) or (r['Last Trading Date'] and dt.date.fromisoformat(r['Last Trading Date'])<today):counts['outside_trading_dates']+=1;continue
        except ValueError:counts['invalid_dates']+=1;continue
        counts['active_listings']+=1;active_ids.add(isin)
        if r['Currency']!='EUR':counts['other_currency_listings']+=1;continue
        counts['eur_listings']+=1;eur_ids.add(isin)
        try:symbol=safe_symbol(r['Mnemonic']+'.DE')
        except ValueError:counts['invalid_symbol']+=1;continue
        name=r['Instrument'].strip();group=r['Product Assignment Group Description'].strip()
        ucits_hint=bool(re.search(r'\bUCITS\b',name,re.I))
        # The official instrument type is ETF, not proof of UCITS or retail availability.
        # Group RENTEN explicitly indicates bonds; everything else needs issuer classification.
        category='Obbligazionario (da verificare)' if 'RENTEN' in group.upper() else 'Da classificare'
        row={'symbol':symbol,'isin':isin,'name':name,'category':category,'currency':'EUR','listing_mic':'XETR','product_type':'ETF','ucits_status':'da verificare','ucits_name_hint':ucits_hint,'broker_status':'non verificato','source':SOURCE,'source_group':group,'checked_on':str(today),'research_only':True}
        candidates[isin].append(row);by_symbol[symbol].add(isin)
    if not counts['etf_listings'] or not candidates:raise ValueError('Catalogo ETF vuoto')
    known={r['isin'] for r in seed['universe']}; expanded=[]
    for isin,rows in sorted(candidates.items()):
        if isin in known:counts['overlap_milan']+=1;continue
        safe=[r for r in rows if len(by_symbol[r['symbol']])==1]
        if not safe:counts['ambiguous_isin']+=1;continue
        # Prefer the same deterministic EUR listing every time; no ticker/ISIN collision.
        expanded.append(sorted(safe,key=lambda r:r['symbol'])[0])
    summary={'schema':1,'status':'ok','source':'Deutsche Börse Xetra — T7 All tradable instruments','source_date':str(source_date),'checked_on':str(today),'source_url':SOURCE,'curated':len(seed['universe']),'etf_listings':counts['etf_listings'],'unique_isin':len(ids),'active_listings':counts['active_listings'],'active_isin':len(active_ids),'eur_listings':counts['eur_listings'],'eur_isin':len(eur_ids),'overlap_milan':counts['overlap_milan'],'new_candidates':len(expanded),'combined_candidates':len(seed['universe'])+len(expanded),'ucits_pending':len(expanded),'excluded_or_unresolved':{k:counts[k] for k in ('inactive_listings','outside_trading_dates','other_currency_listings','invalid_identity','invalid_dates','invalid_symbol','ambiguous_isin')}}
    return {**seed,'universe':[*seed['universe'],*expanded]},summary


def write_status(summary,path=STATUS):atomic(path,json.dumps(summary,ensure_ascii=False,indent=2).encode())

def main():
    p=argparse.ArgumentParser();p.add_argument('--file',type=Path);args=p.parse_args()
    seed=json.loads((ROOT/'config'/'universe.json').read_text());_,summary=import_xetra(args.file.read_bytes() if args.file else download(),seed)
    write_status(summary);print(json.dumps(summary,ensure_ascii=False))

if __name__=='__main__':main()
