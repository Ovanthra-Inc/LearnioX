from unittest.mock import AsyncMock, MagicMock
import uuid

import pytest

from app.ws.community_connection_manager import CommunityConnectionManager


@pytest.mark.asyncio
async def test_community_manager_connect_broadcast_and_disconnect():
    mgr = CommunityConnectionManager()
    channel_id = str(uuid.uuid4())
    connection_id = str(uuid.uuid4())

    ws = MagicMock()
    ws.accept = AsyncMock()
    ws.send_text = AsyncMock()

    await mgr.connect(
        channel_id=channel_id,
        connection_id=connection_id,
        websocket=ws,
        user_info={"user_id": str(uuid.uuid4()), "name": "Tester"},
    )
    assert channel_id in mgr.active_channels
    assert connection_id in mgr.active_channels[channel_id]

    await mgr.broadcast_local(channel_id, {"type": "NEW_MESSAGE", "content": "hello"})
    assert ws.send_text.await_count >= 1
    assert "NEW_MESSAGE" in ws.send_text.await_args_list[-1].args[0]

    await mgr.disconnect(channel_id=channel_id, connection_id=connection_id)
    assert channel_id not in mgr.active_channels
