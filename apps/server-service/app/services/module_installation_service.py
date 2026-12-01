"""Tenant module catalog and activation lifecycle.

The registry is deliberately data-only. A module must be marked tenant
configurable only after its runtime entry points enforce that activation state.
AI is the first configurable module; the other built-in modules keep their
historical enabled behavior while route and lifecycle enforcement is completed.
"""

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.institution import Institution, InstitutionSettings
from app.models.module_installation import InstitutionModuleInstallation
from app.core.exceptions import ForbiddenException


MODULES: tuple[dict[str, Any], ...] = (
    {
        "id": "academy.foundation",
        "name": "Academy Foundation",
        "version": "1.0.0",
        "category": "foundation",
        "description": "Identity, institutions, tenant boundaries, and access control.",
        "required": True,
        "enabled_by_default": True,
        "tenant_configurable": False,
        "dependencies": [],
        "capabilities": ["auth.sessions", "institutions.workspaces", "rbac.roles_and_permissions"],
    },
    {
        "id": "learning.delivery",
        "name": "Learning and Course Delivery",
        "version": "1.0.0",
        "category": "learning",
        "description": "Course discovery, curriculum, enrollment, progress, assessments, and certificates.",
        "required": False,
        "enabled_by_default": True,
        "tenant_configurable": False,
        "dependencies": ["academy.foundation"],
        "capabilities": ["courses.catalog_and_curriculum", "enrollments.progress", "assessments.delivery", "certificates.issuance"],
    },
    {
        "id": "creator.studio",
        "name": "Creator Studio",
        "version": "1.0.0",
        "category": "creator_tools",
        "description": "Institution workspace for course authoring, learner operations, and analytics.",
        "required": False,
        "enabled_by_default": True,
        "tenant_configurable": False,
        "dependencies": ["academy.foundation", "learning.delivery"],
        "capabilities": ["studio.course_authoring", "studio.learner_management", "studio.analytics"],
    },
    {
        "id": "community.core",
        "name": "Community",
        "version": "1.0.0",
        "category": "community",
        "description": "Institution channels, discussions, and learner interaction.",
        "required": False,
        "enabled_by_default": True,
        "tenant_configurable": False,
        "dependencies": ["academy.foundation"],
        "capabilities": ["community.channels", "community.discussions", "community.realtime"],
    },
    {
        "id": "commerce.education",
        "name": "Education Commerce",
        "version": "1.0.0",
        "category": "commerce",
        "description": "Course purchases, memberships, subscriptions, coupons, and payment reconciliation.",
        "required": False,
        "enabled_by_default": True,
        "tenant_configurable": False,
        "dependencies": ["academy.foundation", "learning.delivery"],
        "capabilities": ["commerce.course_purchases", "commerce.memberships", "commerce.coupons"],
    },
    {
        "id": "classroom.live",
        "name": "Live Classroom",
        "version": "1.0.0",
        "category": "classroom",
        "description": "Realtime classroom sessions, attendance, chat, and collaborative tools.",
        "required": False,
        "enabled_by_default": True,
        "tenant_configurable": False,
        "dependencies": ["academy.foundation", "learning.delivery"],
        "capabilities": ["classroom.sessions", "classroom.attendance", "classroom.realtime_interaction"],
    },
    {
        "id": "ai.learning",
        "name": "AI Learning and Creator Tools",
        "version": "1.0.0",
        "category": "artificial_intelligence",
        "description": "AI tutoring, assessment generation and grading, curriculum help, and transcription.",
        "required": False,
        "enabled_by_default": True,
        "tenant_configurable": True,
        "dependencies": ["academy.foundation", "learning.delivery"],
        "capabilities": [
            "ai.tutoring",
            "ai.assessment_generation",
            "ai.grading",
            "ai.curriculum_outlining",
            "ai.video_summarization",
            "ai.lecture_transcription",
            "ai.creator_workflows",
        ],
    },
)

MODULES_BY_ID = {module["id"]: module for module in MODULES}


async def ensure_module_enabled(
    db: AsyncSession, institution_id: UUID, module_id: str
) -> None:
    """Fail closed for an explicitly disabled tenant module; preserve legacy defaults."""
    module = MODULES_BY_ID.get(module_id)
    if module is None:
        raise KeyError(f"Unknown module: {module_id}")

    installation = await db.scalar(
        select(InstitutionModuleInstallation.is_enabled).where(
            InstitutionModuleInstallation.institution_id == institution_id,
            InstitutionModuleInstallation.module_id == module_id,
        )
    )
    if installation is not None:
        enabled = bool(installation)
    elif module_id == "ai.learning":
        legacy_setting = await db.scalar(
            select(InstitutionSettings.enable_ai).where(
                InstitutionSettings.institution_id == institution_id
            )
        )
        enabled = module["enabled_by_default"] if legacy_setting is None else bool(legacy_setting)
    else:
        enabled = bool(module["enabled_by_default"])

    if not enabled:
        raise ForbiddenException(
            message=f"The {module['name']} module is disabled for this institution.",
            error_code="MODULE_DISABLED",
            details=[module_id],
        )


def get_dependency_closure(module_id: str) -> list[str]:
    """Return dependencies in install order, followed by the requested module."""
    if module_id not in MODULES_BY_ID:
        raise KeyError(module_id)

    ordered: list[str] = []
    visited: set[str] = set()
    visiting: set[str] = set()

    def visit(current: str) -> None:
        if current in visiting:
            raise ValueError(f"Module dependency cycle detected at {current}")
        if current in visited:
            return
        visiting.add(current)
        for dependency in MODULES_BY_ID[current]["dependencies"]:
            if dependency not in MODULES_BY_ID:
                raise ValueError(f"Unknown module dependency: {dependency}")
            visit(dependency)
        visiting.remove(current)
        visited.add(current)
        ordered.append(current)

    visit(module_id)
    return ordered


async def list_institution_modules(
    db: AsyncSession, institution_id: UUID
) -> list[dict[str, Any]]:
    result = await db.scalars(
        select(InstitutionModuleInstallation).where(
            InstitutionModuleInstallation.institution_id == institution_id
        )
    )
    installations = {item.module_id: item for item in result.all()}
    institution_settings = await db.scalar(
        select(InstitutionSettings).where(
            InstitutionSettings.institution_id == institution_id
        )
    )

    response = []
    for module in MODULES:
        installation = installations.get(module["id"])
        if installation is not None:
            enabled = bool(installation.is_enabled)
            custom_settings = installation.settings_json or {}
        elif module["id"] == "ai.learning" and institution_settings is not None:
            # Preserve the original AI setting for tenants created before this registry.
            enabled = bool(institution_settings.enable_ai)
            custom_settings = {}
        else:
            # Existing product features remain available unless a tenant explicitly changes them.
            enabled = bool(module["enabled_by_default"])
            custom_settings = {}

        response.append(
            {
                **module,
                "is_installed": installation is not None or bool(module["enabled_by_default"]),
                "is_enabled": enabled,
                "settings": custom_settings,
                "enabled_at": installation.enabled_at if installation and enabled else None,
            }
        )
    return response


async def set_institution_module_enabled(
    db: AsyncSession,
    institution_id: UUID,
    module_id: str,
    enabled: bool,
    actor_id: UUID,
) -> list[dict[str, Any]]:
    module = MODULES_BY_ID.get(module_id)
    if module is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown module.")

    # Serialize tenant configuration changes so concurrent requests cannot
    # leave the dependency graph in a partially activated state.
    institution_exists = await db.scalar(
        select(Institution.id)
        .where(Institution.id == institution_id, Institution.is_deleted.is_(False))
        .with_for_update()
    )
    if institution_exists is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found.")

    states = await list_institution_modules(db, institution_id)
    current_states = {item["id"]: item["is_enabled"] for item in states}
    if current_states[module_id] == enabled:
        return states

    if not module["tenant_configurable"]:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This module is not tenant configurable yet.",
        )
    if module["required"] and not enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Required platform modules cannot be disabled.",
        )

    if enabled:
        # Dependencies are activated in the same transaction before the selected module.
        targets = get_dependency_closure(module_id)
        for target_id in targets:
            if not current_states.get(target_id, False):
                await _write_module_state(db, institution_id, target_id, True, actor_id)
    else:
        dependents = []
        for candidate in MODULES:
            if candidate["id"] == module_id or not current_states.get(candidate["id"], False):
                continue
            if module_id in get_dependency_closure(candidate["id"]):
                dependents.append(candidate["id"])
        if dependents:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"message": "Disable dependent modules first.", "dependents": dependents},
            )
        await _write_module_state(db, institution_id, module_id, False, actor_id)

    await db.flush()
    return await list_institution_modules(db, institution_id)


async def _write_module_state(
    db: AsyncSession,
    institution_id: UUID,
    module_id: str,
    enabled: bool,
    actor_id: UUID,
) -> None:
    module = MODULES_BY_ID[module_id]
    installation = await db.scalar(
        select(InstitutionModuleInstallation).where(
            InstitutionModuleInstallation.institution_id == institution_id,
            InstitutionModuleInstallation.module_id == module_id,
        )
    )
    now = datetime.now(timezone.utc)
    if installation is None:
        installation = InstitutionModuleInstallation(
            institution_id=institution_id,
            module_id=module_id,
            version=module["version"],
            is_enabled=enabled,
            enabled_at=now if enabled else None,
            settings_json={},
            installed_by=actor_id,
            updated_by=actor_id,
        )
        db.add(installation)
    else:
        installation.version = module["version"]
        installation.is_enabled = enabled
        installation.enabled_at = now if enabled else None
        installation.updated_by = actor_id
    if module_id == "ai.learning":
        institution_settings = await db.scalar(
            select(InstitutionSettings).where(
                InstitutionSettings.institution_id == institution_id
            )
        )
        if institution_settings is None:
            institution_settings = InstitutionSettings(
                institution_id=institution_id,
                enable_ai=enabled,
            )
            db.add(institution_settings)
        else:
            institution_settings.enable_ai = enabled

