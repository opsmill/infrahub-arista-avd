# Contract: software templates

The templates are files under `portal/templates/`. The portal registers them through `catalog.locations`
with `rules: [{ allow: [Template] }]`. Each template:

- has `spec.owner: group:default/network-team` and `spec.type: service`;
- carries the tag `infrahub`;
- writes nodes with `infrahub:graphql:execute` and `<Kind>Create` mutations, never with an upsert
  ([research R4](../research.md#r4-infrahub-125-compatibility-of-the-plugins)).

Field names, types and rules are in [data-model.md](../data-model.md#workflow-parameters-and-validation). The
`avd:*` actions are described in [scaffolder-actions.md](./scaffolder-actions.md).

Every template ends with these outputs:

- `links`: "View proposed change" (`steps.pc.output.url`), and for Add Server, also "View server".
- `text`: one line per generator result. When the VRF name is empty, it also states that the SVI needs a VRF.

## Shared step pattern

| # | Step ID | Action | Purpose |
|---|---|---|---|
| 1 | `names` | `avd:nodes:labels` | Read the display names of the chosen nodes, for the descriptions |
| 2 | `check` | `avd:preflight:check` | Reject conflicts before any write |
| 3 | `branch` | `infrahub:branch:create` | `reuseExisting: ${{ parameters.reuseBranch }}`; description `Requested by <requester> through the portal: <summary>` |
| 4… | workflow writes | `infrahub:graphql:execute` | `<Kind>Create` on `steps.branch.output.name` |
| … | `gen-*` | `avd:generator:run` or `avd:generator:await-trigger` | With `continueOnFailure: true` |
| last | `pc` | `avd:proposedchange:open` | Name and description below |

## `create-tenant`

- **Title**: Create Tenant
- **Branch**: `add-tenant-<slug(name)>`
- **Checks**: `EvpnTenant { name__value }`. The `names` step fails unless at least one fabric is chosen:
  `minItems` on the multi-select picker pads the list with an empty entry, which breaks the form, and a
  `required` multi-select picker is blocked by the browser's own check.
- **Writes**: `tenant`, which sends `EvpnTenantCreate(data: { name, mac_vrf_vni_base, fabrics })`
- **Generators**:
  1. `gen-hostvar`: `avd:generator:run` for `generate-avd-device-hostvar`
  2. `gen-structured`: `avd:generator:run` for `generate-avd-device-structured-config`
- **Proposed change**: name `Add tenant: <name>`. The description lists the VNI base, the fabric names and
  the requester.

## `add-network-segment`

- **Title**: Add Network Segment
- **Branch**: `add-segment-<slug(name)>`
- **Checks**:
  - `IpamVLAN { name__value }` and `IpamVLAN { vlan_id__value, l2domain__ids }`
  - when `vrfName` is set, in a separate `check-vrf` step with `if:`: `IpamVRF { name__value }`
  - `cidr: [gateway]`
- **Writes**:
  1. `vlan` sends `IpamVLANCreate`.
  2. `vrf` sends `IpamVRFCreate`, only `if: ${{ parameters.vrfName }}`.
  3. `svi` sends `EvpnSviCreate`, with the same `if:`. It uses `steps.vrf.output.data.IpamVRFCreate.object.id`
     and `steps.vlan.output.data.IpamVLANCreate.object.id`.
- **Generators**: the same as `create-tenant`.
- **Proposed change**: name `Add network segment: <name>`. The description lists the tenant name, the
  target fabric name, the VLAN ID, the gateway and the requester.

## `add-server`

- **Title**: Add Server
- **Branch**: `add-server-<slug(name)>`
- **Checks**: `ComputePhysicalServer { name__value }`
- **Writes**: `server` sends `ComputePhysicalServerCreate(data: { name, rack, object_template, status: "provisioning", member_of_groups: [{ hfid: ["servers"] }] })`.
  The group is referenced by its human-friendly ID, so no read step is needed.
- **Generators**: `gen-cabling` runs `avd:generator:await-trigger` for `generate-server-cabling`, with
  `node: <server id>`.
- **Proposed change**: name `Add server: <name>`.
- **Extra output**: the link "View server", which is
  `${{ steps.pc.output.infrahubUrl }}/objects/ComputePhysicalServer/<id>?branch=<branch>`.

## `generate-fabric`

- **Title**: Generate Fabric
- **Branch**: the `branch` field, suggested as `generate-<slug(fabric)>-<YYYYmmdd-HHMM>`.
- **Checks**: the branch only.
- **Writes**: none.
- **Generators**: `gen-fabric` runs `avd:generator:run` for `generate-fabric`, with `nodes: [fabric]`. The
  output text states that triggers continue with the pod, rack, hostvar and structured config generators.
- **Proposed change**: name `Generate fabric: <fabric>`.
- **Started from**: the fabric view, with the link
  `/create/templates/default/generate-fabric?formData={"fabric":"<id>","branch":"<suggested>"}`.
