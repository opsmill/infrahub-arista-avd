"""Infrahub Service Catalog - Main Application Entry Point."""

import streamlit as st  # type: ignore[import-untyped]
from utils import DEFAULT_BRANCH, display_error, display_logo, get_client
from utils.api import InfrahubAPIError
from utils.session import display_account, is_signed_in

# Configure page layout - must be first Streamlit command
st.set_page_config(
    page_title="Fabric Service Portal",
    page_icon=":material/hub:",
    layout="wide",
    initial_sidebar_state="auto",
    menu_items={"Get Help": None, "Report a bug": None, "About": None},
)

# Define pages with hierarchical structure
home_page = st.Page("pages/0_Dashboard.py", title="Home", icon=":material/home:", default=True, url_path="dashboard")

service_catalog_pages = [
    st.Page("pages/1_Create_Segment.py", title="Add Network Segment", icon=":material/lan:"),
    st.Page("pages/2_Add_Server.py", title="Add Server", icon=":material/dns:"),
    st.Page("pages/3_Create_Tenant.py", title="Create Tenant", icon=":material/group:"),
]

requests_page = st.Page("pages/5_Requests.py", title="Requests", icon=":material/assignment:", url_path="requests")

fabric_page = st.Page("pages/4_Fabric_View.py", title="Fabric Design", icon=":material/account_tree:")
guide_page = st.Page("pages/6_Portal_Guide.py", title="Portal guide", icon=":material/help_outline:", url_path="guide")

# Create navigation with sections
pg = st.navigation(
    {
        "Explore": [home_page, fabric_page],
        "Request a change": service_catalog_pages,
        "Track and learn": [requests_page, guide_page],
    },
    position="sidebar" if is_signed_in() else "hidden",
)

client = get_client()
display_logo()
display_account(client)

try:
    if "branches" not in st.session_state:
        st.session_state.branches = client.get_branches()
except InfrahubAPIError as exc:
    display_error("Unable to load Infrahub branches.", str(exc))
    st.stop()

branches = st.session_state.branches
default_branch = next((branch["name"] for branch in branches if branch["is_default"]), DEFAULT_BRANCH)
st.session_state.default_branch = default_branch
branch_names = [default_branch, *sorted({branch["name"] for branch in branches} - {default_branch})]
requested = st.query_params.get("branch") or st.session_state.get("selected_branch")
if requested not in branch_names:
    requested = default_branch


def select_branch() -> None:
    st.session_state.selected_branch = st.session_state.branch_selector
    st.query_params["branch"] = st.session_state.branch_selector


if st.session_state.get("branch_selector") != requested:
    st.session_state.branch_selector = requested
branch = st.sidebar.selectbox(
    "Viewing branch",
    branch_names,
    key="branch_selector",
    on_change=select_branch,
    help="Controls the inventory and topology you see. Requests start from the default branch.",
)
st.session_state.selected_branch = branch
if st.query_params.get("branch") != branch:
    st.query_params["branch"] = branch

# Run the selected page
pg.run()
