import datetime as dt
import unittest
from unittest.mock import patch
from sparcero_probe import Api, ProbeError, eod_summary, run, select_sample

A="IE00B4L5Y983"
B="IE00BFMXXD54"
C="IE00BMFKG444"

def row(**kw):
    return {"o":10,"h":12,"l":9,"c":11,"v":100,**kw}

class FakeApi:
    def __init__(self):
        self.calls=[]
    def request(self, route, params=None, payload=None):
        self.calls.append((route, params, payload))
        if route == "last-prices":
            return {A:{"XETR":{"EUR":{"p":10,"t":1}}}, B:{"XETR":{"USD":{"p":10,"t":1}}}}
        return {"EUR":{"2026-12-22":row(), "2026-12-23":row(incomplete=True)}}

class SparceroProbeTests(unittest.TestCase):
    def test_requires_secret(self):
        for key in (None, "", "x y"):
            with self.assertRaises(ProbeError):
                Api(key)
    def test_daily_validation(self):
        p={"EUR":{"2026-12-20":row(), "2026-12-21":row(incomplete=True),
                  "2026-12-22":row(h=1), "2026-12-23":row(v=float("nan")),
                  "2026-12-24":row(), "bad":row()},
           "USD":{"2026-12-20":row()}}
        s=eod_summary(p,dt.date(2026,12,23))
        self.assertEqual((s["bars"],s["malformed"],s["incomplete"],s["excluded_after_cutoff"]),(1,3,1,1))
    def test_sample(self):
        self.assertEqual(select_sample([A,B,C],[A,B],B,2),[B,C])
    @patch("sparcero_probe.time.sleep")
    def test_aggregate_only(self, _):
        api=FakeApi()
        result=run(api,[A,B,C],[A,B],A,2,dt.date(2026,12,24))
        self.assertEqual(result["recent_quote_count"],1)
        self.assertEqual(result["eod_sample"],2)
        self.assertEqual(result["eod_nonempty"],2)
        self.assertFalse(result["operational"])
        self.assertNotIn(A,str(result))
        self.assertEqual(api.calls[0][2]["pairs"],["XETR:"+x for x in sorted([A,B,C])])
    @patch("sparcero_probe.time.sleep")
    def test_quality_aggregate_only(self,_):
        days=[dt.date(2026,12,22),dt.date(2026,12,23)]
        result=run(FakeApi(),[A,B],[A,B],A,2,dt.date(2026,12,24),days)
        q=result["historical_quality"]
        self.assertEqual(q["sample"],2)
        self.assertEqual(q["missing_latest"],2)
        self.assertFalse(q["operational"])
        self.assertNotIn(A,str(q))
    @patch("sparcero_probe.time.sleep")
    def test_invalid_isin(self,_):
        with self.assertRaises(ProbeError):
            run(FakeApi(),["wrong"],[],A)
if __name__ == "__main__":
    unittest.main()
