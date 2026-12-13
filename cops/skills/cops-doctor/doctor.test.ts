import { describe, expect, test } from 'claude-code/testing'
import type { MemoryGit } from '../../hooks/memory-git.ts'
import { describeMemory, type MemoryUsage } from '../../hooks/status-line.ts'
import { buildReport } from './doctor.ts'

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

describe('buildReport', () => {
  test('configured with personal and team memory', () => {
    expect(buildReport({ context: configured, verbose: false, usage: { personal: 17, team: 40 }, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 17/200 · team 40/200',
      'username: octocat — ok',
      'personal: users/octocat/MEMORY.md — 17/200',
      'team: team/MEMORY.md — 40/200',
    ])
  })

  test('missing team file and a personal file over the limit', () => {
    expect(buildReport({ context: configured, verbose: false, usage: { personal: 205 }, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 205/200 · team 0/200',
      'username: octocat — ok',
      'personal: users/octocat/MEMORY.md — 205/200 — pr-oracle reads only the first 200; trim it',
      'team: none — no team/MEMORY.md',
    ])
  })

  test('username unset', () => {
    expect(buildReport({ context: noUsername, verbose: false, usage: { team: 3 }, isWritingStyleFound: true })).toEqual([
      'memory: team only (no username) · team 3/200',
      'username: unset — set COPS_USERNAME to your GitHub login',
      'personal: skipped — no username; set COPS_USERNAME',
      'team: team/MEMORY.md — 3/200',
    ])
  })

  test('memory off', () => {
    expect(buildReport({ context: off, verbose: true, usage: {}, isWritingStyleFound: false })).toEqual([
      'memory: ✗ (off)',
      'username: octocat — ok',
      'personal: skipped — memory is off; set COPS_MEMORY_PATH',
      'team: skipped — memory is off; set COPS_MEMORY_PATH',
      'folder: off — set COPS_MEMORY_PATH',
      'changes: skipped — memory is off or the path is bad',
      'models: unknown — no COPS models line from the session-start hook; COPS_MODEL_* set the tiers',
      'writing style: unknown — no COPS writing style line from the session-start hook',
    ])
  })

  test('bad path', () => {
    expect(buildReport({ context: badPath, verbose: true, usage: {}, isWritingStyleFound: false })).toEqual([
      'memory: ✗ (bad path)',
      'username: octocat — ok',
      'personal: skipped — bad path; set COPS_MEMORY_PATH to a folder inside a Git repository',
      'team: skipped — bad path; set COPS_MEMORY_PATH to a folder inside a Git repository',
      'folder: bad path — not a folder inside a Git repository; set COPS_MEMORY_PATH',
      'changes: skipped — memory is off or the path is bad',
      'models: unknown — no COPS models line from the session-start hook; COPS_MODEL_* set the tiers',
      'writing style: unknown — no COPS writing style line from the session-start hook',
    ])
  })

  test('verbose adds the folder, changes, models and writing style', () => {
    expect(buildReport({ context: configured, verbose: true, usage: { personal: 17 }, git: { uncommitted: 0, unpushed: 0 }, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 17/200 · team 0/200',
      'username: octocat — ok',
      'personal: users/octocat/MEMORY.md — 17/200',
      'team: none — no team/MEMORY.md',
      'folder: /memory — ok',
      'changes: none uncommitted, none unpushed',
      'models: light=haiku standard=sonnet deep=opus',
      'writing style: /plugin/CONVENTIONS-writing.md — ok',
    ])
  })

  test('verbose names git changes', () => {
    expect(buildReport({ context: configured, verbose: true, usage: {}, git: { uncommitted: 2, unpushed: 1 }, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 0/200 · team 0/200 · 2 uncommitted · 1 unpushed',
      'username: octocat — ok',
      'personal: none — no users/octocat/MEMORY.md yet',
      'team: none — no team/MEMORY.md',
      'folder: /memory — ok',
      'changes: 2 uncommitted, 1 unpushed — commit and push them in the memory repository',
      'models: light=haiku standard=sonnet deep=opus',
      'writing style: /plugin/CONVENTIONS-writing.md — ok',
    ])
  })

  test('verbose names a missing upstream', () => {
    expect(buildReport({ context: configured, verbose: true, usage: {}, git: { uncommitted: 0 }, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 0/200 · team 0/200',
      'username: octocat — ok',
      'personal: none — no users/octocat/MEMORY.md yet',
      'team: none — no team/MEMORY.md',
      'folder: /memory — ok',
      'changes: none uncommitted, unpushed unknown (no upstream)',
      'models: light=haiku standard=sonnet deep=opus',
      'writing style: /plugin/CONVENTIONS-writing.md — ok',
    ])
  })

  test('verbose names a failing git', () => {
    expect(buildReport({ context: configured, verbose: true, usage: {}, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 0/200 · team 0/200',
      'username: octocat — ok',
      'personal: none — no users/octocat/MEMORY.md yet',
      'team: none — no team/MEMORY.md',
      'folder: /memory — ok',
      'changes: unknown — git status failed in /memory',
      'models: light=haiku standard=sonnet deep=opus',
      'writing style: /plugin/CONVENTIONS-writing.md — ok',
    ])
  })

  test('verbose says when the writing style file is missing', () => {
    expect(buildReport({ context: configured, verbose: true, usage: {}, isWritingStyleFound: false })).toEqual([
      'memory: octocat · self 0/200 · team 0/200',
      'username: octocat — ok',
      'personal: none — no users/octocat/MEMORY.md yet',
      'team: none — no team/MEMORY.md',
      'folder: /memory — ok',
      'changes: unknown — git status failed in /memory',
      'models: light=haiku standard=sonnet deep=opus',
      'writing style: /plugin/CONVENTIONS-writing.md — missing; set COPS_WRITING_STYLE to a readable file',
    ])
  })

  test('verbose says when COPS_WRITING_STYLE is unreadable', () => {
    const unreadable = `${configured}\nCOPS writing style unavailable: COPS_WRITING_STYLE does not name a readable file.`
    expect(buildReport({ context: unreadable, verbose: true, usage: {}, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 0/200 · team 0/200',
      'username: octocat — ok',
      'personal: none — no users/octocat/MEMORY.md yet',
      'team: none — no team/MEMORY.md',
      'folder: /memory — ok',
      'changes: unknown — git status failed in /memory',
      'models: light=haiku standard=sonnet deep=opus',
      'writing style: /plugin/CONVENTIONS-writing.md — COPS_WRITING_STYLE is not a readable file, so this default applies; fix COPS_WRITING_STYLE',
    ])
  })

  test('verbose points one level down when the hook says so', () => {
    const oneDown = `${configured}\nCOPS memory looks one level down: /memory has no users/ or team/ folder, but /memory/memory does.`
    expect(buildReport({ context: oneDown, verbose: true, usage: {}, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 0/200 · team 0/200',
      'username: octocat — ok',
      'personal: none — no users/octocat/MEMORY.md here; set COPS_MEMORY_PATH to /memory/memory',
      'team: none — no team/MEMORY.md here; set COPS_MEMORY_PATH to /memory/memory',
      'folder: /memory — no users/ or team/ here; set COPS_MEMORY_PATH to /memory/memory',
      'changes: unknown — git status failed in /memory',
      'models: light=haiku standard=sonnet deep=opus',
      'writing style: /plugin/CONVENTIONS-writing.md — ok',
    ])
  })

  test('personal and team name the fix when the hook says the memory is one level down', () => {
    const oneDown = `${configured}\nCOPS memory looks one level down: /memory has no users/ or team/ folder, but /memory/memory does.`
    expect(buildReport({ context: oneDown, verbose: false, usage: {}, isWritingStyleFound: true })).toEqual([
      'memory: octocat · self 0/200 · team 0/200',
      'username: octocat — ok',
      'personal: none — no users/octocat/MEMORY.md here; set COPS_MEMORY_PATH to /memory/memory',
      'team: none — no team/MEMORY.md here; set COPS_MEMORY_PATH to /memory/memory',
    ])
  })

  test('the memory line is the status line text', () => {
    const usage: MemoryUsage = { personal: 12, team: 40 }
    const git: MemoryGit = { uncommitted: 1, unpushed: 2 }
    expect(buildReport({ context: configured, verbose: false, usage, git, isWritingStyleFound: true })).toEqual([
      describeMemory({ context: configured, usage, git }),
      'username: octocat — ok',
      'personal: users/octocat/MEMORY.md — 12/200',
      'team: team/MEMORY.md — 40/200',
    ])
    expect(buildReport({ context: noUsername, verbose: false, usage, git, isWritingStyleFound: true })).toEqual([
      describeMemory({ context: noUsername, usage, git }),
      'username: unset — set COPS_USERNAME to your GitHub login',
      'personal: skipped — no username; set COPS_USERNAME',
      'team: team/MEMORY.md — 40/200',
    ])
    expect(buildReport({ context: off, verbose: false, usage, git, isWritingStyleFound: true })).toEqual([
      describeMemory({ context: off, usage, git }),
      'username: octocat — ok',
      'personal: skipped — memory is off; set COPS_MEMORY_PATH',
      'team: skipped — memory is off; set COPS_MEMORY_PATH',
    ])
    expect(buildReport({ context: badPath, verbose: false, usage, git, isWritingStyleFound: true })).toEqual([
      describeMemory({ context: badPath, usage, git }),
      'username: octocat — ok',
      'personal: skipped — bad path; set COPS_MEMORY_PATH to a folder inside a Git repository',
      'team: skipped — bad path; set COPS_MEMORY_PATH to a folder inside a Git repository',
    ])
  })
})
