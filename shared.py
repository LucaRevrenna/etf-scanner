"""Selected, adapted PRE-PUMP SCANNER 5.0.1 helpers.
Source: LucaRevrenna/pre-pump-scanner-test, tree 6b6358d2157b01946d7d2cfe9248732b546388ca.
No original runtime data or configuration copied.
"""
import os, tempfile, time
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


failures = {}


def request(group, fn):
    count, until = failures.get(group, (0, 0))
    if max(until, failures.get("global", (0, 0))[1]) > time.time():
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
            if reason in ("401", "403", "429") or attempt == 2:
                if reason == "429":
                    failures["global"] = (1, time.time() + 120)
                count += 1
                failures[group] = (
                    count,
                    time.time() + 120 if count >= 4 or reason == "429" else 0,
                )
                raise ProviderError(
                    f"Yahoo {group}: {reason or type(exc).__name__}"
                ) from exc
            time.sleep(2**attempt)



