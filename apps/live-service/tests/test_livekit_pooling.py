import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.services import media_provider as mp


@pytest.mark.asyncio
async def test_livekit_provider_reuses_pooled_http_client_and_closes():
    """LiveKitMediaProvider reuses a single pooled httpx.AsyncClient across room calls and closes cleanly."""
    await mp.close_livekit_http_client()

    create_resp = MagicMock()
    create_resp.status_code = 200
    create_resp.raise_for_status = MagicMock()
    create_resp.json.return_value = {"name": "room-123"}

    end_resp = MagicMock()
    end_resp.status_code = 200

    mock_client = MagicMock()
    mock_client.is_closed = False
    mock_client.post = AsyncMock(side_effect=[create_resp, end_resp])
    mock_client.aclose = AsyncMock()

    provider = mp.LiveKitMediaProvider(
        api_key="lk",
        api_secret="t" * 32,
        server_url="wss://livekit.example.com",
    )

    try:
        with patch("app.services.media_provider.httpx.AsyncClient", return_value=mock_client) as mock_cls:
            room = await provider.create_room("room-123", {"topic": "Math"})
            ended = await provider.end_room("room-123")

            assert room.room_name == "room-123"
            assert ended is True
            assert mock_cls.call_count == 1
            assert mock_client.post.await_count == 2

            first_call = mock_client.post.call_args_list[0]
            second_call = mock_client.post.call_args_list[1]
            assert first_call.args[0] == "https://livekit.example.com/twirp/livekit.RoomService/CreateRoom"
            assert second_call.args[0] == "https://livekit.example.com/twirp/livekit.RoomService/DeleteRoom"
            assert first_call.kwargs["headers"]["Authorization"].startswith("Bearer ")

            await mp.close_livekit_http_client()
            mock_client.aclose.assert_awaited_once()
            assert mp._livekit_http_client is None

            # Getting client after close creates a new pooled instance
            new_client = mp.get_livekit_http_client()
            assert new_client is mock_client
            assert mock_cls.call_count == 2
    finally:
        await mp.close_livekit_http_client()


@pytest.mark.asyncio
async def test_livekit_pooled_client_recovers_across_closed_event_loops():
    """Closing or re-acquiring the singleton from a new event loop never raises RuntimeError."""
    await mp.close_livekit_http_client()

    stale_loop = asyncio.new_event_loop()
    stale_client = MagicMock()
    stale_client.is_closed = False
    stale_client.aclose = AsyncMock(side_effect=RuntimeError("Event loop is closed"))
    stale_loop.close()

    mp._livekit_http_client = stale_client
    mp._livekit_http_client_loop = stale_loop

    try:
        # Must switch to a fresh client for the active loop instead of reusing stale_client
        fresh_client = mp.get_livekit_http_client()
        assert fresh_client is not stale_client
        await mp.close_livekit_http_client()

        # Simulating close after another loop already closed must reset cleanly without raising
        mp._livekit_http_client = stale_client
        mp._livekit_http_client_loop = stale_loop
        await mp.close_livekit_http_client()
        assert mp._livekit_http_client is None
        assert mp._livekit_http_client_loop is None
        stale_client.aclose.assert_not_awaited()
    finally:
        await mp.close_livekit_http_client()
