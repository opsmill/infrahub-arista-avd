/*
 * Checks the request templates against their contract
 * (specs/010-backstage-service-portal/contracts/templates.md): step order,
 * the actions they use, the mutations they send, and the form fields they
 * name. The image smoke check (scripts/smoke_portal.cjs) dry-runs them
 * through the scaffolder as well.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

type Step = {
  id: string;
  action: string;
  if?: string;
  input?: Record<string, unknown>;
};
type Template = {
  metadata: { name: string };
  spec: {
    owner: string;
    parameters: { properties: Record<string, Record<string, unknown>> }[];
    steps: Step[];
  };
};

const root = path.resolve(__dirname, '../../..');

function load(name: string): Template {
  return parse(fs.readFileSync(path.join(root, 'templates', `${name}.yaml`), 'utf8'));
}

const allowedMutations: string[] = parse(
  fs.readFileSync(path.join(root, 'app-config.yaml'), 'utf8'),
).infrahub.actions.allowedMutations;

const KNOWN_FIELDS = new Set([
  'AvdUniqueName',
  'AvdBranchName',
  'AvdCidr',
  'InfrahubNodePicker',
]);

const KNOWN_ACTIONS = new Set([
  'avd:preflight:check',
  'avd:generator:run',
  'avd:generator:await-trigger',
  'avd:nodes:labels',
  'infrahub:branch:create',
  'infrahub:graphql:execute',
  'infrahub:node:assertabsent',
  'infrahub:node:upsert',
  'infrahub:proposedchange:create',
]);

/** The mutations a step sends: written in its query, or sent by a plugin action. */
function mutationsOf(step: Step): string[] {
  if (step.action === 'infrahub:node:upsert') {
    const mode = step.input?.mode === 'create' ? 'Create' : 'Upsert';
    return [`${String(step.input?.kind)}${mode}`];
  }
  if (step.action === 'infrahub:proposedchange:create') {
    return ['CoreProposedChangeCreate'];
  }
  const query = String(step.input?.query ?? '');
  if (!query.trim().startsWith('mutation')) {
    return [];
  }
  return [...query.matchAll(/^\s+([A-Z][A-Za-z]+)\(/gm)].map(match => match[1]);
}

const order = (template: Template) => template.spec.steps.map(step => step.id);

describe.each(['create-tenant', 'add-network-segment', 'add-server', 'generate-fabric'])(
  'template %s',
  name => {
    const template = load(name);

    it('is named after its file and owned by the network team', () => {
      expect(template.metadata.name).toBe(name);
      expect(template.spec.owner).toBe('group:default/network-team');
    });

    it('uses only known actions and form fields', () => {
      for (const step of template.spec.steps) {
        expect(KNOWN_ACTIONS).toContain(step.action);
      }
      const fields = template.spec.parameters
        .flatMap(page => Object.values(page.properties))
        .map(property => property['ui:field'])
        .filter(Boolean);
      for (const field of fields) {
        expect(KNOWN_FIELDS).toContain(field);
      }
    });

    it('checks before it creates the branch, and opens the proposed change last', () => {
      const ids = order(template);
      expect(ids.indexOf('check')).toBeGreaterThanOrEqual(0);
      const branch = ids.indexOf('branch');
      const checks = template.spec.steps
        .filter(step => step.action === 'infrahub:node:assertabsent' || step.id === 'check')
        .map(step => ids.indexOf(step.id));
      expect(Math.max(...checks)).toBeLessThan(branch);
      expect(ids[ids.length - 1]).toBe('pc');
    });

    it('stores the label of each single-node picker and sends its id', () => {
      const pickers = template.spec.parameters
        .flatMap(page => Object.entries(page.properties))
        .filter(([, property]) => property['ui:field'] === 'InfrahubNodePicker');
      const text = JSON.stringify(template.spec.steps);
      for (const [field, property] of pickers) {
        const options = property['ui:options'] as Record<string, unknown>;
        expect(options.defaultBranch).toBe(true);
        if (property.type === 'array') {
          continue;
        }
        expect(property.type).toBe('object');
        expect(options.storeLabel).toBe(true);
        // The node id goes to Infrahub, never the stored object itself.
        expect(text).not.toMatch(new RegExp(`parameters\\.${field} \\}\\}`));
      }
    });

    it('writes only with allowed Create mutations, never an upsert', () => {
      const mutations = template.spec.steps.flatMap(mutationsOf);
      for (const mutation of mutations) {
        expect(allowedMutations).toContain(mutation);
        expect(mutation).toMatch(/Create$/);
      }
    });

    it('reports generator failures instead of stopping before the proposed change', () => {
      for (const step of template.spec.steps.filter(s => s.action.startsWith('avd:generator:'))) {
        expect(step.input?.continueOnFailure).toBe(true);
      }
    });
  },
);

describe('step order per workflow', () => {
  it('create-tenant', () => {
    expect(order(load('create-tenant'))).toEqual([
      'names',
      'free-name',
      'check',
      'branch',
      'tenant',
      'gen-hostvar',
      'gen-structured',
      'pc',
    ]);
  });

  it('add-network-segment creates the VRF and SVI only with a VRF name', () => {
    const template = load('add-network-segment');
    expect(order(template)).toEqual([
      'free-name',
      'free-vlan-id',
      'free-vrf',
      'check',
      'branch',
      'vlan',
      'vrf',
      'svi',
      'gen-hostvar',
      'gen-structured',
      'pc',
    ]);
    const conditional = template.spec.steps.filter(step => step.if).map(step => step.id);
    expect(conditional).toEqual(['free-vrf', 'vrf', 'svi']);
    const vlanId = template.spec.steps.find(step => step.id === 'free-vlan-id')!;
    expect(vlanId.input?.filters).toEqual({
      vlan_id__value: '${{ parameters.vlanId }}',
      l2domain__ids: ['${{ parameters.l2domain.id }}'],
    });
  });

  it('add-server creates the server and waits for the triggered cabling run', () => {
    const template = load('add-server');
    expect(order(template)).toEqual(['free-name', 'check', 'branch', 'server', 'gen-cabling', 'pc']);
    const server = template.spec.steps.find(step => step.id === 'server')!;
    expect(mutationsOf(server)).toEqual(['ComputePhysicalServerCreate']);
    const data = server.input!.data as Record<string, unknown>;
    expect(data.status).toEqual({ value: 'provisioning' });
    expect(data.member_of_groups).toEqual([{ hfid: ['servers'] }]);
    expect(data.rack).toEqual({ id: '${{ parameters.rack.id }}' });
    const rack = template.spec.parameters[0].properties.rack;
    expect(rack['ui:options']).toMatchObject({
      kind: 'LocationRack',
      filters: { rack_type__value: 'compute' },
    });
    const wait = template.spec.steps.find(step => step.id === 'gen-cabling')!;
    expect(wait.action).toBe('avd:generator:await-trigger');
    expect(wait.input?.generator).toBe('generate-server-cabling');
  });

  it('generate-fabric runs the fabric generator for the chosen fabric only', () => {
    const template = load('generate-fabric');
    expect(order(template)).toEqual(['check', 'branch', 'gen-fabric', 'pc']);
    const run = template.spec.steps.find(step => step.id === 'gen-fabric')!;
    expect(run.input?.generator).toBe('generate-fabric');
    expect(run.input?.nodes).toEqual(['${{ parameters.fabric.id }}']);
  });
});
