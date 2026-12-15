import { useEffect } from 'react';
import FormControl from '@material-ui/core/FormControl';
import MenuItem from '@material-ui/core/MenuItem';
import Select from '@material-ui/core/Select';
import Typography from '@material-ui/core/Typography';
import {
  setInfrahubBranch,
  useInfrahubBranch,
  useInfrahubBranches,
} from '@opsmill/backstage-plugin-catalog-module-infrahub';

/**
 * The branch every portal page reads, in the sidebar. The branch list comes
 * from the plugin's `useInfrahubBranches`: the default branch first, read on
 * the default branch, and read again each time the menu opens, so a branch a
 * request has just created is listed without reloading the page (FR-011).
 */
export function BranchSelector() {
  const { branch } = useInfrahubBranch();
  const { branches, defaultBranch, loading, error, refetch } = useInfrahubBranches();
  const names = branches.map(entry => entry.name);
  // The browser remembers the chosen branch. Once it is gone, for example
  // after its proposed change was merged, every page would fail on it, so
  // the selection goes back to the default branch.
  const missing = names.length > 0 && !names.includes(branch);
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
        onOpen={refetch}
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
