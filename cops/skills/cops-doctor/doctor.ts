// Reports whether COPS is set up correctly, from the session-start hook's `COPS …` lines on stdin.
// Read-only: it reads the MEMORY.md files and runs read-only git commands, and never writes, commits or pushes memory.
// Usage: printf '%s\n' '<COPS lines>' | node doctor.ts [--verbose]

import { describeMemory, countLines, MEMORY_LIMIT } from '../../hooks/status-line.ts'
import type { MemoryUsage } from '../../hooks/status-line.ts'
import { parseMemoryGit } from '../../hooks/memory-git.ts'
import type { MemoryGit } from '../../hooks/memory-git.ts'

// The report's lines, except the pr-oracle and pr-sidekick lines the skill adds after `team:`.
// `git` is undefined when git can't say; `isWritingStyleFound` says whether the `COPS writing style:` file exists.
// configured, { personal: 17 } → 'memory: octocat · self 17/200 · team 0/200', 'username: octocat — ok',
//   'personal: users/octocat/MEMORY.md — 17/200', 'team: none — no team/MEMORY.md'
// not configured → 'memory: ✗ (off)', …, 'personal: skipped — memory is off; set COPS_MEMORY_PATH'
// verbose, git { uncommitted: 1, unpushed: 0 } → …, 'changes: 1 uncommitted, none unpushed — commit and push them in the memory repository'
export const buildReport = ({
  context,
  verbose,
  usage,
  git,
  isWritingStyleFound,
}: {
  context: string
  verbose: boolean
  usage: MemoryUsage
  git?: MemoryGit
  isWritingStyleFound: boolean
}): string[] => {
  const root = /^COPS memory root: (.+)$/m.exec(context)?.[1]
  const username = /^COPS username: (\S+)$/m.exec(context)?.[1]
  // Matches describeMemory: only the hook's `not configured` line means off; anything else without a root is a bad path.
  const memoryOff = context.includes('not configured')
  const skipped = memoryOff
    ? 'skipped — memory is off; set COPS_MEMORY_PATH'
    : 'skipped — bad path; set COPS_MEMORY_PATH to a folder inside a Git repository'
  const describeFile = ({ lines }: { lines: number }): string =>
    lines > MEMORY_LIMIT ? `${lines}/${MEMORY_LIMIT} — pr-oracle reads only the first ${MEMORY_LIMIT}; trim it` : `${lines}/${MEMORY_LIMIT}`

  const oneLevelDownFix = context.includes('COPS memory looks one level down') ? `set COPS_MEMORY_PATH to ${root}/memory` : undefined
  const personalLine = ((): string => {
    if (!root) {
      return `personal: ${skipped}`
    }
    if (!username) {
      return 'personal: skipped — no username; set COPS_USERNAME'
    }
    if (usage.personal === undefined) {
      if (oneLevelDownFix) {
        return `personal: none — no users/${username}/MEMORY.md here; ${oneLevelDownFix}`
      }
      return `personal: none — no users/${username}/MEMORY.md yet`
    }
    return `personal: users/${username}/MEMORY.md — ${describeFile({ lines: usage.personal })}`
  })()
  const teamLine = ((): string => {
    if (!root) {
      return `team: ${skipped}`
    }
    if (usage.team === undefined) {
      if (oneLevelDownFix) {
        return `team: none — no team/MEMORY.md here; ${oneLevelDownFix}`
      }
      return 'team: none — no team/MEMORY.md'
    }
    return `team: team/MEMORY.md — ${describeFile({ lines: usage.team })}`
  })()
  const lines = [
    describeMemory({ context, usage, git }),
    username ? `username: ${username} — ok` : 'username: unset — set COPS_USERNAME to your GitHub login',
    personalLine,
    teamLine,
  ]
  if (!verbose) {
    return lines
  }

  const folderLine = ((): string => {
    if (!root) {
      return memoryOff ? 'folder: off — set COPS_MEMORY_PATH' : 'folder: bad path — not a folder inside a Git repository; set COPS_MEMORY_PATH'
    }
    if (oneLevelDownFix) {
      return `folder: ${root} — no users/ or team/ here; ${oneLevelDownFix}`
    }
    return `folder: ${root} — ok`
  })()
  const changesLine = ((): string => {
    if (!root) {
      return 'changes: skipped — memory is off or the path is bad'
    }
    if (!git) {
      return `changes: unknown — git status failed in ${root}`
    }
    const uncommitted = git.uncommitted ? `${git.uncommitted} uncommitted` : 'none uncommitted'
    const unpushedCounts = git.unpushed ? `${git.unpushed} unpushed` : 'none unpushed'
    const unpushed = git.unpushed === undefined ? 'unpushed unknown (no upstream)' : unpushedCounts
    const fix = git.uncommitted || git.unpushed ? ' — commit and push them in the memory repository' : ''
    return `changes: ${uncommitted}, ${unpushed}${fix}`
  })()
  const models = /^COPS models: (.+)$/m.exec(context)?.[1]
  const writingStyle = /^COPS writing style: (.+)$/m.exec(context)?.[1]
  const writingStyleLine = ((): string => {
    if (!writingStyle) {
      return 'writing style: unknown — no COPS writing style line from the session-start hook'
    }
    if (!isWritingStyleFound) {
      return `writing style: ${writingStyle} — missing; set COPS_WRITING_STYLE to a readable file`
    }
    if (context.includes('COPS writing style unavailable')) {
      return `writing style: ${writingStyle} — COPS_WRITING_STYLE is not a readable file, so this default applies; fix COPS_WRITING_STYLE`
    }
    return `writing style: ${writingStyle} — ok`
  })()
  return [
    ...lines,
    folderLine,
    changesLine,
    models ? `models: ${models}` : 'models: unknown — no COPS models line from the session-start hook; COPS_MODEL_* set the tiers',
    writingStyleLine,
  ]
}

// Runs only as a script, not when a test imports this file. Node's modules load through getBuiltinModule
// because `claude plugin test` allows only relative and 'claude-code' imports.
if (typeof process !== 'undefined' && process.argv.at(1)?.endsWith('doctor.ts')) {
  const { execFileSync } = process.getBuiltinModule('node:child_process')
  const { readFileSync, statSync } = process.getBuiltinModule('node:fs')
  const context = readFileSync(0, 'utf8')
  const root = /^COPS memory root: (.+)$/m.exec(context)?.[1]
  const username = /^COPS username: (\S+)$/m.exec(context)?.[1]
  const writingStyle = /^COPS writing style: (.+)$/m.exec(context)?.[1]
  const lineCount = ({ file }: { file: string }): number | undefined => {
    try {
      return countLines({ text: readFileSync(file, 'utf8') })
    } catch {
      return undefined
    }
  }
  // The same read-only commands as the status line; `-- .` limits both counts to the memory folder.
  const runGit = ({ args }: { args: string[] }): string | undefined => {
    try {
      return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    } catch {
      return undefined
    }
  }
  const porcelain = root ? runGit({ args: ['--no-optional-locks', '-C', root, 'status', '--porcelain', '--untracked-files=all', '--', '.'] }) : undefined
  const ahead = root ? runGit({ args: ['-C', root, 'rev-list', '--count', '@{u}..HEAD', '--', '.'] }) : undefined
  const isWritingStyleFound = ((): boolean => {
    try {
      return writingStyle !== undefined && statSync(writingStyle).isFile()
    } catch {
      return false
    }
  })()
  const report = buildReport({
    context,
    verbose: process.argv.includes('--verbose'),
    usage: {
      personal: root && username ? lineCount({ file: `${root}/users/${username}/MEMORY.md` }) : undefined,
      team: root ? lineCount({ file: `${root}/team/MEMORY.md` }) : undefined,
    },
    git: porcelain === undefined ? undefined : parseMemoryGit({ porcelain, ahead }),
    isWritingStyleFound,
  })
  process.stdout.write(`${report.join('\n')}\n`)
}
