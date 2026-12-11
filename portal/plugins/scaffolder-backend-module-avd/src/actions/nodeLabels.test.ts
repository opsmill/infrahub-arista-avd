import { createNodeLabelsAction, idsOf } from './nodeLabels';
import { fakeDeps, mockContext } from '../__testUtils__/actions';

describe('idsOf', () => {
  it('accepts one ID, a list of IDs or a list of { id }', () => {
    expect(idsOf('a')).toEqual(['a']);
    expect(idsOf(['a', 'b'])).toEqual(['a', 'b']);
    expect(idsOf([{ id: 'a' }, { id: 'b' }])).toEqual(['a', 'b']);
    expect(idsOf([null, { id: '' }])).toEqual([]);
  });
});

describe('avd:nodes:labels', () => {
  it('joins the labels in the order chosen, on the default branch', async () => {
    const { deps, calls } = fakeDeps(() => ({
      NetworkFabric: {
        edges: [
          { node: { id: 'f2', display_label: 'Fabric-B' } },
          { node: { id: 'f1', display_label: 'Fabric-A' } },
        ],
      },
    }));
    const ctx = mockContext({ input: { kind: 'NetworkFabric', nodes: [{ id: 'f1' }, { id: 'f2' }] } });
    await createNodeLabelsAction(deps).handler(ctx as any);
    expect(ctx.output).toHaveBeenCalledWith('labels', 'Fabric-A, Fabric-B');
    expect(calls[0].branch).toBe('main');
    expect(calls[0].variables).toEqual({ ids: ['f1', 'f2'] });
  });

  it('refuses a kind that is not a GraphQL name', async () => {
    const { deps } = fakeDeps(() => ({}));
    const ctx = mockContext({ input: { kind: 'Network Fabric', nodes: 'f1' } });
    await expect(createNodeLabelsAction(deps).handler(ctx as any)).rejects.toThrow(
      'not a valid GraphQL name',
    );
  });

  it('fails when fewer nodes are chosen than required', async () => {
    const { deps } = fakeDeps(() => ({}));
    const ctx = mockContext({ input: { kind: 'NetworkFabric', nodes: [], atLeast: 1, what: 'fabric' } });
    await expect(createNodeLabelsAction(deps).handler(ctx as any)).rejects.toThrow(
      'Choose at least 1 fabric.',
    );
  });

  it('sends nothing in a dry run', async () => {
    const { deps, calls } = fakeDeps(() => ({}));
    const ctx = mockContext({ input: { kind: 'NetworkFabric', nodes: 'f1' }, isDryRun: true });
    await createNodeLabelsAction(deps).handler(ctx as any);
    expect(calls).toHaveLength(0);
  });
});
