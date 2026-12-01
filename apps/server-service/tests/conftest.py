import pytest


@pytest.fixture(autouse=True)
def enforce_test_environment(monkeypatch):
    """Enforce isolated offline test defaults across all server-service unit tests."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "ENVIRONMENT", "test")
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "mock")
    monkeypatch.setattr(settings, "STORAGE_PROVIDER", "local")


@pytest.fixture
def override_deps():
    """Yields app.dependency_overrides and guarantees cleanup after each test."""
    from app.main import app

    yield app.dependency_overrides
    app.dependency_overrides.clear()
