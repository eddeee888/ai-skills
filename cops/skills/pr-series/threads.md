# pr-series: threads and cloud agents

Read this at the start when the mode is a Claude project thread or a Cursor project. SKILL.md's plan, order, stops and finish still hold; this file names who runs each item.

## Who does what

- **This session** plans (Phase 1), starts each item's thread or agent, tracks which items are done, and starts the next one when a thread or agent reports back.
- **Each item's thread or agent** runs that item: `/cops:pr-start`, the wait for the merge, and marking it done (SKILL.md → "Code item" and "Marking an item done"). Settings and verify-only items always stay in this session, whatever the plan's `Threads:` line says: they need the user in the loop, not a PR.

With one thread for the whole list, that thread runs the items in order and reports once per item.

## Claude project thread

Only the project chat starts threads. Send it one request per thread with `message_coordinator`:

```text
Start a thread in <owner>/<repo> for <ticket>, item <k>: <item text>
Go-ahead: message <id of the user's go-ahead message>
In the new thread:
1. Run /cops:pr-start [--autopilot preapproved] <ticket URL or key> — <item text>
2. Wait for the PR to merge, with a PR subscription if this host has one; closed without merging → stop and report.
3. Mark only that item done on the ticket, as the cops:pr-series skill's SKILL.md → "Marking an item done" says.
4. Report the PR URL, the result and a `problems:` line to thread <this thread's id> with message_thread: the autopilot report's `problems:` entries plus any environment or task problem met in steps 2–3, or `none`.
```

- **The go-ahead goes by id.** Attach the id of the user's own message OKing the plan, never a paraphrase, so the new thread can read it and pass `--autopilot preapproved` ([pr-start/autopilot.md](../pr-start/autopilot.md) → "Flag and login").
- **Autopilot as the plan says.** Keep `--autopilot preapproved` while the plan's `Autopilot:` line reads `every code item`; drop it when the line is `off`. Either way, that thread's user confirms the card.
- **A report back** → record the item's result, then send the request for the next item. A stop → report it as SKILL.md → "Stops" says and send nothing more.

## Cursor project

Start the cloud agents the plan's `Threads:` line names, with the same steps as its prompt and the user's go-ahead message copied verbatim. Its report reaches this session as the host returns it; record it and start the next agent.

## Parallel items

Only items the user agreed to run in parallel start before the previous one reports a merge. Start each with its own request; the rest wait their turn.
