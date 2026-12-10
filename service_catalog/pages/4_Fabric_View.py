"""Infrahub Service Catalog - Fabric Visualization.

Displays the fabric design topology and expected AVD output summary.
"""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any
from uuid import uuid4

import streamlit as st
from utils import InfrahubClient, display_error, get_client
from utils.api import InfrahubAPIError
from utils.help import portal_header

if TYPE_CHECKING:
    from streamlit_flow.elements import StreamlitFlowNode


def _design_quantity(node: dict[str, Any], role: str) -> int:
    """Return the device quantity a container's design declares for ``role``.

    Sizing lives on the ``device_designs`` relationship (one design per role per
    container); a role with no design means none of that device type.
    """
    total = 0
    for edge in node.get("device_designs", {}).get("edges", []):
        design = edge["node"]
        if design.get("role", {}).get("value") == role:
            total += design.get("device_quantity", {}).get("value", 0) or 0
    return total


def _fetch_fabric_topology(client: InfrahubClient, fabric_name: str, branch: str) -> dict[str, Any]:
    """Fetch complete fabric topology data."""
    query = """
    query($name: String!) {
      NetworkFabric(name__value: $name) {
        edges { node {
          id
          name { value }
          virtual_router_mac { value }
          underlay_routing_protocol { value }
          overlay_routing_protocol { value }
          p2p_uplinks_mtu { value }
          spanning_tree_mode { value }
          spanning_tree_priorities {
            edges { node {
              role { value }
              priority { value }
            } }
          }
          device_designs {
            edges { node {
              role { value }
              device_quantity { value }
            } }
          }
          children {
            edges { node {
              ... on NetworkPod {
                name { value }
                role { value }
                devices { count }
                device_designs {
                  edges { node {
                    role { value }
                    device_quantity { value }
                  } }
                }
                racks {
                  edges { node {
                    name { value }
                    rack_type { value }
                    device_designs {
                      edges { node {
                        role { value }
                        device_quantity { value }
                      } }
                    }
                    devices {
                      edges { node {
                        ... on DcimDevice {
                          name { value }
                          role { value }
                        }
                      } }
                    }
                  } }
                }
              }
            } }
          }
        } }
      }
      EvpnTenant(fabrics__name__value: $name) {
        edges { node {
          name { value }
          mac_vrf_vni_base { value }
          vrfs {
            edges { node {
              name { value }
              vrf_vni { value }
              svis { count }
            } }
          }
          l2vlans { count }
        } }
      }
    }
    """
    return client.execute_graphql(query, {"name": fabric_name}, branch=branch)


def _make_node(nid: str, x: int, y: int, label: str, color: str, w: int = 100) -> StreamlitFlowNode:
    """Create a compact styled node."""
    from streamlit_flow.elements import StreamlitFlowNode

    return StreamlitFlowNode(
        id=nid,
        pos=(x, y),
        data={"content": label},
        node_type="default",
        style={
            "background": color,
            "color": "#fff",
            "padding": "4px 8px",
            "borderRadius": "6px",
            "fontSize": "11px",
            "textAlign": "center",
            "width": w,
            "whiteSpace": "pre-line",
            "overflowWrap": "anywhere",
            "minHeight": "30px",
            "border": f"1px solid {color}",
        },
    )


def _render_topology(data: dict[str, Any], branch: str) -> None:
    """Render fabric design topology."""
    from streamlit_flow import streamlit_flow
    from streamlit_flow.elements import StreamlitFlowEdge
    from streamlit_flow.state import StreamlitFlowState

    fabric = data["NetworkFabric"]["edges"][0]["node"]
    fabric_name = fabric["name"]["value"]
    ss_count = _design_quantity(fabric, "super_spine")

    nodes = []
    edges = []

    node_width = 148
    slot_width = node_width + 26
    fabric_y = 0
    pod_y = 100
    rack_y = 200
    l2_leaf_y = 300

    # Collect pod info
    all_pods = fabric["children"]["edges"]
    pod_infos = []
    total_slots = 0
    for pe in all_pods:
        p = pe["node"]
        rc = len(p.get("racks", {}).get("edges", []))
        w = max(rc, 1)
        pod_infos.append({"pod": p, "rc": rc, "w": w})
        total_slots += w

    cx = (max(total_slots - 1, 0) * slot_width) // 2

    # Fabric
    nodes.append(_make_node("fabric", cx, fabric_y, fabric_name, "#6535a5", node_width))

    cursor = 0
    for pi in pod_infos:
        p = pi["pod"]
        pn = p["name"]["value"]
        pid = pn.replace("-", "_")
        role = p.get("role", {}).get("value", "")
        spines = _design_quantity(p, "spine")
        pcx = (cursor * slot_width) + ((pi["w"] - 1) * slot_width) // 2

        if role == "fabric":
            nodes.append(_make_node(pid, pcx, pod_y, f"{pn}\n{ss_count} SS", "#325987", node_width))
        else:
            nodes.append(_make_node(pid, pcx, pod_y, f"{pn}\n{spines} spines", "#24685c", node_width))

        edges.append(
            StreamlitFlowEdge(
                id=f"f-{pid}",
                source="fabric",
                target=pid,
                style={"stroke": "#64748b"},
            )
        )

        for ri, rack_edge in enumerate(p.get("racks", {}).get("edges", [])):
            r = rack_edge["node"]
            rn = r["name"]["value"]
            rid = rn.replace("-", "_")
            rt = r.get("rack_type", {}).get("value", "")
            lc = _design_quantity(r, "leaf")
            l2c = _design_quantity(r, "l2leaf")
            rx = (cursor + ri) * slot_width

            devs = r.get("devices", {}).get("edges", [])
            l2s = [d["node"]["name"]["value"] for d in devs if d["node"].get("role", {}).get("value") == "l2leaf"]

            tag = f"{lc}L3" + (f"+{l2c}L2" if l2c else "")
            rc = {"compute": "#9b4a1f", "storage": "#9c3d5a"}.get(rt, "#4b5563")
            nodes.append(_make_node(rid, rx, rack_y, f"{rn}\n{rt} | {tag}", rc, node_width))
            edges.append(
                StreamlitFlowEdge(
                    id=f"{pid}-{rid}",
                    source=pid,
                    target=rid,
                    style={"stroke": "#64748b"},
                )
            )

            for l2 in l2s:
                l2id = l2.replace("-", "_")
                nodes.append(_make_node(l2id, rx, l2_leaf_y, f"{l2}\nL2 leaf", "#4b5563", node_width))
                edges.append(
                    StreamlitFlowEdge(
                        id=f"{rid}-{l2id}",
                        source=rid,
                        target=l2id,
                        style={"stroke": "#6b7280", "strokeDasharray": "4"},
                    )
                )

        cursor += pi["w"]

    graph_key = f"design_{branch}_{fabric['id']}_{hash(json.dumps(fabric, sort_keys=True))}"
    if st.session_state.get("design_graph_key") != graph_key:
        st.session_state.design_graph_key = graph_key
        st.session_state.design_graph = StreamlitFlowState(nodes=nodes, edges=edges)

    st.caption(
        ":violet[●] Fabric · :blue[●] Super-spine pod · :green[●] Pod · "
        ":orange[●] Compute rack · :red[●] Storage rack · :gray[●] Other rack or L2 leaf"
    )
    streamlit_flow(
        graph_key,
        st.session_state.design_graph,
        fit_view=True,
        height=440,
        min_zoom=0.1,
        get_node_on_click=False,
        get_edge_on_click=False,
        pan_on_drag=True,
        allow_zoom=True,
        enable_node_menu=False,
        enable_edge_menu=False,
        enable_pane_menu=False,
        hide_watermark=True,
    )


def _fetch_cabling_data(client: InfrahubClient, fabric_name: str, branch: str) -> list[dict[str, Any]]:
    """Fetch all network links with endpoint details for a fabric."""
    # First get all link IDs from the fabric
    query = """
    query($name: String!) {
      NetworkFabric(name__value: $name) {
        edges { node { children { edges { node {
          ... on NetworkPod {
            devices { edges { node {
              __typename
              ... on DcimDevice { interfaces { edges { node {
                ... on InterfacePhysical { connector { node { id } } }
              } } } }
            } } }
            racks { edges { node { devices { edges { node {
              __typename
              ... on DcimDevice { interfaces { edges { node {
                ... on InterfacePhysical { connector { node { id } } }
              } } } }
            } } } } } }
          }
        } } } } }
      }
    }
    """
    result = client.execute_graphql(query, {"name": fabric_name}, branch=branch)

    fabrics = result["NetworkFabric"]["edges"]
    if not fabrics:
        return []
    link_ids = set()
    for pod_edge in fabrics[0]["node"]["children"]["edges"]:
        pod = pod_edge["node"]
        for src in [
            pod.get("devices", {}),
            *[r["node"].get("devices", {}) for r in pod.get("racks", {}).get("edges", [])],
        ]:
            for dev_edge in src.get("edges", []):
                dev = dev_edge["node"]
                for iface_edge in dev.get("interfaces", {}).get("edges", []):
                    iface = iface_edge["node"]
                    connector = iface.get("connector") or {}
                    if connector.get("node"):
                        link_ids.add(connector["node"]["id"])

    if not link_ids:
        return []

    # Fetch links with full endpoint details
    links_query = """
    query($ids: [ID!]) {
      NetworkLink(ids: $ids) { edges { node {
        connected_endpoints { edges { node {
          __typename
          ... on InterfacePhysical {
            name { value }
            device { node {
              __typename
              ... on DcimDevice { name { value } role { value } }
              ... on ComputePhysicalServer { name { value } role { value } }
            } }
          }
          ... on DcimInterface {
            name { value }
            device { node {
              __typename
              ... on DcimDevice { name { value } role { value } }
              ... on ComputePhysicalServer { name { value } role { value } }
            } }
          }
        } } }
      } } }
    }
    """
    links = []
    batch_ids = sorted(link_ids)
    for i in range(0, len(batch_ids), 10):
        result = client.execute_graphql(links_query, {"ids": batch_ids[i : i + 10]}, branch=branch)
        for edge in result.get("NetworkLink", {}).get("edges", []):
            eps = edge["node"]["connected_endpoints"]["edges"]
            if len(eps) == 2:
                src = eps[0]["node"]
                dst = eps[1]["node"]
                src_dev = (src.get("device") or {}).get("node") or {}
                dst_dev = (dst.get("device") or {}).get("node") or {}
                if src_dev.get("name") and dst_dev.get("name"):
                    links.append(
                        {
                            "src_device": src_dev["name"]["value"],
                            "src_role": (src_dev.get("role") or {}).get("value") or "",
                            "src_interface": (src.get("name") or {}).get("value", ""),
                            "dst_device": dst_dev["name"]["value"],
                            "dst_role": (dst_dev.get("role") or {}).get("value") or "",
                            "dst_interface": (dst.get("name") or {}).get("value", ""),
                        }
                    )
    return links


def _render_cabling_topology(client: InfrahubClient, fabric_name: str, branch: str) -> None:
    """Render the physical cabling topology using React Flow."""
    from streamlit_flow import streamlit_flow
    from streamlit_flow.elements import StreamlitFlowEdge, StreamlitFlowNode
    from streamlit_flow.state import StreamlitFlowState

    with st.spinner("Loading cabling data — this may take a moment..."):
        try:
            links = _fetch_cabling_data(client, fabric_name, branch)
        except InfrahubAPIError as e:
            display_error("Unable to load fabric cabling.", str(e))
            return

    if not links:
        st.warning("No cabling data found. Run the fabric generators first.")
        return

    # Collect unique devices and their roles
    devices: dict[str, str] = {}  # name -> role
    for link in links:
        devices[link["src_device"]] = link["src_role"]
        devices[link["dst_device"]] = link["dst_role"]

    # Group devices by role for layered positioning
    role_colors = {
        "super_spine": "#325987",
        "spine": "#24685c",
        "leaf": "#d97706",
        "l2leaf": "#6b7280",
    }
    role_order = ["super_spine", "spine", "leaf", "l2leaf"]
    role_y = {"super_spine": 0, "spine": 200, "leaf": 400, "l2leaf": 600}

    # Group devices by role
    by_role: dict[str, list[str]] = {}
    for name, role in sorted(devices.items()):
        by_role.setdefault(role, []).append(name)

    # Calculate positions
    nodes: list[StreamlitFlowNode] = []
    node_w = 120
    gap = 40
    slot = node_w + gap

    # Find the widest layer for centering
    max_width = max(len(devs) for devs in by_role.values()) if by_role else 1

    for role in role_order:
        devs = by_role.get(role, [])
        if not devs:
            continue
        # Center this layer
        start_x = (max_width * slot - len(devs) * slot) // 2
        y = role_y.get(role, 400)
        color = role_colors.get(role, "#6b7280")

        for i, name in enumerate(sorted(devs)):
            nodes.append(
                StreamlitFlowNode(
                    id=name,
                    pos=(start_x + i * slot, y),
                    data={"content": f"**{name}**\n{role}"},
                    node_type="default",
                    style={
                        "background": color,
                        "color": "white",
                        "padding": "6px",
                        "borderRadius": "6px",
                        "width": node_w,
                        "fontSize": "9px",
                    },
                )
            )

    # Also add non-fabric devices (servers etc) that appear in links
    other_devs = {name for name, role in devices.items() if role not in role_order}
    if other_devs:
        start_x = (max_width * slot - len(other_devs) * slot) // 2
        for i, name in enumerate(sorted(other_devs)):
            nodes.append(
                StreamlitFlowNode(
                    id=name,
                    pos=(start_x + i * slot, 800),
                    data={"content": f"**{name}**\nserver"},
                    node_type="default",
                    style={
                        "background": "#374151",
                        "color": "white",
                        "padding": "6px",
                        "borderRadius": "6px",
                        "width": node_w,
                        "fontSize": "9px",
                    },
                )
            )

    # Build edges from links (dedupe by device pair)
    seen_pairs: set[tuple[str, str]] = set()
    flow_edges: list[StreamlitFlowEdge] = []
    for link in links:
        pair = tuple(sorted([link["src_device"], link["dst_device"]]))
        if pair in seen_pairs:
            # Count the connections for this pair
            continue
        seen_pairs.add(pair)

        # Count total links between this pair
        count = sum(1 for link in links if tuple(sorted([link["src_device"], link["dst_device"]])) == pair)

        edge_label = f"{count}x" if count > 1 else ""
        # Determine direction: source should be the higher-tier device
        src, tgt = pair[0], pair[1]
        src_role = devices.get(src, "")
        tgt_role = devices.get(tgt, "")
        src_tier = role_order.index(src_role) if src_role in role_order else 99
        tgt_tier = role_order.index(tgt_role) if tgt_role in role_order else 99
        if src_tier > tgt_tier:
            src, tgt = tgt, src

        flow_edges.append(
            StreamlitFlowEdge(
                id=f"{src}-{tgt}",
                source=src,
                target=tgt,
                source_handle="bottom",
                target_handle="top",
                label=edge_label,
                style={"stroke": "#4b5563", "strokeWidth": min(count, 4)},
            )
        )

    st.caption(f"{len(devices)} devices, {len(seen_pairs)} connections ({len(links)} total links)")

    graph_key = f"cabling_{branch}_{fabric_name}_{hash(json.dumps(links, sort_keys=True))}"
    if st.session_state.get("cabling_graph_key") != graph_key:
        st.session_state.cabling_graph_key = graph_key
        st.session_state.cabling_graph = StreamlitFlowState(nodes=nodes, edges=flow_edges)

    streamlit_flow(
        graph_key,
        st.session_state.cabling_graph,
        fit_view=True,
        height=520,
        min_zoom=0.1,
        get_node_on_click=False,
        get_edge_on_click=False,
        pan_on_drag=True,
        allow_zoom=True,
        enable_node_menu=False,
        enable_edge_menu=False,
        enable_pane_menu=False,
        hide_watermark=True,
    )


def _render_fabric_summary(data: dict[str, Any]) -> None:
    """Render fabric settings and summary metrics."""
    fabric = data["NetworkFabric"]["edges"][0]["node"]

    # Count devices by type
    super_spines = _design_quantity(fabric, "super_spine")
    total_spines = 0
    total_leafs = 0
    total_l2leafs = 0
    total_racks = 0

    for pod_edge in fabric["children"]["edges"]:
        pod = pod_edge["node"]
        pod_role = pod.get("role", {}).get("value", "")
        if pod_role != "fabric":
            total_spines += _design_quantity(pod, "spine")
            for rack_edge in pod.get("racks", {}).get("edges", []):
                rack = rack_edge["node"]
                total_racks += 1
                total_leafs += _design_quantity(rack, "leaf")
                total_l2leafs += _design_quantity(rack, "l2leaf")

    total_devices = super_spines + total_spines + total_leafs + total_l2leafs

    st.subheader("Design summary")
    for col, (label, value) in zip(
        st.columns(4),
        (
            ("Planned switches", total_devices),
            ("Spines", total_spines + super_spines),
            ("Leaves", total_leafs + total_l2leafs),
            ("Racks", total_racks),
        ),
        strict=True,
    ):
        col.metric(label, value, border=True)


def _render_fabric_settings(data: dict[str, Any]) -> None:
    """Render fabric configuration settings."""
    fabric = data["NetworkFabric"]["edges"][0]["node"]

    st.subheader("Fabric Settings")
    col1, col2 = st.columns(2)

    with col1:
        settings = {
            "Underlay Protocol": fabric.get("underlay_routing_protocol", {}).get("value", "—"),
            "Overlay Protocol": fabric.get("overlay_routing_protocol", {}).get("value", "—"),
            "Virtual Router MAC": fabric.get("virtual_router_mac", {}).get("value", "—"),
            "P2P Uplinks MTU": fabric.get("p2p_uplinks_mtu", {}).get("value", "—"),
        }
        for k, v in settings.items():
            st.markdown(f"**{k}:** `{v}`")

    with col2:
        stp_priorities = []
        for edge in fabric.get("spanning_tree_priorities", {}).get("edges", []):
            node = edge.get("node") or {}
            role = node.get("role", {}).get("value")
            priority = node.get("priority", {}).get("value")
            if role and priority is not None:
                stp_priorities.append(f"{role}: {priority}")
        settings = {
            "Spanning Tree Mode": fabric.get("spanning_tree_mode", {}).get("value", "—"),
            "Spanning Tree Priorities": ", ".join(sorted(stp_priorities)) or "—",
        }
        for k, v in settings.items():
            st.markdown(f"**{k}:** `{v}`")


def _render_tenants(data: dict[str, Any]) -> None:
    """Render EVPN tenant summary."""
    tenants = data.get("EvpnTenant", {}).get("edges", [])
    if not tenants:
        st.info("No EVPN tenants configured for this fabric.")
        return

    st.subheader("EVPN Network Services")

    for tenant_edge in tenants:
        tenant = tenant_edge["node"]
        tenant_name = tenant["name"]["value"]
        vni_base = tenant.get("mac_vrf_vni_base", {}).get("value", "—")
        vrfs = tenant.get("vrfs", {}).get("edges", [])
        l2vlan_count = tenant.get("l2vlans", {}).get("count", 0)

        with st.expander(f"**{tenant_name}** (VNI Base: {vni_base})", expanded=True):
            if vrfs:
                vrf_data = []
                for vrf_edge in vrfs:
                    vrf = vrf_edge["node"]
                    vrf_data.append(
                        {
                            "VRF": vrf["name"]["value"],
                            "VNI": vrf.get("vrf_vni", {}).get("value", "—"),
                            "SVIs": vrf.get("svis", {}).get("count", 0),
                        }
                    )
                st.dataframe(vrf_data, use_container_width=True, hide_index=True)

            if l2vlan_count:
                st.markdown(f"**L2 VLANs:** {l2vlan_count}")


def _render_generate_action(client: InfrahubClient, fabric_id: str, fabric_name: str, branch: str) -> None:
    """Confirm and submit regeneration for the chosen fabric."""
    with st.popover("Regenerate fabric", icon=":material/sync:", width="stretch"):
        base_branch = st.session_state.default_branch
        if branch != base_branch:
            st.info(f"Select `{base_branch}` in Viewing branch to start a regeneration request.")
            return
        st.write(
            f"Regenerate devices, cabling, and AVD data for **{fabric_name}** on a new branch. "
            "The portal opens a proposed change so you can follow generation and review the result."
        )
        with st.form("regenerate_fabric", border=False):
            slug = re.sub(r"[^a-z0-9]+", "-", fabric_name.lower()).strip("-")[:35] or "fabric"
            name = st.text_input("Change branch prefix", value=f"generate-{slug}")
            confirmed = st.form_submit_button("Request regeneration", type="primary")

        if confirmed:
            if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,49}", name):
                st.error("Enter up to 50 lowercase letters, digits, or hyphens, starting with a letter or digit.")
                return
            change_branch = f"{name}-{uuid4().hex[:8]}"
            outcome = {"branch": change_branch, "branch_created": False}
            st.session_state.fabric_generation = (fabric_id, outcome)
            try:
                with st.spinner("Submitting fabric generation…"):
                    client.create_branch(change_branch)
                    outcome["branch_created"] = True
                    st.session_state.pop("branches", None)
                    client.submit_generator("generate-fabric", change_branch, target_ids=[fabric_id])
                    outcome["pending"] = True
                    change = client.create_proposed_change(
                        branch=change_branch,
                        destination_branch=base_branch,
                        name=f"Generate fabric: {fabric_name}",
                        description=f"Regenerate devices, cabling, and AVD data for {fabric_name}.",
                    )
                    outcome["change_id"] = change["id"]
            except InfrahubAPIError as exc:
                outcome["error"] = str(exc)
            st.rerun()


def main() -> None:
    """Render the topology and selected fabric details."""
    client = get_client()
    branch = st.session_state.selected_branch
    portal_header("Fabric Design", "Explore the planned topology, physical cabling, and network services.", "fabric")
    st.caption(f"Viewing branch `{branch}`")

    try:
        fabrics = {fabric["id"]: fabric["name"]["value"] for fabric in client.get_fabrics(branch)}
    except InfrahubAPIError as exc:
        display_error("Unable to load fabrics.", str(exc))
        return
    if not fabrics:
        st.info("This branch has no fabrics. Choose another viewing branch or open Infrahub to add a fabric.")
        return

    fabric_ids = list(fabrics)
    previous = st.session_state.get("catalog_fabric")
    context, action = st.columns([3, 1], vertical_alignment="bottom")
    with context:
        fabric_id = st.selectbox(
            "Fabric",
            fabric_ids,
            index=fabric_ids.index(previous) if previous in fabric_ids else 0,
            format_func=fabrics.__getitem__,
            key="fabric_selector",
        )
    st.session_state.catalog_fabric = fabric_id
    fabric_name = fabrics[fabric_id]
    with action:
        _render_generate_action(client, fabric_id, fabric_name, branch)

    running_fabric, outcome = st.session_state.get("fabric_generation", (None, {}))
    if running_fabric == fabric_id:
        if outcome.get("error"):
            display_error("Unable to complete the regeneration request.", outcome["error"])
        if outcome.get("pending"):
            st.info("Fabric generation was submitted. Check the Infrahub task status before reviewing the output.")
        if change_id := outcome.get("change_id"):
            st.link_button("Review proposed change", client.get_proposed_change_url(change_id), type="primary")
            st.page_link("pages/5_Requests.py", label="Track request", query_params={"request": change_id})
        if outcome.get("branch_created"):
            st.link_button(
                "Open change branch",
                f"{client.ui_url}/objects/NetworkFabric/{fabric_id}?branch={outcome['branch']}",
            )
        if st.button("Dismiss regeneration status"):
            del st.session_state.fabric_generation
            st.rerun()

    view = st.segmented_control(
        "Fabric view",
        ["Design topology", "Cabling topology", "Fabric settings", "EVPN tenants"],
        default="Design topology",
        required=True,
        label_visibility="collapsed",
    )
    if view == "Cabling topology":
        _render_cabling_topology(client, fabric_name, branch)
        return
    try:
        with st.spinner("Loading fabric design…"):
            data = _fetch_fabric_topology(client, fabric_name, branch)
    except InfrahubAPIError as exc:
        display_error("Unable to load fabric design.", str(exc))
        return
    if not data.get("NetworkFabric", {}).get("edges"):
        st.warning(f"Fabric '{fabric_name}' could not be found on branch '{branch}'.")
        return
    if view == "Design topology":
        _render_topology(data, branch)
        _render_fabric_summary(data)
        st.page_link("pages/1_Create_Segment.py", label="Add network segment", icon=":material/lan:")
    elif view == "Fabric settings":
        _render_fabric_settings(data)
    else:
        _render_tenants(data)


main()
