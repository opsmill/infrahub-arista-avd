import { Cable, cablesFrom, cablingLayout } from './cablingLayout';
import { batches, fabricLinkIds, serverLinkIds } from '../queries/fabric';

const cable = (a: string, aRole: string, b: string, bRole: string): Cable => ({
  aDevice: a,
  aRole,
  bDevice: b,
  bRole,
});

describe('cablingLayout', () => {
  const cables = [
    cable('leaf-1', 'leaf', 'spine-1', 'spine'),
    cable('spine-1', 'spine', 'leaf-1', 'leaf'),
    cable('leaf-1', 'leaf', 'spine-2', 'spine'),
    cable('ss-1', 'super_spine', 'spine-1', 'spine'),
    cable('srv-1', 'compute', 'leaf-1', 'leaf'),
    cable('l2-1', 'l2leaf', 'leaf-1', 'leaf'),
    ...Array.from({ length: 5 }, () => cable('leaf-1', 'leaf', 'leaf-2', 'leaf')),
  ];
  const layout = cablingLayout(cables);

  it('orders rows super_spine, spine, leaf, l2leaf, then servers', () => {
    const rowOf = (name: string) => layout.nodes.find(node => node.id === name)!.row;
    expect([rowOf('ss-1'), rowOf('spine-1'), rowOf('leaf-1'), rowOf('l2-1'), rowOf('srv-1')]).toEqual(
      [0, 1, 2, 3, 4],
    );
    expect(layout.nodes.find(node => node.id === 'srv-1')!.role).toBe('server');
  });

  it('merges parallel cables into one edge labelled Nx, width at most 4', () => {
    const spine = layout.edges.find(edge => edge.id === 'spine-1--leaf-1')!;
    expect(spine).toMatchObject({ label: '2x', width: 2, count: 2 });
    const peer = layout.edges.find(edge => edge.source === 'leaf-1' && edge.target === 'leaf-2')!;
    expect(peer).toMatchObject({ label: '5x', width: 4, count: 5 });
    const single = layout.edges.find(edge => edge.id === 'spine-2--leaf-1')!;
    expect(single.label).toBe('');
  });

  it('draws each edge from the upper row down', () => {
    expect(layout.edges.find(edge => edge.target === 'srv-1')!.source).toBe('leaf-1');
    expect(layout.edges.find(edge => edge.source === 'ss-1')!.target).toBe('spine-1');
  });

  it('counts devices, connections and cables', () => {
    expect(layout.nodes).toHaveLength(7);
    expect(layout.edges).toHaveLength(6);
    expect(layout.cableCount).toBe(11);
  });

  it('centres each row on the widest row', () => {
    const leaves = layout.nodes.filter(node => node.row === 2).map(node => node.x);
    const superSpine = layout.nodes.find(node => node.row === 0)!.x;
    expect(superSpine).toBeGreaterThan(Math.min(...leaves));
  });
});

describe('cablesFrom', () => {
  const endpoint = (device?: string, role = 'leaf') => ({
    name: { value: 'Ethernet1' },
    device: device ? { node: { name: { value: device }, role: { value: role } } } : null,
  });

  it('drops links without two device endpoints', () => {
    expect(
      cablesFrom([
        {
          NetworkLink: {
            edges: [
              { node: { connected_endpoints: { edges: [{ node: endpoint('a') }, { node: endpoint('b', 'spine') }] } } },
              { node: { connected_endpoints: { edges: [{ node: endpoint('a') }] } } },
              { node: { connected_endpoints: { edges: [{ node: endpoint('a') }, { node: endpoint() }] } } },
            ],
          },
        },
      ]),
    ).toEqual([cable('a', 'leaf', 'b', 'spine')]);
  });
});

describe('fabric link IDs', () => {
  const iface = (id: string) => ({ node: { connector: { node: { id } } } });

  it('collects the link IDs of the fabric devices and the rack IDs', () => {
    expect(
      fabricLinkIds({
        NetworkFabric: {
          edges: [
            {
              node: {
                children: {
                  edges: [
                    {
                      node: {
                        devices: { edges: [{ node: { interfaces: { edges: [iface('l1'), iface('l2')] } } }] },
                        racks: {
                          edges: [
                            {
                              node: {
                                id: 'rack-1',
                                devices: { edges: [{ node: { interfaces: { edges: [iface('l2'), iface('l3'), { node: {} }] } } }] },
                              },
                            },
                          ],
                        },
                      },
                    },
                  ],
                },
              },
            },
          ],
        },
      }),
    ).toEqual({ linkIds: ['l1', 'l2', 'l3'], rackIds: ['rack-1'] });
  });

  it('reads only the servers of the fabric racks', () => {
    expect(
      serverLinkIds({
        ComputePhysicalServer: { edges: [{ node: { interfaces: { edges: [iface('s1')] } } }] },
      }),
    ).toEqual(['s1']);
  });

  it('splits IDs into batches of 10', () => {
    const ids = Array.from({ length: 23 }, (_, i) => `l${i}`);
    expect(batches(ids).map(batch => batch.length)).toEqual([10, 10, 3]);
  });
});

describe('cablingLayout for other fabric designs', () => {
  it('puts L2 spines with spines and border leaves with leaves, not with servers', () => {
    const layout = cablingLayout([
      cable('l2spine-1', 'l2spine', 'l2leaf-1', 'l2leaf'),
      cable('bl-1', 'border_leaf', 'spine-1', 'spine'),
      cable('pe-1', 'pe', 'p-1', 'p'),
    ]);
    const node = (name: string) => layout.nodes.find(n => n.id === name)!;
    expect([node('l2spine-1').row, node('spine-1').row, node('p-1').row]).toEqual([1, 1, 1]);
    expect([node('bl-1').row, node('pe-1').row]).toEqual([2, 2]);
    expect(node('l2leaf-1').row).toBe(3);
    expect(layout.nodes.map(n => n.role)).not.toContain('server');
    expect(node('l2spine-1').role).toBe('l2spine');
  });
});
