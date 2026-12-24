"""Read-only session and discontinuity diagnostics; never a trade signal."""
import datetime as dt
from sparcero_probe import eod_summary

MIN_SESSIONS = 220
LARGE_MOVE = 0.20

def expected_sessions(mic, start, cutoff):
    """Past sessions only, according to the exchange calendar library."""
    import exchange_calendars as xc
    cal = xc.get_calendar(mic)
    return [s.date() for s in cal.sessions_in_range(start, str(cutoff))]

def audit_history(payload, cutoff, sessions):
    """No price/date series leave memory. No dividend/split inference."""
    summary = eod_summary(payload, cutoff)
    expected = sorted(set(d for d in sessions if d <= cutoff))
    raw = payload.get("EUR", {}) if isinstance(payload, dict) else {}
    bars = {}
    for date, row in raw.items():
        if eod_summary({"EUR": {date: row}}, cutoff)["bars"]:
            bars[dt.date.fromisoformat(date)] = row
    expected_set = set(expected)
    valid = set(bars) & expected_set
    ordered = sorted(valid)
    active = [d for d in expected if ordered and d >= ordered[0]]
    missing_active = len(set(active) - valid)
    missing_initial = len(expected) - len(active) if ordered else None
    off_calendar = len(set(bars) - expected_set)
    latest_present = bool(expected and expected[-1] in valid)
    zero_volume = sum(bars[d]["v"] == 0 for d in valid)
    # Check only consecutive exchange sessions; missing sessions cannot be bridged.
    large_moves = 0
    for a, b in zip(expected, expected[1:]):
        if a in valid and b in valid:
            if abs(bars[b]["c"] / bars[a]["c"] - 1) >= LARGE_MOVE:
                large_moves += 1
    calendar_pass = bool(len(valid) >= MIN_SESSIONS and latest_present
                         and missing_active == 0 and off_calendar == 0
                         and summary["malformed"] == 0 and summary["incomplete"] == 0)
    return {
        "expected_sessions": len(expected), "valid_sessions": len(valid),
        "missing_initial_sessions": missing_initial,
        "missing_since_first_valid": missing_active if ordered else None,
        "off_calendar_rows": off_calendar, "latest_expected_present": latest_present,
        "zero_volume_sessions": zero_volume, "large_raw_moves": large_moves,
        "calendar_pass": calendar_pass,
        "needs_discontinuity_review": bool(large_moves or zero_volume),
        "independent_reference_verified": False,
        "corporate_actions_verified": False,
        "adjusted_returns_verified": False, "operational": False,
    }

def aggregate_audits(reports):
    return {
        "sample": len(reports),
        "calendar_pass": sum(r["calendar_pass"] for r in reports),
        "missing_latest": sum(not r["latest_expected_present"] for r in reports),
        "with_active_gaps": sum((r["missing_since_first_valid"] or 0) > 0 for r in reports),
        "with_off_calendar_rows": sum(r["off_calendar_rows"] > 0 for r in reports),
        "with_large_raw_moves": sum(r["large_raw_moves"] > 0 for r in reports),
        "with_zero_volume": sum(r["zero_volume_sessions"] > 0 for r in reports),
        "independent_reference_verified": False, "corporate_actions_verified": False,
        "adjusted_returns_verified": False, "operational": False,
    }
