"""Limits: how often someone may log in, sign up, run the agents or chat.

Simple version: a Limiter remembers the times of recent actions per key (a user, an IP
address...) and says "wait" once there are too many. Everyone shares one Groq key, so
there are two limits on runs and chats: one per user, and one for the whole site.

The counts live in memory. That is enough because the backend runs as ONE process; they
start again from zero when it restarts. On Vercel there can be several processes, each with
its own counts, so there the limits are only approximate.
"""
import time
from collections import deque

from fastapi import HTTPException, Request, status

from .config import ON_VERCEL, settings

MINUTE, HOUR, DAY = 60, 3600, 86400
EVERYONE = "everyone"  # the key for site-wide limits


class Limiter:
    def __init__(self, limit: int, seconds: int) -> None:
        self.limit = limit  # 0 = no limit
        self.seconds = seconds
        self.hits: dict[object, deque[float]] = {}

    def wait(self, key: object) -> float:
        """Seconds until `key` may act again (0 = allowed now). Does not count as an action."""
        if self.limit <= 0:
            return 0
        now = time.monotonic()
        times = self.hits.get(key)
        while times and times[0] <= now - self.seconds:
            times.popleft()
        if not times or len(times) < self.limit:
            return 0
        return times[0] + self.seconds - now

    def hit(self, key: object) -> None:
        """Count one action."""
        if len(self.hits) > 10_000:  # forget old keys, so the memory can't fill up
            cutoff = time.monotonic() - self.seconds
            self.hits = {k: t for k, t in self.hits.items() if t and t[-1] > cutoff}
        self.hits.setdefault(key, deque()).append(time.monotonic())


login_by_ip = Limiter(30, 5 * MINUTE)
login_failures = Limiter(10, 15 * MINUTE)  # per account name, so many IPs can't guess one password
signup_by_ip = Limiter(5, HOUR)
# Tries, including refused ones: "that email is taken" must not be askable without end.
signup_tries_by_ip = Limiter(20, HOUR)
signup_total = Limiter(50, HOUR)
runs_by_user = Limiter(settings.runs_per_user, DAY)
runs_total = Limiter(settings.runs_total, DAY)
chats_by_user = Limiter(settings.chats_per_user, DAY)
chats_total = Limiter(settings.chats_total, DAY)
ALL = (login_by_ip, login_failures, signup_by_ip, signup_tries_by_ip, signup_total, runs_by_user, runs_total, chats_by_user, chats_total)


def how_long(seconds: float) -> str:
    if seconds < 90:
        return "in a minute"
    if seconds < 90 * MINUTE:
        return f"in {round(seconds / MINUTE)} minutes"
    return f"in {round(seconds / HOUR)} hours"


def client_ip(request: Request) -> str:
    # On Vercel the direct caller is Vercel's proxy. It always overwrites x-real-ip, so visitors can't fake it.
    if ON_VERCEL and (ip := request.headers.get("x-real-ip")):
        return ip
    return request.client.host if request.client else "unknown"


def stop_if_limited(*checks: tuple[Limiter, object]) -> None:
    """For normal routes: answer 429 if any of the limits is reached."""
    wait = max(limiter.wait(key) for limiter, key in checks)
    if wait:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many attempts. Try again {how_long(wait)}.",
            headers={"Retry-After": str(int(wait) + 1)},
        )


def take(by_user: Limiter, total: Limiter, user_id: int, what: str) -> str | None:
    """For WebSockets: count one run or chat message. Returns a message if it isn't allowed."""
    if wait := by_user.wait(user_id):
        return f"You have used all your {what} for today. Try again {how_long(wait)}."
    if wait := total.wait(EVERYONE):
        return f"Everyone together has used all {what} for today. Try again {how_long(wait)}."
    by_user.hit(user_id)
    total.hit(EVERYONE)
    return None
