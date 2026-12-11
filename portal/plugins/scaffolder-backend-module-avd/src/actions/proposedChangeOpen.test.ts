import { createProposedChangeOpenAction } from './proposedChangeOpen';
import { config, fakeDeps, mockContext } from '../__testUtils__/actions';

const input = {
  sourceBranch: 'add-tenant-blue',
  name: 'Add tenant: blue',
  description: 'Requested by Guest through the portal.',
};

async function run(deps: ReturnType<typeof fakeDeps>['deps'], isDryRun = false) {
  const ctx = mockContext({ input: input as any, isDryRun });
  await createProposedChangeOpenAction(deps).handler(ctx as any);
  return ctx;
}

describe('avd:proposedchange:open', () => {
  it('sends the mutation to the source branch, towards the default branch', async () => {
    const { deps, calls } = fakeDeps(() => ({
      CoreProposedChangeCreate: { ok: true, object: { id: 'pc-1' } },
    }), { ...config, defaultBranch: 'trunk' });
    const ctx = await run(deps);
    expect(calls).toHaveLength(1);
    expect(calls[0].branch).toBe('add-tenant-blue');
    expect(calls[0].variables).toEqual({
      name: 'Add tenant: blue',
      source: 'add-tenant-blue',
      destination: 'trunk',
      description: 'Requested by Guest through the portal.',
    });
    expect(ctx.output).toHaveBeenCalledWith(
      'url',
      'http://localhost:8000/proposed-changes/pc-1',
    );
    expect(ctx.output).toHaveBeenCalledWith('infrahubUrl', 'http://localhost:8000');
  });

  it('fails with a sentence that names the branch', async () => {
    const { deps } = fakeDeps(() => {
      throw new Error('Infrahub GraphQL request failed (403): [...]');
    });
    await expect(run(deps)).rejects.toThrow(
      'Infrahub refused to open a proposed change from branch "add-tenant-blue".',
    );
  });

  it('sends nothing in a dry run', async () => {
    const { deps, calls } = fakeDeps(() => ({}));
    await run(deps, true);
    expect(calls).toHaveLength(0);
  });
});
