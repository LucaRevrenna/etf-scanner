"""Persistent, bounded Sparcero MiFID II research rotation.

Separate encrypted shards, public aggregate diagnostics only. Never opens
Yahoo archives, writes operative market.json, or promotes raw prices to
adjusted returns, PAC, signals or the virtual portfolio.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import random
import time
from pathlib import Path
from catalog_discovery import import_xetra, download
from data_vault import seal, unseal
from shared import atomic
from sparcero_feed import ATTRIBUTION, MAX_BATCH, VENUE_START, listing_from_catalog, raw_series
from sparcero_probe import Api, ProbeError
from sparcero_quality import expected_sessions

ROOT = Path(__file__).resolve().parent
POLICY = ROOT / "config/sparcero-collection.json"
DIR = ROOT / "archive/sparcero"
REPORT = ROOT / "docs/sparcero-status.json"
SEED = ROOT / "config/universe.json"
SHARDS = 16
SCHEMA = 1
KIND = "sparcero-raw-research-shard"
LICENCE = "https://sparcero.com/mifid-ii-data-licence/"
DOCS = "https://sparcero.com/documentation/mifid-ii-api/"
UTC = dt.timezone.utc

def json_bytes(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()

def read_policy(path=POLICY):
    p = json.loads(path.read_text())
    if (p.get("schema") != 1 or p.get("enabled") is not True or
        p.get("provider") != "Sparcero MiFID II" or p.get("licence") != LICENCE or
        p.get("api_documentation") != DOCS or p.get("raw_only") is not True or
        p.get("purpose") != "personal non-commercial research, free of charge" or
        p.get("strategy") != "sector_dynamic" or
        type(p.get("dynamic_limit")) is not int or not 1 <= p["dynamic_limit"] <= 150 or
        p.get("watch_horizon_days") != 180 or
        type(p.get("batch_target")) is not int or not 1 <= p["batch_target"] <= MAX_BATCH):
        raise ValueError("Sparcero policy disabled or invalid")
    return p

def key(listing):
    if isinstance(listing, dict):
        return listing["mic"] + ":" + listing["isin"]
    return listing.mic + ":" + listing.isin

def shard(k):
    return hashlib.sha256(k.encode()).digest()[0] % SHARDS

def universe(config):
    """One EUR listing per ISIN; curated Milan takes priority, then Xetra."""
    listings = [listing_from_catalog(r) for r in config["universe"]]
    ordered = sorted(listings, key=lambda x: (
        x.mic != "XMIL", x.symbol != config["benchmark"], shard(key(x)), x.isin, x.symbol))
    chosen = {}
    for x in ordered:
        chosen.setdefault(x.isin, x)
    return list(chosen.values())

def select(listings, attempts, cutoff, limit, benchmark):
    """Never re-fetch already attempted today; prioritize unseen, then oldest attempt."""
    candidates = []
    for x in listings:
        a = attempts.get(key(x), {})
        if a.get("cutoff") == str(cutoff):
            continue
        candidates.append(x)
    return sorted(candidates, key=lambda x: (
        key(x) in attempts,
        attempts.get(key(x), {}).get("at", ""),
        x.mic != "XMIL", x.symbol != benchmark, shard(key(x)), x.isin, x.symbol))[:limit]

def report_load(path):
    if not path.exists():
        return {}
    report = json.loads(path.read_text())
    if (report.get("schema") != SCHEMA or report.get("provider") != "Sparcero" or
        report.get("operational") is not False):
        raise ValueError("Invalid research diagnostic")
    return report

def load_archive(directory, phrase):
    funds, attempts = {}, {}
    if directory.exists():
        for path in directory.glob("*.sealed.json"):
            name = path.name.split(".")[0]
            idx = int(name)
            if not 0 <= idx < SHARDS or path.name != f"{idx:02d}.sealed.json":
                raise ValueError("Unknown archive shard")
            data = unseal(json.loads(path.read_text()), phrase)
            if data.get("kind") != KIND or data.get("shard") != idx:
                raise ValueError("Incompatible archive")
            for r in data["funds"]:
                k = key(r["listing"])
                if shard(k) != idx or k in funds or r["research_only"] is not True or r["operational"] is not False:
                    raise ValueError("Invalid historical record")
                funds[k] = r
            for k, a in data["attempts"].items():
                if shard(k) != idx or k in attempts:
                    raise ValueError("Invalid rotation checkpoint")
                attempts[k] = a
    if not set(funds) <= set(attempts):
        raise ValueError("Partial rotation checkpoint")
    return funds, attempts

def save_archive(directory, phrase, funds, attempts, changed):
    # Stage and authenticate all changed envelopes before replacing any local file.
    pending = {}
    for i in sorted(changed):
        data = {"project": "etf-scanner", "schema": SCHEMA, "kind": KIND,
                "shard": i, "attribution": ATTRIBUTION,
                "funds": [funds[k] for k in sorted(funds) if shard(k) == i],
                "attempts": {k: attempts[k] for k in sorted(attempts) if shard(k) == i}}
        envelope = seal(data, phrase)
        if unseal(envelope, phrase) != data:
            raise ValueError("Archive authentication round-trip failed")
        pending[i] = json_bytes(envelope)
    for i, raw in pending.items():
        atomic(directory / f"{i:02d}.sealed.json", raw)

def collect(api, batch, funds, attempts, cutoff, now, calendar=expected_sessions,
            delay=time.sleep, clock=time.monotonic):
    """Only genuine response rows. Preserve the prior series on empty/regressed data."""
    changed, completed, errors, regressions, revisions = set(), 0, 0, 0, 0
    sessions, stored, guard = {}, 0, None
    started = clock()
    deadline = started + 720
    for x in batch:
        if clock() >= deadline:
            break
        k = key(x)
        if x.mic not in sessions:
            sessions[x.mic] = calendar(x.mic, str(VENUE_START[x.mic]), cutoff)
        try:
            data = api.request("eod", {"isin": x.isin, "operatingVenue": x.mic,
                "from": str(VENUE_START[x.mic]), "to": str(cutoff)})
            if not isinstance(data, dict):
                raise ProbeError("Unexpected response")
            r = raw_series(x, data, cutoff, sessions[x.mic])
        except ProbeError as exc:
            # No retry or rotation past failing provider; next scheduled run honors guard.
            seconds = max(6 * 3600, int(getattr(exc, "retry_after", 0) or 0))
            if getattr(exc, "status", None) in (401, 403, 410):
                seconds = max(seconds, 24 * 3600)
            guard = {"resume_after": (now + dt.timedelta(seconds=seconds+max(0,int(clock()-started)))).isoformat(),
                     "reason": "provider_http_" + str(exc.status) if getattr(exc,"status",None) else "provider_or_network"}
            break
        completed += 1
        changed.add(shard(k))
        old = funds.get(k)
        new_bars = {b["date"]: b for b in r["raw_ohlcv"]}
        old_bars = {b["date"]: b for b in old["raw_ohlcv"]} if old else {}
        status = "empty"
        if not new_bars:
            errors += 1
        elif not set(old_bars) <= set(new_bars):
            status = "regression_preserved"
            regressions += 1
        else:
            revised = sum(new_bars[d] != b for d, b in old_bars.items())
            revisions += revised
            r["blocking_reasons"] = [s for s in r["blocking_reasons"] if s != "persistence_not_approved"]
            r["collected_at"] = now.isoformat()
            r["cutoff"] = str(cutoff)
            r["revised_rows"] = revised
            funds[k] = r
            status = "stored"
            stored += 1
        attempts[k] = {"at": now.isoformat(), "cutoff": str(cutoff), "status": status}
        delay(0.55 + random.random() * 0.35)
    return changed, {"planned": len(batch), "completed": completed, "stored": stored,
        "empty": errors, "regressions_preserved": regressions, "revised_rows": revisions,
        "deferred": len(batch)-completed}, guard

def make_report(listings, funds, attempts, batch, guard, cutoff, now, previous, catalogue):
    active = {key(x): x for x in listings}
    records = [funds[k] for k in active if k in funds]
    attempted = sum(k in attempts for k in active)
    complete = len(records)
    by_venue = {}
    for mic in VENUE_START:
        keys = [k for k,x in active.items() if x.mic == mic]
        by_venue[mic] = {"catalogue": len(keys), "attempted": sum(k in attempts for k in keys),
                         "stored_histories": sum(k in funds for k in keys)}
    return {"schema": SCHEMA, "provider": "Sparcero", "attribution": ATTRIBUTION,
          "licence": LICENCE, "collection_mode": "raw_research_archive", "operational": False,
          "price_adjustment": "unadjusted", "state": "provider_cooldown" if guard else "active",
          "updated_at": now.isoformat(), "cutoff": str(cutoff), "catalogue_date": catalogue.get("source_date"),
          "catalogue": len(active), "attempted_distinct": attempted, "remaining": len(active)-attempted,
          "stored_histories": complete, "archived_inactive_histories": len(funds)-complete,
          "bars_total": sum(len(r["raw_ohlcv"]) for r in records),
          "calendar_pass_at_collection": sum(r["quality"]["calendar_pass"] for r in records),
          "calendar_pass_current_cutoff": sum(r["quality"]["calendar_pass"] and r["cutoff"] == str(cutoff) for r in records),
          "zero_volume_series": sum(r["quality"]["zero_volume_sessions"] > 0 for r in records),
          "raw_discontinuity_series": sum(r["quality"]["large_raw_moves"] > 0 for r in records),
          "updated_this_cutoff": sum(r["cutoff"] == str(cutoff) for r in records),
          "latest_stored_session": max((r["raw_ohlcv"][-1]["date"] for r in records), default=None),
          "last_batch": batch, "venues": by_venue, "provider_guard": guard,
          "batch_target": MAX_BATCH, "runs_per_day": 4, "archive_active": True,
          "last_success_at": now.isoformat() if batch["stored"] else previous.get("last_success_at"),
          "new_signals": 0}

def run(phrase, api, config, catalogue, now, policy, directory=DIR, report_path=REPORT,
        calendar=expected_sessions, delay=time.sleep):
    previous = report_load(report_path)
    guard = previous.get("provider_guard") or {}
    if guard.get("resume_after") and dt.datetime.fromisoformat(guard["resume_after"]) > now:
        return None
    # Deliberately exclude the entire running calendar day (UTC date is conservative in Europe).
    cutoff = now.date() - dt.timedelta(days=1)
    funds, attempts = load_archive(directory, phrase)
    if previous.get("archive_active") and previous.get("stored_histories", 0) + previous.get("archived_inactive_histories", 0) > len(funds):
        raise ValueError("Missing prior archive shards")
    if previous.get("archive_active") and previous.get("attempted_distinct", 0) > len(attempts):
        raise ValueError("Missing prior rotation state")
    listings = universe(config)
    if not listings:
        raise ValueError("Empty catalogue")
    limit = policy["batch_target"]
    last = previous.get("last_batch") or {}
    if (last.get("completed", 0) >= 20 and last.get("empty", 0) / last["completed"] >= .9) or last.get("deferred", 0) >= 10:
        limit = min(limit, 20)
    batch = select(listings, attempts, cutoff, limit, config["benchmark"])
    if not batch:
        return None
    changed, stats, guard = collect(api, batch, funds, attempts, cutoff, now, calendar, delay)
    report = make_report(listings, funds, attempts, stats, guard, cutoff, now, previous, catalogue)
    report["batch_target"] = limit
    save_archive(directory, phrase, funds, attempts, changed)
    atomic(report_path, json_bytes(report))
    return report

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog-file", type=Path)
    args = parser.parse_args()
    try:
        # Validate all credentials/policy/previous checkpoint before any feed calls.
        policy = read_policy()
        phrase = os.environ.get("ETF_DATA_PASSPHRASE")
        if not phrase or not 20 <= len(phrase) <= 256:
            raise ValueError("Missing encryption secret")
        api = Api(os.environ.get("SPARCERO_API_KEY"))
        now = dt.datetime.now(UTC)
        previous = report_load(REPORT)
        until = (previous.get("provider_guard") or {}).get("resume_after")
        if until and dt.datetime.fromisoformat(until) > now:
            print("Sparcero cooldown: no requests"); return 0
        # The catalogue is reference data; no Yahoo requests and no reference rows published.
        seed = json.loads(SEED.read_text())
        config, catalogue = import_xetra(args.catalog_file.read_bytes() if args.catalog_file else download(), seed, now.date())
        from sector_strategy import run_sector
        result = run_sector(phrase, api, config, catalogue, now, policy)
        print(json.dumps(result, ensure_ascii=False) if result else "No eligible batch; no changes")
        return 0
    except Exception:
        # Never log exception details (could include URL or raw payload).
        print("Sparcero collection blocked; prior committed checkpoint retained")
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
