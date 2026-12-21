# Shared conventions: orchestration

## Hand long loops to a subagent

Named handoffs (implement/test/commit, write/run-test, survey, research, rebase/draft loops) go to a subagent, which spares main context and can run a cheaper tier. Subagents start cold, so a few tool calls on already-read code run inline.

- **Which agent.** Editing, running, or pushing → `pr-sidekick` (`cops:pr-sidekick`; Cursor: `pr-sidekick`). Complete PR review or author-note drafting → `pr-oracle` under "Consulting the `pr-oracle` agent". If that call fails → `general-purpose` (Cursor: a subagent), per `CONVENTIONS-subagent-fallback.md`. Other read-only survey/research → `Explore` (Cursor: a subagent).
- **The caller picks the model by tier.** Every subagent call has one: `light` for mechanical work (also say "mechanical"), `standard` for a scoped change/survey, `deep` for cross-file judgment; oracle modes are tiered below. Pass the tier's value from the `COPS models:` line as the model. Omit it only for `inherit`, no such line, or a host without per-call models (Cursor). Mostly-design work stays in main chat.
- **The prompt is only the filled template**: no transcript, diff, skill copy, or extras.
- **An editing subagent can't consult the oracle or read memory.** Main chat calls `pr-oracle` first and includes output, with `for: pr-sidekick` on `brief-task`.
- **One at a time on a shared checkout.** Never parallel editing subagents.
- **Short results.** Return only requested lines; a question, not a guess. Sidekick, or inline work, adds `applied:`; main chat compares its `applied:`/`not applied:` IDs with `Rules that apply:`: missing → resume once naming them; still missing, or an unbriefed ID → ask the user.
- **Round.** A round's fix commits get one `sweep-diff` (pre-round to `HEAD`) and one push; a sweep follow-up's result lines check its commit.
- **Foreground by default.** Set `run_in_background` only when the user explicitly asks.
- **Bounded retries.** "Until" allows at most 3 attempts. After the third, stop, leave work uncommitted, and report attempts and remaining failure; do not respawn unasked.
- **Resume, don't restart.** Carry question+answer and resume, checking completed rebase/commit/push work.
- **No way to spawn** means no subagent tool. Run inline and mark `inline (no subagent capability)` under "Handoffs in the final report".

Required handoffs: `cops:pr-address` (5a batches, 5b research); `cops:pr-wrap-up` (Steps 2–6); `cops:pr-review` (`review-pr`, fix loop); `cops:pr-note` (`draft-author-notes`); `cops:pr-start` (fix loop); `oss:issue-fix` (root cause, implementation); `oss:issue-verify` (failing test); `oss:issue-analyze` (code survey).

## Handoffs in the final report

A skill naming subagent or `pr-oracle` handoffs ends with `Handoffs:`, one applicable handoff per bullet in skill order:

```markdown
Handoffs:
- scout-repo ✓
- root cause ✓
```

- `✓`: ran as specified.
- `✓ (incomplete load: <files>)`: oracle ran but its `loaded:` lacked required files.
- `✓ (general-purpose in place of pr-sidekick)`: `general-purpose` ran the sidekick handoff per `CONVENTIONS-subagent-fallback.md`.
- `fallback (pr-oracle unavailable; general-purpose subagent)`: valid for any oracle handoff whose named call failed and a `general-purpose` subagent ran the mode with the oracle mode contract (`CONVENTIONS-subagent-fallback.md`).
- `inline (no subagent capability)`: valid for a named subagent handoff only when no subagent tool exists.
- `inline (small)`: valid for a named subagent handoff that is a few tool calls on code main chat already read.
- `inline (cops plugin isn't installed)`: valid for an oracle handoff only when `cops` is absent.
- `✗ (<reason>)`: skipped only with user agreement.

Oracle labels use the named mode(s), joined with ` + ` for a combined call. Other labels are the skill's named handoff. Omit inapplicable handoffs. If an honest mark would be unauthorized `✗`, invalid `inline`, invalid `fallback`, or an invented label, perform the handoff before reporting.

Final-report users: every `cops` and `oss` skill.

## Companion plugin: `cops`

`oss` works alone; when installed, `cops` supplies `pr-oracle`, `pr-sidekick`, and `pr-wrap-up`.

- **How to tell.** Call the named agent or command each handoff: `cops:pr-oracle`/`cops:pr-sidekick`/`/cops:pr-wrap-up` (Cursor: drop `cops:`). One failing before any work is missing for that handoff only.
- **Missing → fall back, never stop or ask for installation.** `pr-oracle` → `general-purpose` per `CONVENTIONS-subagent-fallback.md` when the mode's reference files are readable, else perform its specified step inline and mark `inline (cops plugin isn't installed)`; `pr-sidekick` → fallback above; `pr-wrap-up` → say title and description need manual updating, without naming `/cops:pr-wrap-up`.
- **Defaults without the oracle.** With no profile/`overrides:`, inspect repo `CLAUDE.md` and `CONTRIBUTING.md` before applying a *Default*.

## Suggesting next steps

A skill never runs another skill to finish, except under "Autopilot runs" and `cops:pr-series`, which starts one `/cops:pr-start` run per item of the plan the user OKed, one at a time unless they agreed to parallel items. Otherwise it only suggests each applicable step once before `Handoffs:`, only for the user's own PR, by login (`CONVENTIONS-pr-metadata.md` → "Commit trailers").

- PR just opened → `/cops:pr-review self-reviews it; "fix, no post" skips posting.` (`/pr-review` on Cursor).
- An existing PR was pushed; title/body may be stale → `The PR's title and description may now be stale; /cops:pr-wrap-up will update them.` (`/pr-wrap-up` on Cursor).
- No thread comment by anyone else and no user `Note:`/`Drive-by:` in either label form → `/cops:pr-note will post your reasoning and drive-bys as inline comments for reviewers.` (`/pr-note` on Cursor).

Without `cops`, give only a manual-update `pr-wrap-up` line.

## Autopilot runs

The autopilot exception to "Suggesting next steps". Once the user confirms a `/cops:pr-start` task card naming every outward action it authorises, that run opens the draft PR, then runs `cops:pr-review`, `cops:pr-address`, `cops:pr-wrap-up`, and `cops:pr-note` in that order, each its own skill run with its own `Handoffs:`.

- **The card is the only prompt.** Stages post and push without confirmation and suggest no next step.
- **Nothing is asked mid-run.** Any failure or subagent question ends the run, leaving the PR a draft; the user's own "resume the rest with autopilot" continues it.
- **Only that run starts a stage.** No other skill or stage argument does.
- **Only the user turns it on:** a typed flag, the card's autopilot choice, or their message OKing a plan naming autopilot for the item; `cops:pr-series` passes `--autopilot preapproved` only for such an item.

## Consulting the `pr-oracle` agent

Skills call it at their named points in modes `scout-repo`, `triage-threads`, `brief-task`, `sweep-diff`, `grill-description`, `review-pr`, `draft-author-notes`, `learn-feedback`, and `arch-map`. At one point combine operational modes: `scout-repo` + `brief-task`, `triage-threads` + `scout-repo`, or `scout-repo` + `sweep-diff`. Review, learning and `arch-map` modes are always separate calls.

- Claude Code calls `cops:pr-oracle`; Cursor delegates to `pr-oracle` with the mode and every listed input. Foreground or background follows "Hand long loops to a subagent".
- **Model by tier.** A call takes its mode's tier, or a combined call's highest; a mode's fallback subagent takes the same. Pass the model as "Hand long loops to a subagent" says.

  | Tier | For | Modes |
  | --- | --- | --- |
  | `light` | sorting, extracting, formatting | `brief-task`, `arch-map` with `check:` |
  | `standard` | reading, summarising, drafting | `scout-repo`, `triage-threads`, `sweep-diff`, `grill-description`, `learn-feedback`, `arch-map` |
  | `deep` | finding bugs, judging trade-offs | `review-pr`, `draft-author-notes` |
- **Fallback on failure.** A failed call falls back per "Companion plugin: `cops`", marked per "Handoffs in the final report". Size exempts no call: one-line changes can break remembered rules. Otherwise call every named point; nothing inline replaces `sweep-diff` or `brief-task` as checks of remembered rules.
- **Advice, not authority.** Current ask and skill rules win, except remembered rules override *Defaults*. Surface memory/current-ask conflicts to the user.
- **The skill acts, the agent doesn't.** Caller pushes, replies, and edits. Report `promote:` once (repo-only rule belongs in `CLAUDE.md`). Show both rules for `conflict:` from an unrecorded contradictory `record-team:`.
- **Pass what you have.** Always include the `GitHub route:` in effect, and the memory context under "Pass memory context". Later same-repository, same-checkout `scout-repo` calls get the session's first profile as `profile:`; `overrides:` is rebuilt from current memory. Review modes get owner/repo, PR number/URL, saved full head SHA, checkout status/path, and mode-specific inputs.
- **Check what it loaded.** Every reply's `loaded:` must include `memory.md`, `modes/<mode>.md` per mode (a bare `<mode>.md` counts), `picking.md` for `brief-task`, `sweep-diff`, `triage-threads` or `review-pr`. Missing or no `loaded:` → use the reply; don't call again; mark the handoff `✓ (incomplete load: <files>)`.
- **Pass memory context.** Session context supplies the verified COPS memory root and configured COPS username, or says each is unavailable/unset. No `COPS memory` line and `cops` installed → run `bash <cops plugin root>/hooks/memory-context.sh cursor` once per session (`cursor` prints JSON) and reuse its `additional_context` value as those session-start `COPS` lines; `<cops plugin root>` is two levels above a `cops` skill's `SKILL.md`, and with no `hooks/` folder there, skip. Pass `memory-root: <absolute path | unavailable>` and `cops-username: <cops-username | unset>` to every `pr-oracle` call. Never pass either to `pr-sidekick`: it reads no memory, and gets rules only as oracle lines, IDs kept. Never fill `cops-username` from `gh` or `get_me`.
- **Graduated memory consent.** Operational modes never write memory. Show `memory-candidate:` to the user; only explicit remember or promotion intent permits a separate `learn-feedback` call. On `not concrete:`, ask the user to restate the rule and call again with their wording; never rephrase it for them. Reviewer-derived rules stay inactive candidates until explicitly promoted.
- **Team memory.** Only a separate `learn-feedback` call for an explicit team-memory request receives `record-team: <one line>`.

Review modes scout repository context, read complete PR evidence, verify new-side changed-line anchors, return structured YAML, and never write GitHub or memory. If the oracle is unavailable but a subagent tool exists, run one general read-only subagent with the oracle mode contract. No subagent capability → run it inline. Never replace review with `sweep-diff`.

Call points: `cops:pr-address` (`triage-threads` + `scout-repo`, `sweep-diff`); `cops:pr-wrap-up` (`scout-repo`, `brief-task`, `grill-description`); `cops:pr-review` (`review-pr`, `sweep-diff`); `cops:pr-note` (`draft-author-notes`); `cops:pr-start` (`scout-repo` + `brief-task`, `sweep-diff`); `cops:arch-map` (`arch-map`); `oss:issue-analyze` and `oss:issue-create` (`scout-repo`); `oss:issue-verify` (`scout-repo`, `brief-task`); `oss:issue-fix` (`scout-repo`, `brief-task`, `sweep-diff`).
