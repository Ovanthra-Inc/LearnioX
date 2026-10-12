import uuid
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.core.exceptions import NotFoundException
from app.schemas.automation import (
    AutomationTriggerRequest,
    AutomationUpdateRequest,
)
from app.services.automation_service import AutomationService, REGISTRY_RECIPES


@pytest.fixture
def mock_db():
    session = AsyncMock()
    session.flush = AsyncMock()
    session.commit = AsyncMock()
    session.refresh = AsyncMock()
    session.add = MagicMock()
    return session


@pytest.fixture
def automation_service(mock_db):
    service = AutomationService(db=mock_db)
    return service


def _mock_institution(inst_id: uuid.UUID, owner_id: uuid.UUID):
    inst = MagicMock()
    inst.id = inst_id
    inst.owner_id = owner_id
    inst.name = "Test Coaching Academy"
    inst.slug = "test-academy"
    return inst


@pytest.mark.asyncio
async def test_list_automations_returns_master_registry(automation_service, mock_db):
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    fake_inst = _mock_institution(inst_id, owner_id)

    # Mock DB queries: 1 for institution, 1 for custom automations
    mock_inst_res = MagicMock()
    mock_inst_res.scalar_one_or_none.return_value = fake_inst

    mock_custom_res = MagicMock()
    mock_custom_res.scalars.return_value.all.return_value = []

    mock_db.execute.side_effect = [mock_inst_res, mock_custom_res]

    results = await automation_service.list_automations(inst_id)
    assert len(results) == len(REGISTRY_RECIPES)
    ids = [r.id for r in results]
    assert "auto_transcribe_on_upload" in ids
    assert "auto_issue_certificate_on_completion" in ids
    assert "at_risk_inactivity_detector" in ids
    assert "weekly_creator_digest" in ids

    # Validate schema fields
    first = results[0]
    assert first.name
    assert first.category
    assert first.autonomy_level
    assert first.trigger_type
    assert first.risk_classification
    assert first.estimated_monthly_hours_saved > 0


@pytest.mark.asyncio
async def test_update_automation_custom_settings(automation_service, mock_db):
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    fake_inst = _mock_institution(inst_id, owner_id)

    # 1st query: get institution; 2nd query: find existing custom record (None)
    mock_inst_res = MagicMock()
    mock_inst_res.scalar_one_or_none.return_value = fake_inst

    mock_record_res = MagicMock()
    mock_record_res.scalar_one_or_none.return_value = None

    mock_db.execute.side_effect = [mock_inst_res, mock_record_res]

    update_req = AutomationUpdateRequest(
        is_enabled=True,
        autonomy_level="LEVEL_3_POLICY_BOUNDED",
        config={"inactivity_threshold_days": 21},
    )

    result = await automation_service.update_automation(
        institution_id=inst_id,
        automation_id="at_risk_inactivity_detector",
        payload=update_req,
    )

    assert result.id == "at_risk_inactivity_detector"
    assert result.is_enabled is True
    assert result.config["inactivity_threshold_days"] == 21
    assert mock_db.add.called
    assert mock_db.commit.called


@pytest.mark.asyncio
async def test_update_automation_not_found(automation_service, mock_db):
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    fake_inst = _mock_institution(inst_id, owner_id)

    mock_inst_res = MagicMock()
    mock_inst_res.scalar_one_or_none.return_value = fake_inst
    mock_db.execute.return_value = mock_inst_res

    with pytest.raises(NotFoundException):
        await automation_service.update_automation(
            institution_id=inst_id,
            automation_id="non_existent_automation_id",
            payload=AutomationUpdateRequest(is_enabled=True),
        )


@pytest.mark.asyncio
async def test_trigger_automation_dry_run(automation_service, mock_db):
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    fake_inst = _mock_institution(inst_id, owner_id)

    mock_inst_res = MagicMock()
    mock_inst_res.scalar_one_or_none.return_value = fake_inst

    mock_db.execute.side_effect = [mock_inst_res]
    mock_db.scalar.side_effect = [3, 42]  # course_count, student_count

    trigger_req = AutomationTriggerRequest(dry_run=True)
    res = await automation_service.trigger_automation(
        institution_id=inst_id,
        automation_id="weekly_creator_digest",
        payload=trigger_req,
        triggered_by_user_id=owner_id,
    )

    assert res.dry_run is True
    assert res.status == "SUCCESS"
    assert "Compiled executive briefing" in res.action_taken
    assert res.details["course_count"] == 3
    assert res.details["student_count"] == 42
    assert mock_db.add.called
    assert mock_db.commit.called


@pytest.mark.asyncio
async def test_trigger_automation_real_execution(automation_service, mock_db):
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    fake_inst = _mock_institution(inst_id, owner_id)

    mock_inst_res = MagicMock()
    mock_inst_res.scalar_one_or_none.return_value = fake_inst

    mock_db.execute.side_effect = [mock_inst_res]
    mock_db.scalar.side_effect = [5, 120]

    trigger_req = AutomationTriggerRequest(dry_run=False)
    res = await automation_service.trigger_automation(
        institution_id=inst_id,
        automation_id="weekly_creator_digest",
        payload=trigger_req,
        triggered_by_user_id=owner_id,
    )

    assert res.dry_run is False
    assert res.status == "SUCCESS"
    assert res.records_affected == 1
    assert mock_db.commit.called


@pytest.mark.asyncio
async def test_get_automation_stats(automation_service, mock_db):
    inst_id = uuid.uuid4()
    owner_id = uuid.uuid4()
    fake_inst = _mock_institution(inst_id, owner_id)

    mock_inst_res = MagicMock()
    mock_inst_res.scalar_one_or_none.return_value = fake_inst

    mock_custom_res = MagicMock()
    mock_custom_res.scalars.return_value.all.return_value = []

    mock_db.execute.side_effect = [mock_inst_res, mock_custom_res]
    mock_db.scalar.side_effect = [15, 2]  # total_executions, pending_approvals

    stats = await automation_service.get_stats(inst_id)
    assert stats.total_automations == len(REGISTRY_RECIPES)
    assert stats.active_automations >= 1
    assert stats.total_executions == 15
    assert stats.pending_approvals == 2
    assert stats.estimated_hours_saved_monthly > 0
