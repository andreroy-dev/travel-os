"""In-memory HTTP rate limiting.

Sliding one-minute windows per request: per client address, per signed-in token, and a
tighter one for routes that call paid outside services. Photo and file traffic (every thumbnail in a
grid is its own request, and sharing a trip sends one upload per photo) has its own, larger window
per signed-in token instead, so scrolling a photo grid never locks someone out of the rest of the app. State lives in the server process, so with
more than one instance each keeps its own count (the limits are then a little looser, never
stricter). A request over a limit gets 429 with a Retry-After header.
"""

import hashlib
import re
import time
from collections import defaultdict, deque

from starlette.responses import JSONResponse

from app.core.config import get_settings

WINDOW_SECONDS = 60.0
# Path fragments (after /api/v1) whose handlers call paid services: AI, search providers, previews.
COSTLY = ("/ai/", "/planner/", "/inventory/search", "/stay-search", "/stays/", "/onboarding/preview", "/travel-spaces/preview", "/link-preview", "/places/", "/auth/email/")
# Photo and file routes: one request per picture, so they get their own larger window.
MEDIA = re.compile(r"/api/v1/(memories/photos(/|$)|wallet/documents/[^/]+/file$|places/photos$)")
# Never limited: the load balancer's health check and the payment webhook.
EXEMPT = ("/health", "/plan/revenuecat", "/plan/webhook")
# Public, signed-out share link pages, their JSON and images: a separate window per client address.
PUBLIC_SHARE = re.compile(r"^(/c/|/api/v1/public/share-links/)")
MAX_KEYS = 50_000


class RateLimiter:
    def __init__(self) -> None:
        self.hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, limit: int, now: float, window: float = WINDOW_SECONDS) -> bool:
        if limit <= 0:
            return True
        q = self.hits[key]
        while q and q[0] <= now - window:
            q.popleft()
        if len(q) >= limit:
            return False
        q.append(now)
        return True

    def sweep(self, now: float, window: float = WINDOW_SECONDS) -> None:
        if len(self.hits) < MAX_KEYS:
            return
        for k in [k for k, q in self.hits.items() if not q or q[-1] <= now - window]:
            del self.hits[k]


def client_address(scope) -> str:
    headers = {k: v for k, v in scope["headers"]}
    forwarded = headers.get(b"x-forwarded-for", b"").decode("latin-1")
    if forwarded:
        # Render (and most proxies) append the real client last; earlier entries can be spoofed.
        return forwarded.split(",")[-1].strip()
    client = scope.get("client")
    return client[0] if client else "unknown"


class RateLimitMiddleware:
    def __init__(self, app) -> None:
        self.app = app
        self.limiter = RateLimiter()

    @staticmethod
    def _checks(s, path: str, ip: str, auth: bytes) -> list[tuple[str, int]]:
        checks = [(f"ip:{ip}", s.rate_limit_ip_per_minute)]
        if PUBLIC_SHARE.search(path):
            checks.append((f"public-share:{ip}", s.rate_limit_public_share_per_minute))
        if auth:
            token = hashlib.sha256(auth).hexdigest()[:24]
            checks.append((f"user:{token}", s.rate_limit_user_per_minute))
            if any(p in path for p in COSTLY):
                checks.append((f"costly:{token}", s.rate_limit_costly_per_minute))
        elif any(p in path for p in COSTLY):
            checks.append((f"costly:{ip}", s.rate_limit_costly_per_minute))
        return checks

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or scope["method"] == "OPTIONS":
            await self.app(scope, receive, send)
            return
        path = scope["path"]
        if path.endswith(EXEMPT):
            await self.app(scope, receive, send)
            return
        s = get_settings()
        now = time.monotonic()
        self.limiter.sweep(now)
        ip = client_address(scope)
        auth = dict(scope["headers"]).get(b"authorization", b"")
        if auth and MEDIA.search(path):
            checks = [(f"media:{hashlib.sha256(auth).hexdigest()[:24]}", s.rate_limit_media_per_minute)]
        else:
            checks = self._checks(s, path, ip, auth)
        for key, limit in checks:
            if not self.limiter.allow(key, limit, now):
                response = JSONResponse(
                    status_code=429,
                    content={"detail": "Too many requests. Wait a minute and try again.", "code": "rate_limited"},
                    headers={"Retry-After": "60"},
                )
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
