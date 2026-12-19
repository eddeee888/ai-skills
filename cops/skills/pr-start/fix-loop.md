# pr-start: fix loop and sweep follow-up

Read this only after the user confirmed the task card in Step 3, immediately before the first edit, test, or commit.

## Oracle order

1. `scout-repo` + `brief-task` (`for: pr-sidekick`) — Step 2, one call. Re-run `brief-task` alone only if a card edit changed the Goal or likely files.
2. The fix loop runs with the brief in its prompt; the sidekick never calls the oracle.
3. `sweep-diff` — Step 5, over the loop's commits, before any push.
4. `learn-feedback` — a separate call, only after the user explicitly asks to remember something.

Each call gets `memory-root:` / `cops-username:` and its tier's model from session context (`CONVENTIONS-orchestration.md` → "Consulting the `pr-oracle` agent"). The sidekick prompt gets neither. Oracle calls also get `GitHub route:`.

## Fix-loop handoff

Spawn `cops:pr-sidekick` on Claude Code, or the `pr-sidekick` subagent on Cursor. Model: `standard` tier when the card's scope is one package or a few files; `deep` when the Approach spans packages or needs design judgment. Note the commit before the loop (`git rev-parse HEAD`) for the sweep.

```text
Repo <owner>/<repo>, branch <branch> (checked out), base <default branch>.
Goal: <card Goal>
Approach: <card Approach bullets joined with "; ", or the chosen option's Changes line>
In scope: <card In scope bullets, joined with "; ">
Out of scope: <card Out of scope bullets, joined with "; ">
Done when: <card Done when>
Findings: <code locations main chat read for the card, as "path:line — what's there", or "none">
Bug: <"yes — <reported behavior>" | "no">
Rules that apply: <the brief's lines, IDs kept, without "caller only:" lines, or "none">
Tests: <the profile's test command, or "find out">
GitHub: gh api (REST, through Bash). Do not use MCP.
Resuming: <"no" | the question you returned last time, and the user's answer>

Bug: yes → write the Done when test first, run it, and confirm it fails
for the reported reason before changing any other code. It fails for a
different reason, or passes → stop and return that as a question.
Start from Findings: read around them; search further only when one
is wrong or missing. Then implement the Approach inside the scope, running the affected tests
with a quiet reporter, until Done when holds — at most 3 attempts. Still
failing → stop, leave everything uncommitted, and return what you tried
and what still fails.
Stop and return a question, never guess, when the change needs
anything out of scope, a public API, security/auth, or config/infra
decision the card doesn't name, or dropping or rewriting an existing test.
When resuming, use the answer and check `git status` and `git log` first;
don't redo a commit that already exists.
Commit once Done when holds, in the repo's commit style:

  <type>: <short description>

  <one or two lines on why>

  Skill: cops:pr-start
  Approved-by: <login>

Do not push, open a PR, or edit any PR or issue.
Return only these lines: committed (sha, one-line summary) | uncommitted,
Done when result (test name: fail before → pass after, or the behavior
observed), other tests run → pass | fail (names) — or the question.
Add a `blast radius: <what>` line when the committed change stayed inside In
scope but touched more files or packages than the Approach named, or a
shared helper. A file or behavior In scope doesn't cover, or a public or
documented behavior change the card doesn't name, is a question as
above, never a `blast radius:` line.
Also return the `applied:` line.
```

Fill `Approved-by:` with the login from Step 1; the user's card confirmation is the approval (`CONVENTIONS-pr-metadata.md` → "Commit trailers"). Host trailers follow the block without a blank line.

A question → ask the user, then respawn with `Resuming:` filled in; the same 3-attempt bound carries over; a resume after a stop at the bound gets a fresh 3 ([resume.md](resume.md)). In autopilot a question stops the run instead: nothing is asked mid-run ([autopilot.md](autopilot.md)). A reply that says Done when holds without a failing-before result on a bug → treat it as incomplete and ask the user before Step 5.

No subagent capability, or work small enough to run inline (`CONVENTIONS-orchestration.md` → "Hand long loops to a subagent") → run it here; mark per that section (`inline (small)`).

## Capture handoff

Only when the card's Evidence lists scenarios; autopilot too. `standard` tier. The before only, on the base, before the first edit.

```text
Repo <owner>/<repo>, branch <branch> (checked out).
Scenarios: <card Evidence bullets, in order, with kind>
Tooling: <the profile's `evidence:` line>
Scratch: <$(git rev-parse --git-dir)/cops/evidence/<slug>/>
Use that tooling, else what the environment has; install nothing. Show each
scenario's input and expected output. Write to Scratch only. Commit and push nothing. At most 3 attempts per scenario.
One line per scenario: <name> — <files> — <status> — how: <command | none>; serve: <script | none>; input: <text>; expect: <text>. Can't capture →
`not-captured — <reason>`, never a fake.
```

A `not-captured` scenario never blocks.

Rules: `CONVENTIONS-evidence.md`.

## Size after the loop

Compare `git diff --stat <commit before the loop>..HEAD` with the card's In scope and Approach, not just the sidekick's report. A `blast radius:` line, or commits reaching further than the card said → re-apply `CONVENTIONS-pr-metadata.md` → "Task size" to what changed; the size only goes up. A raised size is reported at Step 7 as `Size: <card size> → <new size> — <what reached further>`; say nothing when unchanged.

The raise is a report: it needs no confirmation and stops nothing, autopilot included. An out-of-scope need still comes back as a question.

## Bug: test first

For a bug, the failing test is the contract. It must:

- live where the profile says tests live, named after the behavior, not the issue number;
- fail before the fix for the reported reason — an assertion on the reported behavior, not an import error, typo, or missing fixture;
- pass after the fix, with nothing else changed to make it pass.

A bug that can't be reproduced in a test → stop and bring the attempt to the user; a manual check replaces the test only if the user says so, and then the card's Done when names that check.

## Sweep follow-up handoff

Only for in-scope `sweep-diff` flags, once. Same agent and model as the loop:

```text
Repo <owner>/<repo>, branch <branch> (checked out).
Commits: <sha list from the fix loop>
Flags to fix:
1. <path>:<line> — <what's wrong> — rule: [<id>] <rule>
2. ...
Rules that apply: <same as the fix loop>
Tests: <same as the fix loop>
Fix only these flags, inside the lines the commits touched. Run the
affected tests, at most 3 attempts. Commit the fixes as one commit with the
same trailer block as the fix loop. A flag that needs more than its own
lines → skip it and say why.
Do not push.
Return one line per flag: fixed (sha) | skipped (why) — then one line for
the test run.
Also return the `applied:` line.
```

Skipped flags go to the user before Step 6. The follow-up's commit stays in the same round (`CONVENTIONS-orchestration.md` → "Round"): SKILL.md Step 5 checks its per-flag lines and test run before Step 6.
