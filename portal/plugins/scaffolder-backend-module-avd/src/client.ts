import {
  InfrahubConfig,
  findInstance,
  infrahubQuery,
} from '@opsmill/backstage-plugin-infrahub-node';

/**
 * The value Docker Compose passes when `PORTAL_INFRAHUB_TOKEN` is not set yet
 * (`${PORTAL_INFRAHUB_TOKEN:-not-configured}`). The backend still starts, so
 * the pages work, and every avd:* action refuses to run.
 */
export const TOKEN_NOT_CONFIGURED = 'not-configured';

export const MISSING_TOKEN_MESSAGE =
  'The portal has no Infrahub token. Run `uv run invoke load` in the repository, which creates the backstage-portal account and its token.';

/** Sends one GraphQL document to one branch and returns its `data`. */
export type GraphqlRequest = <T>(options: {
  config: InfrahubConfig;
  query: string;
  variables?: Record<string, unknown>;
  branch?: string;
}) => Promise<T>;

/** The real request: the infrahub-backstage client, with its time limit. */
export const sendGraphql: GraphqlRequest = async <T>(options: {
  config: InfrahubConfig;
  query: string;
  variables?: Record<string, unknown>;
  branch?: string;
}): Promise<T> => (await infrahubQuery(options)) as T;

/** What every avd:* action needs besides its input. */
export type ActionDeps = {
  instances: InfrahubConfig[];
  request: GraphqlRequest;
  /** Waits; replaced in tests so polling runs instantly. */
  sleep: (ms: number) => Promise<void>;
  /** The current time in milliseconds; replaced in tests. */
  now: () => number;
};

export const realSleep = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * The instance an action talks to. Fails with a sentence a requester can act
 * on when the token is missing.
 */
export function instanceFor(
  deps: ActionDeps,
  instance: string | undefined,
): InfrahubConfig {
  const config = findInstance(deps.instances, instance);
  if (!config.token || config.token === TOKEN_NOT_CONFIGURED) {
    throw new Error(MISSING_TOKEN_MESSAGE);
  }
  return config;
}

/**
 * Raw GraphQL errors stay in the step log; the requester sees one sentence
 * that names what failed.
 */
export async function withReadableError<T>(
  logger: { error(message: string): void },
  sentence: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    logger.error(`${sentence} Detail: ${(error as Error).message}`);
    throw new Error(sentence);
  }
}

/** A GraphQL name: a kind or a filter argument. Refuses anything else. */
export function assertGraphqlName(value: string, what: string): void {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error(`${what} "${value}" is not a valid GraphQL name.`);
  }
}

/** Infrahub's task states after which nothing changes. */
const FINAL_STATES = ['completed', 'failed', 'crashed', 'cancelled'];

export function isFinalState(state: string | null | undefined): boolean {
  return FINAL_STATES.includes((state ?? '').toLowerCase());
}

/** A task as the avd:generator:* actions read it. */
export type TaskNode = {
  id: string;
  title: string;
  state: string | null;
  conclusion: string | null;
  workflow: string | null;
};

export type TaskQueryResult = {
  InfrahubTask: { edges: { node: TaskNode }[] };
};

/** `success` only for a completed task that concluded successfully. */
export function taskConclusion(task: TaskNode): 'success' | 'failure' {
  return (task.state ?? '').toLowerCase() === 'completed' &&
    (task.conclusion ?? '').toLowerCase() === 'success'
    ? 'success'
    : 'failure';
}

/**
 * Where the task opens in the Infrahub web interface. The path was checked on
 * Infrahub 1.12.5 (research K-8).
 */
export function taskUrl(config: InfrahubConfig, taskId: string): string {
  return `${config.externalAddress}/tasks/${taskId}`;
}
