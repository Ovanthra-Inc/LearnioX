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
async def test_upload_validates_category_extension_and_magic_bytes_before_persistence(tmp_path, monkeypatch):
    """Invalid category extensions and magic bytes must reject before writing any file on disk."""
    import uuid
    from app.core.exceptions import ValidationException
    from app.services.storage_service import SIZE_LIMITS, StorageService

    assert SIZE_LIMITS["video"] == 500 * 1024 * 1024
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))

    db = AsyncMock()
    service = StorageService(db=db)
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
    assert list((tmp_path / "images").glob("*")) == []

    # 2. Invalid magic bytes for .png must abort before creating file on disk
    bad_magic_file = UploadFile(filename="fake.png", file=io.BytesIO(b"NOT_A_PNG_HEADER"))
    with pytest.raises(ValidationException) as exc:
        await service.upload_file(bad_magic_file, user_id=uuid.uuid4(), folder="images", category="image")
    assert exc.value.error_code == "MIME_MISMATCH"
    assert list((tmp_path / "images").glob("*")) == []
    service.repo.create_file.assert_not_called()


@pytest.mark.asyncio
async def test_local_storage_provider_enforces_max_size_before_and_during_stream(tmp_path):
    """Oversized uploads fail pre-stream and mid-stream with FILE_TOO_LARGE and leave no partial files."""
    from app.core.exceptions import ValidationException

    provider = LocalStorageProvider(base_dir=tmp_path)
    png_header = b"\x89PNG\r\n\x1a\n"

    # 1. First chunk already exceeds max_size -> fails before creating target folder or file
    first_chunk_oversized = UploadFile(filename="huge.png", file=io.BytesIO(png_header + (b"y" * 2048)))
    with pytest.raises(ValidationException) as exc:
        await provider.save_stream(
            upload_file=first_chunk_oversized,
            folder="precheck",
            stored_name="huge.png",
            chunk_size=1500,
            max_size=1024,
        )
    assert exc.value.error_code == "FILE_TOO_LARGE"
    assert "1 KB" in exc.value.message
    assert not (tmp_path / "precheck").exists()

    # 2. Mid-stream overflow -> cleans up partial file on disk
    stream_oversized = UploadFile(filename="big.png", file=io.BytesIO(png_header + (b"x" * 2048)))
    with pytest.raises(ValidationException) as exc:
        await provider.save_stream(
            upload_file=stream_oversized,
            folder="images",
            stored_name="big.png",
            chunk_size=512,
            max_size=1024,
        )
    assert exc.value.error_code == "FILE_TOO_LARGE"
    assert "1 KB" in exc.value.message
    assert not (tmp_path / "images" / "big.png").exists()


@pytest.mark.asyncio
async def test_r2_storage_provider_validates_pre_upload_and_aborts_multipart_on_overflow(tmp_path, monkeypatch):
    """R2StorageProvider validates before S3 calls, forwards checks on fallback, and aborts oversized multipart uploads."""
    import sys
    import types
    from app.core.exceptions import ValidationException
    from app.services.storage_provider import R2StorageProvider

    provider = R2StorageProvider(account_id="acc", access_key_id="k", secret_access_key="s", bucket_name="b")

    # 1. ImportError fallback forwards max_size & header_validator to LocalStorageProvider
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    fallback_file = UploadFile(filename="bad.png", file=io.BytesIO(b"BAD_HDR" + b"x" * 64))
    validator_called = False

    def reject_bad_header(hdr: bytes) -> None:
        nonlocal validator_called
        validator_called = True
        raise ValidationException(message="Bad magic", error_code="MIME_MISMATCH")

    with patch.dict(sys.modules, {"aioboto3": None}):
        with pytest.raises(ValidationException) as exc:
            await provider.save_stream(
                fallback_file,
                folder="images",
                stored_name="bad.png",
                max_size=1024,
                header_validator=reject_bad_header,
            )
    assert validator_called is True
    assert exc.value.error_code == "MIME_MISMATCH"
    assert not (tmp_path / "images" / "bad.png").exists()

    # 2. Fake aioboto3: pre-upload header/size rejection skips S3 operations
    s3_client = AsyncMock()
    s3_client.create_multipart_upload = AsyncMock(return_value={"UploadId": "up-1"})
    s3_client.upload_part = AsyncMock(return_value={"ETag": '"etag"'})
    s3_client.put_object = AsyncMock()
    s3_client.abort_multipart_upload = AsyncMock()
    s3_client.complete_multipart_upload = AsyncMock()

    client_cm = AsyncMock()
    client_cm.__aenter__.return_value = s3_client
    client_cm.__aexit__.return_value = False
    fake_session = MagicMock()
    fake_session.client.return_value = client_cm
    fake_aioboto3 = types.SimpleNamespace(Session=lambda: fake_session)

    with patch.dict(sys.modules, {"aioboto3": fake_aioboto3}):
        first_chunk_too_big = UploadFile(filename="big.mp4", file=io.BytesIO(b"z" * 2048))
        with pytest.raises(ValidationException) as exc:
            await provider.save_stream(
                first_chunk_too_big,
                folder="videos",
                stored_name="big.mp4",
                chunk_size=1500,
                max_size=1024,
            )
        assert exc.value.error_code == "FILE_TOO_LARGE"
        s3_client.create_multipart_upload.assert_not_called()
        s3_client.put_object.assert_not_called()

        # 3. Mid-stream overflow after first 5MB multipart upload aborts the multipart upload
        six_mb_plus = b"\x00" * (6 * 1024 * 1024)
        multipart_overflow = UploadFile(filename="over.mp4", file=io.BytesIO(six_mb_plus))
        with pytest.raises(ValidationException) as exc:
            await provider.save_stream(
                multipart_overflow,
                folder="videos",
                stored_name="over.mp4",
                chunk_size=5 * 1024 * 1024,
                max_size=5 * 1024 * 1024 + 512,
            )
        assert exc.value.error_code == "FILE_TOO_LARGE"
        s3_client.create_multipart_upload.assert_awaited_once()
        s3_client.upload_part.assert_awaited_once()
        s3_client.abort_multipart_upload.assert_awaited_once()
        s3_client.complete_multipart_upload.assert_not_called()
