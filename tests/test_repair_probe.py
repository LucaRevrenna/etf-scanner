import unittest
import pandas as pd
from test_coverage import FakeCalendar
from repair_probe import assess,changed_fields

class TestRepairProbe(unittest.TestCase):
    def test_exact_session_changes_and_controls(self):
        dates=pd.bdate_range('2025-01-02','2026-12-18');cal=FakeCalendar(dates);expected=dates[-1]
        d=pd.DataFrame({'Open':100.,'Close':100.,'Adj Close':99.,'High':101.,'Low':99.,'Volume':1000.},index=dates)
        raw=d.copy();raw.loc[expected,['Close','Adj Close']]=float('nan')
        fixed=d.assign(**{'Repaired?':False});fixed.loc[expected,'Repaired?']=True
        self.assertFalse(assess(raw,cal,expected,'EUR')['quality_pass'])
        self.assertTrue(assess(fixed,cal,expected,'EUR')['quality_pass'])
        self.assertFalse(assess(fixed,cal,expected,'USD')['quality_pass'])
        self.assertTrue(assess(fixed,cal,expected,'EUR')['expected_marked_repaired'])
        self.assertEqual(changed_fields(raw,fixed,expected),['Close','Adj Close'])
        self.assertFalse(assess(d.iloc[:-1],cal,expected,'EUR')['expected_row'])
