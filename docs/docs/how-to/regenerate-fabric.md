---
title: Regenerate a fabric
description: View a fabric's design, cabling, settings and tenants in the Backstage portal or the Streamlit Service Catalog, and run the fabric generator on a branch.
audience: user
sidebar_position: 4
---

# Regenerate a fabric

Both portals offer this workflow. Each one has a page for a fabric that shows its design, cabling, settings and EVPN tenants on the branch you choose, and a **Generate** button that runs the fabric generator on a new branch and opens a proposed change for review. Triggers then run the pod, rack, hostvars and structured configuration generators on that branch.

- In the Backstage portal, each fabric has its own page. Its **Generate** button opens the **Generate Fabric** form.
- In the Streamlit Service Catalog, the **Fabric Design** page shows the fabric you choose, and its **Regenerate fabric** section has the **Request regeneration** button.

The local stack runs both portals: the Backstage portal at `http://localhost:7007` and the Streamlit Service Catalog at `http://localhost:8501`. The [public sandbox](../public-sandbox.md) runs only the Streamlit Service Catalog.

Prerequisites:

- A running stack with seed data loaded, including `uv run invoke load` ([Quick Start](../quick-start.md)).

## In the Backstage portal

### Open the fabric page

On a local stack, open the Backstage portal at `http://localhost:7007`. The portal signs you in as a guest, so you do not enter Infrahub credentials. The public sandbox does not run the Backstage portal yet; use the [Streamlit Service Catalog](#in-the-streamlit-service-catalog) there.

The home page lists the fabrics on the chosen branch. Select a fabric name to open its page, at `/fabrics/<fabric name>`, for example `http://localhost:7007/fabrics/Fabric-L3LS-MultiPod-A`. **Fabrics** in the sidebar opens the same list.

### Choose the branch

The **Infrahub branch** selector in the sidebar sets the branch that the home page and the fabric pages read. The default branch is first in the list. The selector reads the branch list again each time you open it, so a branch that a request has just created is listed without reloading the page.

The fabric page states the branch it shows. If the fabric does not exist on that branch, the page states `No fabric named <fabric> on branch <branch>.`

### View the fabric

The top of the page shows the sizes from the fabric design: total devices, super-spines, spines, racks, L3 leaves, L2 leaves and MLAG pairs, and the number of MLAG domains of the fabric's devices.

The page has four tabs:

- **Design**: a diagram of the fabric, its pods, its racks and their L2 leaves. Use it to confirm the shape of the fabric before you generate it.
- **Cabling**: a diagram of the fabric's devices and servers in rows by role, with the links between them, and the number of devices, connections and links. Only the devices and servers of this fabric are shown. If there is no cabling on the branch, the tab states `No cabling on branch <branch>. Run the fabric generators first.`
- **Settings**: the underlay and overlay routing protocols, the virtual router MAC address, the P2P uplink MTU, the spanning-tree mode and the spanning-tree priorities.
- **EVPN tenants**: each tenant linked to the fabric, with its VNI base, its number of L2 VLANs, and its VRFs with their VNI and number of SVIs.

### Generate the fabric

1. Select **Generate** at the top of the fabric page. The portal opens the **Generate Fabric** form with these fields filled in:
   - **Fabric**: the fabric of the page. The list shows the fabrics on the default branch.
   - **Branch**: a suggested name, `generate-<fabric name>-<YYYYmmdd-HHMM>`, with the time in UTC. You can edit it. The form checks that it is a valid branch name, and that the branch does not exist unless you tick **Reuse the branch if it exists**.
2. Tick **Reuse the branch if it exists** only to run the generator on a branch that already exists. It is off by default.
3. On the review step, check the values and select **Create**. The review step shows the fabric by name.

You can also open the **Generate Fabric** form from the template list at `/create` and choose the fabric there.

The portal shows each step of the run and its log:

1. **Check the branch**: the portal checks the branch name, and that the branch does not exist unless you ticked **Reuse the branch if it exists**. If a check fails, the run stops with a message such as `Cannot create the request: branch "generate-fabric-l3ls-20261210-1405" already exists; choose another name, or tick "Reuse the branch if it exists".` Nothing is written to Infrahub.
2. **Create the branch**: the branch description names the portal user, for example `Requested by Guest through the portal: generate fabric Fabric-L3LS.`
3. **Run the fabric generator**: the portal runs `generate-fabric` for the chosen fabric on the branch and waits for it to finish.
4. **Open the proposed change**: from the branch to the default branch, named `Generate fabric: <fabric name>`. The description names the portal user.

### Read the result

When the run finishes, the portal shows a **View proposed change** link, which opens the proposed change in Infrahub, and a **Generators** list:

- The real result of `generate-fabric`:
  - `generate-fabric finished successfully.`
  - `generate-fabric failed (<state>). See <link>.`, where the link opens the generator task in Infrahub.
  - `generate-fabric did not finish within 900 seconds; its result is unknown. See <link>.`
- `Triggers now run the pod, rack, hostvars and structured configuration generators.`
- `Follow them in Infrahub under Actions, Tasks.`

A failed or unfinished generator does not stop the run. The portal still opens the proposed change, so the reviewer can view what failed.

The portal waits for `generate-fabric` only. The pod, rack, hostvars and structured configuration generators that triggers start after it can still be running when the proposed change opens. Follow them in Infrahub under **Actions → Tasks** before you review the artifacts.

## In the Streamlit Service Catalog

### Open the Fabric Design page

On a local stack, open the Service Catalog at `http://localhost:8501`. It uses the administrator token from `.env`, so it does not ask you to sign in. In the [public sandbox](../public-sandbox.md), open the [Service Catalog](https://portal-demo-arista-avd.opsmill.app) instead, and sign in with your visitor account. On **Home**, select **Explore fabric**, or select **Fabric Design** in the sidebar.

### Choose the branch and the fabric

Select **Viewing branch** in the sidebar and choose a **Fabric**. To inspect a proposed change, select its branch. To start a new regeneration, select the default branch, so that the Service Catalog can create a change branch from it.

### Fabric Design views

| View | What it shows |
|------|---------------|
| **Design topology** | The planned fabric hierarchy, including pods and racks. |
| **Cabling topology** | The physical links between devices. |
| **Fabric settings** | The underlay and overlay protocols, the MTU and the spanning-tree configuration. |
| **EVPN tenants** | The tenants linked to the fabric, with their VRFs, SVIs and L2 VLANs. |

### Generate the fabric from the Fabric Design page

1. Open **Regenerate fabric** and confirm the fabric name.
2. Keep or edit the **Change branch prefix**. The Service Catalog adds a unique suffix.
3. Select **Request regeneration**.

The Service Catalog creates the change branch, starts the fabric generator, and opens a proposed change. Infrahub then runs the rest of the generator chain on the branch: `generate-pod`, `generate-rack`, `generate-avd-device-hostvar` and `generate-avd-device-structured-config`. Check the task status before you review the generated output. When generation finishes, select **Review proposed change** to open it in Infrahub.

## Review the proposed change

In the proposed change, check:

- new or updated devices, if the fabric had no devices or if pods or racks were added since the last generation;
- updated cabling, if the cabling changed;
- updated AVD artifacts for every device and for the fabric.

Infrahub shows the account that made the changes as their author:

- For a request from the Backstage portal: `backstage-portal`, the Backstage portal's Infrahub account.
- For a request from the Streamlit Service Catalog: the administrator account on the local stack, or your visitor account in the public sandbox.

Review and merge as usual.

## When to regenerate a fabric

- After you edit IP pools, fabric settings, or device templates that the generators read.
- After a partial run in which some generators did not finish. Running the generators again is idempotent: existing devices and nodes are updated, not duplicated.
- After you upgrade the PyAVD version, if the structured configuration output has changed.

## View a fabric without regenerating it

You do not need to regenerate a fabric to view it. Choose a branch and a fabric, and switch between the tabs to answer questions such as:

- "Is `Fabric-L3LS-MultiPod-A` cabled the same way across pods?": **Cabling** in the Backstage portal, **Cabling topology** in the Service Catalog.
- "Which tenants are on `Fabric-L3LS-MultiPod-B`?": **EVPN tenants** in the Backstage portal, **EVPN tenants** in the Service Catalog.
- "What MTU is set for the P2P uplinks?": **Settings** in the Backstage portal, **Fabric settings** in the Service Catalog.

## If neither portal is available

You can run the generator chain in the Infrahub UI:

1. Create a branch.
2. Open **Actions → Generator definitions**.
3. Run **`generate-fabric`** and select the fabric.
4. Triggers start the pod, rack, hostvars and structured configuration generators.
5. Create a proposed change from the branch.

See [Provision Your First Fabric](../provision-first-fabric.md) for a step-by-step walkthrough of the same chain.

## Source

- Backstage portal fabric pages: [`portal/plugins/avd/`](https://github.com/opsmill/infrahub-arista-avd/tree/main/portal/plugins/avd).
- Backstage portal form and steps: [`portal/templates/generate-fabric.yaml`](https://github.com/opsmill/infrahub-arista-avd/blob/main/portal/templates/generate-fabric.yaml).
- Streamlit Service Catalog page: [`service_catalog/pages/4_Fabric_View.py`](https://github.com/opsmill/infrahub-arista-avd/blob/main/service_catalog/pages/4_Fabric_View.py).
