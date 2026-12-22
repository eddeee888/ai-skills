// What the doctor reports, worked out from the session-start hook's `COPS …` lines and what doctor.ts read on disk.

import { describeMemory, MEMORY_LIMIT, type MemoryUsage } from '../../hooks/status-line.ts'
import type { MemoryGit } from '../../hooks/memory-git.ts'

/** The session-start hook's `COPS …` lines, parsed. `hookText` keeps them as given, for describeMemory. */
export type CopsSession = {
  hookText: string
  memory: { state: 'off' } | { state: 'bad path' } | { state: 'on'; root: string }
  username?: string
  models?: string
  writingStyle?: { path: string; isUnavailable: boolean }
}

// Reads the hook's lines the way describeMemory does: only `not configured` means off, and
// anything else without a `COPS memory root:` line is a bad path.
// 'COPS memory root: /m\nCOPS username: octocat' → { memory: { state: 'on', root: '/m' }, username: 'octocat', … }
// 'COPS memory not configured: …' → { memory: { state: 'off' }, … }
// 'COPS memory unavailable: …' → { memory: { state: 'bad path' }, … }
// 'COPS writing style unavailable: …\nCOPS writing style: /p/W.md' → { writingStyle: { path: '/p/W.md', isUnavailable: true }, … }
export const parseSession = ({ text }: { text: string }): CopsSession => {
  const root = /^COPS memory root: (.+)$/m.exec(text)?.[1]
  const writingStylePath = /^COPS writing style: (.+)$/m.exec(text)?.[1]
  const memory = ((): CopsSession['memory'] => {
    if (root) {
      return { state: 'on', root }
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

/** How a COPS agent starts on this host: by name, as a general-purpose subagent, or not at all (inline). */
export type AgentState = 'ok' | 'fallback' | 'inline'

// The report as text. Default: the version, memory and agents sections. `verbose` adds a details section.
// `version` is undefined when the plugin manifest can't be read or names none.
// `git` is undefined when git can't say; `isWritingStyleFound` says whether the writing-style file exists.
// version 1.2.3, configured, { personal: 17 }, both agents ok →
//   'version: cops 1.2.3 ✅\nmemory: octocat · self 17/200 ✅ · team 0/200 ✅\nagents: pr-oracle ✅ · pr-sidekick ✅'
// no version → 'version: ❌ unknown — reinstall cops\nmemory: …'
// memory off → 'version: …\nmemory: ❌ off — set COPS_MEMORY_PATH · self skipped · team skipped\nagents: …'
// verbose → …, '\n\ndetails:\n* status line: memory: octocat · self 17/200 · team 0/200\n* folder: /m ✅\n…'
export const buildReport = ({
  version,
  session,
  verbose,
  usage,
  git,
  isWritingStyleFound,
  agents,
}: {
  version?: string
  session: CopsSession
  verbose: boolean
  usage: MemoryUsage
  git?: MemoryGit
  isWritingStyleFound: boolean
  agents: { oracle?: AgentState; sidekick?: AgentState }
}): string => {
  const { memory, username } = session
  const describeFile = ({ name, lines }: { name: string; lines: number }): string =>
    lines > MEMORY_LIMIT ? `${name} ${lines}/${MEMORY_LIMIT} ❌ pr-oracle reads only the first ${MEMORY_LIMIT}; trim it` : `${name} ${lines}/${MEMORY_LIMIT} ✅`

  const memoryHeader = ((): string => {
    if (memory.state === 'off') {
      return 'memory: ❌ off — set COPS_MEMORY_PATH'
    }
    if (memory.state === 'bad path') {
      return 'memory: ❌ bad path — set COPS_MEMORY_PATH to a folder inside a Git repository'
    }
    if (!username) {
      return 'memory: ❌ team only (no username) — set COPS_USERNAME to your GitHub login'
    }
    return `memory: ${username}`
  })()
  const memoryItems =
    memory.state === 'on'
      ? [username ? describeFile({ name: 'self', lines: usage.personal || 0 }) : 'self skipped', describeFile({ name: 'team', lines: usage.team || 0 })]
      : ['self skipped', 'team skipped']
  const describeAgent = ({ name, state }: { name: string; state?: AgentState }): string => {
    if (state === 'ok') {
      return `${name} ✅`
    }
    if (state === 'fallback') {
      return `${name} ⚠️ runs as a general subagent — reinstall cops to get the agent`
    }
    if (state === 'inline') {
      return `${name} ⚠️ inline — this host has no subagents, so skills do its work in the main chat`
    }
    return `${name} unknown`
  }
  const sections = [
    version ? `version: cops ${version} ✅` : 'version: ❌ unknown — reinstall cops',
    [memoryHeader, ...memoryItems].join(' · '),
    `agents: ${[describeAgent({ name: 'pr-oracle', state: agents.oracle }), describeAgent({ name: 'pr-sidekick', state: agents.sidekick })].join(' · ')}`,
  ].join('\n')
  if (!verbose) {
    return sections
  }

  const folderItem = memory.state === 'on' ? `folder: ${memory.root} ✅` : 'folder: none'
  const filesItems =
    memory.state === 'on'
      ? [
          username
            ? `self file: users/${username}/MEMORY.md ${usage.personal === undefined ? '— not there yet' : '✅'}`
            : 'self file: none — no username',
          `team file: team/MEMORY.md ${usage.team === undefined ? '— not there yet' : '✅'}`,
        ]
      : []
  const changesItem = ((): string => {
    if (memory.state !== 'on') {
      return 'changes: skipped'
    }
    if (!git) {
      return `changes: ❌ git status failed in ${memory.root}`
    }
    if (git.uncommitted || git.unpushed) {
      return `changes: ⚠️ ${git.uncommitted} uncommitted, ${git.unpushed || 0} unpushed — commit and push them in the memory repository`
    }
    return git.unpushed === undefined ? 'changes: none uncommitted ✅, unpushed unknown (no upstream)' : 'changes: none ✅'
  })()
  const writingStyleItem = ((): string => {
    if (!session.writingStyle) {
      return 'writing style: unknown — no COPS writing style line from the session-start hook'
    }
    if (!isWritingStyleFound) {
      return `writing style: ${session.writingStyle.path} ❌ missing — set COPS_WRITING_STYLE to a readable file`
    }
    if (session.writingStyle.isUnavailable) {
      return `writing style: ${session.writingStyle.path} ⚠️ COPS_WRITING_STYLE is not a readable file, so this default applies — fix COPS_WRITING_STYLE`
    }
    return `writing style: ${session.writingStyle.path} ✅`
  })()
  const detailItems = [
    `status line: ${describeMemory({ context: session.hookText, usage, git })}`,
    folderItem,
    ...filesItems,
    changesItem,
    session.models ? `models: ${session.models}` : 'models: unknown — no COPS models line from the session-start hook; COPS_MODEL_* set the tiers',
    writingStyleItem,
  ]
  return [sections, `details:\n${detailItems.map(item => `* ${item}`).join('\n')}`].join('\n\n')
}
