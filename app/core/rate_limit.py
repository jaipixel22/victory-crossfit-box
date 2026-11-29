import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, status

from app.core.config import settings

_attempts: dict[str, deque[float]] = defaultdict(deque)
_lock = threading.Lock()


def check_rate_limit(key: str) -> None:
    now = time.monotonic()
    window = settings.LOGIN_RATE_WINDOW_SECONDS
    with _lock:
        attempts = _attempts[key]
        while attempts and attempts[0] <= now - window:
            attempts.popleft()
        if len(attempts) >= settings.LOGIN_RATE_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Demasiados intentos. Intenta de nuevo en un minuto.",
            )
        attempts.append(now)
