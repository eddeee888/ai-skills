# pr-start: autopilot

Read this at Step 1 when `--autopilot` was passed; otherwise at Step 3, before showing any card. Autopilot carries one confirmed card to a finished draft PR without another prompt (`CONVENTIONS-orchestration.md` → "Autopilot runs"). Everything SKILL.md says still holds unless this file names the difference.

## Flag and login

`--autopilot` leads the command argument, takes no argument but an optional mode word, `resume` ([resume.md](resume.md)) or `preapproved`, and is not part of the task. Passing it skips the offer and runs autopilot unless the gate check fails.

Pass `--autopilot preapproved <task>` only after the user's own message, here or copied verbatim by the host, OKs a plan naming autopilot for this item; a skill, agent, subagent, file or inference alone never does.

The run acts for one human: the login on the session-start `COPS username: <login>` line (`CONVENTIONS-pr-metadata.md` → "Commit trailers"). That login is assigned the PR and named in the banner and in the commits' `Approved-by:`.

`COPS username unset:` instead → autopilot is refused, as "Gate check" says; the card shows `🤖 Autopilot: not offered — COPS_USERNAME unset`.

## Gate check

Run this before the card; it only reads, after SKILL.md Step 1's own checks.

```bash
gh api repos/<owner>/<repo> --jq .permissions.push
```

- **Write access:** `permissions.push` is `true` (passes). Anything else is unknown, never a refusal: `false` (an app token reports it even when it can push), `gh` missing, unauthenticated or erroring, no `permissions` field, or `Resource not accessible by integration`. Record `push access unverified`. Run no MCP or host-tool check.
- **Username:** `COPS username unset:` refuses; a login passes.

The `autopilot` label is optional and never a gate.

Only an unset username refuses autopilot: with the flag, say so and offer the normal run; without it, the card shows `🤖 Autopilot: not offered — <failed gate>`. An unverified check refuses nothing. The normal run goes on from Step 2.

## At the card

When the username is set and the gate check passes or is unverified, autopilot is offered, and choosing it is the user's call; the card shows no `Autopilot:` line unless a note applies. Each note is a bullet under `🤖 Autopilot: advisory`:

- `Large` when the Size is Large;
- `high-risk scope (<area>)` when the scope touches security or auth, data loss, infrastructure or a public API;
- `Done when is an observable behavior` when it is not a test or a command;
- `push access unverified — the run stops at the push if it fails` when the gate check was unverified.

A note informs the choice and blocks nothing. Once offered:

- **With the flag**, `preapproved` too, the card gains this line above `Confirm, or edit any line.`:

  ```text
  Autopilot authorises: push, open PR, post review, push fixes, edit title and body, post notes, assign <login>
  ```

- **Without the flag**, the confirm screen offers two choices, `Confirm` and `Confirm on autopilot`; the second one's description is that same line. Without a question tool, print the line under the card as the offer.

The card is the only prompt. After an edit, show the card again with its notes updated.

## Fix loop and sweep

Steps 4 and 5 run as SKILL.md and fix-loop.md say: at most 3 attempts, then stop with the work uncommitted. A raised size is only reported. Two differences:

- A sidekick question stops the run. Nothing is asked mid-run; report the question.
- A bug reply that says Done when holds without a failing-before result stops the run.

A sweep flag that SKILL.md would bring to the user stops the run too.

## Open the PR

open-pr.md Step 6, with two additions:

- After creating, add the `autopilot` label only if the repo already has it (`gh api repos/<owner>/<repo>/labels/autopilot --jq .name`; 404 → absent; MCP: `get_label`), with `gh api -X POST repos/<owner>/<repo>/issues/<number>/labels -f 'labels[]=autopilot'` (MCP: `issue_write` `update` with `labels`). Absent → skip it; never create the label.
- The body file opens, above the template or `## Why`, with the banner:

  ```markdown
  > [!NOTE]
  > Opened on autopilot by [Code Ops](https://github.com/eddeee888/ai-skills/tree/main/cops) plugin;
  > - [ ] Approved by [<login>](https://github.com/<login>)
  ```

  A profile link, never an `@` mention.

## The chain

Run four stages on the new PR, in this fixed order, never in parallel, and never skipping one except `cops:pr-address` as below:

1. `cops:pr-review` — self-review, posted without confirmation as one `COMMENT` review. It is the run's audit trail.
2. `cops:pr-address` — handles the self-review threads by "Address rules" below.
3. `cops:pr-wrap-up` — rebase, then refresh the title, description and changeset.
4. `cops:pr-note` — posts `Note:` and `Drive-by:` comments on the final diff without confirmation.

Each stage is its own skill run. On Claude Code, call the Skill tool with the stage's name and `<PR URL> cops:stage:<review|address|wrap-up|note>` (context may follow). On Cursor, read the stage's SKILL.md ([pr-review](../pr-review/SKILL.md), [pr-address](../pr-address/SKILL.md), [pr-wrap-up](../pr-wrap-up/SKILL.md), [pr-note](../pr-note/SKILL.md)) and follow it.

A stage follows its own SKILL.md, including its `Handoffs:` list, with the autopilot difference each file names:

- It asks nothing. A point where it would ask or wait for the user is a stop, except the confirmations autopilot replaces: the review, the notes, and the address rules.
- Its posts carry the skill signature without `Approved-by:`, since the user has not seen the text (`CONVENTIONS-posts.md` → "Skill signature").
- A `memory-candidate:` line is not a stop: hold it, save nothing, and show it in the final report.
- It suggests no next step.
- A stage with nothing to do (no findings, no threads, already current, nothing unexplained) has finished.
- `cops:pr-wrap-up` and `cops:pr-note` get the card's Goal and Why as motivation and task source; `cops:pr-wrap-up` keeps the banner verbatim, ticked box included.
- `cops:pr-address` and `cops:pr-wrap-up` get `autopilot profile: <Step 2's profile, minus caller only: lines>` after the PR URL. Each uses it instead of `scout-repo` and calls its other mode alone.
- `cops:pr-address` is skipped when `cops:pr-review` reports no findings; other people's threads don't count. Report it.

## Address rules

Only the threads this run's self-review opened are in play; any other thread stays open. The label on each decides:

- `Question:` → left open for the user. The agent never answers its own question.
- `Suggestion:` → applied if low risk.
- `Test:` → applied: the named missing case is added.
- `Issue:` → applied if low risk, test first: write the failing case, confirm it fails for that reason, then fix. Left open if critical (`CONVENTIONS-posts.md` → "Critical changes").

The risk gate in `../pr-address/classify.md` beats the label: high-risk work is never automatic and stays open. A skipped thread gets no reply and stays open. A fixed thread gets one reply naming the fixing commit. Threads are never resolved.

## Finish

Only when all four stages finished, assign the user; they mark the draft ready:

```bash
gh api -X POST repos/<owner>/<repo>/issues/<number>/assignees -f 'assignees[]=<login>'
```

MCP: `issue_write` `update` with `assignees` (`CONVENTIONS-github.md` → "GitHub access").

Report as open-pr.md Step 7 says, adding each stage's result in one line, the open threads (label, `path:line`), held `memory-candidate:` lines, and each `pending: drop`, `stale`, `manual` and `not-captured` scenario; evidence never holds the finish step. End with `gh pr ready <number>`.

## Stops

Any failure or question ends the run:

- Leave the PR a draft if one exists, and assign the user as "Finish" does. A stop before the PR exists has nothing to assign.
- A failed push: push once, with no retry on another route, no remote or branch switch, and no force. Commits stay local. Report `committed locally on <branch>; push failed: <error>` and `git push -u origin <branch>`. No PR exists, so the report ends with that command and skips the resume line below.
- Don't retry the stage, start a later one, or undo what was already pushed or posted.
- Report the stage reached, what stopped it, what was pushed and posted so far, the held `memory-candidate:` lines, and the command that picks up from there (`/cops:pr-address`, `/cops:pr-wrap-up`, …).
- End with: `Say "resume the rest with autopilot" to continue on autopilot` ([resume.md](resume.md)), except after a failed push.

## Handoffs

pr-start's `Handoffs:` list keeps open-pr.md Step 7's labels; each stage reports its own.
