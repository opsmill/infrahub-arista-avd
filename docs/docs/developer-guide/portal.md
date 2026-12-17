---
title: Portal
description: How the Backstage portal in portal/ is built, and how to add a template or an action, run the portal locally, test it, and upgrade Backstage and the OpsMill plugins.
audience: developer
sidebar_position: 6
---

# Portal

The portal is a [Backstage](https://backstage.io) application in the `portal/` directory. People without API or CLI access use it to request day-2 changes and to view the fabrics. The request forms are Backstage software templates: each one checks the request, creates a branch, writes nodes with `<Kind>Create` mutations, runs the generators and waits for their result, then opens a proposed change. The how-to guides describe the forms from the point of view of the requester, starting with [Add a network segment](../how-to/add-network-segment.md).

The portal uses the Infrahub plugins that OpsMill publishes to npm from [opsmill/infrahub-backstage](https://github.com/opsmill/infrahub-backstage), at version [0.2.1](https://github.com/opsmill/infrahub-backstage/releases/tag/v0.2.1). What those plugins do not provide is built in four internal packages in this repository.

## Reads, writes and sign-in

- **Sign-in.** The portal signs everyone in as the Backstage user `guest`, defined in `portal/catalog/org.yaml`, on the local stack. The public sandbox does not run the Backstage portal yet; it runs the Streamlit Service Catalog. Nobody enters Infrahub credentials in the portal. The sign-in page (`portal/packages/app/src/modules/signIn`) signs in through the auth backend automatically and has no legacy guest fallback, which would leave the browser without credentials.
- **Reads from the browser.** Pages and form fields read Infrahub through the Backstage proxy endpoint `/api/proxy/infrahub/graphql/<branch>`, which accepts only `POST` requests and adds no token. The local stack sets `INFRAHUB_ALLOW_ANONYMOUS_ACCESS` to `true`, so Infrahub serves these requests as anonymous reads. Infrahub refuses every mutation from an anonymous session, so the proxy cannot be used to write.
- **Writes.** Only the backend writes, with the API token of the Infrahub account `backstage-portal` (`infrahub.token`, from `PORTAL_INFRAHUB_TOKEN`). The account's role, in `portal_permissions.yml`, can view all data, and can create `EvpnTenant`, `IpamVLAN`, `IpamVRF`, `EvpnSvi` and `ComputePhysicalServer` nodes and open proposed changes only on branches other than the default branch. It holds no global permission, so it cannot change the default branch, merge, or manage accounts.
- **Author.** Infrahub records `backstage-portal` as the author of every change. The templates write the portal user's name, from `user.entity.spec.profile.displayName` or `user.ref`, into the branch and proposed change descriptions. The plugin actions take an `account` input that records another Infrahub account as the author, but the templates do not set it: everyone signs in as `guest`, which has no Infrahub account, and the `backstage-portal` account would also need the `OVERRIDE_CONTEXT` permission.
- **Allowed mutations.** `infrahub.actions.allowedMutations` in `portal/app-config.yaml` lists the only mutations that the `infrahub:*` actions can send: `BranchCreate`, `CoreProposedChangeCreate`, `EvpnTenantCreate`, `IpamVLANCreate`, `IpamVRFCreate`, `EvpnSviCreate` and `ComputePhysicalServerCreate`. The `avd:*` actions send `CoreGeneratorDefinitionRun` themselves.

`uv run invoke load` loads `portal_permissions.yml` on the default branch and then runs `uv run invoke init-portal-account`. That task creates the `backstage-portal` account with the password `PORTAL_INFRAHUB_PASSWORD` from `init-secrets`, adds it to the `Backstage portal` group, signs in as the account to create its API token, writes `PORTAL_INFRAHUB_TOKEN` to `.env` when it is empty, and recreates the `portal` container.

## Layout of `portal/`

- `app-config.yaml`: settings for local development and the settings that the image shares, such as the home page layout, the allowed mutations, the proxy endpoint, the guest sign-in and the catalog locations.
- `app-config.production.yaml`: the settings of the image, read from environment variables.
- `catalog/org.yaml`: the `guest` user and the `network-team` group that owns the templates.
- `templates/`: the four software templates, `create-tenant.yaml`, `add-network-segment.yaml`, `add-server.yaml` and `generate-fabric.yaml`.
- `packages/app/`: the frontend application. It adds the sidebar, with the branch selector, and the AVD home page widgets. The other plugins are installed packages that the application discovers.
- `packages/backend/`: the backend. It serves the frontend and adds the guest sign-in, the proxy, the catalog from files, an allow-all permission policy, the scaffolder, the `infrahub:*` actions from `@opsmill/backstage-plugin-scaffolder-backend-module-infrahub`, and the `avd:*` actions.
- `plugins/`: the four internal packages below.
- `backstage.json`: the Backstage release the application is on.
- `.node-version`, `.yarnrc.yml` and `yarn.lock`: the Node version, the Yarn settings and the locked dependencies.

The image is built from `Dockerfile.portal` at the repository root, on `node:24-trixie-slim`. It runs as the `node` user and listens on port 7007. The backend keeps its database in memory: the templates and the guest user are read from files at every start, and the results of requests are in Infrahub.

### The four internal packages

- **`@internal/backstage-plugin-avd`** (`plugins/avd/`): the frontend pages and widgets.
  - The pages `/fabrics`, which lists the fabrics, and `/fabrics/<fabric name>`, with the Design, Cabling, Settings and EVPN tenants tabs and the **Generate** button. The button opens the Generate Fabric template with the fabric and a suggested branch name filled in.
  - The design and cabling diagrams are drawn with `InfrahubGraph` from `@opsmill/backstage-plugin-catalog-module-infrahub`. The cabling diagram places each device itself, in one row per role (`plugins/avd/src/fabric/cablingLayout.ts`), and sets the colour of each row and the line width of each connection, which grows with the number of links it merges.
  - The home page widgets `AvdFabrics`, `AvdTenants`, `AvdVrfs` and `AvdDeviceCounts`. The home page layout in `app-config.yaml` places them next to `InfrahubOpenProposedChanges` from `@opsmill/backstage-plugin-home-module-infrahub`.
  - `BranchSelector`, the sidebar branch selector. It lists the branches from `useInfrahubBranches` in `@opsmill/backstage-plugin-catalog-module-infrahub`, which reads the list again each time the selector opens. When the remembered branch no longer exists, it selects the default branch.
- **`@internal/backstage-plugin-scaffolder-module-avd`** (`plugins/scaffolder-module-avd/`): the form fields that the templates use.
  - `AvdUniqueName`: a text or number input that checks that no node of a kind already has the value on the default branch. Its `ui:options` are `kind`, `attribute` (default `name`), `what`, and optionally `scopeField`, `scopeFilter` and `scopeLabel` to limit the check to a node chosen in another field, such as a VLAN ID in an L2 domain.
  - `AvdBranchName`: the request's branch name. With `sourceField`, it is `<prefix><slug of the field>` and read-only. Without it, the requester types it. It checks the branch name rules and, unless the form's `reuseBranch` box is ticked, that the branch does not exist.
  - `AvdCidr`: an IPv4 interface address in CIDR notation, parsed rather than matched with a regular expression.
- **`@internal/backstage-plugin-scaffolder-backend-module-avd`** (`plugins/scaffolder-backend-module-avd/`): the `avd:*` actions.
  - `avd:preflight:check`: checks the branch name, that the branch does not exist unless `reuseBranch` is `true`, and that each value in `cidr` parses. It fails with one message that lists every problem. Names that must not exist yet are checked by `infrahub:node:assertabsent` steps from the plugin, before this step.
  - `avd:generator:run`: runs a generator definition by name on a branch, for its target group or for the nodes given, and waits for the task to finish. The default time limit is 900 seconds.
  - `avd:generator:await-trigger`: waits for the generator run that a trigger starts for a node. It fails when no run starts within `appearTimeout`, 120 seconds by default.
  - `avd:nodes:labels`: reads the display labels of the chosen nodes on the default branch and joins them, for descriptions. Create Tenant uses it for the fabrics, because a multi-select `InfrahubNodePicker` stores only the node IDs.
- **`@internal/backstage-plugin-avd-common`** (`plugins/avd-common/`): the branch name and CIDR rules, shared by the form fields and `avd:preflight:check` so that both give the same answer.

With `continueOnFailure: true`, which every template sets, the generator actions do not fail when the generator fails or does not finish. They return the result in `summary`, so that the template still opens the proposed change.

The plugin action `infrahub:generators:await` can also run a generator definition by name, or wait for a triggered run, but it fails the step when a generator fails. Backstage does not continue a run after a failed step, so the proposed change would not open. The templates therefore keep `avd:generator:run` and `avd:generator:await-trigger`.

## Configuration

`app-config.production.yaml` reads these environment variables:

| Variable | Used for | Local Compose value | Public sandbox value |
|---|---|---|---|
| `INFRAHUB_ADDRESS` | `infrahub.address` and the proxy target | `http://infrahub-server:8000` | The Infrahub address inside the cluster |
| `INFRAHUB_UI_URL` | `infrahub.externalAddress`, for links to Infrahub | `http://localhost:8000` | The public Infrahub address |
| `PORTAL_INFRAHUB_TOKEN` | `infrahub.token`, the `backstage-portal` account | Written to `.env` by `uv run invoke init-portal-account` | Not decided yet |
| `DEFAULT_BRANCH` | `infrahub.defaultBranch` | `INFRAHUB_INITIAL_DEFAULT_BRANCH`, or `main` | `main` |
| `PORTAL_BASE_URL` | `app.baseUrl` and `backend.baseUrl` | `http://localhost:7007` | The public portal address |
| `PORTAL_PORT` | `backend.listen.port` | `7007` | `8080` |

When `PORTAL_INFRAHUB_TOKEN` is not set, Compose passes `not-configured`. The backend still starts and logs that the token is missing, the pages work, and every `avd:*` action fails with `` The portal has no Infrahub token. Run `uv run invoke load` in the repository, which creates the backstage-portal account and its token. ``

The form pickers from `@opsmill/backstage-plugin-scaffolder-module-infrahub` (`InfrahubNodePicker`) read `infrahub.defaultBranch`, because the templates set `ui:options.defaultBranch: true`. The AVD form fields, the `avd:*` checks and the `infrahub:node:assertabsent` steps read the same branch.

A picker that chooses one node sets `storeLabel: true` and `type: object`, so it stores `{ id, label }` and the review step shows the label instead of the node ID. The templates send `${{ parameters.<field>.id }}` to Infrahub and use `${{ parameters.<field>.label }}` in descriptions. The Add Server rack picker lists only compute racks (`filters: { rack_type__value: compute }`) and shows each one as `<rack> (<pod>)` with `labelTemplate`.

## Add a template

1. Create `portal/templates/<name>.yaml` with `apiVersion: scaffolder.backstage.io/v1beta3` and `kind: Template`. Set `spec.owner: group:default/network-team`, `spec.type: service`, and the tag `infrahub`.
2. Add the file to `catalog.locations` in both configuration files: as `../../templates/<name>.yaml` in `app-config.yaml`, and as `./templates/<name>.yaml` in `app-config.production.yaml`.
3. Follow the step order of the existing templates:
   1. for a multi-select picker only, `avd:nodes:labels`, to read the names of the chosen nodes for the descriptions;
   2. one `infrahub:node:assertabsent` step for each name that must not exist yet, with the kind and its filters, such as `name__value: ${{ parameters.name }}`;
   3. `avd:preflight:check`, with the branch, `reuseBranch` and any `cidr` values;
   4. `infrahub:branch:create`, with `reuseExisting: ${{ parameters.reuseBranch }}` and a description that names the requester;
   5. `infrahub:graphql:execute` with `<Kind>Create` mutations, or `infrahub:node:upsert` with `mode: create`, on `${{ steps.branch.output.name }}`. `infrahub:node:upsert` outputs the node's link in `url`;
   6. `avd:generator:run` or `avd:generator:await-trigger`, with `continueOnFailure: true`;
   7. `infrahub:proposedchange:create`, with `sourceBranch: ${{ steps.branch.output.name }}` and a description that names the requester. The action sends the mutation to the source branch, so the `backstage-portal` account needs no permission on the default branch.
4. Use `<Kind>Create` mutations, not upserts: with `infrahub:node:upsert`, set `mode: create`. A create refuses a name that already exists, and node triggers that fire on `created`, such as the server cabling trigger, fire only on a create.
5. For an `InfrahubNodePicker` field that chooses one node, set `type: object`, `defaultBranch: true` and `storeLabel: true`, and describe its `id` and `label` keys so that the review step shows only the label, as the existing templates do. For a field with `type: array` that needs at least one node, set `minItems: 1` and list the field in `required`.
6. Use the `AvdBranchName` field for the branch, and add a `reuseBranch` boolean field titled **Reuse the branch if it exists**, off by default.
7. End with `output.links` to `${{ steps.pc.output.url }}`, and `output.text` with the `summary` output of each generator step.
8. If the template writes a kind that the portal does not write yet:
   - add its `<Kind>Create` mutation to `infrahub.actions.allowedMutations` in `app-config.yaml`;
   - add a `create` permission with `decision: 4` (`allow_other`, branches other than the default branch only) for the kind to the `Backstage portal writer` role in `portal_permissions.yml`, and load it with `uv run infrahubctl object load portal_permissions.yml`.
9. Add sample values for the template to `SAMPLE_VALUES` in `scripts/smoke_portal.cjs`. The image smoke check dry-runs every template in `templates/` and fails when a template has no sample values. Use `dry-run` for each value that an `infrahub:node:assertabsent` step filters on: in a dry run, that action still reads Infrahub unless a filter holds the `dry-run` placeholder, and the smoke check runs without a network.
10. Add or update the how-to guide under `docs/docs/how-to/`.

## Add a custom action

1. Add `src/actions/<name>.ts` to `plugins/scaffolder-backend-module-avd`. Export a function that takes the `ActionDeps` from `src/client.ts` and returns `createTemplateAction({ id: 'avd:<area>:<verb>', supportsDryRun: true, schema, handler })`.
2. Follow the rules that the existing actions follow:
   - Take an optional `instance` input, and get the Infrahub settings with `instanceFor(deps, ctx.input.instance)`, which fails with the missing-token message when there is no token.
   - In a dry run (`ctx.isDryRun`), log what the action would do, return placeholder outputs, and send no request that changes data.
   - Send requests with `deps.request`, and wait with `deps.sleep` and `deps.now`, so that tests run without waiting.
   - Wrap requests in `withReadableError`, so that the requester sees one plain sentence that names the subject, and the raw GraphQL error goes to the step log.
3. Register the action in `src/module.ts`, in `actions.addActions(...)`.
4. Add `src/actions/<name>.test.ts`. `fakeDeps` in `src/__testUtils__/actions.ts` answers the GraphQL requests in order, records them, and advances the clock by each requested wait.
5. If templates depend on the action, add its ID to `EXPECTED_ACTIONS` in `scripts/smoke_portal.cjs`.

A new form field goes in `plugins/scaffolder-module-avd/src/fields/`, and is registered with `FormFieldBlueprint` in `src/alpha.tsx`. Form fields read Infrahub with `infrahubRead` from `src/infrahubFetch.ts`. It calls `queryInfrahub` from `@opsmill/backstage-plugin-catalog-module-infrahub`, which reads the default branch through the proxy endpoint. `infrahubRead` starts every error with `Cannot reach Infrahub`, so that a check never treats an outage as a free name.

## Develop locally

You need Node 24, the version in `portal/.node-version`, and Yarn 4 through Corepack. The Compose stack must run with Infrahub on `http://localhost:8000`, and `uv run invoke load` must have written `PORTAL_INFRAHUB_TOKEN` to `.env`.

`yarn start` serves the frontend on `http://localhost:3000` and the backend on port 7007. The Compose stack already uses port 3000 for Semaphore and port 7007 for the `portal` service, so stop both services first:

```bash
docker compose -f docker-compose.yml -f docker-compose.override.yml stop semaphore portal
```

Then, from the repository root:

```bash
export PORTAL_INFRAHUB_TOKEN="$(grep '^PORTAL_INFRAHUB_TOKEN=' .env | cut -d= -f2-)"
cd portal
corepack enable
yarn install
yarn start
```

`yarn start` reads `app-config.yaml`, not `app-config.production.yaml`. It signs you in as guest and reads the templates from `portal/templates/`.

## Test

From `portal/`:

```bash
yarn tsc
yarn backstage-cli repo lint
yarn backstage-cli repo test
```

The CI job **Portal type check, lint and tests** runs the same commands, after `yarn install --immutable`, when files under `portal/` change.

To check the image, build it and run the image smoke check. The check starts the portal without a network, checks its health endpoint, signs in as guest, checks that the `avd:*` and `infrahub:*` actions are registered, and dry-runs every template.

```bash
docker build -f Dockerfile.portal -t avd-portal-candidate .
bash scripts/smoke_images.sh avd-infrahub-candidate avd-portal-candidate avd-semaphore-candidate avd-catalog-candidate
```

## Upgrade Backstage and the OpsMill plugins

To upgrade Backstage, run this from `portal/`, then run the tests above:

```bash
yarn backstage-cli versions:bump
```

The command updates the `@backstage/*` packages and `backstage.json`.

The `@opsmill/*` packages are pinned to exact versions, without `^` or `~`, in each `package.json` that lists them:

- `packages/app/package.json`
- `packages/backend/package.json`
- `plugins/avd/package.json`
- `plugins/scaffolder-module-avd/package.json`
- `plugins/scaffolder-backend-module-avd/package.json`

To upgrade them, change the version in every one of these files to the same new version, run `yarn install`, and run the tests and the image smoke check. Commit the updated `yarn.lock`: the image build and CI run `yarn install --immutable`, which fails when `yarn.lock` does not match.

`.yarnrc.yml` sets `npmMinimalAgeGate: 3d`, so Yarn refuses package versions published less than three days ago, except for the `@backstage/*` and `@opsmill/*` packages listed in `npmPreapprovedPackages`.
