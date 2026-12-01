from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app import worker
from app.core.metrics import WORKER_DLQ_TOTAL, WORKER_TASKS_TOTAL
from app.core.task_queue import DLQ_NAME, QUEUE_NAME, TaskEnvelope


@pytest.mark.asyncio
async def test_worker_records_success_and_unknown_dlq_metrics():
    ok_env = TaskEnvelope(task_id="t-ok", task_name="ok_task", args=[], kwargs={})
    unknown_env = TaskEnvelope(task_id="t-unk", task_name="missing_task", args=[], kwargs={})

    mock_redis = MagicMock()
    mock_redis.llen = AsyncMock(return_value=0)
    mock_redis.rpush = AsyncMock()
    mock_redis.aclose = AsyncMock()

    calls = [
        (QUEUE_NAME, ok_env.to_json()),
        (QUEUE_NAME, unknown_env.to_json()),
        None,
    ]

    async def _blpop(*args, **kwargs):
        item = calls.pop(0)
        if not calls:
            worker._running = False
        return item

    mock_redis.blpop = _blpop
    ok_fn = AsyncMock()

    before_ok = WORKER_TASKS_TOTAL.labels(task_name="ok_task", status="success")._value.get()
    before_unk = WORKER_TASKS_TOTAL.labels(task_name="missing_task", status="unknown")._value.get()
    before_dlq = WORKER_DLQ_TOTAL.labels(task_name="missing_task")._value.get()

    worker._running = True
    with patch("app.worker.Redis.from_url", return_value=mock_redis), patch(
        "app.worker.start_http_server"
    ), patch("app.core.telemetry.setup_telemetry"), patch(
        "app.worker.get_registered_task",
        side_effect=lambda name: ok_fn if name == "ok_task" else None,
    ):
        await worker.run_worker()

    assert WORKER_TASKS_TOTAL.labels(task_name="ok_task", status="success")._value.get() == before_ok + 1
    assert WORKER_TASKS_TOTAL.labels(task_name="missing_task", status="unknown")._value.get() == before_unk + 1
    assert WORKER_DLQ_TOTAL.labels(task_name="missing_task")._value.get() == before_dlq + 1
    mock_redis.rpush.assert_any_await(DLQ_NAME, unknown_env.to_json())
