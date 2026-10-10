import pytest
import json
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_ask_tutor_synchronous(async_client: AsyncClient):
    """Verifies standard synchronous AI tutor answer generation."""
    payload = {
        "student_question": "What is the difference between synchronous and asynchronous architectures?",
        "context_snippet": "Lecture 1: Distributed event loops and concurrency boundaries.",
    }
    resp = await async_client.post("/api/v1/ai/tutor/ask", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert "answer" in data["data"]
    assert len(data["data"]["answer"]) > 10
    assert "citations" in data["data"]


@pytest.mark.asyncio
async def test_ask_tutor_streaming_sse(async_client: AsyncClient):
    """Verifies real-time Server-Sent Events (SSE) token streaming for in-classroom AI tutor."""
    payload = {
        "student_question": "Explain how distributed locks work in high concurrency.",
        "context_snippet": "Lecture 4: Redis Redlock and atomic ownership verification [04:15].",
    }
    resp = await async_client.post("/api/v1/ai/tutor/ask/stream", json=payload)
    assert resp.status_code == 200
    assert "text/event-stream" in resp.headers.get("content-type", "")

    # Read the streamed body
    events = []
    tokens = []
    has_done_event = False

    for line in resp.text.split("\n"):
        line = line.strip()
        if line.startswith("data: "):
            event_data = json.loads(line[6:])
            events.append(event_data)
            if event_data.get("type") == "token":
                tokens.append(event_data.get("content", ""))
            elif event_data.get("type") == "done":
                has_done_event = True
                assert "confidence" in event_data
                assert "citations" in event_data

    assert len(tokens) > 5, "Expected multiple tokens streamed"
    assert has_done_event, "Expected final completion done event"
    full_text = "".join(tokens)
    assert len(full_text) > 20
