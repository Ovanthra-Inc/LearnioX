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
import signal
import sys
from redis.asyncio import Redis

from app.core.config import settings
from app.core.logging_config import setup_logging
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


async def run_worker():
    global _running
    logger.info(f"Starting LearnioX Background Task Worker connected to {settings.REDIS_URL}...")
    logger.info(f"Listening on queue: {QUEUE_NAME} (DLQ: {DLQ_NAME})")

    redis_client = Redis.from_url(settings.REDIS_URL, decode_responses=True)

    while _running:
        try:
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
                await redis_client.rpush(DLQ_NAME, raw_payload)
                continue

            try:
                if asyncio.iscoroutinefunction(func):
                    await func(*envelope.args, **envelope.kwargs)
                else:
                    func(*envelope.args, **envelope.kwargs)
                logger.info(f"Task '{envelope.task_name}' [id={envelope.task_id}] completed successfully.")
            except Exception as task_exc:
                envelope.retries += 1
                if envelope.retries <= envelope.max_retries:
                    backoff_seconds = 2 ** envelope.retries
                    logger.warning(
                        f"Task '{envelope.task_name}' [id={envelope.task_id}] failed ({task_exc}). "
                        f"Scheduling non-blocking retry in {backoff_seconds}s (attempt {envelope.retries}/{envelope.max_retries})."
                    )
                    asyncio.create_task(_delayed_retry(redis_client, envelope, backoff_seconds))
                else:
                    logger.error(
                        f"Task '{envelope.task_name}' [id={envelope.task_id}] exhausted {envelope.max_retries} retries. "
                        f"Routing to Dead Letter Queue '{DLQ_NAME}'. Error: {task_exc}",
                        exc_info=True,
                    )
                    await redis_client.rpush(DLQ_NAME, envelope.to_json())

        except asyncio.CancelledError:
            break
        except Exception as loop_exc:
            logger.error(f"Worker queue polling error: {loop_exc}")
            await asyncio.sleep(2)

    await redis_client.aclose()
    logger.info("LearnioX Background Task Worker terminated cleanly.")


if __name__ == "__main__":
    signal.signal(signal.SIGINT, handle_shutdown)
    signal.signal(signal.SIGTERM, handle_shutdown)
    asyncio.run(run_worker())
