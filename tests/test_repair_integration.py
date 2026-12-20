import tempfile,unittest,json
from pathlib import Path
import pandas as pd
from test_coverage import FakeCalendar
from scanner import collect_with_repair,clean_price_bars,can_increment,scan
from scan_runner import public_diagnostics

class RuleCalendar(FakeCalendar):
    def date_to_session(self,date,direction='none'):
        stamp=pd.Timestamp(date)
        if stamp not in self.dates:raise ValueError('not a session')
        return stamp

class TestRepairIntegration(unittest.TestCase):
    def setUp(self):
        self.days=pd.bdate_range('2025-01-02','2026-12-18');self.cal=RuleCalendar(self.days);self.expected=self.days[-1]
        self.clean=pd.DataFrame({'Open':100.,'Close':100.,'Adj Close':99.,'High':101.,'Low':99.,'Volume':1000.},index=self.days)
        self.raw=self.clean.copy();self.raw.loc[self.expected,['Close','Adj Close']]=float('nan')
        self.fixed=self.clean.assign(**{'Repaired?':False});self.fixed.loc[self.expected,'Repaired?']=True
    def test_original_preferred_and_repair_not_requested(self):
        def invalid():self.fail('No repair requested for valid original')
        result,origin,meta,rej=collect_with_repair(self.clean,self.clean,self.cal,self.expected,invalid,clean_price_bars)
        self.assertEqual(origin,'original');self.assertFalse(meta['repair_attempted']);self.assertFalse(result[3])
    def test_repair_reconstructs_but_separate_origin(self):
        raw,_=clean_price_bars(self.raw)
        result,origin,meta,rej=collect_with_repair(raw,self.raw,self.cal,self.expected,lambda:self.fixed,clean_price_bars)
        self.assertEqual(origin,'repaired');self.assertFalse(result[3]);self.assertEqual(meta['repair_latest_changed_fields'],['Close','Adj Close']);self.assertEqual(meta['repair_reported_rows'],1);self.assertEqual(meta['reference_status'],'not_checked')
    def test_repair_does_not_replace_valid_stale_with_invalid(self):
        old,_=clean_price_bars(self.raw)
        result,origin,meta,_=collect_with_repair(old,self.raw,self.cal,self.expected,lambda:self.fixed.iloc[-5:],clean_price_bars)
        self.assertEqual(origin,'original');self.assertTrue(result[3]);self.assertTrue(meta['repair_attempted']);self.assertIn('repair_error',meta)
    def test_repair_provenance_blocks_incremental_even_if_stale(self):
        prior={'source':'Yahoo Finance','isin':'IE00B4L5Y983','exchange':'MIL','currency':'EUR','status':'stale','data_origin':'repaired'}
        self.assertFalse(can_increment(prior,prior['isin'],'MIL','EUR'))
        prior['data_origin']='original';self.assertTrue(can_increment(prior,prior['isin'],'MIL','EUR'))
        prior['quality']={'acquisition_mode':'repair-2y'};self.assertFalse(can_increment(prior,prior['isin'],'MIL','EUR'))
    def test_repaired_not_counted_as_ok(self):
        cfg={'benchmark':'A.MI','universe':[{'symbol':'A.MI','category':'Test'}]}
        def repaired(symbol,category,now):return {'symbol':symbol,'status':'repaired','data_origin':'repaired','bars':[['2026-12-18',1,1,1,1]],'quality':{'repair_latest_marked':True,'raw_price':999.123}}
        with tempfile.TemporaryDirectory() as t:
            p=Path(t);d=scan(cfg,collector=repaired,path=p/'m.json',archive_dir=p/'a');q=public_diagnostics(d)
            self.assertEqual(q['collection_totals']['repaired'],1);self.assertEqual(q['collection_totals']['ok'],0);self.assertEqual(q['funds'],[]);self.assertNotIn('999.123',json.dumps(q))
