import {
  branchNameProblem,
  deriveBranchName,
  slugify,
  suggestGenerateBranch,
} from './branchName';

describe('slugify', () => {
  it.each([
    ['blue', 'blue'],
    ['Blue Prod', 'blue-prod'],
    ['  tenant__A..b  ', 'tenant-a-b'],
    ['Fabric-L3LS', 'fabric-l3ls'],
    ['é!@#', ''],
    ['--x--', 'x'],
  ])('turns %j into %j', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });
});

describe('deriveBranchName', () => {
  it('adds the prefix to the slug', () => {
    expect(deriveBranchName('add-tenant-', 'Blue Prod')).toBe(
      'add-tenant-blue-prod',
    );
  });

  it('returns an empty name when the slug is empty', () => {
    expect(deriveBranchName('add-tenant-', '***')).toBe('');
  });
});

describe('branchNameProblem', () => {
  it.each(['add-tenant-blue', 'generate-fabric-l3ls-20261210-1405'])(
    'accepts %j',
    name => {
      expect(branchNameProblem(name)).toBeUndefined();
    },
  );

  it.each([
    ['', 'empty'],
    ['has space', 'space'],
    ['ends.lock', '.lock'],
    ['ends/', '/'],
    ['-starts-with-dash', 'start'],
    ['a'.repeat(251), 'long'],
  ])('rejects %j', (name, fragment) => {
    expect(branchNameProblem(name)).toContain(fragment);
  });
});

describe('suggestGenerateBranch', () => {
  it('uses the fabric slug and a minute timestamp', () => {
    const at = new Date(Date.UTC(2026, 11, 10, 14, 5));
    expect(suggestGenerateBranch('Fabric-L3LS', at)).toBe(
      'generate-fabric-l3ls-20261210-1405',
    );
  });
});
