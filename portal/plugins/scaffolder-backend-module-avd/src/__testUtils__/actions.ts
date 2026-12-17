import { createMockActionContext } from '@backstage/plugin-scaffolder-node-test-utils';
import { InfrahubConfig } from '@opsmill/backstage-plugin-infrahub-node';
import { ActionDeps, GraphqlRequest } from '../client';

export const config: InfrahubConfig = {
  instance: 'local',
  address: 'http://infrahub-server:8000',
  externalAddress: 'http://localhost:8000',
  token: 'token',
  defaultBranch: 'main',
};

export type Call = {
  query: string;
  variables?: Record<string, unknown>;
  branch?: string;
};

/**
 * Deps whose GraphQL requests are answered, in order, by `responder`. Every
 * call is recorded; time advances by the requested sleep, so polling runs
 * instantly.
 */
export function fakeDeps(
  responder: (call: Call, index: number) => unknown,
  instance: InfrahubConfig = config,
): { deps: ActionDeps; calls: Call[]; clock: { now: number } } {
  const calls: Call[] = [];
  const clock = { now: 0 };
  const request: GraphqlRequest = async <T>(options: {
    config: InfrahubConfig;
    query: string;
    variables?: Record<string, unknown>;
    branch?: string;
  }) => {
    const call = {
      query: options.query,
      variables: options.variables,
      branch: options.branch,
    };
    calls.push(call);
    return responder(call, calls.length - 1) as T;
  };
  return {
    calls,
    clock,
    deps: {
      instances: [instance],
      request,
      sleep: async ms => {
        clock.now += ms;
      },
      now: () => clock.now,
    },
  };
}

/**
 * A mock action context. `createMockActionContext` drops `isDryRun`, so it is
 * set here.
 */
export function mockContext(options: {
  input: Record<string, unknown>;
  isDryRun?: boolean;
}) {
  return {
    ...createMockActionContext({ input: options.input as any }),
    isDryRun: options.isDryRun ?? false,
  };
}
