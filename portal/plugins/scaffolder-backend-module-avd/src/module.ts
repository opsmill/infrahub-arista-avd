import { coreServices, createBackendModule } from '@backstage/backend-plugin-api';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { readInfrahubInstances } from '@opsmill/backstage-plugin-infrahub-node';
import {
  ActionDeps,
  TOKEN_NOT_CONFIGURED,
  MISSING_TOKEN_MESSAGE,
  realSleep,
  sendGraphql,
} from './client';
import { createPreflightCheckAction } from './actions/preflight';
import { createGeneratorRunAction } from './actions/generatorRun';
import { createGeneratorAwaitTriggerAction } from './actions/generatorAwaitTrigger';
import { createProposedChangeOpenAction } from './actions/proposedChangeOpen';
import { createNodeLabelsAction } from './actions/nodeLabels';

/**
 * The avd:* scaffolder actions: what the Arista AVD request templates need
 * beyond the infrahub:* actions.
 *
 * @public
 */
export const scaffolderModuleAvd = createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'avd',
  register(env) {
    env.registerInit({
      deps: {
        actions: scaffolderActionsExtensionPoint,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
      },
      async init({ actions, config, logger }) {
        const instances = readInfrahubInstances(config);
        if (instances.some(({ token }) => !token || token === TOKEN_NOT_CONFIGURED)) {
          logger.warn(MISSING_TOKEN_MESSAGE);
        }
        const deps: ActionDeps = {
          instances,
          request: sendGraphql,
          sleep: realSleep,
          now: () => Date.now(),
        };
        actions.addActions(
          createPreflightCheckAction(deps),
          createGeneratorRunAction(deps),
          createGeneratorAwaitTriggerAction(deps),
          createProposedChangeOpenAction(deps),
          createNodeLabelsAction(deps),
        );
      },
    });
  },
});
