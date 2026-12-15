import { generateLink } from './FabricPage';

describe('generateLink', () => {
  it('fills in the fabric with its label and a suggested branch', () => {
    const link = generateLink('fabric-1', 'Fabric-L3LS', new Date(2026, 11, 15, 9, 5));
    const [path, query] = link.split('?');
    expect(path).toBe('/create/templates/default/generate-fabric');
    const formData = JSON.parse(new URLSearchParams(query).get('formData')!);
    expect(formData.fabric).toEqual({ id: 'fabric-1', label: 'Fabric-L3LS' });
    expect(formData.branch).toMatch(/^generate-/);
  });
});
