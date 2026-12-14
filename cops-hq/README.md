# COPS HQ (`cops-hq`)

The Claude Code status line, rule band and COPS HQ pane for [`cops`](../cops/README.md). It is one hooks module, [`hooks/cops-hq.tsx`](hooks/cops-hq.tsx), and nothing else: no skills or agents.

It is a plugin of its own because Claude Code cloud sessions turned `cops` off while it shipped this module, taking every `cops:*` skill down with it ([#172](https://github.com/eddeee888/ai-skills/issues/172)). Install it next to `cops` on desktop or CLI Claude Code; leave it out where hooks modules can't run.

## Setup

```text
/plugin install cops-hq
```

Give it the same `memory_path` and `username` settings as `cops`. It reads memory with its own copy of `cops`'s session-start script, [`hooks/memory-context.sh`](hooks/memory-context.sh), so it shows the same state.

## Status line

In Claude Code, `cops-hq` adds a status line entry that shows the memory state and how full each `MEMORY.md` is, for example (Claude Code labels the entry `cops-hq`):

```text
memory: octocat · self 12/200 · team 40/200 · 1 uncommitted · 2 unpushed
```

- **State:** `memory: <login>`, `memory: team only (no username)` (team memory only, so no `self` count), `memory: ✗ (off)` (no path configured), or `memory: ✗ (bad path)` (the path isn't a folder inside a Git repository). It comes from the same script as the session-start hook, so the two always agree.
- **Capacity:** `self <personal>/200 · team <team>/200`, the lines in your personal and the team `MEMORY.md` out of the 200 that `pr-oracle` reads. A missing file counts as 0. A toast warns once per session when either file reaches 180 lines.
- **Git:** `<n> uncommitted` and `<n> unpushed`, from `git status --porcelain -- .` and `git rev-list --count @{u}..HEAD -- .` in the memory folder; a zero count is left out, a branch with no upstream shows no unpushed part, and a failing git command drops only these parts. COPS never fetches, pulls, commits or pushes it. A toast at session end says when changes are uncommitted.

It refreshes at session start, every two minutes, and after a `learn-feedback` call. Where the status line isn't shown, `/cops:cops-doctor --verbose` prints the same memory line.

## Rule band

In Claude Code, when you type a prompt with a rule-like sentence — one that opens with "from now on", "always", "never", "don't ever", or "stop doing" — `cops-hq` shows that sentence in a band above the prompt with three buttons:

- **Remember personally** puts `Remember this rule: <sentence>` in the prompt box.
- **Record for team** puts `record-team: <sentence>` in the prompt box.
- **Dismiss** clears the offer.

You edit and send the filled prompt yourself; the band never writes memory or calls `learn-feedback`. It stays quiet for prompts that already say "remember" or `record-team:`, slash commands, prompts that didn't come from you (a plugin's, a scheduled task's), and sessions where memory is off.

## What the Claude Code mod does

The hooks module [`hooks/cops-hq.tsx`](hooks/cops-hq.tsx) draws the COPS HQ pane and the status line. It runs only in Claude Code.

- **Programs it starts.** Each runs through Claude Code's process API (`process.run`) with a 15-second limit, and a failure leaves the last view up. They all go through one helper in `hooks/cops-hq.tsx`, so the commands are listed here in full rather than spelled out at the call; this is every program the mod runs, and none is built from what you type or from conversation text:
  - `git rev-parse --abbrev-ref HEAD` — tells whether the working directory is a git repository, for the Threads section.
  - `gh pr view --json number,url,state,isDraft` — finds the current branch's PR, for the Threads heading and the `Next:` line.
  - `gh api graphql -F owner={owner} -F name={repo} -F number=<n> -f query=<review-threads query>` — reads the PR's review threads, for the Threads section.
  - `gh pr ready <n>` — marks the current branch's PR ready for review, only when you press **Mark ready** on a finished autopilot card.
  - `git remote get-url origin` — names the repository (`ai-skills#59`) on lines collected into the memory inbox.
  - `bash <plugin>/hooks/memory-context.sh claude <memory_path> <username>` — asks the plugin's own script whether memory is on and where its root is, for the status line, the Rules and Inbox sections, and the rule band.
  - `git --no-optional-locks -C <memory root> status --porcelain --untracked-files=all -- .` — counts uncommitted changes in the memory folder, for the status line and the session-end toast.
  - `git -C <memory root> rev-list --count @{u}..HEAD -- .` — counts unpushed commits that touch the memory folder, for the status line.
- **What it sends out.** Only the three `gh` commands above reach the network, and they send only what reading the current PR and its review threads takes, plus the PR number when you press **Mark ready**, to GitHub's API. Your conversation and local data (prompts, agent calls, skill runs, memory files) stay on your machine and are read only to draw the pane and the status line; the `prompt.submit` hook reads what you type only to spot a rule you ask to remember, and that text is never put into a command's arguments. The git commands and `memory-context.sh` run locally; the memory repository is only read, never fetched, pulled, committed or pushed. The mod reads two kinds of local file (`fs.read`): the personal and team `MEMORY.md` under the memory root, to count and match remembered rules, and the `cops-hq` plugin's own `plugin.json`, for the version on the Stats tab. Nothing it reads goes into a command's arguments, so none of it leaves through the process API (`process.run`).
- **Credentials.** It uses your existing `gh` login through the `gh` CLI. It reads and stores no token itself; without a `gh` login, the Threads section says so.
- **Its hooks.** It hooks `command.run`, `agent.spawn`, `tool.call`, `skill.prompt` and `prompt.submit`, among others (`session.start`, `session.end`, `turn.complete`, `ui.close` and `ui.render`). They record activity for the pane and pass each event on unchanged, with two exceptions: `/cops-hq`, the plugin's own command, is answered by the plugin (it opens the pane), and while a rule offer is pending the band above the prompt draws the plugin's "Remember …?" row. It never makes a permission decision: it never denies or allows a command, tool call, skill, agent or prompt. It keeps its own state, such as the activity, inbox and usage totals, in Claude Code's per-plugin store.

## COPS HQ pane

In Claude Code, a pane with a Threads section (its `Next:` line sits right under the heading, or under the waiting text on a branch without a PR), a separator, an Activity section, and a third section while the memory inbox holds lines, opens by itself when a review thread needs you or a `cops` agent starts. Close it and it stays closed for the session; `/cops-hq` opens it again, even while Claude is working. In a terminal narrower than 144 columns, a pane that opens by itself waits until the terminal widens; `/cops-hq` shows it at any width.

- **Threads:** the open review threads on the current branch's PR, grouped by whose move it is. The `PR #<n>` heading links to the PR, and each thread's `path:line` links to its last comment. A merged or closed PR is marked in the heading (`PR #7 (merged)`), and its threads don't open the pane by themselves. **Needs you** means a reviewer commented last; **waiting on reviewer** means the PR author did. Outdated threads are marked. Press `[ ]` beside a thread to mark it handled locally; the marks clear after the next successful `git push`. Resolved threads are left out, and so are your own `Note:` / `Drive-by:` threads once you 👍 them (they return if someone replies). It needs `gh` logged in; without it, the section says so.
- **Next:** the cops skill that fits the branch's PR right now, with why, and a **Use** button that puts it in the prompt box (when it can't, a toast names the skill to type). `/cops:pr-start` on a branch without a PR or whose PR is merged or closed, `/cops:pr-review` on someone else's PR, and on your own `/cops:pr-address` while threads need you (threads marked handled don't count). Before anyone has reviewed your PR or you've left notes, it walks the lifecycle: `/cops:pr-review` to self-review, then `/cops:pr-wrap-up` once a `pr-review` has run this session, then `/cops:pr-note` once a `pr-wrap-up` has. Otherwise it's left out, as it is when `gh` can't say who you are. The pane can't see whether a description is stale, so it suggests `pr-wrap-up` only at that step. When that skill already ran this session, the line says which run (`ran as 2.`).
- **Autopilot card:** while an [autopilot](../cops/README.md#autopilot) run is on the branch's PR, a card under the heading takes the `Next:` line's place, with one row per step (fix, the four skills, ready). A stop reads `■ stopped at <step>` with a **Pick up** button that puts the stage's command in the prompt box. When all four skills ran and the PR is still a draft, the card reads `✓ finished · still a draft` with a **Mark ready** button: it runs `gh pr ready <n>`, toasts the result, and reads the PR again. It doesn't look at the banner's checkbox.
- **Activity:** every skill that ran this session, cops or not, with the agent calls each one made nested under it, so you can cross-check what ran against the `Next:` line:

  ```text
  Activity · 2 skills · 3 agents
  1. /cops:pr-review https://github.com/o/r/pull/7 · you · 3m ago
     ✓ 🔮 Oracle · haiku · review-pr · 40s · 30k tokens · 4 findings
  2. /cops:pr-address · model · just now
     ✓ 🔮 Oracle · inherit (claude-opus-5-5) · triage-threads + scout-repo · 20s · 12k tokens · …
     ⠋ 🦸 Sidekick · sonnet · 6 rules
  ```

  - Skill rows are numbered in order (`1.`, `2.`), the command in bold, with its arguments, who started them, and when: `you` typed the slash command, `model` means Claude called it, and `preloaded` means it came another way, such as a subagent's preloaded skill. A row tagged `(source:typed)` or `(source:tool.call)` was recorded from the typed command or the Skill call, because a managed plugin seated above cops (as on a team organization) kept its `skill.prompt` hook from running.
  - An agent call sits under the latest skill that started before it; calls made before any skill come first, unindented. Any agent gets a row with its status, the model it ran with (the call's model alias, or `inherit (<model id>)` when the call set none, bare `inherit` when no id is known), time, tokens and outcome (`✓ Explore · inherit · 3s · 12k tokens · …`); only a cops agent opens the pane by itself. Each `cops:pr-oracle` (🔮 Oracle) and `cops:pr-sidekick` (🦸 Sidekick) call shows what it was given and what it returned:
    - Oracle: its mode;
    - Sidekick: how many rules its `Rules that apply:` line carried and how many deviations it reported (`6 rules · 1 deviation`), and a red warning if its prompt carried `memory-root`, which it must never get;
    - for both: the outcome (`CHECKPOINT_FOUND <sha>`, `CHECKPOINT_NOT_FOUND`, `pushed <sha>`, `committed <sha>`, a findings count, or the first line), the time taken, and the tokens used. Each row starts with its status: a spinner while the call runs, `✓` when it's done, `✗` when it failed. Calls run in the foreground unless you ask for background; a background call shows as running in the background, then flips to `✓` (or `✗` if stopped) with its run time and outcome when the agent ends, but never shows tokens.
- **Inbox:** while memory is on, the `memory-candidate:`, `promote:`, `conflict:` and `open:` lines cops agents return, each once, with the repository and PR they came from (e.g. `· ai-skills#59`). `open:` lines stay for the session; the rest are kept across sessions. **Park as candidate** (a `triage-threads` candidate) or **Remember** (a `grill-description` one) puts the matching request in the prompt box and clears the line; **Drop** clears it, and the same line isn't collected again, even in later sessions. It never writes memory.
- **Rules:** while memory is on, an **HQ | Rules | Stats** tab row tops the pane. Rules lists remembered rules a `brief-task`, `sweep-diff`, `review-pr`, `grill-description` or `triage-threads` reply hasn't cited, or a `pr-sidekick` reply's `applied:` line hasn't named, in 30 days (or ever), each with a **Prune** button that puts a `learn-feedback` prune request in the prompt box, and rules cited or applied 5+ times in 30 days as CLAUDE.md candidates, with counts and when each was last seen, e.g. `seen 5× · flagged 3× · matched 2× · last seen 2d ago`, where `flagged` counts the `sweep-diff` and `grill-description` replies that flagged the rule and `matched` counts the `triage-threads` replies that matched the rule to a review thread, each shown once it is above 0 and counted per reply; the counts are kept across sessions. It never writes memory.
- **Stats:** the third tab. It starts with a `COPS HQ <version>` line (e.g. `COPS HQ 0.1.14`), read from the `cops-hq` plugin's manifest and left out if the manifest can't be read. Its **Usage** section shows, for each pr-oracle mode set (`scout-repo + brief-task`) and pr-sidekick job (`fix loop`), how many calls finished, the average time and tokens per call, and the model(s) they ran on, most tokens first; the totals are kept across sessions, with a **since** date. **Reset** clears them at once, without a confirm step. Only calls that finish with a token count are counted; failed, background and otherwise unfinished calls aren't. It never writes memory.

Claude Code can run subagents in the background, which hides details such as token usage (a background row never shows tokens, and Stats leaves it out). To keep them in the foreground, set `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` in your shell or under `env` in `settings.json` and start a new session; this also turns off background Bash commands and Ctrl+B backgrounding.

The threads refresh at session start, after Bash commands that switch, commit, push, or pull branches or run `gh pr`, and every two minutes. No model is called; the grouping comes from who commented last.

All three live in one hooks module, [`hooks/cops-hq.tsx`](hooks/cops-hq.tsx). What they say is worked out in [`hooks/status-line.ts`](hooks/status-line.ts), [`hooks/pr-panel.ts`](hooks/pr-panel.ts), [`hooks/memory-inbox.ts`](hooks/memory-inbox.ts) and [`hooks/rule-band.ts`](hooks/rule-band.ts), plus [`hooks/autopilot-chain.ts`](hooks/autopilot-chain.ts) for the autopilot strip. Cursor doesn't load the module.
