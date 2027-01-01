import asyncio
import inspect
import threading
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from redis.asyncio import Redis

from app import worker
from app.core.metrics import WORKER_DLQ_TOTAL, WORKER_TASKS_TOTAL
from app.core.task_queue import DLQ_NAME, TaskEnvelope


@pytest.mark.asyncio
async def test_worker_records_success_and_unknown_dlq_metrics():
    ok_env = TaskEnvelope(task_id="t-ok", task_name="ok_task", args=[], kwargs={})
    unknown_env = TaskEnvelope(task_id="t-unk", task_name="missing_task", args=[], kwargs={})

    mock_redis = MagicMock()
    mock_redis.llen = AsyncMock(return_value=0)
    mock_redis.rpoplpush = AsyncMock(return_value=None)
    mock_redis.lrem = AsyncMock(return_value=1)
    mock_redis.blmove = AsyncMock(side_effect=[ok_env.to_json(), unknown_env.to_json(), asyncio.CancelledError()])
    mock_redis.aclose = AsyncMock()
    pipeline = MagicMock()
    pipeline.execute = AsyncMock(return_value=[])
    mock_redis.pipeline.return_value = pipeline
    async def ok_fn():
        return None

    before_ok = WORKER_TASKS_TOTAL.labels(task_name="ok_task", status="success")._value.get()
    before_unk = WORKER_TASKS_TOTAL.labels(task_name="missing_task", status="unknown")._value.get()
    before_dlq = WORKER_DLQ_TOTAL.labels(task_name="missing_task")._value.get()

    worker._running = True
    with patch("app.worker.Redis.from_url", return_value=mock_redis), patch(
        "app.worker.start_http_server"
    ), patch("app.core.telemetry.setup_telemetry"), patch(
        "app.worker.get_registered_task",
        side_effect=lambda name: ok_fn if name == "ok_task" else None,
    ), patch("app.worker.asyncio.sleep", new_callable=AsyncMock):
        await worker.run_worker()

    assert WORKER_TASKS_TOTAL.labels(task_name="ok_task", status="success")._value.get() == before_ok + 1
    assert WORKER_TASKS_TOTAL.labels(task_name="missing_task", status="unknown")._value.get() == before_unk + 1
    assert WORKER_DLQ_TOTAL.labels(task_name="missing_task")._value.get() == before_dlq + 1
    pipeline.rpush.assert_called_once_with(DLQ_NAME, unknown_env.to_json())
    pipeline.lrem.assert_called_once_with(worker.PROCESSING_QUEUE_NAME, 1, unknown_env.to_json())


@pytest.mark.asyncio
async def test_worker_processes_multiple_tasks_concurrently():
    envelopes = [TaskEnvelope(task_id=f"t-{index}", task_name="parallel_task") for index in range(2)]
    mock_redis = MagicMock()
    mock_redis.llen = AsyncMock(return_value=0)
    mock_redis.rpoplpush = AsyncMock(return_value=None)
    mock_redis.lrem = AsyncMock(return_value=1)
    mock_redis.aclose = AsyncMock()

    claimed = [envelope.to_json() for envelope in envelopes]

    async def blmove(*_args, **_kwargs):
        if claimed:
            return claimed.pop(0)
        worker._running = False
        return None

    mock_redis.blmove = blmove
    active = 0
    max_active = 0

    async def parallel_task():
        nonlocal active, max_active
        active += 1
        max_active = max(max_active, active)
        await asyncio.sleep(0.02)
        active -= 1

    worker._running = True
    with patch("app.worker.Redis.from_url", return_value=mock_redis), patch(
        "app.worker.start_http_server"
    ), patch("app.core.telemetry.setup_telemetry"), patch(
        "app.worker.get_registered_task", return_value=parallel_task
    ), patch.dict("os.environ", {"WORKER_CONCURRENCY": "2"}):
        await worker.run_worker()

    assert max_active == 2
    mock_redis.aclose.assert_awaited_once()


@pytest.mark.asyncio
async def test_worker_runs_synchronous_tasks_in_a_thread():
    envelope = TaskEnvelope(task_id="t-sync", task_name="sync_task")
    mock_redis = MagicMock()
    mock_redis.llen = AsyncMock(return_value=0)
    mock_redis.rpoplpush = AsyncMock(return_value=None)
    mock_redis.lrem = AsyncMock(return_value=1)
    mock_redis.aclose = AsyncMock()
    calls = [envelope.to_json(), None]
    worker_thread_ids = []

    async def blmove(*_args, **_kwargs):
        item = calls.pop(0)
        if item is None:
            worker._running = False
            return None
        return item

    mock_redis.blmove = blmove

    def sync_task():
        worker_thread_ids.append(threading.get_ident())

    main_thread_id = threading.get_ident()
    worker._running = True
    with patch("app.worker.Redis.from_url", return_value=mock_redis), patch(
        "app.worker.start_http_server"
    ), patch("app.core.telemetry.setup_telemetry"), patch(
        "app.worker.get_registered_task", return_value=sync_task
    ):
        await worker.run_worker()

    assert worker_thread_ids
    assert worker_thread_ids[0] != main_thread_id


@pytest.mark.asyncio
async def test_worker_blmove_matches_redis_asyncio_signature():
    mock_redis = MagicMock()
    mock_redis.llen = AsyncMock(return_value=0)
    mock_redis.rpoplpush = AsyncMock(return_value=None)
    mock_redis.lrem = AsyncMock(return_value=1)
    mock_redis.aclose = AsyncMock()
    sig = inspect.signature(Redis.blmove)
    bound_calls = []

    async def strict_blmove(*args, **kwargs):
        bound = sig.bind(mock_redis, *args, **kwargs)
        bound.apply_defaults()
        bound_calls.append(dict(bound.arguments))
        worker._running = False
        return None

    mock_redis.blmove = strict_blmove
    worker._running = True
    with patch("app.worker.Redis.from_url", return_value=mock_redis), patch(
        "app.worker.start_http_server"
    ), patch("app.core.telemetry.setup_telemetry"):
        await worker.run_worker()

    assert len(bound_calls) == 1
    call_args = bound_calls[0]
    assert call_args["first_list"] == worker.QUEUE_NAME
    assert call_args["second_list"] == worker.PROCESSING_QUEUE_NAME
    assert call_args["timeout"] == 2
    assert call_args["src"] == "LEFT"
    assert call_args["dest"] == "RIGHT"
