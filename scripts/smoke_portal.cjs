// Smoke check of the portal image, run inside the container by
// scripts/smoke_images.sh with `node - < scripts/smoke_portal.cjs`, from /app.
//
// 1. Signs in as guest.
// 2. Checks that the avd:* and infrahub:* scaffolder actions are registered.
// 3. Dry-runs every template in ./templates with sample values. Dry runs send
//    nothing to Infrahub, so the container needs no network. The names are
//    "dry-run", the placeholder for a value from a step that did not run, so
//    that the infrahub:node:assertabsent steps do not read Infrahub either.
const fs = require('node:fs');
const path = require('node:path');
const yaml = require('yaml');

const base = 'http://127.0.0.1:7007';

const DRY_RUN = 'dry-run';
const node = label => ({ id: DRY_RUN, label });

const SAMPLE_VALUES = {
  'create-tenant': {
    name: DRY_RUN,
    macVrfVniBase: 20000,
    fabrics: [{ id: 'fabric-id' }],
    branch: 'add-tenant-smoke-tenant',
    reuseBranch: false,
  },
  'add-network-segment': {
    name: DRY_RUN,
    tenant: node('smoke-tenant'),
    l2domain: node('smoke-l2domain'),
    vlanId: 100,
    gateway: '10.1.1.1/24',
    vrfName: DRY_RUN,
    vrfVni: 100,
    fabric: node('smoke-fabric'),
    branch: 'add-segment-smoke-segment',
    reuseBranch: false,
  },
  'add-server': {
    name: DRY_RUN,
    rack: node('smoke-rack (smoke-pod)'),
    template: node('smoke-template'),
    branch: 'add-server-smoke-server',
    reuseBranch: false,
  },
  'generate-fabric': {
    fabric: node('smoke-fabric'),
    branch: 'generate-smoke-20261210-1200',
    reuseBranch: false,
  },
};

const EXPECTED_ACTIONS = [
  'avd:preflight:check',
  'avd:generator:run',
  'avd:generator:await-trigger',
  'avd:nodes:labels',
  'infrahub:branch:create',
  'infrahub:graphql:execute',
  'infrahub:node:assertabsent',
  'infrahub:node:upsert',
  'infrahub:proposedchange:create',
];

async function main() {
  const refresh = await fetch(`${base}/api/auth/guest/refresh?env=production`, {
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!refresh.ok) {
    throw new Error(`Guest sign-in failed: HTTP ${refresh.status}`);
  }
  const token = (await refresh.json()).backstageIdentity.token;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const actions = await (await fetch(`${base}/api/scaffolder/v2/actions`, { headers })).json();
  const ids = new Set(actions.map(action => action.id));
  const missing = EXPECTED_ACTIONS.filter(id => !ids.has(id));
  if (missing.length) {
    throw new Error(`Missing scaffolder actions: ${missing.join(', ')}`);
  }
  console.log(`Scaffolder actions OK (${ids.size} registered)`);

  const files = fs.readdirSync('templates').filter(file => file.endsWith('.yaml'));
  if (files.length !== Object.keys(SAMPLE_VALUES).length) {
    throw new Error(`Expected ${Object.keys(SAMPLE_VALUES).length} templates, found ${files.length}`);
  }
  for (const file of files) {
    const template = yaml.parse(fs.readFileSync(path.join('templates', file), 'utf8'));
    const name = template.metadata.name;
    const response = await fetch(`${base}/api/scaffolder/v2/dry-run`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        template,
        values: SAMPLE_VALUES[name],
        secrets: {},
        directoryContents: [],
      }),
    });
    const body = await response.json();
    const failed = (body.log ?? []).filter(entry => entry.body?.status === 'failed');
    if (!response.ok || failed.length) {
      const messages = (body.log ?? []).map(entry => entry.body?.message).filter(Boolean);
      throw new Error(`Dry run of ${name} failed: HTTP ${response.status}\n${messages.join('\n')}`);
    }
    console.log(`Dry run of ${name} OK (${body.steps.length} steps)`);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
