# Implementation Plan: Add a Backstage portal next to the Streamlit service portal

> **Update 2026-12-14**: the Streamlit portal is kept, and the Backstage portal runs next to it. The removal of Streamlit described here was reverted; see the 2026-12-14 clarification in [spec.md](./spec.md#session-2026-12-14-after-the-first-pull-request).
>
> **Update 2026-12-15**: the portal uses the plugin packages at version 0.2.1. The plugin actions now open the proposed change and check names before writing, and the plugin's node picker replaces the custom rack field. See the 2026-12-15 clarification in [spec.md](./spec.md#session-2026-12-15-plugin-release-021) and [research R18](./research.md#r18-plugin-release-021).

**Branch**: `010-backstage-service-portal` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/010-backstage-service-portal/spec.md`

## Summary

People without API or CLI access request day-2 fabric changes through the Streamlit portal in
`service_catalog/`. This feature replaces it with a Backstage application in a new `portal/` directory.
The new portal offers the same five functions:

- **Create Tenant, Add Network Segment and Add Server** become software templates. Each template:
  1. checks the request;
  2. creates a branch;
  3. writes the nodes;
  4. runs the AVD generators and waits for their real result;
  5. opens a proposed change.
- **The dashboard** becomes the portal home page.
- **The fabric view** keeps its design diagram, cabling diagram and "Generate" action.

The portal uses the `@opsmill/backstage-plugin-*` packages from npm at version `0.2.1` (`0.1.0` until
2026-12-15). What they do not cover is built in this repository:

- running a generator by name and waiting for it, without stopping the run when the generator fails;
- failing when an expected generator did not run;
- checking the branch name and the gateway address before writing, and checking names in the form;
- the AVD pages.

With version 0.1.0, this repository also built the action that opens a proposed change without permission
on `main`, the backend check for existing names, and the rack field. Version 0.2.1 provides them
([research R18](./research.md#r18-plugin-release-021)).

Users sign in as guest. Writes use one Infrahub service account that cannot change `main`.

The same change removes Streamlit from the repository and amends the constitution: the portal uses Yarn,
Node 24 and TypeScript, which the constitution does not allow today.

## Technical Context

**Language/Version**:

- TypeScript (strict) on Node 24 for the portal.
- Python 3.14 for invoke tasks and tests (unchanged).

**Primary Dependencies**:

- Backstage 1.57.x, with the new frontend and backend systems.
- `@opsmill/backstage-plugin-{catalog-module,home-module,scaffolder-module,scaffolder-backend-module}-infrahub`
  and `@opsmill/backstage-plugin-{infrahub-node,infrahub-common}` at exactly `0.2.1`.
- `@backstage/plugin-home` and `@backstage/plugin-scaffolder`.
- `infrahub-sdk` for the account task (already a development dependency).

**Storage**:

- The portal keeps nothing outside Infrahub. Backstage uses an in-memory SQLite database that is rebuilt
  at every start.

**Testing**:

- Jest through `backstage-cli repo test`.
- Template dry runs against the built image in `scripts/smoke_images.sh`.
- A pytest integration test that drives the workflows through the scaffolder API, run with
  `$infrahub-run-integration-tests`.
- The existing pytest unit suite and linters.

**Target Platform**:

- A Linux container (`node:24-trixie-slim`) in the local Docker Compose stack.
- The public sandbox `generic-app` driver.

**Project Type**: a web application, with a Backstage frontend and backend in one image, added to an
existing Infrahub solution repository.

**Performance Goals**:

- Each request form, from opening it to the proposed change link, completes in under 5 minutes on the local
  stack with one sample fabric (SC-002). Generator run time dominates.
- Pages show Infrahub data with the same queries the Streamlit pages run.

**Constraints**:

- Infrahub 1.12.5.
- Every plugin request times out at 60 seconds, so long operations are polled. The portal does not set
  `infrahub.requestTimeoutSeconds`, which version 0.2.0 added.
- The browser's Infrahub access must not be able to write (FR-021).
- The service account must not be able to change `main` (FR-022).
- The repository is public, so every build input must be public. The npm packages are public.

**Scale/Scope**:

- 4 templates, 4 custom actions (`avd:preflight:check`, `avd:generator:run`, `avd:generator:await-trigger`
  and `avd:nodes:labels`), 3 form fields (`AvdUniqueName`, `AvdBranchName` and `AvdCidr`), 4 home widgets,
  2 pages.
- About 30 Streamlit-related files removed or edited (inventory in [research R15](./research.md#r15-removal-of-streamlit)).
- Demo scale: one to six fabrics and one user at a time.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution version 1.2.1 (`.specify/memory/constitution.md`).

| Principle or rule | Before research | After design | Notes |
|---|---|---|---|
| I. Schema-driven architecture | Pass | Pass | No schema change (FR-040). The role and permissions in `portal_permissions.yml` are object data, not schema |
| II. Idempotent operations | Pass | Pass | No generator changes. Portal writes use `Create` on purpose, so a repeated request is rejected instead of duplicated or overwritten. `init-portal-account` creates only what is missing. `portal_permissions.yml` loads by upsert |
| III. Type safety | Needs extension | Pass with amendment | The Python parts use the SDK with typed protocols. The constitution has no TypeScript rule. The amendment requires TypeScript strict mode and a typed interface for every GraphQL response the portal reads |
| IV. Test-required quality | Needs extension | Pass with amendment | Tests are planned (R14). The amendment adds `tsc`, `backstage-cli repo lint` and `backstage-cli repo test` to the merge gates. `$infrahub-run-integration-tests` runs the portal workflow test |
| V. Convention-based structure | Pass | Pass | The new top-level `portal/` and `Dockerfile.portal` replace `service_catalog/` and `Dockerfile.catalog`. `portal_permissions.yml` sits next to `triggers.yml`. Documentation changes stay in `docs/docs/` and `docs/sidebars.ts` |
| Technology stack: package manager ("npm and yarn MUST NOT be used, and only one JavaScript lockfile may exist") | **Violation** | Justified, with amendment | User decision R2: Yarn 4 for `portal/` only, with a second lockfile. See Complexity Tracking |
| Technology stack: core dependency `streamlit-flow-component`, and the "Service portal dependencies" section | Outdated after this change | Amendment | Removed from `pyproject.toml` and from the constitution |
| Technology stack: dependencies only through `pyproject.toml` and `uv.lock` | **Violation** | Justified, with amendment | The portal's JavaScript dependencies are declared in `portal/package.json` and locked in `portal/yarn.lock` |
| Technology stack: Infrahub image target `1.11.5` | Already out of date (the repository runs 1.12.5) | Amendment | Corrected while the section is edited. Not caused by this feature |
| Mandatory validation skills | Pass | Pass | `$infrahub-run-integration-tests` is planned. `$infrahub-test-generator-idempotence` does not apply, because no generator changes |

**Gate result**: passes, on the condition that the constitution amendment below is part of the same
change. No principle violation is left unjustified.

### Constitution amendment (version 1.2.1 to 1.3.0, MINOR)

1. **Package manager.** pnpm for `docs/`. Yarn 4 through Corepack for `portal/`, because Backstage
   supports only Yarn. npm MUST NOT be used. At most one lockfile per JavaScript project: `docs/pnpm-lock.yaml`
   and `portal/yarn.lock`.
2. **Portal stack.** Node 24 or later for `portal/`. Backstage and the `@opsmill/backstage-plugin-*`
   packages are pinned to exact versions. The portal's JavaScript dependencies are declared in
   `portal/package.json`, which is an exception to the "only `pyproject.toml`" rule.
3. **Type safety for TypeScript.** Strict mode. Every GraphQL response the portal reads has a typed
   interface. No `any` in code that handles Infrahub data.
4. **Test and lint gates.** Add `tsc`, `backstage-cli repo lint` and `backstage-cli repo test` for `portal/`.
5. **Removals.** Remove `streamlit-flow-component` from the core dependencies and the "Service portal
   dependencies" section. Replace the sentence "The portal uses Python 3.14.7 and starts without
   dependency synchronization" with the portal image rule above.
6. **Correction.** Set the Infrahub image target to 1.12.5.
7. **Review of dependent files.** Update the Sync Impact Report. Review `.specify/templates/*` and
   `AGENTS.md`, which lists the stack and the commands.

## Project Structure

### Documentation (this feature)

```text
specs/010-backstage-service-portal/
├── spec.md
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── scaffolder-actions.md
│   ├── templates.md
│   └── portal-runtime.md
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
portal/                                   # new: the Backstage application (Yarn 4 workspace)
├── .node-version                         # 24
├── .yarnrc.yml
├── package.json                          # workspaces: packages/*, plugins/*
├── yarn.lock
├── backstage.json                        # 1.57.x
├── app-config.yaml                       # development settings
├── app-config.production.yaml            # settings read from environment variables (contracts/portal-runtime.md)
├── catalog/
│   └── org.yaml                          # guest User, network-team Group
├── templates/
│   ├── create-tenant.yaml
│   ├── add-network-segment.yaml
│   ├── add-server.yaml
│   └── generate-fabric.yaml
├── packages/
│   ├── app/                              # createApp: home, scaffolder, AVD plugin, Infrahub modules
│   └── backend/                          # createBackend: catalog, scaffolder, proxy, auth (guest), AVD module
└── plugins/
    ├── avd/                              # @internal/backstage-plugin-avd: fabric pages, home widgets, branch selector
    ├── scaffolder-module-avd/            # @internal/backstage-plugin-scaffolder-module-avd: form fields
    ├── scaffolder-backend-module-avd/    # @internal/backstage-plugin-scaffolder-backend-module-avd: avd:* actions
    └── avd-common/                       # @internal/backstage-plugin-avd-common: rules shared by frontend and backend (branch names)

Dockerfile.portal                         # new; replaces Dockerfile.catalog
portal_permissions.yml                    # new; role and object permissions for backstage-portal
tasks.py                                  # init-secrets (PORTAL_INFRAHUB_PASSWORD), init-portal-account, load, sandbox-setup
docker-compose.override.yml               # service-catalog → portal
scripts/smoke_images.sh                   # portal health check and template dry runs
tests/integration/test_portal_workflows.py  # new
.github/workflows/{ci,publish-images}.yml, .github/file-filters.yml
docs/docs/…                               # how-to guides, quick start, public sandbox, troubleshooting, home, developer guide
changelog/+backstage-portal.changed.md    # new
.specify/memory/constitution.md, AGENTS.md, README.md

service_catalog/, Dockerfile.catalog,     # removed
tests/unit/test_service_catalog_client.py,
tests/unit/test_generator_cascade_contract.py
```

**Structure decision**: the Backstage application lives in its own `portal/` directory with its own Yarn
workspace and Node version. This keeps the JavaScript toolchain away from the Python package and from
`docs/`. AVD-specific code is split into three Backstage packages, one per extension point: frontend pages,
scaffolder form fields and scaffolder backend actions. A fourth, `avd-common`, holds the rules that the
form fields and the backend actions share, so that the form and the backend check apply the same rules. This follows Backstage's package-per-plugin
convention, and each package can be tested on its own.

## Implementation Phases

These phases are inputs to `/speckit-tasks`. They follow the spec's story priorities.

1. **Foundation**:
   - the constitution amendment;
   - the `portal/` application created with Backstage 1.57, Yarn 4 and Node 24;
   - the CI `portal` job;
   - `Dockerfile.portal` and the Compose `portal` service, running next to `service-catalog` only during
     development of this feature;
   - `portal_permissions.yml` and `invoke init-portal-account`.

   Run quickstart step 2 first, to confirm risk K-2.
2. **Custom backend actions** (`avd:*`) with Jest tests ([contracts/scaffolder-actions.md](./contracts/scaffolder-actions.md)).
3. **User Story 1: Create Tenant**. The form fields `AvdUniqueName`, `AvdBranchName` and `AvdCidr`, and the
   `create-tenant` template.
4. **User Story 2: Add Network Segment**.
5. **User Story 3: Add Server**. `AvdComputeRackPicker` and the `add-server` template. Since plugin
   release 0.2.1, the rack field is an `InfrahubNodePicker` with `labelTemplate`, and `AvdComputeRackPicker`
   is removed ([research R18](./research.md#r18-plugin-release-021)).
6. **User Story 4: home page**. The widgets and the refreshing branch selector.
7. **User Story 5: fabric view**. The pages, both diagrams and the `generate-fabric` template.
8. **User Story 6: removal and shipping**:
   - remove Streamlit;
   - update the documentation, the image publishing and the smoke tests;
   - add the integration test and the changelog fragment.
9. **Public sandbox**: blocked by K-1.

## Risks and Open Items

| ID | Risk or open item | Effect | Handling |
|---|---|---|---|
| K-1 | Not known how the public sandbox passes a token created during setup to the portal, or whether it allows anonymous reads | FR-032 cannot be completed | Ask the sandbox maintainers before phase 9. The other phases do not depend on it |
| K-2 | Untested on 1.12.5: opening a proposed change on the source branch with only `Core:ProposedChange:create:allow_other` | The service account may need more permissions | Resolved: checked on 1.12.5, no extra permission needed ([research R17](./research.md#r17-findings-from-implementation)) |
| K-3 | A run started by a trigger adds the server's ID to its task late, after the repository is ready | `avd:generator:await-trigger` may report "did not start" | `appearTimeout` defaults to 120 seconds. The end-to-end test found the run within it. A run that does not start is now reported as an unknown result, and the proposed change is still opened |
| K-4 | When hostvars become ready, a trigger can start the structured config generator a second time | A slower run. No data effect, because generators reconcile | Accepted. Recorded in the how-to guides |
| K-5 | With the guest sign-in, anyone who reaches the sandbox portal can create branches and proposed changes | Unwanted branches in the sandbox | The same exposure as the published visitor accounts. The nightly reset removes them. The service account cannot change `main` |
| K-6 | The plugins are tested by their authors only on Infrahub 1.10.6 | Unknown behaviour differences | Compatibility checked by introspection (R4). The integration test covers the runtime |
| K-7 | The portal image is about 1 GB, and CI gains a Node 24 and Yarn toolchain | Longer CI | The `portal` job runs only when `portal/**` changes (`file-filters.yml`) |
| K-8 | The Infrahub web interface path for a task is not confirmed | A wrong "task" link | Resolved: `/tasks/<id>` is a route in Infrahub 1.12.5 |

## Complexity Tracking

| Violation | Why needed | Simpler alternative rejected because |
|---|---|---|
| Yarn and a second JavaScript lockfile (`portal/yarn.lock`) | Backstage 1.57 supports only Yarn: `versions:bump`, `create-app` and the backend bundle step need it. User decision R2 | pnpm in one shared workspace needs an empty `yarn.lock` during builds, a copied `workspaces` field and manual Backstage upgrades, and makes the docs install about 3,000 extra packages (research R2) |
| Dependencies outside `pyproject.toml` and `uv.lock` | A Backstage application cannot be expressed as Python dependencies | None exists |
| A second language (TypeScript) with its own lint and test gates | Backstage plugins, form fields and actions are TypeScript only | Keeping Streamlit is the alternative the spec removes |
