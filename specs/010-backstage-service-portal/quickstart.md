# Quickstart: check the Backstage portal end to end

This guide proves that the feature works on the local stack. It refers to the
[contracts](./contracts/) and the [data model](./data-model.md) rather than repeating them.

## Prerequisites

- Docker with Compose, and `uv`. The repository's `.python-version` pins Python 3.14.7. Where uv cannot
  download it, set `UV_PYTHON` to another 3.14 release.
- Node 24 and Yarn 4 (through Corepack). You only need them to run the portal's own checks outside Docker.
- A clean clone of this repository on the feature branch.

## 1. Start the stack and load the design

```bash
uv run invoke init-secrets
uv run invoke start
uv run invoke load            # also loads portal_permissions.yml and runs init-portal-account
```

Expected:

- `.env` contains `PORTAL_INFRAHUB_PASSWORD` and `PORTAL_INFRAHUB_TOKEN`.
- `docker compose ps` lists `portal` as healthy and has no `service-catalog` service.
- `http://localhost:7007` opens the portal home page without asking for credentials. You are signed in as
  guest.

## 2. Check the service account's permissions

Use `PORTAL_INFRAHUB_TOKEN`:

- `EvpnTenantCreate` sent to `main` is refused.
- `BranchCreate` succeeds.
- `EvpnTenantCreate` sent to the new branch succeeds.
- `CoreProposedChangeCreate` sent to that branch succeeds.

Delete the branch afterwards. This checks FR-022 and the permissions in
[data-model.md](./data-model.md#infrahub-accounts-and-permissions).

## 3. Run each workflow (User Stories 1 to 3, 5)

| Run | Expected result |
|---|---|
| Create Tenant `blue`, VNI base 30000, one fabric | Branch `add-tenant-blue` with the tenant. Two generator results, each `success`. A proposed change link that opens in Infrahub |
| Create Tenant `blue` again | Rejected in the form. When the form is skipped through the API, rejected by the `free-name` step (`infrahub:node:assertabsent`) before a branch exists, with the message `infrahub:node:assertabsent: 1 EvpnTenant node matches name__value "blue" on branch main: blue` |
| Add Network Segment with a VRF name | VLAN, VRF and SVI on `add-segment-<name>`. Generator results. Proposed change |
| Add Network Segment without a VRF name | VLAN only, with the note that the SVI needs a VRF |
| Add Network Segment with gateway `10.0.0.300/24` or VLAN 5000 | Rejected before a branch is created |
| Add Server in a compute rack | The rack field lists only compute racks, each as `<rack> (<pod>)`, and the review step shows the rack and template names. Server with status `provisioning`, in the group `servers`, with cabling. The run waits for `generate-server-cabling` and shows its real result. Links to the server and the proposed change |
| Generate from a fabric's page | Form filled in with the fabric and a suggested branch. Result of `generate-fabric`. Proposed change |
| A name with spaces and capitals, for example `Blue Prod` | Branch `add-tenant-blue-prod` |

For each run, open the proposed change and check:

- that it targets the default branch;
- that the description names the requester and the request;
- that Infrahub shows `backstage-portal` as the author.

## 4. Check the visibility pages (User Stories 4 and 5)

- On the home page, choose `main`, then a branch created in step 3, without reloading. The branch is in the
  list. The counts and tables match the same data in Infrahub.
- On `/fabrics/<fabric>`, compare the number of devices and links in the cabling diagram with Infrahub. Only
  that fabric's devices and servers are shown.

## 5. Check failure reporting

- Stop the task worker (`docker compose stop task-worker`) and run Create Tenant. The run reports that the
  generator result is unknown after the time limit, and still opens the proposed change.
- Stop `infrahub-server` and open a form. The form states that Infrahub cannot be reached.

## 6. Run the automated checks

```bash
cd portal && yarn install --immutable && yarn tsc && yarn backstage-cli repo lint && yarn backstage-cli repo test
cd .. && uv run invoke lint && uv run pytest tests/unit
bash scripts/smoke_images.sh <infrahub image> <portal image>   # includes the template dry runs
```

Then run the integration suite with `$infrahub-run-integration-tests`. It includes the portal workflow test.

## 7. Check that both portals run (User Story 6)

```bash
curl -fsS http://localhost:8501/_stcore/health   # Streamlit portal; expected: ok
curl -fsS http://localhost:7007/.backstage/health/v1/readiness   # Backstage portal
```
