import {
  ApiHolder,
  ApiRef,
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';

export type SentRequest = { url: string; query: string; variables: unknown };

/**
 * An API holder whose proxy answers each GraphQL request with `answer`, or
 * fails like an unreachable Infrahub when `answer` throws.
 */
export function fakeApis(
  answer: (request: SentRequest) => unknown,
  defaultBranch = 'main',
): { apis: ApiHolder; sent: SentRequest[] } {
  const sent: SentRequest[] = [];
  const apis = new Map<string, unknown>([
    [
      configApiRef.id,
      {
        getOptionalString: (key: string) =>
          key === 'infrahub.defaultBranch' ? defaultBranch : undefined,
        getOptionalConfigArray: () => undefined,
      },
    ],
    [discoveryApiRef.id, { getBaseUrl: async () => 'http://portal/api/proxy' }],
    [
      fetchApiRef.id,
      {
        fetch: async (url: string, init: { body: string }) => {
          const { query, variables } = JSON.parse(init.body);
          const request = { url, query, variables };
          sent.push(request);
          const data = answer(request);
          return {
            ok: true,
            status: 200,
            json: async () => ({ data }),
          };
        },
      },
    ],
  ]);
  return {
    sent,
    apis: { get: <T>(ref: ApiRef<T>) => apis.get(ref.id) as T | undefined },
  };
}
