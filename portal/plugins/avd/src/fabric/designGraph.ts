import { FabricNode } from '../queries/fabric';
import { designQuantity } from './summary';
import { L2_LEAF_ROLES, LEAF_ROLES, SPINE_ROLES, SUPER_SPINE_ROLES } from '../roles';

/** The node and edge shapes InfrahubGraph draws. */
export type GraphNode = { id: string; kind: string; label: string; depth: number; href?: string };
export type GraphEdge = { from: string; to: string; label?: string };

/**
 * The design diagram: the fabric (depth 0), its pods (1), their racks (2) and
 * the L2 leaf devices that exist in each rack (3), with the labels of the
 * Streamlit page. Kinds set the colours InfrahubGraph uses.
 */
export function designGraph(fabric: FabricNode): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const superSpines = designQuantity(fabric, SUPER_SPINE_ROLES);

  nodes.push({ id: fabric.id, kind: 'NetworkFabric', label: fabric.name.value, depth: 0 });

  fabric.children.edges.forEach(({ node: pod }, podIndex) => {
    const podName = pod.name?.value ?? `pod ${podIndex + 1}`;
    const podId = pod.id ?? `pod-${podIndex}`;
    const sizing =
      pod.role?.value === 'fabric'
        ? `${superSpines} SS`
        : `${designQuantity(pod, SPINE_ROLES)} spines`;
    nodes.push({ id: podId, kind: 'NetworkPod', label: `${podName} · ${sizing}`, depth: 1 });
    edges.push({ from: fabric.id, to: podId });

    for (const { node: rack } of pod.racks?.edges ?? []) {
      const leaves = designQuantity(rack, LEAF_ROLES);
      const l2leaves = designQuantity(rack, L2_LEAF_ROLES);
      const tag = `${leaves}L3${l2leaves ? `+${l2leaves}L2` : ''}`;
      const type = rack.rack_type.value ?? '';
      nodes.push({
        id: rack.id,
        kind: 'LocationRack',
        label: `${rack.name.value} · ${type} | ${tag}`,
        depth: 2,
      });
      edges.push({ from: podId, to: rack.id });

      for (const { node: device } of rack.devices.edges) {
        if (!L2_LEAF_ROLES.includes(device.role?.value ?? '') || !device.id || !device.name) {
          continue;
        }
        nodes.push({
          id: device.id,
          kind: 'DcimDevice',
          label: `${device.name.value} · L2 leaf`,
          depth: 3,
        });
        edges.push({ from: rack.id, to: device.id });
      }
    }
  });

  return { nodes, edges };
}
