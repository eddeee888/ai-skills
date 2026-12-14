---
name: pr-series
description: 'Work through a ticket’s task list (GitHub checklist, Jira subtasks, plain list), one PR per item: plan, wait for the go-ahead, run `/cops:pr-start` for each, wait for each merge and mark it done. In a Claude or Cursor project, code items run in threads or cloud agents per the plan; else this session. Use for “work through issue #12’s checklist”.'
---

# Work through a ticket's task list

The ticket is a GitHub issue, a Jira ticket, or any task source the user names, read through whatever route reaches it. Its items are its own task list: checkboxes, subtasks, or a plain list in its description. Comments are context, not items. Each open item becomes one PR, or one confirmed setting or check. Nothing starts before the user OKs the plan.

## Mode

Decide the mode once, at the start, from the session; it is never a stop.

- **Claude project thread** → the session has the `message_coordinator` and `message_thread` tools. Only the project chat starts threads, and it doesn't load cops skills, so this thread plans and tracks, and asks the project chat to start the threads the plan's `Threads:` line names. Read [threads.md](threads.md) now.
- **Cursor project** → `/cursor/stores/self` exists. Start the cloud agents the plan's `Threads:` line names, with the same instructions. Read [threads.md](threads.md) now.
- **Anywhere else** → this session runs every item, one after another.

## Phase 1: Plan

Read-only. Read the ticket and its comments.

Skip items already done. Classify each open item as code (needs a PR), setting, or verify-only (a fact to confirm).

Order the items by their dependencies, from the list order and what the items say, so nothing runs before what it needs. Say per code item, in its `autopilot:` sub-bullet, whether it runs on autopilot and why ([pr-start/autopilot.md](../pr-start/autopilot.md) → "Flag and login"): yes when the item is clear enough to finish without a question, since autopilot asks nothing mid-run. Mark every code item `autopilot: no` when the session starts with `COPS username unset:`, and say so in its `autopilot:` sub-bullet: pr-start refuses autopilot then, so the item would stop on a question. In a thread mode, recommend how to thread the list and why. Draw the run order under `Order:`. Parallel items run only in a thread mode, since this session works on one branch at a time, so this session's order is one straight line (`1 ── 2 ── 3`); they must not depend on each other, and run in parallel only if the user agrees, because each PR then lands on a base the others haven't seen.

Show the plan as one question (`CONVENTIONS-posts.md` → "Approving drafts: one question per item"), then wait:

```text
📋 Plan for <ticket>: <title>

1. <item text>
   - type: code
   - autopilot: yes | no, <why>
   - after: <item numbers it depends on, or "none">
2. <item text>
   - type: setting
   - after: <item numbers it depends on, or "none">
3. <item text>
   - type: verify-only
   - after: <item numbers it depends on, or "none">

Skipped (done): <count>
Threads: <one per item | one for the list | this session>
Order: <run order; each item waits for what's on its left, stacked branches run side by side>
  1 ─┬─ 2 ─┬─ 4
     └─ 3 ─┘

Go ahead, or edit any line.
```

The go-ahead must be the user's own message. It lets an item run as `/cops:pr-start --autopilot preapproved <task>` only when the plan's `autopilot:` sub-bullet says `yes` for it; every other code item runs as plain `/cops:pr-start <task>`, whose card the user confirms. `autopilot: no` means not preapproved: that card still offers `Confirm on autopilot` ([pr-start/autopilot-offer.md](../pr-start/autopilot-offer.md) → "At the card"). An edit → show the plan again.

## Phase 2: Work through the items

In the plan's order, each item after the one before it is done unless the plan runs them in parallel. In a thread mode, each thread or agent does the run, wait and marking below, and this session tracks progress and starts the next one when told ([threads.md](threads.md)).

### Code item

1. **Run** `/cops:pr-start <ticket URL or key> — <item text>`, as the plan said.
2. **Wait for the merge**, with a PR subscription where the host has one (Claude Code cloud: `subscribe_pr_activity`). None → stop, and pick up when the user says the PR merged.
3. **Mark it done.**

In this session, start each item from the updated default branch, so it builds on the merged PRs before it.

### Setting

Change it through the API where you can; otherwise link the settings page with the exact value and wait for the user. Read it back, then mark it done.

### Verify-only

Check it, then mark it done. Nothing you can read proves it → say what would, and wait for the user's confirmation.

### Marking an item done

Mark only that item, the way the ticket tracks it: tick its checkbox, or move its subtask to done. Edit the description as read right before the edit, since parallel items may have marked theirs. A plain list with nothing to mark → record it in the finish report only.

## Stops

Stop at the item, report where it stopped and how to continue, and don't skip ahead:

- a pr-start stop, including a stopped autopilot run;
- a PR closed without merging;
- a setting that can't be changed or doesn't read back;
- a verify-only item that fails;
- the ticket changed so the item can't be found.

The user's next message picks up at that item.

## Finish

Leave the ticket open. Report one line per item:

```text
✅ <item text> — <PR URL | setting confirmed | verified: <how>>
⏭️ <item text> — done before the run
⏸️ <item text> — stopped: <why>; continue with <what>
```

Suggest nothing else.
