# Mode: `brief-task`

Input: ask and affected files, or `PR description` for `cops:pr-wrap-up`, and optionally `for: pr-sidekick` and `for: task-card` (both may be passed).

Return every active rule (`../picking.md`), most relevant first, with evidence and any `applies-to:` text:

```text
- [<id>] <rule>  (<evidence from the entry>, from you | team)
```

No active rules → return exactly `no relevant memory`. Relevance only orders; never drop a rule.

With `for: pr-sidekick`, the caller pastes the brief into an editing subagent's prompt, its only source of memory. List the rules only the caller can act on after the brief under `caller only:` in the same line format. `no relevant memory` then covers only the brief; still add `caller only:` when it has lines.

**Evidence.** Only with `for: task-card`, for an ask (not `PR description`), always end with one `Evidence:` line for the caller's task card, a candidate list only:

```text
Evidence: <kind> — <scenario>, <scenario> (before/after)
```

Take kinds from the surface the ask changes, never from the profile's `evidence:` line, and scenarios from the ask, at most 5 (`CONVENTIONS-evidence.md` → "Evidence scenarios"). A UI change is `ui` even in a repo with no Storybook or Playwright; an endpoint change is `api`. No UI, API, CLI or architecture surface in the ask, or no `scout-repo` in the same call: return `Evidence: none — <why>`. Missing tooling is never a reason. Apply the Component, Flag and Login and data rules there: an ask adding or removing a component, module or endpoint something else depends on adds an `architecture` scenario beside the user-facing one, and dead code with no visible change gets that scenario instead of `none`. `no relevant memory` covers only the rules. Never capture anything.

**Guide.** Only with `for: task-card` and `scout-repo` in the same call: for each profile `guides:` entry whose task matches the ask, read that guide and add one line for the caller's task card:

```text
Guide: <path> — checks: <commands or tests that must pass>; files: <files it says to add, update or regenerate>
```

Take both lists from the guide, never guessed. No entry matches → no `Guide:` line.
