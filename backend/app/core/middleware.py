import json
import logging
import sys
import threading
import time
import uuid
from collections import defaultdict, deque
from functools import lru_cache

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

log = logging.getLogger("campcart")


class JsonFormatter(logging.Formatter):
    _skip = set(logging.LogRecord("", 0, "", 0, "", None, None).__dict__) | {"message", "asctime"}

    def format(self, record: logging.LogRecord) -> str:
        data = {"ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"), "level": record.levelname,
                "msg": record.getMessage(), "logger": record.name}
        data.update({k: v for k, v in record.__dict__.items() if k not in self._skip})
        if record.exc_info:
            data["exc"] = self.formatException(record.exc_info)
        return json.dumps(data, default=str)


def configure_logging(level: str) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)


class RateLimiter:
    """Sliding-window limiter kept in process memory.

    Good enough for a single Render instance. With several instances, move this to Redis/Key Value.
    """

    def __init__(self, per_minute: int):
        self.per_minute = per_minute
        self.hits: dict[str, deque] = defaultdict(deque)
        self.lock = threading.Lock()

    def allow(self, key: str, limit: int | None = None) -> bool:
        limit = limit or self.per_minute
        now = time.monotonic()
        with self.lock:
            q = self.hits[key]
            while q and now - q[0] > 60:
                q.popleft()
            if len(q) >= limit:
                return False
            q.append(now)
            return True


# Tighter limits for endpoints attackers would hammer.
STRICT_PATHS = {"/api/v1/orders/checkout": 10, "/api/v1/complaints": 10, "/api/v1/seller/apply": 5}


@lru_cache(maxsize=4096)
def _token_subject(token: str) -> str | None:
    """User id of a correctly signed token, used only to pick the rate-limit bucket (auth is checked again later)."""
    from app.core.security import decode_token
    try:
        return decode_token(token).get("sub")
    except Exception:   # noqa: BLE001 - any bad token is simply limited by IP
        return None


async def _limit_key(request: Request, ip: str) -> str:
    """Signed-in users are limited per account, everyone else per IP. A whole campus often shares one
    public IP (college Wi-Fi), so limiting signed-in students by IP would lock them all out together."""
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer ") and len(auth) < 4096:
        sub = await run_in_threadpool(_token_subject, auth[7:].strip())
        if sub:
            return f"user:{sub}"
    return f"ip:{ip}"


def install_middleware(app: FastAPI, per_minute: int) -> None:
    limiter = RateLimiter(per_minute)
    app.state.rate_limiter = limiter

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
        start = time.perf_counter()
        # The last X-Forwarded-For entry is the one added by our own proxy (Render); earlier ones
        # are client-controlled and could be spoofed to dodge rate limits.
        ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "?").split(",")[-1].strip()
        request.state.ip = ip

        if request.method != "OPTIONS" and request.url.path != "/health":
            limit = STRICT_PATHS.get(request.url.path) if request.method == "POST" else None
            key = f"{await _limit_key(request, ip)}:{request.url.path if limit else '*'}"
            if not limiter.allow(key, limit):
                return JSONResponse(status_code=429, headers={"Retry-After": "60"},
                                    content={"error": {"code": "rate_limited", "message": "Too many requests. Try again shortly."}})

        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = response.headers.get("Cache-Control", "no-store")
        log.info("request", extra={
            "request_id": request_id, "method": request.method, "path": request.url.path,
            "status": response.status_code, "ms": round((time.perf_counter() - start) * 1000, 1),
            "user_id": getattr(request.state, "user_id", None),
        })
        return response
