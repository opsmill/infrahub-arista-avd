---
title: Add a server
description: Add a physical server to a compute rack on a branch using the Add Server form in the portal, and wait for its cabling.
audience: user
sidebar_position: 2
---

# Add a server

Use the **Add Server** form in the portal to add a physical server to a compute rack. The portal creates the server from a server template on a new branch. Creating the server starts the server cabling generator, which cables the server to the leaf switches in its rack. The portal waits for that generator, then opens a proposed change for review.

Prerequisites:

- A running stack with seed data loaded, including `uv run invoke load` ([Quick Start](../quick-start.md)). `load` also loads the generator triggers that start the server cabling generator.
- A provisioned fabric with at least one **compute** rack ([Provision Your First Fabric](../provision-first-fabric.md)).
- At least one `TemplateComputePhysicalServer` server template. The seed data includes server templates.

## Open the form

On a local stack, open the portal at `http://localhost:7007`. The portal signs you in as a guest, so you do not enter Infrahub credentials. In the [public sandbox](../public-sandbox.md), open the [portal](https://portal-demo-arista-avd.opsmill.app) instead.

Open the template list at `/create`, for example `http://localhost:7007/create`, and choose **Add Server**.

## Fill in the form

| Field | What to enter | Checked in the form |
|---|---|---|
| **Server name** | The server's host name, for example `compute-pod-a2-3-1`. Required. | No `ComputePhysicalServer` with this name exists on the default branch. |
| **Rack** | A compute rack, shown as `<rack> (<pod>)`. Only racks with `rack_type` set to `compute` are listed. Required. | Chosen from the racks on the default branch. If there is none, the field shows `No compute rack exists. Generate a fabric with compute racks first.` |
| **Server template** | A `TemplateComputePhysicalServer`. The template sets the server's role and interfaces. Required. | Chosen from the templates on `main`. |
| **Branch** | Filled in from the server name as `add-server-<server name>`, and read-only. | The name is a valid branch name, and the branch does not exist unless you tick **Reuse the branch if it exists**. |
| **Reuse the branch if it exists** | Off by default. | Not applicable. |

The branch name is the server name in lower case, with every run of other characters than letters, digits and `-` replaced by one `-`.

The form shows an error under a field when a check fails, and does not let you continue until you fix it. If Infrahub cannot be reached, the error starts with `Cannot reach Infrahub`.

### Reuse the branch if it exists

By default, the portal refuses a branch name that already exists. Tick **Reuse the branch if it exists** to write to the existing branch instead of creating one. The check on the server name still reads the default branch, not the reused branch.

## Run the request

On the review step, check the values and select **Create**. The portal shows each step of the run and its log.

1. **Check the request**: the portal repeats the checks before it writes anything. It checks the branch name and whether the branch exists, and the server name. If a check fails, the run stops with one message that lists every conflict, for example `Cannot create the request: server "compute-pod-a2-3-1" already exists.` Nothing is written to Infrahub.
2. **Create the branch**: the branch description names the portal user, for example `Requested by Guest through the portal: add server compute-pod-a2-3-1.`
3. **Create the server**: a `ComputePhysicalServer` created from the template, in the chosen rack, with status `provisioning`, and as a member of the `servers` group.
4. **Wait for the server cabling generator**: creating the server starts `generate-server-cabling` on the branch through a trigger. The portal waits up to 120 seconds for this run to start, then up to 900 seconds for it to finish.
5. **Open the proposed change**: from the branch to the default branch, named `Add server: <server name>`. The description names the server and the portal user.

If a step fails after the branch exists, the run stops at that step and its message names what failed. The branch and the server stay in Infrahub, which does not roll them back. Inspect the branch in Infrahub, and delete it before you run the form again with the same server name.

## Read the result

When the run finishes, the portal shows two links and a **Generators** line:

- **View server** opens the new server on the branch in Infrahub.
- **View proposed change** opens the proposed change in Infrahub.
- The **Generators** line gives the real result of `generate-server-cabling`:
  - `generate-server-cabling finished successfully.`
  - `generate-server-cabling failed (<state>). See <link>.`, where the link opens the generator task in Infrahub.
  - `generate-server-cabling did not finish within 900 seconds; its result is unknown. See <link>.`

A failed or unfinished cabling generator does not stop the run. The portal still opens the proposed change, so the reviewer can view what failed.

If no cabling generator run starts within 120 seconds, the result line reads `generate-server-cabling did not start within 120 seconds; its result is unknown.`, and the portal still opens the proposed change. Check that the generator triggers are loaded (`uv run invoke load` loads `triggers.yml`), and check **Actions → Tasks** in Infrahub. See [Common Issues](../troubleshooting.md#portal-request-fails).

The portal waits for the cabling generator only. The hostvars and structured configuration generators that start after it can still be running when the proposed change opens. Follow them in Infrahub under **Actions → Tasks**.

## Review and merge

In the proposed change:

1. Open the **Data** tab and check that the new server exists with its interfaces and cabling. Infrahub shows `backstage-portal`, the portal's Infrahub account, as the author of the changes.
2. Open the **Artifacts** tab and check that the leaves the server is cabled to have updated EOS configurations with the new server ports.
3. Approve and **Merge**.

## Automated cabling flow

A trigger starts the server cabling generator when a `ComputePhysicalServer` is created on a branch other than the default branch. The generator targets the `servers` group. The portal creates the server and its `servers` group membership in the same `ComputePhysicalServerCreate` mutation, so the server is a member of the group when the generator runs.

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

## If the portal is unavailable

In the Infrahub UI:

1. Create a branch.
2. Create a `ComputePhysicalServer` from a server template, in a compute rack, as a member of the `servers` group. The trigger starts `generate-server-cabling` on the branch.
3. Follow the generator runs in **Actions → Tasks**.
4. Create a proposed change from the branch.

## Source

Form and steps: [`portal/templates/add-server.yaml`](https://github.com/opsmill/infrahub-arista-avd/blob/main/portal/templates/add-server.yaml).
