import { DEVICE_ROLES, SERVER_ROW, cablingRowOf } from '../roles';
import { Endpoint, LinksResult } from '../queries/fabric';

/** One cable between two devices. */
export type Cable = {
  aDevice: string;
  aRole: string;
  bDevice: string;
  bRole: string;
};

const KNOWN_ROLES = new Set(DEVICE_ROLES.map(item => item.role));

/** The width InfrahubGraph draws each node with. */
const NODE_WIDTH = 200;
const NODE_GAP = 30;
const ROW_HEIGHT = 160;

export type LayoutNode = {
  id: string;
  label: string;
  role: string;
  row: number;
  x: number;
  y: number;
};

export type LayoutEdge = {
  id: string;
  source: string;
  target: string;
  /** `Nx` when the devices share more than one cable. */
  label: string;
  /** Line width: the cable count, at most 4. */
  width: number;
  count: number;
};

export type CablingLayout = {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  /** Cables, before parallel cables are merged. */
  cableCount: number;
};

function endpointDevice(endpoint: Endpoint): { name: string; role: string } | undefined {
  const device = endpoint.device?.node;
  const name = device?.name?.value;
  return name ? { name, role: device?.role?.value ?? '' } : undefined;
}

/** Cables with exactly two endpoints that both belong to a device. */
export function cablesFrom(results: LinksResult[]): Cable[] {
  const cables: Cable[] = [];
  for (const result of results) {
    for (const { node: link } of result.NetworkLink.edges) {
      const endpoints = link.connected_endpoints.edges.map(edge => edge.node);
      if (endpoints.length !== 2) {
        continue;
      }
      const a = endpointDevice(endpoints[0]);
      const b = endpointDevice(endpoints[1]);
      if (a && b) {
        cables.push({ aDevice: a.name, aRole: a.role, bDevice: b.name, bRole: b.role });
      }
    }
  }
  return cables;
}

const rowOf = cablingRowOf;

/**
 * Places devices in rows by role, each row centred on the widest one, and
 * merges the cables between two devices into one edge drawn from the upper
 * row to the lower one.
 */
export function cablingLayout(cables: Cable[]): CablingLayout {
  const roles = new Map<string, string>();
  for (const cable of cables) {
    roles.set(cable.aDevice, cable.aRole);
    roles.set(cable.bDevice, cable.bRole);
  }

  const rows = new Map<number, string[]>();
  for (const [name, role] of roles) {
    const row = rowOf(role);
    rows.set(row, [...(rows.get(row) ?? []), name]);
  }
  const widest = Math.max(1, ...[...rows.values()].map(names => names.length));
  const slot = NODE_WIDTH + NODE_GAP;

  const nodes: LayoutNode[] = [];
  for (const row of [...rows.keys()].sort((a, b) => a - b)) {
    const names = rows.get(row)!.sort((a, b) => a.localeCompare(b));
    const start = ((widest - names.length) * slot) / 2;
    names.forEach((name, index) => {
      const role = roles.get(name) ?? '';
      nodes.push({
        id: name,
        label: name,
        role: row === SERVER_ROW && !KNOWN_ROLES.has(role) ? 'server' : role,
        row,
        x: start + index * slot,
        y: row * ROW_HEIGHT,
      });
    });
  }

  const pairs = new Map<string, { source: string; target: string; count: number }>();
  for (const cable of cables) {
    const [first, second] = [cable.aDevice, cable.bDevice].sort((a, b) =>
      a.localeCompare(b),
    );
    const key = `${first}|${second}`;
    const existing = pairs.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    const upperFirst =
      rowOf(roles.get(first) ?? '') <= rowOf(roles.get(second) ?? '');
    pairs.set(key, {
      source: upperFirst ? first : second,
      target: upperFirst ? second : first,
      count: 1,
    });
  }
  const edges = [...pairs.values()].map(pair => ({
    id: `${pair.source}--${pair.target}`,
    source: pair.source,
    target: pair.target,
    label: pair.count > 1 ? `${pair.count}x` : '',
    width: Math.min(pair.count, 4),
    count: pair.count,
  }));

  return { nodes, edges, cableCount: cables.length };
}
