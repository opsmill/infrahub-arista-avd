import { ReactNode } from 'react';
import {
  Link,
  Progress,
  Table,
  TableColumn,
  WarningPanel,
} from '@backstage/core-components';
import Box from '@material-ui/core/Box';
import Grid from '@material-ui/core/Grid';
import Typography from '@material-ui/core/Typography';
import {
  useInfrahubBranch,
  useInfrahubQuery,
} from '@opsmill/backstage-plugin-catalog-module-infrahub';
import {
  DEVICE_ROLES_QUERY,
  DeviceRolesResult,
  FABRICS_QUERY,
  FabricsResult,
  TENANTS_QUERY,
  TenantsResult,
  VRFS_QUERY,
  VrfsResult,
} from '../queries/home';
import { deviceCounts } from './deviceCounts';
import { useInfrahubLinks } from '../components/useInfrahubLinks';

/** Each card shows its own loading state and error, so one failure does not hide the others. */
function Loaded<T>(props: {
  state: { data?: T; loading: boolean; error?: Error };
  what: string;
  children: (data: T) => ReactNode;
}) {
  const { state, what, children } = props;
  if (state.loading) {
    return <Progress />;
  }
  if (state.error || !state.data) {
    return (
      <WarningPanel
        severity="error"
        title={`Could not read ${what} from Infrahub`}
        message={state.error?.message}
      />
    );
  }
  return <>{children(state.data)}</>;
}

export function FabricsCard() {
  const { branch } = useInfrahubBranch();
  const links = useInfrahubLinks();
  const state = useInfrahubQuery<FabricsResult>(FABRICS_QUERY, {});
  return (
    <Loaded state={state} what="the fabrics">
      {data => {
        const fabrics = data.NetworkFabric.edges.map(edge => edge.node);
        if (fabrics.length === 0) {
          return <Typography>No fabrics on branch {branch}.</Typography>;
        }
        return (
          <Box>
            {fabrics.map(fabric => (
              <Box key={fabric.id} display="flex" justifyContent="space-between" py={0.5}>
                <Link to={`/fabrics/${encodeURIComponent(fabric.name.value)}`}>
                  {fabric.name.value}
                </Link>
                <Link to={links.object('NetworkFabric', fabric.id, branch)} target="_blank">
                  View in Infrahub
                </Link>
              </Box>
            ))}
            <Typography variant="caption">
              {fabrics.length} fabric(s) on branch {branch}
            </Typography>
          </Box>
        );
      }}
    </Loaded>
  );
}

type TenantRow = { id: string; tenant: string; vniBase: string; fabrics: string };

export function TenantsCard() {
  const state = useInfrahubQuery<TenantsResult>(TENANTS_QUERY, {});
  const columns: TableColumn<TenantRow>[] = [
    { title: 'Tenant', field: 'tenant' },
    { title: 'VNI base', field: 'vniBase' },
    { title: 'Fabrics', field: 'fabrics' },
  ];
  return (
    <Loaded state={state} what="the EVPN tenants">
      {data => (
        <Table<TenantRow>
          options={{ paging: false, search: false, toolbar: false, padding: 'dense' }}
          columns={columns}
          emptyContent={<Box p={2}>No EVPN tenants.</Box>}
          data={data.EvpnTenant.edges.map(({ node }) => ({
            id: node.id,
            tenant: node.name.value,
            vniBase: String(node.mac_vrf_vni_base.value ?? ''),
            fabrics: node.fabrics.edges.map(edge => edge.node.name.value).join(', '),
          }))}
        />
      )}
    </Loaded>
  );
}

type VrfRow = { id: string; vrf: string; vni: string; tenant: string };

export function VrfsCard() {
  const state = useInfrahubQuery<VrfsResult>(VRFS_QUERY, {});
  const columns: TableColumn<VrfRow>[] = [
    { title: 'VRF', field: 'vrf' },
    { title: 'VNI', field: 'vni' },
    { title: 'Tenant', field: 'tenant' },
  ];
  return (
    <Loaded state={state} what="the VRFs">
      {data => (
        <Table<VrfRow>
          options={{ paging: false, search: false, toolbar: false, padding: 'dense' }}
          columns={columns}
          emptyContent={<Box p={2}>No VRFs.</Box>}
          data={data.IpamVRF.edges.map(({ node }) => ({
            id: node.id,
            vrf: node.name.value,
            vni: String(node.vrf_vni.value ?? ''),
            tenant: node.tenant?.node?.name.value ?? '',
          }))}
        />
      )}
    </Loaded>
  );
}

export function DeviceCountsCard() {
  const state = useInfrahubQuery<DeviceRolesResult>(DEVICE_ROLES_QUERY, {});
  return (
    <Loaded state={state} what="the devices">
      {data => {
        const counts = deviceCounts(data);
        if (counts.empty) {
          return (
            <Typography>
              No fabric devices yet. Run the fabric generators to create devices.
            </Typography>
          );
        }
        return (
          <Grid container spacing={2}>
            {[...counts.byRole, { role: 'total', label: 'Total', count: counts.total }].map(
              item => (
                <Grid item xs key={item.role}>
                  <Typography variant="overline">{item.label}</Typography>
                  <Typography variant="h4">{item.count}</Typography>
                </Grid>
              ),
            )}
          </Grid>
        );
      }}
    </Loaded>
  );
}
