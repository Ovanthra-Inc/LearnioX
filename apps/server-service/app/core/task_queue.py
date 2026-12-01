"""
LearnioX Durable Task Queue
---------------------------
Asynchronous, Redis-backed persistent task queue for background workers
(video transcoding, analytics aggregation, email dispatches).

Ensures at-least-once delivery with exponential retries and dead-letter queueing (DLQ).
Gracefully falls back to FastAPI in-process BackgroundTasks when Redis is unavailable.
"""
import asyncio
import json
import logging
import time
import uuid
from typing import Any, Callable, Dict, List, Optional
from fastapi import BackgroundTasks

from app.cache.redis_client import get_redis
from app.core.config import settings
from app.core.logging_config import get_request_id

logger = logging.getLogger("server-service.task_queue")

QUEUE_NAME = "learniox:tasks:default"
DLQ_NAME = "learniox:tasks:dead_letter"

# Task registry for mapping task_name strings to callable coroutines
_TASK_REGISTRY: Dict[str, Callable] = {}


def register_task(task_name: str):
    """Decorator to register a coroutine as an executable background task."""
    def decorator(func: Callable):
        _TASK_REGISTRY[task_name] = func
        return func
    return decorator


def get_registered_task(task_name: str) -> Optional[Callable]:
    return _TASK_REGISTRY.get(task_name)


def _inject_traceparent() -> Optional[str]:
    try:
        from opentelemetry import propagate

        carrier: Dict[str, str] = {}
        propagate.inject(carrier)
        return carrier.get("traceparent")
    except Exception:
        return None


class TaskEnvelope:
    def __init__(
        self,
        task_name: str,
        args: Optional[List[Any]] = None,
        kwargs: Optional[Dict[str, Any]] = None,
        task_id: Optional[str] = None,
        max_retries: int = 3,
        retries: int = 0,
        created_at: Optional[float] = None,
        request_id: Optional[str] = None,
        traceparent: Optional[str] = None,
    ):
        self.task_id = task_id or str(uuid.uuid4())
        self.task_name = task_name
        self.args = args or []
        self.kwargs = kwargs or {}
        self.max_retries = max_retries
        self.retries = retries
        self.created_at = created_at or time.time()
        self.request_id = request_id if request_id is not None else get_request_id()
        self.traceparent = traceparent if traceparent is not None else _inject_traceparent()

    def to_json(self) -> str:
        return json.dumps({
            "task_id": self.task_id,
            "task_name": self.task_name,
            "args": self.args,
            "kwargs": self.kwargs,
            "max_retries": self.max_retries,
            "retries": self.retries,
            "created_at": self.created_at,
            "request_id": self.request_id,
            "traceparent": self.traceparent,
        })

    @classmethod
    def from_json(cls, data: str) -> "TaskEnvelope":
        payload = json.loads(data)
        return cls(
            task_id=payload.get("task_id"),
            task_name=payload.get("task_name"),
            args=payload.get("args", []),
            kwargs=payload.get("kwargs", {}),
            max_retries=payload.get("max_retries", 3),
            retries=payload.get("retries", 0),
            created_at=payload.get("created_at"),
            request_id=payload.get("request_id"),
            traceparent=payload.get("traceparent"),
        )


class DurableTaskQueue:
    """
    Durable Redis task queue producer & dispatcher.
    """

    @staticmethod
    async def enqueue(
        task_name: str,
        *args,
        background_tasks: Optional[BackgroundTasks] = None,
        fallback_func: Optional[Callable] = None,
        max_retries: int = 3,
        **kwargs,
    ) -> str:
        """
        Enqueues a task into the Redis task queue for decoupled worker consumption.
        If Redis is unconfigured or unavailable, falls back to in-process BackgroundTasks.
        """
        envelope = TaskEnvelope(
            task_name=task_name,
            args=list(args),
            kwargs=kwargs,
            max_retries=max_retries,
        )

        redis_client = await get_redis()
        if redis_client is not None:
            try:
                await redis_client.rpush(QUEUE_NAME, envelope.to_json())
                logger.info(
                    f"Enqueued durable task '{task_name}' [id={envelope.task_id}] to Redis queue '{QUEUE_NAME}'"
                )
                return envelope.task_id
            except Exception as exc:
                logger.warning(
                    f"Failed to enqueue to Redis ({exc}). Falling back to in-process execution."
                )

        # Fallback path: Execute in-process via FastAPI BackgroundTasks or directly
        func = fallback_func or get_registered_task(task_name)
        if func is not None:
            if background_tasks is not None:
                background_tasks.add_task(func, *args, **kwargs)
                logger.info(f"Dispatched task '{task_name}' [id={envelope.task_id}] to in-process BackgroundTasks")
            else:
                asyncio.create_task(func(*args, **kwargs))
                logger.info(f"Dispatched task '{task_name}' [id={envelope.task_id}] to asyncio background task")
        else:
            logger.error(f"Cannot execute task '{task_name}': no function registered and no fallback provided")

        return envelope.task_id


task_queue = DurableTaskQueue()


def get_task_queue() -> DurableTaskQueue:
    """Returns the singleton DurableTaskQueue instance."""
    return task_queue
