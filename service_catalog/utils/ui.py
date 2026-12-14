"""UI utilities and shared components for the Infrahub Service Catalog."""

import streamlit as st


def display_logo() -> None:
    """Identify the portal and its network context in the sidebar."""
    st.sidebar.markdown("**Fabric Service Portal**")
    st.sidebar.caption("Arista AVD")


def display_request_links() -> None:
    """Show the available provisioning workflows and their purpose."""
    for column, (page, label, icon, description) in zip(
        st.columns(3),
        (
            ("1_Create_Segment.py", "Add network segment", "lan", "Add a VLAN and gateway to an EVPN tenant."),
            ("2_Add_Server.py", "Add server", "dns", "Provision a server from a template in a compute rack."),
            ("3_Create_Tenant.py", "Create tenant", "group", "Set up an EVPN tenant on one or more fabrics."),
        ),
        strict=True,
    ):
        with column, st.container(border=True):
            st.page_link(f"pages/{page}", label=label, icon=f":material/{icon}:")
            st.write(description)


def display_error(message: str, details: str | None = None) -> None:
    """Display an error message with optional details."""
    st.error(message)
    if details:
        with st.expander("Error Details"):
            st.code(details, language=None)


def display_success(message: str) -> None:
    """Display a success message."""
    st.success(message)


def display_progress(message: str, progress: float) -> None:
    """Display a progress bar with a message."""
    st.text(message)
    st.progress(progress)
