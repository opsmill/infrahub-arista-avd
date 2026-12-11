import { DeviceDesign, FabricNode } from '../queries/fabric';
import { L2_LEAF_ROLES, LEAF_ROLES, SPINE_ROLES, SUPER_SPINE_ROLES } from '../roles';

/** The quantity a container's design declares for `roles`; no design means none. */
export function designQuantity(
  container: { device_designs?: { edges: { node: DeviceDesign }[] } },
  roles: string | string[],
): number {
  const wanted = Array.isArray(roles) ? roles : [roles];
  return (container.device_designs?.edges ?? [])
    .filter(edge => wanted.includes(edge.node.role.value ?? ''))
    .reduce((total, edge) => total + (edge.node.device_quantity.value ?? 0), 0);
}

export type FabricSummary = {
  totalDevices: number;
  superSpines: number;
  spines: number;
  racks: number;
  l3Leaves: number;
  l2Leaves: number;
  mlagPairs: number;
};

/**
 * Sizes worked out from the design quantities, not from existing devices, as
 * on the Streamlit page. Spines include L3 and L2 spines, and L3 leaves
 * include border leaves, so L2LS and campus designs are counted too. Pods with the role `fabric` hold the super-spines,
 * which the fabric's own design declares, so they are left out of the spine
 * and rack totals.
 */
export function fabricSummary(fabric: FabricNode): FabricSummary {
  const superSpines = designQuantity(fabric, SUPER_SPINE_ROLES);
  let spines = 0;
  let racks = 0;
  let l3Leaves = 0;
  let l2Leaves = 0;
  for (const { node: pod } of fabric.children.edges) {
    if (pod.role?.value === 'fabric') {
      continue;
    }
    spines += designQuantity(pod, SPINE_ROLES);
    for (const { node: rack } of pod.racks?.edges ?? []) {
      racks += 1;
      l3Leaves += designQuantity(rack, LEAF_ROLES);
      l2Leaves += designQuantity(rack, L2_LEAF_ROLES);
    }
  }
  return {
    totalDevices: superSpines + spines + l3Leaves + l2Leaves,
    superSpines,
    spines,
    racks,
    l3Leaves,
    l2Leaves,
    mlagPairs: Math.floor(l3Leaves / 2),
  };
}

/** IDs of the devices in the fabric's racks, for the MLAG domain count. */
export function rackDeviceIds(fabric: FabricNode): string[] {
  return fabric.children.edges.flatMap(({ node: pod }) =>
    (pod.racks?.edges ?? []).flatMap(({ node: rack }) =>
      rack.devices.edges
        .map(edge => edge.node.id)
        .filter((id): id is string => Boolean(id)),
    ),
  );
}
