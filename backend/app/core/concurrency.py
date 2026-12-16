"""Small in-process guard for concurrent workflow executions."""

import asyncio


class WorkflowConcurrencyLimiter:
    def __init__(self, capacity: int) -> None:
        self.capacity = capacity
        self._active = 0
        self._lock = asyncio.Lock()

    async def try_acquire(self) -> bool:
        async with self._lock:
            if self._active >= self.capacity:
                return False
            self._active += 1
            return True

    async def release(self) -> None:
        async with self._lock:
            if self._active > 0:
                self._active -= 1
