# Shared conventions: writing

## Scope: all text a skill writes or a person writes for a skill

*Default* — the user's ask in this conversation, or an `overrides:` line in the `pr-oracle` profile naming this section (without the oracle: a different rule in the repo's `CLAUDE.md` or `CONTRIBUTING.md` — "Companion plugin: `cops`"), replaces it ("Defaults and contracts").

These rules cover GitHub comments, replies, reviews, issues, PR titles and descriptions, commit messages, session reports and questions to the user, the skill, agent, reference, and convention files in this repository, and docs, READMEs, and changelogs a skill edits in another repo. Context formats (`CONVENTIONS-posts.md`, `CONVENTIONS-pr-metadata.md`, a skill's own report block) add structure and may restrict further; they never relax these rules.

The session-start `COPS writing style:` path is this file, or the user's `COPS_WRITING_STYLE` file, which replaces it. A subagent's `writing-style:` path is the same; read that file. Context formats and contracts elsewhere still apply.

## Lead with the point

*Default* — overridable as "Scope" says.

The first sentence, bullet, or title line states the answer, effect, decision, or ask. Context and reasoning follow, after a paragraph break in a multi-paragraph post. A title names the net effect in the imperative.

## Only as long as needed

*Default* — overridable as "Scope" says.

- One point → one or two sentences.
- Several points → one lead sentence, then one point per bullet.
- Cut restated questions, facts the reader can already see (the diff, the thread, the file above), hedges, filler, and sign-offs.
- A heading or label is not repeated in the sentence under it.

## One idea, one place

*Default* — overridable as "Scope" says.

Split text where the idea changes:

- One comment per decision, one paragraph per idea, one bullet per point, one section per rule.
- A new idea added to a paragraph goes in a new paragraph or bullet.
- Steps the reader acts on stay apart from descriptions.
- A later mention links or points to the first instead of restating it.

## Claims carry evidence

*Default* — overridable as "Scope" says.

Every factual claim is backed by something the reader can check: a link, a file and line, a command's output, or a test. Context files set the link format (`CONVENTIONS-posts.md` → "Citing sources"). Unverified → say so plainly; never imply a check that did not run.

## Emphasis is rare

*Default* — overridable as "Scope" says.

Bold (`**...**`) only the causal reason, chosen rationale, caveat, or other critical fact, never a whole sentence. Nothing critical → no bold. Labels and headings that a format requires are not emphasis.

## Exact over summarised

*Default* — overridable as "Scope" says.

Text shown for approval, quoted code, errors, and commands appear verbatim. Summaries describe; they never stand in for the text being approved.

## Plain words

*Default* — overridable as "Scope" says.

- The specific word over the general one; a number over "some" or "many".
- Active voice and present tense; name who acts.
- Define a term at first use or point to its definition. Keep one name for one thing.
- No marketing tone, exclamation marks, or emoji unless a format requires them.

## Skill and reference files

*Default* — overridable as "Scope" says.

Files that instruct an agent add:

- Imperative instructions to the agent ("Run…", "Show…"), not descriptions of what it "should" or "will" do.
- Conditions as `<condition> → <action>` bullets when there are several.
- A rule shared by more than one skill lives in a `CONVENTIONS*.md` section; the skill points to it (`` `CONVENTIONS-<file>.md` → "<section>" ``) instead of restating it.
- Word budgets in `scripts/validate.sh` are limits, not targets.
