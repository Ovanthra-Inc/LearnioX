import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from app.services.tavily_search import TavilySearchService


@pytest.mark.asyncio
async def test_tavily_search_unconfigured():
    """Verifies that unconfigured TavilySearchService returns empty list gracefully."""
    service = TavilySearchService(api_key="")
    assert service.is_configured is False
    results = await service.search("Quantum Computing")
    assert results == []


@pytest.mark.asyncio
async def test_tavily_search_mocked_results():
    """Verifies TavilySearchService parses structured web search results correctly."""
    service = TavilySearchService(api_key="tvly-test-key-123")
    assert service.is_configured is True

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "results": [
            {
                "title": "Introduction to Algorithms",
                "url": "https://example.com/algo",
                "content": "Graph theory and tree structures",
                "score": 0.98,
            }
        ]
    }

    mock_client = AsyncMock()
    mock_client.post.return_value = mock_response

    with patch("app.services.tavily_search.get_http_client", return_value=mock_client):
        results = await service.search("Algorithms")
        assert len(results) == 1
        assert results[0]["title"] == "Introduction to Algorithms"
        assert results[0]["score"] == 0.98
        mock_client.post.assert_awaited_once()
        assert mock_client.post.call_args.kwargs["timeout"] == 15.0


@pytest.mark.asyncio
async def test_tavily_search_reuses_pooled_http_client():
    """Verifies repeated searches reuse a single pooled httpx.AsyncClient."""
    from app.core.http_client import close_http_client

    service = TavilySearchService(api_key="tvly-test-key-123")
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {"results": []}

    mock_client = MagicMock()
    mock_client.is_closed = False
    mock_client.post = AsyncMock(return_value=mock_response)
    mock_client.aclose = AsyncMock()

    await close_http_client()
    try:
        with patch("app.core.http_client.httpx.AsyncClient", return_value=mock_client) as mock_cls:
            await service.search("query 1")
            await service.search("query 2")
            assert mock_cls.call_count == 1
            assert mock_client.post.await_count == 2
    finally:
        await close_http_client()
