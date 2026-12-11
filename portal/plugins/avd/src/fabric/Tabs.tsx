import { InfoCard, Table, TableColumn } from '@backstage/core-components';
import Box from '@material-ui/core/Box';
import Grid from '@material-ui/core/Grid';
import Typography from '@material-ui/core/Typography';
import { InfrahubGraph } from '@opsmill/backstage-plugin-catalog-module-infrahub';
import { FabricNode, TenantNode } from '../queries/fabric';
import { designGraph } from './designGraph';

/** The design diagram: fabric, pods, racks and L2 leaves, in columns by depth. */
export function DesignTab(props: { fabric: FabricNode }) {
  const graph = designGraph(props.fabric);
  return <InfrahubGraph nodes={graph.nodes} edges={graph.edges} height={560} />;
}

function Setting(props: { label: string; value: string | number | null | undefined }) {
  return (
    <Grid item xs={12} sm={6} md={4}>
      <Typography variant="overline">{props.label}</Typography>
      <Typography>{props.value ?? '—'}</Typography>
    </Grid>
  );
}

export function SettingsTab(props: { fabric: FabricNode }) {
  const { fabric } = props;
  const priorities = fabric.spanning_tree_priorities.edges.map(edge => edge.node);
  return (
    <InfoCard title="Fabric settings">
      <Grid container spacing={2}>
        <Setting label="Underlay routing protocol" value={fabric.underlay_routing_protocol.value} />
        <Setting label="Overlay routing protocol" value={fabric.overlay_routing_protocol.value} />
        <Setting label="Virtual router MAC" value={fabric.virtual_router_mac.value} />
        <Setting label="P2P uplink MTU" value={fabric.p2p_uplinks_mtu.value} />
        <Setting label="Spanning-tree mode" value={fabric.spanning_tree_mode.value} />
      </Grid>
      <Box mt={2}>
        <Typography variant="overline">Spanning-tree priorities</Typography>
        {priorities.length === 0 ? (
          <Typography>None set.</Typography>
        ) : (
          priorities.map(priority => (
            <Typography key={priority.role.value ?? ''}>
              {priority.role.value}: {priority.priority.value}
            </Typography>
          ))
        )}
      </Box>
    </InfoCard>
  );
}

type VrfRow = { vrf: string; vni: string; svis: number };

export function TenantsTab(props: { tenants: TenantNode[] }) {
  const columns: TableColumn<VrfRow>[] = [
    { title: 'VRF', field: 'vrf' },
    { title: 'VNI', field: 'vni' },
    { title: 'SVIs', field: 'svis' },
  ];
  if (props.tenants.length === 0) {
    return <Typography>No EVPN tenant uses this fabric.</Typography>;
  }
  return (
    <Grid container spacing={2}>
      {props.tenants.map(tenant => (
        <Grid item xs={12} md={6} key={tenant.name.value}>
          <InfoCard
            title={tenant.name.value}
            subheader={`VNI base ${tenant.mac_vrf_vni_base.value ?? '—'} · ${tenant.l2vlans.count} L2 VLAN(s)`}
          >
            <Table<VrfRow>
              options={{ paging: false, search: false, toolbar: false, padding: 'dense' }}
              columns={columns}
              emptyContent={<Box p={2}>No VRFs.</Box>}
              data={tenant.vrfs.edges.map(({ node }) => ({
                vrf: node.name.value,
                vni: String(node.vrf_vni.value ?? ''),
                svis: node.svis.count,
              }))}
            />
          </InfoCard>
        </Grid>
      ))}
    </Grid>
  );
}
