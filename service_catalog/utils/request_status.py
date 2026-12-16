"""Read request milestones from Infrahub proposed changes and tasks."""

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from .api import InfrahubClient

WORKFLOWS = {
    "segments": ("Add network segment:", "Network segment"),
    "servers": ("Add server:", "Server"),
    "tenants": ("Add tenant:", "Tenant"),
    "fabrics": ("Generate fabric:", "Fabric regeneration"),
}
GENERATOR_STEPS = {
    "generate-fabric": "Fabric generation",
    "generate-pod": "Pod generation",
    "generate-rack": "Rack generation",
    "generate-server-cabling": "Server cabling",
    "generate-avd-device-hostvar": "AVD hostvars",
    "generate-avd-device-structured-config": "AVD structured configs",
}
TASK_WORKFLOWS = ["request-generator-definition-run", "generator-run", "proposed-changed-refresh-artifacts"]
FIELDS = """
fragment RequestFields on CoreProposedChange {
    id
    name { value }
    source_branch { value }
    destination_branch { value }
    state { value }
    is_draft { value }
    approved_by { count }
    rejected_by { count }
}
"""
ORDER = {"by": [{"field": "node_metadata__created_at", "direction": "DESC"}]}


@dataclass(frozen=True)
class Request:
    """A proposed change created by the service catalog."""

    id: str
    name: str
    workflow: str
    branch: str
    destination: str
    created_at: str
    state: str
    draft: bool
    approvals: int
    rejections: int
    validations: tuple[str, ...]

    @property
    def review_status(self) -> str:
        """Describe Infrahub's review state independently of generation."""
        if self.state != "open":
            return self.state.replace("_", " ").capitalize() or "State unavailable"
        if self.draft:
            return "Draft"
        if self.rejections:
            return "Changes requested"
        if self.approvals:
            return "Approval recorded"
        return "Awaiting review"


def _request(edge: dict[str, Any]) -> Request | None:
    node = edge["node"]
    name = _value(node, "name") or ""
    workflow = next((label for prefix, label in WORKFLOWS.values() if name.startswith(prefix)), None)
    if workflow is None:
        return None
    return Request(
        id=node["id"],
        name=name,
        workflow=workflow,
        branch=_value(node, "source_branch") or "",
        destination=_value(node, "destination_branch") or "",
        created_at=(edge.get("node_metadata") or {}).get("created_at") or "",
        state=_value(node, "state") or "",
        draft=bool(_value(node, "is_draft")),
        approvals=node["approved_by"]["count"],
        rejections=node["rejected_by"]["count"],
        validations=tuple(
            _value(edge["node"], "conclusion") or "" for edge in node.get("validations", {}).get("edges", [])
        ),
    )


def _value(node: dict[str, Any], field: str) -> Any:
    return (node.get(field) or {}).get("value")


def list_requests(client: "InfrahubClient", branch: str) -> list[Request]:
    """Get recent catalog changes from Infrahub, independent of browser session."""
    selections = "\n".join(
        f"""{key}: CoreProposedChange(name__value: ${key}, partial_match: true, limit: 20, order: $order) {{
            edges {{ node {{ ...RequestFields }} node_metadata {{ created_at }} }}
        }}"""
        for key in WORKFLOWS
    )
    variables = {key: prefix for key, (prefix, _) in WORKFLOWS.items()}
    result = client.execute_graphql(
        "query($segments: String!, $servers: String!, $tenants: String!, $fabrics: String!, $order: OrderInput!) {"
        f"{selections}}}\n{FIELDS}",
        {**variables, "order": ORDER},
        branch=branch,
    )
    requests = [
        request for changes in result.values() for edge in changes["edges"] if (request := _request(edge)) is not None
    ]
    return sorted(requests, key=lambda request: request.created_at, reverse=True)


def get_request(client: "InfrahubClient", branch: str, request_id: str) -> Request | None:
    """Read the selected proposed change and its checks."""
    result = client.execute_graphql(
        """
        query($ids: [ID]) {
            CoreProposedChange(ids: $ids) {
                edges {
                    node { ...RequestFields validations { edges { node { conclusion { value } } } } }
                    node_metadata { created_at }
                }
            }
        }
        """
        + FIELDS,
        {"ids": [request_id]},
        branch=branch,
    )
    edges = result["CoreProposedChange"]["edges"]
    return _request(edges[0]) if edges else None


def get_tasks(client: "InfrahubClient", branch: str, default_branch: str) -> list[dict[str, Any]]:
    """Read tracked work for the change branch, including after merge."""
    result = client.execute_graphql(
        """
        query($branch: String!, $workflows: [String]) {
            InfrahubTask(branch: $branch, workflow: $workflows, limit: 100) {
                edges { node { id title state conclusion workflow created_at related_nodes { id kind } } }
            }
        }
        """,
        {"branch": branch, "workflows": TASK_WORKFLOWS},
        branch=default_branch,
    )
    return [edge["node"] for edge in result["InfrahubTask"]["edges"] if edge["node"]]


def task_status(task: dict[str, Any]) -> str:
    """Turn a task's actual state and conclusion into a portal status."""
    state = task["state"]
    if state == "COMPLETED" and task["conclusion"] == "success":
        return "Completed"
    if state in {"COMPLETED", "FAILED", "CANCELLED", "CRASHED"}:
        return "Needs attention"
    if state in {"RUNNING", "CANCELLING"}:
        return "Running"
    if state in {"SCHEDULED", "PENDING", "PAUSED"}:
        return "Queued" if state != "PAUSED" else "Paused"
    return "Status unavailable"


def latest_tasks(tasks: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """Group observed runs by step, with the newest attempt per target."""
    grouped: dict[str, dict[tuple[str, ...], dict[str, Any]]] = {}
    for task in sorted(tasks, key=lambda item: item["created_at"]):
        workflow = task["workflow"]
        if workflow == "proposed-changed-refresh-artifacts":
            label = "Artifact refresh"
        else:
            title = task["title"].removeprefix("Execute generator ").removeprefix("Run generator ")
            label = GENERATOR_STEPS.get(title)
            if label is None:
                continue
        targets = tuple(
            sorted(node["id"] for node in task.get("related_nodes") or [] if node["kind"] != "CoreGeneratorInstance")
        )
        grouped.setdefault(label, {})[(workflow, *(targets or (task["id"],)))] = task
    return {label: list(runs.values()) for label, runs in grouped.items()}


def step_status(tasks: list[dict[str, Any]]) -> str:
    """Summarize the latest reported runs for the step."""
    states = {task_status(task) for task in tasks}
    for state in ("Running", "Queued", "Paused", "Needs attention", "Status unavailable"):
        if state in states:
            return state
    return "Completed" if states else "No run reported"
