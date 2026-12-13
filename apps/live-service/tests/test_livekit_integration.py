"""Opt in with LIVEKIT_TEST_URL, LIVEKIT_TEST_KEY and LIVEKIT_TEST_SECRET."""
import os
from uuid import uuid4

import jwt
import pytest

from app.services.media_provider import LiveKitMediaProvider


@pytest.mark.asyncio
@pytest.mark.skipif(not os.getenv("LIVEKIT_TEST_URL"), reason="Requires dedicated LiveKit test server")
async def test_livekit_room_and_grants():
    secret = os.environ["LIVEKIT_TEST_SECRET"]
    provider = LiveKitMediaProvider(os.environ["LIVEKIT_TEST_KEY"], secret, os.environ["LIVEKIT_TEST_URL"])
    room = "test-" + uuid4().hex
    created = await provider.create_room(room)
    try:
        assert created.room_name == room
        for role, publish in [("HOST", True), ("STUDENT", False)]:
            token = await provider.generate_token(room, uuid4(), role, role, publish)
            claims = jwt.decode(token, secret, algorithms=["HS256"], issuer=provider.api_key)
            grants = claims["video"]
            assert grants["room"] == room and grants["roomJoin"]
            assert grants["canPublish"] is publish
            assert grants.get("roomAdmin", False) is publish
    finally:
        assert await provider.end_room(room)
