import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  createFormField,
  FormFieldBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';

/** Checks that a name is not taken on the default branch. */
export const avdUniqueNameField = FormFieldBlueprint.make({
  name: 'avd-unique-name',
  params: {
    field: () =>
      import('./fields/AvdUniqueName').then(m =>
        createFormField({
          name: 'AvdUniqueName',
          component: m.AvdUniqueName,
          schema: m.AvdUniqueNameFieldSchema,
          validation: m.avdUniqueNameValidation,
        }),
      ),
  },
});

/** Derives and checks the request branch name. */
export const avdBranchNameField = FormFieldBlueprint.make({
  name: 'avd-branch-name',
  params: {
    field: () =>
      import('./fields/AvdBranchName').then(m =>
        createFormField({
          name: 'AvdBranchName',
          component: m.AvdBranchName,
          schema: m.AvdBranchNameFieldSchema,
          validation: m.avdBranchNameValidation,
        }),
      ),
  },
});

/** Parses a gateway in CIDR notation. */
export const avdCidrField = FormFieldBlueprint.make({
  name: 'avd-cidr',
  params: {
    field: () =>
      import('./fields/AvdCidr').then(m =>
        createFormField({
          name: 'AvdCidr',
          component: m.AvdCidr,
          schema: m.AvdCidrFieldSchema,
          validation: m.avdCidrValidation,
        }),
      ),
  },
});

/** Chooses a compute rack, shown with its pod. */
export const avdComputeRackPickerField = FormFieldBlueprint.make({
  name: 'avd-compute-rack-picker',
  params: {
    field: () =>
      import('./fields/AvdComputeRackPicker').then(m =>
        createFormField({
          name: 'AvdComputeRackPicker',
          component: m.AvdComputeRackPicker,
          schema: m.AvdComputeRackPickerFieldSchema,
        }),
      ),
  },
});

/**
 * The Arista AVD form fields, as a module of the scaffolder plugin.
 *
 * @alpha
 */
export const avdScaffolderModule = createFrontendModule({
  pluginId: 'scaffolder',
  extensions: [
    avdUniqueNameField,
    avdBranchNameField,
    avdCidrField,
    avdComputeRackPickerField,
  ],
});

export default avdScaffolderModule;
