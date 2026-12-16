---
name: cops-doctor
description: 'Report whether COPS is set up: whose memory loads, personal and team MEMORY.md sizes, and whether pr-oracle and pr-sidekick start by name. `--verbose` adds the status line text, memory folder and files, uncommitted or unpushed memory changes, model tiers, and the writing-style file. Read-only. Use for “check my COPS setup,” “is memory on,” or “cops doctor.”'
---

# Check the COPS setup

Read-only: never write, commit, or push memory, and never change a setting. Each item shows ✅, or what is wrong and which setting fixes it (`COPS_MEMORY_PATH`, `COPS_USERNAME`, `COPS_MODEL_*`, `COPS_WRITING_STYLE`).

## 1. Agents

Decide how each agent starts on this host, from the agents and tools available to you; don't start an agent to test it:

- `ok`: you can start it by name (`cops:pr-oracle` / `cops:pr-sidekick`; Cursor `pr-oracle` / `pr-sidekick`).
- `fallback`: not by name, but a general-purpose subagent can start, so skills follow `CONVENTIONS-subagent-fallback.md`.
- `inline`: this host has no subagents.

## 2. Run the report

Copy every session-start line that begins with `COPS ` (from your context, or from the fallback below), verbatim, one per line. Pass `--verbose` only when the user typed it. Run, with `<base>` as this skill's base directory:

```bash
printf '%s\n' '<COPS line>' '<COPS line>' | node --no-warnings <base>/doctor.ts --pr-oracle=<state> --pr-sidekick=<state> [--verbose]
```

For example, with memory on and both agents available:

```bash
printf '%s\n' \
  'COPS memory root: /home/me/agent-memory/memory' \
  'COPS username: octocat' \
  'COPS models: light=haiku standard=sonnet deep=opus' \
  'COPS writing style: /home/me/.claude/plugins/cops/CONVENTIONS-writing.md' \
  | node --no-warnings <base>/doctor.ts --pr-oracle=ok --pr-sidekick=ok
```

```text
memory: octocat · self 17/200 ✅ · team 0/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅
```

`--verbose` adds a `details:` section: the status line text, the memory folder, the `MEMORY.md` files, uncommitted or unpushed memory changes, the model tiers, and the writing-style file.

- No `COPS ` lines in your context → run `bash <cops plugin root>/hooks/memory-context.sh cursor` once, with `<cops plugin root>` two levels above this skill's base directory (see `CONVENTIONS-orchestration.md` → "Pass memory context"), and take the lines of its JSON `additional_context` value that begin with `COPS ` as the session-start lines. No `hooks/` folder there, the command fails, or it prints no `COPS ` lines → skip the script and report only `memory: ❌ no session-start hook ran and the fallback found no settings — set COPS_MEMORY_PATH and COPS_USERNAME (in Cursor cloud agents, as Cloud Agents secrets) or restart so the hook runs`, followed by the agents line.
- No Node, or the script fails → build the same report inline by the rules in [report.ts](report.ts) (`buildReport`), reading the MEMORY.md files and running the two read-only git commands in [doctor.ts](doctor.ts) yourself, and say on the first line that it ran inline.

## 3. Report

Show the script's output in a `text` block, unchanged, with nothing before or after it except a line saying the checks ran inline, when they did.
