import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from sparcero_collect import (universe, select, key, run, load_archive, read_policy, UTC)
from sparcero_probe import ProbeError, retry_seconds
from sparcero_feed import Listing

D=dt.date(2026,12,22)
NOW=dt.datetime(2026,12,23,12,tzinfo=UTC)
A="IE00B4L5Y983"; B="IE00BFMXXD54"; C="IE00BMFKG444"
PHRASE="test-synthetic-password-not-real"
def row(symbol, isin, venue):
    return {"symbol":symbol,"isin":isin,"listing_mic":venue,"currency":"EUR",
            "product_type":"UCITS ETF" if venue=="ETFP" else "ETF"}
CONFIG={"benchmark":"SWDA.MI","universe":[row("SWDA.MI",A,"ETFP"),
    row("SWDA.DE",A,"XETR"),row("VUAA.MI",B,"ETFP"),row("XNAS.DE",C,"XETR")]}
def cal(mic,start,cutoff):
    return [D-dt.timedelta(days=1), D]
BAR={"o":99,"h":105,"l":98,"c":104,"v":17}
def fixture():
    return {"EUR":{str(D-dt.timedelta(days=1)):BAR,str(D):BAR,str(D+dt.timedelta(days=1)):BAR}}
class Api:
    def __init__(self, value=None, fail_at=None):
        self.value=fixture() if value is None else value
        self.fail_at=fail_at
        self.calls=[]
    def request(self, route, params):
        self.calls.append((route, params))
        if self.fail_at==len(self.calls):
            raise ProbeError("stop",429,8*3600)
        return self.value

class CollectTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.directory=Path(self.tmp.name)/"archive"
        self.report=Path(self.tmp.name)/"status.json"
    def run_batch(self, provider, now=NOW, limit=2):
        return run(PHRASE,provider,CONFIG,{"source_date":"2026-12-22"},now,
                   {"batch_target":limit},self.directory,self.report,cal,lambda _:None)
    def test_initial_priority_and_exact_unique_identity(self):
        u=universe(CONFIG)
        self.assertEqual(len(u),3)
        self.assertEqual(u[0],Listing("SWDA.MI",A,"XMIL"))
        self.assertEqual([x.mic for x in select(u,{},D,2,"SWDA.MI")],["XMIL","XMIL"])
    def test_progress_restart_no_duplicate_same_cutoff(self):
        a=Api()
        r=self.run_batch(a)
        self.assertEqual((r["attempted_distinct"],r["stored_histories"],r["bars_total"]),(2,2,4))
        self.assertFalse(r["operational"]);self.assertEqual(r["new_signals"],0)
        self.assertNotIn(A,self.report.read_text())
        self.assertNotIn("raw_ohlcv",self.report.read_text())
        for path in self.directory.glob("*.json"):
            self.assertNotIn(A,path.read_text())
        r=self.run_batch(a)
        self.assertEqual((r["attempted_distinct"],r["stored_histories"],r["remaining"]),(3,3,0))
        self.assertEqual(len(a.calls),3)
        self.assertIsNone(self.run_batch(a))
        self.assertEqual(len(a.calls),3)
        fs, ats=load_archive(self.directory,PHRASE)
        self.assertEqual(len(fs),3)
        self.assertTrue(all(x["research_only"] and not x["operational"] for x in fs.values()))
        self.assertTrue(all("bars" not in x for x in fs.values()))
    def test_provider_stop_checkpoint_and_cooldown(self):
        a=Api(fail_at=2)
        r=self.run_batch(a)
        self.assertEqual(r["state"],"provider_cooldown")
        self.assertEqual(r["stored_histories"],1)
        self.assertEqual(r["last_batch"]["deferred"],1)
        self.assertEqual(r["provider_guard"]["resume_after"],(NOW+dt.timedelta(hours=8)).isoformat())
        b=Api()
        self.assertIsNone(self.run_batch(b,NOW+dt.timedelta(hours=7)))
        self.assertEqual(len(b.calls),0)
        # Deferred listing remains unattempted and is retried in a later window.
        r=self.run_batch(b,NOW+dt.timedelta(hours=9))
        self.assertEqual(r["stored_histories"],3)
    def test_regression_and_empty_keep_previous_archive(self):
        self.run_batch(Api(),limit=3)
        r=self.run_batch(Api({"EUR":{str(D):BAR}}),NOW+dt.timedelta(days=1),limit=3)
        self.assertEqual(r["stored_histories"],3)
        self.assertEqual(r["last_batch"]["regressions_preserved"],3)
        r=self.run_batch(Api({}),NOW+dt.timedelta(days=2),limit=3)
        self.assertEqual(r["stored_histories"],3)
        self.assertEqual(r["last_batch"]["empty"],3)
        self.assertEqual(r["bars_total"],6)
    def test_archive_corruption_never_fetches(self):
        self.run_batch(Api(),limit=3)
        p=next(self.directory.glob("*.json"));p.write_text("{}")
        a=Api()
        with self.assertRaises(Exception):
            self.run_batch(a,NOW+dt.timedelta(days=1))
        self.assertEqual(a.calls,[])
    def test_missing_shard_never_fetches(self):
        self.run_batch(Api(),limit=3)
        next(self.directory.glob("*.json")).unlink()
        a=Api()
        with self.assertRaises(ValueError):
            self.run_batch(a,NOW+dt.timedelta(days=1))
        self.assertEqual(a.calls,[])
    def test_policy_requires_explicit_research_scope(self):
        p=Path(self.tmp.name)/"policy.json"
        p.write_text("{}")
        with self.assertRaises(ValueError):read_policy(p)
        self.assertTrue(read_policy()["raw_only"])
        self.assertEqual(retry_seconds("7200"),7200)
