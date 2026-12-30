# Code Ops (`cops`)

Plugin for Claude Code and Cursor — skills for the PR lifecycle: starting, reviewing, describing, syncing, and more.

Skills live under `skills/<skill-name>/SKILL.md` and are invoked as
`/cops:<skill-name>` once this plugin is installed, e.g. `/cops:pr-wrap-up`
(`/pr-wrap-up` in Cursor).

Which skill fits depends on whose PR it is and where it is in review. In lifecycle order:

| When | Skill | What it does |
| --- | --- | --- |
| You have a task, no PR yet | [`pr-start`](skills/pr-start/SKILL.md) | Turns a confirmed task card into a pushed draft PR (runs when you ask for a PR for a task; `--autopilot` only when you type it, or OK a plan naming autopilot for the task). The card carries a `Size:` line — Small, Medium or Large, with the reason — for you to see; it is advisory and gates nothing. A required `Evidence:` line names the before/after scenarios to show, from the oracle's brief ([`CONVENTIONS-evidence.md`](CONVENTIONS-evidence.md)); pr-start captures the before on the base, before the first edit, and `pr-wrap-up` the after on the final code; each scenario gets its own subsection under Verification in the PR body, its Before then its After: text evidence inline, local-only, with `manual` commands for anything needing credentials or a shared environment, and screenshots dropped by you into the PR body. When the repo's `AGENTS.md` or `CLAUDE.md` links a guide for the task, the card carries it: the guide's checks join `Done when` and the files it names join `In scope`. READMEs, and docs they link to, that the change would make false join `In scope` too ([`CONVENTIONS-docs.md`](CONVENTIONS-docs.md)). With `--autopilot`, or the autopilot choice the card offers, it goes on to a finished draft PR assigned to you: see [Autopilot](#autopilot). |
| Someone else's PR, or yours as a self-review | [`pr-review`](skills/pr-review/SKILL.md) | Drafts labeled comments, including an `Issue:` for each existing doc the diff makes false (in the review body or in chat when a pure deletion leaves no line to comment on), and posts one confirmed `COMMENT` review. On your own PR, **Fix, no post** fixes the chosen findings and pushes instead of posting them. |
| Your PR, branch moved on | [`pr-wrap-up`](skills/pr-wrap-up/SKILL.md) | Rebases the PR and refreshes its title, description, and changeset, corrects doc lines the final diff makes false ([`CONVENTIONS-docs.md`](CONVENTIONS-docs.md)), asking first unless on autopilot, suggests docs for new features that have none, and captures its After evidence on the final code: missing or stale afters are captured with the repo's own tooling, or with what the environment has, local-only, or labelled `stale`, and screenshots go back to `pending: drop` for you. |
| Your PR, before anyone comments | [`pr-note`](skills/pr-note/SKILL.md) | Leaves `Note:` / `Drive-by:` reasoning on your own PR. Run it last, on the final diff. |
| Your PR, reviewers have commented | [`pr-address`](skills/pr-address/SKILL.md) | Addresses unresolved review threads on your PR. |
| A ticket with a task list, one PR per item | [`pr-series`](skills/pr-series/SKILL.md) | Plans the open items of a GitHub issue checklist, Jira subtasks or a plain list as code, setting or verify-only, then, once you OK the plan, runs `pr-start` per code item, waits for each PR to merge and marks it done. Every code item runs as `--autopilot preapproved` unless you turn the plan's `Autopilot:` line off; you still confirm each card, and can turn autopilot down there. Inside a Claude or Cursor project, code items run in threads or cloud agents as the plan chooses (one per item or one for the list), while settings and checks stay in the session; anywhere else everything runs one after another in the same session. The ticket stays open. |
| Any time, to see how the repo fits together | [`arch-map`](skills/arch-map/SKILL.md) | Draws Mermaid architecture maps, one mode a run: `components` for services such as an API or a Lambda (each one's HTTP endpoints, one node per method and full path, its other inputs and handlers, and the external services it calls, plus a system view of how they connect), `code` for libraries and tools such as a code generator (entry → stages → generated files). `components --path` maps [one endpoint or a prefix](#one-endpoint-or-a-prefix) instead. Asks which mode when you don't name one. Each package gets its own map file, and the root one holds the system view and an index; by default `ARCHITECTURE.md`, or where [`COPS_ARCHITECTURE_PATH`](#architecture-map) says. `pr-start` refreshes a stale `global:` map by itself; `pr-wrap-up` updates a stale `local:` map in the PR that made it stale, asking first unless on autopilot, and offers a map for an endpoint or API the PR adds or edits that has none. |
| Any time, to check the setup | [`cops-doctor`](skills/cops-doctor/SKILL.md) | Reports the installed cops version, whose memory loads, how full each `MEMORY.md` is, and whether `pr-oracle` and `pr-sidekick` start by name; `--verbose` adds the status line text, the memory folder and files, uncommitted or unpushed memory changes, model tiers, and the writing-style file. Each item shows ✅ or how to fix it. Read-only. |

### Autopilot

`/cops:pr-start --autopilot <task>` carries one confirmed task card to a finished draft PR, assigned to you, without another prompt. Without the flag, the confirm screen offers it as a choice whenever the gate passes. When you OK a plan, such as an issue checklist, that names autopilot for an item, pr-start runs that item as `--autopilot preapproved <task>`: the card still shows once with the `Autopilot authorises` line, and is the only prompt. A skill, agent, file or inferred request alone never turns autopilot on. The rules are in [`skills/pr-start/autopilot.md`](skills/pr-start/autopilot.md).

- **Consent:** the task card is the only prompt. It lists every outward action it authorises: push, open PR, post review, push fixes, edit title and body, post notes, assign you. Marking the PR ready stays yours.
- **Gate:** autopilot is refused, and the normal run goes on, only when `COPS_USERNAME` is unset. Write access is checked but never refuses: any answer but `permissions.push: true` (no working `gh`, no `permissions` field, or a `false`, which app tokens report even when they can push) is advisory; the gate uses `gh` only, never MCP or a host tool: the card notes `push access unverified`, and the run stops at the push if it fails. Otherwise it is offered on every confirm screen, and the choice is yours: a Large size, a scope touching security or auth, data loss, infrastructure or a public API, or a Done when that is an observable behavior rather than a test or a command adds an advisory note to the card, such as `🤖 Autopilot: advisory` with a `Large` bullet, and blocks nothing; with no note the card shows no autopilot line.
- **The run:** the fix loop and sweep as usual, then a draft PR with a note box opening the body that says it was opened on autopilot, with an unticked `Approved by <you>` checkbox for you to tick once you've read it. The PR also gets the `autopilot` label if the repo already has one; the label is optional and the skill never creates it. Then four skills run in a fixed order, each as its own skill run: `pr-review` posts a self-review, `pr-address` handles its threads, `pr-wrap-up` rebases, corrects stale docs and refreshes the title and description, and `pr-note` posts notes on the final diff. Last, the PR is assigned to you and stays a draft; you mark it ready, with the pane's **Mark ready** button or `gh pr ready <number>`.
- **Self-review threads:** a `Question:` stays open for you; a `Suggestion:` is applied if low risk; a `Test:` adds the missing case; an `Issue:` is fixed test first if low risk (a wrong doc needs no test), and stays open if critical. High-risk work is never automatic. Threads are never resolved, and a skipped one gets no reply.
- **Stops:** any failure or subagent question ends the run; nothing is asked mid-run. The PR stays a draft, is assigned to you, and the report names the stage reached.
- **Resume:** say "resume the rest with autopilot" (or type `/cops:pr-start --autopilot resume [<PR URL>]`) to continue a stopped run without another card; your own message is the consent. In the same conversation it picks up at the step that stopped. In a new one it resumes the chain on your open autopilot PR, skipping `pr-review` and `pr-note` when their signed posts exist; a run that stopped before the PR existed starts over with `/cops:pr-start`. A resume never opens a second PR. The rules are in [`skills/pr-start/resume.md`](skills/pr-start/resume.md).
- **Signatures:** autopilot posts carry the skill signature without `Approved-by:`, since you haven't seen the text.
- **Username:** autopilot acts for `COPS_USERNAME` (plugin option `username` on Claude Code): it assigns that login and names it in the banner and the commits' `Approved-by:`. Unset → the card shows `🤖 Autopilot: not offered — COPS_USERNAME unset`.

The [COPS HQ pane](../cops-hq/README.md#cops-hq-pane) works out the same thing from the PR: its `Next:` line names the skill, and its Activity section lists what ran this session.

## Setup

1. **Install the plugin** — `/plugin install cops` (see the
   [root README](../README.md#install)). Install `oss` too for the issue
   skills; they use this plugin's agents when it's there.
2. **Connect GitHub.** The skills use `gh api` when a REST read works,
   and the GitHub MCP server otherwise. The `pr-oracle` and `pr-sidekick`
   agents read GitHub only through `gh api`, so set up `gh` even if you
   connect the GitHub MCP server.
3. **Attach memory when wanted.** Keep memory in its own Git repository, configure its workspace path, and attach it as described in [Workspace memory](#workspace-memory). With no valid path, COPS runs without memory and never creates a machine-local store. A direct rule is remembered only when you explicitly ask; reviewer feedback stays inactive until you explicitly promote it.
4. **Check it.** Run a skill, e.g. `/cops:pr-review <PR URL>`. Its report
   ends with a `Handoffs:` list. `✓` on each line means the agents ran;
   `inline (…)` means the step ran in the main chat instead. Or run `/cops:cops-doctor` (Cursor: `/cops-doctor`) for a
   read-only report of the setup.

The agents need no setup of their own: installing `cops` makes them
available, and the skills call them.

## COPS HQ

The status line, the rule band and the COPS HQ pane live in a separate plugin, [`cops-hq`](../cops-hq/README.md), so `cops` itself has no hooks module and loads where modules can't run, such as Claude Code cloud sessions. Install `cops-hq` next to `cops` in Claude Code to get them; Cursor doesn't load hooks modules, so it has no `cops-hq`.

## Agents

- [`agents/pr-oracle.md`](agents/pr-oracle.md) — briefs, checks, reviews, and drafts author notes without editing code or GitHub. Its nine modes lazy-load only their dependencies: active-memory modes load `memory.md`, operational GitHub modes load `github-access.md`, review modes load `review-evidence.md`, and only `learn-feedback` loads `learning.md` or writes memory.
  - **Memory:** a session-start hook resolves the configured path, verifies it is a folder inside a Git repository, and passes it and the configured `COPS_USERNAME` into oracle calls. The oracle is the only agent that reads memory. Under the memory folder, personal active rules are in `users/<COPS_USERNAME>/MEMORY.md`, reviewer-derived inactive candidates in `candidates.md`, and explicitly shared rules in `team/MEMORY.md`. Each rule starts with a permanent ID (`[U-014]` personal, `[C-…]` candidate, `[T-…]` team) that is never reused; a promoted candidate keeps its number (`[C-007]` → `[U-007]`), and oracle replies and the **Rules** tab show it.
  - **Consent:** operational modes may suggest `memory-candidate:` but never persist it. Skills call `learn-feedback` separately only after explicit user intent. Direct user rules may become active immediately; reviewer candidates require explicit promotion; team writes require `record-team:`.
  - **One-repo rules aren't remembered.** The oracle suggests that repo's
    `CLAUDE.md` instead, so teammates and CI see it too.
  - **It only advises.** The skills still do every push, reply, and PR edit.
  - **Whole session with its memory:** `claude --agent cops:pr-oracle`.
  - **Cursor:** the same file is the `pr-oracle` subagent and uses the same attached repository.
  - **Without `cops` installed,** the skills do each oracle step themselves
    ([`CONVENTIONS-orchestration.md`](CONVENTIONS-orchestration.md#companion-plugin-cops)).

- [`agents/pr-sidekick.md`](agents/pr-sidekick.md) — your sidekick in the
  field. The skills hand it loops that edit, run, commit, or push
  (implementing review threads, a chosen fix, a failing test, a
  rebase-and-draft), keeping them out
  of the main chat. It never reads or writes `memory/`: the oracle picks
  the remembered rules for each job and the skill puts them in its prompt.
  It returns an `applied:` line naming the rules it applied and any it did not (with why),
  and the skill's report shows it.
  It follows that prompt template and returns a few lines. The calling skill
  picks its tier per job — `light` for mechanical edits, `standard` for scoped
  changes, `deep` for anything needing more judgment ([Subagent models](#subagent-models)).

### When the skills consult the oracle

- `pr-start` — `scout-repo` + `brief-task` in one call (how to run tests,
  the title prefix, the PR template, the evidence tooling and
  scenarios, and the remembered rules for the sidekick) before you
  confirm the task card, then `sweep-diff` on the
  commits the fix loop makes, before anything is pushed or the draft PR
  opens. On [autopilot](#autopilot), each of the four skills it runs next
  makes its own oracle calls, as listed here.
- `pr-note` — `draft-author-notes` runs on the user's own PR before anyone else has commented. It applies active memory, drafts `Note:` / `Drive-by:` comments, and identifies unexplained drive-bys to remove; the skill shows the draft and posts at most one review once you confirm (an autopilot stage posts it unconfirmed). `pr-wrap-up` and
  `oss:issue-fix` suggest it on a PR that has none yet. `pr-address` leaves both alone, and `pr-review` won't ask a
  `Question:` one of them already answers.
- `pr-review` — `review-pr` applies active memory, scouts the repository, reads complete PR and outside-diff context, verifies anchors, checks that existing docs stay true, and returns structured `Question:` / `Suggestion:` / `Issue:` / `Test:` drafts for confirmation before the skill posts one review (an autopilot stage posts it unconfirmed). With **Fix, no post** on your own PR, a sidekick fixes the chosen findings instead (a `Question:` is put to you first and fixed from your answer; an `Issue:` is fixed test first, except a wrong doc), and `sweep-diff` checks its commits before they're pushed.
- `pr-address` — `triage-threads` + `scout-repo` in one call (the unresolved
  threads, the rules each matches, and how to run tests), then
  `sweep-diff` on each batch. A subagent implements low-risk asks, up
  to 10 threads per batch, seeing only those threads, not the parent
  chat, so the edit/test loop stays cheap in a long session.
- `pr-wrap-up` — `scout-repo` + `brief-task` in one call (changesets, the title
  prefix, the PR template, and how to write the description), handed to
  the subagent that rebases, corrects stale docs and drafts, then
  `grill-description` on the draft before applying it (flagging claims the diff doesn't back without
  writing memory).
- `oss:issue-analyze` — `scout-repo` in a monorepo, for the package map
  its code survey starts from.
- `oss:issue-create` — `scout-repo` for the issue template.
- `oss:issue-verify` — `scout-repo` for the issue template, and for
  where tests live and how to run them, then `brief-task` before a
  subagent writes the failing test.
- `oss:issue-fix` — `scout-repo` before running the failing test,
  `brief-task` once a fix option is picked, then `sweep-diff` on the fix a
  subagent commits.
- **Any other coding task** ("implement this feature", "implement PR for
  #123") — for a guaranteed path, run `/cops:pr-start`: it makes every
  oracle call above, confirms a task card with you, and opens a draft PR.
  Without it, the oracle's own description asks the main chat to call it:
  `scout-repo` + `brief-task` before writing code, then `sweep-diff` before
  committing or pushing. That is the model's call, so a small change may
  skip it; add the same line to your `~/.claude/CLAUDE.md` to make it
  stick. Shared convention rules (title prefix, non-closing issue
  references) and the `pr-note` suggestion only come with the skills.

### Subagent models

Every subagent call has a tier: `light` (sorting, extracting, formatting; mechanical edits), `standard` (reading, summarising, drafting; scoped changes), or `deep` (finding bugs, judging trade-offs; cross-file judgment). An oracle call takes its mode's tier, or the highest of a combined call's modes; the table is in [`CONVENTIONS-orchestration.md`](CONVENTIONS-orchestration.md#consulting-the-pr-oracle-agent).

The session-start hook prints each tier's model as `COPS models: light=… standard=… deep=…`, and the skills pass a call's tier value as that subagent's model. Set a tier with `COPS_MODEL_LIGHT`, `COPS_MODEL_STANDARD`, or `COPS_MODEL_DEEP`:

- **Values are host-specific.** Use whatever your host accepts as a subagent's model for one call; `inherit` runs the call on the session's model.
- **Unset, empty, or not a plain model name → the host default.** On Claude Code that is `light=haiku`, `standard=sonnet`, `deep=opus`.
- **Cursor** sets a subagent's model only in its agent file, not per call, so every tier there is `inherit`.

For example, to keep deep work on your session's model in Claude Code, in `~/.claude/settings.json`:

```json
{
  "env": {
    "COPS_MODEL_LIGHT": "haiku",
    "COPS_MODEL_STANDARD": "sonnet",
    "COPS_MODEL_DEEP": "inherit"
  }
}
```

### Writing style

Everything COPS writes — PR comments, replies, descriptions, commit messages, reports — follows [`CONVENTIONS-writing.md`](CONVENTIONS-writing.md): lead with the point, only as long as needed, claims carry evidence, rare bold, plain words. To use your own style instead, point `COPS_WRITING_STYLE` at a Markdown file (absolute, `~/…`, or `$HOME/…`):

```json
{
  "env": {
    "COPS_WRITING_STYLE": "~/notes/writing-style.md"
  }
}
```

- **Your file replaces the default.** The main chat reads it before writing, and passes `writing-style: <path>` to `pr-oracle` and `pr-sidekick` calls, which read it when they draft text.
- **Formats still apply.** Comment labels, the skill signature, PR body sections, and link formats are parsed by other skills, so a style file can't change them.
- **Precedence is unchanged.** Your ask in the conversation, the repo's `CLAUDE.md`, and remembered rules still win over the style file.
- **Unset → the default.** The hook still prints the default file's path, so the default and your file reach the same places. Set but unreadable → the hook prints `COPS writing style unavailable` plus the default path, and the skill tells you once.
- **Cloud sessions** need the file inside the container, e.g. in an added repository such as `/home/user/agent-memory/writing-style.md`.

### Architecture map

`/cops:arch-map` writes one map file per package, plus a root map with the system view and an index of the package maps (a single-package repo has only the root map). `COPS_ARCHITECTURE_PATH` says where:

- **`local:<file>`**, a path relative to the repo root, e.g. `local:./docs/architecture.md`. The root map is that file and each package's is the same path under the package, e.g. `packages/api/docs/architecture.md`. Each map is a marked section of its file, committed with the code it describes. Unset → `local:./ARCHITECTURE.md`.
- **`global:<folder>`**, absolute, `~/…`, or `$HOME/…`, e.g. `global:~/arch-maps/`. The root map is `<folder>/<owner>/<repo>/ARCHITECTURE.md` and each package's is `<folder>/<owner>/<repo>/<package path>/ARCHITECTURE.md`, drawn from the default branch, and COPS never commits them.

```json
{
  "env": {
    "COPS_ARCHITECTURE_PATH": "global:~/arch-maps/"
  }
}
```

Each map file starts with the command that regenerates it: `/cops:arch-map components packages/api` for one package, `/cops:arch-map components .` for the root's system view and index alone, or `/cops:arch-map components` (or `code`) for every map.

#### One endpoint or a prefix

`/cops:arch-map components --path <pattern>` maps one endpoint, or every endpoint under a prefix, with each module it passes through inside its deployed component: middleware, services, clients, repositories. The map stops at datastores, queues, external APIs and the repo's other deployables. It is written next to the code:

| Pattern | Maps | Written to, for example |
| --- | --- | --- |
| `--path "POST /pets/:id/adopt"` | that one endpoint | `src/handlers/pets/adoptPet.ARCHITECTURE.md` |
| `--path /pets/:id/adopt` | every method on that path | next to the handler, or next to the router when the methods have several handler files |
| `--path /pets` | every endpoint under `/pets`, never `/petstore` | `src/routers/pets.ARCHITECTURE.md` |

- An `index.*` handler or router gets `ARCHITECTURE.md` in its own folder. With a `global:` store, the map has the same relative path in the map folder.
- A pattern that matches nothing, or a file that already holds a different map, stops the run and writes nothing. The root and package maps never change.
- With a `local:` store, `pr-wrap-up` offers to generate the maps a PR is missing: one per endpoint it adds or edits, or the `components` map of an API it adds. On autopilot it creates none and lists the commands in its report.
- `pr-start` and `pr-wrap-up` keep these maps current like the others. A map whose endpoint is gone is reported and kept, for you to delete or move.

The session-start hook prints `COPS architecture map: local:<absolute root map> | global:<absolute folder>`. An invalid value prints `COPS architecture map setting invalid` and uses the default.

### Workspace memory

COPS never creates or synchronizes a machine-local memory store. Memory is optional and must be a folder inside a Git repository already attached to the current workspace.

1. Create a memory folder in a Git repository (e.g. `agent-memory/memory`) and store oracle files under its `users/<cops-username>/` and `team/`.
2. Clone or attach that repository using the host's normal workspace controls.
3. Configure the memory folder's path and your GitHub login:
   - **Claude Code:** plugin options `memory_path` and `username`, or environment variables `COPS_MEMORY_PATH` and `COPS_USERNAME`.
   - **Cursor:** plugin variables `COPS_MEMORY_PATH` and `COPS_USERNAME`. Cursor substitutes them into `${VAR}` placeholders in the plugin's own config (e.g. the `sessionStart` hook command), [not into the shell](https://docs.grok.com/build/agents-window/reference/plugins.md#variables), and [cloud agents don't run plugin hooks](https://docs.grok.com/build/agents-window/cloud-agent.md#hooks-support), so they reach local Cursor only.
   - **Cursor cloud agent:** add the memory repo to a multi-repo environment (select it alongside the code repo when creating the environment). Add `COPS_MEMORY_PATH` and `COPS_USERNAME` as Cloud Agents secrets of type "Environment Variable" (Cloud Agents dashboard → Secrets). The agent gets them [as environment variables](https://docs.grok.com/build/agents-window/cloud-agent/security-network.md#environment-variables-and-secrets), so the `memory-context.sh` fallback reads them. Set `COPS_MEMORY_PATH` to the memory folder's absolute path in the agent's workspace; check where the agent cloned the memory repo.
   - `COPS_USERNAME` names your personal tree, `<memory path>/users/<cops-username>/`, the person autopilot acts for, and the user cops skills sign approvals as and check PR authorship against. COPS never guesses it from `gh`, the GitHub MCP server, Git, or the folders already in the repo. Unset → team memory only, nothing personal is read or written, no autopilot, and each skill asks for the login once.
   - Use an absolute path locally. In a Claude Code cloud environment, extra repositories are checked out at `/home/user/<repo-name>`, so use `/home/user/agent-memory/memory`.

   ```text
   # Local workspace
   COPS_MEMORY_PATH=/path/to/agent-memory/memory
   COPS_USERNAME=<your-github-login>

   # Claude Code cloud environment
   COPS_MEMORY_PATH=/home/user/agent-memory/memory
   COPS_USERNAME=<your-github-login>
   ```

4. Use normal Git review, commit, pull, and push operations in that repository. COPS does none of them automatically.

The session-start hook trusts the configured location, expands `~/` or `$HOME/`, verifies that it is a folder inside a Git repository, checks that `COPS_USERNAME` looks like a GitHub login, and injects both into context. It does not parse workspace metadata or modify Git or memory. When the folder has no `users/` or `team/` but its `memory/` subfolder does, the hook says memory looks one level down and names the path to set.

If the path is unset, the session-start hook says so, and the first COPS call tells you memory is off. If the path is missing or not a folder inside a Git repository, operational modes continue without memory and `learn-feedback` performs no write. COPS never falls back to `~/.claude`, `$XDG_DATA_HOME`, or another hidden directory.

