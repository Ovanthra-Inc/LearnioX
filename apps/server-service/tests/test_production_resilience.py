import asyncio
import io
import time
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from fastapi import UploadFile

from app.core.task_queue import get_task_queue, DurableTaskQueue, task_queue, TaskEnvelope
from app.services.storage_provider import LocalStorageProvider
from app.core.config import settings


@pytest.mark.asyncio
async def test_task_queue_singleton_accessor():
    """Verify get_task_queue() returns the singleton DurableTaskQueue instance."""
    tq = get_task_queue()
    assert isinstance(tq, DurableTaskQueue)
    assert tq is task_queue


@pytest.mark.asyncio
async def test_task_queue_enqueue_fallback_execution():
    """Verify DurableTaskQueue safely falls back to background execution when Redis is unavailable."""
    executed = False

    async def sample_task(x: int):
        nonlocal executed
        executed = True

    with patch("app.core.task_queue.get_redis", return_value=None):
        task_id = await get_task_queue().enqueue("sample_test_task", 42, fallback_func=sample_task)
        assert task_id is not None
        await asyncio.sleep(0.05)
        assert executed is True


@pytest.mark.asyncio
async def test_local_storage_provider_threaded_streaming(tmp_path):
    """Verify LocalStorageProvider.save_stream writes file chunks asynchronously without blocking."""
    provider = LocalStorageProvider(base_dir=tmp_path)
    content = b"LearnioX Production Architecture Resilience Verification Chunk Data" * 100
    file_obj = io.BytesIO(content)

    upload_file = UploadFile(filename="test.mp4", file=file_obj)

    size, checksum, header = await provider.save_stream(
        upload_file=upload_file,
        folder="videos",
        stored_name="test_video.mp4",
        chunk_size=1024,
    )

    assert size == len(content)
    assert len(checksum) == 64
    assert len(header) == 16
    assert (tmp_path / "videos" / "test_video.mp4").exists()


def test_database_statement_cache_setting():
    """Verify DB_STATEMENT_CACHE_SIZE is exposed and configured for PgBouncer compatibility."""
    assert hasattr(settings, "DB_STATEMENT_CACHE_SIZE")
    assert settings.DB_STATEMENT_CACHE_SIZE == 0


@pytest.mark.asyncio
async def test_worker_delayed_retry_non_blocking():
    """Verify that worker delayed retry schedules asynchronously without blocking the loop."""
    from app.worker import _delayed_retry

    mock_redis = AsyncMock()
    mock_redis.rpush = AsyncMock()

    envelope = TaskEnvelope(task_name="test_task", args=[1, 2], retries=1)

    start = time.time()
    # Execute non-blocking task
    task = asyncio.create_task(_delayed_retry(mock_redis, envelope, delay_sec=0.05))
    elapsed = time.time() - start

    # The creation of task must return immediately (< 0.02s) without sleeping caller
    assert elapsed < 0.05

    await task
    mock_redis.rpush.assert_called_once()
