import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { ActionDeps, instanceFor, withReadableError } from '../client';

// Sent to the source branch, not to the default branch: on the default branch
// Infrahub requires edit_default_branch, which the portal's account must not
// hold (FR-022).
const CREATE = `
  mutation ($name: String!, $source: String!, $destination: String!, $description: String!) {
    CoreProposedChangeCreate(
      data: {
        name: { value: $name }
        source_branch: { value: $source }
        destination_branch: { value: $destination }
        description: { value: $description }
      }
    ) {
      ok
      object { id }
    }
  }
`;

/**
 * avd:proposedchange:open -- opens a proposed change from the source branch to
 * the default branch, and returns links a visitor can open.
 */
export function createProposedChangeOpenAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'avd:proposedchange:open',
    description:
      'Opens a proposed change from a branch to the default branch, without any permission on the default branch.',
    supportsDryRun: true,
    schema: {
      input: {
        sourceBranch: z => z.string().describe('The branch with the changes'),
        name: z => z.string().describe('The proposed change name'),
        description: z =>
          z.string().describe('The description; it names the requester'),
        instance: z =>
          z.string().optional().describe('The Infrahub instance name'),
      },
      output: {
        id: z => z.string().describe('The proposed change ID'),
        url: z =>
          z.string().describe('The proposed change in the Infrahub web interface'),
        infrahubUrl: z =>
          z.string().describe('The Infrahub web interface base URL, for other links'),
      },
    },
    async handler(ctx) {
      const { sourceBranch, name, description } = ctx.input;

      if (ctx.isDryRun) {
        ctx.logger.info(`Dry run: no proposed change was opened from ${sourceBranch}`);
        ctx.output('id', 'dry-run');
        ctx.output('url', '');
        ctx.output('infrahubUrl', '');
        return;
      }

      const config = instanceFor(deps, ctx.input.instance);
      const result = await withReadableError(
        ctx.logger,
        `Infrahub refused to open a proposed change from branch "${sourceBranch}".`,
        () =>
          deps.request<{
            CoreProposedChangeCreate: { ok: boolean; object: { id: string } };
          }>({
            config,
            query: CREATE,
            variables: {
              name,
              source: sourceBranch,
              destination: config.defaultBranch,
              description,
            },
            branch: sourceBranch,
          }),
      );
      const id = result.CoreProposedChangeCreate.object.id;
      const url = `${config.externalAddress}/proposed-changes/${id}`;
      ctx.logger.info(`Opened proposed change ${url}`);
      ctx.output('id', id);
      ctx.output('url', url);
      ctx.output('infrahubUrl', config.externalAddress);
    },
  });
}
