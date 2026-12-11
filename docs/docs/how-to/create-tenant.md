---
title: Create a tenant
description: Create an EVPN tenant with a MAC VRF VNI base for one or more fabrics using the Create Tenant form in the portal.
audience: user
sidebar_position: 3
---

# Create a tenant

Use the **Create Tenant** form in the portal to create an EVPN tenant. Network segments (VLANs, VRFs and SVIs) belong to a tenant. Each tenant has a **MAC VRF VNI base**: the VNI of a VLAN is `base + VLAN ID`, so every segment gets a VNI without manual allocation. The portal creates the tenant on a new branch, runs the hostvars and structured configuration generators on that branch, and opens a proposed change for review.

Prerequisites:

- A running stack with seed data loaded, including `uv run invoke load` ([Quick Start](../quick-start.md)).
- At least one provisioned fabric ([Provision Your First Fabric](../provision-first-fabric.md)).

## Open the form

On a local stack, open the portal at `http://localhost:7007`. The portal signs you in as a guest, so you do not enter Infrahub credentials. In the [public sandbox](../public-sandbox.md), open the [portal](https://portal-demo-arista-avd.opsmill.app) instead.

Open the template list at `/create`, for example `http://localhost:7007/create`, and choose **Create Tenant**.

## Fill in the form

| Field | What to enter | Checked in the form |
|---|---|---|
| **Tenant name** | For example `ACME-Corp`. Required. | No `EvpnTenant` with this name exists on the default branch. |
| **MAC VRF VNI base** | A number from 1 to 16,777,000. The default is `20000`. The VNI of a VLAN is the base plus the VLAN ID. See [Choose a VNI base](#choose-a-vni-base). | Range only. |
| **Target fabrics** | One or more fabrics. The tenant is linked to every fabric you choose, and network segments can then be added for any of them. | Chosen from the fabrics on `main`. At least one is required. |
| **Branch** | Filled in from the tenant name as `add-tenant-<tenant name>`, and read-only. | The name is a valid branch name, and the branch does not exist unless you tick **Reuse the branch if it exists**. |
| **Reuse the branch if it exists** | Off by default. | Not applicable. |

The branch name is the tenant name in lower case, with every run of other characters than letters, digits and `-` replaced by one `-`. For example, `Blue Prod` gives `add-tenant-blue-prod`, and `ACME-Corp` gives `add-tenant-acme-corp`.

The form shows an error under a field when a check fails, and does not let you continue until you fix it. If Infrahub cannot be reached, the error starts with `Cannot reach Infrahub`.

### Reuse the branch if it exists

By default, the portal refuses a branch name that already exists. Tick **Reuse the branch if it exists** to write to the existing branch instead of creating one. The check on the tenant name still reads the default branch, not the reused branch.

## Run the request

On the review step, check the values and select **Create**. The portal shows each step of the run and its log.

1. **Read the fabric names**: the portal reads the names of the fabrics you chose, for the descriptions.
2. **Check the request**: the portal repeats the checks before it writes anything. It checks the branch name and whether the branch exists, and the tenant name. If a check fails, the run stops with one message that lists every conflict, for example `Cannot create the request: branch "add-tenant-blue" already exists; choose another name, or tick "Reuse the branch if it exists"; tenant "blue" already exists.` Nothing is written to Infrahub.
3. **Create the branch**: the branch description names the portal user, for example `Requested by Guest through the portal: add tenant ACME-Corp.`
4. **Create the tenant**: an `EvpnTenant` with the VNI base, linked to the chosen fabrics.
5. **Run the hostvars generator**: the portal runs `generate-avd-device-hostvar` on the branch and waits for it to finish.
6. **Run the structured configuration generator**: the portal runs `generate-avd-device-structured-config` on the branch and waits for it to finish.
7. **Open the proposed change**: from the branch to the default branch, named `Add tenant: <tenant name>`. The description lists the VNI base, the fabric names and the portal user.

If a step fails after the branch exists, the run stops at that step and its message names what failed. The branch and the nodes already created stay in Infrahub, which does not roll them back. Inspect the branch in Infrahub, and delete it before you run the form again with the same tenant name.

## Read the result

When the run finishes, the portal shows a **View proposed change** link, which opens the proposed change in Infrahub, and a **Generators** list with one line for each generator:

- `<generator> finished successfully.`
- `<generator> failed (<state>). See <link>.`, where the link opens the generator task in Infrahub.
- `<generator> did not finish within 900 seconds; its result is unknown. See <link>.`

A failed or unfinished generator does not stop the run. The portal still opens the proposed change, so the reviewer can view what failed.

## Review and merge

A tenant on its own adds no device configuration, because it has no VRFs or VLANs yet. The updated AVD artifacts can be almost the same as before. The tenant is used once you add network segments to it with [Add a Network Segment](./add-network-segment.md).

In the proposed change, Infrahub shows `backstage-portal`, the portal's Infrahub account, as the author of the changes. Merge the proposed change to add the tenant to `main`.

## Choose a VNI base

If you have only one tenant, `20000` is enough.

For several tenants, give each one a range that does not overlap with the others:

| Tenant | Base | VNI range for VLANs 1 to 4094 |
|--------|------|-------------------------------|
| tenant-a | 20000 | 20001 to 24094 |
| tenant-b | 25000 | 25001 to 29094 |
| tenant-c | 30000 | 30001 to 34094 |

This avoids VNI collisions between tenants on the same fabric.

## If the portal is unavailable

In the Infrahub UI:

1. Create a branch.
2. Create an `EvpnTenant` node. Set `name` and `mac_vrf_vni_base`, and link it to the target fabrics.
3. Run **`generate-avd-device-hostvar`** and **`generate-avd-device-structured-config`** from **Actions → Generator definitions**.
4. Open a proposed change from the branch.

## Source

Form and steps: [`portal/templates/create-tenant.yaml`](https://github.com/opsmill/infrahub-arista-avd/blob/main/portal/templates/create-tenant.yaml).
