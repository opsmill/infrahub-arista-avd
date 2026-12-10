"""Track service requests through generation, checks, and review."""

from collections import Counter
from datetime import UTC, datetime

import streamlit as st
from utils import display_error, get_client
from utils.api import InfrahubAPIError
from utils.help import contextual_help, portal_header
from utils.request_status import (
    GENERATOR_STEPS,
    Request,
    get_request,
    get_tasks,
    latest_tasks,
    list_requests,
    step_status,
)

STATUS_ICONS = {
    "Completed": ":green[:material/check_circle:]",
    "Passed": ":green[:material/check_circle:]",
    "Merged": ":green[:material/check_circle:]",
    "Running": ":blue[:material/sync:]",
    "Queued": ":blue[:material/schedule:]",
    "Needs attention": ":red[:material/error:]",
}


def _status_row(label: str, state: str, detail: str = "") -> None:
    icon = STATUS_ICONS.get(state, ":gray[:material/radio_button_unchecked:]")
    section, status = st.columns([3, 2])
    section.markdown(f"{icon} **{label}**")
    status.write(state)
    if detail:
        section.caption(detail)


def _show_activity(request: Request, tasks: list[dict]) -> None:
    grouped = latest_tasks(tasks)
    if "AVD hostvars" not in grouped:
        if notice := st.session_state.get("request_notices", {}).get(request.id):
            st.warning(notice)
    st.subheader("Progress")
    with st.container(border=True):
        _status_row("Change branch and proposed change", "Completed")
        expected = {
            "Network segment": {"AVD hostvars", "AVD structured configs"},
            "Server": {"Server cabling", "AVD hostvars", "AVD structured configs"},
            "Tenant": {"AVD hostvars", "AVD structured configs"},
            "Fabric regeneration": set(GENERATOR_STEPS.values()) - {"Server cabling"},
        }[request.workflow]
        for label in [*GENERATOR_STEPS.values(), "Artifact refresh"]:
            if label not in grouped and label not in expected:
                continue
            runs = grouped.get(label, [])
            suffix = "run" if len(runs) == 1 else "runs"
            _status_row(label, step_status(runs), f"{len(runs)} {suffix} reported" if runs else "")
        validations = Counter(request.validations)
        if validations:
            failures = sum(validations[state] for state in ("failure", "failed", "error", "cancelled"))
            passed = validations["success"]
            reported = sum(validations.values())
            check_status = "Needs attention" if failures else "Passed" if passed == reported else "Results reported"
            _status_row(
                "Proposed change checks", check_status, f"{passed} passed · {failures} failed · {reported} reported"
            )
        else:
            _status_row("Proposed change checks", "Waiting for results")
        _status_row("Review", request.review_status, f"{request.approvals} approvals · {request.rejections} rejections")


def _detail(request_id: str) -> None:
    with st.container(horizontal=True, vertical_alignment="center"):
        if st.button("All requests", icon=":material/arrow_back:"):
            del st.query_params["request"]
            st.rerun()
        auto_refresh = st.toggle("Auto-refresh progress", value=True)
        contextual_help("requests")
    client = get_client()
    default_branch = st.session_state.default_branch

    @st.fragment(run_every=5 if auto_refresh else None)
    def live_progress() -> None:
        if not auto_refresh:
            st.button("Refresh progress", icon=":material/refresh:")
        try:
            request = get_request(client, default_branch, request_id)
        except InfrahubAPIError as exc:
            display_error("Unable to load the proposed change.", str(exc))
            return
        if request is None:
            st.info("This service request is unavailable in Infrahub.")
            return

        st.title(request.name)
        st.caption(f"Change branch `{request.branch}` → `{request.destination}` · Submitted {request.created_at[:10]}")
        st.link_button(
            "Open proposed change",
            client.get_proposed_change_url(request.id),
            type="primary",
            icon=":material/open_in_new:",
        )
        try:
            tasks = get_tasks(client, request.branch, default_branch)
        except InfrahubAPIError as exc:
            display_error("Unable to load generator and artifact status.", str(exc))
            st.write(f"Review status · {request.review_status}")
            return

        _show_activity(request, tasks)
        st.caption(f"Updated {datetime.now(UTC):%H:%M:%S} UTC")
        if tasks:
            with st.expander("Infrahub task details"):
                st.dataframe(
                    [
                        {
                            "Task": task["title"],
                            "State": task["state"],
                            "Conclusion": task["conclusion"],
                            "Task ID": task["id"],
                        }
                        for task in sorted(tasks, key=lambda task: task["created_at"], reverse=True)
                    ],
                    hide_index=True,
                    width="stretch",
                )

    live_progress()


def _list() -> None:
    client = get_client()
    try:
        requests = list_requests(client, st.session_state.default_branch)
    except InfrahubAPIError as exc:
        display_error("Unable to load service requests.", str(exc))
        return
    if not requests:
        st.info("Service requests will appear here after their proposed changes are opened in Infrahub.")
        st.page_link("pages/1_Create_Segment.py", label="Add network segment", icon=":material/lan:")
        return

    st.caption("Recent service catalog requests visible to your Infrahub account.")
    for request in requests:
        with st.container(border=True):
            info, action = st.columns([4, 1], vertical_alignment="center")
            info.markdown(f"**{request.name}**")
            info.caption(f"{request.review_status} · {request.branch} · {request.created_at[:10]}")
            if action.button("Track request", key=request.id, width="stretch"):
                st.query_params["request"] = request.id
                st.rerun()


if request_id := st.query_params.get("request"):
    _detail(request_id)
else:
    portal_header("Requests", "Follow your service changes through generation, checks, and review.", "requests")
    _list()
