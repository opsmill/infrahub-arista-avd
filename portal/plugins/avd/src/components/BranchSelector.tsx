import { useEffect, useState } from 'react';
import FormControl from '@material-ui/core/FormControl';
import MenuItem from '@material-ui/core/MenuItem';
import Select from '@material-ui/core/Select';
import Typography from '@material-ui/core/Typography';
import {
  setInfrahubBranch,
  useInfrahubBranch,
  useInfrahubInstances,
  useInfrahubQuery,
} from '@opsmill/backstage-plugin-catalog-module-infrahub';

export const BRANCHES_QUERY = `query AvdBranches { Branch { name is_default } }`;

export type BranchesResult = { Branch: { name: string; is_default: boolean }[] };

/** The default branch first, then the others by name. */
export function sortBranches(data: BranchesResult | undefined): string[] {
  const branches = data?.Branch ?? [];
  const first = branches.filter(branch => branch.is_default).map(branch => branch.name);
  const rest = branches
    .filter(branch => !branch.is_default)
    .map(branch => branch.name)
    .sort((a, b) => a.localeCompare(b));
  return [...first, ...rest];
}

/**
 * The branch every portal page reads. Unlike the plugin's BranchPicker, it
 * reads the branch list again each time it opens, so a branch a request has
 * just created is listed without reloading the page (FR-011).
 */
export function BranchSelector() {
  const [opened, setOpened] = useState(0);
  const { branch } = useInfrahubBranch();
  const defaultBranch = useInfrahubInstances()[0]?.defaultBranch ?? 'main';
  // Pinned to the default branch: asking a deleted branch for the list fails.
  const { data, loading, error } = useInfrahubQuery<BranchesResult>(
    BRANCHES_QUERY,
    {},
    [opened],
    false,
    defaultBranch,
  );
  const names = sortBranches(data);
  // The browser remembers the chosen branch. Once it is gone, for example
  // after its proposed change was merged, every page would fail on it, so
  // the selection goes back to the default branch.
  const missing = data !== undefined && !names.includes(branch);
  useEffect(() => {
    if (missing) {
      setInfrahubBranch(defaultBranch);
    }
  }, [missing, defaultBranch]);
  if (!names.includes(branch)) {
    names.unshift(branch);
  }

  return (
    <FormControl fullWidth size="small" style={{ padding: '0 16px' }}>
      <Typography variant="caption" color="inherit">
        Infrahub branch
      </Typography>
      <Select
        value={branch}
        onOpen={() => setOpened(count => count + 1)}
        onChange={event => setInfrahubBranch(String(event.target.value))}
        inputProps={{ 'aria-label': 'Infrahub branch' }}
        style={{ color: 'inherit' }}
      >
        {names.map(name => (
          <MenuItem key={name} value={name}>
            {name}
          </MenuItem>
        ))}
        {loading && (
          <MenuItem disabled value="__loading">
            Loading branches…
          </MenuItem>
        )}
        {error && (
          <MenuItem disabled value="__error">
            Could not read branches: {error.message}
          </MenuItem>
        )}
      </Select>
    </FormControl>
  );
}
