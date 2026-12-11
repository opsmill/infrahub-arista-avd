import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  branchNameProblem,
  cidrProblem,
} from '@internal/backstage-plugin-avd-common';
import {
  ActionDeps,
  assertGraphqlName,
  instanceFor,
  withReadableError,
} from '../client';

/** One "this must not exist yet" check. */
export type ExistenceCheck = {
  /** Infrahub kind, such as `EvpnTenant`. */
  kind: string;
  /** GraphQL filter arguments, such as `{ name__value: "blue" }`. */
  filters: Record<string, string | number | boolean | string[]>;
  /** What the requester entered, such as `tenant "blue"`. */
  label: string;
};

const BRANCH_QUERY = `
  query ($name: String!) {
    Branch(name: $name) { name }
  }
`;

/**
 * The filter arguments as GraphQL literals. Values come from the form, so
 * each one is encoded as JSON, which is also valid GraphQL for strings,
 * numbers, booleans and lists of strings; names are checked separately.
 */
function filterArguments(filters: ExistenceCheck['filters']): string {
  return Object.entries(filters)
    .map(([name, value]) => {
      assertGraphqlName(name, 'Filter');
      return `${name}: ${JSON.stringify(value)}`;
    })
    .join(', ');
}

export function existenceQuery(check: ExistenceCheck): string {
  assertGraphqlName(check.kind, 'Kind');
  return `query { ${check.kind}(${filterArguments(check.filters)}) { count } }`;
}

/**
 * avd:preflight:check -- rejects a request before anything is written:
 * branch name rules, an existing branch, names that already exist on the
 * default branch, and gateways that are not IPv4 interface addresses.
 */
export function createPreflightCheckAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'avd:preflight:check',
    description:
      'Checks that a request can be written: branch name, existing branch, existing names and CIDR values. Writes nothing.',
    supportsDryRun: true,
    schema: {
      input: {
        branch: z => z.string().describe('The branch the run will create'),
        reuseBranch: z =>
          z
            .boolean()
            .optional()
            .describe('When true, an existing branch is not a conflict'),
        checks: z =>
          z
            .array(
              z.object({
                kind: z.string(),
                filters: z.record(
                  z.union([
                    z.string(),
                    z.number(),
                    z.boolean(),
                    z.array(z.string()),
                  ]),
                ),
                label: z.string(),
              }),
            )
            .optional()
            .describe('Nodes that must not exist yet on the default branch'),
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
      const { branch, reuseBranch = false, checks = [], cidr = [] } = ctx.input;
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
      // Refuse unusable kinds and filters before anything is sent.
      const queries = checks.map(check => ({
        check,
        query: existenceQuery(check),
      }));

      let branchExists = false;
      if (ctx.isDryRun) {
        ctx.logger.info(
          'Dry run: the branch and the existing names were not looked up in Infrahub',
        );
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
        for (const { check, query } of queries) {
          const result = await withReadableError(
            ctx.logger,
            `Could not check whether ${check.label} already exists.`,
            () =>
              deps.request<Record<string, { count: number }>>({
                config,
                query,
                branch: config.defaultBranch,
              }),
          );
          if ((result[check.kind]?.count ?? 0) > 0) {
            problems.push(`${check.label} already exists`);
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
