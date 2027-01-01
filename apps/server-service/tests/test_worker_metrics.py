import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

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
