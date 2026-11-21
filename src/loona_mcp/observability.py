"""In-memory activity + log ring buffers for the Inbox and Logs surfaces.

Both buffers are process-local, bounded, and lock-guarded. They exist so the
webapp can show recent tool-call activity (Inbox) and server log output (Logs)
without reading files off disk.
"""

from __future__ import annotations

import collections
import datetime
import logging
import threading
import time

_STARTED_AT = time.time()

_activity: collections.deque[dict] = collections.deque(maxlen=200)
_logs: collections.deque[dict] = collections.deque(maxlen=500)
_lock = threading.Lock()
_installed = False


def uptime_seconds() -> float:
    return time.time() - _STARTED_AT


def record_activity(kind: str, summary: str, detail: str | None = None) -> None:
    with _lock:
        _activity.appendleft(
            {
                "ts": datetime.datetime.now(datetime.UTC).isoformat(),
                "kind": kind,
                "summary": summary,
                "detail": detail,
            }
        )


def get_activity(limit: int = 100) -> list[dict]:
    with _lock:
        return list(_activity)[: max(0, min(limit, 200))]


def get_logs(limit: int = 200) -> list[dict]:
    with _lock:
        return list(_logs)[: max(0, min(limit, 500))]


class _RingHandler(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        try:
            message = record.getMessage()
        except Exception:
            message = "<unformattable log record>"
        with _lock:
            _logs.appendleft(
                {
                    "ts": datetime.datetime.fromtimestamp(record.created, tz=datetime.UTC).isoformat(),
                    "level": record.levelname,
                    "logger": record.name,
                    "message": message,
                }
            )


def install() -> None:
    """Attach the ring handler to the root logger (idempotent)."""
    global _installed
    if _installed:
        return
    root = logging.getLogger()
    for handler in root.handlers:
        if isinstance(handler, _RingHandler):
            _installed = True
            return
    handler = _RingHandler(level=logging.DEBUG)
    root.addHandler(handler)
    _installed = True
