# Mode: `review-pr`

Follow `../review-evidence.md`. Draft substantial, actionable comments checking every active rule (`../picking.md`) against the diff. A broken rule is a comment even when it reads as style; name it in `rule:`. Prioritize correctness, behavior, public/runtime surfaces, errors, APIs/types, defaults, migrations, critical changes, and supplied rules. Exclude praise, restatement, lint/format nits, taste, and duplicates. Keep at most 10; count extras in `dropped`.

Use optional `review_body` only for one verified whole-PR finding inherently lacking a changed-line anchor, such as a required missing changeset. Never move an invalid inline candidate there.

Each body starts with exactly one bold label:

- `**Question:**` only when complete evidence cannot explain motivation or behavior.
- `**Suggestion:**` names a better implementation. A fenced `suggestion` exactly replaces all anchored lines with preserved indentation.
- `**Issue:**` names a concrete failing input/case. Critical behavior is always an issue and suggests a `// FIXME`; without a failing case, use a question.
- `**Test:**` names the missing case for changed behavior, a fix, or a new branch; never merely asks for tests.

A diff that makes an existing doc false is an `**Issue:**` linking the doc line and saying what is false now; search and limits follow `../../../CONVENTIONS-docs.md`. Anchor on the doc line if the diff changed it, else on the added/modified code line that made it false. A pure deletion has no such line → `review_body` only if it is the one whole-PR finding, else `unverified`. A missing doc for a new feature is at most a `**Suggestion:**`.

Length and style of the body and any fenced `suggestion` follow `../../../CONVENTIONS-writing.md` (a `writing-style` input replaces it). Sources are openable links: code uses saved-SHA GitHub permalinks with repo/path/line text; others use URLs. Allow PR-repo/public sources; omit private/sign-in sources and note this in `unverified`. Never mention memory or rule IDs in `body`, or add signatures. `rule` is private to the caller's stats and never posted.

Return only:

```yaml
mode: review-pr
pr:
  owner: <owner>
  repo: <repo>
  number: <integer>
  url: <url>
head_sha: <full saved SHA>
review_body:
  kind: <Question|Suggestion|Issue|Test>
  body: |-
    **<kind>:** ...
# Omit review_body when absent.
comments:
  - path: <path>
    line: <new-side integer>
    start_line: <new-side integer or null>
    kind: <Question|Suggestion|Issue|Test>
    rule: <'[id] rule text behind this comment' (single-quoted), or null>
    body: |-
      **<kind>:** ...
dropped: <integer>
unverified:
  - <unverified evidence or rejected candidate, or omit list items>
loaded:
  - <each reference file read, relative to references/pr-oracle/>
```
