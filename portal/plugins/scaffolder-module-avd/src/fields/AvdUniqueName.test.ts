import { nodeIdOf, uniquenessProblem, uniquenessQuery } from './AvdUniqueName';
import { fakeApis } from './testApis';

const tenant = { kind: 'EvpnTenant', what: 'Tenant' };

describe('AvdUniqueName', () => {
  it('accepts a free name and reads the default branch', async () => {
    const { apis, sent } = fakeApis(() => ({ EvpnTenant: { count: 0 } }), 'trunk');
    expect(await uniquenessProblem(apis, tenant, 'blue', {})).toBeUndefined();
    expect(sent[0].url).toBe('http://portal/api/proxy/infrahub/graphql/trunk');
    expect(sent[0].query).toContain('EvpnTenant(name__value: "blue")');
  });

  it('rejects a taken name', async () => {
    const { apis } = fakeApis(() => ({ EvpnTenant: { count: 1 } }));
    expect(await uniquenessProblem(apis, tenant, 'blue', {})).toBe(
      'Tenant "blue" already exists.',
    );
  });

  it('limits the check to the node chosen in scopeField', async () => {
    const vlanId = {
      kind: 'IpamVLAN',
      attribute: 'vlan_id',
      what: 'VLAN ID',
      scopeField: 'l2domain',
      scopeFilter: 'l2domain__ids',
      scopeLabel: 'L2 domain',
    };
    expect(uniquenessQuery(vlanId, 100, 'l2-1')).toBe(
      'query AvdUniqueName { IpamVLAN(vlan_id__value: 100, l2domain__ids: ["l2-1"]) { count } }',
    );
    const { apis } = fakeApis(() => ({ IpamVLAN: { count: 1 } }));
    expect(
      await uniquenessProblem(apis, vlanId, 100, { l2domain: 'l2-1' }),
    ).toBe('VLAN ID "100" already exists in the chosen L2 domain.');
  });

  it('reads the scope node from a picker value that stores its label', async () => {
    const vlanId = {
      kind: 'IpamVLAN',
      attribute: 'vlan_id',
      scopeField: 'l2domain',
      scopeFilter: 'l2domain__ids',
    };
    const { apis, sent } = fakeApis(() => ({ IpamVLAN: { count: 0 } }));
    await uniquenessProblem(apis, vlanId, 100, {
      l2domain: { id: 'l2-1', label: 'default' },
    });
    expect(sent[0].query).toContain('l2domain__ids: ["l2-1"]');
    expect(nodeIdOf({ label: 'no id' })).toBeUndefined();
    expect(nodeIdOf('')).toBeUndefined();
  });

  it('does not check an empty value', async () => {
    const { apis, sent } = fakeApis(() => ({}));
    expect(await uniquenessProblem(apis, tenant, '', {})).toBeUndefined();
    expect(sent).toHaveLength(0);
  });

  it('reports that Infrahub cannot be reached instead of a free name', async () => {
    const { apis } = fakeApis(() => {
      throw new Error('connection refused');
    });
    // The fake fetch throws inside fetch(), like a network failure.
    const problem = await uniquenessProblem(apis, tenant, 'blue', {});
    expect(problem).toMatch(/^Cannot reach Infrahub: connection refused/);
  });

  it('refuses an option that is not a GraphQL name', () => {
    expect(() => uniquenessQuery({ kind: 'Evpn Tenant' }, 'x')).toThrow(
      'not a valid Infrahub kind',
    );
  });
});
