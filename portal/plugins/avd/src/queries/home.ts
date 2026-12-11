import { DEVICE_ROLES } from '../roles';

/**
 * The home page queries, ported from the Streamlit dashboard
 * (service_catalog/utils/api.py and pages/0_Dashboard.py).
 */

export const FABRICS_QUERY = `
  query AvdFabrics {
    NetworkFabric { edges { node { id name { value } } } }
  }
`;

export type FabricsResult = {
  NetworkFabric: { edges: { node: { id: string; name: { value: string } } }[] };
};

export const TENANTS_QUERY = `
  query AvdTenants {
    EvpnTenant {
      edges { node {
        id
        name { value }
        mac_vrf_vni_base { value }
        fabrics { edges { node { name { value } } } }
      } }
    }
  }
`;

export type TenantsResult = {
  EvpnTenant: {
    edges: {
      node: {
        id: string;
        name: { value: string };
        mac_vrf_vni_base: { value: number | null };
        fabrics: { edges: { node: { name: { value: string } } }[] };
      };
    }[];
  };
};

export const VRFS_QUERY = `
  query AvdVrfs {
    IpamVRF {
      edges { node {
        id
        name { value }
        vrf_vni { value }
        tenant { node { name { value } } }
      } }
    }
  }
`;

export type VrfsResult = {
  IpamVRF: {
    edges: {
      node: {
        id: string;
        name: { value: string };
        vrf_vni: { value: number | null };
        tenant: { node: { name: { value: string } } | null } | null;
      };
    }[];
  };
};

/**
 * Network devices by role: every fabric role of the schema, so servers are
 * left out and every fabric design (L3LS, L2LS, campus, ISIS-LDP) is counted.
 */
export const DEVICE_ROLES_QUERY = `
  query AvdDeviceRoles {
    DcimDevice(role__values: ${JSON.stringify(DEVICE_ROLES.map(item => item.role))}) {
      count
      edges { node { role { value } } }
    }
  }
`;

export type DeviceRolesResult = {
  DcimDevice: {
    count: number;
    edges: { node: { role: { value: string | null } } }[];
  };
};
