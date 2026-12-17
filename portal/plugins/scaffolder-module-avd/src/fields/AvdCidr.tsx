import TextField from '@material-ui/core/TextField';
import {
  CustomFieldValidator,
  makeFieldSchema,
} from '@backstage/plugin-scaffolder-react';
import { cidrProblem } from '@internal/backstage-plugin-avd-common';

/** A gateway: an IPv4 interface address in CIDR notation, such as 10.1.1.1/24. */
export const AvdCidrFieldSchema = makeFieldSchema({
  output: z => z.string(),
});

export const avdCidrValidation: CustomFieldValidator<string> = (
  value,
  validation,
) => {
  if (!value) {
    return;
  }
  const problem = cidrProblem(value);
  if (problem) {
    validation.addError(problem);
  }
};

export function AvdCidr(props: typeof AvdCidrFieldSchema.TProps) {
  const {
    formData,
    onChange,
    required,
    rawErrors,
    schema: { title = 'Gateway', description },
    idSchema,
  } = props;
  return (
    <TextField
      id={idSchema?.$id}
      label={title}
      helperText={description ?? 'For example 10.1.1.1/24'}
      required={required}
      error={(rawErrors?.length ?? 0) > 0}
      margin="dense"
      variant="outlined"
      fullWidth
      value={formData ?? ''}
      onChange={event => onChange(event.target.value)}
    />
  );
}
