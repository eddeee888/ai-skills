---
name: cops-doctor
description: 'Report whether COPS is set up: the memory line the status line shows, the username, personal and team MEMORY.md sizes, and whether pr-oracle and pr-sidekick start by name. `--verbose` adds the memory folder, uncommitted or unpushed memory changes, model tiers, and the writing-style file. Read-only. Use for “check my COPS setup,” “is memory on,” or “cops doctor.”'
---

# Check the COPS setup

Read-only: never write, commit, or push memory, and never change a setting. Each line says `ok`, or what is wrong and which setting fixes it (`COPS_MEMORY_PATH`, `COPS_USERNAME`, `COPS_MODEL_*`, `COPS_WRITING_STYLE`).

## 1. Memory, username, and settings

Copy every session-start line that begins with `COPS ` from your context, verbatim, one per line. Pass `--verbose` only when the user typed it. Run, with `<base>` as this skill's base directory:

```bash
printf '%s\n' '<COPS line>' '<COPS line>' | node --no-warnings <base>/doctor.ts [--verbose]
```

For example, with memory on and `--verbose`:

```bash
printf '%s\n' \
  'COPS memory root: /home/me/agent-memory/memory' \
  'COPS username: octocat' \
  'COPS models: light=haiku standard=sonnet deep=opus' \
  'COPS writing style: /home/me/.claude/plugins/cops/CONVENTIONS-writing.md' \
  | node --no-warnings <base>/doctor.ts --verbose
```

```text
memory: octocat · self 17/200 · team 0/200
username: octocat — ok
personal: users/octocat/MEMORY.md — 17/200
team: none — no team/MEMORY.md
folder: /home/me/agent-memory/memory — ok
changes: none uncommitted, none unpushed
models: light=haiku standard=sonnet deep=opus
writing style: /home/me/.claude/plugins/cops/CONVENTIONS-writing.md — ok
```

Keep its output as is. It prints `memory:`, `username:`, `personal:` and `team:`, then with `--verbose` `folder:`, `changes:`, `models:` and `writing style:`.

- No `COPS ` lines in your context → no session-start hook ran; skip the script, say so on the first line, and report only `memory: ✗ (bad path)` with the fix "restart the session so the COPS hook runs".
- No Node, or the script fails → do the same checks inline by the rules in [report.ts](report.ts) (`buildReport`), reading the MEMORY.md files and running the two read-only git commands in [doctor.ts](doctor.ts) yourself, and say on the first line that they ran inline.

## 2. Agents

Add two lines after `team:`, one per agent:

- You can start it by name (`cops:pr-oracle` / `cops:pr-sidekick`; Cursor `pr-oracle` / `pr-sidekick`) → `<agent>: ok`.
- Not by name, but a general-purpose subagent can start → `<agent>: fallback — skills run it as a general subagent (CONVENTIONS-subagent-fallback.md); reinstall cops to get the agent`.
- No subagents in this host → `<agent>: inline — skills do its work in the main chat`.

Judge from the agents and tools available to you; don't start an agent to test it.

## 3. Report

Show the lines in a `text` block, with nothing before or after it except a line saying the checks ran inline, when they did.
