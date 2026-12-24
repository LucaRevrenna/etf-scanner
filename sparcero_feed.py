"""Sparcero research ingestion for ETF Scanner; no adjusted bars or live signals.

Consumes the existing official ETFplus/Xetra catalogue. Raw OHLCV stays in
memory and is structurally separate from scanner.py's adjusted-price funds.
Only aggregate diagnostics are emitted. Never imports or calls yfinance.
"""
import argparse
import datetime as dt
import json
import os
import time
from dataclasses import dataclass
from pathlib import Path

from sparcero_probe import Api, ProbeError, eod_summary
from sparcero_quality import audit_history, expected_sessions

ATTRIBUTION = "Market data by Sparcero"
VENUE_START = {"XMIL": dt.date(2025, 10, 10), "XETR": dt.date(2025, 9, 10)}
MAX_BATCH = 60


@dataclass(frozen=True)
class Listing:
    symbol: str
    isin: str
    mic: str
    currency: str = "EUR"


def listing_from_catalog(row):
    from scanner import valid_isin, safe_symbol
    if row.get("currency") != "EUR" or not valid_isin(row.get("isin")):
        raise ValueError("Invalid catalogue listing")
    symbol = safe_symbol(row["symbol"])
    venue = row.get("listing_mic")
    # ETFP is the curated Borsa Italiana market segment; request its operating MIC.
    if venue == "ETFP" and symbol.endswith(".MI") and row.get("product_type") == "UCITS ETF":
        mic = "XMIL"
    elif venue == "XETR" and symbol.endswith(".DE") and row.get("product_type") == "ETF":
        mic = "XETR"
    else:
        raise ValueError("Unsupported or contradictory listing")
    return Listing(symbol, row["isin"], mic)


def plan_batch(config, milan_limit=10, xetra_limit=10, xetra_offset=0):
    """Deduplicate by ISIN; prefer the verified Milan listing; bounded batches."""
    if (type(milan_limit) is not int or type(xetra_limit) is not int
            or type(xetra_offset) is not int or min(milan_limit, xetra_limit, xetra_offset) < 0
            or not 1 <= milan_limit + xetra_limit <= MAX_BATCH):
        raise ValueError("Invalid batch")
    listings = [listing_from_catalog(r) for r in config["universe"]]
    milan = sorted((x for x in listings if x.mic == "XMIL"),
                   key=lambda x: (x.symbol != config["benchmark"], x.symbol))
    xetra = sorted((x for x in listings if x.mic == "XETR"), key=lambda x: (x.isin, x.symbol))
    seen = set()
    def unique(rows):
        result = []
        for x in rows:
            if x.isin not in seen:
                seen.add(x.isin)
                result.append(x)
        return result
    milan = unique(milan)
    xetra = unique(xetra)
    return milan[:milan_limit] + xetra[xetra_offset:xetra_offset + xetra_limit]


def raw_series(listing, payload, cutoff, sessions):
    """Validate existing OHLCV only. Do not invent Adj Close or missing sessions."""
    if not isinstance(payload, dict) or not isinstance(payload.get("EUR", {}), dict):
        raise ProbeError("Unexpected EOD schema")
    quality = audit_history(payload, cutoff, sessions)
    allowed_dates = {str(d) for d in sessions if d <= cutoff}
    rows = []
    for date, row in sorted(payload.get("EUR", {}).items()):
        if date not in allowed_dates:
            continue
        if eod_summary({"EUR": {date: row}}, cutoff)["bars"] != 1:
            continue
        rows.append({"date": date, **{k: row[k] for k in ("o", "h", "l", "c", "v")}})
    return {
        "schema": 1, "source": "Sparcero MiFID II", "attribution": ATTRIBUTION,
        "listing": {"symbol": listing.symbol, "isin": listing.isin, "mic": listing.mic,
                    "currency": listing.currency},
        "raw_ohlcv": rows, "price_adjustment": "unadjusted", "quality": quality,
        "research_only": True, "operational": False,
        "blocking_reasons": [
            "independent_reference_not_verified", "corporate_actions_not_verified",
            "adjusted_returns_not_verified", "persistence_not_approved",
        ],
    }


def compare_closing_reference(series, reference):
    """Compare one independently obtained closing row of the exact listing/date.

    Reference is injected privately; no scraping, no assumptions about an
    unmatched listing, and no inferred corporate action or operational upgrade.
    """
    import math
    identity = series["listing"]
    if any(reference.get(k) != identity[k] for k in ("isin", "mic", "currency")):
        return "identity_mismatch"
    date = reference.get("date")
    bar = next((r for r in series["raw_ohlcv"] if r["date"] == date), None)
    if not bar:
        return "session_missing"
    close = reference.get("close")
    if (not isinstance(close, (int, float)) or isinstance(close, bool)
            or not math.isfinite(close) or close <= 0):
        return "invalid_reference"
    return "match" if math.isclose(close, bar["c"], rel_tol=0.001, abs_tol=0.000001) else "price_mismatch"


def ingest(api, batch, cutoff, calendar=expected_sessions, delay=time.sleep):
    """In-memory collection, stops the block on a provider/network error."""
    if not 1 <= len(batch) <= MAX_BATCH:
        raise ValueError("Empty or excessive batch")
    session_map = {}
    series, stopped = [], False
    for listing in batch:
        if listing.mic not in VENUE_START or listing.currency != "EUR":
            raise ValueError("Unsupported venue or currency")
        start = VENUE_START[listing.mic]
        if cutoff < start:
            raise ValueError("Cutoff before provider coverage")
        if listing.mic not in session_map:
            session_map[listing.mic] = calendar(listing.mic, str(start), cutoff)
        try:
            payload = api.request("eod", {"isin": listing.isin, "operatingVenue": listing.mic,
                                          "from": str(start), "to": str(cutoff)})
            series.append(raw_series(listing, payload, cutoff, session_map[listing.mic]))
        except ProbeError:
            stopped = True
            break
        delay(0.25)
    return series, stopped


def diagnostics(batch, records, stopped):
    """Public/log-safe aggregate; no price, symbol, ISIN, holdings or secret."""
    by_venue = {}
    for mic in sorted(VENUE_START):
        matched = [r for r in records if r["listing"]["mic"] == mic]
        lengths = [len(r["raw_ohlcv"]) for r in matched]
        by_venue[mic] = {
            "planned": sum(x.mic == mic for x in batch), "completed": len(matched),
            "nonempty": sum(n > 0 for n in lengths), "bars": sum(lengths),
            "min_bars": min(lengths, default=0), "max_bars": max(lengths, default=0),
            "calendar_pass": sum(r["quality"]["calendar_pass"] for r in matched),
            "zero_volume_series": sum(r["quality"]["zero_volume_sessions"] > 0 for r in matched),
            "raw_discontinuity_series": sum(r["quality"]["large_raw_moves"] > 0 for r in matched),
        }
    return {
        "provider": "Sparcero", "attribution": ATTRIBUTION, "mode": "research_ingestion",
        "planned": len(batch), "completed": len(records),
        "deferred": len(batch) - len(records), "provider_stopped": stopped,
        "venues": by_venue, "price_adjustment": "unadjusted", "operational": False,
        "persistent_histories": 0, "new_signals": 0,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--milan-limit", type=int, default=10)
    parser.add_argument("--xetra-limit", type=int, default=10)
    parser.add_argument("--xetra-offset", type=int, default=0)
    parser.add_argument("--catalog-file", type=Path)
    args = parser.parse_args()
    try:
        from catalog_discovery import import_xetra, download
        api = Api(os.environ.get("SPARCERO_API_KEY"))
        seed = json.loads((Path(__file__).parent / "config/universe.json").read_text())
        config, _ = import_xetra(args.catalog_file.read_bytes() if args.catalog_file else download(), seed)
        batch = plan_batch(config, args.milan_limit, args.xetra_limit, args.xetra_offset)
        # Conservative cutoff: never admit the ongoing local trading day.
        cutoff = dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=1)
        records, stopped = ingest(api, batch, cutoff)
        report = diagnostics(batch, records, stopped)
        print(json.dumps(report, indent=2))
        if stopped or not records or not any(r["quality"]["calendar_pass"] for r in records):
            return 1
        return 0
    except (ValueError, KeyError, TypeError, ProbeError, OSError):
        print("Sparcero research ingestion blocked; no data saved")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
