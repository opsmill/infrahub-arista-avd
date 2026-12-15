import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import {
  ActionDeps,
  assertGraphqlName,
  instanceFor,
  withReadableError,
} from '../client';

/** Node IDs as the pickers give them: one ID, a list of IDs, or a list of `{ id }`. */
export function idsOf(nodes: unknown): string[] {
  const list = Array.isArray(nodes) ? nodes : [nodes];
  return list
    .map(item =>
      typeof item === 'string'
        ? item
        : (item as { id?: unknown } | null)?.id,
    )
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
}

/**
 * avd:nodes:labels -- the display labels of chosen nodes, joined into one
 * line, so templates can name the requester's choices in descriptions. A
 * multi-select InfrahubNodePicker stores only `{ id }` items (`storeLabel`
 * applies to single-node pickers only), and template expressions cannot join
 * a list of nested values.
 */
export function createNodeLabelsAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'avd:nodes:labels',
    description:
      'Reads the display labels of nodes on the default branch and joins them, for descriptions. Writes nothing.',
    supportsDryRun: true,
    schema: {
      input: {
        kind: z => z.string().describe('The Infrahub kind, for example NetworkFabric'),
        nodes: z =>
          z
            .union([
              z.string(),
              z.array(z.union([z.string(), z.object({ id: z.string() })])),
            ])
            .describe('One node ID, a list of IDs, or a list of { id }'),
        atLeast: z =>
          z
            .number()
            .int()
            .nonnegative()
            .optional()
            .describe('Fail unless at least this many nodes are chosen'),
        what: z =>
          z.string().optional().describe('What the nodes are, for the message'),
        instance: z =>
          z.string().optional().describe('The Infrahub instance name'),
      },
      output: {
        labels: z => z.string().describe('The labels, joined with ", "'),
      },
    },
    async handler(ctx) {
      const { kind } = ctx.input;
      assertGraphqlName(kind, 'Kind');
      const ids = idsOf(ctx.input.nodes);
      const atLeast = ctx.input.atLeast ?? 0;
      if (ids.length < atLeast) {
        const what = ctx.input.what ?? kind;
        throw new Error(
          `Choose at least ${atLeast} ${what}${atLeast === 1 ? '' : 's'}.`,
        );
      }
      if (ctx.isDryRun || ids.length === 0) {
        ctx.output('labels', ids.join(', '));
        return;
      }
      const config = instanceFor(deps, ctx.input.instance);
      const data = await withReadableError(
        ctx.logger,
        `Could not read the names of the chosen ${kind} nodes.`,
        () =>
          deps.request<Record<string, { edges: { node: { id: string; display_label: string } }[] }>>({
            config,
            query: `query ($ids: [ID]) { ${kind}(ids: $ids) { edges { node { id display_label } } } }`,
            variables: { ids },
            branch: config.defaultBranch,
          }),
      );
      const labels = new Map(
        (data[kind]?.edges ?? []).map(edge => [edge.node.id, edge.node.display_label]),
      );
      ctx.output('labels', ids.map(id => labels.get(id) ?? id).join(', '));
    },
  });
}
