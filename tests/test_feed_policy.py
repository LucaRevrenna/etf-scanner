import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from feed_policy import load_policy, collection_state
from scan_runner import adaptive_limit, batch_order, rotating_probe
from shared import request, ProviderLimitError, failures, provider_guard

class TestFeedPolicy(unittest.TestCase):
    def test_denies_missing_or_unproven_authorization(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"policy.json"
            m=Path(tmp)/"market.json"
            self.assertEqual(collection_state(p,m),"awaiting_authorization")
            p.write_text(json.dumps({"schema":1,"state":"authorized","provider":"Yahoo Finance via yfinance","batch_target":120}))
            self.assertEqual(collection_state(p,m),"awaiting_authorization")
            p.write_text(json.dumps({"schema":1,"state":"authorized","provider":"Yahoo Finance via yfinance","batch_target":120,"authorization_reference":"synthetic fixture only"}))
            self.assertEqual(collection_state(p,m),"authorized")
            self.assertEqual(load_policy(p)["batch_target"],120)
            now=dt.datetime(2026,12,23,tzinfo=dt.timezone.utc)
            m.write_text('{"provider_guard":{"resume_after":"2026-12-24T00:00:00+00:00"}}')
            self.assertEqual(collection_state(p,m,now),"provider_cooldown")
            self.assertEqual(collection_state(p,m,now+dt.timedelta(days=2)),"authorized")

    def test_adaptive_private_and_probe(self):
        rows=[{"symbol":f"ETF{i}.DE","isin":f"IE{i:010d}","research_only":True} for i in range(150)]
        cfg={"benchmark":"A.MI","universe":[{"symbol":"A.MI"},*rows]}
        for n in (60,90,120):
            self.assertEqual(len(batch_order(cfg,{},[],["A.MI"],adaptive_limit({},n)))-1,n)
            self.assertEqual(len(rotating_probe(rows,None,n)[0]),n)
        self.assertEqual(adaptive_limit({"error":55,"ok":5},120),20)
        self.assertEqual(adaptive_limit({"pending":11},120),20)
        self.assertEqual(adaptive_limit({},60),60)

    def test_provider_refusal_stops_all_groups_and_honors_retry_after(self):
        class Response:
            status_code=429
            headers={"Retry-After":"86400"}
        class Refusal(Exception):
            response=Response()
        calls=[]
        def block():
            calls.append(1)
            raise Refusal()
        self.addCleanup(failures.clear); self.addCleanup(provider_guard.clear)
        with patch("shared.time.time",return_value=1000):
            with self.assertRaises(ProviderLimitError):request("history",block)
            self.assertEqual(failures["global"][1],87400)
            self.assertEqual(provider_guard["reason"],"429")
            with self.assertRaises(ProviderLimitError):request("metadata",block)
            self.assertEqual(len(calls),1)
