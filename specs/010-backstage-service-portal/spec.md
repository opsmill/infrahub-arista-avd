# Feature Specification: Add a Backstage portal next to the Streamlit service portal

> **Routing note.** The infrahub-speckit routing hook selected the schema template because no artifact
> keyword matched the request. This feature is expected to need no schema change: the portal reads and
> writes node kinds that already exist. If planning finds that a schema change is needed, the
> implementing agent MUST use the `infrahub-managing-schemas` skill for it.

**Feature Branch**: `010-backstage-service-portal`
**Created**: 2026-12-10
**Status**: Draft
**Input**: User description: "I want to use speckit to plan migrating the service portal to backstage and not using streamlit. using the infrahub-backstage repo"

## Schema Files

No new or changed schema files are expected. The portal uses these existing kinds from `schemas/`:

- `NetworkFabric`, `NetworkPod`, `LocationRack`, `DcimDevice` and `NetworkLink`, to display the fabric.
- `EvpnTenant`, `IpamVRF`, `IpamVLAN`, `IpamL2Domain` and `EvpnSvi`, to display and create tenants and network segments.
- `ComputePhysicalServer`, `TemplateComputePhysicalServer` and the `servers` group (`objects/common/00_groups.yml`), to add servers.
- `CoreProposedChange`, `CoreGeneratorDefinition` and branches, which Infrahub provides.

Any schema file added during implementation MUST start with:

```yaml
---
# yaml-language-server: $schema=https://schema.infrahub.app/infrahub/schema/latest.json
version: "1.0"
```

## Context

Sources for this section: the `service_catalog/` directory of this repository and the
[opsmill/infrahub-backstage](https://github.com/opsmill/infrahub-backstage) repository at commit `af4ebf5`.

Today, people without API or CLI access make day-2 changes to the fabric through a Streamlit
application in `service_catalog/` ([README.md](../../README.md), [docs/docs/home.md](../../docs/docs/home.md)).
The application has five pages: Dashboard, Add Network Segment, Add Server, Create Tenant and Fabric Design.
Each page that makes a change creates a branch, writes nodes on it, starts generators and opens a proposed change.

The `infrahub-backstage` repository provides Backstage plugins for Infrahub:

- Software template actions that create a branch, create or update a node, run a GraphQL request, run
  generators and wait for them, open a proposed change and wait for its checks.
- Form fields that list Infrahub nodes and branches.
- A homepage widget that lists open proposed changes.
- Catalog ingestion of Infrahub nodes, and a node-and-edge drawing component.

Since [release v0.1.0](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.1.0) on 2026-12-10,
its seven plugin packages are published to npm under the `@opsmill` scope. The repository does not provide
a Backstage application, a sign-in setup or a container image. It has no templates or pages for the kinds
this repository uses, and it is tested only against Infrahub 1.10.6, while this repository runs
Infrahub 1.12.5.

Since 2026-12-15, the portal uses [release v0.2.1](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.2.1)
of the plugin packages. The changes it brings, and which of them the portal uses, are in the 2026-12-15
clarification below and in [research R18](./research.md#r18-plugin-release-021).

## Clarifications

### Session 2026-12-10

- Q: Where does the Backstage application live and how does it get the plugins? → A: In this repository, with the infrahub-backstage plugins as git dependencies (FR-033).
- Q: How do users sign in? → A: Users sign in to the portal; the portal writes with one Infrahub service account and records the requester as the author (FR-020, FR-023).
- Q: What does the first release of the fabric view include? → A: Everything the Streamlit page has, including both diagrams and the "Generate" action (FR-012).

### Session 2026-12-10 (during planning)

- Q: How does the application get the plugins, now that infrahub-backstage published them to npm in release v0.1.0? → A: From npm, at pinned exact versions. This replaces the git dependency answer above (FR-033).
- Q: Where are the missing capabilities built (run a generator by name and wait, fail when no generator ran, check names before writing)? → A: As custom actions and form fields in this repository's Backstage application (FR-034).
- Q: How do public sandbox visitors sign in? → A: With the same guest sign-in as the local stack. This replaces the per-user sign-in in the sandbox, and Infrahub records the portal's service account as the author (FR-020, FR-023).

### Session 2026-12-14 (after the first pull request)

- Q: Is the Streamlit portal removed? → A: No. The Streamlit portal stays, and the Backstage portal runs next to it. This replaces the removal in FR-035, User Story 6 and SC-005. The public sandbox keeps serving the Streamlit portal (FR-032).

### Session 2026-12-15 (plugin release 0.2.1)

- Q: Which version of the `@opsmill/backstage-plugin-*` packages does the portal use? → A: Version 0.2.1, pinned exactly, in every package of the portal ([release v0.2.1](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.2.1), [changelog](https://github.com/opsmill/infrahub-backstage/blob/v0.2.1/CHANGELOG.md)). Version 0.2.0 was not published to npm; 0.2.1 is the first published version with the 0.2.0 changes. This replaces version 0.1.0 (FR-033).
- Q: Which plugin changes does the portal use? → A:
  - The plugin action `infrahub:proposedchange:create` opens every proposed change. It sends its mutation to the source branch, so the `backstage-portal` account needs no permission on the default branch ([#87](https://github.com/opsmill/infrahub-backstage/issues/87)). The custom action `avd:proposedchange:open` was removed, and `CoreProposedChangeCreate` was added to the allowed mutations.
  - Add Server creates the server with `infrahub:node:upsert` and `mode: create`, which sends `ComputePhysicalServerCreate` ([#89](https://github.com/opsmill/infrahub-backstage/issues/89)).
  - One `infrahub:node:assertabsent` step per name that must not exist yet runs before `avd:preflight:check` ([#89](https://github.com/opsmill/infrahub-backstage/issues/89)). Each step fails on its own, with the plugin's message, for example `infrahub:node:assertabsent: 1 EvpnTenant node matches name__value "blue" on branch main: blue`. `avd:preflight:check` lost its `checks` input. It checks only the branch name, whether the branch exists (unless the requester ticks "Reuse the branch if it exists"), and the `cidr` values.
  - Each `InfrahubNodePicker` that chooses one node stores `{ id, label }` (`type: object`, `storeLabel: true`) and reads the configured default branch (`defaultBranch: true`) ([#93](https://github.com/opsmill/infrahub-backstage/issues/93)). The review step shows the label. The templates send the `id` to Infrahub and write the `label` into the descriptions, so the `avd:nodes:labels` steps in Add Network Segment and Generate Fabric were removed. Create Tenant keeps `avd:nodes:labels` for its multi-select fabrics field, because `storeLabel` does not apply to a field with `type: array`.
  - The Add Server rack field is an `InfrahubNodePicker` that lists only compute racks (`filters: { rack_type__value: compute }`) and shows each rack with its pod (`labelTemplate: '{name.value} ({pod.node.name.value})'`). The custom field `AvdComputeRackPicker` was removed.
  - The Create Tenant fabrics field sets `minItems: 1` and is listed in `required` ([#92](https://github.com/opsmill/infrahub-backstage/issues/92)).
  - The cabling diagram is drawn with the plugin's `InfrahubGraph`, which places each device at a given `position`, with the `colour` of its row, and draws each connection with a `width` ([#96](https://github.com/opsmill/infrahub-backstage/issues/96)). The direct dependency on `@xyflow/react` was removed.
  - The sidebar branch selector lists the branches with `useInfrahubBranches` and reads the list again each time it opens ([#94](https://github.com/opsmill/infrahub-backstage/issues/94)). The form fields query Infrahub with `queryInfrahub` ([#95](https://github.com/opsmill/infrahub-backstage/issues/95)).
- Q: Which plugin changes does the portal not use, and why? → A:
  - `infrahub:generators:await` with `definition`, `requireTask` and `trigger: false` ([#88](https://github.com/opsmill/infrahub-backstage/issues/88)). It fails the step when a generator fails. Backstage does not continue a run after a failed step, so the proposed change would not open (User Story 1, scenario 3). The custom actions `avd:generator:run` and `avd:generator:await-trigger`, with `continueOnFailure`, stay. The user was asked and did not answer; keeping the custom actions was the default.
  - The `account` input of the write actions ([#90](https://github.com/opsmill/infrahub-backstage/issues/90)). The portal signs everyone in as `guest`, and no Infrahub account matches that user. The `backstage-portal` account would also need the `OVERRIDE_CONTEXT` permission.
  - `infrahub.requestTimeoutSeconds` ([#91](https://github.com/opsmill/infrahub-backstage/issues/91)). The portal keeps the default of 60 seconds per request.
  - The catalog ingestion features ([#13](https://github.com/opsmill/infrahub-backstage/issues/13), [#56](https://github.com/opsmill/infrahub-backstage/issues/56)). The portal does not ingest Infrahub nodes into the catalog.

## User Scenarios & Testing *(mandatory)*

The actors are:

- **Requester**: a member of the network or application team who has no API or CLI access and asks for a
  change to the fabric through the portal.
- **Reviewer**: a network engineer who reviews and merges the proposed change in Infrahub.
- **Maintainer**: an OpsMill engineer who runs the local stack, the public sandbox and CI.

### User Story 1 - Create an EVPN tenant from the portal (Priority: P1)

A requester opens the portal, chooses "Create Tenant", enters a tenant name and a MAC VRF VNI base, and
chooses one or more fabrics. The portal creates a branch, creates the tenant on it, runs the AVD
generators, opens a proposed change and shows a link to it.

**Why this priority**: Creating a tenant is the first step for every other service workflow, and it is the
smallest workflow that exercises the full request path: branch, node, generators, proposed change. If this
works, the other forms reuse the same path.

**Independent Test**: With the local stack running and at least one fabric loaded, submit the form and
confirm that a branch named after the tenant exists, the tenant exists only on that branch, the generators
ran on that branch, and the proposed change targets the default branch.

**Acceptance Scenarios**:

1. **Given** at least one fabric exists, **When** the requester submits a tenant name, a VNI base and one fabric, **Then** the portal shows a link to a proposed change whose branch contains the new tenant linked to that fabric.
2. **Given** no fabric exists, **When** the requester opens the form, **Then** the portal states that a fabric must exist first and does not allow submission.
3. **Given** the generators fail on the new branch, **When** the run finishes, **Then** the portal reports the failure and still shows the branch and the proposed change, so the reviewer can view what failed.

---

### User Story 2 - Add a network segment from the portal (Priority: P1)

A requester chooses "Add Network Segment", enters a segment name, a VLAN ID, a gateway address in CIDR
notation, an optional VRF name and VRF VNI, and chooses a tenant, an L2 domain and a target fabric. The
portal creates the VLAN, and when a VRF name is given, creates the VRF and the SVI, runs the AVD generators
and opens a proposed change.

**Why this priority**: Adding a segment is the most frequent day-2 request in the
[how-to guides](../../docs/docs/how-to/add-network-segment.md).

**Independent Test**: Submit the form once with a VRF name and once without, and confirm which nodes exist
on each branch.

**Acceptance Scenarios**:

1. **Given** a tenant, an L2 domain and a fabric exist, **When** the requester submits all fields including a VRF name, **Then** the branch contains a VLAN, a VRF linked to the tenant, and an SVI linked to both, and the portal shows the proposed change link.
2. **Given** the requester leaves the VRF name empty, **When** the form is submitted, **Then** only the VLAN is created and the portal states that the SVI needs a VRF assigned later.
3. **Given** the requester enters a gateway that is not a valid address in CIDR notation, or a VLAN ID outside 1 to 4094, **When** the form is submitted, **Then** the portal rejects the input before creating a branch.

---

### User Story 3 - Add a server to a compute rack (Priority: P2)

A requester chooses "Add Server", enters a server name, chooses a compute rack (shown with its pod) and a
server template. The portal creates the server on a new branch as a member of the `servers` group, waits
for the server cabling generator that the trigger starts, opens a proposed change, and shows links to the
server and the proposed change.

**Why this priority**: The workflow depends on a trigger rather than a direct generator run, so it is the
second request path to prove after stories 1 and 2.

**Independent Test**: Submit the form and confirm the server exists on the branch with status
"provisioning", belongs to the `servers` group, and has cabling created by the server cabling generator.

**Acceptance Scenarios**:

1. **Given** a compute rack and a server template exist, **When** the requester submits the form, **Then** the server is created from the template in that rack and the portal reports completion only after the cabling generator has finished.
2. **Given** no compute rack or no server template exists, **When** the requester opens the form, **Then** the portal states which one is missing and does not allow submission.

---

### User Story 4 - View the state of the fabrics (Priority: P2)

A requester or reviewer opens the portal home page and chooses a branch. The page shows the fabrics, the
EVPN tenants with their VNI base and fabrics, the VRFs with their VNI and tenant, the device counts by role,
and the open proposed changes. Each fabric links to its page in the Infrahub web interface.

**Why this priority**: People check the current state before requesting a change, but the forms work
without this page.

**Independent Test**: Load a fabric with the sample data and compare the counts and lists on the page with
the same data in the Infrahub web interface, on `main` and on a second branch.

**Acceptance Scenarios**:

1. **Given** fabrics, tenants and devices exist, **When** the user opens the home page, **Then** the lists and counts match Infrahub for the chosen branch.
2. **Given** a workflow created a branch in the same session, **When** the user opens the branch list, **Then** that branch is listed without signing out or reloading the application.

---

### User Story 5 - View a fabric's design and cabling, and regenerate it (Priority: P3)

A requester or reviewer chooses a fabric and a branch. The portal shows the fabric settings (underlay and
overlay protocols, virtual router MAC, uplink MTU, spanning-tree mode and priorities), the design quantities
per pod and rack, the EVPN tenants and VRFs on the fabric, a design diagram (fabric, pods, racks) and a
cabling diagram (devices in rows by role, with links between them). A "Generate" action runs the fabric
generator on a new branch and opens a proposed change.

**Why this priority**: The diagrams are the largest piece of new work, and the infrahub-backstage
repository removed its own topology pages in commit `8a4df0a`. The workflows in stories 1 to 3 do not need
them.

**Independent Test**: For each sample fabric, compare the device and link counts on the cabling diagram
with Infrahub, and run "Generate" to confirm that a branch and a proposed change are created.

**Acceptance Scenarios**:

1. **Given** a fabric with pods, racks and devices, **When** the user opens its view, **Then** the design and cabling diagrams show every pod, rack, device and link of that fabric only.
2. **Given** the user runs "Generate" with a branch name, **When** the run finishes, **Then** the portal reports the real result of the fabric generator and links to the proposed change.

---

### User Story 6 - Run and ship the Backstage portal next to Streamlit (Priority: P1)

A maintainer starts the local stack with `uv run invoke start` and finds the Backstage portal next to
the Streamlit application. CI builds, smoke-tests and publishes the portal image in addition to the
Streamlit image. The public sandbox keeps serving the Streamlit portal.

**Why this priority**: Without this, the Backstage portal cannot be run or shipped.

**Independent Test**: Start the stack, open both portals, and run the CI image jobs.

**Acceptance Scenarios**:

1. **Given** a fresh clone, **When** the maintainer runs the documented start command, **Then** the portal is reachable at a documented address with no manual setup beyond the existing `init-secrets` step.
2. **Given** the change is merged, **When** the maintainer starts the stack, **Then** the Streamlit portal is still reachable at http://localhost:8501.

---

### Edge Cases

- A branch with the generated name already exists. Today the portal reuses it silently; the new portal MUST tell the requester and let them choose another name or confirm the reuse.
- A requester enters a name with characters that are not valid in a branch name. The portal MUST derive a valid branch name or reject the input before writing anything.
- The tenant, VLAN, VRF or server name already exists on the default branch. The portal MUST report the conflict instead of creating a duplicate.
- Generators do not finish within the wait limit. The portal MUST report that the result is unknown and link to the proposed change, not report success.
- A step fails after the branch was created, for example the SVI create fails after the VLAN was created. The portal MUST report which step failed and leave the branch for the reviewer to inspect or delete. Infrahub does not roll back the earlier steps.
- Infrahub is unreachable when a form loads. The portal MUST show that it cannot reach Infrahub rather than empty dropdowns.
- A fabric has no devices yet. The home page and fabric view MUST say that the fabric generators have not run.
- The infrahub-backstage plugins are tested on Infrahub 1.10.6. Behaviour differences on 1.12.5 are not known until tested.

## Requirements *(mandatory)*

### Functional Requirements

#### Request workflows

- **FR-001**: The portal MUST offer the Create Tenant, Add Network Segment and Add Server workflows with the fields, defaults and limits listed in User Stories 1 to 3.
- **FR-002**: Every workflow that changes data MUST create a new branch, write only to that branch, and open a proposed change from that branch to the default branch. The default branch MUST come from configuration, not be fixed to `main`.
- **FR-003**: Dropdown options MUST come from live Infrahub data on the default branch at the time the form opens: tenants, fabrics, L2 domains, compute racks (shown with their pod) and server templates.
- **FR-004**: The portal MUST validate input before creating a branch: required fields, VLAN ID range 1 to 4094, VNI ranges, gateway address in CIDR notation, and names that already exist.
- **FR-005**: The portal MUST wait for the generators it starts, or that a trigger starts, and report their real result. It MUST NOT report success when a generator failed or did not finish.
- **FR-006**: After each workflow, the portal MUST show links to the proposed change and, for Add Server, to the server in the Infrahub web interface.
- **FR-007**: The proposed change description MUST name the requester and summarise the request, including the target fabric chosen in Add Network Segment.

#### Visibility pages

- **FR-010**: The portal MUST provide a home page with the content listed in User Story 4, for a branch the user chooses.
- **FR-011**: The branch list MUST include branches created after the user opened the portal.
- **FR-012**: The first release MUST provide a fabric view with everything listed in User Story 5: the settings, design quantities, tenants, the design diagram, the cabling diagram and the "Generate" action. Because infrahub-backstage provides no topology pages, these pages and diagrams are built in this repository's Backstage application.
- **FR-013**: Every fabric, server and proposed change shown MUST link to its page in the Infrahub web interface, using a configurable external address.

#### Sign-in and permissions

- **FR-020**: The local stack and the public sandbox MUST use a guest sign-in. Users no longer enter Infrahub credentials in the portal.
- **FR-021**: The account the browser uses to read Infrahub MUST NOT be able to write, because the portal forwards any request it receives to Infrahub.
- **FR-022**: Writes MUST be limited to the mutations the workflows need, and MUST NOT be able to change the default branch.
- **FR-023**: The portal MUST write to Infrahub with one service account, which Infrahub records as the author of each change. The branch description and the proposed change description MUST name the signed-in portal user.

#### Packaging and deployment

- **FR-030**: The portal MUST run as a service in the local Docker Compose stack, start after Infrahub is healthy, and be configured through environment variables set by the existing invoke tasks.
- **FR-031**: CI MUST build, smoke-test and publish a portal image in addition to the Streamlit image.
- **FR-032**: The public sandbox MUST keep serving the Streamlit portal. Serving the Backstage portal there is deferred until the way the sandbox passes the portal's Infrahub token is decided.
- **FR-033**: The Backstage application, its software templates and its AVD-specific pages MUST live in this repository. The application MUST depend on the infrahub-backstage plugins as published npm packages at pinned exact versions, not on copies of their code.
- **FR-034**: Capabilities the plugins do not provide, or provide in a way the workflows cannot use, MUST be built as custom actions and form fields in this repository's Backstage application: running a generator by name and waiting for it without stopping the run when the generator fails, failing when an expected generator did not run, checking names in the form, and checking branch names and gateway addresses before anything is written. Since plugin release 0.2.1, the templates check names that must not exist yet with the plugin action `infrahub:node:assertabsent` (Session 2026-12-15).
- **FR-035**: The change MUST keep the Streamlit application, its Dockerfile, its Python dependencies, its tests and its CI steps unchanged, and the documents MUST describe both portals.
- **FR-036**: The how-to guides for adding a segment, adding a server, creating a tenant and regenerating a fabric MUST describe the workflow in both portals.
- **FR-037**: The change MUST include a changelog fragment of type `added`.

#### Schema

- **FR-040**: The migration MUST NOT require changes to existing schema nodes, generators, triggers or object data. If a workflow needs one, the change MUST follow the schema-first workflow in [AGENTS.md](../../AGENTS.md).

### Key Entities

- **Portal request**: one run of a workflow. It has a requester, a workflow type, the form values, a branch, the generator results and a proposed change. It is not stored outside Infrahub.
- **EvpnTenant**: created by Create Tenant. It has a name and a MAC VRF VNI base, and is linked to one or more fabrics.
- **IpamVLAN, IpamVRF and EvpnSvi**: created by Add Network Segment. The VLAN belongs to an L2 domain; the VRF belongs to a tenant; the SVI links the VRF and the VLAN and holds the gateway address.
- **ComputePhysicalServer**: created by Add Server from a server template, in a compute rack, as a member of the `servers` group.
- **NetworkFabric**: displayed by the home page and the fabric view, with its pods, racks, devices and links.
- **CoreProposedChange**: opened by every workflow for review.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All five Streamlit pages have an equivalent in the new portal, or a documented decision to drop them.
- **SC-002**: A requester completes Create Tenant, Add Network Segment and Add Server, each from opening the form to seeing the proposed change link, in under 5 minutes on the local stack with one sample fabric loaded.
- **SC-003**: In every test run, the result the portal reports for generators matches the result recorded in Infrahub.
- **SC-004**: Invalid input is rejected before a branch is created in 100% of the edge cases listed above.
- **SC-005**: Both portals start with `uv run invoke start`, and the CI image job smoke-tests both images.
- **SC-006**: A maintainer starts the stack and reaches the portal using only the commands in the quick-start guide.

## Assumptions

- The workflows keep the same scope as today. New workflows, such as the `ServiceAppAccess` request referenced in infrahub-backstage code comments, are out of scope.
- The new portal fixes the known Streamlit defects as part of reaching the same scope: success messages before generators finish, the fixed 60 second wait in Add Server, the default branch fixed to `main`, and branch lists that do not refresh.
- The Streamlit portal stays. Both portals run side by side, and the Streamlit portal keeps its current behaviour and defects.
- The Semaphore project named "Service Catalog" is not part of this migration.
- The infrahub-backstage plugins work with Infrahub 1.12.5 or can be fixed in that repository.

## Dependencies

- [opsmill/infrahub-backstage](https://github.com/opsmill/infrahub-backstage) plugins, published to npm. The portal uses version 0.2.1 ([release v0.2.1](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.2.1)), and used 0.1.0 ([release v0.1.0](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.1.0)) before 2026-12-15.
- The portal's Infrahub service account and its API token. Infrahub generates token values, so they cannot be set in advance. How the public sandbox passes a generated token to the portal is not known.
- The node picker in infrahub-backstage accepts fixed filters, such as compute racks only. In version 0.1.0 it showed only the display label, so the portal had its own rack field. Since version 0.2.0, the picker builds each label from the node's fields with `labelTemplate` ([#93](https://github.com/opsmill/infrahub-backstage/issues/93)), and the Add Server rack field uses it to show each rack with its pod.
- Backstage requires Node 24 or 26 and Yarn 4, which this repository's CI does not install today.
