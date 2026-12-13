// What the doctor reports, worked out from the session-start hook's `COPS …` lines and what doctor.ts read on disk.

import { describeMemory, MEMORY_LIMIT, type MemoryUsage } from '../../hooks/status-line.ts'
import type { MemoryGit } from '../../hooks/memory-git.ts'

/** The session-start hook's `COPS …` lines, parsed. `hookText` keeps them as given, for describeMemory. */
export type CopsSession = {
  hookText: string
  memory: { state: 'off' } | { state: 'bad path' } | { state: 'on'; root: string; isOneLevelDown: boolean }
  username?: string
  models?: string
  writingStyle?: { path: string; isUnavailable: boolean }
}

// Reads the hook's lines the way describeMemory does: only `not configured` means off, and
// anything else without a `COPS memory root:` line is a bad path.
// 'COPS memory root: /m\nCOPS username: octocat' → { memory: { state: 'on', root: '/m', isOneLevelDown: false }, username: 'octocat', … }
// 'COPS memory not configured: …' → { memory: { state: 'off' }, … }
// 'COPS memory unavailable: …' → { memory: { state: 'bad path' }, … }
// 'COPS writing style unavailable: …\nCOPS writing style: /p/W.md' → { writingStyle: { path: '/p/W.md', isUnavailable: true }, … }
export const parseSession = ({ text }: { text: string }): CopsSession => {
  const root = /^COPS memory root: (.+)$/m.exec(text)?.[1]
  const writingStylePath = /^COPS writing style: (.+)$/m.exec(text)?.[1]
  const memory = ((): CopsSession['memory'] => {
    if (root) {
      return { state: 'on', root, isOneLevelDown: text.includes('COPS memory looks one level down') }
    }
    return text.includes('not configured') ? { state: 'off' } : { state: 'bad path' }
  })()
  return {
    hookText: text,
    memory,
    username: /^COPS username: (\S+)$/m.exec(text)?.[1],
    models: /^COPS models: (.+)$/m.exec(text)?.[1],
    writingStyle: writingStylePath ? { path: writingStylePath, isUnavailable: text.includes('COPS writing style unavailable') } : undefined,
  }
}

// The report's lines, except the pr-oracle and pr-sidekick lines the skill adds after `team:`.
// `git` is undefined when git can't say; `isWritingStyleFound` says whether the writing-style file exists.
// configured, { personal: 17 } → 'memory: octocat · self 17/200 · team 0/200', 'username: octocat — ok',
//   'personal: users/octocat/MEMORY.md — 17/200', 'team: none — no team/MEMORY.md'
// memory off → 'memory: ✗ (off)', …, 'personal: skipped — memory is off; set COPS_MEMORY_PATH'
// verbose, git { uncommitted: 1, unpushed: 0 } → …, 'changes: 1 uncommitted, none unpushed — commit and push them in the memory repository'
export const buildReport = ({
  session,
  verbose,
  usage,
  git,
  isWritingStyleFound,
}: {
  session: CopsSession
  verbose: boolean
  usage: MemoryUsage
  git?: MemoryGit
  isWritingStyleFound: boolean
}): string[] => {
  const { memory, username } = session
  const skipped =
    memory.state === 'off'
      ? 'skipped — memory is off; set COPS_MEMORY_PATH'
      : 'skipped — bad path; set COPS_MEMORY_PATH to a folder inside a Git repository'
  const describeFile = ({ lines }: { lines: number }): string =>
    lines > MEMORY_LIMIT ? `${lines}/${MEMORY_LIMIT} — pr-oracle reads only the first ${MEMORY_LIMIT}; trim it` : `${lines}/${MEMORY_LIMIT}`
  const oneLevelDownFix = memory.state === 'on' && memory.isOneLevelDown ? `set COPS_MEMORY_PATH to ${memory.root}/memory` : undefined

  const personalLine = ((): string => {
    if (memory.state !== 'on') {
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
    if (memory.state !== 'on') {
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
    describeMemory({ context: session.hookText, usage, git }),
    username ? `username: ${username} — ok` : 'username: unset — set COPS_USERNAME to your GitHub login',
    personalLine,
    teamLine,
  ]
  if (!verbose) {
    return lines
  }

  const folderLine = ((): string => {
    if (memory.state === 'off') {
      return 'folder: off — set COPS_MEMORY_PATH'
    }
    if (memory.state === 'bad path') {
      return 'folder: bad path — not a folder inside a Git repository; set COPS_MEMORY_PATH'
    }
    if (oneLevelDownFix) {
      return `folder: ${memory.root} — no users/ or team/ here; ${oneLevelDownFix}`
    }
    return `folder: ${memory.root} — ok`
  })()
  const changesLine = ((): string => {
    if (memory.state !== 'on') {
      return 'changes: skipped — memory is off or the path is bad'
    }
    if (!git) {
      return `changes: unknown — git status failed in ${memory.root}`
    }
    const uncommitted = git.uncommitted ? `${git.uncommitted} uncommitted` : 'none uncommitted'
    const unpushedCounts = git.unpushed ? `${git.unpushed} unpushed` : 'none unpushed'
    const unpushed = git.unpushed === undefined ? 'unpushed unknown (no upstream)' : unpushedCounts
    const fix = git.uncommitted || git.unpushed ? ' — commit and push them in the memory repository' : ''
    return `changes: ${uncommitted}, ${unpushed}${fix}`
  })()
  const writingStyleLine = ((): string => {
    if (!session.writingStyle) {
      return 'writing style: unknown — no COPS writing style line from the session-start hook'
    }
    if (!isWritingStyleFound) {
      return `writing style: ${session.writingStyle.path} — missing; set COPS_WRITING_STYLE to a readable file`
    }
    if (session.writingStyle.isUnavailable) {
      return `writing style: ${session.writingStyle.path} — COPS_WRITING_STYLE is not a readable file, so this default applies; fix COPS_WRITING_STYLE`
    }
    return `writing style: ${session.writingStyle.path} — ok`
  })()
  return [
    ...lines,
    folderLine,
    changesLine,
    session.models ? `models: ${session.models}` : 'models: unknown — no COPS models line from the session-start hook; COPS_MODEL_* set the tiers',
    writingStyleLine,
  ]
}
