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
import socket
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
WORKER_ID = os.getenv("WORKER_ID") or socket.gethostname()
PROCESSING_QUEUE_NAME = f"{QUEUE_NAME}:processing:{WORKER_ID}"


def handle_shutdown(sig, frame):
    global _running
    logger.info("Shutdown signal received. Finishing in-flight tasks and stopping worker...")
    _running = False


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


async def _recover_processing_tasks(client: Redis) -> int:
    """Return tasks owned by this worker to the main queue after an interruption."""
    recovered_count = 0
    while await client.rpoplpush(PROCESSING_QUEUE_NAME, QUEUE_NAME):
        recovered_count += 1
    return recovered_count


async def _delayed_retry(client: Redis, retry_payload: str, delay_seconds: int) -> None:
    """Requeue a durably stored retry after its backoff without blocking the worker loop."""
    await asyncio.sleep(delay_seconds)
    pipe = client.pipeline(transaction=True)
    pipe.lrem(PROCESSING_QUEUE_NAME, 1, retry_payload)
    pipe.rpush(QUEUE_NAME, retry_payload)
    await pipe.execute()


async def _route_to_dead_letter(client: Redis, payload: str) -> None:
    """Atomically move a malformed or exhausted task to the dead-letter queue."""
    pipe = client.pipeline(transaction=True)
    pipe.rpush(DLQ_NAME, payload)
    pipe.lrem(PROCESSING_QUEUE_NAME, 1, payload)
    await pipe.execute()


async def _process_task(
    redis_client: Redis,
    raw_payload: str,
    pending_retries: set[asyncio.Task],
    retry_finished,
) -> None:
    from app.core.logging_config import reset_request_id, set_request_id

    try:
        envelope = TaskEnvelope.from_json(raw_payload)
    except Exception as payload_exc:
        logger.error(f"Invalid task payload. Routing it to the dead-letter queue: {payload_exc}")
        await _route_to_dead_letter(redis_client, raw_payload)
        WORKER_DLQ_TOTAL.labels(task_name="invalid_payload").inc()
        return

    logger.info(f"Processing task '{envelope.task_name}' [id={envelope.task_id}, retry={envelope.retries}]")
    func = get_registered_task(envelope.task_name)
    if func is None:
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
        await _route_to_dead_letter(redis_client, raw_payload)
        return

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
            await asyncio.to_thread(func, *envelope.args, **envelope.kwargs)
        await redis_client.lrem(PROCESSING_QUEUE_NAME, 1, raw_payload)
        WORKER_TASKS_TOTAL.labels(task_name=envelope.task_name, status="success").inc()
        logger.info(f"Task '{envelope.task_name}' [id={envelope.task_id}] completed successfully.")
    except Exception as task_exc:
        envelope.retries += 1
        if envelope.retries <= envelope.max_retries:
            WORKER_TASKS_TOTAL.labels(task_name=envelope.task_name, status="retry").inc()
            backoff_seconds = 2 ** envelope.retries
            logger.warning(
                f"Task '{envelope.task_name}' [id={envelope.task_id}] failed ({task_exc}). "
                f"Retrying after {backoff_seconds}s (attempt {envelope.retries}/{envelope.max_retries})."
            )
            retry_payload = envelope.to_json()
            pipe = redis_client.pipeline(transaction=True)
            pipe.lrem(PROCESSING_QUEUE_NAME, 1, raw_payload)
            pipe.rpush(PROCESSING_QUEUE_NAME, retry_payload)
            await pipe.execute()
            retry_task = asyncio.create_task(
                _delayed_retry(redis_client, retry_payload, backoff_seconds)
            )
            pending_retries.add(retry_task)
            retry_task.add_done_callback(retry_finished)
            logger.info(
                f"Scheduled retry for '{envelope.task_name}' [id={envelope.task_id}] "
                f"after {backoff_seconds}s backoff."
            )
        else:
            WORKER_TASKS_TOTAL.labels(task_name=envelope.task_name, status="dlq").inc()
            WORKER_DLQ_TOTAL.labels(task_name=envelope.task_name).inc()
            logger.error(
                f"Task '{envelope.task_name}' [id={envelope.task_id}] exhausted {envelope.max_retries} retries. "
                f"Routing to Dead Letter Queue '{DLQ_NAME}'. Error: {task_exc}",
                exc_info=True,
            )
            await _route_to_dead_letter(redis_client, envelope.to_json())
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


async def run_worker():
    global _running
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
    logger.info(f"Worker id: {WORKER_ID}; recovery queue: {PROCESSING_QUEUE_NAME}")
    concurrency = max(1, int(os.getenv("WORKER_CONCURRENCY", "2")))
    semaphore = asyncio.Semaphore(concurrency)
    in_flight: set[asyncio.Task] = set()
    pending_retries: set[asyncio.Task] = set()

    def _retry_finished(task: asyncio.Task) -> None:
        pending_retries.discard(task)
        if task.cancelled():
            return
        try:
            task.result()
        except Exception:
            logger.exception("Failed to requeue a delayed retry; it remains recoverable.")

    async def _cancel_pending_retries() -> None:
        retry_tasks = list(pending_retries)
        for retry_task in retry_tasks:
            retry_task.cancel()
        if retry_tasks:
            await asyncio.gather(*retry_tasks, return_exceptions=True)

    async def _process_claim(raw_payload: str) -> None:
        try:
            await _process_task(redis_client, raw_payload, pending_retries, _retry_finished)
        except Exception:
            logger.exception("Task processing failed before acknowledgement; returning claim to queue.")
            try:
                pipe = redis_client.pipeline(transaction=True)
                pipe.lrem(PROCESSING_QUEUE_NAME, 1, raw_payload)
                pipe.rpush(QUEUE_NAME, raw_payload)
                await pipe.execute()
            except Exception:
                logger.exception("Failed to return the task claim; startup recovery will retry it.")
        finally:
            semaphore.release()

    # Move tasks left in this worker's processing queue back to the main queue.
    # BLMOVE records a task before execution, so a process crash cannot discard it.
    recovered_count = await _recover_processing_tasks(redis_client)
    if recovered_count:
        logger.warning(f"Recovered {recovered_count} task(s) left by an earlier worker run.")

    while _running:
        try:
            try:
                WORKER_QUEUE_DEPTH.labels(queue=QUEUE_NAME).set(await redis_client.llen(QUEUE_NAME))
                WORKER_QUEUE_DEPTH.labels(queue=DLQ_NAME).set(await redis_client.llen(DLQ_NAME))
            except Exception:
                pass

            await semaphore.acquire()
            if not _running:
                semaphore.release()
                break
            try:
                # Atomically move the oldest queued task into this worker's recovery list.
                raw_payload = await redis_client.blmove(
                    QUEUE_NAME,
                    PROCESSING_QUEUE_NAME,
                    timeout=2,
                    src="LEFT",
                    dest="RIGHT",
                )
            except Exception:
                semaphore.release()
                raise
            if raw_payload is None:
                semaphore.release()
                continue
            task = asyncio.create_task(_process_claim(raw_payload))
            in_flight.add(task)
            task.add_done_callback(in_flight.discard)

        except asyncio.CancelledError:
            break
        except Exception as loop_exc:
            logger.error(f"Worker queue polling error: {loop_exc}")
            try:
                if not in_flight:
                    # Do not recover claims that active task coroutines still own.
                    await _cancel_pending_retries()
                    recovered_count = await _recover_processing_tasks(redis_client)
                    if recovered_count:
                        logger.warning(f"Returned {recovered_count} interrupted task(s) to the main queue.")
            except Exception as recovery_exc:
                logger.error(f"Failed to recover interrupted worker tasks: {recovery_exc}")
            await asyncio.sleep(2)

    if in_flight:
        await asyncio.gather(*in_flight, return_exceptions=True)
    await _cancel_pending_retries()
    recovered_count = await _recover_processing_tasks(redis_client)
    if recovered_count:
        logger.warning(f"Returned {recovered_count} interrupted task(s) to the main queue.")
    await redis_client.aclose()
    logger.info("LearnioX Background Task Worker terminated cleanly.")


if __name__ == "__main__":
    signal.signal(signal.SIGINT, handle_shutdown)
    signal.signal(signal.SIGTERM, handle_shutdown)
    asyncio.run(run_worker())
