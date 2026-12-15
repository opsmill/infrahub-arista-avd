import { fireEvent, render, screen, within } from '@testing-library/react';
import { BranchSelector } from './BranchSelector';

const mockRefetch = jest.fn();
const mockSetBranch = jest.fn();
let mockBranches: { name: string; is_default: boolean }[] = [];
let mockBranch = 'main';

jest.mock('@opsmill/backstage-plugin-catalog-module-infrahub', () => ({
  useInfrahubBranch: () => ({ branch: mockBranch, setBranch: mockSetBranch }),
  setInfrahubBranch: (branch: string) => mockSetBranch(branch),
  useInfrahubBranches: () => ({
    branches: mockBranches,
    defaultBranch: 'main',
    loading: false,
    error: undefined,
    refetch: mockRefetch,
  }),
}));

describe('BranchSelector', () => {
  beforeEach(() => {
    mockRefetch.mockClear();
    mockSetBranch.mockClear();
    mockBranches = [{ name: 'main', is_default: true }];
    mockBranch = 'main';
  });

  it('reads the branch list again each time it opens', () => {
    render(<BranchSelector />);
    expect(mockRefetch).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole('button'));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('lists the branches in the order the plugin gives them', () => {
    mockBranches = [
      { name: 'main', is_default: true },
      { name: 'add-tenant-blue', is_default: false },
      { name: 'zeta', is_default: false },
    ];
    render(<BranchSelector />);
    fireEvent.mouseDown(screen.getByRole('button'));
    const options = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map(option => option.textContent);
    expect(options).toEqual(['main', 'add-tenant-blue', 'zeta']);
  });

  it('goes back to the default branch when the remembered branch no longer exists', () => {
    mockBranch = 'add-tenant-merged';
    mockBranches = [{ name: 'main', is_default: true }];
    render(<BranchSelector />);
    expect(mockSetBranch).toHaveBeenCalledWith('main');
  });

  it('keeps the remembered branch while the list has not loaded', () => {
    mockBranch = 'add-tenant-blue';
    mockBranches = [];
    render(<BranchSelector />);
    expect(mockSetBranch).not.toHaveBeenCalled();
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
