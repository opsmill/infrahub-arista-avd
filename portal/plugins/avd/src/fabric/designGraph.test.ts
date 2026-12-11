import { designGraph } from './designGraph';
import { sampleFabric } from './testData';

describe('designGraph', () => {
  const graph = designGraph(sampleFabric);

  it('places the fabric, pods, racks and L2 leaves at depths 0 to 3', () => {
    const depths = (depth: number) =>
      graph.nodes.filter(node => node.depth === depth).map(node => node.label);
    expect(depths(0)).toEqual(['Fabric-L3LS']);
    expect(depths(1)).toEqual(['superspine-pod · 2 SS', 'pod-1 · 2 spines', 'pod-2 · 2 spines']);
    expect(depths(2)).toEqual([
      'rack-1 · compute | 2L3+1L2',
      'rack-2 · storage | 2L3',
      'rack-3 · compute | 2L3',
      'rack-4 · network | 1L3',
    ]);
    expect(depths(3)).toEqual(['l2leaf-1 · L2 leaf']);
  });

  it('links each node to its parent', () => {
    expect(graph.edges).toContainEqual({ from: 'fabric-1', to: 'id-pod-1' });
    expect(graph.edges).toContainEqual({ from: 'id-pod-1', to: 'id-rack-1' });
    expect(graph.edges).toContainEqual({ from: 'id-rack-1', to: 'l2-1' });
    expect(graph.edges).toHaveLength(graph.nodes.length - 1);
  });

  it('gives every node a kind and a unique ID, as InfrahubGraph needs', () => {
    const ids = graph.nodes.map(node => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(graph.nodes.every(node => node.kind.length > 0)).toBe(true);
  });
});
