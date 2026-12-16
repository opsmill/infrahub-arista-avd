"""Request a routed EVPN segment for review in Infrahub."""

import re
from dataclasses import dataclass
from ipaddress import IPv4Interface
from uuid import uuid4

import streamlit as st
from utils import InfrahubClient, display_error, get_client
from utils.api import InfrahubAPIError
from utils.help import portal_header

VLAN_CREATE = """
mutation($name: String!, $vlan: BigInt!, $domain: String!) {
    IpamVLANCreate(data: {
        name: {value: $name}, vlan_id: {value: $vlan},
        status: {value: "active"}, l2domain: {id: $domain}
    }) { ok object { id } }
}
"""
VRF_CREATE = """
mutation($name: String!, $vni: BigInt!, $tenant: String!, $namespace: String!) {
    IpamVRFCreate(data: {
        name: {value: $name}, namespace: {id: $namespace},
        vrf_vni: {value: $vni}, tenant: {id: $tenant}
    }) { ok object { id } }
}
"""
SVI_CREATE = """
mutation($name: String!, $number: BigInt!, $gateway: String!, $vrf: String!, $vlan: String!) {
    EvpnSviCreate(data: {
        name: {value: $name}, svi_id: {value: $number}, ip_address_virtual: {value: $gateway},
        enabled: {value: true}, vrf: {id: $vrf}, vlan: {id: $vlan}
    }) { ok object { id } }
}
"""


@dataclass
class Segment:
    """The reviewed parameters used to submit the change."""

    name: str
    base_branch: str
    branch: str
    fabric_id: str
    fabric_name: str
    tenant_id: str
    tenant_name: str
    tenant_fabrics: dict[str, str]
    domain_id: str
    domain_name: str
    vlan: int
    gateway: str
    vrf_id: str | None
    vrf_name: str
    vni: int


def _tenant_fabrics(tenant: dict) -> dict[str, str]:
    return {
        edge["node"]["id"]: edge["node"]["name"]["value"] for edge in (tenant.get("fabrics") or {}).get("edges", [])
    }


def _tenant_id(vrf: dict) -> str | None:
    return ((vrf.get("tenant") or {}).get("node") or {}).get("id")


def _vrf_vni(vrf: dict) -> int | None:
    value = (vrf.get("vrf_vni") or {}).get("value")
    return int(value) if value is not None else None


def _validate(client: InfrahubClient, segment: Segment, branch: str) -> None:
    """Check VLAN and VRF conflicts before writing any objects."""
    conflicts = client.execute_graphql(
        """
        query($vlan: BigInt!, $domain: [ID], $vrf: [ID], $existing: Boolean!) {
            IpamVLAN(vlan_id__value: $vlan, l2domain__ids: $domain) { count }
            IpamVRF(ids: $vrf) @include(if: $existing) {
                edges { node { svis(svi_id__value: $vlan) { count } } }
            }
        }
        """,
        {
            "vlan": segment.vlan,
            "domain": [segment.domain_id],
            "vrf": [segment.vrf_id] if segment.vrf_id else None,
            "existing": bool(segment.vrf_id),
        },
        branch=branch,
    )
    if conflicts["IpamVLAN"]["count"]:
        raise ValueError(f"VLAN {segment.vlan} already exists in {segment.domain_name}.")

    vrfs = client.get_vrfs(branch)
    if segment.vrf_id:
        if not any(
            vrf["id"] == segment.vrf_id and _tenant_id(vrf) == segment.tenant_id and _vrf_vni(vrf) == segment.vni
            for vrf in vrfs
        ):
            raise ValueError("The selected VRF has changed. Choose a VRF again.")
        if any(edge["node"]["svis"]["count"] for edge in conflicts["IpamVRF"]["edges"]):
            raise ValueError(f"SVI {segment.vlan} already exists in {segment.vrf_name}.")
        return

    if any(vrf["name"]["value"] == segment.vrf_name for vrf in vrfs):
        raise ValueError(f"VRF {segment.vrf_name} already exists. Select it or enter a different name.")
    overlapping_tenants = {
        tenant["id"]
        for tenant in client.get_tenants(branch)
        if segment.tenant_fabrics.keys() & _tenant_fabrics(tenant).keys()
    }
    if any(_tenant_id(vrf) in overlapping_tenants and _vrf_vni(vrf) == segment.vni for vrf in vrfs):
        raise ValueError(f"VRF VNI {segment.vni} is already in use on a fabric shared by this tenant.")


def _render_details(client: InfrahubClient, base_branch: str) -> None:
    draft: Segment | None = st.session_state.get("segment_draft")
    fabrics = {fabric["id"]: fabric["name"]["value"] for fabric in client.get_fabrics(base_branch)}
    if not fabrics:
        st.info(f"Add a fabric to `{base_branch}` before requesting a network segment.")
        return

    preferred_fabric = draft.fabric_id if draft else st.session_state.get("catalog_fabric")
    fabric_ids = list(fabrics)
    fabric_id = st.selectbox(
        "Fabric",
        fabric_ids,
        index=fabric_ids.index(preferred_fabric) if preferred_fabric in fabric_ids else 0,
        format_func=fabrics.__getitem__,
    )
    tenants = {
        tenant["id"]: tenant
        for tenant in client.get_tenants(base_branch)
        if fabric_id in _tenant_fabrics(tenant) and (tenant.get("mac_vrf_vni_base") or {}).get("value") is not None
    }
    if not tenants:
        st.info("This fabric needs an EVPN tenant with a MAC VRF VNI base.")
        st.page_link("pages/3_Create_Tenant.py", label="Create tenant", icon=":material/group:")
        return
    tenant_ids = list(tenants)
    tenant_id = st.selectbox(
        "EVPN tenant",
        tenant_ids,
        index=tenant_ids.index(draft.tenant_id) if draft and draft.tenant_id in tenant_ids else 0,
        format_func=lambda key: tenants[key]["name"]["value"],
        key=f"segment_tenant_{fabric_id}",
    )
    tenant = tenants[tenant_id]
    domains = {domain["id"]: domain["name"]["value"] for domain in client.get_l2domains(base_branch)}
    if not domains:
        st.info(f"Add a Layer 2 domain to `{base_branch}` before requesting a network segment.")
        return

    matching_domains = [
        key for key, name in domains.items() if name in {fabrics[fabric_id], f"{fabrics[fabric_id]}-L2Domain"}
    ]
    domain_ids = list(domains)
    preferred_domain = (
        draft.domain_id
        if draft and draft.fabric_id == fabric_id and draft.domain_id in domains
        else next(iter(matching_domains or (domain_ids if len(domain_ids) == 1 else [])), None)
    )
    vrfs = {
        vrf["id"]: vrf
        for vrf in client.get_vrfs(base_branch)
        if _tenant_id(vrf) == tenant_id and _vrf_vni(vrf) is not None
    }

    st.subheader("Segment details")
    vrf_modes = ["Use existing VRF", "Create VRF"] if vrfs else ["Create VRF"]
    mode = st.radio(
        "Routing instance",
        vrf_modes,
        index=vrf_modes.index("Create VRF") if draft and draft.vrf_id is None else 0,
        horizontal=True,
        key=f"segment_vrf_mode_{tenant_id}",
    )
    with st.form("segment_details"):
        left, right = st.columns(2)
        with left:
            name = st.text_input("Segment name", draft.name if draft else "", placeholder="e.g. web-services")
            vlan = st.number_input(
                "VLAN ID",
                1,
                4094,
                value=draft.vlan if draft else None,
                step=1,
                help="Choose a VLAN ID that is unused in the selected Layer 2 domain.",
            )
            gateway = st.text_input(
                "Gateway IP (CIDR)",
                draft.gateway if draft else "",
                placeholder="e.g. 10.10.100.1/24",
                help="Enter the IPv4 gateway address followed by the subnet prefix length.",
            )
        with right:
            domain_id = st.selectbox(
                "Layer 2 domain",
                domain_ids,
                index=domain_ids.index(preferred_domain) if preferred_domain else None,
                format_func=domains.__getitem__,
                key=f"segment_domain_{fabric_id}",
                help="The Layer 2 domain determines where the VLAN ID must be unique.",
            )
            if mode == "Use existing VRF":
                vrf_ids = list(vrfs)
                vrf_id = st.selectbox(
                    "Existing VRF",
                    vrf_ids,
                    index=vrf_ids.index(draft.vrf_id) if draft and draft.vrf_id in vrf_ids else 0,
                    format_func=lambda key: f"{vrfs[key]['name']['value']} · VNI {_vrf_vni(vrfs[key])}",
                    key=f"segment_vrf_{tenant_id}",
                )
                vrf_name = vrfs[vrf_id]["name"]["value"]
                vni = _vrf_vni(vrfs[vrf_id])
            else:
                vrf_id = None
                vrf_name = st.text_input("New VRF name", draft.vrf_name if draft and not draft.vrf_id else "")
                vni = st.number_input(
                    "VRF VNI", 1, 16777215, value=draft.vni if draft and not draft.vrf_id else None, step=1
                )
        submitted = st.form_submit_button("Review change", type="primary")

    if not submitted:
        return
    if not (name.strip() and vrf_name.strip() and vlan and vni and domain_id):
        st.error("Enter a segment name, VLAN ID, Layer 2 domain, and VRF details.")
        return
    gateway_error = "Enter a gateway IPv4 address with a prefix length, for example 10.10.100.1/24."
    if "/" not in gateway:
        st.error(gateway_error)
        return
    try:
        gateway = str(IPv4Interface(gateway.strip()))
    except ValueError:
        st.error(gateway_error)
        return
    if int(tenant["mac_vrf_vni_base"]["value"]) + vlan > 16777215:
        st.error("This VLAN ID and the tenant’s MAC VRF VNI base exceed the maximum VNI. Choose a lower VLAN ID.")
        return

    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:35] or "segment"
    segment = Segment(
        name=name.strip(),
        base_branch=base_branch,
        branch=f"add-segment-{slug}-{uuid4().hex[:8]}",
        fabric_id=fabric_id,
        fabric_name=fabrics[fabric_id],
        tenant_id=tenant_id,
        tenant_name=tenant["name"]["value"],
        tenant_fabrics=_tenant_fabrics(tenant),
        domain_id=domain_id,
        domain_name=domains[domain_id],
        vlan=vlan,
        gateway=gateway,
        vrf_id=vrf_id,
        vrf_name=vrf_name.strip(),
        vni=vni,
    )
    try:
        _validate(client, segment, base_branch)
    except ValueError as exc:
        st.error(str(exc))
        return
    st.session_state.segment_draft = segment
    st.session_state.segment_review = True
    st.rerun()


def _target_devices(client: InfrahubClient, segment: Segment) -> list[str]:
    """Collect AVD generator members from the tenant's fabric pods and racks."""
    result = client.execute_graphql(
        """
        query($fabrics: [ID]) {
            NetworkFabric(ids: $fabrics) {
                edges { node { children { edges { node {
                    ... on NetworkPod {
                        devices { edges { node { id } } }
                        racks { edges { node { devices { edges { node { id } } } } } }
                    }
                } } } } }
            }
            CoreStandardGroup(name__value: "avd_devices") { edges { node { members { edges { node { id } } } } } }
        }
        """,
        {"fabrics": list(segment.tenant_fabrics)},
        branch=segment.branch,
    )
    devices = set()
    for fabric in result["NetworkFabric"]["edges"]:
        for child in fabric["node"]["children"]["edges"]:
            pod = child["node"]
            sites = [pod, *(rack["node"] for rack in pod.get("racks", {}).get("edges", []))]
            devices.update(edge["node"]["id"] for site in sites for edge in site.get("devices", {}).get("edges", []))
    members = {
        member["node"]["id"]
        for group in result["CoreStandardGroup"]["edges"]
        for member in group["node"]["members"]["edges"]
    }
    return sorted(devices & members)


def _create_object(client: InfrahubClient, query: str, mutation: str, variables: dict, branch: str) -> str:
    result = client.execute_graphql(query, variables, branch=branch).get(mutation) or {}
    if not result.get("ok") or not result.get("object"):
        raise InfrahubAPIError(f"Infrahub rejected {mutation}.")
    return result["object"]["id"]


def _submit(client: InfrahubClient, segment: Segment) -> None:
    branch = segment.branch
    result = {"branch_created": False}
    st.session_state.segment_result = result

    with st.status("Preparing proposed change…", expanded=True) as status:
        try:
            status.update(label="Validating the request")
            st.write(f"Validating against `{segment.base_branch}`")
            _validate(client, segment, segment.base_branch)
            status.update(label="Creating the change branch")
            client.create_branch(branch)
            st.write(f"Created `{branch}`")
            result["branch_created"] = True
            st.session_state.pop("branches", None)

            status.update(label="Creating network objects")
            vrf_id = segment.vrf_id
            if vrf_id is None:
                st.write("Creating the VRF")
                namespaces = client.execute_graphql(
                    '{ BuiltinIPNamespace(name__value: "default") { edges { node { id } } } }',
                    branch=branch,
                )["BuiltinIPNamespace"]["edges"]
                if not namespaces:
                    raise InfrahubAPIError("The default IP namespace is missing.")
                vrf_id = _create_object(
                    client,
                    VRF_CREATE,
                    "IpamVRFCreate",
                    {
                        "name": segment.vrf_name,
                        "vni": segment.vni,
                        "tenant": segment.tenant_id,
                        "namespace": namespaces[0]["node"]["id"],
                    },
                    branch,
                )
            st.write("Creating the VLAN and gateway")
            vlan_id = _create_object(
                client,
                VLAN_CREATE,
                "IpamVLANCreate",
                {"name": segment.name, "vlan": segment.vlan, "domain": segment.domain_id},
                branch,
            )
            _create_object(
                client,
                SVI_CREATE,
                "EvpnSviCreate",
                {
                    "name": segment.name,
                    "number": segment.vlan,
                    "gateway": segment.gateway,
                    "vrf": vrf_id,
                    "vlan": vlan_id,
                },
                branch,
            )

            status.update(label="Submitting AVD generation")
            try:
                device_ids = _target_devices(client, segment)
                if not device_ids:
                    raise InfrahubAPIError("The tenant's fabrics have no switches in the AVD generator group.")
                # Infrahub triggers structured config generation when the fabric's new hostvars are ready.
                client.submit_generator("generate-avd-device-hostvar", branch, target_ids=device_ids)
            except InfrahubAPIError as exc:
                result["pending"] = f"Hostvar generation could not be confirmed. {exc}"

            status.update(label="Opening the proposed change")
            change = client.create_proposed_change(
                branch=branch,
                destination_branch=segment.base_branch,
                name=f"Add network segment: {segment.name}",
                description=(
                    f"Add VLAN {segment.vlan} and gateway {segment.gateway} in VRF {segment.vrf_name} "
                    f"for tenant {segment.tenant_name} on {', '.join(segment.tenant_fabrics.values())}."
                ),
            )
            result["change_id"] = change["id"]
            notice = result.get("pending")
            if notice:
                st.session_state.setdefault("request_notices", {})[change["id"]] = notice
            status.update(label="Proposed change opened", state="complete")
        except (InfrahubAPIError, ValueError) as exc:
            result["error"] = str(exc)
            status.update(label="The request needs attention", state="error")


def _render_review(client: InfrahubClient, segment: Segment) -> None:
    st.subheader("Review network segment")
    st.write(
        "After you submit, follow generation and checks in Requests. The proposed change goes to Infrahub for review."
    )
    with st.container(border=True):
        st.text(f"{segment.name}  ·  VLAN {segment.vlan}  ·  {segment.gateway}")
        st.text(f"{segment.fabric_name}  ·  {segment.tenant_name}  ·  {segment.domain_name}")
        vrf_action = "Reuse" if segment.vrf_id else "Create"
        st.text(f"{vrf_action} VRF {segment.vrf_name}  ·  VNI {segment.vni}")
        if len(segment.tenant_fabrics) > 1:
            st.info(f"This tenant is shared across {', '.join(segment.tenant_fabrics.values())}.")
        st.caption(f"Create branch `{segment.branch}` from `{segment.base_branch}` and open a proposed change.")

    feedback = st.session_state.get("segment_result")
    if feedback is None:
        controls = st.empty()
        with controls.container(horizontal=True):
            submitted = st.button("Create proposed change", type="primary")
            if st.button("Edit details"):
                st.session_state.segment_review = False
                st.rerun()
        if not submitted:
            return
        controls.empty()
        _submit(client, segment)
        if change_id := st.session_state.segment_result.get("change_id"):
            for key in ("segment_draft", "segment_review", "segment_result"):
                st.session_state.pop(key, None)
            st.switch_page("pages/5_Requests.py", query_params={"request": change_id})
        st.rerun()

    if feedback.get("error"):
        display_error("Unable to open the proposed change.", feedback["error"])
    if feedback.get("pending"):
        st.warning(feedback["pending"])
    if not (feedback.get("error") or feedback.get("change_id")):
        st.info("Submission was interrupted. Check the change branch in Infrahub before starting another request.")
    if change_id := feedback.get("change_id"):
        st.page_link("pages/5_Requests.py", label="Track request", query_params={"request": change_id})
    if feedback.get("branch_created"):
        st.link_button(
            "Open change branch",
            f"{client.ui_url}/objects/NetworkFabric/{segment.fabric_id}?branch={segment.branch}",
        )
    if st.button("Start another request"):
        for key in ("segment_draft", "segment_review", "segment_result"):
            st.session_state.pop(key, None)
        st.rerun()


def main() -> None:
    """Render the details and confirmation screens."""
    client = get_client()
    base_branch = st.session_state.default_branch
    portal_header("Add network segment", "Add a VLAN and gateway to an EVPN tenant.", "segment")
    st.caption(f"New requests start from `{base_branch}`.")
    try:
        if st.session_state.get("segment_review"):
            _render_review(client, st.session_state.segment_draft)
        else:
            _render_details(client, base_branch)
    except InfrahubAPIError as exc:
        display_error("Unable to load segment details.", str(exc))


main()
