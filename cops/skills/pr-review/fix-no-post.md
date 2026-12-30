# pr-review: Fix, no post

Read this only after the user chose `Fix, no post` in Step 3, on their own PR. Nothing is posted to GitHub: no review, comment, or reply.

## Questions first

Before the handoff, put each approved `Question:` finding to the user in chat (`CONVENTIONS-posts.md` → "Approving drafts: one question per item"). The sidekick never answers a question itself: an answer that calls for a change goes on that finding's line as `answer:`; one that calls for none drops the finding. An `Issue:` finding needs no second prompt: the Step 3 approval is the ask, and it is fixed test first.

## Fix loop

Pass the approved items, after edits and drops, to `pr-sidekick` in one handoff (`CONVENTIONS-orchestration.md` → "Hand long loops to a subagent"). Model: `standard` tier; `deep` when an item spans packages or needs design judgment. Note the commit before the loop (`git rev-parse HEAD`) for the sweep. The PR's head branch must be checked out; otherwise stop and say so.

```text
Repo <owner>/<repo>, PR #<number>, branch <headRefName> (checked out).
Findings to fix:
1. <path>:<line> — <label>: <body exactly as approved> [+ suggestion block] [— answer: <the user's answer to a Question:>]
2. ...
Rules that apply: <the approved findings' non-null `rule:` values, IDs kept and repeats dropped, or "none">
Tests: find out
GitHub: gh api (REST, through Bash). Do not use MCP.
Resuming: <"no" | the question you returned last time, and the user's answer>

For each finding in order: fix it (apply a suggestion block literally;
fix a Question: from the answer on its line, and skip one without an
answer), run the affected tests with a quiet reporter, and commit it on
its own once they pass — at most 3 attempts.
An Issue: is fixed test first: write the failing case, run it, and
confirm it fails for the finding's reason before changing other code. It
passes, or fails for another reason → skip the finding and say why.
One about a doc the change made false needs no test: correct the doc.
Stay inside each finding. One that needs other files' behavior, a public
API, security/auth, or config/infra → skip it and say why.
Commit in the repo's commit style, ending with:

  Skill: cops:pr-review
  Approved-by: <login>

Do not push, post, reply, or edit any PR or issue.
Return one line per finding: fixed (sha, one-line summary) | skipped
(why) — then one line for the final test run.
Also return the `applied:` line for the rules above.
```

The user's Step 3 choice is the approval (`CONVENTIONS-pr-metadata.md` → "Commit trailers"). A question → ask the user, then spawn again with `Resuming:` filled in. No subagent capability, or work small enough to run inline (`CONVENTIONS-orchestration.md` → "Hand long loops to a subagent") → run the same steps here and mark `fix loop` as that section says (`inline (small)` for the small case).

## Sweep and push

Call `pr-oracle` in `sweep-diff` mode once over the round (`CONVENTIONS-orchestration.md` → "Round"), from the commit before the loop through `HEAD`, with the `GitHub route:` in effect and `memory-root:` / `cops-username:`, on its tier's model (`CONVENTIONS-orchestration.md` → "Consulting the `pr-oracle` agent").

- `clean` → `git push`.
- In-scope flags → one follow-up sidekick handoff with only those flags and the commit SHAs; it commits and does not push. Its commit stays in the round, checked by its result lines: every flag `fixed` and tests passing → push; a `skipped` flag or failing test → stop and bring it to the user.
- A flag outside the findings → bring it to the user; don't widen the PR.

No commits → push nothing.

## Report

Report each finding as fixed (sha) or skipped (why), the push, the test result, and each sidekick handoff's `applied:` line. Skipped findings stay with the user; never post them. Then suggest per `CONVENTIONS-orchestration.md` → "Suggesting next steps". Handoffs: `review-pr`, `fix loop` (a second for a sweep follow-up), `sweep-diff`, and `learn-feedback` when run.
