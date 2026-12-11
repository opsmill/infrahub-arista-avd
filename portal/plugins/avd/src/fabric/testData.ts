import { FabricNode, PodNode, RackNode } from '../queries/fabric';

const design = (role: string, quantity: number) => ({
  node: { role: { value: role }, device_quantity: { value: quantity } },
});

export function rack(
  name: string,
  type: string,
  leaves: number,
  l2leaves: number,
  devices: { id: string; name: string; role: string }[] = [],
): { node: RackNode } {
  return {
    node: {
      id: `id-${name}`,
      name: { value: name },
      rack_type: { value: type },
      device_designs: {
        edges: [design('leaf', leaves), ...(l2leaves ? [design('l2leaf', l2leaves)] : [])],
      },
      devices: {
        edges: devices.map(device => ({
          node: { id: device.id, name: { value: device.name }, role: { value: device.role } },
        })),
      },
    },
  };
}

export function pod(
  name: string,
  role: string,
  spines: number,
  racks: { node: RackNode }[],
): { node: PodNode } {
  return {
    node: {
      id: `id-${name}`,
      name: { value: name },
      role: { value: role },
      device_designs: { edges: spines ? [design('spine', spines)] : [] },
      racks: { edges: racks },
    },
  };
}

/** Two pods of two racks, plus a fabric pod holding the super-spines. */
export const sampleFabric: FabricNode = {
  id: 'fabric-1',
  name: { value: 'Fabric-L3LS' },
  virtual_router_mac: { value: '00:1c:73:00:00:99' },
  underlay_routing_protocol: { value: 'ebgp' },
  overlay_routing_protocol: { value: 'ebgp' },
  p2p_uplinks_mtu: { value: 9214 },
  spanning_tree_mode: { value: 'mstp' },
  spanning_tree_priorities: {
    edges: [{ node: { role: { value: 'leaf' }, priority: { value: 4096 } } }],
  },
  device_designs: { edges: [design('super_spine', 2)] },
  children: {
    edges: [
      pod('superspine-pod', 'fabric', 0, []),
      pod('pod-1', 'pod', 2, [
        rack('rack-1', 'compute', 2, 1, [
          { id: 'l2-1', name: 'l2leaf-1', role: 'l2leaf' },
          { id: 'leaf-1', name: 'leaf-1', role: 'leaf' },
        ]),
        rack('rack-2', 'storage', 2, 0),
      ]),
      pod('pod-2', 'pod', 2, [rack('rack-3', 'compute', 2, 0), rack('rack-4', 'network', 1, 0)]),
    ],
  },
};
