import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.services.seed_service import SeedService


@pytest.fixture
def mock_db():
    session = AsyncMock()
    session.scalar = AsyncMock()
    session.execute = AsyncMock()
    session.commit = AsyncMock()
    session.flush = AsyncMock()
    session.add = MagicMock()
    session.add_all = MagicMock()
    return session


@pytest.mark.asyncio
async def test_is_database_empty_true_when_counts_zero(mock_db):
    """Should return True if any core entity count is 0."""
    # user_count=0, inst_count=0, course_count=0
    mock_db.scalar.side_effect = [0, 0, 0]
    is_empty = await SeedService.is_database_empty(mock_db)
    assert is_empty is True


@pytest.mark.asyncio
async def test_is_database_empty_false_when_counts_positive(mock_db):
    """Should return False if all core entity counts are > 0."""
    # user_count=4, inst_count=3, course_count=8
    mock_db.scalar.side_effect = [4, 3, 8]
    is_empty = await SeedService.is_database_empty(mock_db)
    assert is_empty is False


@pytest.mark.asyncio
async def test_is_database_empty_handles_exception_safely(mock_db):
    """Should catch query exception and return False safely without crashing."""
    mock_db.scalar.side_effect = Exception("Database table not found")
    is_empty = await SeedService.is_database_empty(mock_db)
    assert is_empty is False


@pytest.mark.asyncio
async def test_auto_seed_skips_when_db_not_empty():
    """Should skip seeding when database already contains data."""
    mock_session = AsyncMock()
    mock_session.scalar.side_effect = [4, 3, 8]  # users, insts, courses all > 0
    mock_session.execute = AsyncMock()

    with patch("app.services.seed_service.AsyncSessionLocal") as mock_session_local, \
         patch.object(SeedService, "seed_all", new_callable=AsyncMock) as mock_seed_all:

        mock_session_local.return_value.__aenter__.return_value = mock_session
        result = await SeedService.auto_seed_if_needed()

        assert result is False
        mock_seed_all.assert_not_called()


@pytest.mark.asyncio
async def test_auto_seed_executes_when_db_empty():
    """Should execute seed_all when database is detected as empty."""
    mock_session = AsyncMock()
    mock_session.scalar.side_effect = [0, 0, 0]  # users, insts, courses all 0
    mock_session.execute = AsyncMock()

    with patch("app.services.seed_service.AsyncSessionLocal") as mock_session_local, \
         patch.object(SeedService, "seed_all", new_callable=AsyncMock) as mock_seed_all:

        mock_seed_all.return_value = {"courses_seeded": 8, "users_seeded": 4}
        mock_session_local.return_value.__aenter__.return_value = mock_session

        result = await SeedService.auto_seed_if_needed()

        assert result is True
        mock_seed_all.assert_called_once()


@pytest.mark.asyncio
async def test_seed_all_requires_seed_admin_password(monkeypatch):
    """SeedService.seed_all must fail fast instead of using a hardcoded password."""
    monkeypatch.delenv("SEED_ADMIN_PASSWORD", raising=False)
    with patch("app.services.seed_service.settings.SEED_ADMIN_PASSWORD", None):
        with pytest.raises(RuntimeError, match="SEED_ADMIN_PASSWORD"):
            await SeedService.seed_all(AsyncMock(), verbose=False)

