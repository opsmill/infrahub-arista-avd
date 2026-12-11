import { useEffect } from 'react';
import TextField from '@material-ui/core/TextField';
import { ApiHolder } from '@backstage/core-plugin-api';
import {
  CustomFieldValidator,
  makeFieldSchema,
} from '@backstage/plugin-scaffolder-react';
import {
  branchNameProblem,
  deriveBranchName,
} from '@internal/backstage-plugin-avd-common';
import { infrahubRead } from '../infrahubFetch';

/**
 * The request's branch name. With `sourceField`, it is derived from another
 * field as `<prefix><slug>` and shown read-only; without it, the requester
 * types it. Either way it is checked against Infrahub's rules and, unless the
 * form's `reuseBranch` box is ticked, must not exist yet.
 */
export const AvdBranchNameFieldSchema = makeFieldSchema({
  output: z => z.string(),
  uiOptions: z =>
    z.object({
      prefix: z.string().optional().describe('Prefix, for example add-tenant-'),
      sourceField: z
        .string()
        .optional()
        .describe('The field the branch name is derived from, for example name'),
    }),
});

export type AvdBranchNameUiOptions = { prefix?: string; sourceField?: string };

const BRANCH_QUERY = `query AvdBranchName($name: String!) { Branch(name: $name) { name } }`;

/** Why the branch cannot be used, or `undefined`. */
export async function branchProblem(
  apis: ApiHolder,
  name: string | undefined,
  reuseBranch: boolean,
): Promise<string | undefined> {
  const ruleProblem = branchNameProblem(name ?? '');
  if (ruleProblem) {
    return ruleProblem;
  }
  if (reuseBranch) {
    return undefined;
  }
  try {
    const data = await infrahubRead<{ Branch: { name: string }[] }>(
      apis,
      BRANCH_QUERY,
      { name },
    );
    return data.Branch.length > 0
      ? `Branch "${name}" already exists. Choose another name, or tick "Reuse the branch if it exists".`
      : undefined;
  } catch (error) {
    return `${(error as Error).message}. The branch could not be checked.`;
  }
}

export const avdBranchNameValidation: CustomFieldValidator<
  string,
  AvdBranchNameUiOptions
> = async (value, validation, context) => {
  const problem = await branchProblem(
    context.apiHolder,
    value,
    context.formData?.reuseBranch === true,
  );
  if (problem) {
    validation.addError(problem);
  }
};

export function AvdBranchName(props: typeof AvdBranchNameFieldSchema.TProps) {
  const {
    formData,
    onChange,
    required,
    rawErrors,
    schema: { title = 'Branch', description },
    uiSchema,
    idSchema,
    formContext,
  } = props;
  const { prefix = '', sourceField } = uiSchema['ui:options'] ?? {};
  const source = sourceField
    ? String(
        ((formContext as { formData?: Record<string, unknown> } | undefined)
          ?.formData?.[sourceField] as string | number | undefined) ?? '',
      )
    : undefined;
  const derived = source === undefined ? undefined : deriveBranchName(prefix, source);

  useEffect(() => {
    if (derived !== undefined && derived !== formData) {
      onChange(derived);
    }
  }, [derived, formData, onChange]);

  return (
    <TextField
      id={idSchema?.$id}
      label={title}
      helperText={description}
      required={required}
      error={(rawErrors?.length ?? 0) > 0}
      margin="dense"
      variant="outlined"
      fullWidth
      value={(derived ?? formData) || ''}
      InputProps={{ readOnly: derived !== undefined }}
      onChange={event => onChange(event.target.value)}
    />
  );
}
