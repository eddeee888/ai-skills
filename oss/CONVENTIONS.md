# Shared conventions

Rules shared by marketplace skills and the `pr-oracle` checks that enforce them. Each pointer names one section; read only that section.

## Distribution and sync

Each plugin carries an identical copy of this core file and its eight reference files at its root, two levels above each `SKILL.md`. Edit the nine root files, then run `bash scripts/sync-conventions.sh` to copy all nine over `cops/` and `oss/`.

## Session-start lines

When the session context has no `COPS memory` line and `cops` is installed, run `bash <cops plugin root>/hooks/memory-context.sh cursor` once per session (`cursor` prints JSON). Reuse its `additional_context` value as the session-start `COPS` lines. `<cops plugin root>` is the cops plugin's folder, holding this file's copy. `cops` not installed, or its `hooks/` folder missing → skip.

## Defaults and contracts

Each indexed section is:

- **Default** — marked *Default*. Apply unless overridden, strongest first: the user's current ask; repo `CLAUDE.md` or `CONTRIBUTING.md`; team memory; user memory; these files. The `pr-oracle` `scout-repo` profile lists repo/memory overrides on `overrides:`; follow it, with the current conversation above it.
- **Contract** — every other section. Nothing overrides it. If asked to override one, explain why that cannot apply and follow the contract.

## Index

- `CONVENTIONS-writing.md` — applies to all writing; the files below add context formats
  - Scope: all text a skill writes or a person writes for a skill
  - Lead with the point
  - Only as long as needed
  - One idea, one place
  - Claims carry evidence
  - Emphasis is rare
  - Exact over summarised
  - Plain words
  - Skill and reference files
- `CONVENTIONS-orchestration.md`
  - Hand long loops to a subagent
  - Handoffs in the final report
  - Companion plugin: `cops`
  - Suggesting next steps
  - Consulting the `pr-oracle` agent
- `CONVENTIONS-github.md`
  - GitHub access: `gh`, or the GitHub MCP tools
  - Passing drafted text to `gh`
- `CONVENTIONS-posts.md`
  - Comment labels: bold when writing, either form when reading
  - Comment body: short, one point per bullet
  - Citing sources: a link readers can open
  - Skill signature: `<sub>_Skill: [<plugin>:<skill>](…)_</sub>`
  - Author notes: `Note:` / `Drive-by:`
  - Critical changes
  - Approving drafts: one question per item
- `CONVENTIONS-pr-metadata.md`
  - Monorepo title prefix: `[package-name]`
  - Trailing issue reference in the PR title: `(#123)`
  - Non-closing issue references: `Relates to #123` / `Refs #123`
  - Checkpoint/fix branch naming: `repro/<issue-number>` / `fix/<issue-number>`
  - Non-issue branch naming: `<type>/<short-slug>`
  - Task size: `Size: Small — <reason>`
  - PR body format
  - Split What into Main and Drive-by
  - Commit trailers: `Skill:` / `Approved-by:`
- `CONVENTIONS-evidence.md`
  - Evidence scenarios: `Evidence: <kind> — <scenario>, … | none — <why>`
  - Evidence manifest: `<pr>/manifest.json`
  - Evidence status: `captured` … `not-captured`
  - Where evidence lives: scratch and the PR body
  - Staleness is not a `sweep-diff` check
- `CONVENTIONS-subagent-fallback.md`
  - Fallback to a general-purpose subagent
- `CONVENTIONS-verification.md`
  - Verification checklist: name the test type, not the command
  - Don't checklist an intentionally-failing check as done
  - Before and After: `### Before` / `### After` under `## Verification`
