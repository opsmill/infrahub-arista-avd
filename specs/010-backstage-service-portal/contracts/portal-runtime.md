# Contract: portal pages, form fields, configuration and deployment

## Pages

| Path | Provided by | Content |
|---|---|---|
| `/` | `@backstage/plugin-home`, with widgets from `@internal/backstage-plugin-avd` and `@opsmill/backstage-plugin-home-module-infrahub` | Fabrics with links to Infrahub, EVPN tenants table, VRFs table, device counts by role, open proposed changes |
| `/create` | `@backstage/plugin-scaffolder` | The four templates in [templates.md](./templates.md) |
| `/fabrics` | `@internal/backstage-plugin-avd` | List of fabrics on the chosen branch |
| `/fabrics/:fabric` | `@internal/backstage-plugin-avd` | Tabs: Design, Cabling, Settings, EVPN tenants, and a "Generate" link |

Every page that reads Infrahub uses the branch chosen in the sidebar branch selector, except the
open-proposed-changes widget, which always reads the default branch. The selector lists the branches from
`useInfrahubBranches` and calls its `refetch` function each time its menu opens (FR-011). When the branch
the browser remembers is not in the list, the selector selects the default branch. Links to Infrahub use
`infrahub.externalAddress`.

The Cabling tab draws the cabling diagram with `InfrahubGraph` from
`@opsmill/backstage-plugin-catalog-module-infrahub`. Each device has the `position` that `cablingLayout.ts`
computes and the `colour` of its row, and each connection has a `width` that grows with the number of links
it merges.

## Form fields

These fields are provided by `@internal/backstage-plugin-scaffolder-module-avd`.

| Field name | Purpose | `ui:options` |
|---|---|---|
| `AvdUniqueName` | Text or number input that checks that no node of a kind already has the value | `kind`; `attribute` (default `name`); `what`, for messages; optional `scopeField`, `scopeFilter` and `scopeLabel`, which limit the check to the node chosen in another field, for example the L2 domain of a VLAN ID |
| `AvdBranchName` | Shows the derived branch name and checks it | `prefix`, `sourceField` |
| `AvdCidr` | Text input that parses an IPv4 interface address in CIDR notation | none |

`AvdUniqueName` reads the node ID from the scope field whether that field stores the ID itself or
`{ id, label }`, as a picker with `storeLabel: true` does.

Every lookup reads the default branch through the proxy endpoint `/api/proxy/infrahub/graphql/<default branch>`.
The form fields send their queries with `queryInfrahub` from `@opsmill/backstage-plugin-catalog-module-infrahub`,
and turn every error into a message that starts with `Cannot reach Infrahub`.

The templates also use `InfrahubNodePicker` from `@opsmill/backstage-plugin-scaffolder-module-infrahub`. Every
picker sets `ui:options.defaultBranch: true`, so it reads `infrahub.defaultBranch`. A picker that chooses one
node also sets `storeLabel: true`, and the Add Server rack picker sets
`filters: { rack_type__value: compute }` and `labelTemplate: '{name.value} ({pod.node.name.value})'`
([templates.md](./templates.md#shared-step-pattern)).

## Configuration

Settings come from environment variables, which `app-config.production.yaml` reads with `${VAR}`.

| Variable | Used for | Local Compose value | Public sandbox value |
|---|---|---|---|
| `INFRAHUB_ADDRESS` | `infrahub.address`; the proxy target | `http://infrahub-server:8000` | Address inside the cluster |
| `INFRAHUB_UI_URL` | `infrahub.externalAddress` | `http://localhost:8000` | Public Infrahub address |
| `PORTAL_INFRAHUB_TOKEN` | `infrahub.token`, the `backstage-portal` account | Written to `.env` by `invoke init-portal-account`; Compose passes `not-configured` until then | Not known yet (risk K-1 in the plan) |
| `DEFAULT_BRANCH` | `infrahub.defaultBranch` | `${INFRAHUB_INITIAL_DEFAULT_BRANCH:-main}` | `main` |
| `PORTAL_BASE_URL` | `app.baseUrl`, `backend.baseUrl` | `http://localhost:7007` | Public portal address |
| `PORTAL_PORT` | `backend.listen.port` | `7007` | `8080` (the `generic-app` driver port) |

Fixed settings in `app-config.production.yaml`:

- `auth.providers.guest` with `dangerouslyAllowOutsideDevelopment: true` and `userEntityRef: user:default/guest`.
- `backend.database`: `better-sqlite3`, `:memory:`.
- `proxy.endpoints./infrahub/graphql`: target `${INFRAHUB_ADDRESS}/graphql`, no credential header, allowed methods `POST`, and `credentials: require`, so the proxy refuses callers that have not signed in to the portal.
- `catalog.locations`: `./catalog/org.yaml` and each file in `./templates/`.
- `infrahub.actions.allowedMutations`, set in `app-config.yaml`, which the image loads before `app-config.production.yaml`: the only mutations the `infrahub:*` actions may send. They are `BranchCreate`, `CoreProposedChangeCreate`, `EvpnTenantCreate`, `IpamVLANCreate`, `IpamVRFCreate`, `EvpnSviCreate` and `ComputePhysicalServerCreate`. The `avd:*` actions send `CoreGeneratorDefinitionRun` themselves.
- `infrahub.requestTimeoutSeconds`: not set, so each request to Infrahub has the default limit of 60 seconds.
- `infrahub.catalog`: not set. The Infrahub entity provider is not installed.

## Compose service

```yaml
portal:
  build: { context: ., dockerfile: Dockerfile.portal }
  image: opsmill/infrahub-arista-avd-portal:local
  restart: unless-stopped
  depends_on: { infrahub-server: { condition: service_healthy } }
  ports: ["${PORTAL_PORT:-7007}:7007"]
  environment: # the variables above
  healthcheck:
    test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:7007/.backstage/health/v1/readiness').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
```

The service starts even without `PORTAL_INFRAHUB_TOKEN`. In that case the backend logs that the token is
missing, and every template run fails with a message that tells the user to run `invoke load`.

## Image

- **Name**: `registry.opsmill.io/opsmill/infrahub-arista-avd/portal`, tagged with the commit SHA and `latest`.
  It replaces `.../service-catalog`.
- **Base**: `node:24-trixie-slim`. It runs as the `node` user and listens on port 7007.
