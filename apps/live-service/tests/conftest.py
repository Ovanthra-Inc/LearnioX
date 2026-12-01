import pytest


@pytest.fixture(autouse=True)
def enforce_live_test_environment(monkeypatch):
    """Enforce isolated offline test defaults across all live-service tests."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "ENVIRONMENT", "test")
    monkeypatch.setattr(settings, "MEDIA_PROVIDER", "dev")


@pytest.fixture
def override_deps():
    """Yields app.dependency_overrides and guarantees cleanup after each test."""
    from app.main import app

    yield app.dependency_overrides
    app.dependency_overrides.clear()
