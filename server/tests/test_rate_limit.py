from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient

import rate_limit
from rate_limit import RateLimitMiddleware


class FakeLimiter:
    def __init__(self, allowed: bool):
        self.allowed = allowed
        self.calls: list[str] = []

    async def limit(self, identifier: str):
        self.calls.append(identifier)
        return SimpleNamespace(
            allowed=self.allowed,
            limit=1,
            remaining=0 if not self.allowed else 1,
            reset=2_000_000_000,
        )


def make_app() -> FastAPI:
    app = FastAPI()
    app.add_middleware(RateLimitMiddleware)

    @app.post("/api/auth/login")
    async def login():
        return {"ok": True}

    @app.get("/health")
    async def health():
        return {"ok": True}

    return app


def test_unconfigured_route_is_not_rate_limited(monkeypatch):
    limiter = FakeLimiter(allowed=False)
    monkeypatch.setattr(rate_limit, "ROUTE_LIMITERS", {("POST", "/api/auth/login"): limiter})

    response = TestClient(make_app()).get("/health", headers={"X-Forwarded-For": "203.0.113.10"})

    assert response.status_code == 200
    assert limiter.calls == []


def test_configured_route_returns_429_when_limit_exceeded(monkeypatch):
    limiter = FakeLimiter(allowed=False)
    monkeypatch.setattr(rate_limit, "ROUTE_LIMITERS", {("POST", "/api/auth/login"): limiter})
    monkeypatch.setattr(RateLimitMiddleware, "_retry_after", staticmethod(lambda reset: 60))

    response = TestClient(make_app()).post(
        "/api/auth/login",
        headers={"X-Forwarded-For": "203.0.113.10"},
    )

    assert response.status_code == 429
    assert response.headers["X-RateLimit-Limit"] == "1"
    assert response.headers["Retry-After"] == "60"
    assert response.json() == {"error": "Too Many Requests", "retry_after": 60}
    assert limiter.calls == ["203.0.113.10"]


def test_whitelisted_ip_bypasses_rate_limit(monkeypatch):
    limiter = FakeLimiter(allowed=False)
    monkeypatch.setattr(rate_limit, "ROUTE_LIMITERS", {("POST", "/api/auth/login"): limiter})

    response = TestClient(make_app()).post(
        "/api/auth/login",
        headers={"X-Forwarded-For": "127.0.0.1"},
    )

    assert response.status_code == 200
    assert limiter.calls == []
