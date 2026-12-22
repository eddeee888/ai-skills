# Mode: `arch-map` with `path:`, the filtered map

Map one HTTP endpoint, or every endpoint under a prefix, down to each module it passes through inside its deployed component. Follow [arch-map.md](arch-map.md) for everything this file doesn't change: reading at `ref`, IDs, quoting, edge verbs, callers and the `%%` lines. Where the two differ, this file wins.

Input: `mode: components` and `path: <pattern>`, with `packages:` naming where to look. A library in `packages:` stands for the packages that embed it. For a check, `path:` names map files instead ("Check").

Return only filtered maps: never the root map, `System`, or a package map.

## Match

The pattern is `<path>`, or `<METHOD> <path>`. Compare it with each endpoint's full registered path (mount prefix plus route path), parameters as registered (`:id`), ignoring case and a trailing slash only where the router does. Match whole segments: `/pets` never matches `/petstore`. In each package, take the first that applies:

- **A method and path** → that one endpoint. A route registered for any method matches every method, and stays `ANY <path>`.
- **A path with endpoints below it** → a group: those endpoints, plus any on the path itself.
- **A path with none below it** → an exact path: every method registered on it.

No endpoint matches in any package → return exactly `no match: <pattern>` and nothing else.

## Where it goes

One map per package with a match, beside one code file:

- **A method and path, or an exact path whose methods share one handler file** → the handler file.
- **An exact path whose methods live in several handler files** → the router file.
- **A group** → the router file.

The router file is the one router file mounted at exactly the pattern. None, or several → the file furthest down the mount chain that every matched endpoint is registered through: `/pets/:id` gives the `/pets` router, and `/api`, when the server file mounts `/api/pets` and `/api/owners` itself, gives the server file.

Name the map after that file, in its folder: `adoptPet.ts` → `adoptPet.ARCHITECTURE.md`, `index.*` → `ARCHITECTURE.md`, whatever `map-file:` is. Its `file:` line is the path relative to the checkout root, which is also its path under `map-base:`. Two packages' maps on one path → return exactly `same file: <path> — <package path>, <package path>` and nothing else.

## Diagram

At most three subgraphs: Callers, the package, External. No Inputs, and no subgraph for a mount prefix. Leave out an empty one. The package's nodes, endpoints and modules together, are sorted by ID.

- **Endpoints**: one node each, with the ID and label its package map gives it. `at:` names its handler file.
- **Modules**: one node per source file, of the package or a library it embeds, whose code runs when a matched endpoint is called: middleware (app, router and route level), services, gateways, clients, repositories, helpers. Draw a module several endpoints share once. Follow the functions actually called, not everything the file exports. The router, the server file, files holding only types or constants, re-export files and third-party code get no node; calls made by code inline in a router or server file start at the endpoint.
- **Module names**: the file name (the folder's for `index.*`) split into lower-case words, plus the folder's name in the singular when that leaves one word: `clients/authClient.ts` → `auth client`, `middleware/permissions.ts` → `permissions middleware`. The ID is the label in `snake_case`, e.g. `auth_client["auth client"]`, with `_module` added when another node or subgraph has that ID. Two modules with one label → put the parent folder's name first in both. `at:` names the file.
- **External**: stop where a call leaves the package. Datastores, one node per table, collection or bucket the code names; queues and topics; external APIs; and this repository's other deployables. Draw nothing beyond them: no worker or listener behind a queue. An external API the repository names only by a variable or client is that name plus `service`: `AUTH_URL` → `Auth service`.
- **Callers**: only services that call a matched endpoint directly, with one edge per endpoint, never one to a subgraph.

Edges start at the file that makes the call: the endpoint to each middleware that runs for it and each module its handler calls, a module to the modules it calls, and the module holding the client to the External node. Edges between endpoints and modules are solid with no label. Edges to External take their verb from what the matched endpoints use, not everything the module can do, and never a count.

`sources:` lists files singly, never globs: each matched endpoint's handler file, each file registering a matched route, each file that mounts a router or registers middleware on the way to one (the server file included), the router file the map sits beside, and every module drawn.

## Block

As in "The map files", with the heading `## Architecture map — components` and the pattern exactly as passed:

```markdown
Regenerate: `/cops:arch-map components --path "<pattern>"`
```

`packages:` other than `all` → append those paths after the pattern, as passed and space-separated, inside the backticks: `--path "/pets" packages/api-a`.

## Check

With `check:`, `path:` names one or more filtered map files, relative to `map-base:`. For each, read the map and `git diff <range> -- <its sources>`, and build nothing. Return one line per map: `- <file> — changed | unchanged`. A map is `changed` when the hunks add, remove or rename something it shows or should: a matched endpoint, a module, a call between them, an outside call or its verb, or a caller. Can't tell → `changed`.

## Output

```text
built-from: <short sha> (<ref>)
- <package path> — components --path "<pattern>", <n> nodes
```

Then, per map, sorted by path, a `file: <path>` line and its block in a fenced `markdown` block.
