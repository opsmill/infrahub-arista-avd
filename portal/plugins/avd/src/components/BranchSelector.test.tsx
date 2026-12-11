import { fireEvent, render, screen, within } from '@testing-library/react';
import { BranchSelector, sortBranches } from './BranchSelector';

const mockQuery = jest.fn();
const mockSetBranch = jest.fn();
let mockBranches: { name: string; is_default: boolean }[] = [];
let mockBranch = 'main';

jest.mock('@opsmill/backstage-plugin-catalog-module-infrahub', () => ({
  useInfrahubBranch: () => ({ branch: mockBranch, setBranch: mockSetBranch }),
  useInfrahubInstances: () => [{ instance: 'local', defaultBranch: 'main' }],
  setInfrahubBranch: (branch: string) => mockSetBranch(branch),
  useInfrahubQuery: (...args: unknown[]) => {
    mockQuery(...args);
    return { data: { Branch: mockBranches }, loading: false };
  },
}));

describe('sortBranches', () => {
  it('puts the default branch first and sorts the others', () => {
    expect(
      sortBranches({
        Branch: [
          { name: 'zeta', is_default: false },
          { name: 'main', is_default: true },
          { name: 'add-tenant-blue', is_default: false },
        ],
      }),
    ).toEqual(['main', 'add-tenant-blue', 'zeta']);
  });
});

describe('BranchSelector', () => {
  beforeEach(() => {
    mockQuery.mockClear();
    mockSetBranch.mockClear();
    mockBranches = [{ name: 'main', is_default: true }];
    mockBranch = 'main';
  });

  it('reads the branch list again each time it opens', () => {
    const { rerender } = render(<BranchSelector />);
    const firstDeps = mockQuery.mock.calls.at(-1)![2];
    // A request creates a branch after the first read.
    mockBranches = [
      { name: 'main', is_default: true },
      { name: 'add-tenant-blue', is_default: false },
    ];
    fireEvent.mouseDown(screen.getByRole('button'));
    rerender(<BranchSelector />);
    const lastDeps = mockQuery.mock.calls.at(-1)![2];
    expect(lastDeps).not.toEqual(firstDeps);
    // The list is read on the default branch, not the selected one.
    expect(mockQuery.mock.calls.at(-1)![4]).toBe('main');
    const listbox = screen.getByRole('listbox');
    expect(within(listbox).getByText('add-tenant-blue')).toBeTruthy();
  });

  it('goes back to the default branch when the remembered branch no longer exists', () => {
    mockBranch = 'add-tenant-merged';
    mockBranches = [{ name: 'main', is_default: true }];
    render(<BranchSelector />);
    expect(mockSetBranch).toHaveBeenCalledWith('main');
  });

  it('keeps a remembered branch that still exists', () => {
    mockBranch = 'add-tenant-blue';
    mockBranches = [
      { name: 'main', is_default: true },
      { name: 'add-tenant-blue', is_default: false },
    ];
    render(<BranchSelector />);
    expect(mockSetBranch).not.toHaveBeenCalled();
  });

  it('selects a branch for every page', () => {
    mockBranches = [
      { name: 'main', is_default: true },
      { name: 'add-tenant-blue', is_default: false },
    ];
    render(<BranchSelector />);
    fireEvent.mouseDown(screen.getByRole('button'));
    fireEvent.click(within(screen.getByRole('listbox')).getByText('add-tenant-blue'));
    expect(mockSetBranch).toHaveBeenCalledWith('add-tenant-blue');
  });
});
