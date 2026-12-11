/*
 * The Arista AVD portal backend.
 *
 * It serves the frontend, signs users in as guest, reads the software
 * templates and the guest user from files, and runs the templates. Templates
 * write to Infrahub through the infrahub:* actions from
 * @opsmill/backstage-plugin-scaffolder-backend-module-infrahub and the avd:*
 * actions from this repository.
 *
 * The Infrahub catalog entity provider is not installed: the portal's
 * workflows need no Infrahub entities in the catalog.
 */
import { createBackend } from '@backstage/backend-defaults';

const backend = createBackend();

backend.add(import('@backstage/plugin-app-backend'));
backend.add(import('@backstage/plugin-proxy-backend'));

// Sign-in: guest only, on the local stack and in the public sandbox.
backend.add(import('@backstage/plugin-auth-backend'));
backend.add(import('@backstage/plugin-auth-backend-module-guest-provider'));

// Catalog: the guest user, its group and the templates, from files.
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(
  import('@backstage/plugin-catalog-backend-module-scaffolder-entity-model'),
);
backend.add(import('@backstage/plugin-catalog-backend-module-logs'));

// Permissions: allow-all. Infrahub's own permissions on the portal's service
// account are what limit writes.
backend.add(import('@backstage/plugin-permission-backend'));
backend.add(
  import('@backstage/plugin-permission-backend-module-allow-all-policy'),
);

// Templates and their actions.
backend.add(import('@backstage/plugin-scaffolder-backend'));
backend.add(import('@opsmill/backstage-plugin-scaffolder-backend-module-infrahub'));
backend.add(import('@internal/backstage-plugin-scaffolder-backend-module-avd'));

backend.start();
