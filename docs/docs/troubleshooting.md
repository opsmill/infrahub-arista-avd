---
title: Common issues
description: Diagnose and fix the most frequent failures — stack health, generator order, seed data, artifacts.
audience: user
sidebar_position: 6
# Every issue below repeats the same Symptoms/Diagnose/Fix subheadings, so
# listing them would fill the page TOC with duplicates. Keep it at the issue
# level.
toc_max_heading_level: 2
---

# Common issues

The failure modes below are the ones you'll hit most often. If your problem isn't here, the [developer guide](./developer-guide/index.md) has deeper debugging material for contributors.

## Stack is not healthy

### Symptoms

- `http://localhost:8000` doesn't respond.
- `uv run invoke load` fails with connection errors.
- The Backstage portal at `http://localhost:7007` loads, but its pages show messages such as `Could not read the fabrics from Infrahub`, or its forms show errors that start with `Cannot reach Infrahub`.
- The Streamlit Service Catalog at `http://localhost:8501` loads but shows `Unable to fetch data from Infrahub`.

### Diagnose

```bash
docker compose -f docker-compose.yml -f docker-compose.override.yml ps
```

Look for any service that is **not** `healthy` or `running`. The usual culprits are:

- **Neo4j** — first-time startup takes 30–60 seconds. Re-check after a minute.
- **PostgreSQL** — check the volume mount has write permission (`ls -l` on the docker volume location).
- **RabbitMQ / Redis** — restart with `uv run invoke restart --component=<service-name>`.

Check logs for a failing service:

```bash
docker compose -f docker-compose.yml -f docker-compose.override.yml logs --tail 100 <service-name>
```

### Fix

If restarting doesn't help, tear down and rebuild:

```bash
uv run invoke destroy          # removes all volumes — your data is wiped
uv run invoke start
uv run invoke load
```

:::warning
`invoke destroy` removes all volumes, including your graph database. Use this only if you're okay losing local data.
:::

## Generators ran out of order

### Symptoms

- `generate-fabric` finishes but no pod, rack, or device tasks appear afterwards.
- A leaf device is created but has no BGP ASN, node ID, or IP address.
- Hostvars generation fails with `parent not found`.

### Cause

Triggers connect the generators into a chain: `generate-fabric` → `generate-pod` → `generate-rack` → `generate-avd-device-hostvar` → `generate-avd-device-structured-config`. If triggers didn't load — the last step of `invoke load` — the chain is broken.

### Diagnose

In the Infrahub UI, open **Governance → Triggers**. You should see trigger entries covering each generator.

If the Triggers page is empty, the trigger load step didn't run.

### Fix

Re-run the trigger load step:

```bash
uv run invoke load
```

This is idempotent and re-registers triggers.

If the generators already ran out of order and left partial data, the cleanest fix is to discard the branch (Infrahub UI → Branches → your branch → Delete) and re-run from a fresh branch.

## Missing seed data

### Symptoms

- Running the fabric generator returns an error about missing IP pools, ASN pools, or device templates.
- The fabrics list is empty.
- Manufacturer or device-type lookups fail.

### Diagnose

Open the Infrahub UI and check each of these lists is populated:

| Menu | Expected |
|------|----------|
| Devices → Types & Models → Manufacturers | Arista |
| Devices → Types & Models → Device Types | Arista models (7050-CX3, etc.) |
| Fabric Design → Fabrics | The fabrics selected with `INFRAHUB_SEED_FABRICS` |
| IPAM → Prefixes | supernet and per-fabric pools |

With `INFRAHUB_SEED_FABRICS=none`, Common loads without fabrics. Otherwise, missing selected fabrics
can indicate a failed seed load; check [the selection](./quick-start.md#choose-the-seed-fabrics).

### Fix

Re-run seed data load. From the repository root:

```bash
uv run invoke load
```

This re-loads schemas, menus, objects, repository, and triggers. It is idempotent — existing objects are upserted, not duplicated.

If `invoke load` fails on the `infrahubctl object load` step, the most common cause is Infrahub not being ready yet. Wait 10–20 seconds and re-run.

## "No structured config available" when viewing an artifact

### Symptoms

- The device's **AVD EOS Configuration** artifact opens but shows "No structured config available" or similar.
- The device has hostvars (you can see `AvdHostvarFile` listed for it) but no `AvdStructuredConfigFile`.

### Cause

The structured-config generator (Phase 2 of the AVD pipeline) runs per fabric, not per device. It reads all device hostvars and generates structured configs for all devices at once. If that generator hasn't run, or ran before the hostvars for this device were ready, the structured config is missing.

### Fix

Re-run the structured-config generator for the fabric:

1. In the Infrahub UI, on the correct branch, open **Actions → Generator definitions**.
2. Click **`generate-avd-device-structured-config`**.
3. Click **Run** and select the fabric (for example, `Fabric-L3LS-MultiPod-A`).

Once the task completes, the artifact renders on the next open.

Alternatively, in the artifact preview panel, click **Regenerate**.

## The ANTA catalog artifact contains only a comment

### Symptoms

The **AVD ANTA Catalog** artifact renders successfully but holds a single line:

```text
# ANTA disabled for fabric Fabric-L3LS-MultiPod-A
```

### Cause

Catalog generation is opt-in per fabric. The transform checks `NetworkFabric.anta_enabled` and
returns a marker comment rather than failing, so the artifact always renders and states why it is
empty.

### Fix

Set `anta_enabled` on the fabric — on a branch, as with any data change — and open or rerun the
proposed change. The proposed-change pipeline refreshes the fabric's device catalogs. Use
the artifact panel's **Regenerate** action only when you need an immediate per-device spot-check.
Two other markers point elsewhere:

| Marker | Meaning |
|--------|---------|
| `# No structured config for <device>` | The structured-config generator hasn't produced a config for that device — see the section above |
| `# ANTA catalog: no fabric for <device>` | The device has no pod, or its pod has no parent fabric |

## CloudVision validation is skipped or fails

### Symptoms

- The `cv-config-validation` check reports an informational skip on a proposed change.
- The check fails with a CloudVision connection or authentication error.

### Diagnose and fix

| What you see | Cause | Fix |
|---|---|---|
| Check skips everything | The fabric has `cloudvision_managed` set to `false` | Set it on the fabric; unmanaged fabrics skip credentials, serial, inventory, and workspace checks by design |
| Connection or auth failure | `CLOUDVISION_SERVERS` / `CLOUDVISION_TOKEN` not reaching the task worker | `docker-compose.override.yml` forwards them from your shell (or a `.env` file) into the Infrahub containers, so set them and re-run `uv run invoke start` — `restart` reuses the existing containers and their old environment |
| "device has no serial number" or an inventory error | A confirmed device in the fabric is missing a serial, or isn't in CloudVision inventory | Fix the device data, or remove it from the fabric before validating |
| Informational skip, workspace never created | No device in the fabric has a generated structured config yet | Run the structured-config generator first |

See [CloudVision Validation](./cloudvision.md) for the full behaviour and
[Checks](./developer-guide/checks.md) for how to run the check directly.

## Backstage portal is down but Infrahub is up

### Symptoms

- `http://localhost:8000` works.
- `http://localhost:7007` returns connection refused or a blank page.
- `docker compose ps` does not list the `portal` service as `healthy`.

### Diagnose

The `portal` service starts only after `infrahub-server` is healthy. Its health check requests the
Backstage portal's readiness endpoint, which you can also request yourself:

```bash
curl -i http://localhost:7007/.backstage/health/v1/readiness
docker compose -f docker-compose.yml -f docker-compose.override.yml logs --tail 100 portal
```

A ready portal answers with HTTP 200.

### Fix

Restart the Backstage portal container:

```bash
uv run invoke restart --component=portal
```

`--component` takes a Compose service name. List the service names with:

```bash
docker compose -f docker-compose.yml -f docker-compose.override.yml config --services
```

While the Backstage portal is down, you can run the same workflows in the Streamlit Service Catalog
at `http://localhost:8501`, or in the Infrahub UI as described in
[Neither portal is available](#neither-portal-is-available).

## Streamlit Service Catalog is down but Infrahub is up

### Symptoms

- `http://localhost:8000` works.
- `http://localhost:8501` returns connection refused or a blank page.

### Fix

Restart the Streamlit Service Catalog container:

```bash
uv run invoke restart --component=service-catalog
```

The Compose service is named `service-catalog`; `--component` takes a Compose service name, which
you can list with:

```bash
docker compose -f docker-compose.yml -f docker-compose.override.yml config --services
```

While the Service Catalog is down, you can run the same workflows in the Backstage portal at
`http://localhost:7007`, or in the Infrahub UI as described in
[Neither portal is available](#neither-portal-is-available).

## Neither portal is available

If neither the Backstage portal nor the Streamlit Service Catalog is available and you need to
complete a workflow, make the change in the Infrahub UI. Each how-to guide has a section that lists
the steps:

- [Add a network segment](./how-to/add-network-segment.md#if-neither-portal-is-available)
- [Add a server](./how-to/add-server.md#if-neither-portal-is-available)
- [Create a tenant](./how-to/create-tenant.md#if-neither-portal-is-available)
- [Regenerate a fabric](./how-to/regenerate-fabric.md#if-neither-portal-is-available)

## Backstage portal pages fail with HTTP 401

### Symptoms

- The Backstage portal's pages show errors, and the browser's developer tools list HTTP 401 responses from `/api/catalog`, `/api/permission` or `/api/proxy`.
- The response body reads `Missing credentials`.

### Cause

A browser that earlier used Backstage's standard guest sign-in page can hold the `enableLegacyGuestToken` setting. That page offers a "legacy guest token" when a sign-in fails once, for example while the portal restarts, and the legacy identity sends no credentials. The portal now signs visitors in through its backend only and removes that setting when a page loads.

### Fix

Reload the portal. If the errors stay, remove `enableLegacyGuestToken` from the site's local storage in the browser's developer tools, or open the portal in a private window.

## Backstage portal request fails

### Symptoms

A run of a Backstage portal form stops with an error, or its result lists a generator that failed, did not
start or did not finish.

### Diagnose and fix

Open the failed step's log on the run page in the portal. It shows the error that Infrahub returned.

| What you see | Cause | Fix |
|---|---|---|
| ``The portal has no Infrahub token. Run `uv run invoke load` in the repository, which creates the backstage-portal account and its token.`` | `PORTAL_INFRAHUB_TOKEN` is empty, or the `portal` container started before the token was written to `.env` | Run `uv run invoke load`. If the rest of `load` has already run, `uv run invoke init-portal-account` is enough. Both recreate the `portal` container so that it reads the token |
| `Could not check whether branch "<branch>" exists.` after `uv run invoke destroy` | `.env` still holds the token of the removed Infrahub instance, and `init-portal-account` keeps a token that is already set | Remove the value of `PORTAL_INFRAHUB_TOKEN` from `.env`, then run `uv run invoke init-portal-account` |
| `Cannot create the request: ...` | A check before the first write found a conflict: the branch exists, a name or VLAN ID is already used on the default branch, or the gateway is not valid. Nothing was written | Change the values the message lists, or tick **Reuse the branch if it exists** to write to the existing branch |
| `generate-server-cabling did not start within 120 seconds; its result is unknown.` | No server cabling generator run started for the new server on the branch. The trigger that starts it is loaded from `triggers.yml` | Check **Actions → Tasks** in Infrahub and that the `task-worker` service is healthy. Run `uv run invoke load` if the triggers are missing. The portal still opened the proposed change, so the reviewer can view the missing cabling |
| `Infrahub did not answer POST /graphql/main within 60s` in the **Create the branch** step | Infrahub creates branches through its task workers, and none is running | Check that the `task-worker` service is running. Infrahub may still create the branch once a worker starts: delete it, or tick **Reuse the branch if it exists** and run the form again |
| `<generator> did not finish within 900 seconds; its result is unknown.` | The generator task is still running, or no task worker is running it | Follow the task link in the message. The portal still opened the proposed change |
| `<generator> failed (<state>).` | The generator task failed | Follow the task link in the message and read the task log. The portal still opened the proposed change |

## Generators take longer than expected

Normal durations on a typical laptop:

| Generator | Target | Duration |
|-----------|--------|----------|
| `generate-fabric` | one fabric | 10–30 s |
| `generate-pod` | one pod | 10–20 s |
| `generate-rack` | one rack | 10–20 s |
| `generate-avd-device-hostvar` | one device | 20–45 s |
| `generate-avd-device-structured-config` | one fabric | 1–3 min for a small fabric; longer for many devices |

If a task has been in **Running** state for more than 10 minutes, check the task's log in **Actions → Tasks → [task]** and look for errors. Most long-running tasks are waiting on a missing dependency (an IP pool, a parent object). The log names the missing item.

## Starting over {#starting-over-completely}

```bash
uv run invoke destroy     # wipes everything
uv run invoke build
uv run invoke start
uv run invoke load
```

This is the nuclear option — rebuild the image, restart the stack with empty volumes, and reload everything.
