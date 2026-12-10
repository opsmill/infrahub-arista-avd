"""Service Catalog landing page and branch inventory."""

from urllib.parse import urlencode

import streamlit as st
from utils import display_error, get_client
from utils.api import InfrahubAPIError
from utils.ui import display_request_links


def main() -> None:
    """Render the workflow entry points and inventory."""
    client = get_client()
    branch = st.session_state.selected_branch

    st.html("""
        <style>
            .st-key-portal-hero {
                padding: clamp(1.35rem, 3vw, 2.5rem);
                background:
                    radial-gradient(ellipse at 90% 15%, #513373 0%, transparent 58%),
                    #2D203C;
                border-radius: 1.25rem;
            }
            .st-key-portal-hero h1 { color: #FFF9FF; padding-block-start: 0; }
            .portal-hero-summary { color: #EBDCF4; max-width: 34rem; margin-bottom: 0; }
        </style>
    """)
    with st.container(key="portal-hero"):
        st.title("Fabric Service Portal")
        st.html(
            '<p class="portal-hero-summary">Explore your Arista fabric and request network changes '
            "for review in Infrahub.</p>"
        )
        with st.container(horizontal=True):
            if st.button("Explore fabric", type="primary", icon=":material/account_tree:"):
                st.switch_page("pages/4_Fabric_View.py", query_params={"branch": branch})
            if st.button("Open portal guide", icon=":material/help_outline:"):
                st.switch_page("pages/6_Portal_Guide.py")

    st.subheader("Request a change")
    display_request_links()

    st.page_link("pages/5_Requests.py", label="Track service requests", icon=":material/assignment:")

    st.subheader("Branch inventory")
    st.caption(f"Viewing branch `{branch}`")
    try:
        with st.spinner("Loading inventory…"):
            fabrics = client.get_fabrics(branch)
            tenants = client.get_tenants(branch)
            vrfs = client.get_vrfs(branch)
            counts = client.execute_graphql(
                """
                query {
                    spines: DcimDevice(role__values: ["spine", "super_spine"]) { count }
                    leafs: DcimDevice(role__values: ["leaf", "l2leaf"]) { count }
                }
                """,
                branch=branch,
            )
    except InfrahubAPIError as exc:
        display_error("Unable to load branch inventory.", str(exc))
        return

    devices = counts["spines"]["count"] + counts["leafs"]["count"]
    for column, (label, count) in zip(
        st.columns(4),
        (("Fabrics", len(fabrics)), ("Switches", devices), ("EVPN tenants", len(tenants)), ("VRFs", len(vrfs))),
        strict=True,
    ):
        column.metric(label, count, border=True)

    with st.expander("Inventory details"):
        if fabrics:
            st.dataframe(
                [
                    {
                        "Fabric": fabric["name"]["value"],
                        "Infrahub": f"{client.ui_url}/objects/NetworkFabric/{fabric['id']}?{urlencode({'branch': branch})}",
                    }
                    for fabric in fabrics
                ],
                column_config={"Infrahub": st.column_config.LinkColumn(display_text="View fabric")},
                hide_index=True,
                width="stretch",
            )
        if tenants:
            st.dataframe(
                [
                    {
                        "Tenant": tenant["name"]["value"],
                        "VNI base": (tenant.get("mac_vrf_vni_base") or {}).get("value"),
                        "Fabrics": ", ".join(
                            edge["node"]["name"]["value"] for edge in (tenant.get("fabrics") or {}).get("edges", [])
                        ),
                    }
                    for tenant in tenants
                ],
                hide_index=True,
                width="stretch",
            )
        if vrfs:
            st.dataframe(
                [
                    {
                        "VRF": vrf["name"]["value"],
                        "VNI": (vrf.get("vrf_vni") or {}).get("value"),
                        "Tenant": (((vrf.get("tenant") or {}).get("node") or {}).get("name") or {}).get("value"),
                    }
                    for vrf in vrfs
                ],
                hide_index=True,
                width="stretch",
            )
        if not (fabrics or tenants or vrfs):
            st.info("This branch has no fabrics, tenants, or VRFs.")


main()
