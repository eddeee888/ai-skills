# pr-wrap-up: Steps 2–6

The `SKILL.md` subagent (or main chat without one) reads this. The prompt supplies the oracle profile (`scout-repo`) and brief (`brief-task`), so don't call the oracle. Return anything that needs the user as your question.

A `<details>` manifest in the body → `recapture.md` after Step 3b, before Step 4.

`Resuming:` not `no` carries your earlier question and the user's answer. Check `git status -sb` against `origin/<headRefName>` and whether the docs and changeset commits exist, then resume at that step. Don't redo a commit that exists or work already on origin.

## Step 2: Rebase onto the base branch

```bash
git fetch origin <baseRefName> --quiet
git rebase origin/<baseRefName>
```

Only on a branch that's yours alone — unsure → ask first; rebasing under a collaborator loses their work on their next pull.

Clean → continue without pushing; Step 4 pushes once, after any docs and changeset commits, so CI runs once.

Conflicts → stop. Resolve only obvious ones (same file, clearly compatible changes on both sides); otherwise hand them to the user with what conflicts and why. Never force through with `--skip` or a guessed resolution.

## Step 3: Look at what changed

```bash
git diff origin/<baseRefName>...HEAD --stat
git log origin/<baseRefName>..HEAD --format='%h %s%n%b'
gh api repos/<owner>/<repo>/pulls/<number> --jq .body
```

On the MCP route, use the prompt's `PR body:` instead of the last command.

Use the file list, commits, and PR body for the *why*, rather than guessing from the diff. Diff only files needed to state the behavior change (`git diff origin/<baseRefName>...HEAD -- <path>`), not the whole PR; Step 7's `grill-description` reads it all.

Empty diff → the PR is already current; say so and stop.

## Step 3b: Correct docs the change made false

Search over the final diff as `CONVENTIONS-docs.md` → "Keep existing docs true" says, within its limits. Return linked pages outside the repo that may need updating under `docs notes`. Drop lines under `declined:`. Nothing left → go to Step 4. Otherwise the prompt's `Stale docs:` decides:

- **`ask`** → return the lines as your question, one `<path>:<line> — <what is false now>` each. Resumed with yes → fix them; no → leave them and go to Step 4.
- **`fix`** → fix and report, never a question. A line you can't correct with certainty → leave it and return it under `docs notes`.

Fixes get their own commit, before the changeset commit, and no push here:

```bash
git add <corrected doc paths>
git commit -m "docs: <what was corrected>" -m "Skill: cops:pr-wrap-up
Approved-by: <login>"
```

`Approved-by:` only when the user said yes; `fix` omits it (`CONVENTIONS-pr-metadata.md` → "Commit trailers").

## Step 4: Check for a changeset, only if the repo uses one

Use the profile: its `changesets` line answers this step, its monorepo line Step 5's title prefix, its template line Step 6's headers. No profile → check each inline as written.

Without a profile, look for `.changeset/config.json` or an equivalent in use. Neither → skip it (still push below); don't introduce a changelog convention.

If present:
- A changeset for this branch exists → update its summary to match the current diff.
- None → create one, matching the profile's bump style. No profile → read one or two recent entries in `.changeset/`, not all.

The changeset always gets its own commit, never squashed into an implementation commit:

```bash
git add .changeset/*.md
git commit -m "chore: update changeset"
```

Other commits already after the implementation commit (catching up on several rounds of pushes) → the changeset commit still exists once; don't reorder history to force it earlier.

Then push once, changeset or not — rebase and any docs and changeset commits together:

```bash
git push --force-with-lease
```

## Step 5: Draft the title and description

Draft to the brief's description preferences and recurring review asks. The rules below win conflicts, except shared-convention *Defaults* overridden by the profile's `overrides:` or brief (`CONVENTIONS.md` → "Defaults and contracts").

**Title** — one line naming the net effect of the change, imperative after any type prefix. Keep an existing conventional-commit prefix (`fix:`, `test:`, …), updating it when the change's kind changed: a checkpoint PR that now carries its fix goes from `test: reproduce … (failing)` to `fix: …`, dropping `(failing)`. Diff bundles unrelated things → name the most user-visible one, don't cram. Monorepo → apply the shared `[package-name]` prefix (`CONVENTIONS-pr-metadata.md` → "Monorepo title prefix"). Title ends in a `(#123)`-style issue reference → keep it in the same form (`CONVENTIONS-pr-metadata.md` → "Trailing issue reference"); a wrap-up must not silently drop it.

**Description** — `## Why`, `## What`, `## Verification`, then `## Resources`, in the shared format (`CONVENTIONS-pr-metadata.md` → "PR body format"). Pull Why from commit messages, a linked issue, or the existing description, and Verification from commit messages, test files, and the diff; ask the user only if the branch gives no indication. Nothing verified → say so plainly. Checklist Verification per `CONVENTIONS-verification.md` → "Verification checklist" and "Don't checklist an intentionally-failing check as done".

**Resources** — only when there's something to put in it:

- The issue this PR tracks, wherever it lives. Pull it from an existing `Fixes #123`/`Relates to <KEY>`-style reference in a commit message or the PR body, the branch name, or the conversation. Preserve whichever keyword is in use, closing or non-closing — never normalize one to the other while rewriting; whether the PR closes the issue on merge isn't a wrap-up's call (`CONVENTIONS-pr-metadata.md` → "Non-closing issue references").
- External context that informed the fix — an upstream issue, a design doc, a blog post — only if one genuinely exists.

Don't hunt for tangential links. Use one openable link per line (`CONVENTIONS-posts.md` → "Citing sources"). No issue or external context → omit the section.

## Step 6: Fit the update into the existing template — don't replace it

Check the PR's current body (from Step 3) and the profile's template headers; read `.github/pull_request_template.md` (or `PULL_REQUEST_TEMPLATE.md`) only when there's no profile. Repo has its own headers — "Summary", "Testing", "How it was tested", "Screenshots", a checklist → map Why/What/Verification/Resources onto the closest existing header instead of inventing new ones. Verification usually has a home ("Testing", "Test plan", "QA steps"); add a standalone "## Verification" only if nothing fits. Leave sections you have no new information for untouched. No template to work from → use the shared format (`CONVENTIONS-pr-metadata.md` → "PR body format").

A body that opens with a `> [!NOTE]` block starting `Opened on autopilot by` keeps that block verbatim as its first lines, a ticked `- [x]` box included; never regenerate, move or reword it.

Keep existing per-scenario Before/After subsections and the `<details>` evidence manifest verbatim as part of `## Verification`; never regenerate, move or reword them, except to regroup an older `### Before` / `### After` layout per scenario, relabelling each `**<name>** —` entry as `**Before** —` or `**After** —` and keeping the rest of each entry verbatim (`CONVENTIONS-verification.md` → "Before and After").

The goal: a description that reads as written by the person who made the change, not bulldozed by a script.
