"""Infrahub client for the visitor using the current browser session."""

import streamlit as st  # type: ignore[import-untyped]

from .api import InfrahubAPIError, InfrahubClient
from .config import INFRAHUB_ADDRESS, INFRAHUB_API_TOKEN, INFRAHUB_UI_URL

_CLIENT_KEY = "infrahub_client"


def is_signed_in() -> bool:
    """Return whether the portal can use an Infrahub account."""
    return bool(INFRAHUB_API_TOKEN or st.session_state.get(_CLIENT_KEY))


def get_client() -> InfrahubClient:
    """Return the Infrahub client for this browser session.

    When INFRAHUB_API_TOKEN is set, as in the local Docker Compose stack, every
    session uses that token. Otherwise each visitor signs in with their own
    Infrahub account, so Infrahub applies that account's permissions. The page
    stops at the sign-in form until the visitor has signed in.
    """
    client: InfrahubClient | None = st.session_state.get(_CLIENT_KEY)
    if client is None and INFRAHUB_API_TOKEN:
        client = InfrahubClient(INFRAHUB_ADDRESS, api_token=INFRAHUB_API_TOKEN, ui_url=INFRAHUB_UI_URL)
        st.session_state[_CLIENT_KEY] = client
    if client is None:
        _show_sign_in_form()
        st.stop()
    return client


def _show_sign_in_form() -> None:
    _, center, _ = st.columns([1, 2, 1])
    with center:
        st.title("Fabric Service Portal")
        st.markdown("Explore your Arista fabric and request network changes with your Infrahub account.")
        with st.popover("Sign-in help", icon=":material/help_outline:"):
            st.write(
                "Use the account you normally use for Infrahub. If you're trying a public sandbox, "
                "look for the guest sign-in details in its instructions."
            )
        with st.form("infrahub-sign-in"):
            username = st.text_input("Username")
            password = st.text_input("Password", type="password")
            submitted = st.form_submit_button("Sign in", type="primary", width="stretch")
    if not submitted:
        return
    if not username or not password:
        center.error("Enter a username and a password.")
        return

    client = InfrahubClient(INFRAHUB_ADDRESS, ui_url=INFRAHUB_UI_URL, username=username, password=password)
    try:
        client.sign_in()
    except InfrahubAPIError as exc:
        center.error(str(exc))
        return
    st.session_state[_CLIENT_KEY] = client
    st.rerun()


def display_account(client: InfrahubClient) -> None:
    """Show visitor identity and clear their drafts on sign-out."""
    if client.username:
        st.sidebar.caption(f"Signed in as {client.username}")
        if st.sidebar.button("Sign out"):
            st.session_state.clear()
            st.query_params.clear()
            st.rerun()
