---
name: arch-map
description: 'Draw or refresh Mermaid architecture maps, one mode a run: `components` maps services’ inputs, handlers, external calls and the system view; `code` maps libraries’ and tools’ code paths, e.g. codegen. One `ARCHITECTURE.md` per package plus the root, or where `COPS_ARCHITECTURE_PATH` says. Use for “map this repo,” “architecture diagram,” or “refresh the architecture map.”'
---

# Map a repository

The map is Mermaid in Markdown, so it diffs and reviews like code. `pr-oracle` builds it in `arch-map` mode ([arch-map.md](../../references/pr-oracle/modes/arch-map.md)) and returns it; this skill decides where it goes and writes it.

Each package gets its own map file, and the root map holds the `System` view and an index of the package maps. A repository that is one package has only the root map.

## Arguments

`/cops:arch-map [components | code] [<package path> …]`, or `/cops:arch-map components --path <pattern> [<package path> …]`

- **A mode** → one kind of diagram this run, never both: `components` for what is deployed or serves requests (an API, a Lambda, a worker), with one node per HTTP endpoint (method and full path), and the `System` view; `code` for libraries and tools (a code generator, a CLI). Packages of the other kind are left out.
- **No mode** → ask, as one question: `Map components (services and the system view) or code (libraries and tools)?` Never pick one yourself.
- **Package paths** → map only those, as `packages:`. None → `packages: all`. Other packages' maps stay as they are.
- **`.`** → the root map alone: `components` redraws `System` from the package maps already written and rebuilds the index, remapping no package; `code` only rebuilds the index, with no oracle call.
- **`--path <pattern>`** → a filtered map: one endpoint (`"POST /pets/:id/adopt"`), every method on an exact path (`/pets/:id/adopt`), or every endpoint under a prefix (`/pets`), with each module it passes through, written next to its code. It works with `components` only: with `code`, or with `.`, say it doesn't apply and stop. Package paths narrow where to look.

Every map file says how to regenerate it, on a `Regenerate:` line under its heading.

## 1. Gate

```bash
git rev-parse --show-toplevel
git remote get-url origin
gh api repos/<owner>/<repo> --jq .default_branch
```

No checkout → stop: the map is drawn from the repository's files. Pick the store from the `arch-store:` input, else the session-start `COPS architecture map:` line, else `local:./ARCHITECTURE.md`:

- **`local:<file>`** → `map-base:` is the checkout root and `map-file:` is the file's path relative to it (`ARCHITECTURE.md`, `docs/arch.md`). Mapped at `HEAD`, so it describes the branch it's committed on.
- **`global:<folder>`** → `map-base:` is `<folder>/<owner>/<repo>`, with owner and repo from the `origin` remote, and `map-file:` is `ARCHITECTURE.md`. Mapped at `origin/<default branch>` after `git fetch origin <default branch> --quiet`, so it describes the default branch, whatever is checked out.

The root map is `<map-base>/<map-file>`, and each package's is `<map-base>/<package path>/<map-file>`.

## 2. Build

Call `cops:pr-oracle` (Cursor: the `pr-oracle` subagent) in `arch-map` mode on the `standard` tier (`CONVENTIONS-orchestration.md` → "Consulting the `pr-oracle` agent"). Pass owner/repo, the checkout path, `ref:`, `mode:`, `packages:`, `path:` (the `--path` pattern, when given), `map-base:`, `map-file:`, `memory-root:`, `cops-username:` and `writing-style:`.

`not checked out` or a failed call → stop and say so; nothing is written. With `path:`, so do:

- `no match: <pattern>` → say no endpoint matches `<pattern>`.
- `same file: <path> — <packages>` → say those packages' maps would share that file; one package path at a time picks one.

## 3. Write

With `--path`, follow "Writing a filtered map" instead of the next two paragraphs.

The oracle returns one block per `file:` line. Write each to its map file; leave every other package's map alone.

In a workspace, the root map's block is `## Architecture map`, then ``Regenerate: `/cops:arch-map components .` (System and index), or `/cops:arch-map <components | code>` (every map)``, then the `System` section the oracle returned, or the one already there, then a `### Packages` section you build: list every `<map-base>/<package path>/<map-file>` holding `<!-- cops:arch-map:start -->`, one bullet each, sorted by path: a link labelled with the package path to its map, relative to the root map, then ` — <components | code>` from its heading.

A file whose new text is the same as its current text → don't write it. Every file the same → report `architecture map current`.

- **`local:`** → in each file, replace everything from `<!-- cops:arch-map:start -->` to `<!-- cops:arch-map:end -->`, or, with no markers, append the block as the file's last section, or create the file. Leave every other line alone. Don't commit unless the user asks; `refresh.md` says when a PR flow commits.
- **`global:`** → write each block as the whole file, creating its folders. They sit outside the repository; COPS never commits them.

### Writing a filtered map

Each `file:` line is the map's own path: write it to `<map-base>/<file>`. Leave the root map, its index and every package map alone.

Check every target before writing any. One that already holds a different map → stop, say which file and which map it holds, and write nothing. A map is different when the path is the root map's or a package map's, written yet or not, or when the file holds `<!-- cops:arch-map:start -->` and its `Regenerate:` line isn't the new block's.

## 4. Report

The files written, or `architecture map current`, then the oracle's summary lines unchanged: `built-from:` and one line per package, mapped, folded or left out. With `--path`, each map's file is named by its path. For a `local:` map, also say the files are uncommitted. Don't paste the diagrams back. End with the handoffs list (`CONVENTIONS-orchestration.md` → "Handoffs in the final report"), labelled `arch-map`.

## Kept current by the PR flow

`cops:pr-start` refreshes a stale `global:` map on its own, and `cops:pr-wrap-up` updates a stale `local:` map in the PR that made it stale, and offers a map for an endpoint or API the PR adds or edits that has none. The rules are in [refresh.md](refresh.md).
