import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  ActionDeps,
  TaskNode,
  TaskQueryResult,
  instanceFor,
  isFinalState,
  taskConclusion,
  taskUrl,
  withReadableError,
} from '../client';
import { TASK_BY_ID } from './generatorRun';

const TASKS_FOR_NODE = `
  query ($node: [String], $branch: String) {
    InfrahubTask(related_node__ids: $node, branch: $branch) {
      edges { node { id title state conclusion workflow } }
    }
  }
`;

/**
 * Infrahub names a generator run's flow `generator-run`, with the title
 * `Run generator <definition name>` (Infrahub generators/tasks.py).
 */
export function isRunOf(task: TaskNode, generator: string): boolean {
  return (
    task.workflow === 'generator-run' && task.title === `Run generator ${generator}`
  );
}

/**
 * avd:generator:await-trigger -- waits for the generator run that a trigger
 * starts for a node, and fails when none starts.
 */
export function createGeneratorAwaitTriggerAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'avd:generator:await-trigger',
    description:
      'Waits for the run of a generator that a trigger starts for a node, and fails when no run starts.',
    supportsDryRun: true,
    schema: {
      input: {
        branch: z => z.string().describe('The branch the node was created on'),
        node: z => z.string().describe('The node ID the trigger fired for'),
        generator: z =>
          z.string().describe('The expected CoreGeneratorDefinition name'),
        appearTimeout: z =>
          z
            .number()
            .int()
            .positive()
            .optional()
            .describe('Longest wait in seconds for the run to start (default 120)'),
        timeout: z =>
          z
            .number()
            .int()
            .positive()
            .optional()
            .describe('Longest wait in seconds for the run to finish (default 900)'),
        pollInterval: z =>
          z
            .number()
            .int()
            .positive()
            .optional()
            .describe('Seconds between task reads (default 5)'),
        continueOnFailure: z =>
          z
            .boolean()
            .optional()
            .describe('Return the conclusion instead of failing the step'),
        instance: z =>
          z.string().optional().describe('The Infrahub instance name'),
      },
      output: {
        taskId: z => z.string().describe('The Infrahub task ID'),
        state: z => z.string().describe('The final task state, lower case'),
        conclusion: z =>
          z.string().describe('success, failure, or unknown on timeout'),
        taskUrl: z =>
          z.string().describe('The task in the Infrahub web interface'),
        summary: z =>
          z.string().describe('One sentence that states the result'),
      },
    },
    async handler(ctx) {
      const {
        branch,
        node,
        generator,
        appearTimeout = 120,
        timeout = 900,
        pollInterval = 5,
        continueOnFailure = false,
      } = ctx.input;

      if (ctx.isDryRun) {
        ctx.logger.info(`Dry run: did not wait for ${generator} on branch ${branch}`);
        ctx.output('taskId', 'dry-run');
        ctx.output('state', 'completed');
        ctx.output('conclusion', 'success');
        ctx.output('taskUrl', '');
        ctx.output('summary', `${generator}: dry run, not awaited.`);
        return;
      }

      const config = instanceFor(deps, ctx.input.instance);
      const read = (query: string, variables: Record<string, unknown>) =>
        withReadableError(
          ctx.logger,
          `Could not read the tasks of ${generator}.`,
          () => deps.request<TaskQueryResult>({ config, query, variables, branch }),
        );

      // Wait for the run to appear.
      const appearBy = deps.now() + appearTimeout * 1000;
      let task: TaskNode | undefined;
      for (;;) {
        const result = await read(TASKS_FOR_NODE, { node: [node], branch });
        task = result.InfrahubTask.edges
          .map(edge => edge.node)
          .find(candidate => isRunOf(candidate, generator));
        if (task) {
          break;
        }
        if (deps.now() >= appearBy) {
          const summary = `${generator} did not start within ${appearTimeout} seconds; its result is unknown.`;
          if (!continueOnFailure) {
            throw new Error(summary);
          }
          ctx.logger.warn(summary);
          ctx.output('taskId', '');
          ctx.output('taskUrl', '');
          ctx.output('state', 'unknown');
          ctx.output('conclusion', 'unknown');
          ctx.output('summary', summary);
          return;
        }
        await deps.sleep(pollInterval * 1000);
      }

      const taskId = task.id;
      const link = taskUrl(config, taskId);
      ctx.output('taskId', taskId);
      ctx.output('taskUrl', link);
      ctx.logger.info(`${generator} started on branch ${branch}: ${link}`);

      // Wait for it to finish.
      const finishBy = deps.now() + timeout * 1000;
      for (;;) {
        if (isFinalState(task?.state)) {
          const conclusion = taskConclusion(task!);
          const state = (task!.state ?? '').toLowerCase();
          ctx.output('state', state);
          ctx.output('conclusion', conclusion);
          const summary =
            conclusion === 'success'
              ? `${generator} finished successfully.`
              : `${generator} failed (${state}). See ${link}.`;
          ctx.output('summary', summary);
          if (conclusion === 'failure' && !continueOnFailure) {
            throw new Error(summary);
          }
          (conclusion === 'success' ? ctx.logger.info : ctx.logger.warn).call(
            ctx.logger,
            summary,
          );
          return;
        }
        if (deps.now() >= finishBy) {
          const summary = `${generator} did not finish within ${timeout} seconds; its result is unknown. See ${link}.`;
          ctx.output('state', (task?.state ?? 'unknown').toLowerCase());
          ctx.output('conclusion', 'unknown');
          ctx.output('summary', summary);
          if (!continueOnFailure) {
            throw new Error(summary);
          }
          ctx.logger.warn(summary);
          return;
        }
        await deps.sleep(pollInterval * 1000);
        const result = await read(TASK_BY_ID, { ids: [taskId] });
        task = result.InfrahubTask.edges[0]?.node ?? task;
      }
    },
  });
}
