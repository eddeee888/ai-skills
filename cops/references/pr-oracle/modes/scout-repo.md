# Mode: `scout-repo`

Read `../../../CONVENTIONS.md`, especially “Defaults and contracts” and its index. Read only the indexed `CONVENTIONS-*` sections needed to identify defaults that repository or memory rules override.

Input: the repository as `owner/repo`, whether it is checked out locally, the selected GitHub route, and `arch-store:` (`local:<file> | global:<folder>`, absolute). Callers may target a repository that isn't checked out.

Return the repository's working setup exactly in this shape:

```text
default-branch: <name>
package-manager: <npm | pnpm | yarn | bun | …, or n/a>
monorepo: no | yes — <how packages are declared: workspace tool, or top-level plugin/package directories>; packages: <name> → <path>, …
tests: <runner>; one package: <command>; one file/test: <command>; tests live: <colocated | __tests__/ | test/ | …>
changesets: no | yes — <config path>; bump style: <what existing entries use>
pr-template: none | <path> — headers: <list>
issue-templates: none | <path> — bug template: <file>; required fields: <list>
contributing: none | <path> — <rules that bind a PR or an issue: commit style, sign-off/DCO, required checks, issue etiquette, …>
guides: none | <task, as the index words it> → <guide path>, …   e.g. add a plugin config option → agents/config-options.md
evidence: none | <kind> → <tool> (<command>), …; serve → <command>; deploy → <command>, …   e.g. ui → storybook (pnpm storybook:build); api → openapi (openapi.yaml); serve → pnpm dev; deploy → pnpm sst deploy --stage staging
overrides: none | <shared-convention default section> → <what to do instead> (<repo CLAUDE.md | repo CONTRIBUTING | team | you>), …
architecture: none | <local | global> <path> — <current | stale: <package path | filtered map file> (<changed source files, up to 3>), … | unchecked>
```

Keep it terse: one short line per field, paths instead of quoted contents, and nothing the caller's shared conventions already cover except differences on `overrides:`. A skill reads this to decide, not to learn the repository.

Given `profile:`, return it with `overrides:` rebuilt from current memory and `architecture:` checked again, and read nothing else for it. Otherwise build it fresh. Never write it anywhere. Read files locally, or through the file read in `../github-access.md` when the repository is not checked out. Read only what each field needs: root `package.json` and workspace configuration, or marketplace/plugin manifests; `.changeset/config.json` and one or two recent entries; the PR template; the `.github/ISSUE_TEMPLATE/` listing and one bug template, or `.github/ISSUE_TEMPLATE.md`; `CONTRIBUTING.md`; repository `CLAUDE.md` and `AGENTS.md`; and, for `evidence:`, the root listing and the config it names. Use `none` or `n/a` rather than guessing. Skip `tests` for a repository that is not checked out.

`evidence:` names what the repository already has to show a change before and after, by kind (`ui`, `api`, `cli`, `architecture`), from its scripts and config, whatever tools they are. `serve →` is the command that starts the app or API locally, from `package.json` scripts or `Makefile` targets (`dev`, `start`, `serve`, `run`), so a capture can reach it locally. `deploy →` entries are the repository's own commands for a shared environment, from `package.json` scripts, `Makefile`, IaC config (CDK, SST, Serverless, Terraform) and `workflow_dispatch` workflows; a user runs them, never the agent. List only tooling and commands found, never guessed; `none` when there are none. A `none` here never drops a scenario: capture falls back to what the environment has. Never capture anything (`CONVENTIONS-evidence.md` → "Evidence scenarios").

`guides:` lists the task guides that repository `AGENTS.md` or `CLAUDE.md` links as a task → guide index, each task worded as the index words it. Don't read the guides here; `brief-task` reads the one that matches. `none` when neither file links a guide.

When repository `CLAUDE.md`, `AGENTS.md` or `CONTRIBUTING.md` states a fact differently from an inference, the repository file wins.

`overrides:` lists every section marked *Default* in the shared convention set for which repository `CLAUDE.md`, repository `CONTRIBUTING.md`, team memory, or personal memory says to do something different. A team or personal source adds the rule's ID, e.g. `(you [U-014])`. When several sources differ, name only the strongest in this order: repository `CLAUDE.md`, repository `CONTRIBUTING.md`, team, personal. Follow “Defaults and contracts” in `CONVENTIONS.md`. Never list a contract section.

`architecture:` names the root map `cops:arch-map` writes (`arch-map.md`) at `arch-store:`, when it holds `<!-- cops:arch-map:start -->`: for `local:<file>`, that file; for `global:<folder>`, `<folder>/<owner>/<repo>/ARCHITECTURE.md`, from the checkout's `origin`. No `arch-store:` → `local:` `ARCHITECTURE.md` at the checkout root. Each package's map is the same file name under `<package path>/`, and the root map's `### Packages` index lists them; the root map itself is the package `.`. A `local:` map is checked against `HEAD`, a `global:` map against `origin/<default branch>`. For each map, read its `%% built-from:` and `%% sources:` lines, then `git diff --name-only <built-from> <target>`: a changed file matching one of its `sources:` globs, other than an `*ARCHITECTURE.md` map, makes that package `stale`; a package added to or removed from the workspace makes the map `stale: packages changed`; a `built-from` missing from history (`git cat-file -e` fails) makes that package `stale: history rewritten`. Not checked out → `unchecked`. Never build or edit the map here.

Count filtered maps too, even when there is no root map: files named `*ARCHITECTURE.md`, in the checkout or under `<folder>/<owner>/<repo>/`, that hold `<!-- cops:arch-map:start -->` and whose `Regenerate:` line has `--path`. For `local:`, find them with one `git grep --untracked -lE -e '^Regenerate: .* --path ' -- '*ARCHITECTURE.md'`. Check each one's `built-from:` and `sources:` the same way, and name a stale one by its file path, not its package. No root map → `<path>` is the filtered maps' file paths, comma-separated; `none` only when there is neither.
