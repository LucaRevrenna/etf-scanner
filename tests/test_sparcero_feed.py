import datetime as dt
import json
import unittest

from sparcero_feed import (Listing, listing_from_catalog, plan_batch, ingest,
                           diagnostics, raw_series, compare_closing_reference)
from sparcero_probe import ProbeError

SWDA = "IE00B4L5Y983"
VUAA = "IE00BFMXXD54"
XNAS = "IE00BMFKG444"
D = dt.date(2026, 12, 21)
BAR = {"o": 100, "h": 102, "l": 99, "c": 101, "v": 20}
MIL = Listing("SWDA.MI", SWDA, "XMIL")
XETR = Listing("XNAS.DE", XNAS, "XETR")


def row(symbol, isin, venue):
    return {"symbol": symbol, "isin": isin, "listing_mic": venue, "currency": "EUR",
            "product_type": "UCITS ETF" if venue == "ETFP" else "ETF"}


class FakeApi:
    def __init__(self, fail_at=None):
        self.calls = []
        self.fail_at = fail_at
    def request(self, route, params):
        self.calls.append((route, params))
        if self.fail_at == len(self.calls):
            raise ProbeError("quota")
        return {"EUR": {str(D): BAR}}


class TestSparceroFeed(unittest.TestCase):
    def test_exact_operating_venue(self):
        self.assertEqual(listing_from_catalog(row("SWDA.MI", SWDA, "ETFP")), MIL)
        self.assertEqual(listing_from_catalog(row("XNAS.DE", XNAS, "XETR")), XETR)
        with self.assertRaises(ValueError):
            listing_from_catalog(row("SWDA.MI", SWDA, "XETR"))

    def test_prefer_milan_even_when_not_in_current_block(self):
        config = {"benchmark": "SWDA.MI", "universe": [
            row("SWDA.MI", SWDA, "ETFP"), row("VUAA.MI", VUAA, "ETFP"),
            row("VUAA.DE", VUAA, "XETR"), row("XNAS.DE", XNAS, "XETR")]}
        self.assertEqual(plan_batch(config, 1, 3), [MIL, XETR])
        self.assertEqual(plan_batch(config, 1, 3, 1), [MIL])

    def test_raw_only_and_no_future_or_non_session(self):
        data = {"EUR": {str(D): BAR, str(D + dt.timedelta(days=1)): BAR,
                        str(D - dt.timedelta(days=1)): BAR}}
        result = raw_series(MIL, data, D, [D])
        self.assertEqual(len(result["raw_ohlcv"]), 1)
        self.assertEqual(result["raw_ohlcv"][0]["c"], 101)
        self.assertNotIn("bars", result)
        self.assertNotIn("Adj Close", result["raw_ohlcv"][0])
        self.assertFalse(result["operational"])
        self.assertTrue(result["research_only"])
        self.assertFalse(result["quality"]["adjusted_returns_verified"])

    def test_reference_exact_listing_only_no_promotion(self):
        series = raw_series(MIL, {"EUR": {str(D): BAR}}, D, [D])
        ref = {"isin": SWDA, "mic": "XMIL", "currency": "EUR", "date": str(D), "close": 101}
        self.assertEqual(compare_closing_reference(series, ref), "match")
        self.assertEqual(compare_closing_reference(series, {**ref, "mic": "XETR"}), "identity_mismatch")
        self.assertEqual(compare_closing_reference(series, {**ref, "close": 99}), "price_mismatch")
        self.assertFalse(series["operational"])

    def test_api_pairs_catalogue_not_ticker_no_fallback(self):
        api = FakeApi()
        records, stopped = ingest(api, [MIL, XETR], D, lambda *x: [D], lambda _: None)
        self.assertFalse(stopped)
        self.assertEqual(len(records), 2)
        self.assertEqual(api.calls[0][1]["operatingVenue"], "XMIL")
        self.assertEqual(api.calls[1][1]["operatingVenue"], "XETR")
        self.assertEqual(api.calls[0][1]["isin"], SWDA)

    def test_quota_stops_no_retry_and_no_signal(self):
        api = FakeApi(fail_at=2)
        batch = [MIL, XETR, MIL]
        records, stopped = ingest(api, batch, D, lambda *x: [D], lambda _: None)
        self.assertTrue(stopped)
        self.assertEqual(len(api.calls), 2)
        report = diagnostics(batch, records, stopped)
        self.assertEqual(report["deferred"], 2)
        self.assertEqual(report["persistent_histories"], 0)
        self.assertEqual(report["new_signals"], 0)
        self.assertFalse(report["operational"])
        self.assertNotIn(SWDA, json.dumps(report))
        self.assertNotIn("SWDA", json.dumps(report))

    def test_zero_volume_is_flagged_not_adjusted(self):
        data = {"EUR": {str(D): {**BAR, "v": 0}}}
        record = raw_series(MIL, data, D, [D])
        self.assertEqual(record["quality"]["zero_volume_sessions"], 1)
        self.assertFalse(record["operational"])

    def test_incomplete_bar_excluded(self):
        data = {"EUR": {str(D): {**BAR, "incomplete": True}}}
        record = raw_series(MIL, data, D, [D])
        self.assertEqual(record["raw_ohlcv"], [])


if __name__ == "__main__":
    unittest.main()
