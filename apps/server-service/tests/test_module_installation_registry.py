import pytest
from pydantic import ValidationError

from app.schemas.module_installation import SetModuleEnabledRequest
from app.services.module_installation_service import (
    MODULES,
    MODULES_BY_ID,
    get_dependency_closure,
)


def test_ai_module_dependency_closure_is_dependency_first():
    assert get_dependency_closure("ai.learning") == [
        "academy.foundation",
        "learning.delivery",
        "ai.learning",
    ]


def test_module_registry_ids_are_unique_and_dependencies_exist():
    ids = [module["id"] for module in MODULES]

    assert len(ids) == len(set(ids))
    assert all(dependency in MODULES_BY_ID for module in MODULES for dependency in module["dependencies"])


def test_only_modules_with_activation_enforcement_are_tenant_configurable():
    configurable = {module["id"] for module in MODULES if module["tenant_configurable"]}

    assert configurable == {"ai.learning"}


def test_module_activation_payload_rejects_unrecognized_fields():
    with pytest.raises(ValidationError):
        SetModuleEnabledRequest(enabled=True, provider_api_key="should-not-be-persisted")
