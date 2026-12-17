import { createPreflightCheckAction } from './preflight';
import { config, fakeDeps, mockContext } from '../__testUtils__/actions';

/** Answers the branch lookup from the branch names given. */
function answering(branches: string[]) {
  return fakeDeps(call => ({
    Branch: branches
      .filter(name => name === call.variables?.name)
      .map(name => ({ name })),
  }));
}

async function run(
  deps: ReturnType<typeof fakeDeps>['deps'],
  input: Record<string, unknown>,
  isDryRun = false,
) {
  const action = createPreflightCheckAction(deps);
  const ctx = mockContext({ input: input as any, isDryRun });
  await action.handler(ctx as any);
  return ctx;
}

describe('avd:preflight:check', () => {
  it('passes when nothing exists and outputs branchExists false', async () => {
    const { deps, calls } = answering([]);
    const ctx = await run(deps, { branch: 'add-tenant-blue' });
    expect(ctx.output).toHaveBeenCalledWith('branchExists', false);
    expect(calls).toHaveLength(1);
    expect(calls[0].branch).toBe('main');
  });

  it('rejects an existing branch', async () => {
    const { deps } = answering(['add-tenant-blue']);
    await expect(
      run(deps, { branch: 'add-tenant-blue' }),
    ).rejects.toThrow('branch "add-tenant-blue" already exists');
  });

  it('accepts an existing branch when reuseBranch is set', async () => {
    const { deps } = answering(['add-tenant-blue']);
    const ctx = await run(deps, {
      branch: 'add-tenant-blue',
      reuseBranch: true,
    });
    expect(ctx.output).toHaveBeenCalledWith('branchExists', true);
  });

  it('rejects an invalid branch name without looking it up', async () => {
    const { deps, calls } = answering([]);
    await expect(run(deps, { branch: '' })).rejects.toThrow(
      'The branch name is empty',
    );
    expect(calls.some(call => call.query.includes('Branch('))).toBe(false);
  });

  it.each(['10.0.0.300/24', '10.0.0.1', '10.0.0.1/32'])(
    'rejects the gateway %j',
    async value => {
      const { deps } = answering([]);
      await expect(run(deps, { branch: 'b', cidr: [value] })).rejects.toThrow(
        `"${value}"`,
      );
    },
  );

  it('reports every conflict in one message', async () => {
    const { deps } = answering(['add-segment-web']);
    await expect(
      run(deps, {
        branch: 'add-segment-web',
        cidr: ['10.0.0.1'],
      }),
    ).rejects.toThrow(
      /^Cannot create the request: .*no prefix length.*; branch "add-segment-web" already exists.*\.$/,
    );
  });

  it('sends no request in a dry run', async () => {
    const { deps, calls } = answering([]);
    const ctx = await run(
      deps,
      { branch: 'add-tenant-blue' },
      true,
    );
    expect(calls).toHaveLength(0);
    expect(ctx.output).toHaveBeenCalledWith('branchExists', false);
  });

  it('asks for the token when the portal has none', async () => {
    const { deps } = fakeDeps(() => ({}), { ...config, token: 'not-configured' });
    await expect(run(deps, { branch: 'b' })).rejects.toThrow(
      'The portal has no Infrahub token',
    );
  });
});
