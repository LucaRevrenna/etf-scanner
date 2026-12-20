import datetime as dt, csv, io, json, unittest, tempfile
from pathlib import Path
from catalog_discovery import import_xetra, REQUIRED
from scan_runner import batch_order, public_diagnostics
from scanner import scan

D=dt.date(2026,12,20)
A='IE00B4L5Y983'; B='IE00BFMXXD54'; C='IE00BMFKG444'; E='IE00BKM4GZ66'
SEED={'schema':2,'benchmark':'SWDA.MI','universe':[{'symbol':'SWDA.MI','isin':A,'category':'Azionario globale'}]}

def row(isin=B,mn='VUA1',**kw):
    return {'Product Status':'Active','Instrument Status':'Active','Instrument':'Example ETF','ISIN':isin,'Mnemonic':mn,'MIC Code':'XETR','Instrument Type':'ETF','Currency':'EUR','Product Assignment Group Description':'EXCHANGE TRADED FUNDS - PASSIV','First Trading Date':'2020-01-01','Last Trading Date':'',**kw}

def file(*rows):
    f=io.StringIO();w=csv.writer(f,delimiter=';');w.writerow(['Market:','XETR']);w.writerow(['Date Last Update:','21.12.2026']);header=sorted(REQUIRED);w.writerow(header);w.writerows([[r[k] for k in header] for r in rows]);return f.getvalue().encode()

class TestDiscovery(unittest.TestCase):
    def test_exact_identity_currency_type_and_duplicate(self):
        cfg,s=import_xetra(file(row(A,'EUNL'),row(),row(B,'VUA2'),row(C,'XNAS',**{'Currency':'USD'}),row(E,'BOND',**{'Product Assignment Group Description':'EXCHANGE TRADED FUNDS - RENTEN'}),row(C,'ETC',**{'Instrument Type':'ETC'})),SEED,D)
        self.assertEqual(s['etf_listings'],5);self.assertEqual(s['overlap_milan'],1);self.assertEqual(s['combined_candidates'],3)
        expanded=cfg['universe'][1:];self.assertTrue(all(r['research_only'] and r['ucits_status']=='da verificare' for r in expanded));self.assertEqual({r['symbol'] for r in expanded},{'VUA1.DE','BOND.DE'})
        self.assertEqual(next(r['category'] for r in expanded if r['symbol']=='BOND.DE'),'Obbligazionario (da verificare)')
    def test_bad_schema_and_symbol_collision(self):
        with self.assertRaises(ValueError):import_xetra(b'not a file',SEED,D)
        cfg,s=import_xetra(file(row(B,'XYZ'),row(C,'XYZ'),row(E,'SAFE')),SEED,D)
        self.assertEqual(s['excluded_or_unresolved']['ambiguous_isin'],2);self.assertEqual(len(cfg['universe']),2)
    def test_pending_and_future_listings(self):
        cfg,s=import_xetra(file(row(),row(C,'XNAS',**{'Instrument Status':'PendingDeletion'}),row(E,'FUT',**{'First Trading Date':'2026-12-21'})),SEED,D)
        self.assertEqual(s['active_listings'],1);self.assertEqual(s['excluded_or_unresolved']['outside_trading_dates'],1)
    def test_rotating_batch_counts_and_no_public_listing_leak(self):
        cfg,s=import_xetra(file(row(),row(C,'XNAS')),SEED,D)
        order=batch_order(cfg,{'last_attempt':{'VUA1.DE':'2026-12-19'}},[],['SWDA.MI'],research_limit=1);self.assertEqual(order,['SWDA.MI','XNAS.DE'])
        def collector(symbol,category,now):
            isin=next(r['isin'] for r in cfg['universe'] if r['symbol']==symbol)
            return {'symbol':symbol,'isin':isin,'status':'ok','bars':[['2026-12-18',1,1,1,1]]}
        with tempfile.TemporaryDirectory() as t:
            p=Path(t);result=scan(cfg,collector=collector,path=p/'m.json',archive_dir=p/'a',selected_symbols=order)
            self.assertEqual(len(result['attempts']),3);self.assertTrue(next(x for x in result['funds'] if x['symbol']=='XNAS.DE')['research_only']);self.assertNotIn('VUA1.DE',result['last_attempt'])
            public=public_diagnostics(result,public_symbols={'SWDA.MI'});self.assertNotIn('XNAS.DE',json.dumps(public));self.assertEqual(public['collection_totals']['ok'],2)
            self.assertEqual(batch_order(cfg,result,[],['SWDA.MI'],research_limit=1),['SWDA.MI','VUA1.DE'])
