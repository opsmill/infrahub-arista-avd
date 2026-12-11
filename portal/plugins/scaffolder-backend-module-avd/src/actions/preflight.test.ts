import { createPreflightCheckAction, existenceQuery } from './preflight';
import { config, fakeDeps, mockContext } from '../__testUtils__/actions';

const tenantCheck = {
  kind: 'EvpnTenant',
  filters: { name__value: 'blue' },
  label: 'tenant "blue"',
};

/** Answers the branch lookup and each existence count from the maps given. */
function answering(branches: string[], counts: Record<string, number> = {}) {
  return fakeDeps(call => {
    if (call.query.includes('Branch(')) {
      return {
        Branch: branches
          .filter(name => name === call.variables?.name)
          .map(name => ({ name })),
      };
    }
    const kind = /query \{ (\w+)\(/.exec(call.query)![1];
    return { [kind]: { count: counts[kind] ?? 0 } };
  });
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
    const ctx = await run(deps, {
      branch: 'add-tenant-blue',
      checks: [tenantCheck],
    });
    expect(ctx.output).toHaveBeenCalledWith('branchExists', false);
    expect(calls.every(call => call.branch === 'main')).toBe(true);
  });

  it('rejects an existing branch', async () => {
    const { deps } = answering(['add-tenant-blue']);
    await expect(
      run(deps, { branch: 'add-tenant-blue', checks: [] }),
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

  it.each([
    ['EvpnTenant', { name__value: 'blue' }, 'tenant "blue"'],
    ['IpamVLAN', { name__value: 'web' }, 'VLAN "web"'],
    ['IpamVRF', { name__value: 'prod' }, 'VRF "prod"'],
    ['EvpnSvi', { name__value: 'web', vrf__name__value: 'prod' }, 'SVI "web"'],
    ['ComputePhysicalServer', { name__value: 'srv1' }, 'server "srv1"'],
  ])('rejects an existing %s', async (kind, filters, label) => {
    const { deps } = answering([], { [kind]: 1 });
    await expect(
      run(deps, { branch: 'b', checks: [{ kind, filters, label }] }),
    ).rejects.toThrow(`${label} already exists`);
  });

  it('checks a VLAN ID within its L2 domain', async () => {
    const check = {
      kind: 'IpamVLAN',
      filters: { vlan_id__value: 100, l2domain__ids: ['l2-1'] },
      label: 'VLAN ID 100 in the chosen L2 domain',
    };
    expect(existenceQuery(check)).toBe(
      'query { IpamVLAN(vlan_id__value: 100, l2domain__ids: ["l2-1"]) { count } }',
    );
    const { deps } = answering([], { IpamVLAN: 1 });
    await expect(run(deps, { branch: 'b', checks: [check] })).rejects.toThrow(
      'VLAN ID 100 in the chosen L2 domain already exists',
    );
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
    const { deps } = answering(['add-tenant-blue'], { EvpnTenant: 1 });
    await expect(
      run(deps, {
        branch: 'add-tenant-blue',
        checks: [tenantCheck],
        cidr: ['10.0.0.1'],
      }),
    ).rejects.toThrow(
      /^Cannot create the request: .*no prefix length.*; branch "add-tenant-blue" already exists.*; tenant "blue" already exists\.$/,
    );
  });

  it('refuses a kind or filter that is not a GraphQL name', async () => {
    const { deps } = answering([]);
    await expect(
      run(deps, {
        branch: 'b',
        checks: [{ kind: 'Evpn Tenant) {', filters: {}, label: 'x' }],
      }),
    ).rejects.toThrow('not a valid GraphQL name');
  });

  it('sends no request in a dry run', async () => {
    const { deps, calls } = answering([]);
    const ctx = await run(
      deps,
      { branch: 'add-tenant-blue', checks: [tenantCheck] },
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
