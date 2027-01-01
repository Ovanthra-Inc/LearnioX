import json
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.dialects import postgresql

from app.api.deps import get_current_active_user, get_db, get_institution_service, get_redis
from app.core.exceptions import NotFoundException
from app.main import app
from app.repositories.institution_repository import InstitutionRepository
from app.schemas.institution import (
    InstitutionLandingPageResponse,
    InstitutionResponse,
    InstitutionSettingsResponse,
    InstitutionStatisticsResponse,
)
from app.services.institution_service import InstitutionService


class _FakeScalarsResult:
    def __init__(self, values):
        self._values = list(values)

    def all(self):
        return list(self._values)


class _FakeExecuteResult:
    def __init__(self, *, scalar_values=None, row=None):
        self._scalar_values = scalar_values or []
        self._row = row

    def scalars(self):
        return _FakeScalarsResult(self._scalar_values)

    def first(self):
        return self._row


def _compile_pg(stmt) -> str:
    return str(stmt.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": False}))


@pytest.mark.asyncio
async def test_institution_repository_get_statistics_aggregates_and_deduplicates_instructors():
    """Verify SQL aggregations cover courses, students, lessons, instructors, reviews, and views."""
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    member_instructor_id = uuid.uuid4()
    course_creator_id = uuid.uuid4()

    db = AsyncMock()
    scalar_sql = []
    execute_sql = []

    scalar_returns = [4, 28, 36, 412]
    execute_returns = [
        _FakeExecuteResult(scalar_values=[owner_id, member_instructor_id]),
        _FakeExecuteResult(scalar_values=[owner_id, course_creator_id]),
        _FakeExecuteResult(row=(9, Decimal("4.6667"))),
    ]

    async def fake_scalar(stmt):
        scalar_sql.append(_compile_pg(stmt))
        return scalar_returns[len(scalar_sql) - 1]

    async def fake_execute(stmt):
        execute_sql.append(_compile_pg(stmt))
        return execute_returns[len(execute_sql) - 1]

    db.scalar = AsyncMock(side_effect=fake_scalar)
    db.execute = AsyncMock(side_effect=fake_execute)

    repo = InstitutionRepository(db)
    stats = await repo.get_statistics(inst_id, owner_id, published_only=False)

    assert stats == {
        "total_courses": 4,
        "total_students": 28,
        "total_instructors": 3,  # owner_id + member_instructor_id + course_creator_id deduplicated
        "total_views": 412,
        "total_lessons": 36,
        "total_reviews": 9,
        "average_rating": 4.67,
    }
    assert any("FROM courses" in q and "courses.is_deleted" in q for q in scalar_sql)
    assert any("FROM enrollments" in q and "enrollments.status IN" in q for q in scalar_sql)
    assert any("FROM lessons" in q and "JOIN course_modules" in q for q in scalar_sql)
    assert any("FROM analytics_events" in q and "analytics_events.tenant_id" in q for q in scalar_sql)
    assert any("FROM institution_members" in q and "roles.name IN" in q for q in execute_sql)
    assert any("FROM course_reviews" in q and "course_reviews.is_approved" in q for q in execute_sql)


@pytest.mark.asyncio
async def test_institution_repository_published_only_filters_draft_and_private_items():
    """Public landing-page stats restrict courses/lessons/reviews to published and public items."""
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()

    db = AsyncMock()
    captured_sql = []

    scalar_returns = [0, 0, 0, 0]
    execute_returns = [
        _FakeExecuteResult(scalar_values=[]),
        _FakeExecuteResult(scalar_values=[]),
        _FakeExecuteResult(row=(0, None)),
    ]
    s_idx = 0
    e_idx = 0

    async def fake_scalar(stmt):
        nonlocal s_idx
        captured_sql.append(_compile_pg(stmt))
        val = scalar_returns[s_idx]
        s_idx += 1
        return val

    async def fake_execute(stmt):
        nonlocal e_idx
        captured_sql.append(_compile_pg(stmt))
        val = execute_returns[e_idx]
        e_idx += 1
        return val

    db.scalar = AsyncMock(side_effect=fake_scalar)
    db.execute = AsyncMock(side_effect=fake_execute)

    repo = InstitutionRepository(db)
    stats = await repo.get_statistics(inst_id, owner_id, published_only=True)

    assert stats == {
        "total_courses": 0,
        "total_students": 0,
        "total_instructors": 1,  # owner always counts as at least 1
        "total_views": 0,
        "total_lessons": 0,
        "total_reviews": 0,
        "average_rating": 0.0,
    }
    course_query = captured_sql[0]
    lesson_query = captured_sql[2]
    assert "courses.status =" in course_query
    assert "courses.visibility =" in course_query
    assert "course_modules.is_published" in lesson_query
    assert "lessons.status =" in lesson_query


@pytest.mark.asyncio
async def test_institution_service_get_statistics_uses_redis_cache_and_landing_page_scope():
    """get_statistics caches computed metrics in Redis and landing-page queries published_only=True."""
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()

    fake_inst = MagicMock()
    fake_inst.id = inst_id
    fake_inst.owner_id = owner_id
    fake_inst.name = "Ovanthra Academy"
    fake_inst.slug = "ovanthra-academy"
    fake_inst.tagline = None
    fake_inst.description = None
    fake_inst.email = None
    fake_inst.phone = None
    fake_inst.website = None
    fake_inst.status = "ACTIVE"
    fake_inst.visibility = "PUBLIC"
    fake_inst.is_verified = True
    fake_inst.logo_file_id = None
    fake_inst.banner_file_id = None
    fake_inst.favicon_file_id = None
    fake_inst.logo_url = None
    fake_inst.banner_url = None
    fake_inst.favicon_url = None
    fake_inst.created_at = datetime.now(timezone.utc)

    db = AsyncMock()
    fake_redis = MagicMock()
    cache_store = {}

    async def fake_get(key):
        return cache_store.get(key)

    async def fake_setex(key, ttl, value):
        cache_store[key] = value
        return True

    fake_redis.get = AsyncMock(side_effect=fake_get)
    fake_redis.setex = AsyncMock(side_effect=fake_setex)

    service = InstitutionService(db, redis=fake_redis)
    service.repo = MagicMock()
    service.repo.get_by_id = AsyncMock(return_value=fake_inst)
    service.repo.get_by_slug = AsyncMock(return_value=fake_inst)
    service.repo.get_settings = AsyncMock(return_value=InstitutionSettingsResponse())
    service.repo.list_social_links = AsyncMock(return_value=[])
    service.repo.get_statistics = AsyncMock(
        return_value={
            "total_courses": 5,
            "total_students": 120,
            "total_instructors": 4,
            "total_views": 950,
            "total_lessons": 48,
            "total_reviews": 22,
            "average_rating": 4.85,
        }
    )
    service.storage_repo = MagicMock()
    service.storage_repo.get_file_by_id = AsyncMock(return_value=None)

    # First call computes & caches under admin scope
    first = await service.get_statistics(inst_id)
    assert first.total_courses == 5
    assert first.average_rating == 4.85
    service.repo.get_statistics.assert_awaited_once_with(
        institution_id=inst_id,
        owner_id=owner_id,
        published_only=False,
    )
    assert f"inst:{inst_id}:statistics:admin" in cache_store
    cached_payload = json.loads(cache_store[f"inst:{inst_id}:statistics:admin"])
    assert cached_payload["total_students"] == 120

    # Second call hits Redis cache without querying repo again
    second = await service.get_statistics(inst_id)
    assert second == first
    assert service.repo.get_statistics.await_count == 1

    # Public landing page computes under separate published_only=True cache key
    landing = await service.get_landing_page("ovanthra-academy")
    assert isinstance(landing, InstitutionLandingPageResponse)
    assert landing.statistics.total_courses == 5
    assert f"inst:{inst_id}:statistics:public" in cache_store
    service.repo.get_statistics.assert_awaited_with(
        institution_id=inst_id,
        owner_id=owner_id,
        published_only=True,
    )


@pytest.mark.asyncio
async def test_institution_service_get_statistics_raises_404_when_missing():
    """Deleted or unknown institutions always raise NotFoundException."""
    db = AsyncMock()
    service = InstitutionService(db)
    service.repo = MagicMock()
    service.repo.get_by_id = AsyncMock(return_value=None)

    with pytest.raises(NotFoundException) as exc:
        await service.get_statistics(uuid.uuid4())
    assert exc.value.error_code == "INSTITUTION_NOT_FOUND"


@pytest.mark.asyncio
async def test_institution_statistics_and_landing_page_http_endpoints(override_deps):
    """Verify /statistics enforces auth while returning stats and /landing-page serves public stats."""
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    stats = InstitutionStatisticsResponse(
        total_courses=6,
        total_students=240,
        total_instructors=3,
        total_views=1500,
        total_lessons=72,
        total_reviews=31,
        average_rating=4.9,
    )
    mock_service = MagicMock()
    mock_service.get_statistics = AsyncMock(return_value=stats)
    mock_service.get_landing_page = AsyncMock(
        return_value=InstitutionLandingPageResponse(
            institution=InstitutionResponse(
                id=inst_id,
                owner_id=owner_id,
                name="Ovanthra Academy",
                slug="ovanthra-academy",
                status="ACTIVE",
                visibility="PUBLIC",
                created_at=datetime.now(timezone.utc),
            ),
            settings=InstitutionSettingsResponse(),
            social_links=[],
            statistics=stats,
        )
    )

    fake_owner = MagicMock(id=owner_id, is_active=True)
    fake_inst_row = MagicMock(id=inst_id, owner_id=owner_id, name="Ovanthra Academy", slug="ovanthra-academy")
    fake_db = AsyncMock()

    class _OwnerScalarsResult:
        def first(self):
            return fake_inst_row

    fake_db.execute = AsyncMock(return_value=MagicMock(scalars=lambda: _OwnerScalarsResult()))

    async def _fake_get_db():
        yield fake_db

    override_deps[get_institution_service] = lambda: mock_service
    override_deps[get_db] = _fake_get_db
    override_deps[get_redis] = lambda: None

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        unauth_stats = await client.get(f"/api/v1/institutions/{inst_id}/statistics")
        landing_res = await client.get("/api/v1/institutions/ovanthra-academy/landing-page")

    assert unauth_stats.status_code == 401
    assert landing_res.status_code == 200
    assert landing_res.json()["data"]["statistics"]["total_lessons"] == 72
    assert landing_res.json()["data"]["statistics"]["total_instructors"] == 3

    override_deps[get_current_active_user] = lambda: fake_owner

    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        stats_res = await client.get(f"/api/v1/institutions/{inst_id}/statistics")

    assert stats_res.status_code == 200
    assert stats_res.json()["data"]["total_courses"] == 6
    assert stats_res.json()["data"]["total_students"] == 240
    assert stats_res.json()["data"]["average_rating"] == 4.9


@pytest.mark.asyncio
async def test_invalidate_institution_profile_clears_admin_and_public_statistics_keys():
    """invalidate_institution_profile removes profile and both statistics cache keys directly."""
    from unittest.mock import patch
    from app.cache import redis_client

    inst_id = uuid.uuid4()
    mock_redis = MagicMock()
    mock_redis.delete = AsyncMock()

    with patch("app.cache.redis_client.get_redis", new_callable=AsyncMock, return_value=mock_redis):
        await redis_client.invalidate_institution_profile(inst_id)

    mock_redis.delete.assert_any_await(f"inst:{inst_id}:profile")
    mock_redis.delete.assert_any_await(f"inst:{inst_id}:statistics:admin")
    mock_redis.delete.assert_any_await(f"inst:{inst_id}:statistics:public")
