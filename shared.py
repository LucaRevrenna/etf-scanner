"""Selected, adapted PRE-PUMP SCANNER 5.0.1 helpers.
Source: LucaRevrenna/pre-pump-scanner-test, tree 6b6358d2157b01946d7d2cfe9248732b546388ca.
No original runtime data or configuration copied.
"""
import os, tempfile, time, datetime as dt
from email.utils import parsedate_to_datetime
from pathlib import Path

def atomic(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        try:
            f.write(raw)
            f.flush()
            os.fsync(f.fileno())
            os.replace(f.name, path)
        finally:
            Path(f.name).unlink(missing_ok=True)


class ProviderError(ValueError):
    pass


class ProviderLimitError(ProviderError):
    """Provider refused access; do not make further requests in this run."""


failures = {}
provider_guard = {}


def suspend_provider(reason, exc):
    # A provider refusal is not an ordinary missing quote. Use a conservative
    # floor; never resume before any longer Retry-After given by the provider.
    now = time.time()
    delay = 6 * 3600 if reason == "429" else 24 * 3600
    headers = getattr(getattr(exc, "response", None), "headers", {}) or {}
    retry = headers.get("Retry-After")
    if retry:
        try:
            delay = max(delay, float(retry))
        except (ValueError, TypeError):
            try:
                delay = max(delay, parsedate_to_datetime(retry).timestamp() - now)
            except (ValueError, TypeError, OverflowError):
                pass
    until = now + delay
    failures["global"] = (1, until)
    provider_guard.update(reason=reason, resume_after=dt.datetime.fromtimestamp(until, dt.timezone.utc).isoformat())


def request(group, fn):
    count, until = failures.get(group, (0, 0))
    if failures.get("global", (0, 0))[1] > time.time():
        raise ProviderLimitError("Fornitore sospeso; tentativo rinviato")
    if until > time.time():
        raise ProviderError(f"Fornitore sospeso temporaneamente ({group})")
    for attempt in range(3):
        try:
            result = fn()
            if (
                result is None
                or getattr(result, "empty", False)
                or isinstance(result, dict)
                and not result
            ):
                raise ProviderError("Risposta vuota")
            failures.pop(group, None)
            return result
        except Exception as exc:
            code = getattr(getattr(exc, "response", None), "status_code", None)
            msg = str(exc).lower()
            reason = str(
                code
                or next(
                    (
                        x
                        for x in ("401", "403", "429", "500", "502", "503", "504")
                        if x in msg
                    ),
                    "",
                )
            )
            if "rate" in type(exc).__name__.lower():
                reason = "429"
            if isinstance(exc, TimeoutError) or "timeout" in msg or "timed out" in msg:
                reason = "timeout"
            if reason in ("401", "403", "429"):
                suspend_provider(reason, exc)
                raise ProviderLimitError(f"Yahoo {group}: {reason}; raccolta sospesa") from exc
            if attempt == 2:
                count += 1
                failures[group] = (
                    count,
                    time.time() + 120 if count >= 4 or reason == "429" else 0,
                )
                raise ProviderError(
                    f"Yahoo {group}: {reason or type(exc).__name__}"
                ) from exc
            time.sleep(2**attempt)




