import datetime as dt, json, tempfile, unittest
from pathlib import Path
import pandas as pd
from scanner import scan, initial, read_market, save_snapshot, safe_symbol, valid_isin

class TestScanner(unittest.TestCase):
    def test_isin(self):
        self.assertTrue(valid_isin("IE00B4L5Y983"))
        self.assertFalse(valid_isin("IE00B4L5Y984"))
        self.assertFalse(valid_isin(None))
    def test_symbol(self):
        self.assertEqual(safe_symbol(" swda.mi "),"SWDA.MI")
        with self.assertRaises(ValueError): safe_symbol("SWDA; echo hi")
    def test_initial(self):
        self.assertEqual(initial()["project"],"etf-scanner")
        self.assertEqual(initial()["funds"],[])
    def test_atomic_snapshot_and_reject_wrong_project(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); p=root/"market.json"; a=root/"archive"
            save_snapshot(initial(),p,a)
            x=initial();x["updated_at"]="2026-12-20T00:00:00+00:00"
            save_snapshot(x,p,a)
            self.assertEqual(read_market(p),x)
            self.assertEqual(len(list(a.glob("*.gz"))),1)
            p.write_text('{"schema":1,"project":"pre-pump","funds":[]}')
            with self.assertRaises(ValueError): read_market(p)
    def test_preserve_last_good_and_persist_new_ticker(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);p=root/"market.json";a=root/"archive"
            now=pd.Timestamp("2026-12-20T00:00:00Z")
            cfg={"benchmark":"A.MI","universe":[{"symbol":"A.MI","category":"Test"}]}
            def ok(symbol,category,now):
                return {"symbol":symbol,"status":"ok","bars":[["2026-12-18",1,1,1,1]]}
            r=scan(cfg,["B.MI"],ok,now,p,a)
            self.assertEqual(len(r["funds"]),2)
            def fail(*args): raise ValueError("provider")
            r=scan(cfg,[],fail,now,p,a)
            self.assertEqual(len(r["funds"]),2)
            self.assertTrue(all(x["status"]=="stale" for x in r["funds"]))
            self.assertTrue(all(x["reason"]=="provider" for x in r["attempts"]))
            self.assertTrue("B.MI" in r["requested_symbols"])
    def test_stale_history_never_counted_as_live(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);p=root/"market.json";a=root/"archive"
            cfg={"benchmark":"A.MI","universe":[{"symbol":"A.MI","category":"Test"}]}
            def history(symbol,category,now):
                return {"symbol":symbol,"status":"stale","bars":[["2026-12-17",1,1,1,1]]}
            result=scan(cfg,collector=history,path=p,archive_dir=a)
            self.assertEqual(result["funds"][0]["status"],"stale")
            self.assertEqual(result["attempts"][0]["status"],"stale")
            self.assertIn("solo per ricerca",result["attempts"][0]["reason"])
if __name__=="__main__": unittest.main()
