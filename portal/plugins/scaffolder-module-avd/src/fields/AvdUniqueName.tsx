import TextField from '@material-ui/core/TextField';
import { ApiHolder } from '@backstage/core-plugin-api';
import {
  CustomFieldValidator,
  makeFieldSchema,
} from '@backstage/plugin-scaffolder-react';
import { GRAPHQL_NAME, infrahubRead } from '../infrahubFetch';

/**
 * A text or number input that checks, on the default branch, that no node of
 * `kind` already has the value. With `scopeField`, the check is limited to the
 * node chosen in another field, such as a VLAN ID within an L2 domain.
 */
export const AvdUniqueNameFieldSchema = makeFieldSchema({
  output: z => z.union([z.string(), z.number()]),
  uiOptions: z =>
    z.object({
      kind: z.string().describe('The Infrahub kind, for example EvpnTenant'),
      attribute: z
        .string()
        .optional()
        .describe('The attribute that must be unique (default: name)'),
      what: z
        .string()
        .optional()
        .describe('What the value names, for messages, for example Tenant'),
      scopeField: z
        .string()
        .optional()
        .describe('Another form field whose chosen node limits the check'),
      scopeFilter: z
        .string()
        .optional()
        .describe('The filter that takes the scope node ID, for example l2domain__ids'),
      scopeLabel: z
        .string()
        .optional()
        .describe('What the scope is, for messages, for example L2 domain'),
    }),
});

export type AvdUniqueNameUiOptions = {
  kind: string;
  attribute?: string;
  what?: string;
  scopeField?: string;
  scopeFilter?: string;
  scopeLabel?: string;
};

/** The count query for one value, or an error for a bad option. */
export function uniquenessQuery(
  options: AvdUniqueNameUiOptions,
  value: string | number,
  scopeId?: string,
): string {
  const attribute = options.attribute ?? 'name';
  const filters: string[] = [`${attribute}__value: ${JSON.stringify(value)}`];
  if (options.scopeField && scopeId) {
    const scopeFilter = options.scopeFilter ?? `${options.scopeField}__ids`;
    filters.push(`${scopeFilter}: ${JSON.stringify([scopeId])}`);
    if (!GRAPHQL_NAME.test(scopeFilter)) {
      throw new Error(`"${scopeFilter}" is not a valid filter name.`);
    }
  }
  for (const name of [options.kind, attribute]) {
    if (!GRAPHQL_NAME.test(name ?? '')) {
      throw new Error(`"${name}" is not a valid Infrahub kind or attribute name.`);
    }
  }
  return `query AvdUniqueName { ${options.kind}(${filters.join(', ')}) { count } }`;
}

/**
 * The node ID an `InfrahubNodePicker` field stores: the ID itself, or
 * `{ id, label }` with `storeLabel: true`.
 */
export function nodeIdOf(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value || undefined;
  }
  if (value && typeof value === 'object' && 'id' in value) {
    const id = (value as { id: unknown }).id;
    return typeof id === 'string' && id ? id : undefined;
  }
  return undefined;
}

/**
 * Checks that the value is free. Shared by the field's validator and its
 * tests, which pass a fake API holder.
 */
export async function uniquenessProblem(
  apis: ApiHolder,
  options: AvdUniqueNameUiOptions,
  value: string | number | undefined,
  formData: Record<string, unknown>,
): Promise<string | undefined> {
  if (value === undefined || value === '') {
    return undefined;
  }
  const scopeId = options.scopeField ? nodeIdOf(formData[options.scopeField]) : undefined;
  const query = uniquenessQuery(options, value, scopeId);
  try {
    const data = await infrahubRead<Record<string, { count: number }>>(apis, query);
    if ((data[options.kind]?.count ?? 0) > 0) {
      const what = options.what ?? options.kind;
      const scope = scopeId && options.scopeLabel ? ` in the chosen ${options.scopeLabel}` : '';
      return `${what} "${value}" already exists${scope}.`;
    }
    return undefined;
  } catch (error) {
    return `${(error as Error).message}. The name could not be checked.`;
  }
}

export const avdUniqueNameValidation: CustomFieldValidator<
  string | number,
  AvdUniqueNameUiOptions
> = async (value, validation, context) => {
  const options = context.uiSchema?.['ui:options'] as AvdUniqueNameUiOptions | undefined;
  if (!options?.kind) {
    validation.addError('The template does not set ui:options.kind for this field.');
    return;
  }
  const problem = await uniquenessProblem(
    context.apiHolder,
    options,
    value,
    context.formData as Record<string, unknown>,
  );
  if (problem) {
    validation.addError(problem);
  }
};

/** The input: a text field, or a number field when the schema type is integer. */
export function AvdUniqueName(props: typeof AvdUniqueNameFieldSchema.TProps) {
  const {
    formData,
    onChange,
    required,
    rawErrors,
    schema: { title, description, type },
    idSchema,
  } = props;
  const numeric = type === 'integer' || type === 'number';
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
      type={numeric ? 'number' : 'text'}
      value={formData ?? ''}
      onChange={event => {
        const text = event.target.value;
        if (numeric) {
          onChange(text === '' ? undefined : Number(text));
        } else {
          onChange(text);
        }
      }}
    />
  );
}
