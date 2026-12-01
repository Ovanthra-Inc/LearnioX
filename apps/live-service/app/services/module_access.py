from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.services import internal_client


class ModuleDisabledError(PermissionError):
    """Raised when a tenant has explicitly disabled a live-service module."""


class ModuleAccessUnavailable(RuntimeError):
    """Raised when the shared tenant module registry cannot be read."""


async def ensure_tenant_module_enabled(
    db: AsyncSession, institution_id: UUID, module_id: str
) -> None:
    try:
        enabled = await internal_client.is_module_enabled(institution_id, module_id)
    except Exception as exc:
        raise ModuleAccessUnavailable("Tenant module registry could not be checked") from exc

    if not enabled:
        raise ModuleDisabledError(f"The {module_id} module is disabled for this institution.")
