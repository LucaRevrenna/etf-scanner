"""Read-only Sparcero pilot. No Yahoo, signals, prices on disk, or credential logs."""
import argparse
import datetime as dt
import email.utils
import gzip
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://mifid.sparcero.com/api/1.0/cgi/"
MAX_BYTES = 16 * 1024 * 1024
ISIN = re.compile(r"^[A-Z]{2}[A-Z0-9]{9}[0-9]$")
START = "2025-09-10"
MIC = "XETR"

class ProbeError(Exception):
    def __init__(self, message, status=None, retry_after=0):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after

def retry_seconds(value):
    if not value:
        return 0
    try:
        if value.isdigit():
            return min(int(value), 30 * 86400)
        date = email.utils.parsedate_to_datetime(value)
        return max(0, min(30 * 86400, int((date-dt.datetime.now(dt.timezone.utc)).total_seconds())+1))
    except (ValueError, TypeError, OverflowError):
        return 0

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

class Api:
    def __init__(self, key):
        if not key or any(c.isspace() for c in key):
            raise ProbeError("Configure SPARCERO_API_KEY in the environment")
        self.key = key
        self.opener = urllib.request.build_opener(NoRedirect())
        self.remaining = None
        self.remaining_bytes = None
        self.remaining_minute = None

    def request(self, route, params=None, payload=None):
        if self.remaining is not None and self.remaining <= 0:
            raise ProbeError("Daily quota exhausted; stop", 429, 86400)
        if self.remaining_bytes is not None and self.remaining_bytes <= MAX_BYTES:
            raise ProbeError("Daily byte quota low; stop", 429, 86400)
        if self.remaining_minute is not None and self.remaining_minute <= 0:
            raise ProbeError("Minute quota exhausted; stop", 429, 60)
        url = BASE + route + "/" + ("?" + urllib.parse.urlencode(params) if params else "")
        body = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(url, data=body, headers={
            "Authorization": "Bearer " + self.key,
            "Accept": "application/json",
            "Accept-Encoding": "gzip",
            "Content-Type": "application/json",
            "User-Agent": "ETF-Scanner-Sparcero-research/1.1",
        })
        try:
            with self.opener.open(req, timeout=30) as resp:
                for header, attr in (
                    ("X-RateLimit-Remaining-Day", "remaining"),
                    ("X-RateLimit-Remaining-Minute", "remaining_minute"),
                    ("X-RateLimit-Remaining-Day-Bytes", "remaining_bytes"),
                ):
                    value = resp.headers.get(header)
                    if value is not None and value.isdigit():
                        setattr(self, attr, int(value))
                if resp.headers.get("X-Incomplete", "").lower() == "true":
                    return {}
                if resp.headers.get("Content-Encoding","").lower() == "gzip":
                    with gzip.GzipFile(fileobj=resp) as gz:
                        raw = gz.read(MAX_BYTES + 1)
                else:
                    raw = resp.read(MAX_BYTES + 1)
                if len(raw) > MAX_BYTES:
                    raise ProbeError("Response too large; stop")
                return json.loads(raw)
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return {}
            raise ProbeError("HTTP " + str(error.code) + "; stop without retry", error.code,
                             retry_seconds(error.headers.get("Retry-After"))) from None
        except (urllib.error.URLError, TimeoutError, OSError, ValueError, EOFError):
            raise ProbeError("Network or invalid response; stop without retry") from None

def positive(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value > 0

def recent_coverage(api, isins):
    """Last trade within provider's recent window, NOT long-history coverage."""
    covered = set()
    for i in range(0, len(isins), 500):
        current = isins[i:i+500]
        data = api.request("last-prices", payload={"pairs": [MIC + ":" + x for x in current]})
        if not isinstance(data, dict):
            raise ProbeError("Unexpected last-prices response")
        for isin in current:
            try:
                entry = data[isin][MIC]["EUR"]
                if positive(entry["p"]) and positive(entry["t"]):
                    covered.add(isin)
            except (TypeError, KeyError):
                continue
        time.sleep(0.25)
    return covered

def eod_summary(payload, cutoff):
    """Aggregate only; never treat unadjusted Close as adjusted returns."""
    eur = payload.get("EUR", {}) if isinstance(payload, dict) else {}
    if not isinstance(eur, dict):
        raise ProbeError("Unexpected EOD schema")
    valid, incomplete, malformed, excluded = [], 0, 0, 0
    for date, row in eur.items():
        try:
            parsed = dt.date.fromisoformat(date)
            if str(parsed) != date:
                raise ValueError()
        except (ValueError, TypeError):
            malformed += 1
            continue
        if parsed > cutoff:
            excluded += 1
            continue
        if not isinstance(row, dict):
            malformed += 1
            continue
        if row.get("incomplete", False) is not False:
            incomplete += 1
            continue
        try:
            o,h,l,c,v = [row[k] for k in ("o","h","l","c","v")]
            if (not all(positive(x) for x in (o,h,l,c)) or
                not isinstance(v, (int,float)) or isinstance(v,bool) or
                not math.isfinite(v) or v < 0 or l > min(o,c) or h < max(o,c)):
                raise ValueError()
        except (KeyError, ValueError, TypeError):
            malformed += 1
            continue
        valid.append(date)
    return {"bars": len(valid), "incomplete": incomplete, "malformed": malformed,
            "excluded_after_cutoff": excluded, "first": min(valid, default=None),
            "last": max(valid, default=None)}

def select_sample(isins, curated, benchmark, limit):
    primary = sorted(set(isins) & set(curated))
    secondary = sorted(set(isins) - set(primary))
    if benchmark in primary:
        primary.remove(benchmark)
        primary.insert(0, benchmark)
    return (primary[:(limit+1)//2] + secondary[:limit//2] +
            primary[(limit+1)//2:] + secondary[limit//2:])[:limit]

def run(api, isins, curated, benchmark, limit=20, today=None, quality_sessions=None):
    today = today or dt.datetime.now(dt.timezone.utc).date()
    cutoff = today - dt.timedelta(days=1)
    if not isins or not all(ISIN.fullmatch(x) for x in isins):
        raise ProbeError("Invalid catalogue identities")
    isins = sorted(set(isins))
    covered = recent_coverage(api, isins)
    sample = select_sample(isins, curated, benchmark, limit)
    bars, audits = [], []
    for isin in sample:
        payload = api.request("eod", {"isin": isin, "operatingVenue": MIC, "from": START, "to": str(cutoff)})
        bars.append(eod_summary(payload, cutoff))
        if quality_sessions is not None:
            from sparcero_quality import audit_history
            audits.append(audit_history(payload, cutoff, quality_sessions))
        time.sleep(0.25)
    counts = [x["bars"] for x in bars]
    result = {"provider": "Sparcero", "mic": MIC, "currency": "EUR",
            "mode": "read-only pilot; raw close; not operational",
            "catalogue_xetra_isins": len(isins),
            "curated_overlap_xetra": len(set(isins) & set(curated)),
            "recent_quote_count": len(covered),
            "recent_quote_pct": round(100*len(covered)/len(isins), 2),
            "recent_window_caveat": "absence of recent trade is not absence of historical data",
            "eod_sample": len(sample), "eod_nonempty": sum(n > 0 for n in counts),
            "eod_60plus_bars": sum(n >= 60 for n in counts),
            "eod_220plus_bars": sum(n >= 220 for n in counts),
            "eod_min_bars": min(counts, default=0), "eod_max_bars": max(counts, default=0),
            "incomplete_bars": sum(x["incomplete"] for x in bars),
            "malformed_bars": sum(x["malformed"] for x in bars),
            "earliest": min((x["first"] for x in bars if x["first"]), default=None),
            "latest": max((x["last"] for x in bars if x["last"]), default=None),
            "benchmark_in_xetra_catalog": benchmark in isins,
            "operational": False}
    if quality_sessions is not None:
        from sparcero_quality import aggregate_audits
        result["historical_quality"] = aggregate_audits(audits)
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog-file", type=Path, help="Local official Xetra CSV instead of fresh download")
    parser.add_argument("--sample", type=int, default=20, choices=range(1,61), metavar="1..60")
    parser.add_argument("--validate-sessions", action="store_true", help="Audit against exchange calendar; diagnostic only")
    args = parser.parse_args()
    try:
        api = Api(os.environ.get("SPARCERO_API_KEY"))
        from catalog_discovery import import_xetra, download
        seed = json.loads((Path(__file__).parent / "config/universe.json").read_text())
        raw = args.catalog_file.read_bytes() if args.catalog_file else download()
        xetra, _ = import_xetra(raw, {**seed, "universe": []})
        benchmark = next(x["isin"] for x in seed["universe"] if x["symbol"] == seed["benchmark"])
        today = dt.datetime.now(dt.timezone.utc).date()
        sessions = None
        if args.validate_sessions:
            from sparcero_quality import expected_sessions
            sessions = expected_sessions(MIC, START, today-dt.timedelta(days=1))
        result = run(api, [x["isin"] for x in xetra["universe"]],
                     [x["isin"] for x in seed["universe"]], benchmark, args.sample, today, sessions)
        print(json.dumps(result, indent=2))
    except ProbeError as error:
        print(str(error), file=sys.stderr)
        return 1
    except Exception:
        print("Catalogue or probe error; no data saved", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
