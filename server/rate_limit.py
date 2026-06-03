import logging
import time
from dataclasses import dataclass
from typing import Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from upstash_ratelimit.asyncio import Ratelimit, SlidingWindow

from redis_client import redis_client

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RouteRateLimit:
    method: str
    path: str
    limiter: Ratelimit


WHITELIST_IPS: set[str] = {"127.0.0.1", "::1", "localhost"}

ROUTE_LIMITS: tuple[RouteRateLimit, ...] = (
    RouteRateLimit(
        method="POST",
        path="/api/auth/signup",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=5, window=60),
            prefix="rl:auth:signup",
        ),
    ),
    RouteRateLimit(
        method="POST",
        path="/api/auth/login",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=10, window=15, unit="m"),
            prefix="rl:auth:login",
        ),
    ),
    RouteRateLimit(
        method="POST",
        path="/api/auth/otp-verify",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=10, window=15, unit="m"),
            prefix="rl:auth:otp-verify",
        ),
    ),
    RouteRateLimit(
        method="POST",
        path="/api/auth/resend",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=3, window=60),
            prefix="rl:auth:resend",
        ),
    ),
    RouteRateLimit(
        method="POST",
        path="/api/auth/refresh",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=30, window=5, unit="m"),
            prefix="rl:auth:refresh",
        ),
    ),
    RouteRateLimit(
        method="GET",
        path="/api/auth/callback/",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=20, window=60),
            prefix="rl:auth:magic-link-callback",
        ),
    ),
    RouteRateLimit(
        method="GET",
        path="/api/auth/callback",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=20, window=60),
            prefix="rl:auth:magic-link-callback",
        ),
    ),
    RouteRateLimit(
        method="GET",
        path="/api/auth/oauth2/google",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=20, window=60),
            prefix="rl:auth:oauth-google",
        ),
    ),
    RouteRateLimit(
        method="GET",
        path="/api/auth/oauth2/callback/google",
        limiter=Ratelimit(
            redis=redis_client.client,
            limiter=SlidingWindow(max_requests=20, window=60),
            prefix="rl:auth:oauth-google-callback",
        ),
    ),
)

# Exported for tests and future route-specific additions.
ROUTE_LIMITERS: dict[tuple[str, str], Ratelimit] = {
    (route.method, route.path): route.limiter for route in ROUTE_LIMITS
}


class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        client_ip = self._get_client_ip(request)

        if client_ip in WHITELIST_IPS:
            return await call_next(request)

        limiter = self._get_limiter(request.url.path, request.method)
        if limiter is None:
            return await call_next(request)

        try:
            result = await limiter.limit(client_ip)
        except Exception as e:
            logger.error(f"Rate limit error: {e}")
            return await call_next(request)  # fail open

        if not result.allowed:
            retry_after = self._retry_after(result.reset)
            return JSONResponse(
                status_code=429,
                headers={
                    "X-RateLimit-Limit": str(result.limit),
                    "X-RateLimit-Remaining": str(result.remaining),
                    "X-RateLimit-Reset": str(int(result.reset)),
                    "Retry-After": str(retry_after),
                },
                content={
                    "error": "Too Many Requests",
                    "retry_after": retry_after,
                },
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(result.limit)
        response.headers["X-RateLimit-Remaining"] = str(result.remaining)
        response.headers["X-RateLimit-Reset"] = str(int(result.reset))
        return response

    def _get_limiter(self, path: str, method: str | None = None) -> Ratelimit | None:
        method = method or "GET"
        return ROUTE_LIMITERS.get((method.upper(), path))

    @staticmethod
    def _get_client_ip(request: Request) -> str:
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        return request.client.host if request.client else "unknown"

    @staticmethod
    def _retry_after(reset: float) -> int:
        return max(1, int(reset - time.time()))
