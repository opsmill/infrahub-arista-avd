# Research: Add a Backstage portal next to the Streamlit service portal

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-12-10

This file records the decisions taken during planning, the evidence behind them and the alternatives
that were rejected. Evidence comes from:

- this repository at commit `698e522`;
- [opsmill/infrahub-backstage](https://github.com/opsmill/infrahub-backstage) at commit `7362ebd`
  ([release v0.1.0](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.1.0)); the plugin source
  is unchanged since commit `af4ebf5`, where it was read in detail;
- for R18, the [infrahub-backstage changelog at v0.2.1](https://github.com/opsmill/infrahub-backstage/blob/v0.2.1/CHANGELOG.md)
  and the issues it links;
- a local Infrahub 1.12.5 stack, checked by GraphQL introspection and by test writes on a throwaway branch
  that was deleted afterwards;
- a throwaway Backstage 1.57 application built under `/tmp`, outside both repositories;
- Backstage documentation, linked where it is used.

The user took four of these decisions during planning. Each one is marked "user decision".

## R1. Where the plugins come from

**Decision** (user decision): depend on the seven `@opsmill/backstage-plugin-*` packages from npm at the
exact version `0.1.0`, without a range. Since 2026-12-15, the exact version is `0.2.1` (R18).

**Rationale**:

- All seven packages are published at `0.1.0`. Their `main` field points to built `dist/` files, and they
  depend on each other at exact versions. For example, the scaffolder backend module depends on
  `@opsmill/backstage-plugin-infrahub-node@0.1.0` and `@opsmill/backstage-plugin-infrahub-common@0.1.0`.
- `infrahub-backstage` is versioned as one unit, with one version for every package (commit `e6949d0`), so
  every package is pinned to the same version.
- This repository is public. A dependency on the private `infrahub-backstage` git repository would have
  stopped public users and pull requests from forks from building the portal.

**Alternatives considered**:

- A pnpm git dependency with a sub-path. Rejected: it installs the TypeScript sources without building them,
  and Node cannot load them (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`).
- A Yarn git dependency with `#workspace=`. Rejected: it does not build `dist/`.
- A git submodule. It worked in testing, but needs read access to a private repository. Not needed now that
  the packages are published.

## R2. Package manager and repository layout

**Decision** (user decision): the portal uses Yarn 4, the package manager Backstage supports, with its own
`yarn.lock` under `portal/`. The documentation site keeps pnpm. The constitution is amended to allow this.

**Rationale**:

- Backstage 1.57 supports only Yarn. Several commands call `yarn` directly or read `yarn.lock`:
  `create-app`, `versions:bump`, the backend bundle step (`createDistWorkspace`) and `package bundle`.
  [BEP 0016](https://github.com/backstage/backstage/blob/master/beps/0016-pnpm-support/README.md) plans pnpm
  support, but the pull requests that implement it are not merged.
- With pnpm, the throwaway application built and ran, but only with an empty `yarn.lock` created during the
  backend build, a `workspaces` field copied into `package.json`, `nodeLinker: hoisted`, and no
  `versions:bump`.

**Consequences**:

- The constitution's "Package manager" rule ("npm and yarn MUST NOT be used, and only one JavaScript
  lockfile may exist") changes. See the constitution amendment in [plan.md](./plan.md#constitution-check).
- The portal needs Node 24 or later. Backstage 1.57 refuses to run on Node 22, and the
  `infrahub-backstage` packages declare `^24.15.0 || ^26.13.0`. The repository's `.node-version` (22) stays
  for the documentation site; the portal gets its own `portal/.node-version` (24).

**Alternatives considered**:

- pnpm in a single workspace shared with `docs/`. It works, but depends on experimental workarounds, and
  `docs/` would then install about 3,000 Backstage packages unless every install is filtered.

## R3. Backstage version and frontend system

**Decision**: Backstage 1.57.x (`backstage.json` `1.57.3`, the same as `infrahub-backstage`), with the
new frontend system (`createApp` with feature discovery) and the new backend system.

**Rationale**: the `0.1.0` packages are built and tested against Backstage 1.57.3. In 1.57,
`NavItemBlueprint` no longer exists (it was removed in
[1.51](https://backstage.io/docs/next/releases/v1.51.0-changelog)). A page gets its sidebar entry from the
`title` and `icon` parameters of `PageBlueprint`.

## R4. Infrahub 1.12.5 compatibility of the plugins

**Decision**: use the plugins on Infrahub 1.12.5, with the workarounds listed below.

**Evidence**: every GraphQL operation and REST path the plugins send was validated against the 1.12.5
schema by introspection, and the read queries were run live. All exist with the same arguments and fields:

- `BranchCreate`, `Branch(name:)`;
- `CoreProposedChangeCreate`, `CoreProposedChangeMerge`, `CoreProposedChange.validations`;
- `CoreGeneratorDefinitionRun`, `InfrahubTask`;
- `<Kind>Create`, `<Kind>Update` and `<Kind>Upsert`;
- `/api/schema`, `/api/schema/{kind}` and `/api/schema/json_schema/{kind}`.

**Behaviours that shape the design**:

1. **An upsert overwrites an existing node.** Running `EvpnTenantUpsert` twice with the same name updated the
   first tenant. `EvpnTenantCreate` with an existing name failed with `UNIQUENESS_VIOLATION`. The portal
   therefore writes with `<Kind>Create` mutations through `infrahub:graphql:execute`, not with
   `infrahub:node:upsert`. Since version 0.2.0, `infrahub:node:upsert` with `mode: create` sends
   `<Kind>Create`, and Add Server uses it (R18).
2. **`infrahub:proposedchange:create` sends its mutation to the default branch.** On `main`, Infrahub requires
   the `edit_default_branch` global permission for that, and FR-022 forbids it. The Streamlit portal sends
   the same mutation to the source branch instead (`service_catalog/utils/api.py:203-211`), which needs no
   permission on `main`. The portal does the same through a custom action (R7). Version 0.2.0 sends the
   mutation to the source branch, and the templates use the plugin action since 0.2.1 (R18).
3. **Every plugin request times out after 60 seconds** (`plugins/infrahub-node/src/client.ts:11`). Blocking
   calls such as `CoreGeneratorDefinitionRun(wait_until_completion: true)` fail on long runs while Infrahub
   continues. The portal submits generator runs without waiting and polls the task instead (R6). Version
   0.2.0 makes the limit configurable with `infrahub.requestTimeoutSeconds`; the portal keeps the default
   (R18).
4. Two workarounds in the plugins for 1.10.6 are no longer needed but cause no harm: `TaskNode.error` now
   exists, and `/api/schema/json_schema/{kind}` now works for kinds with List attributes.

## R5. Constraints on the nodes the portal creates

Read from the live 1.12.5 schema with the project schemas loaded. Infrahub adds each kind's
human-friendly ID as an extra uniqueness constraint, so the live constraints are stricter than the YAML in
`schemas/`.

| Kind | Mandatory | Uniqueness constraints |
|---|---|---|
| `EvpnTenant` | `name` | `[name]` |
| `IpamVLAN` | `name`, `vlan_id`, `status`, `l2domain` | `[vlan_id, l2domain]` and `[name]` |
| `IpamVRF` | `name`, `namespace` | `[name]` |
| `EvpnSvi` | `name`, `svi_id`, `ip_address_virtual`, `vrf` | `[vrf, svi_id]` and `[vrf, name]` |
| `ComputePhysicalServer` | `name`, `role`, `status` | `[name]` |

Other facts:

- `ComputePhysicalServer.role` comes from the server template (`role: "compute"` in
  `objects/*/50_server_templates.yml`), so the portal does not send it.
- The VRF namespace: `namespace: { id: "default" }` works only because Infrahub falls back to the namespace
  name. The portal sends `namespace: { hfid: ["default"] }`, which states the intent.
- VNI overlaps are not enforced by the schema. The Streamlit portal does not check them, and the spec does
  not ask for it. Not checked.

**Decision**: the pre-write check (R8) tests every constraint in this table on the default branch.

**What the templates check** (since 2026-12-15, R18): the `infrahub:node:assertabsent` steps check the
`EvpnTenant`, `IpamVLAN`, `IpamVRF` and `ComputePhysicalServer` constraints in this table on the default
branch. No step checks the `EvpnSvi` constraints.

## R6. Running generators and waiting for them

**Decision** (user decision for where the code lives): two custom scaffolder actions in this repository.

- `avd:generator:run` runs a generator definition by name. It runs for the whole target group, or for the
  node IDs given. It submits `CoreGeneratorDefinitionRun(wait_until_completion: false)`, then polls
  `InfrahubTask(ids: [<task id>])` until the task finishes. It fails when the task fails, and fails with
  "result unknown" when the time limit passes. Infrahub finishes the parent task only after every member
  run has finished (Infrahub `generators/tasks.py:283-289`).
- `avd:generator:await-trigger` waits for a run that a trigger starts. It polls
  `InfrahubTask(related_node__ids: [<node>], branch: <branch>)` for a task of the named generator. It fails
  when no task appears within the time limit, and fails when the task fails.

**Why the plugin actions are not enough**:

- `infrahub:generators:await` runs every generator whose target group contains the node (`generators.ts:147-181`).
  `EvpnTenant` and `IpamVLAN` are in no target group, so it runs nothing and reports success.
- Given a fabric, it would run both `generate-fabric` and `generate-avd-device-structured-config`, because
  both target the `fabrics` group.
- It counts "no task found within the quiet period" as success (`generators.ts:246-258`), which breaks FR-005.

**How each workflow uses them**:

- **Create Tenant and Add Network Segment.** Run `generate-avd-device-hostvar` and wait. Then run
  `generate-avd-device-structured-config` and wait. Both run for their whole target groups, as in the
  Streamlit portal.
  - When hostvars change `NetworkFabric.avd_hostvars_ready` from false to true, a trigger can also start the
    structured config generator (`triggers.yml:117-127`). The second run reconciles the same data, so the
    duplicate run changes nothing.
- **Add Server.** The node trigger `trigger-server-cabling-generator-created` (`triggers.yml:146-150`)
  starts `generate-server-cabling` when the server is created. The template waits for that run with
  `avd:generator:await-trigger`, with a 120-second limit for the task to appear.
  - The limit is long because the generator run adds the server's ID to its task only after the repository
    is ready (Infrahub `generators/tasks.py`, about lines 83-93).
  - The server is created with `Create`, not `Upsert`, because the trigger fires only on creation.
- **Generate (fabric view).** Run `generate-fabric` for the chosen fabric and wait. Triggers then start the
  pod, rack, hostvar and structured config generators. The portal reports the result of the fabric
  generator, as User Story 5 asks, and states that the generators started by triggers continue to run.

**Plugin release 0.2.0** ([#88](https://github.com/opsmill/infrahub-backstage/issues/88)):
`infrahub:generators:await` can now run one definition by name (`definition`), fail when no task is found
(`requireTask: true`), and wait for a triggered run (`trigger: false`). It still fails the step when a
generator fails, so the templates keep the custom actions (R18).

**Alternatives considered**:

- Fixing `infrahub:generators:await` upstream. The user chose custom actions in this repository.
- Calling `CoreGeneratorDefinitionRun` with `wait_until_completion: true` through `infrahub:graphql:execute`.
  Rejected because of the 60-second timeout (R4).

## R7. Opening the proposed change

**Decision**: a custom action, `avd:proposedchange:open`, sends `CoreProposedChangeCreate` to the source
branch. It returns:

- the proposed change ID;
- its link, built from the Infrahub external address;
- the external address itself, so the template can build other links, such as the link to the server.

**Rationale**: see R4 item 2. `infrahub:graphql:execute` could send the mutation, but returns only the
internal address, which visitors cannot open.

**Replaced on 2026-12-15** (R18): every template opens the proposed change with the plugin action
`infrahub:proposedchange:create`, which sends the mutation to the source branch since version 0.2.0
([#87](https://github.com/opsmill/infrahub-backstage/issues/87)) and outputs `id` and `url`.
`avd:proposedchange:open` was removed. The Add Server link to the server is now the `url` output of the
`infrahub:node:upsert` step.

## R8. Checks before anything is written

**Decision**: check in two places.

1. **In the form**, for quick feedback. Custom form fields check, with asynchronous validators that query
   Infrahub on the default branch through the proxy:
   - that a name is not already taken (one field, configured per kind);
   - that the derived branch name is valid and does not exist;
   - that the gateway is a valid IPv4 interface address in CIDR notation.

   Validators can read other fields through `context.formData`, which the VLAN check needs (the uniqueness
   constraint is `[vlan_id, l2domain]`).
   ([Custom field extensions](https://backstage.io/docs/features/software-templates/writing-custom-field-extensions),
   [`CustomFieldValidator`](https://backstage.io/api/stable/types/_backstage_plugin-scaffolder-react.index.CustomFieldValidator.html).)
2. **In the backend, as the first template step.** A custom action, `avd:preflight:check`, runs the same
   checks before `infrahub:branch:create`. It fails the run with one readable message that lists every
   conflict. The backend check is the one that counts, because a form check can be skipped (a stale form,
   or a direct API call).

   **Changed on 2026-12-15** (R18): names that must not exist yet are checked by one plugin step,
   `infrahub:node:assertabsent`, per name, placed before `avd:preflight:check`. Each step fails on its own
   with the plugin's message, for example
   `infrahub:node:assertabsent: 1 EvpnTenant node matches name__value "blue" on branch main: blue`, so a
   run reports the first conflict it finds, not every conflict at once. `avd:preflight:check` no longer has a
   `checks` input. It checks the branch name, whether the branch exists, and the `cidr` values, and lists
   those problems in one message.

**Rationale**:

- Edge cases in the spec require that the portal reports an existing branch and existing names before it
  writes.
- `infrahub:branch:create` without `reuseExisting` already fails on an existing branch, but with the raw
  GraphQL error (`client.ts:240-245`).
- Ranges (VLAN 1 to 4094, VNI) and required fields use JSON Schema `minimum`, `maximum` and `required` in
  the template ([input examples](https://backstage.io/docs/features/software-templates/input-examples)).

**Branch reuse**: the spec's edge case allows the requester to "confirm the reuse" of an existing branch.
Each template offers a "Reuse the branch if it exists" checkbox that is off by default. When it is on, the
pre-write check skips the branch check and `reuseExisting` is set on `infrahub:branch:create`.

## R9. Form fields for choosing nodes

**Decision**:

- **Tenant, fabric, L2 domain and server template.** Use `InfrahubNodePicker` from
  `@opsmill/backstage-plugin-scaffolder-module-infrahub`, with `branch` set to the default branch in
  `ui:options` (FR-003). Without it, the picker follows the branch chosen in the sidebar
  (`InfrahubNodePicker.tsx:103`).
  - For Create Tenant, the fabric picker uses `type: array`, which returns the `[{id}]` list that the
    mutation needs.
- **Compute rack.** Use a custom field, `AvdComputeRackPicker`. It queries
  `LocationRack(rack_type__value: "compute")` together with each rack's pod, and shows `<rack> (<pod>)`.
  `InfrahubNodePicker` accepts the filter but shows only `display_label`.
- **Names for descriptions.** The pickers store only IDs. To name the tenant and fabric in the proposed
  change description (FR-007), the template reads them with an `infrahub:graphql:execute` step.

**Changed on 2026-12-15** (R18):

- Each picker that chooses one node (tenant, L2 domain, target fabric, rack, server template, and the
  Generate Fabric fabric) uses `type: object`, `defaultBranch: true` and `storeLabel: true`
  ([#93](https://github.com/opsmill/infrahub-backstage/issues/93)). It stores `{ id, label }`. Templates send
  `${{ parameters.<field>.id }}` to Infrahub and write `${{ parameters.<field>.label }}` into descriptions.
- The compute rack field is an `InfrahubNodePicker` with `kind: LocationRack`,
  `filters: { rack_type__value: compute }` and `labelTemplate: '{name.value} ({pod.node.name.value})'`.
  `AvdComputeRackPicker` was removed.
- The Create Tenant fabrics field keeps `type: array`, which stores a list of `{ id }`. Its names for the
  description come from an `avd:nodes:labels` step, because `storeLabel` does not apply to arrays.

## R10. Pages: home page and fabric view

**Decision**: a frontend plugin in this repository, `@internal/backstage-plugin-avd`. It provides:

- **The home page.** `@backstage/plugin-home` at `/`, with `defaultConfig`. It shows the
  `InfrahubOpenProposedChanges` widget and four widgets from the AVD plugin: fabrics, EVPN tenants, VRFs and
  device counts by role. All widgets are fixed: they cannot be moved, removed or resized.
  ([Homepage docs](https://backstage.io/docs/getting-started/homepage).)
- **Fabric view pages.** Built with `PageBlueprint`: a list at `/fabrics` and one page per fabric at
  `/fabrics/:fabric`, with tabs for design, cabling, settings and tenants.
- **Data access.** The pages read Infrahub with `useInfrahubQuery` from
  `@opsmill/backstage-plugin-catalog-module-infrahub`, which works on pages that show no catalog entity
  (`client.ts:210-223`).
- **Design diagram.** Drawn with `InfrahubGraph`, which lays nodes out in columns by depth:
  fabric (0), pods (1), racks (2) and l2leaf devices (3).
- **Cabling diagram.** A custom component built on `@xyflow/react`, a dependency the plugin package
  already brings in. It places devices in rows by role and merges parallel links into one line labelled
  `Nx`. `InfrahubGraph` has no layout by role.
  - **Changed on 2026-12-15** (R18): the diagram is drawn with `InfrahubGraph`. Since version 0.2.0, it
    draws a node at a given `position` and with its own `colour`, and an edge with a line `width`
    ([#96](https://github.com/opsmill/infrahub-backstage/issues/96)). `cablingLayout.ts` still computes the
    rows and merges the parallel links. The portal no longer depends on `@xyflow/react` directly.
- **Branch selector.** A custom selector that fetches the branch list each time it opens, using
  `useInfrahubBranches` and `setInfrahubBranch`.
  - The plugin's `BranchPicker` fetches the list once, when it is first shown (`BranchPicker.tsx:43-45`),
    which breaks FR-011.
  - The chosen branch is shared by every page and is kept in browser storage (`branch.tsx:33,56`).
  - **Changed on 2026-12-15** (R18): since version 0.2.0, `useInfrahubBranches` returns a `refetch`
    function ([#94](https://github.com/opsmill/infrahub-backstage/issues/94)). The selector calls it each time
    its menu opens, and lists the branches in the order the hook returns them. It still selects the default
    branch when the remembered branch is no longer in the list (R17, test round 5).
- **The "Generate" action.** A link to the Generate Fabric template, with the fabric and a suggested branch
  name filled in through `?formData=`. The requester still sees the form and its checks.

**Data source**: the queries are those of the Streamlit pages:

- `service_catalog/pages/0_Dashboard.py:95-272`;
- `service_catalog/pages/4_Fabric_View.py:42-123` (topology);
- `service_catalog/pages/4_Fabric_View.py:269-535` (cabling).

Two scope errors in the Streamlit portal are fixed:

- The cabling diagram includes only the servers of the chosen fabric. Streamlit includes every
  `ComputePhysicalServer`.
- The MLAG domain count is filtered by fabric. Streamlit counts every MLAG domain.

## R11. Sign-in

**Decision** (user decision): use the guest provider on both the local stack and the public sandbox.

**Settings**:

- `auth.providers.guest.dangerouslyAllowOutsideDevelopment: true` and `userEntityRef: user:default/guest`.
  The production configuration otherwise refuses guest sign-in with HTTP 403.
  ([Guest provider](https://backstage.io/docs/auth/guest/provider).)
- A static catalog file, `portal/catalog/org.yaml`, defines the `guest` User and the `network-team` Group
  that owns the templates. Templates name the requester with `user.entity.spec.profile.displayName`, or
  with `user.ref` as a fallback.

**Consequences**:

- No account context is sent to Infrahub. Infrahub records the portal's service account as the author of
  every change (FR-023).
- Anyone who can reach the sandbox portal can start a workflow. Their changes stay on non-default branches
  because of the service account's permissions (R12).

## R12. Infrahub accounts and permissions

**Decision**:

- **Writes.** One Infrahub account, `backstage-portal`, used by the backend actions with its API token. Its
  role grants:
  - the object permission `*:*:view:allow_all`;
  - object permissions to create and update `Evpn:Tenant`, `Ipam:VLAN`, `Ipam:VRF`, `Evpn:Svi` and
    `Compute:PhysicalServer`, with the decision `allow_other` (non-default branches only);
  - an object permission to create `Core:ProposedChange` with the decision `allow_other`.

  It holds no global permission. Infrahub checks no object permission for `BranchCreate`, or for
  `CoreGeneratorDefinitionRun` on a non-default branch. It does not need `edit_default_branch`,
  `override_context` or `merge_proposed_change`.
- **Reads from the browser.** The Backstage proxy forwards browser requests without a token. The local
  stack sets `INFRAHUB_ALLOW_ANONYMOUS_ACCESS=true` (`docker-compose.yml:17`), and Infrahub refuses every
  mutation from an anonymous session (`anonymous_checker.py:36-41`), so browser reads cannot write
  (FR-021). This avoids a second account and token.
- **Permissions as data.** The role, the object permissions and an account group are declared as object
  YAML in a root-level file, `portal_permissions.yml`. It is loaded on `main` by `invoke load` and by
  `invoke sandbox-setup`, next to `triggers.yml`.
  - It does not go under `objects/`, because every directory there other than `common` becomes a fabric
    choice (`seed_data.py:31-35`).
- **The account and its token.** These are created by a new invoke task, `init-portal-account`, which
  `invoke load` calls.
  - `CoreAccount` needs a password, so the account cannot be committed as YAML.
  - The task:
    1. creates the account with a password that `init-secrets` generates (`PORTAL_INFRAHUB_PASSWORD`);
    2. signs in as that account;
    3. calls `InfrahubAccountTokenCreate`;
    4. writes `PORTAL_INFRAHUB_TOKEN` to `.env` when it is missing;
    5. recreates the portal container.
  - Infrahub generates token values, and only the account itself can create its token with a password
    session (Infrahub `mutations/account.py:66-82,100-118`).

**Open item for the public sandbox** (spec dependency): two points are not known.

- How the sandbox platform passes a token generated during setup to the portal component.
- Whether the sandbox allows anonymous reads.

The portal can be deployed to the sandbox (FR-032) only after the sandbox maintainers answer this.
Recorded as risk K-1 in [plan.md](./plan.md#risks-and-open-items).

**Alternatives considered**:

- Reusing the admin token, as the Streamlit portal does on the local stack. Rejected: it can change `main`
  (FR-022).
- A separate read-only account for the proxy. Kept as the fallback where anonymous access is off.

## R13. Container image and Compose service

**Decision**:

- **Image.** `Dockerfile.portal` at the repository root, in three stages:
  1. install all dependencies and run `tsc` and `backstage-cli repo build --all`;
  2. `yarn workspaces focus --all --production` on the backend skeleton;
  3. a runtime stage on `node:24-trixie-slim` that runs as the `node` user.

  The command is
  `node packages/backend --config app-config.yaml --config app-config.production.yaml`.
  ([Backstage Docker docs](https://backstage.io/docs/deployment/docker).)
- **Database.** In-memory SQLite (`better-sqlite3`, `:memory:`). The portal keeps no state of its own,
  like the Streamlit portal. Templates load from files and the guest user from `org.yaml` at every start.
- **Compose service.** The service is `portal`, on port `${PORTAL_PORT:-7007}`, and it starts after
  `infrahub-server` is healthy.
  - Its health check runs a `node -e "fetch(...)"` request to `/.backstage/health/v1/readiness`, because the
    image has no curl.
  - Settings come from `APP_CONFIG_*` and other environment variables: the Infrahub internal address, the
    external address, the token, the default branch, and the base URLs.
- **Public sandbox.** The same image runs with the `generic-app` driver. The driver's port 8080 and the public
  base URL are set through `APP_CONFIG_backend_listen_port`, `APP_CONFIG_app_baseUrl` and
  `APP_CONFIG_backend_baseUrl`.

**Evidence**: the same three-stage build (with pnpm) ran in the throwaway experiment. It produced a
993 MB image that reported healthy.

## R14. Tests and CI

**Decision**:

- **Unit tests.** Jest through `backstage-cli repo test`:
  - every custom action, with a mocked Infrahub client: success, failure, timeout, and no task found;
  - every form validator;
  - the cabling layout function: rows by role, and merging of parallel links;
  - the fabric summary calculations.
- **Template tests.** CI starts the portal image and runs each template through the scaffolder dry-run API
  (`POST /api/scaffolder/v2/dry-run`). The infrahub-backstage actions support dry runs, and the custom
  actions must too. This replaces the Streamlit health check in `scripts/smoke_images.sh`.
- **Integration test.** A pytest integration test under `tests/integration/` drives each workflow through
  the scaffolder REST API against the Compose stack. It is run with `$infrahub-run-integration-tests` as the
  constitution requires.
- **CI jobs.**
  - A `portal` job: Node 24, `yarn install --immutable`, `tsc`, `backstage-cli repo lint` and
    `backstage-cli repo test`.
  - The `image-smoke` job builds `Dockerfile.portal` instead of `Dockerfile.catalog`.
  - `publish-images.yml` publishes `opsmill/infrahub-arista-avd/portal` instead of `.../service-catalog`.
  - `.github/file-filters.yml` replaces `service_catalog/**` and `Dockerfile.catalog` with `portal/**` and
    `Dockerfile.portal`.

## R15. Removal of Streamlit

> **Update 2026-12-14**: the Streamlit portal is kept, and the Backstage portal runs next to it. The removal of Streamlit decided here was reverted; see the 2026-12-14 clarification in [spec.md](./spec.md#session-2026-12-14-after-the-first-pull-request).

**Decision**: remove everything in one change, after the new portal reaches parity.

- **Delete:**
  - `service_catalog/` and `Dockerfile.catalog`;
  - `tests/unit/test_service_catalog_client.py`;
  - `tests/unit/test_generator_cascade_contract.py`, which only reads `service_catalog/utils/api.py`.
- **Edit:**
  - `pyproject.toml`: remove `streamlit-flow-component` from the core dependencies, remove the `catalog`
    group, and remove the ruff exclusion. Keep `python-dotenv`, which `tasks.py` uses. Then regenerate
    `uv.lock`.
  - The service definition in `docker-compose.override.yml`, `.github/` workflows and filters,
    `scripts/smoke_images.sh`, `.gitignore` and the Vale vocabulary.
  - Every documentation page listed in the inventory. The `service_catalog` entries in specs 001 and 005
    are history and stay.
- **Leave unchanged:**
  - the schema nodes, groups, triggers, generator definitions and menus that the workflows use;
  - the Semaphore project named "Service Catalog" (`tasks.py:527-528`), which is a separate thing.

## R16. Streamlit defects not carried over

| Defect in the Streamlit portal | Source | New behaviour |
|---|---|---|
| Reports "generated" when the request is accepted, not when the generator finishes | `utils/api.py:304-361` | R6: waits and reports the real result |
| Add Server waits a fixed 60 seconds | `pages/2_Add_Server.py:118-121` | R6: waits for the triggered run |
| Proposed changes always target `main` | `utils/api.py:198-214` | Destination comes from configuration |
| Existing branch reused without warning | `utils/api.py:177-196` | R8: reported, or reused only when the requester confirms |
| Branch list never refreshes | `pages/0_Dashboard.py:112-155` | R10: fetched each time the selector opens |
| Gateway format and existing names not checked | `pages/1_Create_Segment.py:96-101` | R8 |
| Generator request carries no credentials in sign-in mode | `utils/api.py:329-331` | All writes use the service account token |
| Cabling diagram and MLAG count not limited to the fabric | `pages/4_Fabric_View.py` | R10 |

## R17. Findings from implementation

Checked on the local stack (Infrahub 1.12.5, seed fabric `single-dc-l3ls`) on 2026-12-10.

- **The service account's permissions (risk K-2, task T017): resolved.** With only the permissions in
  `portal_permissions.yml`, the `backstage-portal` token:
  - was refused when it wrote to `main` ("You are not allowed to change data in the default branch"), and
    when it sent `CoreProposedChangeCreate` to `main`;
  - created a branch; created a tenant (with its fabrics), a VLAN, a VRF (namespace by human-friendly ID),
    an SVI and a server (with `member_of_groups` set to `servers`) on that branch; ran a generator on it; and
    opened a proposed change from it.

  No extra permission was needed. A request without a token could read, and was refused every mutation
  ("Authentication is required to perform this operation"). Through the portal's proxy, a caller that has
  not signed in to the portal gets HTTP 401.
- **The task link (risk K-8, task T031): resolved.** The Infrahub 1.12.5 web interface routes `/tasks/:taskId`
  (`frontend/app/src/app/router.tsx`), so `avd:generator:*` return `<externalAddress>/tasks/<id>`.
- **Generator task names.** A generator run's task has the workflow `generator-run` and the title
  `Run generator <name>`; a definition run's task has the title `Execute generator <name>`
  (Infrahub `generators/tasks.py`). `avd:generator:await-trigger` matches on the first pair.
- **Running a generator for its whole group.** Infrahub 1.12.5 refuses `nodes: null` in
  `CoreGeneratorDefinitionRun` ("target_members: Input should be a valid list"). An empty list runs every
  member. The first live run found this; the action now sends `[]`.
- **The token task.** `InfrahubAccountTokenCreate` returns `token { value }`, not a plain string. After
  `invoke destroy`, the token in `.env` is unknown to the new instance, so `init-portal-account` now checks
  the saved token (`AccountProfile` must name `backstage-portal`) and creates a new one when it is refused.
- **Form fields.** `minItems` on a multi-select `InfrahubNodePicker` makes the form library pad the list
  with an empty entry, which the picker cannot read, and the page fails. A `required` multi-select picker is
  blocked by the browser's own required-field check. Create Tenant therefore checks "at least one fabric" in
  its first step (`avd:nodes:labels` with `atLeast: 1`). Version 0.2.0 fixes both
  ([#92](https://github.com/opsmill/infrahub-backstage/issues/92)). Since 2026-12-15, the fabrics field sets
  `minItems: 1` and is listed in `required`. The `avd:nodes:labels` step keeps `atLeast: 1`, which also
  refuses a run started without the form.
- **Home page layout.** At a 1280-pixel window the home page grid has 10 columns, so two widgets of width 6
  do not fit side by side. The layout uses widths of 5.
- **The image.** Directories that root creates during the build are not readable by the `node` user in this
  Docker setup, so the runtime stage gives `/app` to `node` before it unpacks the bundle. The image is
  about 600 MB.
- **Time for the cabling run to appear (risk K-3, task T050).** In the end-to-end test, the
  `generate-server-cabling` run started within the 120-second limit. Its exact delay was not measured
  separately.
- **Workflow timing (SC-002).** The six end-to-end runs (two Create Tenant, three Add Network Segment and
  one Add Server) took 77 seconds in total on a stack whose fabric had no devices yet. Generate Fabric took
  15 seconds to the proposed change link; the triggered pod, rack, hostvars and structured configuration
  generators then continue for several minutes.

### Test round 3: failure reporting (quickstart step 5)

- **Task workers stopped, new branch.** Infrahub 1.12.5 creates branches through a task worker, so
  `BranchCreate` waits, and the `infrahub:branch:create` step fails after the client's 60-second limit with
  "Infrahub did not answer POST /graphql/main within 60s". No node is written. When the workers start
  again, Infrahub still creates the branch, so an empty branch can appear after a run the portal reported
  as failed. The requester can delete it, or tick "Reuse the branch if it exists" and run the form again.
- **Task workers stopped, existing branch.** With the generator limit lowered to 30 seconds for the test,
  both generators were reported as "did not finish within 30 seconds; its result is unknown", each with its
  task link, and the run still opened the proposed change (User Story 1, scenario 3).
- **Infrahub stopped.** The portal's proxy answers HTTP 500 with a text body. The form fields turn it into
  "Cannot reach Infrahub: HTTP 500. The name could not be checked." rather than treating the name as free.

### Test round 4: a fresh stack

`invoke destroy`, `init-secrets`, `start` and `load` (seed fabric `single-dc-l3ls`) ran with the previous
`PORTAL_INFRAHUB_TOKEN` still in `.env`. `init-portal-account` created the account, found that the new
instance refused the old token ("PORTAL_INFRAHUB_TOKEN is not accepted by this Infrahub instance; creating a
new one"), wrote a new token and recreated the portal. The image smoke check, the page queries and the nine
end-to-end tests passed on that stack without any manual step.

### Test round 5: the forms in a browser

- **A remembered branch that no longer exists.** The browser keeps the chosen branch. After the stack was
  rebuilt, that branch was gone and every home page widget failed. The branch selector now switches back to
  the default branch when the remembered one is not in the list, which also covers a branch deleted after
  its proposed change was merged.
- **Add Server in the browser.** The rack picker listed `SDC_L3LS_ACCESS (sdc-l3ls-pod1)` and
  `SDC_L3LS_BORDER (sdc-l3ls-pod1)`. The run took about 10 seconds: checks, branch, server, the triggered
  `generate-server-cabling` run ("finished successfully") and the proposed change, with links to the server
  and the proposed change.
- **Known limitation.** The scaffolder's review step lists the values the pickers store, so the rack and the
  server template appear as node IDs there. The result page and the proposed change name them correctly.
  Since 2026-12-15, the single-node pickers store `{ id, label }` with `storeLabel: true`, and the review
  step shows the label (R18). The Create Tenant fabrics field still stores only node IDs.

### Reported after testing: HTTP 401 errors in a browser

A browser on the user's machine received HTTP 401 "Missing credentials" from every portal API, even right
after `/api/auth/guest/refresh` returned 200. Backstage's standard guest sign-in page
(`@backstage/core-components` `guestProvider`) offers a "legacy guest token" when a backend sign-in fails
once, for example during one of the portal restarts, and stores `enableLegacyGuestToken=true` in local
storage. The legacy identity sends no token, and on later loads that setting wins unless the visitor accepts
a second prompt. The portal now installs its own sign-in page (`portal/packages/app/src/modules/signIn`):
Backstage's `ProxiedSignInPage` with the `guest` provider, which signs in through the backend
automatically, has no legacy fallback, and removes the stored setting.

## R18. Plugin release 0.2.1

**Decision** (2026-12-15): pin every `@opsmill/backstage-plugin-*` package to exactly `0.2.1`
([release v0.2.1](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.2.1),
[changelog](https://github.com/opsmill/infrahub-backstage/blob/v0.2.1/CHANGELOG.md)). Version 0.2.0 was not
published to npm; the changelog states that 0.2.1 is the first published version with the 0.2.0 changes.

**Adopted**:

- **Opening the proposed change.** `infrahub:proposedchange:create` sends its mutation to the source branch
  ([#87](https://github.com/opsmill/infrahub-backstage/issues/87)). Every template's `pc` step uses it, and
  the custom action `avd:proposedchange:open` was removed. The action checks its mutation against the
  allowed mutations, so `CoreProposedChangeCreate` was added to `infrahub.actions.allowedMutations` in
  `portal/app-config.yaml`.
- **Creating a node only when it does not exist.** `infrahub:node:upsert` with `mode: create` sends
  `<Kind>Create` ([#89](https://github.com/opsmill/infrahub-backstage/issues/89)). The Add Server `server`
  step uses it, and its `id` and `url` outputs replace the GraphQL response path and the link built from
  `infrahubUrl`. The other templates still write with `infrahub:graphql:execute` and `<Kind>Create`
  mutations.
- **Checking names before writing.** `infrahub:node:assertabsent` fails the run when a node of a kind
  matches the given filters, and writes nothing
  ([#89](https://github.com/opsmill/infrahub-backstage/issues/89)). The templates have one such step per name
  that must not exist yet, before `avd:preflight:check`. Each step fails on its own, with the plugin's
  message. `avd:preflight:check` lost its `checks` input.
- **Node picker labels and branch.** `InfrahubNodePicker` takes `labelTemplate`, `storeLabel: true` and
  `defaultBranch: true` ([#93](https://github.com/opsmill/infrahub-backstage/issues/93)). Every single-node
  picker uses `type: object`, `defaultBranch: true` and `storeLabel: true`, so the review step shows the
  label. The `avd:nodes:labels` steps in Add Network Segment and Generate Fabric were removed. The Add Server
  rack field uses `filters` and `labelTemplate`, and `AvdComputeRackPicker` was removed. `AvdUniqueName`
  reads the node ID from a scope field that stores `{ id, label }`. The fabric page's "Generate" button fills
  in `fabric` as `{ id, label }`.
- **Multi-select picker with `minItems`.** The picker no longer breaks the form when the template sets
  `minItems`, or refuses the step when the field is in `required`
  ([#92](https://github.com/opsmill/infrahub-backstage/issues/92)). The Create Tenant fabrics field sets
  `minItems: 1` and is listed in `required`.
- **Branch list.** `useInfrahubBranches` returns a `refetch` function
  ([#94](https://github.com/opsmill/infrahub-backstage/issues/94)). The sidebar `BranchSelector` uses the hook
  and calls `refetch` each time its menu opens, instead of its own query.
- **Queries from form validators.** `queryInfrahub` sends a query through the Backstage proxy
  ([#95](https://github.com/opsmill/infrahub-backstage/issues/95)). `infrahubRead` in the form field package
  calls it instead of its own `fetch`.
- **Cabling diagram.** `InfrahubGraph` draws a node at a given `position` with its own `colour`, and an edge
  with a `width` ([#96](https://github.com/opsmill/infrahub-backstage/issues/96)). The cabling diagram uses it,
  and `@xyflow/react` is no longer a direct dependency of `plugins/avd`.

**Not adopted**:

- **`infrahub:generators:await` with `definition`, `requireTask` and `trigger: false`**
  ([#88](https://github.com/opsmill/infrahub-backstage/issues/88)). The action fails the step when a generator
  fails. Backstage does not continue a run after a failed step, so the proposed change would not open, which
  User Story 1, scenario 3, requires. `avd:generator:run` and `avd:generator:await-trigger`, with
  `continueOnFailure`, stay. The user was asked and did not answer; keeping the custom actions was the
  default.
- **The `account` input** of `infrahub:branch:create`, `infrahub:node:upsert` and
  `infrahub:proposedchange:create` ([#90](https://github.com/opsmill/infrahub-backstage/issues/90)). The
  portal signs everyone in as `guest`, and no Infrahub account matches that user. The `backstage-portal`
  account would also need the `OVERRIDE_CONTEXT` permission. Infrahub still records `backstage-portal` as the
  author (R11).
- **`infrahub.requestTimeoutSeconds`** ([#91](https://github.com/opsmill/infrahub-backstage/issues/91)). The
  default of 60 seconds per request is kept.
- **Catalog ingestion features** ([#13](https://github.com/opsmill/infrahub-backstage/issues/13),
  [#56](https://github.com/opsmill/infrahub-backstage/issues/56)). The portal does not ingest Infrahub nodes
  into the catalog.

**Other effects**:

- **Image smoke check.** In a dry run, `infrahub:node:assertabsent` reads Infrahub unless one of its filters
  holds the placeholder `dry-run`, the value of an output from a step that did not run. The smoke check runs
  the image without a network, so `scripts/smoke_portal.cjs` uses `dry-run` as the sample names, and the
  single-node pickers' sample values have the ID `dry-run`.
- **Branch creation.** The changelog states that `infrahub:branch:create` now waits for the branch creation
  task for up to `timeout` seconds (default 300) and reports a refused branch in one sentence
  ([#91](https://github.com/opsmill/infrahub-backstage/issues/91)). Test round 3 in R17 ran with version
  0.1.0. Whether its result for stopped task workers changes with 0.2.1 is not known.
