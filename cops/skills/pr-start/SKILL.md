---
name: pr-start
description: 'Turn a confirmed task into a pushed draft PR: confirm a task card, run one sidekick fix loop, sweep it, push and open the draft. Takes an issue, spec file, or plain-text ask; `--autopilot` finishes the draft. Run only to open a PR for a task, e.g. “start #99”, or to resume a stopped autopilot run.'
---

# Start a PR from a task

GitHub steps below are `gh` commands. Keep one access route as `CONVENTIONS-github.md` → "GitHub access" says.

## Where the task comes from

Read, in order:

1. **The command argument.** An issue URL or number (any repository), a spec or plan file, or a plain-text ask. A PR URL → stop and point to `/cops:pr-address` or `/cops:pr-wrap-up`. A leading `--autopilot` is a flag, not the task; honor a plain one only when the user typed it, never when a skill, agent or inferred request supplies it. Honor `--autopilot preapproved <task>` when the user's own message OKs a plan naming autopilot for this item, and pass it only then ([autopilot.md](autopilot.md) → "Flag and login"). `--autopilot resume [<PR URL>]`, which you pass when the user says "resume the rest with autopilot" → [resume.md](resume.md), not Steps 1–3.
2. **The conversation so far.**
3. **What those link to** — issue threads, linked PRs, cited docs — read through the same GitHub route.

The oracle supplies the repo profile and remembered rules, never intent. No stated reason → ask.

## 1. Gate

```bash
git rev-parse --show-toplevel
git branch --show-current
git remote get-url origin
gh api repos/<owner>/<repo> --jq .default_branch
gh api 'repos/<owner>/<repo>/pulls?head=<owner>:<branch>&state=open' --jq '.[].html_url'
```

MCP route: `list_pull_requests` (`CONVENTIONS-github.md` table). It fails → the host's own GitHub tool, else git only (`CONVENTIONS-github.md` → "GitHub access"); don't stop. A check no route can do → the card says `not verified: <check>`.

- No checkout or a detached HEAD → stop; say what's missing.
- The current branch has an open PR → stop and point to `/cops:pr-address` or `/cops:pr-wrap-up`.
- This conversation already ran `pr-start` for the same task → ask whether to start another PR, judging from the conversation alone. Declined → stop and point to the earlier PR.
- On the default branch → propose a new `<type>/<short-slug>` branch on the card (`CONVENTIONS-pr-metadata.md` → "Non-issue branch naming"); never commit to the default branch.
- Uncommitted changes you didn't make → ask if they belong.
- `--autopilot` → read [autopilot.md](autopilot.md) and [autopilot-offer.md](autopilot-offer.md) now; a failed gate check there offers the normal run.

Take the login from the session-start `COPS username:` line; `COPS username unset:` → ask for it once (`CONVENTIONS-pr-metadata.md` → "Commit trailers"). Keep it for trailers and `Approved-by:`; autopilot still refuses an unset username ([autopilot-offer.md](autopilot-offer.md) → "Gate check").

## 2. Profile and brief

Draft the card's Goal and likely files from the task sources. Note each code location you read for it as `path:line — what's there`, for the fix loop's `Findings:`. Then call `cops:pr-oracle` once (Cursor: the `pr-oracle` subagent) in `scout-repo` + `brief-task` mode with `for: pr-sidekick` and `for: task-card` (`CONVENTIONS-orchestration.md` → "Consulting the `pr-oracle` agent"). Pass owner/repo, that it's checked out, the draft Goal as the ask, likely files, `GitHub route:`, `arch-store:`, and `memory-root:` / `cops-username:`.

Keep from the reply the profile (test command, packages, template, `evidence:`, `overrides:`), the brief lines for `Rules that apply:`, the brief's `Evidence:` and `Guide:` lines for the card (never rule lines), and any `caller only:` lines, which you apply here and never paste into the sidekick prompt. An `architecture:` line not `none` or `current` → follow [refresh.md](../arch-map/refresh.md) → "pr-start".

## 3. Task card

A hard gate. Ask with the card as one question (`CONVENTIONS-posts.md` → "Approving drafts: one question per item"), else show it. Nothing is edited, run or delegated before the user confirms the card.

Before showing the card:

1. Read [size.md](size.md) now (`CONVENTIONS-pr-metadata.md` → "Task size") and derive the Size.
2. Always read [autopilot-offer.md](autopilot-offer.md) before showing the card, flag or not.

Blank line between groups, one fact per line, short enough not to wrap, `- ` bullets for anything holding more than one fact, no markdown bold or headings. Drop an optional line with nothing to say.

```text
📋 Task card

🎯 Goal: <one line>
💡 Why: <one line>
- Source: <link, or "stated in chat">

✅ Done when: <a test that should pass | an observable behavior>
🧐 Evidence: <kind> | none — <why>
- <scenario> (before/after)
- <ui scenario> (before/after; you drop screenshots)

📦 In scope:
- <what the change may touch>
🚫 Out of scope:
- <nearby things it must leave alone>

🛠️ Approach:
- <one change per bullet>

📏 Size: <Small|Medium|Large>
- <reason>
🌿 Branch: <current branch | new <type>/<short-slug> from <default branch>>
🤖 Autopilot: <not offered — <failed gate> | advisory>
- <advisory note, per autopilot-offer.md>

Confirm, or edit any line.
```

- **Branch** → always shown: the current branch, or on the default branch the new one.
- **Autopilot** → only when it is not offered or has advisory notes (autopilot-offer.md → "At the card"); otherwise omit the line.
- **Bug** → Done when is "this failing test passes: <test name or behavior>". The fix loop writes it first and confirms it fails for the reported reason.
- **Evidence** (required) → the brief's `Evidence:` line (`CONVENTIONS-evidence.md` → "Evidence scenarios"), a bullet per scenario, each `ui` one ending `; you drop screenshots`, or `none — <why>`. An edit stands; it doesn't re-run `brief-task`.
- **Guide** → each brief `Guide:` line: its checks join Done when, its files join In scope, and one Approach bullet says to follow `<path>`. The sidekick sees only the card, so a guide step left off it is skipped.
- **Scope bullets** stop sidekick drift: make them concrete.
- **Options instead of one approach** → "Options on the card" in [size.md](size.md).
- Never suggest or hand off to another plugin's skill from the card.

A Goal or likely-files edit changing what the brief covers → rerun `brief-task` before Step 4. Once confirmed, create any new branch the card names (`git switch -c <type>/<short-slug>`). Picked `Confirm on autopilot` → read [autopilot.md](autopilot.md) before Step 4. Without a question tool, the user's OK of the printed offer counts as that pick.

## 4. Fix loop

Read [fix-loop.md](fix-loop.md) now. Scenarios → capture the before first. Hand the loop to `pr-sidekick` (`CONVENTIONS-orchestration.md` → "Hand long loops to a subagent") in one handoff with the card's fields, `Findings:`, `Rules that apply:`, the test command, at most 3 attempts, and a commit with this skill's trailers. It never pushes.

A question back → ask the user, then respawn with `Resuming:`; autopilot stops instead.

## 5. Sweep

Call `pr-oracle` in `sweep-diff` mode over the round (`CONVENTIONS-orchestration.md` → "Round"; pre-loop commit to `HEAD`; pass `GitHub route:`, `memory-root:`/`cops-username:` again).

- `clean` → Step 6.
- In-scope flags → exactly one follow-up sidekick handoff with only those flags and the commit SHAs (template in fix-loop.md). Its commit stays in the round, checked by its result lines: every flag `fixed` and tests passing → Step 6; a `skipped` flag or failing test → stop and bring it to the user.
- A flag outside the card's scope → bring it to the user; don't widen the PR.

Nothing is pushed before a clean `sweep-diff`, or a follow-up with every flag `fixed` and tests passing.

## 5b. Write the evidence manifest

Write the `<details>` manifest block (`CONVENTIONS-evidence.md`) for the body, with the before only; take each scenario's `how`, `serve`, `input` and `expect` from the capture handoff lines.

## 6. Push and open the PR

Read [open-pr.md](open-pr.md) now. It pushes with `git push -u origin <branch>`, opens the draft PR and sets the title and body.

## 7. Wrap up

Report as open-pr.md's Step 7 says. Autopilot → before reporting, run autopilot.md's chain, finish and stops (suggest nothing).

## Stop instead of proceeding

- The card isn't confirmed, or the Why has no source and the user hasn't given one.
- On the default branch and the user declines a new branch.
- The sidekick fails after 3 attempts, or `sweep-diff` flags something outside the card's scope.
- The change needs a public API, security, auth, or infrastructure decision the card didn't name.

## Other rules

- **One editing subagent at a time** on the shared checkout.
- **Commits** carry `Skill: cops:pr-start` and `Approved-by: <login>`, since the user confirmed the card (`CONVENTIONS-pr-metadata.md` → "Commit trailers").
