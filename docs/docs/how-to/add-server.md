---
title: Add a server
description: Add a physical server to a compute rack on a branch using the Backstage portal or the Streamlit Service Catalog, and wait for its cabling.
audience: user
sidebar_position: 2
---

# Add a server

Both portals offer this workflow: the **Add Server** form in the Backstage portal, and the **Add Server** page in the Streamlit Service Catalog. Each one creates a physical server from a server template in a compute rack, on a new branch. Creating the server starts the server cabling generator, which cables the server to the leaf switches in its rack. The portal waits for the generators, then opens a proposed change for review.

The local stack runs both portals: the Backstage portal at `http://localhost:7007` and the Streamlit Service Catalog at `http://localhost:8501`. The [public sandbox](../public-sandbox.md) runs only the Streamlit Service Catalog.

Prerequisites:

- A running stack with seed data loaded, including `uv run invoke load` ([Quick Start](../quick-start.md)). `load` also loads the generator triggers that start the server cabling generator.
- A provisioned fabric with at least one **compute** rack ([Provision Your First Fabric](../provision-first-fabric.md)).
- At least one `TemplateComputePhysicalServer` server template. The seed data includes server templates.

## In the Backstage portal

### Open the form

On a local stack, open the Backstage portal at `http://localhost:7007`. The portal signs you in as a guest, so you do not enter Infrahub credentials. The public sandbox does not run the Backstage portal yet; use the [Streamlit Service Catalog](#in-the-streamlit-service-catalog) there.

Open the template list at `/create`, for example `http://localhost:7007/create`, and choose **Add Server**.

### Fill in the form

| Field | What to enter | Checked in the form |
|---|---|---|
| **Server name** | The server's host name, for example `compute-pod-a2-3-1`. Required. | No `ComputePhysicalServer` with this name exists on the default branch. |
| **Rack** | A compute rack, shown as `<rack> (<pod>)`. Only racks with `rack_type` set to `compute` are listed. Required. | Chosen from the racks on the default branch. If the list is empty, generate a fabric with compute racks first. |
| **Server template** | A `TemplateComputePhysicalServer`. The template sets the server's role and interfaces. Required. | Chosen from the templates on the default branch. |
| **Branch** | Filled in from the server name as `add-server-<server name>`, and read-only. | The name is a valid branch name, and the branch does not exist unless you tick **Reuse the branch if it exists**. |
| **Reuse the branch if it exists** | Off by default. | Not applicable. |

The branch name is the server name in lower case, with every run of other characters than letters, digits and `-` replaced by one `-`.

The form shows an error under a field when a check fails, and does not let you continue until you fix it. If Infrahub cannot be reached, the error starts with `Cannot reach Infrahub`.

#### Reuse the branch if it exists

By default, the portal refuses a branch name that already exists. Tick **Reuse the branch if it exists** to write to the existing branch instead of creating one. The check on the server name still reads the default branch, not the reused branch.

### Run the request

On the review step, check the values and select **Create**. The review step shows the rack and the server template by name. The portal shows each step of the run and its log.

1. **Check that the server name is free**: the portal checks again that no server with this name exists on the default branch. If one exists, the run stops with a message such as `infrahub:node:assertabsent: 1 ComputePhysicalServer node matches name__value "compute-pod-a2-3-1" on branch main: compute-pod-a2-3-1`. Nothing is written to Infrahub.
2. **Check the branch**: the portal checks the branch name, and that the branch does not exist unless you ticked **Reuse the branch if it exists**. If a check fails, the run stops with a message that starts with `Cannot create the request:`. Nothing is written to Infrahub.
3. **Create the branch**: the branch description names the portal user and the rack, for example `Requested by Guest through the portal: add server compute-pod-a2-3-1 to rack <rack> (<pod>).`
4. **Create the server**: a `ComputePhysicalServer` created from the template, in the chosen rack, with status `provisioning`, and as a member of the `servers` group.
5. **Wait for the server cabling generator**: creating the server starts `generate-server-cabling` on the branch through a trigger. The portal waits up to 120 seconds for this run to start, then up to 900 seconds for it to finish.
6. **Open the proposed change**: from the branch to the default branch, named `Add server: <server name>`. The description names the server, its template, its rack and the portal user.

If a step fails after the branch exists, the run stops at that step and its message names what failed. The branch and the server stay in Infrahub, which does not roll them back. Inspect the branch in Infrahub, and delete it before you run the form again with the same server name.

### Read the result

When the run finishes, the portal shows two links and a **Generators** line:

- **View server** opens the new server on the branch in Infrahub.
- **View proposed change** opens the proposed change in Infrahub.
- The **Generators** line gives the real result of `generate-server-cabling`:
  - `generate-server-cabling finished successfully.`
  - `generate-server-cabling failed (<state>). See <link>.`, where the link opens the generator task in Infrahub.
  - `generate-server-cabling did not finish within 900 seconds; its result is unknown. See <link>.`

A failed or unfinished cabling generator does not stop the run. The portal still opens the proposed change, so the reviewer can view what failed.

If no cabling generator run starts within 120 seconds, the result line reads `generate-server-cabling did not start within 120 seconds; its result is unknown.`, and the portal still opens the proposed change. Check that the generator triggers are loaded (`uv run invoke load` loads `triggers.yml`), and check **Actions → Tasks** in Infrahub. See [Common Issues](../troubleshooting.md#backstage-portal-request-fails).

The portal waits for the cabling generator only. The hostvars and structured configuration generators that start after it can still be running when the proposed change opens. Follow them in Infrahub under **Actions → Tasks**.

## In the Streamlit Service Catalog

### Open the Service Catalog

On a local stack, open the Service Catalog at `http://localhost:8501`. It uses the administrator token from `.env`, so it does not ask you to sign in. In the [public sandbox](../public-sandbox.md), open the [Service Catalog](https://portal-demo-arista-avd.opsmill.app) instead, and sign in with your visitor account. From the sidebar, open **Add Server**.

### Fill in the Service Catalog form

| Field | Description |
|-------|-------------|
| **Server Name** | The host name of the new server, for example `compute-pod-a2-3-1`. |
| **Rack** | A list of the racks with `rack_type` set to `compute`, shown as `<rack-name> (<pod-name>)`. |
| **Server Template** | A list of the `TemplateComputePhysicalServer` templates. The template sets the server's number of interfaces, its role and other defaults. |

The form shows the default branch, which supplies the rack and template options. After you submit the form, the Service Catalog creates a separate branch for the change.

### Submit the Service Catalog form

Select **Add Server**. The Service Catalog:

1. **Creates a branch** named `add-server-<server-name>` from the default branch.
2. **Creates the server** (`ComputePhysicalServer`) in the chosen rack, from the template, with status `provisioning`.
3. **Adds the server to the `servers` group** in the same request. This starts the server cabling generator and the AVD generators that follow it.
4. **Creates a proposed change** that describes the new server.

The result has three links:

- **View Server** opens the new `ComputePhysicalServer` in Infrahub.
- **View Proposed Change** opens the proposed change.
- **Track request** shows the server cabling run, the AVD generation, the checks and the review status.

#### If updated configurations are missing

Server cabling and AVD generation run in Infrahub after you submit the form. Select **Track request** to follow the runs before you check the updated device configurations. If an expected run is missing, or the proposed change has no updated device configurations after generation, inspect the tasks in Infrahub:

1. Open the proposed change's branch in the Infrahub UI.
2. Open **Actions → Tasks** and check the status of the hostvars and structured configuration generator runs.
3. If they have not started, run **`generate-avd-device-hostvar`** on the affected leaves, then **`generate-avd-device-structured-config`** on the fabric.

## Review and merge

In the proposed change:

1. Open the **Data** tab and check that the new server exists with its interfaces and cabling.
2. Open the **Artifacts** tab and check that the leaves the server is cabled to have updated EOS configurations with the new server ports.
3. Approve and **Merge**.

Infrahub shows the account that made the changes as their author:

- For a request from the Backstage portal: `backstage-portal`, the Backstage portal's Infrahub account.
- For a request from the Streamlit Service Catalog: the administrator account on the local stack, or your visitor account in the public sandbox.

## Automated cabling flow

A trigger starts the server cabling generator when a `ComputePhysicalServer` is created on a branch other than the default branch. The generator targets the `servers` group. Both portals create the server and its `servers` group membership in one mutation, so the server is a member of the group when the generator runs. The Backstage portal uses `ComputePhysicalServerCreate`, and the Streamlit Service Catalog uses `ComputePhysicalServerUpsert`.

For a newly added server, the generator:

1. Reads the server rack and server interfaces from the generator query.
2. Finds leaf switches in the same rack and their `server` role physical interfaces.
3. Selects the first available leaf port index that is free on all target leaves.
4. Creates `NetworkLink` objects between the server interfaces and selected leaf physical interfaces.
5. For dual-homed, multi-leaf servers, creates server-side `Bond1`.
6. Creates one switch-side `InterfaceLag` named `Port-Channel<ID>` on each attached leaf. The `channel_id` is derived from the selected leaf port number and is owned in Infrahub.
7. Attaches each leaf physical interface to its local switch-side LAG.
8. Applies tagged and untagged VLANs. Single-homed servers use the paired leaf physical interface; dual-homed servers merge VLAN intent onto server `Bond1` and the switch `Port-Channel<ID>` objects instead of the member Ethernet interfaces.
9. For idempotence, reconciles already-cabled servers by rebuilding the cabling plan from existing `NetworkLink` objects, then reapplying VLANs and LAG state.
10. Sets EVPN Ethernet Segment on switch-side LAGs when the server is attached across non-MLAG leaves.
11. Marks AVD hostvars as not ready for the fabric and triggers hostvar generation, which cascades into structured config generation.

The resulting hostvars include `port_channel.channel_id` for switch-side server LAGs, so PyAVD receives the explicit Port-Channel ID from Infrahub. For bonded servers, VLAN mode and VLAN lists are derived from the logical Bond or Port-Channel VLAN relationships, not from member Ethernet ports.

## If neither portal is available

In the Infrahub UI:

1. Create a branch.
2. Create a `ComputePhysicalServer` from a server template, in a compute rack, as a member of the `servers` group. The trigger starts `generate-server-cabling` on the branch.
3. Follow the generator runs in **Actions → Tasks**.
4. Create a proposed change from the branch.

See [Common Issues](../troubleshooting.md) if a step fails.

## Source

- Backstage portal form and steps: [`portal/templates/add-server.yaml`](https://github.com/opsmill/infrahub-arista-avd/blob/main/portal/templates/add-server.yaml).
- Streamlit Service Catalog page: [`service_catalog/pages/2_Add_Server.py`](https://github.com/opsmill/infrahub-arista-avd/blob/main/service_catalog/pages/2_Add_Server.py).
