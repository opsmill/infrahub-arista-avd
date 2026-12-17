/**
 * The fabric view queries, ported from service_catalog/pages/4_Fabric_View.py.
 */

type Value<T> = { value: T };
type Edges<T> = { edges: { node: T }[] };

export type DeviceDesign = { role: Value<string | null>; device_quantity: Value<number | null> };

export type RackNode = {
  id: string;
  name: Value<string>;
  rack_type: Value<string | null>;
  device_designs: Edges<DeviceDesign>;
  devices: Edges<{ id?: string; name?: Value<string>; role?: Value<string | null> }>;
};

export type PodNode = {
  id?: string;
  name?: Value<string>;
  role?: Value<string | null>;
  device_designs?: Edges<DeviceDesign>;
  racks?: Edges<RackNode>;
};

export type FabricNode = {
  id: string;
  name: Value<string>;
  virtual_router_mac: Value<string | null>;
  underlay_routing_protocol: Value<string | null>;
  overlay_routing_protocol: Value<string | null>;
  p2p_uplinks_mtu: Value<number | null>;
  spanning_tree_mode: Value<string | null>;
  spanning_tree_priorities: Edges<{ role: Value<string | null>; priority: Value<number | null> }>;
  device_designs: Edges<DeviceDesign>;
  children: Edges<PodNode>;
};

export type TenantNode = {
  name: Value<string>;
  mac_vrf_vni_base: Value<number | null>;
  vrfs: Edges<{ name: Value<string>; vrf_vni: Value<number | null>; svis: { count: number } }>;
  l2vlans: { count: number };
};

export type FabricTopologyResult = {
  NetworkFabric: Edges<FabricNode>;
  EvpnTenant: Edges<TenantNode>;
};

export const FABRIC_TOPOLOGY_QUERY = `
  query AvdFabricTopology($name: String!) {
    NetworkFabric(name__value: $name) {
      edges { node {
        id
        name { value }
        virtual_router_mac { value }
        underlay_routing_protocol { value }
        overlay_routing_protocol { value }
        p2p_uplinks_mtu { value }
        spanning_tree_mode { value }
        spanning_tree_priorities { edges { node { role { value } priority { value } } } }
        device_designs { edges { node { role { value } device_quantity { value } } } }
        children {
          edges { node {
            ... on NetworkPod {
              id
              name { value }
              role { value }
              device_designs { edges { node { role { value } device_quantity { value } } } }
              racks {
                edges { node {
                  id
                  name { value }
                  rack_type { value }
                  device_designs { edges { node { role { value } device_quantity { value } } } }
                  devices { edges { node { ... on DcimDevice { id name { value } role { value } } } } }
                } }
              }
            }
          } }
        }
      } }
    }
    EvpnTenant(fabrics__name__value: $name) {
      edges { node {
        name { value }
        mac_vrf_vni_base { value }
        vrfs { edges { node { name { value } vrf_vni { value } svis { count } } } }
        l2vlans { count }
      } }
    }
  }
`;

/**
 * MLAG domains whose peers are devices of this fabric. The Streamlit page
 * counted every MLAG domain in Infrahub.
 */
export const FABRIC_MLAG_QUERY = `
  query AvdFabricMlag($devices: [ID]) {
    MlagDomain(peers__ids: $devices) { count }
  }
`;

export type FabricMlagResult = { MlagDomain: { count: number } };

/** Link IDs of every interface of the fabric's devices and of the servers in its racks. */
export const FABRIC_LINK_IDS_QUERY = `
  query AvdFabricLinkIds($name: String!) {
    NetworkFabric(name__value: $name) {
      edges { node { children { edges { node {
        ... on NetworkPod {
          devices { edges { node { ... on DcimDevice {
            interfaces { edges { node { ... on InterfacePhysical { connector { node { id } } } } } }
          } } } }
          racks { edges { node {
            id
            devices { edges { node { ... on DcimDevice {
              interfaces { edges { node { ... on InterfacePhysical { connector { node { id } } } } } }
            } } } }
          } } }
        }
      } } } } }
    }
  }
`;

type Interfaces = Edges<{ connector?: { node: { id: string } | null } | null }>;

export type FabricLinkIdsResult = {
  NetworkFabric: Edges<{
    children: Edges<{
      devices?: Edges<{ interfaces?: Interfaces }>;
      racks?: Edges<{ id: string; devices?: Edges<{ interfaces?: Interfaces }> }>;
    }>;
  }>;
};

/** Servers in the fabric's racks, and their links. */
export const RACK_SERVERS_QUERY = `
  query AvdRackServers($racks: [ID]) {
    ComputePhysicalServer(rack__ids: $racks) {
      edges { node {
        interfaces { edges { node { ... on InterfacePhysical { connector { node { id } } } } } }
      } }
    }
  }
`;

export type RackServersResult = {
  ComputePhysicalServer: Edges<{ interfaces?: Interfaces }>;
};

export const LINKS_QUERY = `
  query AvdLinks($ids: [ID]) {
    NetworkLink(ids: $ids) { edges { node {
      connected_endpoints { edges { node {
        ... on InterfacePhysical {
          name { value }
          device { node {
            ... on DcimDevice { name { value } role { value } }
            ... on ComputePhysicalServer { name { value } role { value } }
          } }
        }
      } } }
    } } }
  }
`;

export type Endpoint = {
  name?: Value<string>;
  device?: { node: { name?: Value<string>; role?: Value<string | null> } | null } | null;
};

export type LinksResult = {
  NetworkLink: Edges<{ connected_endpoints: Edges<Endpoint> }>;
};

/** Link IDs are read in batches of this size, as on the Streamlit page. */
export const LINK_BATCH_SIZE = 10;

function connectorIds(interfaces: Interfaces | undefined): string[] {
  return (interfaces?.edges ?? [])
    .map(edge => edge.node.connector?.node?.id)
    .filter((id): id is string => Boolean(id));
}

/** Every link ID of the fabric's devices, and the IDs of its racks. */
export function fabricLinkIds(data: FabricLinkIdsResult): {
  linkIds: string[];
  rackIds: string[];
} {
  const links = new Set<string>();
  const racks: string[] = [];
  for (const fabric of data.NetworkFabric.edges) {
    for (const pod of fabric.node.children.edges) {
      for (const device of pod.node.devices?.edges ?? []) {
        connectorIds(device.node.interfaces).forEach(id => links.add(id));
      }
      for (const rack of pod.node.racks?.edges ?? []) {
        racks.push(rack.node.id);
        for (const device of rack.node.devices?.edges ?? []) {
          connectorIds(device.node.interfaces).forEach(id => links.add(id));
        }
      }
    }
  }
  return { linkIds: [...links].sort(), rackIds: racks };
}

export function serverLinkIds(data: RackServersResult): string[] {
  return data.ComputePhysicalServer.edges.flatMap(edge =>
    connectorIds(edge.node.interfaces),
  );
}

export function batches<T>(items: T[], size = LINK_BATCH_SIZE): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
}
