# Contract: software templates

The templates are files under `portal/templates/`. The portal registers them through `catalog.locations`
with `rules: [{ allow: [Template] }]`. Each template:

- has `spec.owner: group:default/network-team` and `spec.type: service`;
- carries the tag `infrahub`;
- writes nodes with `<Kind>Create` mutations, never with an upsert
  ([research R4](../research.md#r4-infrahub-125-compatibility-of-the-plugins)): through
  `infrahub:graphql:execute`, or through `infrahub:node:upsert` with `mode: create`.

Field names, types and rules are in [data-model.md](../data-model.md#workflow-parameters-and-validation). The
`avd:*` actions are described in [scaffolder-actions.md](./scaffolder-actions.md). The changes that came with
plugin release 0.2.1 are in [research R18](../research.md#r18-plugin-release-021).

## Plugin actions the templates use

These actions come from `@opsmill/backstage-plugin-scaffolder-backend-module-infrahub@0.2.1`.

| Action | Inputs the templates set | Outputs the templates read |
|---|---|---|
| `infrahub:node:assertabsent` | `kind`, `filters`. The action reads the default branch | none |
| `infrahub:branch:create` | `name`, `description`, `reuseExisting` | `name` |
| `infrahub:graphql:execute` | `branch`, `query`, `variables` | `data.<Kind>Create.object.id` |
| `infrahub:node:upsert` | `kind`, `mode: create`, `branch`, `data` | `id`, `url` |
| `infrahub:proposedchange:create` | `sourceBranch`, `name`, `description` | `url` |

`infrahub:proposedchange:create` sends `CoreProposedChangeCreate` to `sourceBranch`, with the destination
set to the instance's default branch. `infrahub.actions.allowedMutations` in `portal/app-config.yaml` lists
every mutation these actions may send (see [portal-runtime.md](./portal-runtime.md#configuration)).

## Shared step pattern

| Order | Step ID | Action | Purpose |
|---|---|---|---|
| 1 | `names` (Create Tenant only) | `avd:nodes:labels` | Read the names of the fabrics chosen in the multi-select picker, for the description, and fail unless at least one is chosen |
| 2 | `free-*` | `infrahub:node:assertabsent` | Fail when a name that the run would create already exists on the default branch. One step per name |
| 3 | `check` | `avd:preflight:check` | Check the branch name, whether the branch exists, and any `cidr` values |
| 4 | `branch` | `infrahub:branch:create` | `reuseExisting: ${{ parameters.reuseBranch }}`; description `Requested by <requester> through the portal: <summary>.` |
| 5 | workflow writes | `infrahub:graphql:execute` or `infrahub:node:upsert` with `mode: create` | `<Kind>Create` on `${{ steps.branch.output.name }}` |
| 6 | `gen-*` | `avd:generator:run` or `avd:generator:await-trigger` | With `continueOnFailure: true` |
| last | `pc` | `infrahub:proposedchange:create` | `sourceBranch: ${{ steps.branch.output.name }}`, and the name and description below |

`<requester>` is `${{ user.entity.spec.profile.displayName or user.ref }}`. Each proposed change
description ends with `Requested by <requester> through the portal.`

**Node pickers.** A picker that chooses one node is an `InfrahubNodePicker` with `type: object` and the
`ui:options` `kind`, `defaultBranch: true` and `storeLabel: true`. It stores `{ id, label }`. Its `id`
property is hidden in the review step, so the review step shows the label. The templates send
`${{ parameters.<field>.id }}` to Infrahub and write `${{ parameters.<field>.label }}` into descriptions.

Every template ends with these outputs:

- `links`: "View proposed change" (`${{ steps.pc.output.url }}`), and for Add Server, also "View server".
- `text`: the `summary` of each generator step. Add Network Segment also states whether a VRF and an SVI
  were created.

## `create-tenant`

- **Title**: Create Tenant
- **Branch**: `add-tenant-<slug(name)>`

| Step ID | Action | Inputs | Condition |
|---|---|---|---|
| `names` | `avd:nodes:labels` | `kind: NetworkFabric`, `nodes: ${{ parameters.fabrics }}`, `atLeast: 1`, `what: fabric` | none |
| `free-name` | `infrahub:node:assertabsent` | `kind: EvpnTenant`, `filters: { name__value: ${{ parameters.name }} }` | none |
| `check` | `avd:preflight:check` | `branch`, `reuseBranch` | none |
| `branch` | `infrahub:branch:create` | `name`, `description`, `reuseExisting` | none |
| `tenant` | `infrahub:graphql:execute` | `EvpnTenantCreate(data: { name, mac_vrf_vni_base, fabrics: ${{ parameters.fabrics }} })` | none |
| `gen-hostvar` | `avd:generator:run` | `generator: generate-avd-device-hostvar`, `continueOnFailure: true` | none |
| `gen-structured` | `avd:generator:run` | `generator: generate-avd-device-structured-config`, `continueOnFailure: true` | none |
| `pc` | `infrahub:proposedchange:create` | name `Add tenant: <name>` | none |

- **Branch description**: `... through the portal: add tenant <name>.`
- **Proposed change description**: `Add EVPN tenant <name> with MAC VRF VNI base <macVrfVniBase> to <fabric names>.`,
  with the fabric names from `${{ steps.names.output.labels }}`.
- **Output text**: the `summary` of `gen-hostvar` and `gen-structured`.

## `add-network-segment`

- **Title**: Add Network Segment
- **Branch**: `add-segment-<slug(name)>`

| Step ID | Action | Inputs | Condition |
|---|---|---|---|
| `free-name` | `infrahub:node:assertabsent` | `kind: IpamVLAN`, `filters: { name__value: ${{ parameters.name }} }` | none |
| `free-vlan-id` | `infrahub:node:assertabsent` | `kind: IpamVLAN`, `filters: { vlan_id__value: ${{ parameters.vlanId }}, l2domain__ids: [${{ parameters.l2domain.id }}] }` | none |
| `free-vrf` | `infrahub:node:assertabsent` | `kind: IpamVRF`, `filters: { name__value: ${{ parameters.vrfName }} }` | `if: ${{ parameters.vrfName }}` |
| `check` | `avd:preflight:check` | `branch`, `reuseBranch`, `cidr: [${{ parameters.gateway }}]` | none |
| `branch` | `infrahub:branch:create` | `name`, `description`, `reuseExisting` | none |
| `vlan` | `infrahub:graphql:execute` | `IpamVLANCreate(data: { name, vlan_id, status: active, l2domain: { id: ${{ parameters.l2domain.id }} } })` | none |
| `vrf` | `infrahub:graphql:execute` | `IpamVRFCreate(data: { name: vrfName, vrf_vni, namespace: { hfid: [default] }, tenant: { id: ${{ parameters.tenant.id }} } })` | `if: ${{ parameters.vrfName }}` |
| `svi` | `infrahub:graphql:execute` | `EvpnSviCreate(data: { name, svi_id: vlanId, ip_address_virtual: gateway, enabled: true, vrf, vlan })`, with `steps.vrf.output.data.IpamVRFCreate.object.id` and `steps.vlan.output.data.IpamVLANCreate.object.id` | `if: ${{ parameters.vrfName }}` |
| `gen-hostvar` | `avd:generator:run` | `generator: generate-avd-device-hostvar`, `continueOnFailure: true` | none |
| `gen-structured` | `avd:generator:run` | `generator: generate-avd-device-structured-config`, `continueOnFailure: true` | none |
| `pc` | `infrahub:proposedchange:create` | name `Add network segment: <name>` | none |

- **Branch description**: `... through the portal: add network segment <name>.`
- **Proposed change description**: `Add network segment <name> (VLAN <vlanId>, gateway <gateway>) for tenant <tenant label> on fabric <fabric label>.`,
  then `VRF <vrfName>, with an SVI.` or `No VRF: the SVI needs one later.`
- **Output text**: whether a VRF and an SVI were created, then the `summary` of `gen-hostvar` and
  `gen-structured`.

## `add-server`

- **Title**: Add Server
- **Branch**: `add-server-<slug(name)>`

| Step ID | Action | Inputs | Condition |
|---|---|---|---|
| `free-name` | `infrahub:node:assertabsent` | `kind: ComputePhysicalServer`, `filters: { name__value: ${{ parameters.name }} }` | none |
| `check` | `avd:preflight:check` | `branch`, `reuseBranch` | none |
| `branch` | `infrahub:branch:create` | `name`, `description`, `reuseExisting` | none |
| `server` | `infrahub:node:upsert` | `kind: ComputePhysicalServer`, `mode: create`, `branch`, `data: { name, status: provisioning, rack: { id: ${{ parameters.rack.id }} }, object_template: { id: ${{ parameters.template.id }} }, member_of_groups: [{ hfid: [servers] }] }` | none |
| `gen-cabling` | `avd:generator:await-trigger` | `node: ${{ steps.server.output.id }}`, `generator: generate-server-cabling`, `appearTimeout: 120`, `continueOnFailure: true` | none |
| `pc` | `infrahub:proposedchange:create` | name `Add server: <name>` | none |

- The `server` step creates the server rather than upserting it, because the server cabling trigger fires
  only when a server is created. The `servers` group is referenced by its human-friendly ID, so no step
  reads it.
- **Branch description**: `... through the portal: add server <name> to rack <rack label>.`
- **Proposed change description**: `Add server <name> from template <template label> to rack <rack label>.`
- **Extra output**: the link "View server", which is `${{ steps.server.output.url }}`.
- **Output text**: the `summary` of `gen-cabling`.

## `generate-fabric`

- **Title**: Generate Fabric
- **Branch**: the `branch` field, suggested as `generate-<slug(fabric)>-<YYYYmmdd-HHMM>`.

| Step ID | Action | Inputs | Condition |
|---|---|---|---|
| `check` | `avd:preflight:check` | `branch`, `reuseBranch` | none |
| `branch` | `infrahub:branch:create` | `name`, `description`, `reuseExisting` | none |
| `gen-fabric` | `avd:generator:run` | `generator: generate-fabric`, `nodes: [${{ parameters.fabric.id }}]`, `continueOnFailure: true` | none |
| `pc` | `infrahub:proposedchange:create` | name `Generate fabric: <fabric label>` | none |

- **Writes**: none.
- **Branch description**: `... through the portal: generate fabric <fabric label>.`
- **Proposed change description**: `Regenerate fabric <fabric label>.`
- **Output text**: the `summary` of `gen-fabric`, then that triggers now run the pod, rack, hostvars and
  structured configuration generators, and that the requester can follow them in Infrahub under Actions,
  Tasks.
- **Started from**: the fabric view, with the link
  `/create/templates/default/generate-fabric?formData={"fabric":{"id":"<id>","label":"<fabric name>"},"branch":"<suggested>"}`,
  URL-encoded.
