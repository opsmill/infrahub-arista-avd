import { useMemo } from 'react';
import { Progress, WarningPanel } from '@backstage/core-components';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import {
  GraphEdge,
  GraphNode,
  InfrahubGraph,
} from '@opsmill/backstage-plugin-catalog-module-infrahub';
import { cablingLayout } from './cablingLayout';
import { useCabling } from './useCabling';

/** One colour per diagram row: super-spines, spines, leaves, L2 leaves, servers. */
const ROW_COLOURS = ['#7c3aed', '#059669', '#d97706', '#6b7280', '#374151'];

/** The physical cabling of one fabric: devices in rows by role, cables between them. */
export function CablingTab(props: { fabric: string; branch: string }) {
  const { fabric, branch } = props;
  const state = useCabling(fabric, branch);
  const layout = useMemo(
    () => (state.cables ? cablingLayout(state.cables) : undefined),
    [state.cables],
  );

  if (state.loading) {
    return <Progress />;
  }
  if (state.error || !layout) {
    return (
      <WarningPanel
        severity="error"
        title="Could not read the cabling from Infrahub"
        message={state.error?.message}
      />
    );
  }
  if (layout.nodes.length === 0) {
    return (
      <Typography>
        No cabling on branch {branch}. Run the fabric generators first.
      </Typography>
    );
  }

  // Each device at its place in the row of its role, with the row's colour
  // and the role above its name.
  const nodes: GraphNode[] = layout.nodes.map(node => ({
    id: node.id,
    kind: node.role,
    label: node.label,
    depth: node.row,
    position: { x: node.x, y: node.y },
    colour: ROW_COLOURS[node.row] ?? ROW_COLOURS[ROW_COLOURS.length - 1],
  }));
  const edges: GraphEdge[] = layout.edges.map(edge => ({
    from: edge.source,
    to: edge.target,
    label: edge.label || undefined,
    width: edge.width,
  }));

  return (
    <Box>
      {state.failedBatches > 0 && (
        <WarningPanel
          severity="warning"
          title={`${state.failedBatches} batch(es) of links could not be read; the diagram is incomplete.`}
        />
      )}
      <Typography variant="caption">
        {layout.nodes.length} devices, {layout.edges.length} connections (
        {layout.cableCount} links)
      </Typography>
      <Box border={1} borderColor="divider" borderRadius={4}>
        <InfrahubGraph nodes={nodes} edges={edges} height={700} direction="rows" />
      </Box>
    </Box>
  );
}
