import { ApiHolder } from '@backstage/core-plugin-api';
import { queryInfrahub } from '@opsmill/backstage-plugin-catalog-module-infrahub';

/**
 * Reads Infrahub through the portal's proxy endpoint, on the default branch.
 *
 * Form validators cannot call hooks, so this calls the plugin's
 * `queryInfrahub` with the API holder the scaffolder passes to every
 * validator. It throws a sentence that starts with "Cannot reach Infrahub"
 * when Infrahub does not answer, so a check never mistakes an outage for a
 * free name.
 */
export async function infrahubRead<T>(
  apis: ApiHolder,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  try {
    return await queryInfrahub<T>(apis, query, variables);
  } catch (error) {
    const detail = (error as Error).message.replace(/\.$/, '');
    throw new Error(`Cannot reach Infrahub: ${detail}`);
  }
}

/** A GraphQL name: a kind or a filter argument. */
export const GRAPHQL_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
