import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  ActionDeps,
  TaskQueryResult,
  instanceFor,
  isFinalState,
  taskConclusion,
  taskUrl,
  withReadableError,
} from '../client';

const DEFINITION = `
  query ($name: String!) {
    CoreGeneratorDefinition(name__value: $name) {
      edges { node { id } }
    }
  }
`;

// Submitted without waiting: a blocking run would outlive the client's
// 60-second request limit. The returned task finishes after every member run.
const RUN = `
  mutation ($id: String!, $nodes: [String!]) {
    CoreGeneratorDefinitionRun(
      data: { id: $id, nodes: $nodes }
      wait_until_completion: false
    ) {
      ok
      task { id }
    }
  }
`;

export const TASK_BY_ID = `
  query ($ids: [String]) {
    InfrahubTask(ids: $ids) {
      edges { node { id title state conclusion workflow } }
    }
  }
`;

/**
 * avd:generator:run -- runs one generator definition by name, for its whole
 * target group or for the given nodes, and waits for the real result.
 */
export function createGeneratorRunAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'avd:generator:run',
    description:
      'Runs a generator definition by name on a branch and waits until its task finishes.',
    supportsDryRun: true,
    schema: {
      input: {
        branch: z => z.string().describe('The branch to run on'),
        generator: z =>
          z.string().describe('The CoreGeneratorDefinition name'),
        nodes: z =>
          z
            .array(z.string())
            .optional()
            .describe('Target node IDs; empty runs the whole target group'),
        timeout: z =>
          z
            .number()
            .int()
            .positive()
            .optional()
            .describe('Longest wait in seconds for the task to finish (default 900)'),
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
        generator,
        nodes,
        timeout = 900,
        pollInterval = 5,
        continueOnFailure = false,
      } = ctx.input;

      if (ctx.isDryRun) {
        ctx.logger.info(`Dry run: ${generator} was not run on branch ${branch}`);
        ctx.output('taskId', 'dry-run');
        ctx.output('state', 'completed');
        ctx.output('conclusion', 'success');
        ctx.output('taskUrl', '');
        ctx.output('summary', `${generator}: dry run, not started.`);
        return;
      }

      const config = instanceFor(deps, ctx.input.instance);
      const found = await withReadableError(
        ctx.logger,
        `Could not read generator definition "${generator}".`,
        () =>
          deps.request<{
            CoreGeneratorDefinition: { edges: { node: { id: string } }[] };
          }>({ config, query: DEFINITION, variables: { name: generator }, branch }),
      );
      const definition = found.CoreGeneratorDefinition.edges[0]?.node;
      if (!definition) {
        throw new Error(`Generator definition "${generator}" does not exist.`);
      }

      const started = await withReadableError(
        ctx.logger,
        `Infrahub refused to start ${generator} on branch "${branch}".`,
        () =>
          deps.request<{
            CoreGeneratorDefinitionRun: { ok: boolean; task: { id: string } | null };
          }>({
            config,
            query: RUN,
            // An empty list runs every member of the target group; Infrahub
            // 1.12 refuses null here.
            variables: { id: definition.id, nodes: nodes ?? [] },
            branch,
          }),
      );
      const taskId = started.CoreGeneratorDefinitionRun.task?.id;
      if (!taskId) {
        throw new Error(`Infrahub started ${generator} but returned no task to follow.`);
      }
      const link = taskUrl(config, taskId);
      ctx.output('taskId', taskId);
      ctx.output('taskUrl', link);
      ctx.logger.info(`Started ${generator} on branch ${branch}: ${link}`);

      const deadline = deps.now() + timeout * 1000;
      for (;;) {
        const result = await withReadableError(
          ctx.logger,
          `Could not read the task of ${generator}.`,
          () =>
            deps.request<TaskQueryResult>({
              config,
              query: TASK_BY_ID,
              variables: { ids: [taskId] },
              branch,
            }),
        );
        const task = result.InfrahubTask.edges[0]?.node;
        if (task && isFinalState(task.state)) {
          const conclusion = taskConclusion(task);
          const state = (task.state ?? '').toLowerCase();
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
        if (deps.now() >= deadline) {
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
      }
    },
  });
}
