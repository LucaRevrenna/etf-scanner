import json, tempfile, unittest
from pathlib import Path
import pandas as pd
from cryptography.exceptions import InvalidTag
from data_vault import seal, unseal
from scanner import merge_validated_history,scan,initial
from scan_runner import validate_catalog,public_diagnostics,compare_reference

class TestVaultCatalog(unittest.TestCase):
    def test_catalog_verified_distinct(self):
        c=validate_catalog(json.loads(Path('config/universe.json').read_text()))
        self.assertEqual(len(c['universe']),50)
        self.assertEqual(c,json.loads(Path('docs/catalog.json').read_text()))
        self.assertEqual(len({r['isin'] for r in c['universe']}),50)
        self.assertGreaterEqual(len({r['category'] for r in c['universe']}),35)
    def test_seal_roundtrip_wrong_key_and_randomness(self):
        sample=initial();sample['funds']=[{'symbol':'A.MI','bars':[['2026-12-18',1,2,3,4]]}]
        key='test-only-unique-passphrase-0000'
        e=seal(sample,key);self.assertEqual(unseal(e,key),sample)
        self.assertNotEqual(seal(sample,key)['ciphertext'],e['ciphertext'])
        self.assertNotIn('A.MI',json.dumps(e))
        with self.assertRaises(InvalidTag):unseal(e,'different-test-passphrase-0000')
        with self.assertRaises(ValueError):seal(sample,'weak')
    def test_public_diagnostic_allowlist(self):
        d=initial();d.update(requested_symbols={'A.MI':'Test'},funds=[{'symbol':'A.MI','bars':[['2026-12-18',500.12345,500,500,200]]}],attempts=[{'symbol':'A.MI','status':'ok','quality':{'coverage_pct':100,'raw_price':500.12345}}]);public=public_diagnostics(d)
        self.assertEqual(public['funds'],[]);self.assertNotIn('500.12345',json.dumps(public));self.assertEqual(public['attempts'][0]['quality'],{'coverage_pct':100})
    def test_probe_pending_not_counted(self):
        cfg={'benchmark':'A.MI','universe':[{'symbol':'A.MI','category':'Test'},{'symbol':'B.MI','category':'Test'}]}
        calls=[]
        def ok(symbol,category,now):calls.append(symbol);return {'symbol':symbol,'status':'ok','bars':[['2026-12-18',1,1,1,1]]}
        with tempfile.TemporaryDirectory() as d:
            r=scan(cfg,collector=ok,path=Path(d)/'data.json',archive_dir=Path(d)/'archive',limit=1)
            self.assertEqual(calls,['A.MI']);self.assertEqual([x['status'] for x in r['attempts']],['ok','pending']);self.assertEqual(len(r['requested_symbols']),2)
    def test_incremental_overlap_and_adjustment_change(self):
        dates=pd.bdate_range('2026-10-01',periods=35)
        rows=[[str(d.date()),100.,100.,99.,1000] for d in dates[:30]]
        frame=pd.DataFrame({'Open':100.,'Close':100.,'Adj Close':99.,'Volume':1000.},index=dates[20:])
        got=merge_validated_history(rows,frame);self.assertEqual(len(got),35)
        self.assertEqual(str(got.index[-1].date()),str(dates[-1].date()))
        self.assertIsNone(merge_validated_history(rows,frame.assign(**{'Adj Close':98.})))
        self.assertIsNone(merge_validated_history(rows,frame.iloc[-3:]))
    def test_reference_only_compares_exact_listing(self):
        d=initial();d['funds']=[dict(symbol='SWDA.MI',isin='IE00B4L5Y983',currency='EUR',exchange='MIL',bars=[['2026-12-18',100,101,101,100]])]
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'reference.csv';p.write_text('ISIN,Date,Close,Symbol\nIE00B4L5Y983,2026-12-18,101,SWDA.MI\nIE00B4L5Y983,2026-12-18,101,SWDA.L\nIE00B4L5Y983,2026-12-17,101,SWDA.MI\nIE00B4L5Y983,2026-12-18,200,SWDA.MI\n')
            self.assertEqual([x['status'] for x in compare_reference(d,p)],['match','missing','missing','mismatch'])
            self.assertEqual(len(d['funds'][0]['bars']),1)
