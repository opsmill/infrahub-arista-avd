import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  branchNameProblem,
  cidrProblem,
} from '@internal/backstage-plugin-avd-common';
import { ActionDeps, instanceFor, withReadableError } from '../client';

const BRANCH_QUERY = `
  query ($name: String!) {
    Branch(name: $name) { name }
  }
`;

/**
 * avd:preflight:check -- rejects a request before anything is written:
 * branch name rules, an existing branch, and gateways that are not IPv4
 * interface addresses. Names that already exist are checked by
 * `infrahub:node:assertabsent` steps.
 */
export function createPreflightCheckAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'avd:preflight:check',
    description:
      'Checks that a request can be written: branch name, existing branch and CIDR values. Writes nothing.',
    supportsDryRun: true,
    schema: {
      input: {
        branch: z => z.string().describe('The branch the run will create'),
        reuseBranch: z =>
          z
            .boolean()
            .optional()
            .describe('When true, an existing branch is not a conflict'),
        cidr: z =>
          z
            .array(z.string())
            .optional()
            .describe('Values that must be IPv4 interface addresses in CIDR notation'),
        instance: z =>
          z.string().optional().describe('The Infrahub instance name'),
      },
      output: {
        branchExists: z =>
          z.boolean().describe('Whether the branch already existed'),
      },
    },
    async handler(ctx) {
      const { branch, reuseBranch = false, cidr = [] } = ctx.input;
      const problems: string[] = [];

      const nameProblem = branchNameProblem(branch);
      if (nameProblem) {
        problems.push(nameProblem);
      }
      for (const value of cidr) {
        const problem = cidrProblem(value);
        if (problem) {
          problems.push(problem);
        }
      }
      let branchExists = false;
      if (ctx.isDryRun) {
        ctx.logger.info('Dry run: the branch was not looked up in Infrahub');
      } else {
        const config = instanceFor(deps, ctx.input.instance);
        if (!nameProblem) {
          const found = await withReadableError(
            ctx.logger,
            `Could not check whether branch "${branch}" exists.`,
            () =>
              deps.request<{ Branch: { name: string }[] }>({
                config,
                query: BRANCH_QUERY,
                variables: { name: branch },
                branch: config.defaultBranch,
              }),
          );
          branchExists = found.Branch.length > 0;
          if (branchExists && !reuseBranch) {
            problems.push(
              `branch "${branch}" already exists; choose another name, or tick "Reuse the branch if it exists"`,
            );
          }
        }
      }

      if (problems.length > 0) {
        const listed = problems.map(problem => problem.replace(/\.$/, ''));
        throw new Error(`Cannot create the request: ${listed.join('; ')}.`);
      }
      ctx.logger.info(
        `Checks passed for branch "${branch}"${
          branchExists ? ' (the existing branch is reused)' : ''
        }`,
      );
      ctx.output('branchExists', branchExists);
    },
  });
}
