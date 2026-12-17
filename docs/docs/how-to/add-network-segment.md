---
title: Add a network segment
description: Create a VLAN, and optionally a VRF and an SVI, on a branch using the Backstage portal or the Streamlit Service Catalog.
audience: user
sidebar_position: 1
---

# Add a network segment

Both portals offer this workflow: the **Add Network Segment** form in the Backstage portal, and the **Add Network Segment** page in the Streamlit Service Catalog. Each one creates a VLAN in an L2 domain. When you enter a VRF name, it also creates a VRF for a tenant and an SVI that links the VRF and the VLAN. The Streamlit Service Catalog can also add the SVI under an existing VRF of the tenant. The portal makes these changes on a new branch, runs the hostvars and structured configuration generators on that branch, and opens a proposed change for review.

The local stack runs both portals: the Backstage portal at `http://localhost:7007` and the Streamlit Service Catalog at `http://localhost:8501`. The [public sandbox](../public-sandbox.md) runs only the Streamlit Service Catalog.

Prerequisites:

- A running stack with seed data loaded, including `uv run invoke load` ([Quick Start](../quick-start.md)).
- A provisioned fabric with devices and artifacts ([Provision Your First Fabric](../provision-first-fabric.md)).
- At least one EVPN tenant. If none exists, create one with [Create a Tenant](./create-tenant.md) first.

## In the Backstage portal

### Open the form

On a local stack, open the Backstage portal at `http://localhost:7007`. The portal signs you in as a guest, so you do not enter Infrahub credentials. The public sandbox does not run the Backstage portal yet; use the [Streamlit Service Catalog](#in-the-streamlit-service-catalog) there.

Open the template list at `/create`, for example `http://localhost:7007/create`, and choose **Add Network Segment**.

### Fill in the form

| Field | What to enter | Checked in the form |
|---|---|---|
| **Segment name** | The VLAN name, which is also the SVI name when you enter a VRF name. For example `web-services`. Required. | No VLAN with this name exists on the default branch. |
| **Tenant** | An EVPN tenant. Required. | Chosen from the tenants on the default branch. |
| **L2 domain** | The L2 domain of the VLAN. Required. | Chosen from the L2 domains on the default branch. |
| **VLAN ID** | A number from 1 to 4094. The default is `100`. | No VLAN with this ID exists in the chosen L2 domain. |
| **Gateway IP (CIDR)** | The virtual address of the SVI as an IPv4 address in CIDR notation, for example `10.10.100.1/24`. Required. | The prefix length is from 1 to 31. For a prefix length of 30 or less, the address is not the network or broadcast address of its subnet. |
| **VRF name** | Optional. Leave it empty to create the VLAN only. | No VRF with this name exists on the default branch. |
| **VRF VNI** | Shown only when you enter a VRF name. A number from 1 to 16777215. The default is `100`. | Range only. |
| **Target fabric** | The fabric the segment is for. Required. The portal writes the fabric name in the proposed change description. It does not link the VLAN, VRF or SVI to the fabric. | Chosen from the fabrics on the default branch. |
| **Branch** | Filled in from the segment name as `add-segment-<segment name>`, and read-only. | The name is a valid branch name, and the branch does not exist unless you tick **Reuse the branch if it exists**. |
| **Reuse the branch if it exists** | Off by default. | Not applicable. |

The branch name is the segment name in lower case, with every run of other characters than letters, digits and `-` replaced by one `-`. For example, `Web Services` gives `add-segment-web-services`.

The form shows an error under a field when a check fails, and does not let you continue until you fix it. If Infrahub cannot be reached, the error starts with `Cannot reach Infrahub`.

#### Reuse the branch if it exists

By default, the portal refuses a branch name that already exists. Tick **Reuse the branch if it exists** to write to the existing branch instead of creating one. The checks on the segment name, VLAN ID and VRF name still read the default branch, not the reused branch.

### Run the request

On the review step, check the values and select **Create**. The review step shows the tenant, the L2 domain and the target fabric by name. The portal shows each step of the run and its log.

1. **Check that the VLAN name is free**, **Check that the VLAN ID is free in the L2 domain** and, only when you entered a VRF name, **Check that the VRF name is free**: the portal checks again, on the default branch, that no node uses the name or the VLAN ID. If one does, the run stops at that step with a message such as `infrahub:node:assertabsent: 1 IpamVLAN node matches name__value "web-services" on branch main: web-services`. Nothing is written to Infrahub.
2. **Check the branch and the gateway**: the portal checks the branch name, that the branch does not exist unless you ticked **Reuse the branch if it exists**, and the gateway. If a check fails, the run stops with one message that lists every problem, for example `Cannot create the request: branch "add-segment-web-services" already exists; choose another name, or tick "Reuse the branch if it exists".` Nothing is written to Infrahub.
3. **Create the branch**: the branch description names the portal user, for example `Requested by Guest through the portal: add network segment web-services.`
4. **Create the VLAN**: an `IpamVLAN` with status `active` in the chosen L2 domain.
5. **Create the VRF**: only when you entered a VRF name. An `IpamVRF` in the `default` namespace, linked to the tenant.
6. **Create the SVI**: only when you entered a VRF name. An enabled `EvpnSvi` with the VLAN ID as its SVI ID and the gateway as its virtual address, linked to the VRF and the VLAN.
7. **Run the hostvars generator**: the portal runs `generate-avd-device-hostvar` on the branch and waits for it to finish.
8. **Run the structured configuration generator**: the portal runs `generate-avd-device-structured-config` on the branch and waits for it to finish.
9. **Open the proposed change**: from the branch to the default branch, named `Add network segment: <segment name>`. The description lists the tenant, the target fabric, the VLAN ID, the gateway, the VRF and the portal user.

If a step fails after the branch exists, for example **Create the SVI**, the run stops at that step and its message names what failed. The branch and the nodes already created stay in Infrahub, which does not roll them back. Inspect the branch in Infrahub, and delete it before you run the form again with the same segment name.

### Read the result

When the run finishes, the portal shows a **View proposed change** link, which opens the proposed change in Infrahub, and a **Result** list:

- `A VRF and an SVI were created.`, or `No VRF was created: assign the SVI a VRF later.` when you left the VRF name empty.
- One line for each generator, with its real result:
  - `<generator> finished successfully.`
  - `<generator> failed (<state>). See <link>.`, where the link opens the generator task in Infrahub.
  - `<generator> did not finish within 900 seconds; its result is unknown. See <link>.`

A failed or unfinished generator does not stop the run. The portal still opens the proposed change, so the reviewer can view what failed.

When you leave the VRF name empty, the portal creates the VLAN only. To complete the segment, create the VRF and the SVI on the branch in Infrahub before you merge.

## In the Streamlit Service Catalog

### Open the Service Catalog

On a local stack, open the Service Catalog at `http://localhost:8501`. It uses the administrator token from `.env`, so it does not ask you to sign in. In the [public sandbox](../public-sandbox.md), open the [Service Catalog](https://portal-demo-arista-avd.opsmill.app) instead, and sign in with your visitor account. From the sidebar, open **Add Network Segment**.

### Review and submit the request in the Service Catalog

1. Select the **Fabric** and **EVPN tenant**. If the tenant is shared across fabrics, the review shows each fabric in scope.
2. Enter a **Segment name**, **VLAN ID**, and an IPv4 **Gateway IP (CIDR)**, such as `10.10.100.1/24`. Select the **Layer 2 domain** for the VLAN.
3. Choose **Use existing VRF** and select a VRF in the tenant, or choose **Create VRF** and enter its name and VNI.
4. Select **Review change**. Check the VLAN, gateway, VRF, and branch information. Select **Edit details** to make corrections.
5. Select **Create proposed change**. The Service Catalog creates the VLAN and SVI on a new branch created from the default branch, adds a VRF if requested, and starts AVD generation.
6. The Service Catalog opens **Requests**. Follow the AVD generator runs, proposed change checks, and review status there. The detail page refreshes automatically and can be reopened from **Requests** in the sidebar.
7. Select **Open proposed change** to inspect the configuration diff and review the change in Infrahub. If a run needs attention, expand **Infrahub task details** to find its task ID.

## Review and merge

In the proposed change:

1. Open the **Data** tab and check the new VLAN and, when you entered a VRF name, the VRF and the SVI.
2. Open the **Artifacts** tab and check that the AVD EOS configurations of the devices on the target fabric include the new VLAN, VRF and SVI.
3. Approve and **Merge** when the updated configurations are correct.

Infrahub shows the account that made the changes as their author:

- For a request from the Backstage portal: `backstage-portal`, the Backstage portal's Infrahub account.
- For a request from the Streamlit Service Catalog: the administrator account on the local stack, or your visitor account in the public sandbox.

After the merge, the segment exists on `main`, and Ansible inventories built from Infrahub include the new configuration on the next deployment.

## If neither portal is available

You can make the same change in the Infrahub UI by creating the nodes on a branch:

1. Create a branch.
2. Create an `IpamVLAN` in the target L2 domain.
3. Create an `IpamVRF` for the target tenant.
4. Create an `EvpnSvi` that links the two, with the gateway address.
5. Run **`generate-avd-device-hostvar`** and **`generate-avd-device-structured-config`** from **Actions → Generator definitions**.
6. Create a proposed change from the branch.

See [Common Issues](../troubleshooting.md) if a step fails.

## Source

- Backstage portal form and steps: [`portal/templates/add-network-segment.yaml`](https://github.com/opsmill/infrahub-arista-avd/blob/main/portal/templates/add-network-segment.yaml).
- Streamlit Service Catalog page: [`service_catalog/pages/1_Create_Segment.py`](https://github.com/opsmill/infrahub-arista-avd/blob/main/service_catalog/pages/1_Create_Segment.py).
