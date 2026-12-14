"""Service request progress reflects observed Infrahub runs and review state."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    from types import ModuleType


@pytest.fixture(scope="module")
def status() -> ModuleType:
    path = Path(__file__).resolve().parents[2] / "service_catalog" / "utils" / "request_status.py"
    spec = importlib.util.spec_from_file_location("service_catalog_request_status", path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _task(number: int, target: str, state: str, conclusion: str) -> dict:
    return {
        "id": f"task-{number}",
        "created_at": f"2026-01-01T00:00:0{number}Z",
        "title": "Run generator generate-avd-device-hostvar",
        "workflow": "generator-run",
        "related_nodes": [{"id": target, "kind": "DcimDevice"}],
        "state": state,
        "conclusion": conclusion,
    }


def test_running_and_failed_tasks_remain_visible_until_retried(status: ModuleType) -> None:
    tasks = [_task(1, "leaf-a", "COMPLETED", "failure"), _task(2, "leaf-b", "RUNNING", "")]

    runs = status.latest_tasks(tasks)["AVD hostvars"]
    assert status.step_status(runs) == "Running"

    tasks.append(_task(3, "leaf-b", "COMPLETED", "success"))
    assert status.step_status(status.latest_tasks(tasks)["AVD hostvars"]) == "Needs attention"

    tasks.append(_task(4, "leaf-a", "COMPLETED", "success"))
    runs = status.latest_tasks(tasks)["AVD hostvars"]
    assert len(runs) == 2
    assert status.step_status(runs) == "Completed"


def test_unreported_generator_has_no_success_state(status: ModuleType) -> None:
    assert status.step_status([]) == "No run reported"


@pytest.mark.parametrize(
    ("state", "draft", "approvals", "rejections", "expected"),
    [
        ("open", True, 0, 0, "Draft"),
        ("open", False, 0, 0, "Awaiting review"),
        ("open", False, 1, 0, "Approval recorded"),
        ("open", False, 1, 1, "Changes requested"),
        ("merged", False, 1, 0, "Merged"),
        ("closed", False, 0, 0, "Closed"),
    ],
)
def test_review_status(
    status: ModuleType, state: str, draft: bool, approvals: int, rejections: int, expected: str
) -> None:
    request = status.Request(
        id="pc",
        name="Add network segment: example",
        workflow="Network segment",
        branch="add-segment-example",
        destination="main",
        created_at="",
        state=state,
        draft=draft,
        approvals=approvals,
        rejections=rejections,
        validations=(),
    )

    assert request.review_status == expected
