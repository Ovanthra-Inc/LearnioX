import os
from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.core.config import settings
from app.core.exceptions import ForbiddenException
from app.models.user import User
from app.schemas.institution import CreateInstitutionRequest
from app.services.institution_service import InstitutionService


@pytest.mark.integration
@pytest.mark.asyncio
@pytest.mark.skipif(not os.getenv("INTEGRATION_DATABASE_URL"), reason="Requires PostgreSQL")
async def test_only_platform_admin_can_lift_suspension(monkeypatch):
    engine = create_async_engine(os.environ["INTEGRATION_DATABASE_URL"])
    try:
        async with AsyncSession(engine, expire_on_commit=False) as db:
            owner, admin = [
                User(name=name, email=f"{uuid4()}@example.com", is_verified=True)
                for name in ("Owner", "Admin")
            ]
            db.add_all([owner, admin])
            await db.flush()
            monkeypatch.setattr(settings, "SUPERADMIN_EMAILS", [admin.email])
            service = InstitutionService(db)
            academy = await service.create_institution(
                owner.id, CreateInstitutionRequest(name=f"School {uuid4()}")
            )
            await service.publish(academy.id, owner.id)
            with pytest.raises(ForbiddenException):
                await service.suspend(academy.id, owner.id)
            assert (await service.suspend(academy.id, admin.id)).status == "SUSPENDED"
            for action in (service.archive, service.publish):
                with pytest.raises(ForbiddenException):
                    await action(academy.id, owner.id)
            assert (await service.publish(academy.id, admin.id)).status == "ACTIVE"
    finally:
        await engine.dispose()
