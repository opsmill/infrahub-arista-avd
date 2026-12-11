import TextField from '@material-ui/core/TextField';
import Autocomplete from '@material-ui/lab/Autocomplete';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { makeFieldSchema } from '@backstage/plugin-scaffolder-react';
import { useInfrahubQuery } from '@opsmill/backstage-plugin-catalog-module-infrahub';

/** The compute racks a server can go into, with their pod, on the default branch. */
export const COMPUTE_RACKS_QUERY = `
  query AvdComputeRacks {
    LocationRack(rack_type__value: "compute") {
      edges {
        node {
          id
          name { value }
          pod { node { name { value } } }
        }
      }
    }
  }
`;

export type ComputeRacksResult = {
  LocationRack: {
    edges: {
      node: {
        id: string;
        name: { value: string };
        pod: { node: { name: { value: string } } | null } | null;
      };
    }[];
  };
};

export type RackOption = { id: string; label: string };

/** `<rack> (<pod>)`, sorted by label; a rack without a pod shows its name only. */
export function rackOptions(data: ComputeRacksResult | undefined): RackOption[] {
  return (data?.LocationRack.edges ?? [])
    .map(({ node }) => {
      const pod = node.pod?.node?.name.value;
      return { id: node.id, label: pod ? `${node.name.value} (${pod})` : node.name.value };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

export const AvdComputeRackPickerFieldSchema = makeFieldSchema({
  output: z => z.string(),
});

export function AvdComputeRackPicker(
  props: typeof AvdComputeRackPickerFieldSchema.TProps,
) {
  const {
    formData,
    onChange,
    required,
    rawErrors,
    schema: { title = 'Rack', description },
    idSchema,
  } = props;
  const defaultBranch =
    useApi(configApiRef).getOptionalString('infrahub.defaultBranch') ?? 'main';
  const { data, loading, error } = useInfrahubQuery<ComputeRacksResult>(
    COMPUTE_RACKS_QUERY,
    {},
    [],
    false,
    defaultBranch,
  );
  const options = rackOptions(data);
  const problem =
    error?.message ??
    (!loading && options.length === 0
      ? 'No compute rack exists. Generate a fabric with compute racks first.'
      : undefined);

  return (
    <Autocomplete
      id={idSchema?.$id}
      options={options}
      loading={loading}
      value={options.find(option => option.id === formData) ?? null}
      getOptionLabel={option => option.label}
      getOptionSelected={(option, value) => option.id === value.id}
      onChange={(_event, option) => onChange(option?.id)}
      renderInput={params => (
        <TextField
          {...params}
          label={title}
          margin="dense"
          variant="outlined"
          required={required}
          error={Boolean(problem) || (rawErrors?.length ?? 0) > 0}
          helperText={problem ?? description}
        />
      )}
    />
  );
}
