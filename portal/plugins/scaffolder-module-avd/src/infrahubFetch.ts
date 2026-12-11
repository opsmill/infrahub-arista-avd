import {
  ApiHolder,
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';

/** The branch every form check reads: the configured default branch. */
export function defaultBranchOf(apis: ApiHolder): string {
  return (
    apis.get(configApiRef)?.getOptionalString('infrahub.defaultBranch') ?? 'main'
  );
}

/**
 * Reads Infrahub through the portal's proxy endpoint, on the default branch.
 *
 * Form validators cannot call hooks, so this is a plain function that takes
 * the API holder the scaffolder passes to every validator. It throws a
 * sentence that starts with "Cannot reach Infrahub" when Infrahub does not
 * answer, so a check never mistakes an outage for a free name.
 */
export async function infrahubRead<T>(
  apis: ApiHolder,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const discovery = apis.get(discoveryApiRef);
  const fetchApi = apis.get(fetchApiRef);
  if (!discovery || !fetchApi) {
    throw new Error('Cannot reach Infrahub: the portal APIs are not available.');
  }
  const branch = defaultBranchOf(apis);
  const base = await discovery.getBaseUrl('proxy');
  let response: Response;
  try {
    response = await fetchApi.fetch(
      `${base}/infrahub/graphql/${encodeURIComponent(branch)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      },
    );
  } catch (error) {
    throw new Error(`Cannot reach Infrahub: ${(error as Error).message}`);
  }
  const body = (await response.json().catch(() => undefined)) as
    | { data?: T; errors?: { message: string }[] }
    | undefined;
  if (!response.ok || !body?.data) {
    const detail = body?.errors?.[0]?.message ?? `HTTP ${response.status}`;
    throw new Error(`Cannot reach Infrahub: ${detail}`);
  }
  return body.data;
}

/** A GraphQL name: a kind or a filter argument. */
export const GRAPHQL_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
