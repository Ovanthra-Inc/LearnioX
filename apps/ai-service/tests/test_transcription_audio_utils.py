import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.modules.transcription.audio_utils import AudioProcessingUtils


@pytest.mark.asyncio
async def test_extract_audio_if_needed_success(tmp_path):
    utils = AudioProcessingUtils()
    utils.upload_dir = tmp_path
    media = tmp_path / "lecture.mp4"
    media.write_bytes(b"video")
    expected_out = tmp_path / "job1_extracted.mp3"

    mock_proc = MagicMock()
    mock_proc.returncode = 0

    async def _communicate():
        expected_out.write_bytes(b"audio")
        return (b"", b"")

    mock_proc.communicate = _communicate
    mock_proc.kill = MagicMock()
    mock_proc.wait = AsyncMock()

    with patch("shutil.which", return_value="/usr/bin/ffmpeg"), patch(
        "asyncio.create_subprocess_exec", new=AsyncMock(return_value=mock_proc)
    ):
        result = await utils.extract_audio_if_needed(str(media), "job1")

    assert result == str(expected_out)
    mock_proc.kill.assert_not_called()


@pytest.mark.asyncio
async def test_extract_audio_if_needed_timeout_kills_process(tmp_path):
    utils = AudioProcessingUtils()
    utils.upload_dir = tmp_path
    media = tmp_path / "lecture.mp4"
    media.write_bytes(b"video")

    mock_proc = MagicMock()
    mock_proc.returncode = None
    mock_proc.communicate = AsyncMock(side_effect=asyncio.TimeoutError)
    mock_proc.kill = MagicMock()
    mock_proc.wait = AsyncMock()

    with patch("shutil.which", return_value="/usr/bin/ffmpeg"), patch(
        "asyncio.create_subprocess_exec", new=AsyncMock(return_value=mock_proc)
    ):
        result = await utils.extract_audio_if_needed(str(media), "job_timeout")

    assert result == str(media)
    mock_proc.kill.assert_called_once()
    mock_proc.wait.assert_awaited_once()
