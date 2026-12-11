import { useCallback } from 'react';
import { discoveryApiRef, fetchApiRef, useApi } from '@backstage/core-plugin-api';

/**
 * A function that sends one GraphQL read to Infrahub through the portal's
 * proxy, on the given branch. For reads that depend on each other, such as the
 * cabling diagram's batches, where one `useInfrahubQuery` per request does not
 * fit.
 */
export function useInfrahubRequest() {
  const discovery = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  return useCallback(
    async <T>(query: string, variables: Record<string, unknown>, branch: string) => {
      const base = await discovery.getBaseUrl('proxy');
      const response = await fetch(
        `${base}/infrahub/graphql/${encodeURIComponent(branch)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, variables }),
        },
      );
      const body = (await response.json().catch(() => undefined)) as
        | { data?: T; errors?: { message: string }[] }
        | undefined;
      if (!response.ok || body?.errors?.length || !body?.data) {
        throw new Error(
          body?.errors?.[0]?.message ??
            `Infrahub returned ${response.status} on branch ${branch}`,
        );
      }
      return body.data;
    },
    [discovery, fetch],
  );
}
