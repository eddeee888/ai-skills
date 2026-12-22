# Mode: `arch-map`

Build or refresh the architecture map: Mermaid diagrams of what each package takes in, what it calls, and how its code flows. `cops:arch-map` calls it, and so do `cops:pr-start` and `cops:pr-wrap-up` through `skills/arch-map/refresh.md`. It returns the map files; the caller writes them.

Input: `owner/repo`, checkout path, `ref:` (the commit to map), `mode:` (`components` or `code`), `packages:` (paths, or `all`), `map-base:` and `map-file:`. Or, for a check only: `check: <git range>`, `packages:`, `map-base:` and `map-file:` ("Check before a rebuild"). With `path:`, also read [arch-map-path.md](arch-map-path.md), whose rules win.

The root map is `<map-base>/<map-file>`; each package's map is `<map-base>/<package path>/<map-file>`. Read the ones that exist, and keep their IDs for everything that didn't change. A node these rules don't draw, such as a wildcard route or a group of handlers, is replaced, not kept.

## Read only at `ref`

Read the tree at `ref`, never the working tree: `git ls-tree -r --name-only <ref>`, `git show <ref>:<path>`, `git grep <pattern> <ref>`. No checkout → return exactly `not checked out` and nothing else.

Read only what the map needs, found by the role a file plays, never by known file or tool names: what declares the packages; what deploys or runs each package and wires its triggers, in whatever deploy or container config the repository uses; where requests, events or commands are registered; entry points; and the code that creates clients for anything outside the package, such as datastores, queues and HTTP APIs. Follow calls from each entry point as far as they go. Never guess a node; anything you can't place is left out.

Read in a few large calls: list the tree once, find each kind of registration, client or endpoint with one `git grep` across all packages, and pass many paths to one `git show`. Every call re-sends what was read, so the call count drives the cost. A batched search still covers each package's whole source and every form its framework offers (`all`, `route`, not only `get`), and follows helpers passed the server or router into their files.

An address from config, such as an environment variable, is followed to its value in deploy, proxy or container config. When it reaches a package of this repo, the edge goes to that package's endpoint or other input node, under its ID there (`app_spa --> server_post_graphql`). Only an address that leaves the repo is external; one you can't resolve is labelled with the variable's name, e.g. `{{"PAYMENTS_URL"}}`.

## One mode per call

Each call draws one kind of diagram, never both:

- **`components`** maps only packages that are deployed or serve requests: deploy or infrastructure config names it, it exports a handler a platform invokes, or it listens on a port. A library that runs inside them gets no diagram here: its handlers and clients are drawn inside each package that embeds it, and its I/O counts as theirs.
- **`code`** maps only libraries and tools: a CLI, a code generator, a build tool, a library. Deployed packages are left out.

`packages: .` → in a `components` call, return only the root map's `System`, redrawn from the existing package maps; read no other code. In a `code` call, return nothing.

`packages: all` covers every package: each one is mapped, folded, or named as left out with the reason (`deployed service: run components`), never skipped silently. A named package of the other kind is left out the same way.

## The two diagrams

Both are `flowchart LR`. Node IDs are stable `snake_case` from the names (`pets_api_create_pet`), never positional. Quote every label: `/`, `(` and `{` start Mermaid shapes.

The same architecture always gives the same text, so a refresh diff shows only what moved:

- One node or edge per line.
- Inside each subgraph, nodes sorted by ID, before any nested subgraph; HTTP endpoints sorted by path, then method, called packages' endpoints included. Subgraphs in the order below.
- Edges after the subgraphs, sorted by source ID, then target ID.
- No blank lines and no other comments than the `%%` lines in "The map document".

**`components`**: up to four subgraphs per package, left to right in the order of the data: `<package id>_callers["Callers"]`, `<package id>_inputs["Inputs"]`, `<package id>["<package name>"]` and `<package id>_external["External"]`.

- **Callers**: only a specific service the repository names as calling the package, such as an API, a Lambda, a worker or a pipeline, in deploy config, an auth allowlist, a webhook secret or docs: `third_party_ltd{{"3rdPartyLtd"}}`. Ingress and auth-source names (`gateway`, `public`, `unauthenticated`) are never callers. A caller allowed on every endpoint of a prefix group with two or more gets one edge to that group's subgraph; otherwise one edge per endpoint or input it reaches. A caller that is a package of this repo keeps the `{{"…"}}` shape here but uses that package's ID, and `System` draws it once, as the package. Never guessed; none named → no Callers subgraph.
- **Inputs**: queues and streams `pet_events_queue[("pet-events")]`, schedules `nightly_schedule[["nightly"]]`, other triggers by name. HTTP routes aren't inputs.
- **The package**: one node per HTTP endpoint, route and handler together, for every method and full path (mount prefix plus route path) it registers: `pets_api_get_pets_id["GET /pets/:id"]`, ID `<package id>_<method>_<path>`, `root` for the path `/`. Never a wildcard, a method list or a group of handlers; a route registered for any method is `ANY <path>`, and a registered catch-all path is written as registered. Its `at:` line names the handler file. Middleware gets no node: its external calls are drawn from every endpoint it guards. Endpoints sit in one nested subgraph per full mount prefix, `<package id>_<prefix id>`, labelled with the prefix and sorted by it: a `/pets` router mounted inside an `/api` router gives one `/api/pets` group, never groups inside groups; routes with no mount prefix sit in `<package id>_root["/"]`; a prefix named `callers`, `inputs`, `external` or `root` gets the ID `<package id>_prefix_<prefix id>`. Workers and other non-HTTP handlers are one node per handler or module, never single files.
- **External**: datastores `pets_table[("pets table")]`, external APIs `stripe_api{{"Stripe API"}}` (the name in sentence case; ID: that label in `snake_case`, nothing added), buckets, queues it publishes to, what outside the repository listens to those queues (from their subscription config), and the endpoints or other input nodes of other packages of this repo that it calls, each edge landing on the specific endpoint. Those nodes sit in one nested subgraph per called package, `<package id>_external_<called package id>`, labelled with the called package's name, after the other External nodes and sorted by that name; inside it, each node keeps its own label (`"POST /graphql"`), with no prefix subgraphs.

Anything more than one package uses has one ID in every diagram, named after the resource, not the caller: `postgres_db`, never `server_postgres`. A package of this repo reached as a call target keeps the ID its own diagram gives the endpoint or input it reaches. These IDs join the diagrams into the `System` view.

Edges follow the data, and an endpoint's start at its node. An edge with no label calls or triggers its target and gets a response: a request, an RPC, an API read. Every other edge takes a verb from this list, and no other word: `reads`, `writes`, or `reads, writes` for a datastore or bucket; `publishes` for pub/sub, always as a dotted edge, both from a publisher to its queue or topic and from the queue or topic to each listener (`like_lambda_handler -.->|"publishes"| like_events_topic`, `like_events_topic -.->|"publishes"| analytics_system`); `serves` for shipping code or assets. When many calls of one kind share an edge, the label counts them by kind, from one `git grep`, after the verb if there is one: `app_spa -->|"GraphQL: 122 queries, 98 mutations"| server_post_graphql`, `usage_ingest -.->|"publishes: 3 events"| kafka_usage_topic`.

**`code`**: entry → stages → artifacts. Entries are the `bin`, CLI command, `main` or config loader. Stages are exported functions in call order. Artifacts are what it writes, as `generated_ts[/"generated/*.ts"/]`. Plugin or extension points join with a dotted edge (`-.->`).

**`System`**: in a workspace with more than one package, every `components` call also returns the root map's `System` flowchart of what runs: one node per `components` package, mapped now or in an existing map, and every shared datastore, queue or bucket inside one `Data` subgraph, and every Caller and outside listener, with an edge for each call between them taken from the packages' External groups. Edges keep their verbs and counts. It needs no extra reads; its `sources:` joins theirs. A `code` call never returns it.

## The map files

Each file is one diagram in exactly this block, written as the file or a section of one. A package's map:

````markdown
<!-- cops:arch-map:start -->
## Architecture map — <components | code>

Regenerate: `/cops:arch-map <components | code> <package path>`

```mermaid
flowchart LR
  %% built-from: <full sha>
  %% sources: <glob>, <glob>, …
  %% at: <node id> <path>
  …
```
<!-- cops:arch-map:end -->
````

The root map of a workspace holds `### System` with its diagram, then `### Packages`, which the caller writes. A repository that is one package has only the root map, holding that package's diagram, and its `Regenerate:` line names no path: `/cops:arch-map <components | code>`.

Each diagram carries its own `%%` lines, first in its block:

- `built-from:` the commit it was last drawn at.
- `sources:` every file the package's diagram was drawn from, as globs: manifests, deploy and proxy config, entry points, handler folders, client modules, and the folders of libraries folded into it. `scout-repo` calls it stale when a later commit touches a match, so name the package's manifest and its source folder as `<source folder>/**`, or, with no source folder, its root-level source files singly, never `<package path>/**`, which holds the map itself; name a folded library's manifest and source the same way, and every other file outside the package singly. Leave out the workspace's root manifest and the files of packages it only calls. Sorted by path.
- `at:` one line per node that maps to one file or folder, sorted by ID. Leave out nodes that don't, and every Callers, Inputs and External node. In `System`, one line per package node, naming its folder.

A call returns only the files of the packages it was given, plus `System`.

## Check before a rebuild

With `check:`, read only `git diff <range> -- <the package's sources>` for each package in `packages:`, plus the package's map. Build nothing. A package is `changed` when its hunks add, remove or rename something the diagram shows or should: an entry point, a registration, an outside client, a package dependency, a call between nodes, the verb of an endpoint's outside call, the middleware guarding an endpoint, or a caller's allowed endpoints. Anything else, such as a change inside a handler's body that touches none of these, or one that only moves a call count, is `unchanged`; counts catch up when the package is next rebuilt. Can't tell → `changed`.

## Output

```text
built-from: <short sha> (<ref>)
- <package path> — <mode>, <n> nodes
- <package path> — folded into <package path>, … | left out: <reason>
```

Then, per file, a `file: <package path>` line, or `file: .` for the root map, and its block in a fenced `markdown` block, package paths in order and the root last. Then the usual suffixes.

For `check:`, return only one line per package: `- <package path> — changed | unchanged`, then the usual suffixes.
