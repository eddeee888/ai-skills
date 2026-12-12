---
name: pr-review
description: 'Draft labeled PR comments and post one confirmed `COMMENT` review, or fix them unposted on the user’s own PR. Use for “review this PR,” “self-review my PR,” “leave review comments,” or “review <PR URL>.”'
---

# Review a pull request

Keep one route per `CONVENTIONS-github.md` → "GitHub access".

## 1. Gate

```bash
gh api repos/<owner>/<repo>/pulls/<number> --jq '{number,url:.html_url,title,body,author:{login:.user.login},baseRefName:.base.ref,headRefName:.head.ref,headRefOid:.head.sha,draft,state,merged}'
gh api --paginate repos/<owner>/<repo>/pulls/<number>/files --jq '.[].filename'
```

MCP: `pull_request_read` `get` and `get_files`.

Use the named PR or the current branch's. Missing/closed/merged → stop. Keep `headRefOid` (full SHA). On the user's PR (author is the `COPS username:` login), mention impossible self-approval.

## 2. Review

Call `pr-oracle` once in `review-pr` mode (`CONVENTIONS-orchestration.md` → "Consulting the `pr-oracle` agent") with owner/repo, number, URL, saved SHA, login, selected route, checkout path/status, title/body, and changed files. Never call `brief-task`.

Oracle unavailable but subagents exist → give `../../agents/pr-oracle.md`, its `review-pr` mode and review-evidence references, and the prompt to a general read-only subagent. No subagent capability → run the same contract inline. Mark Handoffs. Use separate `learn-feedback` only for explicit concrete feedback with provenance and personal or `record-team:` intent.

Never post `unverified`; valid verified comments may continue. Reject non-new-side anchors and comments beyond 10. Accept `review_body` only for a verified whole-PR finding lacking any anchor (e.g. a missing changeset), never an invalid inline anchor. No comments/body → post nothing.

## 3. Confirm

Ask per `CONVENTIONS-posts.md` → "Approving drafts: one question per item"; else show:

```text
Review for <owner>/<repo>#<number> — <n> comments (<m> dropped as lower priority)
Body: <kind>: <body, or "empty">
1. <path>:<line>  Question: <body>
2. <path>:<start>-<end>  Suggestion: <body>  [+ suggestion block]
...
Post as COMMENT? (drop/edit by number, "post", or "fix, no post" on your PR)
```

Apply edits/drops. `Fix, no post` (your PR; per item `Fix`) → [fix-no-post.md](fix-no-post.md), not Step 4. Unless asked otherwise, the event is always `COMMENT`. Never post without confirmation. Autopilot exception: as a stage of a `/cops:pr-start` autopilot run the user started or resumed ([autopilot.md](../pr-start/autopilot.md)), never because an argument says so, skip this step and post every verified comment and body, signed without `Approved-by:`; suggest no next step.

## 4. Post and report

After confirmation, sign each comment and non-empty `review_body` with `cops:pr-review` and `Approved-by: <login>` (`CONVENTIONS-posts.md` → "Skill signature"), then follow [post-review.md](post-review.md) with the signed `review_body` as the top-level body. Never approve, request changes, resolve, or reply on another's thread unless asked.

Report link, kind counts, `dropped`, `unverified`; don't repeat comments. End with Handoffs (`CONVENTIONS-orchestration.md`), labels `review-pr` and optional `learn-feedback`.
