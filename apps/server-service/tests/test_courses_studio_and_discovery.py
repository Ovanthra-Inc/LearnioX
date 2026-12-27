import uuid
from unittest.mock import AsyncMock, MagicMock, patch
import httpx
import pytest

from app.api.deps import get_course_service, get_db, get_institution_service, get_search_service
from app.main import app
from app.schemas.course import CourseListResponse
from app.schemas.institution import InstitutionListResponse
from app.services.course_service import CourseService


@pytest.mark.asyncio
async def test_list_courses_normalizes_all_status_for_studio_manager():
    """Studio requests with status=ALL and visibility=ALL bypass public-only restriction after RBAC check."""
    institution_id = uuid.uuid4()
    user_id = uuid.uuid4()

    db = AsyncMock()
    service = CourseService(db=db, redis=None)
    service._check_institution_access = AsyncMock()
    service.repo = MagicMock()
    service.repo.list_courses = AsyncMock(return_value=([], 0))

    with (
        patch("app.services.course_service.cache_get", AsyncMock(return_value=None)),
        patch("app.services.course_service.cache_set", AsyncMock()),
    ):
        res = await service.list_courses(
            institution_id=institution_id,
            status="ALL",
            visibility="ALL",
            user_id=user_id,
        )

    assert res.total == 0
    service._check_institution_access.assert_awaited_once_with(
        institution_id, user_id, permission_code="course.update"
    )
    service.repo.list_courses.assert_awaited_once()
    call_kwargs = service.repo.list_courses.await_args.kwargs
    assert call_kwargs["institution_id"] == institution_id
    assert call_kwargs["status"] is None
    assert call_kwargs["visibility"] is None


@pytest.mark.asyncio
async def test_discovery_routes_do_not_shadow_core_trending_endpoints():
    """Verify /courses/trending and /institutions/trending bind to core paginated endpoints while /discovery/* serves search feeds."""
    mock_db = AsyncMock()
    mock_course_service = MagicMock()
    mock_course_service.get_public_courses = AsyncMock(
        return_value=CourseListResponse(total=0, page=1, limit=10, items=[])
    )
    mock_inst_service = MagicMock()
    mock_inst_service.list_institutions = AsyncMock(
        return_value=InstitutionListResponse(total=0, page=1, limit=10, items=[])
    )
    mock_search_service = MagicMock()
    mock_search_service.get_trending_courses = AsyncMock(return_value=[])
    mock_search_service.get_trending_institutions = AsyncMock(return_value=[])

    async def override_db():
        yield mock_db

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_course_service] = lambda: mock_course_service
    app.dependency_overrides[get_institution_service] = lambda: mock_inst_service
    app.dependency_overrides[get_search_service] = lambda: mock_search_service

    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            r_courses = await client.get("/api/v1/courses/trending")
            r_insts = await client.get("/api/v1/institutions/trending")
            r_disc_courses = await client.get("/api/v1/discovery/courses/trending")
            r_disc_insts = await client.get("/api/v1/discovery/institutions/trending")

        assert r_courses.status_code == 200
        assert "items" in r_courses.json()["data"]
        mock_course_service.get_public_courses.assert_awaited_once()

        assert r_insts.status_code == 200
        assert "items" in r_insts.json()["data"]
        mock_inst_service.list_institutions.assert_awaited_once()

        assert r_disc_courses.status_code == 200
        assert r_disc_courses.json()["data"] == []
        mock_search_service.get_trending_courses.assert_awaited_once()

        assert r_disc_insts.status_code == 200
        assert r_disc_insts.json()["data"] == []
        mock_search_service.get_trending_institutions.assert_awaited_once()
    finally:
        app.dependency_overrides.clear()
