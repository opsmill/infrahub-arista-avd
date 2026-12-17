import { useState } from 'react';
import { Route, Routes, useParams } from 'react-router-dom';
import {
  Content,
  Header,
  LinkButton,
  Page,
  Progress,
  TabbedLayout,
  WarningPanel,
} from '@backstage/core-components';
import Box from '@material-ui/core/Box';
import Grid from '@material-ui/core/Grid';
import Paper from '@material-ui/core/Paper';
import Typography from '@material-ui/core/Typography';
import {
  useInfrahubBranch,
  useInfrahubQuery,
} from '@opsmill/backstage-plugin-catalog-module-infrahub';
import { suggestGenerateBranch } from '@internal/backstage-plugin-avd-common';
import {
  FABRIC_MLAG_QUERY,
  FABRIC_TOPOLOGY_QUERY,
  FabricMlagResult,
  FabricTopologyResult,
} from '../queries/fabric';
import { FABRICS_QUERY, FabricsResult } from '../queries/home';
import { FabricsCard } from '../home/Cards';
import { fabricSummary, rackDeviceIds } from './summary';
import { CablingTab } from './CablingTab';
import { DesignTab, SettingsTab, TenantsTab } from './Tabs';

/** Where "Generate" goes: the Generate Fabric template, with the form filled in. */
export function generateLink(fabricId: string, fabricName: string, at: Date): string {
  const formData = JSON.stringify({
    // The fabric picker stores the fabric with its label (storeLabel).
    fabric: { id: fabricId, label: fabricName },
    branch: suggestGenerateBranch(fabricName, at),
  });
  return `/create/templates/default/generate-fabric?formData=${encodeURIComponent(formData)}`;
}

function Metric(props: { label: string; value: number | string }) {
  return (
    <Grid item xs={6} sm={3}>
      <Paper variant="outlined">
        <Box p={1.5}>
          <Typography variant="overline">{props.label}</Typography>
          <Typography variant="h5">{props.value}</Typography>
        </Box>
      </Paper>
    </Grid>
  );
}

function FabricView(props: { name: string }) {
  const { name } = props;
  const { branch } = useInfrahubBranch();
  const [openedAt] = useState(() => new Date());
  const topology = useInfrahubQuery<FabricTopologyResult>(FABRIC_TOPOLOGY_QUERY, { name });
  const fabric = topology.data?.NetworkFabric.edges[0]?.node;
  const devices = fabric ? rackDeviceIds(fabric) : [];
  const mlag = useInfrahubQuery<FabricMlagResult>(
    FABRIC_MLAG_QUERY,
    { devices },
    [],
    devices.length === 0,
  );

  if (topology.loading) {
    return <Progress />;
  }
  if (topology.error) {
    return (
      <WarningPanel
        severity="error"
        title="Could not read the fabric from Infrahub"
        message={topology.error.message}
      />
    );
  }
  if (!fabric) {
    return <Typography>No fabric named {name} on branch {branch}.</Typography>;
  }

  const summary = fabricSummary(fabric);
  const tenants = topology.data?.EvpnTenant.edges.map(edge => edge.node) ?? [];
  const mlagDomains = devices.length === 0 ? 0 : mlag.data?.MlagDomain.count ?? '…';

  return (
    <>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
        <Typography variant="body2">
          Branch <strong>{branch}</strong>. Sizes come from the fabric design.
        </Typography>
        <LinkButton
          to={generateLink(fabric.id, fabric.name.value, openedAt)}
          variant="contained"
          color="primary"
        >
          Generate
        </LinkButton>
      </Box>
      <Grid container spacing={2}>
        <Metric label="Total devices" value={summary.totalDevices} />
        <Metric label="Super-spines" value={summary.superSpines} />
        <Metric label="Spines" value={summary.spines} />
        <Metric label="Racks" value={summary.racks} />
        {/* The design role `leaf`: L3 leaves in L3LS fabrics; the generator makes them L2 leaves in L2LS fabrics. */}
        <Metric label="Leaves" value={summary.l3Leaves} />
        <Metric label="L2 leaves below leaves" value={summary.l2Leaves} />
        <Metric label="MLAG pairs" value={summary.mlagPairs} />
        <Metric label="MLAG domains" value={mlagDomains} />
      </Grid>
      <Box mt={2}>
        <TabbedLayout>
          <TabbedLayout.Route path="design" title="Design">
            <DesignTab fabric={fabric} />
          </TabbedLayout.Route>
          <TabbedLayout.Route path="cabling" title="Cabling">
            <CablingTab fabric={name} branch={branch} />
          </TabbedLayout.Route>
          <TabbedLayout.Route path="settings" title="Settings">
            <SettingsTab fabric={fabric} />
          </TabbedLayout.Route>
          <TabbedLayout.Route path="tenants" title="EVPN tenants">
            <TenantsTab tenants={tenants} />
          </TabbedLayout.Route>
        </TabbedLayout>
      </Box>
    </>
  );
}

function FabricRoute() {
  const { fabric = '' } = useParams();
  return (
    <Page themeId="tool">
      <Header title={fabric} subtitle="Fabric design" />
      <Content>
        <FabricView name={fabric} />
      </Content>
    </Page>
  );
}

function FabricList() {
  // Read so the page states an empty fabric list on its own; the card lists them.
  useInfrahubQuery<FabricsResult>(FABRICS_QUERY, {});
  return (
    <Page themeId="tool">
      <Header title="Fabrics" subtitle="Choose a fabric to view its design and cabling" />
      <Content>
        <Paper variant="outlined">
          <Box p={2}>
            <FabricsCard />
          </Box>
        </Paper>
      </Content>
    </Page>
  );
}

/** `/fabrics` lists the fabrics; `/fabrics/:fabric/*` shows one. */
export function FabricPages() {
  return (
    <Routes>
      <Route path="/" element={<FabricList />} />
      <Route path="/:fabric/*" element={<FabricRoute />} />
    </Routes>
  );
}
