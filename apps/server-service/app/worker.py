"""
LearnioX Asynchronous Distributed Task Worker
----------------------------------------------
Polls the persistent Redis queue (learniox:tasks:default) and executes jobs.
Supports exponential backoff on transient errors and Dead-Letter Queue (DLQ) routing.
Can be executed as a standalone worker container or systemd service:
    python -m app.worker
"""
import asyncio
import logging
import os
import signal
import sys
import time
from prometheus_client import start_http_server
from redis.asyncio import Redis

from app.core.config import settings
from app.core.logging_config import setup_logging
from app.core.metrics import (
    WORKER_DLQ_TOTAL,
    WORKER_QUEUE_DEPTH,
    WORKER_TASK_DURATION_SECONDS,
    WORKER_TASKS_TOTAL,
)
from app.core.task_queue import (
    QUEUE_NAME,
    DLQ_NAME,
    TaskEnvelope,
    get_registered_task,
)

# Import task definitions so they are registered with the worker
from app.services.email_service import email_service

logger = setup_logging("task-worker", log_level="DEBUG" if settings.DEBUG else "INFO")

_running = True


def handle_shutdown(sig, frame):
    global _running
    logger.info("Shutdown signal received. Finishing in-flight tasks and stopping worker...")
    _running = False


async def _delayed_retry(client: Redis, env: TaskEnvelope, delay_sec: int):
    """Waits for backoff interval asynchronously without blocking main queue polling."""
    try:
        await asyncio.sleep(delay_sec)
        await client.rpush(QUEUE_NAME, env.to_json())
        logger.info(f"Re-enqueued task '{env.task_name}' [id={env.task_id}] after {delay_sec}s backoff.")
    except Exception as exc:
        logger.error(f"Failed to re-enqueue retried task '{env.task_id}': {exc}")


def _mask_redis_url(url: str) -> str:
    try:
        from urllib.parse import urlsplit, urlunsplit

        parsed = urlsplit(url)
        if parsed.password:
            user = parsed.username or ""
            host_part = f"{parsed.hostname}" + (f":{parsed.port}" if parsed.port else "")
            netloc = f"{user}:***@{host_part}" if user else f":***@{host_part}"
            return urlunsplit((parsed.scheme, netloc, parsed.path, parsed.query, parsed.fragment))
    except Exception:
        pass
    return url


async def run_worker():
    global _running
    from app.core.logging_config import reset_request_id, set_request_id
    from app.core.telemetry import setup_telemetry

    setup_telemetry(None, "task-worker")
    metrics_port = int(os.getenv("WORKER_METRICS_PORT", "9091"))
    try:
        start_http_server(metrics_port)
        logger.info(f"Task-worker Prometheus metrics server listening on :{metrics_port}/metrics")
    except OSError as exc:
        logger.warning(f"Failed to start Prometheus metrics server on :{metrics_port}: {exc}")

    logger.info(f"Starting LearnioX Background Task Worker connected to {_mask_redis_url(settings.REDIS_URL)}...")
    logger.info(f"Listening on queue: {QUEUE_NAME} (DLQ: {DLQ_NAME})")

    redis_client = Redis.from_url(settings.REDIS_URL, decode_responses=True)
    pending_retries: dict[asyncio.Task, TaskEnvelope] = {}

    while _running:
        try:
            try:
                WORKER_QUEUE_DEPTH.labels(queue=QUEUE_NAME).set(await redis_client.llen(QUEUE_NAME))
                WORKER_QUEUE_DEPTH.labels(queue=DLQ_NAME).set(await redis_client.llen(DLQ_NAME))
            except Exception:
                pass

            # Non-blocking or short-timeout pop to allow clean shutdown checks
            result = await redis_client.blpop(QUEUE_NAME, timeout=2)
            if not result:
                continue

            _, raw_payload = result
            envelope = TaskEnvelope.from_json(raw_payload)
            logger.info(f"Processing task '{envelope.task_name}' [id={envelope.task_id}, retry={envelope.retries}]")

            func = get_registered_task(envelope.task_name)
            if func is None:
                # Resolve built-in tasks dynamically if not explicitly decorated
                if envelope.task_name == "send_verification_email":
                    func = email_service.send_verification_email
                elif envelope.task_name == "send_password_reset_email":
                    func = email_service.send_password_reset_email
                elif envelope.task_name == "transcode_video_to_hls":
                    from app.services.storage_service import transcode_video_to_hls
                    func = transcode_video_to_hls

            if func is None:
                logger.error(f"Unknown task name '{envelope.task_name}'. Pushing to DLQ.")
                WORKER_TASKS_TOTAL.labels(task_name=envelope.task_name, status="unknown").inc()
                WORKER_DLQ_TOTAL.labels(task_name=envelope.task_name).inc()
                await redis_client.rpush(DLQ_NAME, raw_payload)
                continue

            rid_token = set_request_id(envelope.request_id)
            span_cm = None
            try:
                if envelope.traceparent:
                    from opentelemetry import propagate, trace

                    parent_ctx = propagate.extract({"traceparent": envelope.traceparent})
                    tracer = trace.get_tracer("task-worker")
                    span_cm = tracer.start_as_current_span(
                        f"worker.{envelope.task_name}", context=parent_ctx
                    )
                    span_cm.__enter__()
            except Exception:
                span_cm = None

            task_start = time.perf_counter()
            try:
                if asyncio.iscoroutinefunction(func):
                    await func(*envelope.args, **envelope.kwargs)
                else:
                    func(*envelope.args, **envelope.kwargs)
                WORKER_TASKS_TOTAL.labels(task_name=envelope.task_name, status="success").inc()
                logger.info(f"Task '{envelope.task_name}' [id={envelope.task_id}] completed successfully.")
            except Exception as task_exc:
                envelope.retries += 1
                if envelope.retries <= envelope.max_retries:
                    WORKER_TASKS_TOTAL.labels(task_name=envelope.task_name, status="retry").inc()
                    backoff_seconds = 2 ** envelope.retries
                    logger.warning(
                        f"Task '{envelope.task_name}' [id={envelope.task_id}] failed ({task_exc}). "
                        f"Scheduling non-blocking retry in {backoff_seconds}s (attempt {envelope.retries}/{envelope.max_retries})."
                    )
                    retry_task = asyncio.create_task(_delayed_retry(redis_client, envelope, backoff_seconds))
                    pending_retries[retry_task] = envelope
                    retry_task.add_done_callback(pending_retries.pop)
                else:
                    WORKER_TASKS_TOTAL.labels(task_name=envelope.task_name, status="dlq").inc()
                    WORKER_DLQ_TOTAL.labels(task_name=envelope.task_name).inc()
                    logger.error(
                        f"Task '{envelope.task_name}' [id={envelope.task_id}] exhausted {envelope.max_retries} retries. "
                        f"Routing to Dead Letter Queue '{DLQ_NAME}'. Error: {task_exc}",
                        exc_info=True,
                    )
                    await redis_client.rpush(DLQ_NAME, envelope.to_json())
            finally:
                WORKER_TASK_DURATION_SECONDS.labels(task_name=envelope.task_name).observe(
                    time.perf_counter() - task_start
                )
                if span_cm is not None:
                    try:
                        span_cm.__exit__(None, None, None)
                    except Exception:
                        pass
                reset_request_id(rid_token)

        except asyncio.CancelledError:
            break
        except Exception as loop_exc:
            logger.error(f"Worker queue polling error: {loop_exc}")
            await asyncio.sleep(2)

    # Drain any pending delayed-retry tasks by cancelling sleep and re-enqueuing immediately
    if pending_retries:
        remaining = list(pending_retries.items())
        for task, _ in remaining:
            task.cancel()
        await asyncio.gather(*(task for task, _ in remaining), return_exceptions=True)
        for _, env in remaining:
            try:
                await redis_client.rpush(QUEUE_NAME, env.to_json())
                logger.info(f"Re-enqueued pending retry '{env.task_name}' [id={env.task_id}] on shutdown.")
            except Exception as exc:
                logger.error(f"Failed to re-enqueue pending retry '{env.task_id}' on shutdown: {exc}")

    await redis_client.aclose()
    logger.info("LearnioX Background Task Worker terminated cleanly.")


if __name__ == "__main__":
    signal.signal(signal.SIGINT, handle_shutdown)
    signal.signal(signal.SIGTERM, handle_shutdown)
    asyncio.run(run_worker())
