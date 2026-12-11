import { createGeneratorAwaitTriggerAction, isRunOf } from './generatorAwaitTrigger';
import { Call, fakeDeps, mockContext } from '../__testUtils__/actions';

type Task = {
  id: string;
  title: string;
  workflow: string;
  state: string;
  conclusion: string;
};

const cabling = (state: string, conclusion = 'unknown'): Task => ({
  id: 'run-1',
  title: 'Run generator generate-server-cabling',
  workflow: 'generator-run',
  state,
  conclusion,
});

const dispatcher: Task = {
  id: 'action-1',
  title: 'Run generator generate-server-cabling',
  workflow: 'action-run-generator',
  state: 'COMPLETED',
  conclusion: 'success',
};

/**
 * `appearing`: what the node's task list holds at each poll, until the run is
 * found. `progress`: the run's state at each later read by ID.
 */
function infrahub(appearing: Task[][], progress: Task[] = []) {
  let listPoll = 0;
  let idPoll = 0;
  return fakeDeps((call: Call) => {
    if (call.query.includes('related_node__ids')) {
      const tasks = appearing[Math.min(listPoll, appearing.length - 1)];
      listPoll += 1;
      return { InfrahubTask: { edges: tasks.map(node => ({ node })) } };
    }
    const task = progress[Math.min(idPoll, progress.length - 1)];
    idPoll += 1;
    return { InfrahubTask: { edges: task ? [{ node: task }] : [] } };
  });
}

async function run(
  deps: ReturnType<typeof fakeDeps>['deps'],
  input: Record<string, unknown> = {},
  isDryRun = false,
) {
  const ctx = mockContext({
    input: {
      branch: 'add-server-srv1',
      node: 'server-1',
      generator: 'generate-server-cabling',
      ...input,
    } as any,
    isDryRun,
  });
  await createGeneratorAwaitTriggerAction(deps).handler(ctx as any);
  return ctx;
}

describe('isRunOf', () => {
  it('matches only the generator run flow of the named generator', () => {
    expect(isRunOf(cabling('RUNNING'), 'generate-server-cabling')).toBe(true);
    expect(isRunOf(dispatcher, 'generate-server-cabling')).toBe(false);
    expect(isRunOf(cabling('RUNNING'), 'generate-fabric')).toBe(false);
  });
});

describe('avd:generator:await-trigger', () => {
  it('waits for the run to appear, then for it to finish', async () => {
    const { deps, calls } = infrahub(
      [[], [dispatcher], [dispatcher, cabling('RUNNING')]],
      [cabling('RUNNING'), cabling('COMPLETED', 'success')],
    );
    const ctx = await run(deps, { pollInterval: 5 });
    expect(ctx.output).toHaveBeenCalledWith('taskId', 'run-1');
    expect(ctx.output).toHaveBeenCalledWith('conclusion', 'success');
    const listCall = calls.find(call => call.query.includes('related_node__ids'))!;
    expect(listCall.variables).toEqual({
      node: ['server-1'],
      branch: 'add-server-srv1',
    });
  });

  it('fails when no run starts within appearTimeout', async () => {
    const { deps } = infrahub([[dispatcher]]);
    await expect(
      run(deps, { appearTimeout: 120, pollInterval: 5 }),
    ).rejects.toThrow('generate-server-cabling did not start within 120 seconds');
  });

  it('reports an unknown result when no run starts, with continueOnFailure', async () => {
    const { deps } = infrahub([[dispatcher]]);
    const ctx = await run(deps, { appearTimeout: 10, continueOnFailure: true });
    expect(ctx.output).toHaveBeenCalledWith('conclusion', 'unknown');
    expect(ctx.output).toHaveBeenCalledWith(
      'summary',
      'generate-server-cabling did not start within 10 seconds; its result is unknown.',
    );
  });

  it('ignores runs of another generator', async () => {
    const other = { ...cabling('COMPLETED', 'success'), title: 'Run generator generate-fabric' };
    const { deps } = infrahub([[other]]);
    await expect(run(deps, { appearTimeout: 10 })).rejects.toThrow('did not start');
  });

  it('fails the step when the run fails', async () => {
    const { deps } = infrahub([[cabling('FAILED', 'failure')]]);
    await expect(run(deps)).rejects.toThrow('generate-server-cabling failed (failed)');
  });

  it('reports an unknown result after the time limit', async () => {
    const { deps } = infrahub([[cabling('RUNNING')]], [cabling('RUNNING')]);
    await expect(run(deps, { timeout: 10 })).rejects.toThrow(
      'did not finish within 10 seconds; its result is unknown',
    );
  });

  it('returns the failure with continueOnFailure', async () => {
    const { deps } = infrahub([[cabling('COMPLETED', 'failure')]]);
    const ctx = await run(deps, { continueOnFailure: true });
    expect(ctx.output).toHaveBeenCalledWith('conclusion', 'failure');
  });

  it('sends nothing in a dry run', async () => {
    const { deps, calls } = infrahub([[]]);
    await run(deps, {}, true);
    expect(calls).toHaveLength(0);
  });
});
