import datetime as dt
import unittest
from sparcero_quality import audit_history, aggregate_audits

def row(close=10, volume=100, **kw):
    return {"o":close,"h":close,"l":close,"c":close,"v":volume,**kw}

class TestQuality(unittest.TestCase):
    def setUp(self):
        start=dt.date(2025,9,10)
        self.days=[start+dt.timedelta(days=i) for i in range(350)
                   if (start+dt.timedelta(days=i)).weekday()<5]
        self.days=self.days[:240]
        self.cutoff=self.days[-1]
        self.data={str(d):row() for d in self.days}
    def audit(self):
        return audit_history({"EUR":self.data},self.cutoff,self.days)
    def test_complete_never_operational(self):
        result=self.audit()
        self.assertTrue(result["calendar_pass"])
        self.assertEqual(result["valid_sessions"],240)
        self.assertFalse(result["operational"])
        self.assertFalse(result["corporate_actions_verified"])
    def test_active_gap_and_stale(self):
        del self.data[str(self.days[30])]
        del self.data[str(self.days[-1])]
        result=self.audit()
        self.assertEqual(result["missing_since_first_valid"],2)
        self.assertFalse(result["latest_expected_present"])
        self.assertFalse(result["calendar_pass"])
    def test_initial_gap_distinguished(self):
        for d in self.days[:10]:del self.data[str(d)]
        result=self.audit()
        self.assertEqual(result["missing_initial_sessions"],10)
        self.assertEqual(result["missing_since_first_valid"],0)
        self.assertTrue(result["calendar_pass"])
    def test_outside_calendar_and_malformed(self):
        weekend=next(d+dt.timedelta(days=1) for d in self.days if d.weekday()==4)
        self.data[str(weekend)]=row()
        self.data[str(self.days[7])]=row(volume=-1)
        result=self.audit()
        self.assertEqual(result["off_calendar_rows"],1)
        self.assertFalse(result["calendar_pass"])
    def test_discontinuities_not_adjustments(self):
        self.data[str(self.days[100])]=row(close=5,volume=0)
        result=self.audit()
        self.assertEqual(result["large_raw_moves"],2)
        self.assertEqual(result["zero_volume_sessions"],1)
        self.assertTrue(result["needs_discontinuity_review"])
        self.assertFalse(result["adjusted_returns_verified"])
        self.assertEqual(aggregate_audits([result])["with_large_raw_moves"],1)
    def test_empty(self):
        result=audit_history({},self.cutoff,self.days)
        self.assertFalse(result["calendar_pass"])
        self.assertIsNone(result["missing_since_first_valid"])
        self.assertFalse(result["latest_expected_present"])
    def test_no_return_over_gap(self):
        del self.data[str(self.days[100])]
        for d in self.days[101:]:self.data[str(d)]=row(close=5)
        self.assertEqual(self.audit()["large_raw_moves"],0)
if __name__=="__main__":unittest.main()
