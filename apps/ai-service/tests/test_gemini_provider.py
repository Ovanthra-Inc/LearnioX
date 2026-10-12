import pytest
from unittest.mock import AsyncMock, MagicMock
from app.core.exceptions import AIProviderException
from app.providers.gemini import GeminiLLMProvider


@pytest.mark.asyncio
async def test_gemini_provider_unconfigured():
    provider = GeminiLLMProvider(api_key=None)
    assert provider.provider_name == "gemini"
    assert provider.is_configured is False

    with pytest.raises(AIProviderException) as exc_info:
        await provider.generate_text("Hello")
    assert "Gemini API Key is not configured" in str(exc_info.value)

    with pytest.raises(AIProviderException) as exc_info:
        await provider.generate_json("Generate JSON")
    assert "Gemini API Key is not configured" in str(exc_info.value)


@pytest.mark.asyncio
async def test_gemini_provider_generate_text_mocked():
    provider = GeminiLLMProvider(api_key="test_key_123")
    assert provider.is_configured is True
    assert provider._client is not None

    mock_response = MagicMock()
    mock_response.text = "  Hello from Gemini 2.0 Flash!  "

    provider._client.aio.models.generate_content = AsyncMock(return_value=mock_response)

    result = await provider.generate_text("Say hello")
    assert result == "Hello from Gemini 2.0 Flash!"
    provider._client.aio.models.generate_content.assert_awaited_once()


@pytest.mark.asyncio
async def test_gemini_provider_generate_json_mocked():
    provider = GeminiLLMProvider(api_key="test_key_123")
    assert provider.is_configured is True

    mock_response = MagicMock()
    mock_response.text = '```json\n{"quiz": "Python Async", "questions": 5}\n```'

    provider._client.aio.models.generate_content = AsyncMock(return_value=mock_response)

    result = await provider.generate_json("Generate quiz json")
    assert isinstance(result, dict)
    assert result["quiz"] == "Python Async"
    assert result["questions"] == 5
    provider._client.aio.models.generate_content.assert_awaited_once()
