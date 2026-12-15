---
description: "Task list for adding a Backstage portal next to the Streamlit service portal"
---

# Tasks: Add a Backstage portal next to the Streamlit service portal

> **Update 2026-12-14**: the Streamlit portal is kept, and the Backstage portal runs next to it. The removal of Streamlit described here was reverted; see the 2026-12-14 clarification in [spec.md](./spec.md#session-2026-12-14-after-the-first-pull-request).

**Input**: Design documents from `specs/010-backstage-service-portal/`

**Prerequisites**:

- [plan.md](./plan.md) and [spec.md](./spec.md)
- [research.md](./research.md) and [data-model.md](./data-model.md)
- the contracts in [contracts/](./contracts/)
- [quickstart.md](./quickstart.md)

**Tests**: included. Constitution principle IV requires tests for every library module and integration
coverage for Infrahub code changes, and plan research item R14 defines them. Write each test task before
the implementation task it covers, and confirm that it fails first.

**Organization**: tasks are grouped by user story. User Story 6 (shipping and removing Streamlit) is P1 in
the spec. Its Compose service, image and CI parts are foundational and are in Phase 2. Its removal part
runs last, because [research R15](./research.md#r15-removal-of-streamlit) removes Streamlit only after the
new portal reaches parity.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (a different file, and no dependency on an unfinished task).
- **[Story]**: the user story the task belongs to (US1 to US6).

## Path conventions

- **Backstage application**: `portal/`, a Yarn 4 workspace on Node 24.
- **Internal plugins**: `portal/plugins/avd/`, `portal/plugins/scaffolder-module-avd/` and
  `portal/plugins/scaffolder-backend-module-avd/`.
- **Templates**: `portal/templates/`.
- **Python, Compose, CI and documentation**: at the repository root, as today.
- **Running commands in `portal/`**: run them from `portal/`, for example
  `cd portal && yarn backstage-cli repo test`.
- **Running Python commands**: prefix them with `UV_PYTHON=3.14.6` where uv cannot download Python 3.14.7.

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: amend the constitution and create the empty Backstage application.

- [X] T001 Amend `.specify/memory/constitution.md` from version 1.2.1 to 1.3.0 with the seven changes in
  [plan.md](./plan.md#constitution-amendment-version-121-to-130-minor):
  - Yarn 4 for `portal/`, with one lockfile per JavaScript project;
  - Node 24;
  - TypeScript strict mode and typed GraphQL responses;
  - the `tsc`, lint and test gates;
  - removal of the Streamlit entries;
  - the Infrahub image target 1.12.5;
  - a new Sync Impact Report.

  Keep the existing principle text unchanged except where the amendment names it.
- [X] T002 Create the Backstage application in `portal/`:
  1. Run `npx @backstage/create-app@0.9.4` with Yarn 4 in a temporary directory.
  2. Move the result to `portal/`.
  3. Run `yarn backstage-cli versions:bump --release 1.57.3`, so that `portal/backstage.json` reads `1.57.3`.
  4. Remove the example catalog entities, the example templates, and the TechDocs and search plugins.
  5. Keep `packages/app` and `packages/backend`.
  6. Commit `portal/yarn.lock` and `portal/.yarnrc.yml`.
- [X] T003 Set the toolchain in `portal/`:
  - `portal/.node-version` containing `24`;
  - `"packageManager": "yarn@4.13.0"` and `"engines": { "node": "^24.15.0 || ^26.13.0" }` in
    `portal/package.json`;
  - `"workspaces": ["packages/*", "plugins/*"]` in `portal/package.json`;
  - `"strict": true` in `portal/tsconfig.json`.
- [X] T004 [P] Create the package skeletons. Each package is private and has its own `package.json`
  (Backstage role, `backstage.pluginId`), `src/index.ts` and `README.md`.
  - `portal/plugins/avd/`: `@internal/backstage-plugin-avd`, role `frontend-plugin`.
  - `portal/plugins/scaffolder-module-avd/`: `@internal/backstage-plugin-scaffolder-module-avd`, role
    `frontend-plugin-module`, `pluginId` `scaffolder`.
  - `portal/plugins/scaffolder-backend-module-avd/`: `@internal/backstage-plugin-scaffolder-backend-module-avd`,
    role `backend-plugin-module`, `pluginId` `scaffolder`.
  - `portal/plugins/avd-common/`: `@internal/backstage-plugin-avd-common`, role `common-library`. It holds
    code that both the frontend and the backend use, such as the branch name rules.
- [X] T005 Add the dependencies. Pin the `@opsmill` packages to exactly `0.1.0`, without `^`. Run
  `yarn install` afterwards.
  - `portal/packages/app/package.json`:
    - `@opsmill/backstage-plugin-catalog-module-infrahub`
    - `@opsmill/backstage-plugin-home-module-infrahub`
    - `@opsmill/backstage-plugin-scaffolder-module-infrahub`
    - `@backstage/plugin-home`
    - the two internal frontend packages
  - `portal/packages/backend/package.json`:
    - `@opsmill/backstage-plugin-scaffolder-backend-module-infrahub`
    - the internal backend module
  - `portal/plugins/avd/package.json`: `@xyflow/react` and `@opsmill/backstage-plugin-catalog-module-infrahub`.
  - `portal/plugins/scaffolder-backend-module-avd/package.json`:
    `@opsmill/backstage-plugin-infrahub-node@0.1.0` and `@opsmill/backstage-plugin-infrahub-common@0.1.0`.

  The pins moved to `0.2.1`, and `@xyflow/react` was removed, in Phase 10 (T093, T100).
- [X] T006 [P] Keep generated JavaScript files out of the Python tooling:
  - `portal/.gitignore`: `node_modules/`, `dist/`, `dist-types/`, `.yarn/*` except `.yarn/releases`, `*.sqlite`;
  - the `ignore:` list in `.yamllint.yml`: `portal/node_modules/` and `portal/**/dist/`;
  - the `[tool.rumdl] exclude` list in `pyproject.toml`: `portal/node_modules`.
- [X] T007 [P] Add a `portal` CI job to `.github/workflows/ci.yml`:
  - It runs when the new `portal` filter matches.
  - Steps: `actions/setup-node` with `node-version-file: portal/.node-version`, `corepack enable`,
    `yarn install --immutable`, `yarn tsc`, `yarn backstage-cli repo lint`, `yarn backstage-cli repo test`.
    All steps run in `portal/`.
  - Add the filter `portal: ['portal/**', 'Dockerfile.portal']` to `.github/file-filters.yml`.

**Checkpoint**: `cd portal && yarn tsc && yarn backstage-cli repo build --all` succeeds.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the running portal, its Infrahub account, its configuration and the custom backend actions.
Every user story needs these.

**⚠️ CRITICAL**: no user story work can begin until this phase is complete.

### Configuration, sign-in and catalog

- [X] T008 Write `portal/app-config.production.yaml` with the variables and fixed settings in
  [contracts/portal-runtime.md](./contracts/portal-runtime.md#configuration):
  - `infrahub.address`, `externalAddress`, `token` and `defaultBranch`, from `INFRAHUB_ADDRESS`,
    `INFRAHUB_UI_URL`, `PORTAL_INFRAHUB_TOKEN` and `DEFAULT_BRANCH`;
  - `app.baseUrl` and `backend.baseUrl` from `PORTAL_BASE_URL`;
  - `backend.listen.port` from `PORTAL_PORT`;
  - SQLite in memory;
  - the guest provider with `dangerouslyAllowOutsideDevelopment: true` and `userEntityRef: user:default/guest`;
  - the proxy endpoint `/infrahub` with no credential header and only `POST` allowed;
  - `catalog.locations` for `./catalog/org.yaml` and `./templates/*.yaml`, with `rules` that allow `User`,
    `Group` and `Template`.

  Copy the same structure, with local defaults, into `portal/app-config.yaml`.
- [X] T009 [P] Create `portal/catalog/org.yaml`:
  - a `User` named `guest`, with `spec.profile.displayName: Guest` and `memberOf: [network-team]`;
  - a `Group` named `network-team`, of type `team`.
- [X] T010 Wire the backend in `portal/packages/backend/src/index.ts`. Add:
  - the app, proxy, auth (with the guest provider module), catalog and scaffolder plugins;
  - the catalog module for scaffolder entity models;
  - `@opsmill/backstage-plugin-scaffolder-backend-module-infrahub`;
  - `@internal/backstage-plugin-scaffolder-backend-module-avd`.

  Do not add `@opsmill/backstage-plugin-catalog-backend-module-infrahub` (research R11 and R12).
- [X] T011 Wire the frontend in `portal/packages/app/src/App.tsx`:
  - `createApp`, with the home, scaffolder and catalog plugins;
  - `@opsmill/backstage-plugin-catalog-module-infrahub/alpha`, with its entity panels turned off in
    `app-config.yaml`;
  - `@opsmill/backstage-plugin-scaffolder-module-infrahub/alpha`;
  - the two internal frontend packages;
  - the guest sign-in page.

### Infrahub account, permissions and secrets

- [X] T012 [P] Write the unit tests first in `tests/unit/test_tasks_portal_account.py`:
  - `init-secrets` adds `PORTAL_INFRAHUB_PASSWORD` once, and keeps it on later runs;
  - `init-portal-account` creates the account only when it is missing, creates a token only when
    `PORTAL_INFRAHUB_TOKEN` is empty, and never prints secret values.

  Mock the SDK client the same way `tests/unit/test_tasks_secrets.py` does.
- [X] T013 Add `"PORTAL_INFRAHUB_PASSWORD": lambda: secrets.token_urlsafe(32)` to `required_values` in
  `_initialize_secrets` in `tasks.py`. Do not add it to `COMPOSE_REQUIRED_SECRET_NAMES`. Add empty
  `PORTAL_INFRAHUB_PASSWORD=` and `PORTAL_INFRAHUB_TOKEN=` lines to `.env.example`.
- [X] T014 [P] Create `portal_permissions.yml` at the repository root with the object YAML in
  [data-model.md](./data-model.md#infrahub-accounts-and-permissions):
  - the `CoreAccountGroup` named `Backstage portal`;
  - the `CoreAccountRole` named `Backstage portal writer`;
  - five `CoreObjectPermission` entries for create and update, and one for `Core:ProposedChange` create.
    All use the decision `allow_other`.

  Check it with `uv run infrahubctl object validate portal_permissions.yml`.
- [X] T015 Add an `init-portal-account` invoke task to `tasks.py`. It is idempotent, and each step happens
  only when needed:
  1. Create the `CoreAccount` named `backstage-portal`, of type `User`, with `PORTAL_INFRAHUB_PASSWORD`, if
     it is missing.
  2. Add it to the group `Backstage portal`.
  3. Sign in as that account with the SDK and call `InfrahubAccountTokenCreate(data: { name: "backstage-portal" })`,
     only when `PORTAL_INFRAHUB_TOKEN` is empty in `.env`.
  4. Write the token with `set_key`.
  5. Run `docker compose … up -d --force-recreate portal` when Docker is available.

  Use typed SDK calls, following the protocol rules of constitution principle III.
- [X] T016 Make `_load_infrahub_content` in `tasks.py` run `infrahubctl object load portal_permissions.yml`
  after `triggers.yml`. Make `load` call `init-portal-account` after `_load_infrahub_content`.
  `sandbox-setup` loads `portal_permissions.yml`, but does not create the account (risk K-1).
- [X] T017 Run quickstart step 2 on the local stack, and record the result in
  `specs/010-backstage-service-portal/research.md` under R12. It checks that the token can create a branch,
  write on it and open a proposed change on it, and cannot write on `main`. This resolves risk K-2. If more
  permissions are needed, add the smallest one to `portal_permissions.yml` and record why.

### Image and Compose service

- [X] T018 Create `Dockerfile.portal` at the repository root:
  - **Stage 1** (`node:24-trixie-slim`): `corepack enable`, `yarn install --immutable`, `yarn tsc` and
    `yarn backstage-cli repo build --all`, all in `portal/`.
  - **Stage 2**: unpack `packages/backend/dist/skeleton.tar.gz`, then run
    `yarn workspaces focus --all --production`.
  - **Stage 3**: unpack `bundle.tar.gz`, copy the app-config files, `catalog/` and `templates/`, set
    `USER node` and `EXPOSE 7007`, and run
    `CMD ["node","packages/backend","--config","app-config.yaml","--config","app-config.production.yaml"]`.

  Install `python3`, `g++` and `make` only in the build stages, for `better-sqlite3`.
- [X] T019 Add the `portal` service to `docker-compose.override.yml` exactly as in
  [contracts/portal-runtime.md](./contracts/portal-runtime.md#compose-service). Keep `service-catalog` until
  T077.
- [X] T020 Make the backend start without `PORTAL_INFRAHUB_TOKEN`:
  - In `portal/packages/backend/src/index.ts`, log a warning at start-up when the token is empty.
  - In `portal/plugins/scaffolder-backend-module-avd/src/client.ts`, refuse every `avd:*` action with
    "The portal has no Infrahub token. Run `uv run invoke load`."

### Custom backend actions (contracts/scaffolder-actions.md)

- [X] T021 Create the shared helpers in `portal/plugins/scaffolder-backend-module-avd/src/client.ts`:
  - a typed GraphQL request function that uses the `@opsmill/backstage-plugin-infrahub-node` client, with a
    30-second timeout per request;
  - typed interfaces for every response the actions read;
  - `errorMessage(step, subject)`, which keeps raw GraphQL errors out of user messages and writes them to
    the step log;
  - `externalAddress()`.
- [X] T022 [P] Write the tests first in
  `portal/plugins/scaffolder-backend-module-avd/src/actions/preflight.test.ts`. Cover:
  - an existing branch, and an existing branch with `reuseBranch`;
  - an invalid branch slug;
  - a name conflict on each kind in data-model.md;
  - a VLAN ID conflict within an L2 domain;
  - a bad CIDR (`10.0.0.300/24`, `10.0.0.1`, `10.0.0.1/32`);
  - several conflicts reported in one message;
  - a dry run that sends no request.
- [X] T023 [P] Write the tests first in
  `portal/plugins/scaffolder-backend-module-avd/src/actions/generatorRun.test.ts`. Cover:
  - an unknown generator;
  - a run for the whole group (no `nodes`);
  - a run for the given nodes;
  - success, failure, failure with `continueOnFailure`, and timeout ("result unknown");
  - the poll interval;
  - a dry run.
- [X] T024 [P] Write the tests first in
  `portal/plugins/scaffolder-backend-module-avd/src/actions/generatorAwaitTrigger.test.ts`. Cover:
  - a task that appears after several polls;
  - no task within `appearTimeout`;
  - a task of a different generator, which is ignored;
  - failure and timeout;
  - a dry run.
- [X] T025 [P] Write the tests first in
  `portal/plugins/scaffolder-backend-module-avd/src/actions/proposedChangeOpen.test.ts`. Cover:
  - the mutation is sent to the source branch, not to `main`;
  - `destination_branch` comes from `infrahub.defaultBranch`;
  - the `url` and `infrahubUrl` outputs use the external address;
  - a refused mutation;
  - a dry run.

  Removed with the action in Phase 10 (T094).
- [X] T026 Implement `avd:preflight:check` in
  `portal/plugins/scaffolder-backend-module-avd/src/actions/preflight.ts`, following
  [contracts/scaffolder-actions.md](./contracts/scaffolder-actions.md#avdpreflightcheck). Put the branch slug
  and validity rules in `portal/plugins/avd-common/src/branchName.ts`, with tests in
  `portal/plugins/avd-common/src/branchName.test.ts`. The form fields reuse them (T037). The name checks
  moved to `infrahub:node:assertabsent` steps in Phase 10 (T096).
- [X] T027 Implement `avd:generator:run` in
  `portal/plugins/scaffolder-backend-module-avd/src/actions/generatorRun.ts`. Submit
  `CoreGeneratorDefinitionRun` with `wait_until_completion: false`, then poll `InfrahubTask(ids:)`.
- [X] T028 Implement `avd:generator:await-trigger` in
  `portal/plugins/scaffolder-backend-module-avd/src/actions/generatorAwaitTrigger.ts`. Poll
  `InfrahubTask(related_node__ids:, branch:)` and match the generator by workflow or title.
- [X] T029 Implement `avd:proposedchange:open` in
  `portal/plugins/scaffolder-backend-module-avd/src/actions/proposedChangeOpen.ts`. Replaced by the plugin
  action `infrahub:proposedchange:create` in Phase 10 (T094).
- [X] T030 Register the four actions in `portal/plugins/scaffolder-backend-module-avd/src/module.ts` with
  `createBackendModule({ pluginId: 'scaffolder', moduleId: 'avd' })`, and export the module from `src/index.ts`.
- [X] T031 Find the Infrahub web interface path for a task on 1.12.5 (risk K-8). Set `taskUrl` in
  `generatorRun.ts` and `generatorAwaitTrigger.ts` to that path, or remove the output and its line in
  `contracts/scaffolder-actions.md`.

### Smoke test of the image

- [X] T032 Extend `scripts/smoke_images.sh` with an optional portal image argument. When it is given:
  1. start the image with `--network none`;
  2. wait for `/.backstage/health/v1/readiness`;
  3. call `GET /api/scaffolder/v2/actions` with a guest token from `/api/auth/guest/refresh`;
  4. check that the four `avd:*` actions and the ten `infrahub:*` actions are listed.

  The Streamlit check stays until T079.

**Checkpoint**:

- `uv run invoke load` creates the account and the token.
- `docker compose ps` shows `portal` as healthy.
- `http://localhost:7007` signs in as guest.
- `cd portal && yarn backstage-cli repo test` passes.

---

## Phase 3: User Story 1 - Create an EVPN tenant from the portal (Priority: P1) 🎯 MVP

**Goal**: a requester creates a tenant on a new branch. The portal runs the AVD generators, reports their
real result and links to the proposed change.

**Independent test**: [quickstart](./quickstart.md#3-run-each-workflow-user-stories-1-to-3-5) rows "Create
Tenant" and "Create Tenant again", and the row for a name with spaces and capitals.

### Tests for User Story 1

- [X] T033 [P] [US1] Write the tests first in
  `portal/plugins/scaffolder-module-avd/src/fields/AvdUniqueName.test.tsx` and
  `portal/plugins/scaffolder-module-avd/src/fields/AvdBranchName.test.tsx`. Cover:
  - a free name;
  - a taken name, using a mocked proxy fetch that returns `count: 1`;
  - `scopeField` adding a filter from `context.formData`;
  - the derived branch slug;
  - an empty slug;
  - an existing branch, with and without `reuseBranch`;
  - Infrahub unreachable, which shows "Cannot reach Infrahub" and not a free name.
- [X] T034 [P] [US1] Add a dry-run test for `portal/templates/create-tenant.yaml` in
  `portal/packages/backend/src/templates.test.ts`. It loads the template, runs it through the scaffolder
  dry-run API with sample values, and checks the step order and the rendered mutation inputs.

### Implementation for User Story 1

- [X] T035 [P] [US1] Create the typed proxy fetch helper in
  `portal/plugins/scaffolder-module-avd/src/infrahubFetch.ts`. It uses `discoveryApi` and `fetchApi` from
  `context.apiHolder`, and posts to `<proxy>/infrahub/graphql/<defaultBranch>`. It is not a hook, because
  validators cannot call hooks (research R8).
- [X] T036 [US1] Implement `AvdUniqueName` in `portal/plugins/scaffolder-module-avd/src/fields/AvdUniqueName.tsx`,
  with the options `kind`, `attribute` and `scopeField` and an async validator. Follow
  [contracts/portal-runtime.md](./contracts/portal-runtime.md#form-fields).
- [X] T037 [US1] Implement `AvdBranchName` in `portal/plugins/scaffolder-module-avd/src/fields/AvdBranchName.tsx`.
  It shows `<prefix><slug(sourceField)>`, with the slug and validity rules imported from
  `@internal/backstage-plugin-avd-common` (T026). It checks that the branch does not exist unless
  `reuseBranch` is set.
- [X] T038 [US1] Register the fields with `FormFieldBlueprint` in
  `portal/plugins/scaffolder-module-avd/src/alpha.tsx`, inside
  `createFrontendModule({ pluginId: 'scaffolder' })`, and export them from `src/index.ts`.
- [X] T039 [US1] Write `portal/templates/create-tenant.yaml`, following
  [contracts/templates.md](./contracts/templates.md#create-tenant). It has:
  - the parameters `name` (`AvdUniqueName`, `kind: EvpnTenant`), `macVrfVniBase`, `fabrics`
    (`InfrahubNodePicker`, `type: array`, `branch` set to the default branch) and `reuseBranch`;
  - the steps `names`, `check`, `branch`, `tenant`, `gen-hostvar`, `gen-structured` and `pc`;
  - outputs with a link and one text line per generator result.
- [X] T040 [US1] Run the "Create Tenant" rows of the quickstart on the local stack. Record any change to
  the template in `portal/templates/create-tenant.yaml`.

**Checkpoint**: Create Tenant works end to end and rejects a duplicate before creating a branch.

---

## Phase 4: User Story 2 - Add a network segment from the portal (Priority: P1)

**Goal**: a requester adds a VLAN, and optionally a VRF and an SVI, on a new branch, with generators and a
proposed change.

**Independent test**: the quickstart rows "Add Network Segment" (with and without a VRF name, and with
invalid input).

### Tests for User Story 2

- [X] T041 [P] [US2] Write the tests first in
  `portal/plugins/scaffolder-module-avd/src/fields/AvdCidr.test.tsx`:
  - `10.1.1.1/24` is accepted;
  - `10.0.0.300/24`, `10.0.0.1`, `10.0.0.1/32`, `10.0.0.0/24` (a network address) and IPv6 are rejected
    with a message.
- [X] T042 [P] [US2] Add dry-run cases for `portal/templates/add-network-segment.yaml` to
  `portal/packages/backend/src/templates.test.ts`. With a VRF name, the `vrf` and `svi` steps run. Without
  one, they are skipped and the output text states that the SVI needs a VRF.

### Implementation for User Story 2

- [X] T043 [US2] Implement `AvdCidr` in `portal/plugins/scaffolder-module-avd/src/fields/AvdCidr.tsx`, with a
  parser rather than a regular expression, and register it in `src/alpha.tsx`.
- [X] T044 [US2] Write `portal/templates/add-network-segment.yaml`, following
  [contracts/templates.md](./contracts/templates.md#add-network-segment):
  - **Parameters**:
    - `name` (`AvdUniqueName`, `kind: IpamVLAN`);
    - `tenant` (picker);
    - `vlanId` (1 to 4094, default 100, `AvdUniqueName` with `kind: IpamVLAN`, `attribute: vlan_id`,
      `scopeField: l2domain`);
    - `gateway` (`AvdCidr`);
    - `vrfName` (`AvdUniqueName`, `kind: IpamVRF`, optional);
    - `vrfVni`, shown only when `vrfName` is set, through JSON Schema `dependencies`;
    - `l2domain`, required;
    - `fabric` and `reuseBranch`.
  - **Steps**: `vrf` and `svi` carry `if: ${{ parameters.vrfName }}`. `svi` uses the IDs returned by `vrf`
    and `vlan`. The VRF namespace is `{ hfid: ["default"] }`.
  - **Proposed change description**: names the tenant, the fabric, the VLAN ID, the gateway and the requester.
- [X] T045 [US2] Run the "Add Network Segment" rows of the quickstart on the local stack.

**Checkpoint**: User Stories 1 and 2 both work on their own.

---

## Phase 5: User Story 3 - Add a server to a compute rack (Priority: P2)

**Goal**: a requester adds a server from a template to a compute rack. The portal waits for the cabling
generator that the trigger starts.

**Independent test**: the quickstart row "Add Server".

### Tests for User Story 3

- [X] T046 [P] [US3] Write the tests first in
  `portal/plugins/scaffolder-module-avd/src/fields/AvdComputeRackPicker.test.tsx`:
  - only racks with `rack_type` compute are listed;
  - each label is `<rack> (<pod>)`;
  - the stored value is the rack ID;
  - an empty list states that no compute rack exists.

  Removed with the field in Phase 10 (T098).
- [X] T047 [P] [US3] Add a dry-run case for `portal/templates/add-server.yaml` to
  `portal/packages/backend/src/templates.test.ts`. Check that the `server` step sends
  `ComputePhysicalServerCreate`, not `Upsert`, with `member_of_groups` and `status: provisioning`.

### Implementation for User Story 3

- [X] T048 [US3] Implement `AvdComputeRackPicker` in
  `portal/plugins/scaffolder-module-avd/src/fields/AvdComputeRackPicker.tsx`. It sends the query
  `LocationRack(rack_type__value: "compute") { edges { node { id name { value } pod { node { name { value } } } } } }`
  on the default branch, with a typed response, and is registered in `src/alpha.tsx`. Replaced by an
  `InfrahubNodePicker` with `labelTemplate` in Phase 10 (T098).
- [X] T049 [US3] Write `portal/templates/add-server.yaml`, following
  [contracts/templates.md](./contracts/templates.md#add-server):
  - **Parameters**: `name` (`AvdUniqueName`, `kind: ComputePhysicalServer`), `rack` (`AvdComputeRackPicker`),
    `template` (`InfrahubNodePicker`, `kind: TemplateComputePhysicalServer`) and `reuseBranch`.
  - **Steps**: `names`, `group`, `check`, `branch`, `server`, `gen-cabling` (`avd:generator:await-trigger`
    with `appearTimeout: 120`) and `pc`.
  - **Outputs**: links to the server and to the proposed change.

  The steps are now `free-name`, `check`, `branch`, `server`, `gen-cabling` and `pc` (Phase 10, T095 to
  T098).
- [X] T050 [US3] Run the "Add Server" row of the quickstart on the local stack. Record the measured time
  until the cabling task appears (risk K-3) in `specs/010-backstage-service-portal/research.md` under R6.
  Adjust `appearTimeout` if needed.

**Checkpoint**: User Stories 1, 2 and 3 work on their own.

---

## Phase 6: User Story 4 - View the state of the fabrics (Priority: P2)

**Goal**: a home page with fabrics, tenants, VRFs, device counts and open proposed changes, for a branch
the user chooses.

**Independent test**: [quickstart step 4](./quickstart.md#4-check-the-visibility-pages-user-stories-4-and-5),
first item.

### Tests for User Story 4

- [X] T051 [P] [US4] Write the tests first in `portal/plugins/avd/src/components/BranchSelector.test.tsx`:
  - the list is fetched again each time the selector opens;
  - a branch created after the first fetch appears;
  - choosing a branch calls `setInfrahubBranch`.
- [X] T052 [P] [US4] Write the tests first in `portal/plugins/avd/src/home/deviceCounts.test.ts`:
  - counts by role for `super_spine`, `spine`, `leaf` and `l2leaf`, and the total;
  - the "run the fabric generators" message when there are no devices.

### Implementation for User Story 4

- [X] T053 [P] [US4] Define the typed queries and response interfaces for the home page in
  `portal/plugins/avd/src/queries/home.ts`:
  - fabrics;
  - tenants with their VNI base and fabric names;
  - VRFs with their VNI and tenant;
  - `DcimDevice(role__values: [...]) { count edges { node { role { value } } } }`.

  Base them on `service_catalog/utils/api.py:115-240` and `service_catalog/pages/0_Dashboard.py:241-272`.
- [X] T054 [US4] Implement `BranchSelector` in `portal/plugins/avd/src/components/BranchSelector.tsx`, using
  `useInfrahubBranches` and `setInfrahubBranch` from `@opsmill/backstage-plugin-catalog-module-infrahub`.
  Add it to the sidebar with `NavContentBlueprint` in `portal/packages/app/src/modules/nav.tsx`.
- [X] T055 [P] [US4] Implement the widget components in `portal/plugins/avd/src/home/`:
  - `FabricsCard.tsx`, with "View in Infrahub" links built from `infrahub.externalAddress`;
  - `TenantsCard.tsx`;
  - `VrfsCard.tsx`;
  - `DeviceCountsCard.tsx`.

  Each one uses `useInfrahubQuery` on the chosen branch, and shows its own error message without blocking
  the others.
- [X] T056 [US4] Register the four widgets with `HomePageWidgetBlueprint` in `portal/plugins/avd/src/alpha.tsx`,
  inside `createFrontendModule({ pluginId: 'home' })`.
- [X] T057 [US4] Configure the home page at `/` in `portal/app-config.yaml` and
  `portal/app-config.production.yaml`. Use `defaultConfig` with the four AVD widgets and
  `InfrahubOpenProposedChanges`, all with `movable`, `deletable` and `resizable` set to `false`.
- [X] T058 [US4] Run quickstart step 4, first item, on `main` and on a branch from Phase 3.

**Checkpoint**: the home page matches Infrahub on two branches without a reload.

---

## Phase 7: User Story 5 - View a fabric's design and cabling, and regenerate it (Priority: P3)

**Goal**: fabric pages with settings, design quantities, tenants, the design and cabling diagrams, and a
"Generate" action.

**Independent test**: [quickstart step 4](./quickstart.md#4-check-the-visibility-pages-user-stories-4-and-5),
second item, and the quickstart row "Generate from a fabric's page".

### Tests for User Story 5

- [X] T059 [P] [US5] Write the tests first in `portal/plugins/avd/src/fabric/summary.test.ts`. Use
  `device_designs` quantities, not existing devices. Cover:
  - the totals, super-spines, spines, racks, L3 leaves and L2 leaves;
  - pods with role `fabric` left out of the spine and rack totals;
  - MLAG pairs as the L3 leaf count divided by 2.

  Base them on `service_catalog/pages/4_Fabric_View.py:538-574`.
- [X] T060 [P] [US5] Write the tests first in `portal/plugins/avd/src/fabric/cablingLayout.test.ts`:
  - rows ordered `super_spine`, `spine`, `leaf`, `l2leaf`, then servers;
  - parallel links between two devices merged into one edge labelled `Nx`, with the width capped at 4;
  - links without two device endpoints dropped;
  - only devices and servers of the chosen fabric kept (research R10).
- [X] T061 [P] [US5] Write the tests first in `portal/plugins/avd/src/fabric/designGraph.test.ts`:
  - the fabric at depth 0, pods at 1, racks at 2 and `l2leaf` devices at 3;
  - rack labels `type | NL3+NL2`;
  - the output shape that `InfrahubGraph` accepts.
- [X] T062 [P] [US5] Add a dry-run case for `portal/templates/generate-fabric.yaml` to
  `portal/packages/backend/src/templates.test.ts`.

### Implementation for User Story 5

- [X] T063 [P] [US5] Define the typed fabric queries in `portal/plugins/avd/src/queries/fabric.ts`:
  - the topology query, from `service_catalog/pages/4_Fabric_View.py:42-123`, with `MlagDomain` filtered to
    the fabric;
  - the cabling queries, from `service_catalog/pages/4_Fabric_View.py:269-535`, with servers limited to the
    fabric's racks and link IDs read in batches of 10. A failed batch is reported, not skipped silently.
- [X] T064 [US5] Implement `summary.ts`, `designGraph.ts` and `cablingLayout.ts` in
  `portal/plugins/avd/src/fabric/` as pure functions, so the tests in T059 to T061 pass.
- [X] T065 [P] [US5] Implement `portal/plugins/avd/src/fabric/DesignTab.tsx`, which draws `designGraph()`
  output with `InfrahubGraph`.
- [X] T066 [P] [US5] Implement `portal/plugins/avd/src/fabric/CablingTab.tsx`, which draws `cablingLayout()`
  output with `@xyflow/react`. The diagram can be panned and zoomed, and a caption gives the device,
  connection and link counts. The diagram is drawn with `InfrahubGraph` since Phase 10 (T100).
- [X] T067 [P] [US5] Implement `portal/plugins/avd/src/fabric/SettingsTab.tsx` and
  `portal/plugins/avd/src/fabric/TenantsTab.tsx`. Their content is listed in User Story 5 and
  `4_Fabric_View.py:577-641`.
- [X] T068 [US5] Implement `portal/plugins/avd/src/fabric/FabricPage.tsx`:
  - the summary metrics;
  - the four tabs;
  - a "Generate" button that links to
    `/create/templates/default/generate-fabric?formData=<url-encoded {"fabric": id, "branch": suggested}>`,
    where the suggested branch is `generate-<slug(fabric)>-<YYYYmmdd-HHMM>`. Since Phase 10 (T103),
    `fabric` is `{ id, label }`.

  Also implement `portal/plugins/avd/src/fabric/FabricListPage.tsx`.
- [X] T069 [US5] Register the pages with `PageBlueprint` in `portal/plugins/avd/src/alpha.tsx`:
  `/fabrics`, titled "Fabrics" and shown in the sidebar, and `/fabrics/:fabric`. Export the plugin from
  `src/index.ts`.
- [X] T070 [US5] Write `portal/templates/generate-fabric.yaml`, following
  [contracts/templates.md](./contracts/templates.md#generate-fabric). It has the parameters `fabric` and
  `branch` (`AvdBranchName` in free-text mode), and the steps `names`, `check`, `branch`, `gen-fabric` and
  `pc`. The output text states that triggers continue with the pod, rack, hostvar and structured config
  generators. Phase 10 (T097) removed the `names` step.
- [X] T071 [US5] Run quickstart step 4, second item, and the "Generate" row, for `Fabric-L3LS` and one
  `l2ls` fabric.

**Checkpoint**: every Streamlit page has its Backstage equivalent (SC-001).

---

## Phase 8: User Story 6 - Run and ship the portal without Streamlit (Priority: P1)

**Goal**: the portal is built, tested and published. Streamlit is gone from the code, the dependencies,
CI and the documentation.

**Independent test**: [quickstart steps 1, 6 and 7](./quickstart.md).

**Depends on**: Phases 3 to 7 being complete (research R15: remove only after parity).

### Tests for User Story 6

- [X] T072 [P] [US6] Write the integration test `tests/integration/test_portal_workflows.py`:
  - **Set-up:**
    - Reuse the stack fixtures in `tests/integration/conftest.py` and `tests/integration/stack.py`.
    - Load `portal_permissions.yml` and create the portal account and its token.
    - Start the portal image built from `Dockerfile.portal` on the stack's network.
  - **Runs:** through `POST /api/scaffolder/v2/tasks` with a guest token, run Create Tenant, Add Network
    Segment with and without a VRF, and Add Server.
  - **Assertions:**
    - the branch, the nodes and the proposed change exist;
    - the generator results match the `InfrahubTask` conclusions;
    - a second Create Tenant with the same name fails before a branch is created.

  Mark it `e2e`, and add an entry to `tests/integration/README.md`.
- [X] T073 [P] [US6] Extend `scripts/smoke_images.sh` to run every template in `portal/templates/` through
  `POST /api/scaffolder/v2/dry-run` against the portal image, and fail on any error.

### Removal of Streamlit

> **Reverted 2026-12-14**: T074 to T080 were done and then undone. The Streamlit application, `Dockerfile.catalog`, its tests, dependencies, Compose service, CI smoke check and image are restored as they are on `main`. `scripts/smoke_images.sh` takes both the portal and the Streamlit image.

- [X] T074 [US6] Delete `service_catalog/` (all 12 files, including `.streamlit/config.toml`) and
  `Dockerfile.catalog`.
- [X] T075 [US6] Delete `tests/unit/test_service_catalog_client.py` and
  `tests/unit/test_generator_cascade_contract.py`. The second one only reads `service_catalog/utils/api.py`.
- [X] T076 [US6] Edit `pyproject.toml`:
  - remove `streamlit-flow-component>=1.6.1` from `[project.dependencies]`;
  - remove the `catalog` dependency group;
  - remove `service_catalog` from the ruff `exclude` list.

  Keep `python-dotenv`. Run `uv lock` and confirm that `uv tree | grep -i streamlit` prints nothing.
- [X] T077 [US6] Remove the `service-catalog` service from `docker-compose.override.yml`.
- [X] T078 [US6] Edit `.github/workflows/ci.yml` (`image-smoke`, lines 49 to 74),
  `.github/workflows/publish-images.yml` and `.github/file-filters.yml`, so that they build, smoke-test and
  publish `Dockerfile.portal` as `opsmill/infrahub-arista-avd/portal`, tagged with the commit SHA and
  `latest`, instead of `Dockerfile.catalog` and `.../service-catalog`.
- [X] T079 [US6] Remove the Streamlit block, lines 15 to 31, from `scripts/smoke_images.sh`, and make the
  portal image argument required. Update the callers in `.github/workflows/ci.yml`.
- [X] T080 [P] [US6] Remove the Streamlit entries from `.gitignore` (lines 220 and 221) and from
  `.vale/config/vocabularies/OpsMill/accept.txt` (line 21). Add `Backstage` to the Vale vocabulary if
  `invoke lint-prose` flags it.

### Documentation

- [X] T081 [P] [US6] Rewrite the four how-to guides for the Backstage forms. Each guide lists:
  - the form fields;
  - the checks before writing;
  - the generator results the portal reports;
  - the "Reuse the branch" option.

  The guides are:
  - `docs/docs/how-to/add-network-segment.md`
  - `docs/docs/how-to/add-server.md`
  - `docs/docs/how-to/create-tenant.md`
  - `docs/docs/how-to/regenerate-fabric.md`, which uses the fabric page's "Generate" button
- [X] T082 [P] [US6] Update the other pages that describe the portal:
  - `docs/docs/quick-start.md`: the portal on port 7007, the guest sign-in, and `invoke load` creating the
    portal account;
  - `docs/docs/troubleshooting.md`: replace the Streamlit section at lines 190 to 216 with portal checks
    (the health endpoint, a missing token, "did not start" results);
  - `docs/docs/home.md`;
  - `docs/docs/supported-capabilities.md`;
  - `docs/docs/developer-guide/architecture.md`, `docs/docs/developer-guide/concepts.md` and
    `docs/docs/developer-guide/index.md`;
  - `docs/docs/developer-guide/avd/debugging.md`;
  - `docs/docs/how-to/upgrade-avd-version.md`.

  Use relative links only, as AGENTS.md requires.
- [X] T083 [P] [US6] Add `docs/docs/developer-guide/portal.md`, which covers:
  - the `portal/` layout;
  - the three internal packages;
  - how to add a template and a custom action;
  - local development (`cd portal && yarn start`);
  - upgrading Backstage and the `@opsmill` packages.

  Add it to `docs/sidebars.ts` under the developer guide, keeping the sidebar key `aristaAvdSidebar`.
- [X] T084 [P] [US6] Update `docs/docs/public-sandbox.md`:
  - the portal image name;
  - the `generic-app` settings `PORTAL_PORT=8080`, `PORTAL_BASE_URL`, `INFRAHUB_ADDRESS`, `INFRAHUB_UI_URL`
    and `DEFAULT_BRANCH`;
  - the guest sign-in;
  - the service account as the author.

  State that the way to pass `PORTAL_INFRAHUB_TOKEN` in the sandbox is not decided yet (risk K-1).
- [X] T085 [P] [US6] Update `README.md` at lines 16, 42, 49, 89 to 94 and 104 to 105, and `AGENTS.md`:
  - the repository layout entry for `portal/`;
  - the portal commands (`cd portal && yarn install --immutable`, `yarn tsc`, `yarn backstage-cli repo test`);
  - `uv run invoke init-portal-account`;
  - the service portal line, now Backstage;
  - lines 56 to 57 and 149.
- [X] T086 [US6] Add the changelog fragment `changelog/+backstage-portal.changed.md`. It states that the
  Backstage portal replaces the Streamlit service catalog, at a new address and port, with the guest
  sign-in and the `backstage-portal` account. Label the pull request `changes/minor`.

**Checkpoint**: quickstart step 7 prints nothing, and CI builds and publishes the portal image.

---

## Phase 9: Polish and cross-cutting concerns

- [X] T087 Run `uv run invoke lint` (ruff, mypy, yamllint, rumdl and Vale) and `uv run pytest tests/unit`,
  and fix every finding.
- [X] T088 Run `cd portal && yarn tsc && yarn backstage-cli repo lint && yarn backstage-cli repo test`, and
  fix every finding.
- [ ] T089 Run the integration suite with `$infrahub-run-integration-tests`, including
  `tests/integration/test_portal_workflows.py`. Record the tested branch and commit in the pull request.
- [X] T090 Run every step of [quickstart.md](./quickstart.md) on a fresh clone and a fresh stack
  (`uv run invoke destroy`, `init-secrets`, `start`, `load`), including step 5 (failure reporting).
- [X] T091 Update the Assumptions and Dependencies in `specs/010-backstage-service-portal/spec.md`, and the
  risks table in `specs/010-backstage-service-portal/plan.md`, with what implementation found: K-2, K-3 and
  K-8 resolved or not.
- [ ] T092 Public sandbox (blocked by risk K-1). After the sandbox maintainers say how a generated token
  reaches the `generic-app` component, and whether anonymous reads are allowed:
  - add the account creation to `sandbox_setup` in `tasks.py`;
  - finish `docs/docs/public-sandbox.md`;
  - confirm that the portal is served at the address that serves the Streamlit portal today (FR-032).

---

## Dependencies and execution order

### Phase dependencies

- **Phase 1 (Setup)**: no dependencies.
- **Phase 2 (Foundational)**: depends on Phase 1, and blocks every user story.
  - T017 depends on T014 to T016.
  - T026 to T029 depend on T021 and on their own tests (T022 to T025).
- **Phases 3 to 7 (US1 to US5)**: each depends on Phase 2 only.
  - US2, US3 and US5 reuse the form fields from US1 (T035 to T038). Build US1 first, or move T035 to T038
    ahead when stories are built in parallel.
- **Phase 8 (US6)**: depends on Phases 3 to 7, because Streamlit is removed only after parity.
  - The documentation tasks T081 to T085 can start once their story is complete.
- **Phase 9 (Polish)**: depends on Phase 8. T092 also depends on risk K-1 being answered.

### Story dependencies

| Story | Depends on | Reuses |
|---|---|---|
| US1 Create Tenant (P1) | Phase 2 | none |
| US2 Add Network Segment (P1) | Phase 2 | US1 fields `AvdUniqueName` and `AvdBranchName` |
| US3 Add Server (P2) | Phase 2 | US1 fields; `avd:generator:await-trigger` |
| US4 Home page (P2) | Phase 2 | none |
| US5 Fabric view (P3) | Phase 2 | US1 `AvdBranchName`; US4 `BranchSelector` |
| US6 Ship and remove Streamlit (P1) | US1 to US5 | Every portal package |

### Within each story

The order is: tests, then queries and pure functions, then components, fields or actions, then the
template or page wiring, then the quickstart run.

---

## Parallel examples

```text
# Phase 2: the four action test files at once
T022 preflight.test.ts | T023 generatorRun.test.ts | T024 generatorAwaitTrigger.test.ts | T025 proposedChangeOpen.test.ts

# User Story 1: field tests and the template dry-run test at once
T033 AvdUniqueName/AvdBranchName tests | T034 create-tenant dry run | T035 infrahubFetch.ts

# User Story 5: the three pure-function test files, then the tab components
T059 summary.test.ts | T060 cablingLayout.test.ts | T061 designGraph.test.ts
T065 DesignTab.tsx | T066 CablingTab.tsx | T067 SettingsTab.tsx and TenantsTab.tsx

# User Story 6: the documentation pages
T081 how-to guides | T082 other pages | T083 developer guide | T084 public sandbox | T085 README and AGENTS
```

US4 (home page) and US1 to US3 (forms) share no files after Phase 2, so two people can build them at the
same time.

---

## Implementation strategy

### Smallest useful increment (User Story 1)

1. Phase 1 and Phase 2. The portal runs, the account exists and the actions are tested.
2. Phase 3: Create Tenant.
3. Stop and check the quickstart rows for Create Tenant. This proves the whole request path: check, branch,
   write, generators and proposed change. Every other form reuses it.

### Incremental delivery

1. US1, then US2, then US3: the three request forms.
2. US4, then US5: the visibility pages.
3. US6: remove Streamlit and ship. Until this phase, both portals run side by side in the local stack only,
   and are not released.
4. Phase 9: validation, and the sandbox when K-1 is answered.

---

## Implementation status (2026-12-10)

- T071 was completed in the second test round: on `Fabric-L2LS` it showed that `l2spine` and the other
  non-L3LS roles were missing from the counts and the cabling rows, which `plugins/avd/src/roles.ts` fixes.
- Open: T089 (the
  `$infrahub-run-integration-tests` skill is not available in this environment; the portal workflow test
  ran against the local Compose stack instead), T092 (blocked by risk K-1).
- Changed during implementation, and recorded in the contracts and in research R17:
  - a fifth action, `avd:nodes:labels`, gives templates the chosen nodes' names;
  - Add Server references the `servers` group by name, without a read step;
  - Create Tenant checks "at least one fabric" in a step instead of in the form;
  - T034, T042, T047 and T062 are covered by `portal/packages/backend/src/templates.test.ts` (structure)
    and by the template dry runs in `scripts/smoke_portal.cjs`, instead of a dry-run test inside Jest;
  - T072 runs against the local Compose stack rather than a testcontainer stack.
- Changed on 2026-12-15 with plugin release 0.2.1: see Phase 10.

## Notes

- Never hand-edit generated files. This feature changes none (no schema, query model or protocol changes).
- Commit after each task or logical group, using the git identity configured for the workspace.
- `[P]` tasks touch different files. Tasks without `[P]` in the same story edit shared files, such as
  `src/alpha.tsx` and `templates.test.ts`, so run them in order.

---

## Phase 10: Plugin release 0.2.1

**Purpose**: move the portal from the `@opsmill/backstage-plugin-*` packages 0.1.0 to 0.2.1
([release v0.2.1](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.2.1),
[changelog](https://github.com/opsmill/infrahub-backstage/blob/v0.2.1/CHANGELOG.md)), and use the plugin
features that replace custom code. What was adopted and what was not, with the reasons, is in the 2026-12-15
clarification in [spec.md](./spec.md#session-2026-12-15-plugin-release-021) and in
[research R18](./research.md#r18-plugin-release-021). `infrahub:generators:await`, the `account` input,
`infrahub.requestTimeoutSeconds` and the catalog ingestion features were not adopted, so no task covers them.

- [X] T093 Pin every `@opsmill/backstage-plugin-*` package to exactly `0.2.1` in
  `portal/packages/app/package.json`, `portal/packages/backend/package.json`,
  `portal/plugins/avd/package.json`, `portal/plugins/scaffolder-module-avd/package.json` and
  `portal/plugins/scaffolder-backend-module-avd/package.json`, and update `portal/yarn.lock`.
- [X] T094 Open every proposed change with `infrahub:proposedchange:create` in the four templates
  ([#87](https://github.com/opsmill/infrahub-backstage/issues/87)). Delete
  `src/actions/proposedChangeOpen.ts` and its test from `portal/plugins/scaffolder-backend-module-avd/`, and
  remove the action from `src/module.ts`. Add `CoreProposedChangeCreate` to
  `infrahub.actions.allowedMutations` in `portal/app-config.yaml`.
- [X] T095 [US3] Create the server in `portal/templates/add-server.yaml` with `infrahub:node:upsert` and
  `mode: create` ([#89](https://github.com/opsmill/infrahub-backstage/issues/89)). Pass
  `${{ steps.server.output.id }}` to `gen-cabling`, and use `${{ steps.server.output.url }}` for the
  "View server" link.
- [X] T096 Check names with `infrahub:node:assertabsent` steps before `avd:preflight:check`
  ([#89](https://github.com/opsmill/infrahub-backstage/issues/89)): `free-name` in Create Tenant, Add Network
  Segment and Add Server, and `free-vlan-id` and `free-vrf` (with `if: ${{ parameters.vrfName }}`) in Add
  Network Segment. Remove the `checks` input, its existence query and its tests from
  `src/actions/preflight.ts` and `src/actions/preflight.test.ts`, and the `check-vrf` step.
- [X] T097 Make every single-node `InfrahubNodePicker` `type: object` with `defaultBranch: true` and
  `storeLabel: true` ([#93](https://github.com/opsmill/infrahub-backstage/issues/93)). Send
  `${{ parameters.<field>.id }}` to Infrahub and write `${{ parameters.<field>.label }}` into the
  descriptions. Remove the `avd:nodes:labels` steps from Add Network Segment (`tenant-name`, `fabric-name`)
  and Generate Fabric (`names`). In Create Tenant, set `defaultBranch: true` and `minItems: 1` on the fabrics
  field, list it in `required`, and keep the `names` step
  ([#92](https://github.com/opsmill/infrahub-backstage/issues/92)).
- [X] T098 [US3] Replace `AvdComputeRackPicker` with an `InfrahubNodePicker` that sets
  `kind: LocationRack`, `filters: { rack_type__value: compute }` and
  `labelTemplate: '{name.value} ({pod.node.name.value})'`. Delete
  `src/fields/AvdComputeRackPicker.tsx` and its test from `portal/plugins/scaffolder-module-avd/`, and remove
  its registration from `src/alpha.tsx` and its export from `src/index.ts`.
- [X] T099 [P] Make `AvdUniqueName` read the node ID from a scope field that stores `{ id, label }`
  (`nodeIdOf` in `src/fields/AvdUniqueName.tsx`), with a test in `src/fields/AvdUniqueName.test.ts`.
- [X] T100 [P] [US5] Draw the cabling diagram in `portal/plugins/avd/src/fabric/CablingTab.tsx` with
  `InfrahubGraph`, using `position`, `colour` and the edge `width`
  ([#96](https://github.com/opsmill/infrahub-backstage/issues/96)). Set the node width in `cablingLayout.ts`
  to 200, the width `InfrahubGraph` draws. Remove `@xyflow/react` from `portal/plugins/avd/package.json`.
- [X] T101 [P] [US4] List the branches in `portal/plugins/avd/src/components/BranchSelector.tsx` with
  `useInfrahubBranches`, and call its `refetch` function each time the menu opens
  ([#94](https://github.com/opsmill/infrahub-backstage/issues/94)). Update `BranchSelector.test.tsx`.
- [X] T102 [P] Make `infrahubRead` in `portal/plugins/scaffolder-module-avd/src/infrahubFetch.ts` call
  `queryInfrahub` ([#95](https://github.com/opsmill/infrahub-backstage/issues/95)), and keep its
  `Cannot reach Infrahub` messages.
- [X] T103 [P] [US5] Make `generateLink` in `portal/plugins/avd/src/fabric/FabricPage.tsx` fill in `fabric`
  as `{ id, label }`, with a test in `src/fabric/generateLink.test.ts`.
- [X] T104 Update `portal/packages/backend/src/templates.test.ts`: the known fields and actions, the step
  order of each template, the mutations that `infrahub:node:upsert` and `infrahub:proposedchange:create` send,
  and the rule that every single-node picker stores its label and that templates send its `id`.
- [X] T105 Update `scripts/smoke_portal.cjs`: the expected actions, and sample values that use `dry-run` for
  the names and for the IDs of the single-node pickers, so the `infrahub:node:assertabsent` steps do not read
  Infrahub during the dry runs.
- [X] T106 [US6] Update `tests/integration/test_portal_workflows.py`: pass picker values as `{ id, label }`,
  and expect the `infrahub:node:assertabsent` message for a tenant name that already exists.
- [X] T107 [P] Update `docs/docs/developer-guide/portal.md` for the plugin version, the step order of a
  template, the node pickers, the cabling diagram, the branch selector, and the reasons for keeping the
  custom generator actions.
- [X] T108 [P] Update the spec files: the 2026-12-15 clarification in `spec.md`, research R18,
  `plan.md`, `data-model.md`, `quickstart.md` and the three contracts.
