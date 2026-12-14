---
name: pr-series
description: 'Work through a GitHub issue checklist, one PR per checkbox: plan the order, wait for the go-ahead, then run `/cops:pr-start` per item, wait for each merge and tick its box. Uses one thread or cloud agent per item inside a Claude or Cursor project, else this session. Use for “work through issue #12’s checklist” or “one PR per checkbox.”'
---

# Work through an issue checklist

Each unticked checkbox on the issue becomes one PR, or one confirmed setting or check. Nothing starts before the user OKs the plan.

## Mode

Decide the mode once, at the start, from the session; it is never a stop.

- **Claude project thread** → the session has the `message_coordinator` and `message_thread` tools. Only the project chat starts threads, and it doesn't load cops skills, so this thread plans and tracks, and asks the project chat to start one thread per checkbox. Read [threads.md](threads.md) now.
- **Cursor project** → `/cursor/stores/self` exists. Start one cloud agent per checkbox with the same instructions. Read [threads.md](threads.md) now.
- **Anywhere else** → this session runs every item, one after another.

## Phase 1: Plan

Read-only. Read the issue body and comments.

Skip ticked boxes. Classify each unticked box as code (needs a PR), setting, or verify-only (a fact to confirm).

Order the items by their dependencies, from the list order and what the items say, so nothing runs before what it needs. Say per code item whether it runs on autopilot ([pr-start/autopilot.md](../pr-start/autopilot.md) → "Flag and login"): yes when the item is clear enough to finish without a question, since autopilot asks nothing mid-run. In a thread mode, recommend how to thread the list and why. Parallel items must not depend on each other, and run in parallel only if the user agrees, because each PR then lands on a base the others haven't seen.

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

In the plan's order, each item after the one before it is done unless the plan runs them in parallel. In a thread mode, each thread or agent does the run, wait and tick below, and this session tracks progress and starts the next one when told ([threads.md](threads.md)).

### Code item

1. **Run** `/cops:pr-start <issue URL> — <checkbox text>`, as the plan said. After a plain run, assign the user; autopilot already does.
2. **Wait for the merge**, with a PR subscription where the host has one (Claude Code cloud: `subscribe_pr_activity`). None → stop, and pick up when the user says the PR merged.
3. **Tick the box.**

In this session, start each item from the updated default branch, so it builds on the merged PRs before it.

### Setting

Change it through the API where you can; otherwise link the settings page with the exact value and wait for the user. Read it back, then tick the box.

### Verify-only

Check it, then tick the box. Nothing you can read proves it → say what would, and wait for the user's confirmation.

### Ticking a box

Change only that checkbox's `[ ]` to `[x]`, keeping its marker, in the body read right before the edit, since parallel items may have ticked theirs.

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
