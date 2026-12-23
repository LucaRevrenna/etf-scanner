"""Fail closed: live collection requires documented provider authorization.

No credentials or private contract text belong in the repository. The public
reference is a non-sensitive pointer to an authorization covering automated
access, volume and encrypted long-term storage. Do not set authorized merely
because the technical requests succeed or because a secret exists.
"""
import argparse
import datetime as dt
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
POLICY = ROOT / "docs" / "feed-policy.json"
MARKET = ROOT / "docs" / "market.json"
BATCH_TARGETS = (20, 60, 90, 120)

def load_policy(path=POLICY):
    try:
        p = json.loads(path.read_text())
        if (p.get("schema") == 1 and p.get("state") == "authorized"
                and p.get("provider") == "Yahoo Finance via yfinance"
                and p.get("batch_target") in BATCH_TARGETS
                and isinstance(p.get("authorization_reference"), str)
                and p["authorization_reference"].strip()):
            return p
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    return {"schema": 1, "state": "awaiting_authorization", "batch_target": 60}

def collection_state(policy_path=POLICY, market_path=MARKET, now=None):
    if load_policy(policy_path)["state"] != "authorized":
        return "awaiting_authorization"
    now = now or dt.datetime.now(dt.timezone.utc)
    try:
        if not market_path.exists():
            return "authorized"
        data = json.loads(market_path.read_text())
        guard = data.get("provider_guard") or {}
        if guard.get("resume_after"):
            until = dt.datetime.fromisoformat(guard["resume_after"])
            if until > now:
                return "provider_cooldown"
    except (OSError, ValueError, TypeError, AttributeError):
        return "invalid_checkpoint"
    return "authorized"

def require_authorized():
    state = collection_state()
    if state != "authorized":
        raise RuntimeError("Raccolta prezzi sospesa: " + state)
    return load_policy()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--github-output", action="store_true")
    args = parser.parse_args()
    state = collection_state()
    allowed = state == "authorized"
    print("ETF_FEED_POLICY", state)
    if args.github_output:
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print("allowed=" + ("true" if allowed else "false"), file=out)
        if os.environ.get("GITHUB_STEP_SUMMARY"):
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
                print("### ETF provider preflight\n\nStato: **" + state + "**. "
                      + ("Raccolta consentita dalla configurazione." if allowed else
                         "Nessuna nuova richiesta di mercato; archivio e ultimo aggiornamento invariati."), file=out)
    elif not allowed:
        raise SystemExit(1)

if __name__ == "__main__":
    main()
