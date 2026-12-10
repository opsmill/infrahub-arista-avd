"""Shared onboarding copy and contextual help for the portal."""

import streamlit as st

CHANGE_FLOW = (
    "The portal creates a separate Infrahub branch and opens a proposed change for review. "
    "A reviewer can inspect the difference before merging."
)

TOPICS = {
    "fabric": (
        "Choose a fabric to see its design. Use Cabling topology to inspect physical links, or switch the "
        "viewing branch to see the data on a proposed change.",
        "Regenerate fabric creates a change branch, starts AVD generation, and opens a proposed change. "
        "Open Requests to track the run.",
    ),
    "segment": (
        "Choose a fabric and EVPN tenant, then enter the VLAN ID and the IPv4 gateway. "
        "Reuse a VRF in that tenant or create one with a new VNI.",
        "Review change checks the inputs and shows the scope. Create proposed change creates the VLAN and gateway, "
        "starts AVD generation, and takes you to Requests.",
    ),
    "server": (
        "Choose a compute rack and a server template. The template supplies the server's interfaces and defaults.",
        "Add Server creates the object on a change branch and opens a proposed change. "
        "Cabling and AVD generation continue in Infrahub. Select Track request to follow them.",
    ),
    "tenant": (
        "Choose the fabrics that should share the tenant. The MAC VRF VNI base is added to each VLAN ID to "
        "calculate its VNI.",
        "Create Tenant stages the tenant and its fabric assignments and opens a proposed change. "
        "Use Add Network Segment after the tenant becomes available on the default branch.",
    ),
    "requests": (
        "Open a request to follow its generator runs, artifact refresh, checks, and review. "
        "The detail page refreshes automatically while you view it.",
        "If a step needs attention, expand Infrahub task details for its task ID. "
        "Open proposed change takes you to Infrahub to inspect the diff or review the change.",
    ),
}


def portal_header(title: str, description: str, topic: str) -> None:
    """Place help beside the task heading so it is available before any action."""
    with st.container(horizontal=True, horizontal_alignment="distribute", vertical_alignment="center"):
        st.title(title)
        contextual_help(topic)
    st.write(description)


def contextual_help(topic: str) -> None:
    """Reveal the consequences and next steps for the current page."""
    with st.popover("Help", icon=":material/help_outline:"):
        st.markdown("**What happens here**")
        for paragraph in TOPICS[topic]:
            st.write(paragraph)
        if topic in {"segment", "server", "tenant"}:
            st.caption(CHANGE_FLOW)
