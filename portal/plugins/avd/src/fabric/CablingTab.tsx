import { useMemo } from 'react';
import { Progress, WarningPanel } from '@backstage/core-components';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { useTheme } from '@material-ui/core/styles';
import {
  Background,
  Controls,
  Edge,
  Node,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { cablingLayout } from './cablingLayout';
import { useCabling } from './useCabling';

/** One colour per diagram row: super-spines, spines, leaves, L2 leaves, servers. */
const ROW_COLOURS = ['#7c3aed', '#059669', '#d97706', '#6b7280', '#374151'];

/** The physical cabling of one fabric: devices in rows by role, cables between them. */
export function CablingTab(props: { fabric: string; branch: string }) {
  const { fabric, branch } = props;
  const theme = useTheme();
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

  const nodes: Node[] = layout.nodes.map(node => ({
    id: node.id,
    position: { x: node.x, y: node.y },
    data: { label: `${node.label}\n${node.role}` },
    draggable: false,
    connectable: false,
    style: {
      background: ROW_COLOURS[node.row] ?? ROW_COLOURS[ROW_COLOURS.length - 1],
      color: '#fff',
      fontSize: 11,
      width: 140,
      whiteSpace: 'pre-line',
      border: 'none',
      borderRadius: 6,
    },
  }));
  const edges: Edge[] = layout.edges.map(edge => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label: edge.label || undefined,
    style: { strokeWidth: edge.width, stroke: theme.palette.text.secondary },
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
      <Box height={700} border={1} borderColor="divider" borderRadius={4}>
        <ReactFlowProvider>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            fitView
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            proOptions={{ hideAttribution: true }}
          >
            <Background />
            <Controls showInteractive={false} />
          </ReactFlow>
        </ReactFlowProvider>
      </Box>
    </Box>
  );
}
