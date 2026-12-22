import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

// cops has no hooks module, so `claude plugin test` can't run it; these run on `node --test`.
const expect = (actual: unknown) => ({
  toBe: (expected: unknown) => assert.equal(actual, expected),
  toEqual: (expected: unknown) => assert.deepEqual(actual, expected),
})
import type { MemoryGit } from '../../hooks/memory-git.ts'
import { describeMemory, type MemoryUsage } from '../../hooks/status-line.ts'
import { buildReport, parseSession } from './report.ts'

const configured = [
  'COPS memory root: /memory',
  'COPS username: octocat',
  'COPS models: light=haiku standard=sonnet deep=opus',
  'COPS writing style: /plugin/CONVENTIONS-writing.md',
].join('\n')
const noUsername = [
  'COPS memory root: /memory',
  'COPS username unset: COPS_USERNAME is missing or not a GitHub login, so personal memory is skipped.',
].join('\n')
const off = 'COPS memory not configured: COPS_MEMORY_PATH is unset, so pr-oracle runs without memory.\nCOPS username: octocat'
const badPath = 'COPS memory unavailable: the configured path is not a folder inside a Git repository.\nCOPS username: octocat'
const unreadable = `${configured}\nCOPS writing style unavailable: COPS_WRITING_STYLE does not name a readable file.`

describe('parseSession', () => {
  test('reads each COPS line', () => {
    const text = `${configured}\nCOPS writing style unavailable: COPS_WRITING_STYLE does not name a readable file.`
    expect(parseSession({ text })).toEqual({
      hookText: text,
      memory: { state: 'on', root: '/memory' },
      username: 'octocat',
      models: 'light=haiku standard=sonnet deep=opus',
      writingStyle: { path: '/plugin/CONVENTIONS-writing.md', isUnavailable: true },
    })
  })

  test('memory off, bad path and no other lines', () => {
    expect(parseSession({ text: off })).toEqual({
      hookText: off,
      memory: { state: 'off' },
      username: 'octocat',
      models: undefined,
      writingStyle: undefined,
    })
    expect(parseSession({ text: '' })).toEqual({
      hookText: '',
      memory: { state: 'bad path' },
      username: undefined,
      models: undefined,
      writingStyle: undefined,
    })
  })
})

describe('buildReport', () => {
  test('configured with personal and team memory', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: false, usage: { personal: 17, team: 40 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 40/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅`)
  })

  test('an unknown version, with the rest of the report', () => {
    expect(buildReport({ session: parseSession({ text: configured }), verbose: false, usage: { personal: 17, team: 40 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: ❌ unknown — reinstall cops
memory: octocat · self 17/200 ✅ · team 40/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅`)
  })

  test('a missing team file counts as 0 lines, like the status line', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: false, usage: { personal: 17 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 0/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅`)
  })

  test('a MEMORY.md over the limit', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: false, usage: { personal: 205, team: 201 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 205/200 ❌ pr-oracle reads only the first 200; trim it · team 201/200 ❌ pr-oracle reads only the first 200; trim it
agents: pr-oracle ✅ · pr-sidekick ✅`)
  })

  test('username unset', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: noUsername }), verbose: false, usage: { team: 3 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: ❌ team only (no username) — set COPS_USERNAME to your GitHub login · self skipped · team 3/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅`)
  })

  test('memory off', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: off }), verbose: false, usage: {}, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: ❌ off — set COPS_MEMORY_PATH · self skipped · team skipped
agents: pr-oracle ✅ · pr-sidekick ✅`)
  })

  test('bad path', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: badPath }), verbose: false, usage: {}, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: ❌ bad path — set COPS_MEMORY_PATH to a folder inside a Git repository · self skipped · team skipped
agents: pr-oracle ✅ · pr-sidekick ✅`)
  })

  test('agents that fall back or run inline', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: false, usage: { personal: 17 }, isWritingStyleFound: true, agents: { oracle: 'fallback', sidekick: 'inline' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 0/200 ✅
agents: pr-oracle ⚠️ runs as a general subagent — reinstall cops to get the agent · pr-sidekick ⚠️ inline — this host has no subagents, so skills do its work in the main chat`)
  })

  test('agents not passed', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: false, usage: { personal: 17 }, isWritingStyleFound: true, agents: {} })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 0/200 ✅
agents: pr-oracle unknown · pr-sidekick unknown`)
  })

  test('verbose adds the details', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: true, usage: { personal: 17 }, git: { uncommitted: 0, unpushed: 0 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 0/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅

details:
* status line: memory: octocat · self 17/200 · team 0/200
* folder: /memory ✅
* self file: users/octocat/MEMORY.md ✅
* team file: team/MEMORY.md — not there yet
* changes: none ✅
* models: light=haiku standard=sonnet deep=opus
* writing style: /plugin/CONVENTIONS-writing.md ✅`)
  })

  test('verbose names memory changes, with the status line text', () => {
    const usage: MemoryUsage = { personal: 17, team: 40 }
    const git: MemoryGit = { uncommitted: 2, unpushed: 1 }
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: true, usage, git, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 40/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅

details:
* status line: ${describeMemory({ context: configured, usage, git })}
* folder: /memory ✅
* self file: users/octocat/MEMORY.md ✅
* team file: team/MEMORY.md ✅
* changes: ⚠️ 2 uncommitted, 1 unpushed — commit and push them in the memory repository
* models: light=haiku standard=sonnet deep=opus
* writing style: /plugin/CONVENTIONS-writing.md ✅`)
  })

  test('verbose names a missing upstream', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: true, usage: { personal: 17, team: 40 }, git: { uncommitted: 0 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 40/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅

details:
* status line: memory: octocat · self 17/200 · team 40/200
* folder: /memory ✅
* self file: users/octocat/MEMORY.md ✅
* team file: team/MEMORY.md ✅
* changes: none uncommitted ✅, unpushed unknown (no upstream)
* models: light=haiku standard=sonnet deep=opus
* writing style: /plugin/CONVENTIONS-writing.md ✅`)
  })

  test('verbose names a failing git', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: true, usage: { personal: 17, team: 40 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 40/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅

details:
* status line: memory: octocat · self 17/200 · team 40/200
* folder: /memory ✅
* self file: users/octocat/MEMORY.md ✅
* team file: team/MEMORY.md ✅
* changes: ❌ git status failed in /memory
* models: light=haiku standard=sonnet deep=opus
* writing style: /plugin/CONVENTIONS-writing.md ✅`)
  })

  test('verbose says when the writing style file is missing', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: configured }), verbose: true, usage: { personal: 17, team: 40 }, git: { uncommitted: 0, unpushed: 0 }, isWritingStyleFound: false, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 40/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅

details:
* status line: memory: octocat · self 17/200 · team 40/200
* folder: /memory ✅
* self file: users/octocat/MEMORY.md ✅
* team file: team/MEMORY.md ✅
* changes: none ✅
* models: light=haiku standard=sonnet deep=opus
* writing style: /plugin/CONVENTIONS-writing.md ❌ missing — set COPS_WRITING_STYLE to a readable file`)
  })

  test('verbose says when COPS_WRITING_STYLE is unreadable', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: unreadable }), verbose: true, usage: { personal: 17, team: 40 }, git: { uncommitted: 0, unpushed: 0 }, isWritingStyleFound: true, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: octocat · self 17/200 ✅ · team 40/200 ✅
agents: pr-oracle ✅ · pr-sidekick ✅

details:
* status line: memory: octocat · self 17/200 · team 40/200
* folder: /memory ✅
* self file: users/octocat/MEMORY.md ✅
* team file: team/MEMORY.md ✅
* changes: none ✅
* models: light=haiku standard=sonnet deep=opus
* writing style: /plugin/CONVENTIONS-writing.md ⚠️ COPS_WRITING_STYLE is not a readable file, so this default applies — fix COPS_WRITING_STYLE`)
  })

  test('verbose with memory off', () => {
    expect(buildReport({ version: '1.2.3', session: parseSession({ text: off }), verbose: true, usage: {}, isWritingStyleFound: false, agents: { oracle: 'ok', sidekick: 'ok' } })).toBe(`version: cops 1.2.3 ✅
memory: ❌ off — set COPS_MEMORY_PATH · self skipped · team skipped
agents: pr-oracle ✅ · pr-sidekick ✅

details:
* status line: memory: ✗ (off)
* folder: none
* changes: skipped
* models: unknown — no COPS models line from the session-start hook; COPS_MODEL_* set the tiers
* writing style: unknown — no COPS writing style line from the session-start hook`)
  })
})
