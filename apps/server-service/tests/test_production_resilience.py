import asyncio
import io
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from fastapi import UploadFile

from app.core.task_queue import get_task_queue, DurableTaskQueue, task_queue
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
async def test_worker_recovers_processing_tasks_to_main_queue():
    """Drain each task from the worker processing list back to the main queue."""
    from app import worker

    mock_redis = AsyncMock()
    mock_redis.rpoplpush = AsyncMock(side_effect=["task-1", "task-2", None])

    recovered = await worker._recover_processing_tasks(mock_redis)

    assert recovered == 2
    assert mock_redis.rpoplpush.await_count == 3
    assert all(
        call.args == (worker.PROCESSING_QUEUE_NAME, worker.QUEUE_NAME)
        for call in mock_redis.rpoplpush.await_args_list
    )


@pytest.mark.asyncio
async def test_worker_delayed_retry_moves_persisted_task_back_to_queue():
    from app import worker

    mock_redis = MagicMock()
    pipeline = MagicMock()
    pipeline.execute = AsyncMock(return_value=[])
    mock_redis.pipeline.return_value = pipeline

    with patch("app.worker.asyncio.sleep", new_callable=AsyncMock) as sleep:
        await worker._delayed_retry(mock_redis, "retry-payload", delay_seconds=4)

    sleep.assert_awaited_once_with(4)
    pipeline.lrem.assert_called_once_with(worker.PROCESSING_QUEUE_NAME, 1, "retry-payload")
    pipeline.rpush.assert_called_once_with(worker.QUEUE_NAME, "retry-payload")
    pipeline.execute.assert_awaited_once()


@pytest.mark.asyncio
async def test_upload_validates_category_extension_and_magic_bytes_before_persistence(tmp_path):
    """Invalid category extensions and magic bytes must reject before writing any file on disk."""
    import uuid
    from app.core.exceptions import ValidationException
    from app.services.storage_service import SIZE_LIMITS, StorageService

    assert SIZE_LIMITS["video"] == 500 * 1024 * 1024

    db = AsyncMock()
    service = StorageService(db=db)
    service.base_upload_dir = tmp_path
    service.provider = LocalStorageProvider(base_dir=tmp_path)
    service.repo = MagicMock()
    service.repo.create_file = AsyncMock()

    # 1. Invalid extension for 'image' category must not call save_stream or touch disk
    bad_ext_file = UploadFile(filename="payload.exe", file=io.BytesIO(b"MZ_binary"))
    with patch.object(service.provider, "save_stream", wraps=service.provider.save_stream) as spy_save:
        with pytest.raises(ValidationException) as exc:
            await service.upload_file(bad_ext_file, user_id=uuid.uuid4(), folder="images", category="image")
        assert exc.value.error_code == "INVALID_EXTENSION"
        assert spy_save.call_count == 0
    assert list((tmp_path / "images").glob("*")) == [] if (tmp_path / "images").exists() else True

    # 2. Invalid magic bytes for .png must abort before creating file on disk
    bad_magic_file = UploadFile(filename="fake.png", file=io.BytesIO(b"NOT_A_PNG_HEADER"))
    with pytest.raises(ValidationException) as exc:
        await service.upload_file(bad_magic_file, user_id=uuid.uuid4(), folder="images", category="image")
    assert exc.value.error_code == "MIME_MISMATCH"
    assert list((tmp_path / "images").glob("*")) == [] if (tmp_path / "images").exists() else True
    service.repo.create_file.assert_not_called()


@pytest.mark.asyncio
async def test_local_storage_provider_enforces_max_size_before_and_during_stream(tmp_path):
    """Oversized uploads fail with FILE_TOO_LARGE without leaving partial files on disk."""
    from app.core.exceptions import ValidationException

    provider = LocalStorageProvider(base_dir=tmp_path)
    png_header = b"\x89PNG\r\n\x1a\n"
    oversized_content = png_header + (b"x" * 2048)
    upload_file = UploadFile(filename="big.png", file=io.BytesIO(oversized_content))

    with pytest.raises(ValidationException) as exc:
        await provider.save_stream(
            upload_file=upload_file,
            folder="images",
            stored_name="big.png",
            chunk_size=512,
            max_size=1024,
        )
    assert exc.value.error_code == "FILE_TOO_LARGE"
    assert not (tmp_path / "images" / "big.png").exists()
