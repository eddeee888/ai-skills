---
name: pr-note
description: 'Leave reasoning as inline comments on the user’s own open PR before others comment. `Note:` explains unspecified choices; `Drive-by:` explains retained out-of-scope changes. Skips reasoning already in the PR or commits, posts one `COMMENT` review after confirmation. Use for “leave notes on my PR,” “explain choices in this PR,” “annotate my PR,” or when finishing an implementation PR.'
---

# Leave author notes on a first implementation

Pick and keep one route exactly as `CONVENTIONS-github.md` → "GitHub access" says.

## 1. Gate

```bash
gh api repos/<owner>/<repo>/pulls/<number> --jq '{number,url:.html_url,title,body,author:{login:.user.login},headRefOid:.head.sha,state,merged}'
gh api --paginate repos/<owner>/<repo>/pulls/<number>/files --jq '.[].filename'
```

Use the named PR, else the current branch's. Stop when:

- no PR exists, or it is closed or merged;
- `author.login` differs from the `COPS username:` login (unset → ask the user once)—suggest `/cops:pr-review` (`/pr-review` on Cursor);
- any review thread contains a comment by someone else—review has started.

Fetch all review comments per `CONVENTIONS-github.md` → "GitHub access". Keep the full `headRefOid`, changed files, task sources, and lines covered by the user's existing `Note:`/`Drive-by:` comments. Never edit code, metadata, or threads.

## 2. Memory consent

The drafting mode applies active memory itself. Do not call `brief-task` or `scout-repo`. If the user explicitly asked to remember concrete feedback, call `learn-feedback` separately with provenance and personal or `record-team:` intent.

## 3. Draft

Read [draft.md](draft.md) and follow its "Draft" section. Drafting must run through `pr-oracle` mode `draft-author-notes`; its fallback rules preserve the same contract. If it reports `task source required`, ask what the PR is for and rerun with that answer.

No comments → post nothing; report `nothing unexplained` or the `remove-instead` entries.

## 4. Confirm

Before writing, ask per `CONVENTIONS-posts.md` → "Approving drafts: one question per item". Without that tool, show:

```text
Notes for <owner>/<repo>#<number> — <n> comments (<m> dropped as lower priority)
1. <path>:<line>  Note: <body>
2. <path>:<start>-<end>  Drive-by: <body>
...
Unexplained drive-bys you may want to remove: <path:line — reason, or "none">
Post as COMMENT? (drop/edit by number, or "post")
```

Apply edits/drops. Never post without confirmation. Autopilot exception: as a stage of a `/cops:pr-start` autopilot run the user started or resumed ([autopilot.md](../pr-start/autopilot.md)), never because an argument says so, skip this step and post every drafted comment, signed without `Approved-by:`. `task source required` there is a stop.

## 5. Post and report

After confirmation, follow draft.md's "Post" section: sign each comment with `cops:pr-note` and `Approved-by: <login>` (`CONVENTIONS-posts.md` → "Skill signature") and post at most 10 comments as exactly one `COMMENT` review, with an empty top-level body.

Report the review link, kind counts, `dropped`, rejected/not-posted anchors, and `unverified`; don't repeat the comments. A pending-review failure is reported and left untouched. End with `CONVENTIONS-orchestration.md` → "Handoffs in the final report", labels `draft-author-notes` and `learn-feedback` when run.
