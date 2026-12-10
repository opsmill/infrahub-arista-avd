"""A self-guided introduction to the Fabric Service Portal."""

import streamlit as st
from utils.help import CHANGE_FLOW, TOPICS
from utils.ui import display_request_links

st.title("Portal guide")
st.write("Explore an Arista fabric, choose a change to request, and follow it through review.")

st.subheader("Explore a fabric")
st.write(TOPICS["fabric"][0])
st.page_link("pages/4_Fabric_View.py", label="Open Fabric Design", icon=":material/account_tree:")

st.divider()
st.subheader("Request a change")
st.write(CHANGE_FLOW)
display_request_links()

st.divider()
st.subheader("Track the request")
st.write(TOPICS["requests"][0])
st.page_link("pages/5_Requests.py", label="Open Requests", icon=":material/assignment:")

with st.expander("How do branches work?"):
    st.write(
        "The viewing branch controls the inventory and topology you see. New service requests use the "
        "default branch as their starting point and record changes on a separate branch for review."
    )
with st.expander("When does a request affect the network?"):
    st.write(
        "Submitting a request stages the change and can generate configuration artifacts. "
        "Review and merge the proposed change in Infrahub, then follow your team's deployment process."
    )
