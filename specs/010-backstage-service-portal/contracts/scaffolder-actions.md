# Contract: custom scaffolder actions

These actions are provided by the backend module `@internal/backstage-plugin-scaffolder-backend-module-avd`
(`portal/plugins/scaffolder-backend-module-avd`). They send their requests with the Infrahub client from
`@opsmill/backstage-plugin-infrahub-node@0.1.0` (`infrahub.address`, `infrahub.token`). Background:
[research R6 to R8](../research.md).

The rules below apply to every action:

- **`instance`.** Every action takes an optional `instance` input with the same meaning as in the
  infrahub-backstage actions. The default is the default instance.
- **Dry runs.** Every action supports dry runs. It logs what it would do, returns placeholder outputs, and
  sends no request that changes data.
- **Errors.** Every error message is one plain sentence that names the step's subject: the generator, the
  branch, or the conflicting node. It does not contain raw GraphQL errors. Those go to the step log.
- **Requests.** Every request goes through the infrahub-backstage client, which has a 60-second limit per
  request. No request waits for a long operation: generator runs are submitted without waiting, and their
  tasks are polled.

## `avd:preflight:check`

Checks that the request can be written, before anything is written.

| Input | Type | Required | Meaning |
|---|---|---|---|
| `branch` | string | yes | Branch the run will create |
| `reuseBranch` | boolean | no, default `false` | When `true`, an existing branch is not a conflict |
| `checks` | array | yes | Each item: `kind` (Infrahub kind), `filters` (GraphQL filter arguments, for example `{ name__value: "blue" }`), `label` (what the requester entered, for example `tenant "blue"`) |
| `cidr` | array of strings | no | Values that must be IPv4 interface addresses in CIDR notation |

**Behaviour:**

1. Checks the branch name rules from [data-model.md](../data-model.md#branch-name).
2. Unless `reuseBranch` is `true`, checks that the branch does not exist.
3. For each item in `checks`, counts the nodes of `kind` that match `filters` on the default branch.
4. Parses each value in `cidr`.

| Output | Type | Meaning |
|---|---|---|
| `branchExists` | boolean | Whether the branch already existed |

**Fails** when any check fails. The message lists every conflict, for example:
`Cannot create the request: branch "add-tenant-blue" already exists; tenant "blue" already exists.`

## `avd:generator:run`

Runs one generator definition and waits for it to finish.

| Input | Type | Required | Meaning |
|---|---|---|---|
| `branch` | string | yes | Branch to run on |
| `generator` | string | yes | `CoreGeneratorDefinition` name, for example `generate-avd-device-hostvar` |
| `nodes` | array of node IDs | no | Target nodes. When empty or missing, the action sends an empty list, and the generator runs for its whole target group. Infrahub 1.12.5 refuses `null` here |
| `timeout` | integer, seconds | no, default `900` | Longest wait for the task to finish |
| `pollInterval` | integer, seconds | no, default `5` | Time between task reads |

**Behaviour:**

1. Reads the definition ID by name.
2. Sends `CoreGeneratorDefinitionRun(data: { id, nodes }, wait_until_completion: false)` to `branch`.
3. Reads `InfrahubTask(ids: [<task id>])` every `pollInterval` until the task state is final.

| Output | Type | Meaning |
|---|---|---|
| `taskId` | string | Infrahub task ID |
| `state` | string | Final task state, in lower case |
| `conclusion` | string | `success`, `failure`, or `unknown` on timeout |
| `taskUrl` | string | `<externalAddress>/tasks/<taskId>`, the task page in the Infrahub web interface (route checked in the Infrahub 1.12.5 router) |

**Fails when:**

- the definition does not exist;
- the task concludes with `failure`;
- `timeout` passes, with the message `generate-… did not finish within 900 seconds; its result is unknown.`

**Optional input `continueOnFailure`** (boolean, default `false`). When it is `true`, the action does not
fail. It returns the conclusion instead, so a later step can still open the proposed change (User Story 1,
scenario 3).

## `avd:generator:await-trigger`

Waits for a generator run that a trigger starts for a node.

| Input | Type | Required | Meaning |
|---|---|---|---|
| `branch` | string | yes | Branch the node was created on |
| `node` | string | yes | Node ID the trigger fired for |
| `generator` | string | yes | Expected generator, for example `generate-server-cabling` |
| `appearTimeout` | integer, seconds | no, default `120` | Longest wait for the task to appear |
| `timeout` | integer, seconds | no, default `900` | Longest wait for the task to finish |
| `pollInterval` | integer, seconds | no, default `5` | Time between task reads |
| `continueOnFailure` | boolean | no, default `false` | Same as for `avd:generator:run` |

**Behaviour:**

1. Reads `InfrahubTask(related_node__ids: [node], branch)` until a task appears with the workflow
   `generator-run` and the title `Run generator <generator>`, the names Infrahub gives a generator run.
2. Waits until that task's state is final.

**Outputs**: the same as for `avd:generator:run`.

**Fails when:**

- no matching task appears within `appearTimeout`, with the message
  `generate-server-cabling did not start within 120 seconds; its result is unknown.`. With
  `continueOnFailure`, the action returns the conclusion `unknown` and this message as `summary` instead;
- the task fails;
- `timeout` passes.

## `avd:proposedchange:open`

Opens a proposed change from the source branch to the default branch.

| Input | Type | Required | Meaning |
|---|---|---|---|
| `sourceBranch` | string | yes | Branch with the changes |
| `name` | string | yes | Proposed change name, for example `Add tenant: blue` |
| `description` | string | yes | Must name the requester (FR-007, FR-023) |

**Behaviour:** sends `CoreProposedChangeCreate` to `sourceBranch`, with `destination_branch` set to
`infrahub.defaultBranch` (default `main`).

| Output | Type | Meaning |
|---|---|---|
| `id` | string | Proposed change ID |
| `url` | string | `<externalAddress>/proposed-changes/<id>` |
| `infrahubUrl` | string | `infrahub.externalAddress`, so templates can build other links |

**Fails** when Infrahub refuses the mutation. The message names the branch.

## `avd:nodes:labels`

Added during implementation. The pickers store only node IDs, and template expressions cannot join a list of
nested values into one line, so this action gives templates the chosen nodes' names for descriptions.

| Input | Type | Required | Meaning |
|---|---|---|---|
| `kind` | string | yes | Infrahub kind, for example `NetworkFabric` |
| `nodes` | string, array of strings, or array of `{ id }` | yes | The chosen nodes, as the picker stores them |
| `atLeast` | integer | no | Fail unless at least this many nodes are chosen |
| `what` | string | no | What the nodes are, for the message, for example `fabric` |

**Behaviour:** reads `<kind>(ids: [...]) { display_label }` on the default branch. Sends nothing in a dry run.

| Output | Type | Meaning |
|---|---|---|
| `labels` | string | The display labels in the order chosen, joined with `, ` |

**Fails** with `Choose at least 1 fabric.` when fewer nodes than `atLeast` are chosen.
