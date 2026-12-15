"""End-to-end tests of the Backstage portal's request templates.

They drive each template through the scaffolder REST API of a running portal,
as a guest, and check the result in Infrahub (specs/010-backstage-service-portal,
quickstart step 3). They need the local Compose stack with the design loaded:

    uv run invoke start
    uv run invoke load

and run with:

    PORTAL_URL=http://localhost:7007 uv run pytest tests/integration/test_portal_workflows.py -m portal

INFRAHUB_ADDRESS (default http://localhost:8000) and INFRAHUB_API_TOKEN (from
.env) are used to check and clean up. Every branch and proposed change a test
creates is deleted afterwards.
"""

import os
import time
import uuid
from typing import TYPE_CHECKING, Any

import httpx
import pytest
from dotenv import dotenv_values

if TYPE_CHECKING:
    from collections.abc import Iterator

pytestmark = [
    pytest.mark.portal,
    pytest.mark.skipif(not os.environ.get("PORTAL_URL"), reason="PORTAL_URL is not set"),
]

PORTAL_URL = os.environ.get("PORTAL_URL", "").rstrip("/")
INFRAHUB_ADDRESS = os.environ.get("INFRAHUB_ADDRESS", "http://localhost:8000").rstrip("/")
TASK_TIMEOUT_SECONDS = 1200
FINAL_TASK_STATUSES = {"completed", "failed", "cancelled"}


def _admin_token() -> str:
    token = os.environ.get("INFRAHUB_API_TOKEN") or dotenv_values(".env").get("INFRAHUB_API_TOKEN")
    if not token:
        pytest.skip("INFRAHUB_API_TOKEN is not set")
    return token


def infrahub(query: str, variables: dict[str, Any] | None = None, branch: str = "main") -> dict[str, Any]:
    response = httpx.post(
        f"{INFRAHUB_ADDRESS}/graphql/{branch}",
        headers={"X-INFRAHUB-KEY": _admin_token()},
        json={"query": query, "variables": variables or {}},
        timeout=120,
    )
    body = response.json()
    assert not body.get("errors"), body.get("errors")
    return body["data"]


def first_node(kind: str, filters: str = "") -> dict[str, str]:
    """The first node of a kind on main, as an InfrahubNodePicker with `storeLabel` stores it."""
    data = infrahub(f"{{ {kind}{f'({filters})' if filters else ''} {{ edges {{ node {{ id display_label }} }} }} }}")
    edges = data[kind]["edges"]
    if not edges:
        pytest.skip(f"No {kind} on main; load the design with `uv run invoke load`")
    return {"id": str(edges[0]["node"]["id"]), "label": str(edges[0]["node"]["display_label"])}


def first_id(kind: str, filters: str = "") -> str:
    return first_node(kind, filters)["id"]


class Portal:
    """A guest session on the portal's scaffolder API."""

    def __init__(self) -> None:
        refresh = httpx.get(
            f"{PORTAL_URL}/api/auth/guest/refresh?env=production",
            headers={"X-Requested-With": "XMLHttpRequest"},
            timeout=30,
        )
        refresh.raise_for_status()
        token = refresh.json()["backstageIdentity"]["token"]
        self.client = httpx.Client(base_url=PORTAL_URL, headers={"Authorization": f"Bearer {token}"}, timeout=60)

    def run(self, template: str, values: dict[str, Any]) -> dict[str, Any]:
        """Start a template run and wait for it; return its status, output and log."""
        started = self.client.post(
            "/api/scaffolder/v2/tasks",
            json={"templateRef": f"template:default/{template}", "values": values, "secrets": {}},
        )
        started.raise_for_status()
        task_id = started.json()["id"]
        deadline = time.monotonic() + TASK_TIMEOUT_SECONDS
        while time.monotonic() < deadline:
            task = self.client.get(f"/api/scaffolder/v2/tasks/{task_id}").json()
            if task["status"] in FINAL_TASK_STATUSES:
                events = self.client.get(f"/api/scaffolder/v2/tasks/{task_id}/events").json()
                output = next(
                    (event["body"].get("output", {}) for event in events if event["type"] == "completion"), {}
                )
                log = "\n".join(str(event["body"].get("message", "")) for event in events if event["type"] == "log")
                return {"status": task["status"], "output": output, "log": log}
            time.sleep(5)
        pytest.fail(f"The {template} run did not finish within {TASK_TIMEOUT_SECONDS} seconds")


def _delete_branch(branch: str) -> None:
    proposed = infrahub(
        "query ($b: String!) { CoreProposedChange(source_branch__value: $b) { edges { node { id } } } }", {"b": branch}
    )
    for edge in proposed["CoreProposedChange"]["edges"]:
        infrahub(
            "mutation ($id: String!) { CoreProposedChangeDelete(data: {id: $id}) { ok } }", {"id": edge["node"]["id"]}
        )
    if infrahub("query ($n: String!) { Branch(name: $n) { name } }", {"n": branch})["Branch"]:
        infrahub("mutation ($n: String!) { BranchDelete(data: {name: $n}) { ok } }", {"n": branch})


@pytest.fixture(scope="module")
def portal() -> Portal:
    return Portal()


@pytest.fixture
def branches() -> Iterator[list[str]]:
    """Branches the test creates; deleted, with their proposed changes, afterwards."""
    created: list[str] = []
    yield created
    for branch in created:
        _delete_branch(branch)


def unique(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:6]}"


def generator_conclusions(branch: str, workflow_titles: list[str]) -> dict[str, str]:
    """The conclusion Infrahub recorded for each named generator task on the branch."""
    data = infrahub(
        "query ($b: String) { InfrahubTask(branch: $b) { edges { node { title conclusion } } } }", {"b": branch}
    )
    tasks = [edge["node"] for edge in data["InfrahubTask"]["edges"]]
    return {
        title: next((task["conclusion"] for task in tasks if task["title"] == title), "missing")
        for title in workflow_titles
    }


def test_create_tenant_writes_on_a_branch_and_opens_a_proposed_change(portal: Portal, branches: list[str]) -> None:
    name = unique("e2e-tenant")
    branch = f"add-tenant-{name}"
    branches.append(branch)
    fabric = first_id("NetworkFabric")

    result = portal.run(
        "create-tenant",
        {"name": name, "macVrfVniBase": 31000, "fabrics": [{"id": fabric}], "branch": branch, "reuseBranch": False},
    )

    assert result["status"] == "completed", result["log"]
    tenant_on_branch = infrahub(
        "query ($n: String) { EvpnTenant(name__value: $n) { count } }", {"n": name}, branch=branch
    )
    tenant_on_main = infrahub("query ($n: String) { EvpnTenant(name__value: $n) { count } }", {"n": name})
    assert tenant_on_branch["EvpnTenant"]["count"] == 1
    assert tenant_on_main["EvpnTenant"]["count"] == 0
    proposed = infrahub(
        "query ($b: String!) { CoreProposedChange(source_branch__value: $b) "
        "{ edges { node { destination_branch { value } description { value } } } } }",
        {"b": branch},
    )["CoreProposedChange"]["edges"]
    assert len(proposed) == 1
    assert proposed[0]["node"]["destination_branch"]["value"] == "main"
    assert "Requested by Guest" in proposed[0]["node"]["description"]["value"]
    # The result the portal reports matches what Infrahub recorded (SC-003).
    summaries = " ".join(item["content"] for item in result["output"].get("text", []))
    recorded = generator_conclusions(
        branch,
        ["Execute generator generate-avd-device-hostvar", "Execute generator generate-avd-device-structured-config"],
    )
    for conclusion in recorded.values():
        assert conclusion == "success" or "failed" in summaries


def test_create_tenant_rejects_an_existing_name_before_any_branch(portal: Portal, branches: list[str]) -> None:
    existing = infrahub("{ EvpnTenant { edges { node { name { value } } } } }")["EvpnTenant"]["edges"]
    if not existing:
        pytest.skip("No tenant on main to collide with")
    name = existing[0]["node"]["name"]["value"]
    branch = unique("add-tenant-duplicate")
    branches.append(branch)

    result = portal.run(
        "create-tenant",
        {
            "name": name,
            "macVrfVniBase": 31000,
            "fabrics": [{"id": first_id("NetworkFabric")}],
            "branch": branch,
            "reuseBranch": False,
        },
    )

    assert result["status"] == "failed"
    assert f'1 EvpnTenant node matches name__value "{name}" on branch main' in result["log"]
    assert not infrahub("query ($n: String!) { Branch(name: $n) { name } }", {"n": branch})["Branch"]


@pytest.mark.parametrize("with_vrf", [True, False], ids=["with-vrf", "without-vrf"])
def test_add_network_segment(portal: Portal, branches: list[str], with_vrf: bool) -> None:
    name = unique("e2e-segment")
    branch = f"add-segment-{name}"
    branches.append(branch)
    vlan_id = 3000 + int(uuid.uuid4().hex[:2], 16)
    values: dict[str, Any] = {
        "name": name,
        "tenant": first_node("EvpnTenant"),
        "l2domain": first_node("IpamL2Domain"),
        "vlanId": vlan_id,
        "gateway": "10.250.1.1/24",
        "fabric": first_node("NetworkFabric"),
        "branch": branch,
        "reuseBranch": False,
    }
    if with_vrf:
        values |= {"vrfName": unique("e2e-vrf"), "vrfVni": 50000 + vlan_id}

    result = portal.run("add-network-segment", values)

    assert result["status"] == "completed", result["log"]
    counts = infrahub(
        "query ($n: String, $v: String) { IpamVLAN(name__value: $n) { count } "
        "IpamVRF(name__value: $v) { count } EvpnSvi(name__value: $n) { count } }",
        {"n": name, "v": values.get("vrfName", "none")},
        branch=branch,
    )
    assert counts["IpamVLAN"]["count"] == 1
    assert counts["IpamVRF"]["count"] == (1 if with_vrf else 0)
    assert counts["EvpnSvi"]["count"] == (1 if with_vrf else 0)
    description = infrahub(
        "query ($b: String!) { CoreProposedChange(source_branch__value: $b) { edges { node { description { value } } } } }",
        {"b": branch},
    )["CoreProposedChange"]["edges"][0]["node"]["description"]["value"]
    # The labels the pickers stored name the tenant and the fabric.
    assert values["tenant"]["label"] in description
    assert values["fabric"]["label"] in description


def test_add_network_segment_rejects_a_bad_gateway(portal: Portal, branches: list[str]) -> None:
    name = unique("e2e-badgw")
    branch = f"add-segment-{name}"
    branches.append(branch)

    result = portal.run(
        "add-network-segment",
        {
            "name": name,
            "tenant": first_node("EvpnTenant"),
            "l2domain": first_node("IpamL2Domain"),
            "vlanId": 100,
            "gateway": "10.0.0.300/24",
            "fabric": first_node("NetworkFabric"),
            "branch": branch,
            "reuseBranch": False,
        },
    )

    assert result["status"] == "failed"
    assert "invalid octet" in result["log"]
    assert not infrahub("query ($n: String!) { Branch(name: $n) { name } }", {"n": branch})["Branch"]


def test_add_server_waits_for_the_triggered_cabling_run(portal: Portal, branches: list[str]) -> None:
    name = unique("e2e-server")
    branch = f"add-server-{name}"
    branches.append(branch)

    result = portal.run(
        "add-server",
        {
            "name": name,
            "rack": first_node("LocationRack", 'rack_type__value: "compute"'),
            "template": first_node("TemplateComputePhysicalServer"),
            "branch": branch,
            "reuseBranch": False,
        },
    )

    assert result["status"] == "completed", result["log"]
    server = infrahub(
        "query ($n: String) { ComputePhysicalServer(name__value: $n) { edges { node { "
        "status { value } member_of_groups { edges { node { display_label } } } } } } }",
        {"n": name},
        branch=branch,
    )["ComputePhysicalServer"]["edges"]
    assert server[0]["node"]["status"]["value"] == "provisioning"
    groups = [edge["node"]["display_label"] for edge in server[0]["node"]["member_of_groups"]["edges"]]
    assert "servers" in groups
    recorded = generator_conclusions(branch, ["Run generator generate-server-cabling"])
    summaries = " ".join(item["content"] for item in result["output"].get("text", []))
    assert recorded["Run generator generate-server-cabling"] != "missing"
    if recorded["Run generator generate-server-cabling"] == "success":
        assert "generate-server-cabling finished successfully" in summaries
    else:
        assert "generate-server-cabling failed" in summaries
    assert any(link["title"] == "View server" for link in result["output"].get("links", []))


def test_create_tenant_reuses_an_existing_branch_only_when_asked(portal: Portal, branches: list[str]) -> None:
    branch = unique("add-tenant-reuse")
    branches.append(branch)
    infrahub("mutation ($n: String!) { BranchCreate(data: {name: $n, sync_with_git: false}) { ok } }", {"n": branch})
    fabric = first_id("NetworkFabric")
    values = {"macVrfVniBase": 32000, "fabrics": [{"id": fabric}], "branch": branch}

    refused = portal.run("create-tenant", {**values, "name": unique("e2e-refused"), "reuseBranch": False})
    reused_name = unique("e2e-reused")
    reused = portal.run("create-tenant", {**values, "name": reused_name, "reuseBranch": True})

    assert refused["status"] == "failed"
    assert f'branch "{branch}" already exists' in refused["log"]
    assert reused["status"] == "completed", reused["log"]
    tenant = infrahub("query ($n: String) { EvpnTenant(name__value: $n) { count } }", {"n": reused_name}, branch=branch)
    assert tenant["EvpnTenant"]["count"] == 1


def test_generate_fabric_runs_the_fabric_generator_for_one_fabric(portal: Portal, branches: list[str]) -> None:
    branch = unique("generate-e2e")
    branches.append(branch)

    result = portal.run(
        "generate-fabric", {"fabric": first_node("NetworkFabric"), "branch": branch, "reuseBranch": False}
    )

    assert result["status"] == "completed", result["log"]
    recorded = generator_conclusions(branch, ["Execute generator generate-fabric"])
    summaries = " ".join(item["content"] for item in result["output"].get("text", []))
    if recorded["Execute generator generate-fabric"] == "success":
        assert "generate-fabric finished successfully" in summaries
    else:
        assert "generate-fabric failed" in summaries or "result is unknown" in summaries
    assert any(link["title"] == "View proposed change" for link in result["output"].get("links", []))


def test_add_network_segment_rejects_a_vlan_id_taken_in_the_l2_domain(portal: Portal, branches: list[str]) -> None:
    taken = infrahub("{ IpamVLAN { edges { node { vlan_id { value } l2domain { node { id } } } } } }")["IpamVLAN"][
        "edges"
    ]
    taken = [edge["node"] for edge in taken if edge["node"]["l2domain"]["node"]]
    if not taken:
        pytest.skip("No VLAN with an L2 domain on main")
    vlan = taken[0]
    name = unique("e2e-dupvlan")
    branch = f"add-segment-{name}"
    branches.append(branch)

    result = portal.run(
        "add-network-segment",
        {
            "name": name,
            "tenant": first_node("EvpnTenant"),
            "l2domain": {"id": vlan["l2domain"]["node"]["id"], "label": "L2 domain"},
            "vlanId": vlan["vlan_id"]["value"],
            "gateway": "10.250.2.1/24",
            "fabric": first_node("NetworkFabric"),
            "branch": branch,
            "reuseBranch": False,
        },
    )

    assert result["status"] == "failed"
    assert f"IpamVLAN node matches vlan_id__value {vlan['vlan_id']['value']}" in result["log"]
    assert not infrahub("query ($n: String!) { Branch(name: $n) { name } }", {"n": branch})["Branch"]
