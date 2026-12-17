import { branchProblem } from './AvdBranchName';
import { fakeApis } from './testApis';

const existing = (names: string[]) =>
  fakeApis(({ variables }) => ({
    Branch: names
      .filter(name => name === (variables as { name: string }).name)
      .map(name => ({ name })),
  }));

describe('AvdBranchName', () => {
  it('accepts a branch that does not exist', async () => {
    const { apis } = existing([]);
    expect(await branchProblem(apis, 'add-tenant-blue', false)).toBeUndefined();
  });

  it('rejects an existing branch', async () => {
    const { apis } = existing(['add-tenant-blue']);
    expect(await branchProblem(apis, 'add-tenant-blue', false)).toContain(
      'Branch "add-tenant-blue" already exists',
    );
  });

  it('accepts an existing branch when reuse is ticked, without asking Infrahub', async () => {
    const { apis, sent } = existing(['add-tenant-blue']);
    expect(await branchProblem(apis, 'add-tenant-blue', true)).toBeUndefined();
    expect(sent).toHaveLength(0);
  });

  it('rejects an empty branch name, which an empty slug gives', async () => {
    const { apis } = existing([]);
    expect(await branchProblem(apis, '', false)).toContain('empty');
  });

  it('reports that Infrahub cannot be reached', async () => {
    const { apis } = fakeApis(() => {
      throw new Error('timeout');
    });
    expect(await branchProblem(apis, 'add-tenant-blue', false)).toMatch(
      /^Cannot reach Infrahub/,
    );
  });
});
