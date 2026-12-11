import { createGeneratorRunAction } from './generatorRun';
import { Call, fakeDeps, mockContext } from '../__testUtils__/actions';

/**
 * Infrahub as the action sees it: the definition lookup, the run, then the
 * task states given, one per poll.
 */
function infrahub(
  states: { state: string; conclusion: string }[],
  definition: string | null = 'def-1',
) {
  let poll = 0;
  return fakeDeps((call: Call) => {
    if (call.query.includes('CoreGeneratorDefinition(')) {
      return {
        CoreGeneratorDefinition: {
          edges: definition ? [{ node: { id: definition } }] : [],
        },
      };
    }
    if (call.query.includes('CoreGeneratorDefinitionRun')) {
      return { CoreGeneratorDefinitionRun: { ok: true, task: { id: 'task-1' } } };
    }
    const current = states[Math.min(poll, states.length - 1)];
    poll += 1;
    return {
      InfrahubTask: {
        edges: [
          {
            node: {
              id: 'task-1',
              title: 'Execute generator x',
              workflow: 'generator-definition-run',
              ...current,
            },
          },
        ],
      },
    };
  });
}

const running = { state: 'RUNNING', conclusion: 'unknown' };
const succeeded = { state: 'COMPLETED', conclusion: 'success' };
const failed = { state: 'COMPLETED', conclusion: 'failure' };

async function run(
  deps: ReturnType<typeof fakeDeps>['deps'],
  input: Record<string, unknown>,
  isDryRun = false,
) {
  const ctx = mockContext({
    input: { branch: 'add-tenant-blue', generator: 'generate-x', ...input } as any,
    isDryRun,
  });
  await createGeneratorRunAction(deps).handler(ctx as any);
  return ctx;
}

describe('avd:generator:run', () => {
  it('fails clearly when the definition does not exist', async () => {
    const { deps } = infrahub([succeeded], null);
    await expect(run(deps, {})).rejects.toThrow(
      'Generator definition "generate-x" does not exist.',
    );
  });

  it('runs the whole target group when no nodes are given', async () => {
    const { deps, calls } = infrahub([succeeded]);
    await run(deps, {});
    const start = calls.find(call => call.query.includes('DefinitionRun'))!;
    expect(start.variables).toEqual({ id: 'def-1', nodes: [] });
    expect(start.branch).toBe('add-tenant-blue');
    expect(start.query).toContain('wait_until_completion: false');
  });

  it('runs for the given nodes', async () => {
    const { deps, calls } = infrahub([succeeded]);
    await run(deps, { nodes: ['fabric-1'] });
    const start = calls.find(call => call.query.includes('DefinitionRun'))!;
    expect(start.variables).toEqual({ id: 'def-1', nodes: ['fabric-1'] });
  });

  it('waits for the task and reports success', async () => {
    const { deps, calls, clock } = infrahub([running, running, succeeded]);
    const ctx = await run(deps, { pollInterval: 2 });
    expect(ctx.output).toHaveBeenCalledWith('conclusion', 'success');
    expect(ctx.output).toHaveBeenCalledWith('state', 'completed');
    expect(ctx.output).toHaveBeenCalledWith(
      'taskUrl',
      'http://localhost:8000/tasks/task-1',
    );
    expect(calls.filter(call => call.query.includes('InfrahubTask'))).toHaveLength(3);
    expect(clock.now).toBe(4000);
  });

  it('fails the step when the task fails', async () => {
    const { deps } = infrahub([failed]);
    await expect(run(deps, {})).rejects.toThrow('generate-x failed (completed)');
  });

  it('returns the failure with continueOnFailure', async () => {
    const { deps } = infrahub([failed]);
    const ctx = await run(deps, { continueOnFailure: true });
    expect(ctx.output).toHaveBeenCalledWith('conclusion', 'failure');
  });

  it('reports an unknown result after the time limit', async () => {
    const { deps } = infrahub([running]);
    await expect(run(deps, { timeout: 10, pollInterval: 5 })).rejects.toThrow(
      'generate-x did not finish within 10 seconds; its result is unknown.',
    );
  });

  it('returns unknown with continueOnFailure after the time limit', async () => {
    const { deps } = infrahub([running]);
    const ctx = await run(deps, {
      timeout: 10,
      pollInterval: 5,
      continueOnFailure: true,
    });
    expect(ctx.output).toHaveBeenCalledWith('conclusion', 'unknown');
  });

  it('sends nothing in a dry run', async () => {
    const { deps, calls } = infrahub([succeeded]);
    const ctx = await run(deps, {}, true);
    expect(calls).toHaveLength(0);
    expect(ctx.output).toHaveBeenCalledWith('conclusion', 'success');
  });
});
