---
name: pr-series
description: 'Work through a GitHub issue checklist, one PR per checkbox: plan the order, wait for the go-ahead, then run `/cops:pr-start` per item, wait for each merge and tick its box. Uses one thread or cloud agent per item inside a Claude or Cursor project, else this session. Use for “work through issue #12’s checklist” or “one PR per checkbox.”'
---

# Work through an issue checklist

Each unticked checkbox on the issue becomes one PR, or one confirmed setting or check. Nothing starts before the user OKs the plan.

GitHub steps below are `gh api` commands. Keep one access route as `CONVENTIONS-github.md` → "GitHub access" says.

## Mode

Decide the mode once, at the start, from the session; it is never a stop.

- **Claude project thread** → the session has the `message_coordinator` and `message_thread` tools. Only the project chat starts threads, and it doesn't load cops skills, so this thread plans and tracks, and asks the project chat to start one thread per checkbox. Read [threads.md](threads.md) now.
- **Cursor project** → `/cursor/stores/self` exists. Start one cloud agent per checkbox with the same instructions. Read [threads.md](threads.md) now.
- **Anywhere else** → this session runs every item, one after another.

## Phase 1: Plan

Read-only. Read the issue body and comments:

```bash
git remote get-url origin
gh api repos/<owner>/<repo>/issues/<n> --jq '{title, state, body}'
gh api --paginate repos/<owner>/<repo>/issues/<n>/comments --jq '.[].body'
```

Skip ticked boxes. A task-list box starts with a marker (`-`, `*`, `+` or a number and `.`), then `[ ]` or `[x]`, with `x` in either case. Classify each unticked box:

- **code** → needs a PR.
- **setting** → a repository or service setting, changed through an API or a settings page.
- **verify-only** → a fact to confirm; nothing changes.

Then:

1. Note the order and each item's dependencies, from the list order and what the items say.
2. Put code items first, in dependency order; settings, then verify-only items, last. A setting or check a code item depends on goes right before that item.
3. Say per code item whether it runs on autopilot ([pr-start/autopilot.md](../pr-start/autopilot.md) → "Flag and login"): yes only when the item is clear enough to finish without a question.
4. In a thread mode, recommend threading: one thread for a short list in strict order, one per checkbox for a long list. Offer parallel items only when they don't depend on each other, and run them in parallel only if the user agrees.

Show the plan as one question (`CONVENTIONS-posts.md` → "Approving drafts: one question per item"), then wait:

```text
📋 Plan for <owner>/<repo>#<n>: <issue title>

1. code — <checkbox text> — autopilot: yes | no
   - after: <item numbers it depends on, or "none">
2. setting — <checkbox text>
3. verify-only — <checkbox text>

Skipped (ticked): <count>
Threads: <one per checkbox | one for the list | this session>
Parallel: <item numbers | none>

Go ahead, or edit any line.
```

The go-ahead must be the user's own message. It lets an item run as `/cops:pr-start --autopilot preapproved <task>` only when the plan says `autopilot: yes` for it; every other code item runs as plain `/cops:pr-start <task>`, whose card the user confirms. An edit → show the plan again.

## Phase 2: Work through the items

In the plan's order. Start an item only after the item before it merged or was confirmed, unless the user agreed to run them in parallel. In a thread mode, each thread or agent does the run, wait and tick below, and this session tracks progress and starts the next one when told ([threads.md](threads.md)).

### Code item

1. **Branch.** Anywhere else, check out the default branch, pull it, and start the item from there; pr-start proposes the new branch on its card.
2. **Run** `/cops:pr-start <issue URL> — <checkbox text>`, with `--autopilot preapproved` before the task only for an `autopilot: yes` item. The run opens the PR.
   - Autopilot → its chain self-reviews the PR and assigns the user.
   - Plain run → suggest `/cops:pr-review`, then assign the user:

     ```bash
     gh api -X POST repos/<owner>/<repo>/issues/<pr>/assignees -f 'assignees[]=<login>'
     ```

3. **Wait for the merge.** The host has a PR subscription (Claude Code cloud: `subscribe_pr_activity`; Cursor: its equivalent) → subscribe and wait. None → stop, and pick up when the user says the PR merged.
4. **Confirm the merge:**

   ```bash
   gh api repos/<owner>/<repo>/pulls/<pr> --jq '{state, merged}'
   ```

   - `merged: true` → tick the box.
   - `state: closed`, `merged: false` → stop and ask how to continue.
   - Still open → keep waiting.
5. **Tick the box** ("Ticking a box").

### Setting

1. Change it through the API when one exists and the route can call it.
2. No API, or the call fails → link the settings page, say the exact value to set, and wait for the user to say it's done.
3. Read the setting back. It matches → tick the box. It doesn't → stop.

### Verify-only

Check it with a read: a command, an API call, or a page. Proved → tick the box. No read can prove it → say exactly what would, wait for the user's confirmation, then tick.

### Ticking a box

Change only that checkbox's `[ ]` to `[x]`, keeping its marker, in the body read right before the edit:

```bash
gh api repos/<owner>/<repo>/issues/<n> --jq .body
gh api -X PATCH repos/<owner>/<repo>/issues/<n> -F body=@<file>
```

After the PATCH, read the body again. If this box isn't ticked, or a box that was ticked in the earlier read is now unticked, redo the edit from the new read.

Write the body to a file as `CONVENTIONS-github.md` → "Passing drafted text to `gh`" requires. The checkbox text changed or is gone → stop and ask; don't tick another box.

## Stops

Stop at the item, report where it stopped and how to continue, and don't skip ahead:

- a pr-start stop, including a stopped autopilot run;
- a PR closed without merging;
- a setting that can't be changed or doesn't read back;
- a verify-only item that fails;
- the issue body changed so the checkbox can't be found.

The user's next message picks up at that item.

## Finish

Leave the issue open. Report one line per checkbox:

```text
✅ <checkbox text> — <PR URL | setting confirmed | verified: <how>>
⏭️ <checkbox text> — ticked before the run
⏸️ <checkbox text> — stopped: <why>; continue with <what>
```

Suggest nothing else.
