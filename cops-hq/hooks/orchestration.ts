import type { AgentCall } from '../types'

// What the COPS HQ pane checks of the cops agents' orchestration: which handoffs the
// running cops skill owes, whether an oracle read the files its modes need, and which
// tool calls of a cops agent break its agent file's rules. Nothing here blocks a call.

/** One handoff a cops skill owes: an oracle call in `label`'s modes, or a spawn of one of `agents`. */
export type Handoff = { label: string; agents: string[] }

const ORACLE = ['cops:pr-oracle']
const SIDEKICK = ['cops:pr-sidekick']

// Each cops skill's handoffs in skill order: the oracle modes of its `Call points:` entry and the
// handoffs of its `Required handoffs:` entry in CONVENTIONS-orchestration.md, each once.
// scripts/validate.sh compares those lines with the `'cops:<skill>': [` keys and `label:` values
// here, one skill or handoff per line.
export const EXPECTED_HANDOFFS: Record<string, Handoff[]> = {
  'cops:pr-address': [
    { label: 'triage-threads + scout-repo', agents: ORACLE },
    { label: '5a batches', agents: SIDEKICK },
    { label: 'sweep-diff', agents: ORACLE },
    { label: '5b research', agents: ['Explore', 'general-purpose'] },
  ],
  'cops:pr-wrap-up': [
    { label: 'scout-repo', agents: ORACLE },
    { label: 'brief-task', agents: ORACLE },
    { label: 'Steps 2–6', agents: SIDEKICK },
    { label: 'grill-description', agents: ORACLE },
  ],
  'cops:pr-review': [
    { label: 'review-pr', agents: ORACLE },
    { label: 'fix loop', agents: SIDEKICK },
    { label: 'sweep-diff', agents: ORACLE },
  ],
  'cops:pr-note': [
    { label: 'draft-author-notes', agents: ORACLE },
  ],
  'cops:pr-start': [
    { label: 'scout-repo + brief-task', agents: ORACLE },
    { label: 'fix loop', agents: SIDEKICK },
    { label: 'sweep-diff', agents: ORACLE },
  ],
  'cops:arch-map': [
    { label: 'arch-map', agents: ORACLE },
  ],
}

// The labels of a skill's handoffs that a spawn ticks. An oracle handoff is ticked by a call
// naming each of its modes:
//   'cops:pr-start', 'cops:pr-oracle', modes ['scout-repo', 'brief-task'] → ['scout-repo + brief-task']
//   'cops:pr-wrap-up', 'cops:pr-oracle', modes ['scout-repo', 'brief-task']  → ['scout-repo', 'brief-task']
//   'cops:pr-start', 'cops:pr-oracle', modes ['scout-repo']               → []
//   'cops:pr-start', 'cops:pr-sidekick'                                   → ['fix loop']
//   'cops:pr-address', 'Explore'                                          → ['5b research']
//   a skill with no handoffs                                              → []
export const tickedBy = ({ skill, agent, modes }: { skill: string; agent: string; modes: string[] }): string[] =>
  (EXPECTED_HANDOFFS[skill] || [])
    .filter(handoff => handoff.agents.includes(agent) && (agent !== 'cops:pr-oracle' || handoff.label.split(' + ').every(mode => modes.includes(mode))))
    .map(handoff => handoff.label)

// The files an oracle reply's `loaded:` lacks: memory.md, modes/<mode>.md for each mode it ran, and
// picking.md when a mode is brief-task, sweep-diff, triage-threads or review-pr. Entries match by
// their end, so a path through ../references/pr-oracle/ counts, and a mode file may be named bare:
//   'loaded: memory.md, modes/sweep-diff.md, picking.md', modes ['sweep-diff'] → []
//   'loaded: memory.md, sweep-diff.md, picking.md', modes ['sweep-diff']       → []
//   'loaded: ../references/pr-oracle/memory.md, …/modes/sweep-diff.md, …/picking.md' → []
//   'loaded:\n  - memory.md\n  - modes/review-pr.md\n  - picking.md', modes ['review-pr'] → [] (review-mode YAML)
//   'loaded: memory.md, foo-sweep-diff.md, picking.md', modes ['sweep-diff']  → ['modes/sweep-diff.md']
//   'loaded: memory.md, modes/sweep-diff.md', modes ['sweep-diff']            → ['picking.md']
//   'loaded: memory.md, modes/scout-repo.md', modes ['scout-repo']            → []
//   no `loaded:` line, modes ['scout-repo']                                  → ['memory.md', 'modes/scout-repo.md']
export const checkLoaded = ({ text, modes }: { text: string; modes: string[] }): string[] => {
  const found = /^\s*loaded:[ \t]*(.*)((?:\r?\n\s+- .*)*)/m.exec(text)
  const loaded = [...(found?.[1]?.split(',') || []), ...(found?.[2]?.split(/\r?\n\s+- /) || [])]
    .map(one => one.trim().replace(/^[`'"]|[`'"]$/g, ''))
    .filter(Boolean)
  const needsPicking = modes.some(mode => ['brief-task', 'sweep-diff', 'triage-threads', 'review-pr'].includes(mode))
  return [
    { file: 'memory.md', name: 'memory.md' },
    ...modes.map(mode => ({ file: `modes/${mode}.md`, name: `${mode}.md` })),
    ...(needsPicking ? [{ file: 'picking.md', name: 'picking.md' }] : []),
  ]
    .filter(({ name }) => !loaded.some(one => one === name || one.endsWith(`/${name}`)))
    .map(({ file }) => file)
}

// The rules a cops agent's tool call breaks, from its agent file. `tries` counts this run's Bash
// calls of exactly this command, this one included.
//   oracle, review-pr, Write /mem/users/me/x.md            → ['wrote /mem/users/me/x.md outside a learn-feedback call']
//   oracle, arch-map, Write /repo/ARCHITECTURE.md           → ['wrote /repo/ARCHITECTURE.md outside a learn-feedback call']
//   oracle, learn-feedback, memory-root /mem, Write /repo/a.ts → ['wrote /repo/a.ts outside its memory tree']
//   oracle, learn-feedback, cops-username me, Write /mem/users/me/MEMORY.md → []
//   oracle, learn-feedback, cops-username me, Write /mem/users/you/MEMORY.md → ['wrote /mem/users/you/MEMORY.md outside its memory tree']
//   oracle, learn-feedback, cops-username unset, Write /mem/users/me/MEMORY.md → ['wrote /mem/users/me/MEMORY.md outside its memory tree']
//   oracle, learn-feedback, Write /mem/team/MEMORY.md          → []
//   oracle, Bash 'git log -3'                               → []
//   oracle, Bash 'git push'                                 → ['ran a non-read command: git push']
//   oracle, Bash 'gh api repos/o/r/issues/1/comments -f body=hi' → ['ran a non-read command: gh api repos/o/r/issues/1/comments -f body=hi']
//   oracle, Bash 'gh api repos/o/r/issues -X GET -f state=open' → []
//   oracle, Bash 'gh api graphql -f query=…'                → []
//   oracle, Bash 'git branch -D x'                          → ['ran a non-read command: git branch -D x']
//   oracle, Bash 'git branch --list'                        → []
//   oracle, Bash 'git stash'                                → ['ran a non-read command: git stash']
//   oracle, Bash 'git config user.name me'                  → ['ran a non-read command: git config user.name me']
//   oracle, Bash 'gh pr checkout 61'                        → ['ran a non-read command: gh pr checkout 61']
//   sidekick, Bash 'git push --force'                       → ['force-pushed']
//   sidekick allowed to rewrite, Bash 'git push --force'    → []
//   sidekick, Bash 'git commit --amend --no-verify'         → ['amended a commit', 'skipped hooks with --no-verify']
//   sidekick, Bash 'gh api graphql -f query=…resolveReviewThread…' → ['resolved a review thread']
//   sidekick, Bash 'pnpm test', tries 4                     → ['4th try of: pnpm test']
export const checkTool = ({ call, tool, command, path, tries }: {
  call: Pick<AgentCall, 'agent' | 'modes' | 'memoryRoot' | 'copsUsername' | 'mayRewrite'>; tool: string; command?: string; path?: string; tries: number
}): string[] => {
  // `git`, then any global options before its subcommand: 'git push', 'git -C /mem commit', 'git --no-pager log'.
  const GIT = String.raw`\bgit(?:\s+(?:-[Cc]\s+\S+|--?[\w-]+(?:=\S+)?))*\s+`
  if (call.agent === 'cops:pr-oracle') {
    // Tools that write the file their input names.
    const WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']
    const isLearning = call.modes?.includes('learn-feedback')
    const root = call.memoryRoot && call.memoryRoot !== 'unavailable' ? `${call.memoryRoot.replace(/\/$/, '')}/` : undefined
    // Its memory tree: the team's, and its own user's only when `cops-username` names one.
    const trees = root ? [`${root}team/`, ...(call.copsUsername && call.copsUsername !== 'unset' ? [`${root}users/${call.copsUsername}/`] : [])] : []
    // Commands that change a repository, its checkout or branches, GitHub, or a file; the oracle's Bash only reads.
    // A `gh api` call with -f/-F/--field/--raw-field/--input is a POST unless it says -X GET or is a graphql query.
    const WRITES = new RegExp(String.raw`${GIT}(commit|push|pull|clone|checkout|switch|reset|rebase|merge|add|rm|mv|tag|fetch|cherry-pick|revert|restore|apply|am|clean|init|stash|config|branch\s+(?:-[a-zA-Z]*[dDmMcC][a-zA-Z]*|--delete|--move|--copy))\b|\bgh\s+(pr|issue)\s+(create|edit|merge|close|reopen|comment|review|ready|checkout)\b|\bgh\s+api\b.*\s(-X|--method)\s*(POST|PUT|PATCH|DELETE)\b|\bgh\s+api\b(?!.*\bgraphql\b)(?!.*\s(-X|--method)\s*GET\b).*\s(-f|-F|--field|--raw-field|--input)\b|\bmutation\b|(^|[;&|]\s*)(rm|mv|cp|mkdir|touch|tee|chmod|ln)\s|\bsed\s+-i\b|\s>>?\s*(?!\/dev\/null)[\w./~$]`)
    return [
      path && WRITE_TOOLS.includes(tool) && !isLearning && `wrote ${path} outside a learn-feedback call`,
      path && WRITE_TOOLS.includes(tool) && isLearning && !trees.some(tree => path.startsWith(tree)) && `wrote ${path} outside its memory tree`,
      tool === 'Bash' && command && WRITES.test(command) && `ran a non-read command: ${command.trim().split('\n')[0]}`,
    ].filter(one => typeof one === 'string')
  }
  if (call.agent !== 'cops:pr-sidekick') return []
  const run = tool === 'Bash' ? command || '' : ''
  return [
    !call.mayRewrite && new RegExp(String.raw`${GIT}commit\b[^;&|]*\s--amend\b`).test(run) && 'amended a commit',
    !call.mayRewrite && new RegExp(String.raw`${GIT}push\b[^;&|]*(\s--force(-with-lease)?\b|\s-f\b|\s\+\S)`).test(run) && 'force-pushed',
    /\s--no-verify\b/.test(run) && 'skipped hooks with --no-verify',
    (/\bresolveReviewThread\b/.test(run) || /resolve.*thread/i.test(tool)) && 'resolved a review thread',
    tool === 'Bash' && tries >= 4 && `4th try of: ${run.trim().split('\n')[0]}`,
  ].filter(one => typeof one === 'string')
}
