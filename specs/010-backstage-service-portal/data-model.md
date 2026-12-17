# Data model: Replace the Streamlit service portal with a Backstage portal

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

The portal adds no Infrahub schema (FR-040). This file describes:

- the requests the portal accepts;
- the Infrahub nodes each request writes;
- the validation rules;
- the states a request goes through.

Uniqueness constraints are those measured on the live schema ([research R5](./research.md#r5-constraints-on-the-nodes-the-portal-creates)).

## Portal request

One run of a software template. Backstage stores it in its own database (in memory) only while the run
lasts. Infrahub keeps the result: the branch, the nodes and the proposed change.

| Field | Source | Notes |
|---|---|---|
| `workflow` | Template name | `create-tenant`, `add-network-segment`, `add-server` or `generate-fabric` |
| `requester` | `user.entity.spec.profile.displayName`, falling back to `user.ref` | Always `guest` with the guest sign-in (R11). Written into the branch and proposed change descriptions |
| `parameters` | Form | Per workflow, below |
| `branch` | Derived from the name, or entered for `generate-fabric` | See "Branch name" |
| `reuseBranch` | Form checkbox, off by default | When on, an existing branch is reused instead of rejected |
| `generatorResults` | `avd:generator:*` outputs | One per generator: name, task ID, state, conclusion |
| `proposedChange` | `infrahub:proposedchange:create` output | `id` and `url`, the external link |

### States

```text
form ─▶ checking ─▶ branch created ─▶ nodes written ─▶ generators running ─▶ proposed change opened ─▶ done
          │               │                 │                  │
          ▼               ▼                 ▼                  ▼
       rejected      failed (no write)  failed (branch     generators failed or result unknown
     (nothing         if the branch      kept, partial      ─▶ proposed change still opened ─▶ done with warning
      written)        exists)            writes reported)
```

- **Rejected.** An `infrahub:node:assertabsent` step found a node with a name the run would create, or
  `avd:preflight:check` found a problem with the branch or a gateway. Nothing exists in Infrahub.
- **Failed after branch creation.** The run stops at the failed step. The branch and the nodes already
  written stay, and the error names the step. Infrahub does not roll back.
- **Generators failed, or result unknown.** The proposed change is still opened so the reviewer can view the
  failure (User Story 1, scenario 3). The run ends with a warning output rather than an error.

### Branch name

- **Derivation.** `<prefix>-<slug(name)>`. The prefixes are the Streamlit ones: `add-tenant-`,
  `add-segment-` and `add-server-`. `generate-fabric` suggests `generate-<slug(fabric)>-<YYYYmmdd-HHMM>`, and
  the requester can edit it.
- **`slug`.** Lower case. Every run of characters outside `[a-z0-9-]` becomes one `-`. Leading and trailing
  `-` are removed.
- **Validity.** The result must match Infrahub's branch name rules: no spaces, and not ending in `.lock`
  or `/`. The form rejects a name whose slug is empty.
- **Existence.** The branch must not exist, unless `reuseBranch` is on.

## Workflow parameters and validation

The form checks a field when "Form check" says so. Before the branch is created, the template's steps check
again, as "Backend check" says:

- `infrahub:node:assertabsent` steps check, on the default branch, that no node has a name the run would
  create. Each step fails on its own.
- `avd:preflight:check` checks the branch name, whether the branch exists, and the gateway.

The step IDs and their inputs are in [contracts/templates.md](./contracts/templates.md).

**Node picker values.** An `InfrahubNodePicker` that chooses one node stores `{ id, label }`
(`type: object`, `storeLabel: true`). The templates send `id` to Infrahub and write `label` into
descriptions. A picker with `type: array` stores a list of `{ id }`. Every picker reads the configured
default branch (`defaultBranch: true`).

### Create Tenant

| Field | Type | Rules | Form check | Backend check | Writes |
|---|---|---|---|---|---|
| `name` | string | Required. Slug must not be empty | `AvdUniqueName`: no `EvpnTenant` with this `name` | `free-name`: no `EvpnTenant` with `name__value` | `EvpnTenant.name` |
| `macVrfVniBase` | integer | 1 to 16777000, default 20000 | Range (JSON Schema) | none | `EvpnTenant.mac_vrf_vni_base` |
| `fabrics` | array of `{ id }` | Required, `minItems: 1`. `NetworkFabric` | `InfrahubNodePicker` | `names`: at least one fabric (`atLeast: 1`) | `EvpnTenant.fabrics` |
| `branch` | string | Required. `add-tenant-<slug(name)>` | `AvdBranchName` | `check` | Branch |

Writes, in order: `EvpnTenantCreate`. Generators, in order: `generate-avd-device-hostvar`, then
`generate-avd-device-structured-config`, each for its whole target group.

### Add Network Segment

| Field | Type | Rules | Form check | Backend check | Writes |
|---|---|---|---|---|---|
| `name` | string | Required | `AvdUniqueName`: no `IpamVLAN` with this `name` | `free-name`: no `IpamVLAN` with `name__value` | `IpamVLAN.name`, `EvpnSvi.name` |
| `tenant` | `{ id, label }` | Required. `EvpnTenant` | `InfrahubNodePicker` | none | `IpamVRF.tenant` (`id`); proposed change description (`label`) |
| `l2domain` | `{ id, label }` | Required. `IpamL2Domain` | `InfrahubNodePicker` | none | `IpamVLAN.l2domain` (`id`) |
| `vlanId` | integer | 1 to 4094, default 100 | `AvdUniqueName`: no `IpamVLAN` with this `vlan_id` in the chosen `l2domain` | `free-vlan-id`: no `IpamVLAN` with `vlan_id__value` and `l2domain__ids` | `IpamVLAN.vlan_id`, `EvpnSvi.svi_id` |
| `gateway` | string | Required. IPv4 interface address in CIDR notation, prefix 1 to 31 | `AvdCidr`: parsed, not a regular expression | `check`: `cidr` | `EvpnSvi.ip_address_virtual` |
| `vrfName` | string | Optional | `AvdUniqueName`: no `IpamVRF` with this `name` | `free-vrf`, only when set: no `IpamVRF` with `name__value` | `IpamVRF.name` |
| `vrfVni` | integer | 1 to 16777215, default 100. Shown only when `vrfName` is set | Range | none | `IpamVRF.vrf_vni` |
| `fabric` | `{ id, label }` | Required. `NetworkFabric` | `InfrahubNodePicker` | none | Proposed change description only (`label`), as in Streamlit |
| `branch` | string | Required. `add-segment-<slug(name)>` | `AvdBranchName` | `check` | Branch |

**Required L2 domain.** Streamlit allows an empty L2 domain, but `IpamVLAN.l2domain` is mandatory in the
live schema, so the portal requires it. This matches the how-to page, which marks every field except the
VRF name as required.

**Writes, in order:**

1. `IpamVLANCreate`, with `status: active`.
2. When `vrfName` is set:
   1. `IpamVRFCreate`, with `namespace: { hfid: ["default"] }`.
   2. `EvpnSviCreate`, with `enabled: true` and linked to the VRF and the VLAN.

When `vrfName` is empty, the run output states that the SVI needs a VRF assigned later.

**Generators**: the same as for Create Tenant.

### Add Server

| Field | Type | Rules | Form check | Backend check | Writes |
|---|---|---|---|---|---|
| `name` | string | Required | `AvdUniqueName`: no `ComputePhysicalServer` with this `name` | `free-name`: no `ComputePhysicalServer` with `name__value` | `ComputePhysicalServer.name` |
| `rack` | `{ id, label }` | Required. `LocationRack` with `rack_type = compute`, shown as `<rack> (<pod>)` | `InfrahubNodePicker` with `filters: { rack_type__value: compute }` and `labelTemplate: '{name.value} ({pod.node.name.value})'` | none | `ComputePhysicalServer.rack` (`id`); branch and proposed change descriptions (`label`) |
| `template` | `{ id, label }` | Required. `TemplateComputePhysicalServer` | `InfrahubNodePicker` | none | `ComputePhysicalServer.object_template` (`id`); proposed change description (`label`) |
| `branch` | string | Required. `add-server-<slug(name)>` | `AvdBranchName` | `check` | Branch |

**Writes**: `ComputePhysicalServerCreate`, sent by `infrahub:node:upsert` with `mode: create`, with
`status: provisioning` and `member_of_groups` set to the `servers` group. The group is referenced by its
human-friendly ID, so no step reads it. The template supplies `role`.

**Generators**: waits for `generate-server-cabling`, which the creation trigger starts.

### Generate Fabric

| Field | Type | Rules | Form check | Backend check | Writes |
|---|---|---|---|---|---|
| `fabric` | `{ id, label }` | Required. `NetworkFabric` | `InfrahubNodePicker`, filled in from the fabric view as `{ id, label }` | none | `gen-fabric` `nodes` (`id`); descriptions (`label`) |
| `branch` | string | Required. Suggested `generate-<fabric>-<YYYYmmdd-HHMM>` | `AvdBranchName`: branch validity and existence | `check` | Branch |

**Writes**: none directly. **Generators**: `generate-fabric` for the chosen fabric. Triggers start the
generators after it.

## Infrahub nodes the portal reads

| Kind | Read by | Fields |
|---|---|---|
| `Branch` | Branch selector, branch checks | `name`, `is_default` |
| `NetworkFabric` | Home page, fabric view, pickers, `avd:nodes:labels` (Create Tenant) | `name`; `display_label`; settings (`virtual_router_mac`, `underlay_routing_protocol`, `overlay_routing_protocol`, `p2p_uplinks_mtu`, `spanning_tree_mode`); `spanning_tree_priorities`; `device_designs`; `children` (pods) |
| `NetworkPod` | Fabric view | `name`, `role`, `device_designs`, racks |
| `LocationRack` | Fabric view, rack picker | `name`, `rack_type`, `pod`, `device_designs`, devices |
| `DcimDevice` | Home page (counts by role), fabric view | `name`, `role`, `interfaces` with their links |
| `NetworkLink` | Cabling diagram | Endpoints and the devices they belong to |
| `ComputePhysicalServer` | Cabling diagram, name checks | `name`, `rack`, interfaces with their links |
| `EvpnTenant` | Home page, fabric view, picker, name checks | `name`, `mac_vrf_vni_base`, `fabrics`, VRFs, L2 VLAN count |
| `IpamVRF` | Home page, fabric view, name checks | `name`, `vrf_vni`, `tenant`, SVI count |
| `IpamVLAN` | Name checks | `name`; `vlan_id` with `l2domain` |
| `IpamL2Domain`, `TemplateComputePhysicalServer` | Pickers | `display_label` |
| `MlagDomain` | Fabric view | Count, filtered to the fabric |
| `CoreGeneratorDefinition` | `avd:generator:run` | `id`, `name` |
| `InfrahubTask` | `avd:generator:*` | `id`, `state`, `conclusion`, `workflow`, `related_nodes` |
| `CoreProposedChange` | Home page widget (plugin) | Open proposed changes |

## Infrahub accounts and permissions

Declared in `portal_permissions.yml`, except for the account itself and its token (see
[research R12](./research.md#r12-infrahub-accounts-and-permissions)).

| Object | Kind | Values |
|---|---|---|
| Account | `CoreAccount` | `backstage-portal`, of type `User`. Created by `invoke init-portal-account` |
| Group | `CoreAccountGroup` | `Backstage portal`, members: `backstage-portal` |
| Role | `CoreAccountRole` | `Backstage portal writer`, groups: `Backstage portal` |
| View | `CoreObjectPermission` | `*:*:view:allow_all`. This one already exists by default |
| Create and update | `CoreObjectPermission` | `Evpn:Tenant`, `Ipam:VLAN`, `Ipam:VRF`, `Evpn:Svi`, `Compute:PhysicalServer`; actions `create`, `update`; decision `allow_other` |
| Open proposed change | `CoreObjectPermission` | `Core:ProposedChange:create:allow_other` |
