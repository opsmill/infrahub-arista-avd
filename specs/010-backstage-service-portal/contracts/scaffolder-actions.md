# Contract: custom scaffolder actions

These actions are provided by the backend module `@internal/backstage-plugin-scaffolder-backend-module-avd`
(`portal/plugins/scaffolder-backend-module-avd`). They send their requests with the Infrahub client from
`@opsmill/backstage-plugin-infrahub-node@0.2.1` (`infrahub.address`, `infrahub.token`). Background:
[research R6 to R8](../research.md), and [research R18](../research.md#r18-plugin-release-021) for the changes
that came with plugin release 0.2.1.

The module registers four actions: `avd:preflight:check`, `avd:generator:run`, `avd:generator:await-trigger`
and `avd:nodes:labels`. The templates also use plugin actions; [templates.md](./templates.md) lists them.

The rules below apply to every action:

- **`instance`.** Every action takes an optional `instance` input with the same meaning as in the
  infrahub-backstage actions. The default is the default instance.
- **Dry runs.** Every action supports dry runs. It logs what it would do, returns placeholder outputs, and
  sends no request that changes data.
- **Errors.** Every error message is one plain sentence that names the step's subject, such as the generator
  or the branch. It does not contain raw GraphQL errors. Those go to the step log.
- **Requests.** Every request goes through the infrahub-backstage client, which has a 60-second limit per
  request. No request waits for a long operation: generator runs are submitted without waiting, and their
  tasks are polled.

## `avd:preflight:check`

Checks the branch and the CIDR values before anything is written. Names that must not exist yet are not
checked here: the templates check them with `infrahub:node:assertabsent` steps placed before this one.

| Input | Type | Required | Meaning |
|---|---|---|---|
| `branch` | string | yes | Branch the run will create |
| `reuseBranch` | boolean | no, default `false` | When `true`, an existing branch is not a conflict |
| `cidr` | array of strings | no | Values that must be IPv4 interface addresses in CIDR notation |

**Behaviour:**

1. Checks the branch name rules from [data-model.md](../data-model.md#branch-name).
2. Parses each value in `cidr`.
3. When the branch name is valid and the run is not a dry run, reads `Branch(name:)` on the default branch.
   Unless `reuseBranch` is `true`, an existing branch is a problem. A dry run does not read the branch.

| Output | Type | Meaning |
|---|---|---|
| `branchExists` | boolean | Whether the branch already existed |

**Fails** when any check fails. The message lists every problem it found, for example:
`Cannot create the request: branch "add-tenant-blue" already exists; choose another name, or tick "Reuse the branch if it exists".`

## `avd:generator:run`

Runs one generator definition and waits for it to finish.

| Input | Type | Required | Meaning |
|---|---|---|---|
| `branch` | string | yes | Branch to run on |
| `generator` | string | yes | `CoreGeneratorDefinition` name, for example `generate-avd-device-hostvar` |
| `nodes` | array of node IDs | no | Target nodes. When empty or missing, the action sends an empty list, and the generator runs for its whole target group. Infrahub 1.12.5 refuses `null` here |
| `timeout` | integer, seconds | no, default `900` | Longest wait for the task to finish |
| `pollInterval` | integer, seconds | no, default `5` | Time between task reads |
| `continueOnFailure` | boolean | no, default `false` | When `true`, the action returns the conclusion instead of failing |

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
| `summary` | string | One sentence that states the result, for the template's output text |

**Fails when:**

- the definition does not exist;
- the task concludes with `failure`;
- `timeout` passes, with the message `generate-… did not finish within 900 seconds; its result is unknown.`

With `continueOnFailure: true`, the action still fails when it cannot start the generator or read its task.
For a failed task or a timeout it returns the conclusion and the `summary`, so a later step can
still open the proposed change (User Story 1, scenario 3). Every template sets `continueOnFailure: true`.

The plugin action `infrahub:generators:await` can run a definition by name since version 0.2.0, but it fails
the step when a generator fails, so the templates do not use it
([research R18](../research.md#r18-plugin-release-021)).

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

## `avd:nodes:labels`

Added during implementation. Template expressions cannot join a list of nested values into one line, so
this action gives a template the names of the nodes chosen in a multi-select picker, for descriptions. Since
plugin release 0.2.1, only Create Tenant uses it, for the fabrics field: a single-node picker stores its
label with `storeLabel: true`, but a multi-select picker stores only node IDs.

| Input | Type | Required | Meaning |
|---|---|---|---|
| `kind` | string | yes | Infrahub kind, for example `NetworkFabric` |
| `nodes` | string, array of strings, or array of `{ id }` | yes | The chosen nodes, as the picker stores them |
| `atLeast` | integer | no | Fail unless at least this many nodes are chosen |
| `what` | string | no | What the nodes are, for the message, for example `fabric` |

**Behaviour:** reads `<kind>(ids: [...]) { display_label }` on the default branch. In a dry run, and when no
node is chosen, it sends nothing and returns the IDs.

| Output | Type | Meaning |
|---|---|---|
| `labels` | string | The display labels in the order chosen, joined with `, ` |

**Fails** with `Choose at least 1 fabric.` when fewer nodes than `atLeast` are chosen.

## Removed actions

`avd:proposedchange:open` opened a proposed change from the source branch with plugin version 0.1.0, whose
`infrahub:proposedchange:create` sent its mutation to the default branch. It was removed on 2026-12-15. The
templates now use `infrahub:proposedchange:create`, which sends the mutation to the source branch since
version 0.2.0 ([research R18](../research.md#r18-plugin-release-021)).
