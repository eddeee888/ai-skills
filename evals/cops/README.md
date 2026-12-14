# COPS evals

A fixed set of past tasks to measure COPS prompt changes against ([#165](https://github.com/eddeee888/ai-skills/issues/165), T1). Run it once on `main` for a baseline, then again on a branch with a change, and compare the two results files.

## What a run measures

`run.ts` runs `/cops:pr-start --autopilot <ask>` headless on each task. Autopilot still stops at the task card for a confirmation, so the runner then resumes the same session with `Confirm`, within what is left of the task's budget. `score.ts` then records, per task and per size:

- **Cost per finished PR**: the run's total `total_cost_usd` across both calls per task (as Claude Code reports it, oracle and sidekick calls included) divided by the tasks that finished. Unfinished tasks still count toward the spend.
- **Sweep flags**: lines `sweep-diff` returned with a `rule:` citation.
- **Rule IDs missing from `applied:`**: IDs a sidekick prompt's `Rules that apply:` line gave it that its `applied:` line doesn't mention, applied or not.
- **Out-of-scope files**: files changed since the base, committed or not, that the original PR didn't change.
- Oracle and sidekick call counts, turns and duration.

A task is finished when a branch other than `main` reached the sandbox's origin. Autopilot pushes only after a clean sweep, so this is pr-start up to the push. The autopilot chain (self-review, address, wrap-up, notes) isn't measured, because it posts to a real PR.

## The tasks

[`tasks.json`](tasks.json) holds 25 merged PRs from this repo, each with:

- `base`: the commit before it merged, which the run starts from;
- `ask`: its title as an imperative, plus the PR's Why section;
- `expectedFiles`: the files the PR changed;
- `size`: 8 `small` (1–6 files, a few lines), 10 `medium`, 7 `large` (new skills, conventions or renames across many files).

The plugin under test is always this checkout's `cops/`, not the one at the task's base.

## Sandbox

Each task gets its own clone under the run folder, with `main` at `base` and a local bare repo as `origin`. A `gh` on `PATH` fails every call, so nothing reaches GitHub. COPS falls back to git, and autopilot stops when it tries to open the PR.

The memory folder is copied into the run folder first. Every task starts from the same rules, and nothing a run writes reaches the real memory.

`claude` loads only `cops/` (`--plugin-dir`, `--setting-sources project`, `--strict-mcp-config`), so an installed `cops` or your user settings don't change the result. It runs with `--dangerously-skip-permissions` inside the clone. **Run it on a machine where that is acceptable.**

## Running it

Needs Node 24 and a signed-in `claude`. Run these from the repo root; relative paths resolve from there.

```bash
# Build every sandbox without starting claude
pnpm eval:cops --dry-run

# Baseline on one tier; --budget caps each task in USD (default 5)
pnpm eval:cops --model opus --memory ~/agent-memory/memory --username eddeee888 --budget 5

# A few tasks only
pnpm eval:cops --model haiku --memory ~/agent-memory/memory --username eddeee888 --tasks pr-157,pr-86

# Score a run folder: writes results/<run folder>.json and .md
pnpm eval:cops:score evals/cops/runs/<run folder>
```

Compare a new run with the baseline, which prints the change per metric, per size and per task:

```bash
pnpm eval:cops:compare evals/cops/results/<baseline>.json evals/cops/results/<new run>.json
```

It warns when the two runs used different models, memory commits or task sets, since then the plugin isn't the only difference.

`--username` sets `COPS_USERNAME` for the run and defaults to your own `COPS_USERNAME`. The runner stops when the memory folder has no `users/<username>/`, since the oracle would then load none of that user's rules. A rerun into the same `--out` folder skips confirmed tasks, confirms again tasks that stopped at the card or whose last call ended in an API error (a usage limit, for one), and starts the rest from a clean folder, so a stopped run can pick up where it left off.

Run folders under `runs/` hold full transcripts and clones and stay out of git. Commit the `results/` files.
