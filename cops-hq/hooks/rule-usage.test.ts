import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, ProcessRunResult } from 'claude-code'
import type { RuleUsage } from '../types'
import { MEMORY_LIMIT } from './status-line.ts'
import { countUses, describeRules, describeUse, hashRule, matchEntries, normalize, parseApplied, parseEntries, parseFlagged, parseReply, parseReviewRules, parseStyleFlags, parseThreadRules, toRuleUsage } from './rule-usage.ts'

const DAY = 86_400_000
const NOW = 100 * DAY
const MEMORY_ON = 'COPS memory root: /memory\nCOPS username: octocat\n'
const MEMORY_OFF = 'COPS memory not configured: COPS_MEMORY_PATH is unset, so pr-oracle runs without memory.\n'
const MEMORY = { options: { memory_path: '~/mem', username: 'octocat' } }
const PERSONAL = '/memory/users/octocat/MEMORY.md'
const TEAM = '/memory/team/MEMORY.md'
const FILES = {
  [PERSONAL]: '# Memory\n\n## Code\n- Prefer early returns  (stated by user 2x)\n- Use `run()` (not `exec()`) for commands  (seen 2x)\n',
  [TEAM]: '## Team\n- Keep tests beside the code  (stated by user)\n',
}

type Ui = Awaited<ReturnType<Engine['ui']['mount']>>

// Answers what the plugin asks of the engine from `files` and `stored`, gives each pr-oracle call the reply
// `replies` names for its prompt, and records the prompt fills.
const world = ({ on, memory = MEMORY_ON, files = FILES, replies = {}, stored = {} }: {
  on: On; memory?: string; files?: Record<string, string>; replies?: Record<string, string>; stored?: Record<string, unknown>
}): { fills: string[]; clock: ReturnType<typeof mock.clock> } => {
  const ok = ({ stdout }: { stdout: string }): ProcessRunResult => ({
    exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false,
  })
  const fills: string[] = []
  const clock = mock.clock(on, { now: NOW })
  on('store.get', ($, e) => ({ value: stored[e.key] }))
  on('store.set', ($, e) => {
    stored[e.key] = e.value
    return { value: undefined }
  })
  on('fs.read', ($, e) => {
    const text = files[e.path]
    if (text === undefined) {
      throw new Error(`ENOENT: ${e.path}`)
    }
    return { value: text }
  })
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('process.run', ($, e) => ({
    value: e.argv[0] === 'bash' ? ok({ stdout: memory }) : { ...ok({ stdout: '' }), exitCode: 128, stderr: 'fatal: not a git repository' },
  }))
  on('prompt.fill', ($, e) => {
    fills.push(e.text)
    return { isFilled: true }
  })
  on('tool.call', { tool: 'Agent' }, ($, e) => ({
    result: {
      status: 'completed', agentId: 'a1', content: [], totalToolUseCount: 1, totalDurationMs: 1000, totalTokens: 100, prompt: e.prompt,
      usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: null, cache_read_input_tokens: null, server_tool_use: null, service_tier: null, cache_creation: null },
    },
    text: replies[e.prompt] ?? '',
  }))
  return { fills, clock }
}

const oracle = async ({ $, mode }: { $: Engine; mode: string }): Promise<void> => {
  await $.tool.call({ tool: 'Agent', description: mode, subagent_type: 'cops:pr-oracle', prompt: `mode: ${mode}` })
}

const mount = async ({ $ }: { $: Engine }): Promise<Ui> => {
  await $.session.start({ cwd: '/repo', surface: null, isInteractive: false })
  return $.ui.mount({
    plugin: 'cops-hq', surface: 'terminal', component: 'Pane', requestId: 'cops-hq',
    props: { title: 'COPS HQ', isFocused: true, bodyColumns: 200, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  })
}

const text = async ({ ui }: { ui: Ui }): Promise<string> => (await ui.find({ type: 'Box' }))?.text ?? ''

// Background redraws settle over a few turns of the event loop.
const until = async ({ check }: { check: () => Promise<boolean> }): Promise<void> => {
  for (let tries = 0; tries < 3000; tries++) {
    if (await check()) {
      return
    }
  }
  throw new Error('never happened')
}

const used = ({ stored, rule }: { stored: Record<string, unknown>; rule: string }): RuleUsage | undefined =>
  toRuleUsage({ stored: stored.ruleUsage })[hashRule({ text: rule })]

describe('rule usage counting', () => {
  test('a brief-task reply counts each matching rule once, and ignores the rest', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({
      on,
      stored,
      replies: {
        'mode: brief-task': [
          '- prefer early returns.  (stated by user 2x, from you)',
          '- Prefer early returns  (stated by user 2x, from you)',
          '- name tests after behavior  (seen 2x, from you)',
          'caller only:',
          '- Use `run()` (not `exec()`) for commands  (seen 2x, from you)',
        ].join('\n'),
      },
    })
    await oracle({ $, mode: 'brief-task' })
    expect(used({ stored, rule: 'Prefer early returns' })).toEqual({ count: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
    expect(used({ stored, rule: 'Use `run()` (not `exec()`) for commands' })?.count).toBe(1)
    expect(Object.keys(toRuleUsage({ stored: stored.ruleUsage }))).toHaveLength(2)
  })

  test('a brief-task reply with a rule: line counts a use, not a flag', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, replies: { 'mode: brief-task': '- a.ts:3  nested ifs  — rule: prefer early returns (stated by user)' } })
    await oracle({ $, mode: 'brief-task' })
    const use = used({ stored, rule: 'Prefer early returns' })
    expect(use?.count).toBe(1)
    expect(use?.flagged).toBeUndefined()
  })

  test('a for: pr-sidekick brief-task reply counts nothing', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    const prompt = 'mode: brief-task\nfor: pr-sidekick'
    world({ on, stored, replies: { [prompt]: '- prefer early returns  (stated by user 2x, from you)\ncaller only:\n- Use `run()` (not `exec()`) for commands  (seen 2x, from you)' } })
    await $.tool.call({ tool: 'Agent', description: 'brief', subagent_type: 'cops:pr-oracle', prompt })
    expect(stored.ruleUsage).toBeUndefined()
  })

  test('a sweep-diff flag counts its rule, team rules included', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = { ruleUsage: { [hashRule({ text: 'Keep tests beside the code' })]: { count: 2, firstSeen: DAY, lastSeen: 2 * DAY, recent: [DAY, 2 * DAY] } } }
    world({ on, stored, replies: { 'mode: sweep-diff': '- a.test.ts:1  test in a separate folder  — rule: keep tests beside the code (stated by user, from team)' } })
    await oracle({ $, mode: 'sweep-diff' })
    expect(used({ stored, rule: 'Keep tests beside the code' })).toEqual({ count: 3, flagged: 1, firstSeen: DAY, lastSeen: NOW, recent: [DAY, 2 * DAY, NOW] })
  })

  test('a rule cited by ID alone or with its ID counts under the hash of its text', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = { ruleUsage: { [hashRule({ text: 'Prefer early returns' })]: { count: 1, firstSeen: DAY, lastSeen: DAY, recent: [DAY] } } }
    const files = {
      [PERSONAL]: '## Everywhere\n- [U-014] Prefer early returns  (stated by user 2x)\n',
      [TEAM]: '## Everywhere\n- [T-002] Keep tests beside the code  (stated by octocat)\n',
    }
    world({
      on,
      stored,
      files,
      replies: { 'mode: sweep-diff': '- a.ts:3  nested ifs  — rule: [U-014]\n- a.test.ts:1  test in a separate folder  — rule: [T-002] keep tests beside the code (stated by octocat, from team)' },
    })
    await oracle({ $, mode: 'sweep-diff' })
    expect(used({ stored, rule: 'Prefer early returns' })).toEqual({ count: 2, flagged: 1, firstSeen: DAY, lastSeen: NOW, recent: [DAY, NOW] })
    expect(used({ stored, rule: 'Keep tests beside the code' })?.count).toBe(1)
    expect(Object.keys(toRuleUsage({ stored: stored.ruleUsage }))).toHaveLength(2)
  })

  test('a review-pr comment\'s private rule counts as cited, not flagged', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, replies: { 'mode: review-pr': 'comments:\n  - path: a.ts\n    rule: [U-014] prefer early returns (stated by user)\n    body: |-\n      **Issue:** nested ifs' } })
    await oracle({ $, mode: 'review-pr' })
    expect(used({ stored, rule: 'Prefer early returns' })).toEqual({ count: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
  })

  test('a review-pr comment with rule null counts nothing', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, replies: { 'mode: review-pr': 'comments:\n  - path: a.ts\n    rule: null\n    body: |-\n      **Issue:** prefer early returns' } })
    await oracle({ $, mode: 'review-pr' })
    expect(stored.ruleUsage).toBeUndefined()
  })

  test('counts nothing for unmatched text, no relevant memory, clean, or other modes', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({
      on,
      stored,
      replies: {
        'mode: brief-task': 'no relevant memory',
        'mode: sweep-diff': 'clean',
        'mode: review-pr': '- prefer early returns  (stated by user 2x, from you)',
        'mode: scout-repo': '- squash before merging  (seen 2x, from you)',
      },
    })
    for (const mode of ['brief-task', 'sweep-diff', 'review-pr', 'scout-repo']) await oracle({ $, mode })
    expect(stored.ruleUsage).toBeUndefined()
  })

  test('counts nothing while memory is off', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, memory: MEMORY_OFF, replies: { 'mode: brief-task': '- prefer early returns  (stated by user 2x, from you)' } })
    await oracle({ $, mode: 'brief-task' })
    expect(stored.ruleUsage).toBeUndefined()
  })
})

describe('pr-sidekick applied rules', () => {
  const IDS = {
    [PERSONAL]: '## Code\n- [U-001] Prefer early returns  (stated by user 2x)\n- [U-002] Use `run()` for commands  (seen 2x)\n',
    [TEAM]: '## Team\n- [T-001] Keep tests beside the code  (stated by user)\n',
  }
  const sidekick = async ({ $ }: { $: Engine }): Promise<void> => {
    await $.tool.call({ tool: 'Agent', description: 'job', subagent_type: 'cops:pr-sidekick', prompt: 'job' })
  }

  test('counts only the applied IDs', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { job: 'changed: a.ts — x\napplied: [U-001], T-001; not applied: [U-002] (not triggered)\ndeviations: none' } })
    await sidekick({ $ })
    expect(used({ stored, rule: 'Prefer early returns' })).toEqual({ count: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
    expect(used({ stored, rule: 'Keep tests beside the code' })?.count).toBe(1)
    expect(used({ stored, rule: 'Use `run()` for commands' })).toBeUndefined()
  })

  test('applied: none counts nothing', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { job: 'applied: none; not applied: [U-002] (not triggered)' } })
    await sidekick({ $ })
    expect(stored.ruleUsage).toBeUndefined()
  })

  test('counts nothing while memory is off', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, memory: MEMORY_OFF, replies: { job: 'applied: [U-001]' } })
    await sidekick({ $ })
    expect(stored.ruleUsage).toBeUndefined()
  })
})

describe('grill-description style flags', () => {
  const IDS = {
    [PERSONAL]: '## Code\n- [U-001] Prefer early returns  (stated by user 2x)\n- [U-002] Use `run()` for commands  (seen 2x)\n',
    [TEAM]: '## Team\n- [T-001] Keep tests beside the code  (stated by user)\n',
  }
  const prompt = 'mode: grill-description\nPR: octocat/repo#1'
  const grill = async ({ $ }: { $: Engine }): Promise<void> => {
    await $.tool.call({ tool: 'Agent', description: 'grill', subagent_type: 'cops:pr-oracle', prompt })
  }

  test('a style flag counts its rule as used and flagged', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { [prompt]: '- style: [U-001] prefer early returns  — rewrite the intro\n- style: [T-001]  — move the note' } })
    await grill({ $ })
    expect(used({ stored, rule: 'Prefer early returns' })).toEqual({ count: 1, flagged: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
    expect(used({ stored, rule: 'Keep tests beside the code' })).toEqual({ count: 1, flagged: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
    expect(used({ stored, rule: 'Use `run()` for commands' })).toBeUndefined()
  })

  test('two style flags for the same rule in one reply count it once', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { [prompt]: '- style: [U-001] prefer early returns  — rewrite the intro\n- style: [U-001]  — move the note' } })
    await grill({ $ })
    expect(used({ stored, rule: 'Prefer early returns' })).toEqual({ count: 1, flagged: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
  })

  test('unsupported, missing and convention flags count nothing', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { [prompt]: '- unsupported: [U-001] claims a fix  — drop it\n- missing: [U-002] a.ts\n- convention: [T-001] no Fixes line  — add it' } })
    await grill({ $ })
    expect(stored.ruleUsage).toBeUndefined()
  })

  test('clean counts nothing', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { [prompt]: 'clean' } })
    await grill({ $ })
    expect(stored.ruleUsage).toBeUndefined()
  })

  test('counts nothing while memory is off', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, memory: MEMORY_OFF, replies: { [prompt]: '- style: [U-001] prefer early returns  — rewrite the intro' } })
    await grill({ $ })
    expect(stored.ruleUsage).toBeUndefined()
  })
})

describe('triage-threads remembered lines', () => {
  const IDS = {
    [PERSONAL]: '## Code\n- [U-001] Prefer early returns  (stated by user 2x)\n- [U-002] Use `run()` for commands  (seen 2x)\n',
    [TEAM]: '## Team\n- [T-001] Keep tests beside the code  (stated by user)\n',
  }
  const prompt = 'mode: triage-threads\nPR: octocat/repo#1'
  const triage = async ({ $ }: { $: Engine }): Promise<void> => {
    await $.tool.call({ tool: 'Agent', description: 'triage', subagent_type: 'cops:pr-oracle', prompt })
  }

  test('a remembered line counts its rule as used and matched', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { [prompt]: 'automatic:\n  - thread: t1  comment: 1  at: a.ts:3\n    nature: authoritative\n    ask: x\n    remembered: [U-001] prefer early returns  (you)\nneeds-user:\n  - thread: t2  comment: 2  at: a.ts:9\n    reason: risky: y\n    ask: z\n    remembered: [T-001] keep tests beside the code  (team)' } })
    await triage({ $ })
    expect(used({ stored, rule: 'Prefer early returns' })).toEqual({ count: 1, matched: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
    expect(used({ stored, rule: 'Keep tests beside the code' })).toEqual({ count: 1, matched: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
    expect(used({ stored, rule: 'Use `run()` for commands' })).toBeUndefined()
  })

  test('a remembered line naming two rules counts both as matched', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { [prompt]: 'automatic:\n  - thread: t1  comment: 1  at: a.ts:3\n    nature: authoritative\n    ask: x\n    remembered: [U-001] prefer early returns (you); [T-001] keep tests beside the code (team)' } })
    await triage({ $ })
    expect(used({ stored, rule: 'Prefer early returns' })).toEqual({ count: 1, matched: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
    expect(used({ stored, rule: 'Keep tests beside the code' })).toEqual({ count: 1, matched: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] })
  })

  test('a none remembered line counts nothing', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { [prompt]: 'automatic:\n  - thread: t1\n    remembered: none' } })
    await triage({ $ })
    expect(stored.ruleUsage).toBeUndefined()
  })

  test('the edit-rules list counts nothing', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, replies: { [prompt]: 'edit-rules:\n  - [U-001] prefer early returns  (stated by user, from you)' } })
    await triage({ $ })
    expect(stored.ruleUsage).toBeUndefined()
  })

  test('counts nothing while memory is off', MEMORY, async ($, on) => {
    const stored: Record<string, unknown> = {}
    world({ on, stored, files: IDS, memory: MEMORY_OFF, replies: { [prompt]: 'automatic:\n  - thread: t1\n    remembered: [U-001] prefer early returns  (you)' } })
    await triage({ $ })
    expect(stored.ruleUsage).toBeUndefined()
  })
})

describe('Rules tab', () => {
  test('lists a rule last seen 30+ days ago as stale, with a Prune button that fills the prompt', MEMORY, async ($, on) => {
    const stored = {
      ruleUsage: {
        [hashRule({ text: 'Prefer early returns' })]: { count: 4, firstSeen: DAY, lastSeen: NOW - 31 * DAY, recent: [NOW - 31 * DAY] },
        [hashRule({ text: 'Keep tests beside the code' })]: { count: 1, firstSeen: NOW, lastSeen: NOW, recent: [NOW] },
        [hashRule({ text: 'Use `run()` (not `exec()`) for commands' })]: { count: 5, firstSeen: NOW, lastSeen: NOW, recent: [NOW, NOW, NOW, NOW, NOW] },
      },
    }
    const { fills } = world({ on, stored })
    const ui = await mount({ $ })
    await until({ check: async () => (await ui.find({ key: 'tab-rules' })) !== undefined })
    await ui.press({ key: 'tab-rules' })
    await until({ check: async () => (await text({ ui })).includes('Stale rules (1)') })
    const drawn = await text({ ui })
    expect(drawn).toContain('Prefer early returns · seen 4× · last seen 31d ago')
    expect(drawn).toContain('Often fired (1)')
    expect(drawn).toContain('Use `run()` (not `exec()`) for commands · 5 in 30d · seen 5× · last seen today')
    expect(drawn).not.toContain('Keep tests beside the code')
    expect(drawn).not.toContain('Threads:')
    await ui.press({ key: 'prune-0' })
    expect(fills).toEqual(['Use learn-feedback to prune this remembered rule: Prefer early returns'])
    await ui.press({ key: 'tab-hq' })
    await until({ check: async () => (await text({ ui })).includes('Threads:') })
    await ui.unmount()
  })

  test('shows a rule with its ID, and the Prune prompt names it', MEMORY, async ($, on) => {
    const { fills } = world({ on, files: { [PERSONAL]: '## Everywhere\n- [U-014] Prefer early returns  (stated by user)\n' } })
    const ui = await mount({ $ })
    await until({ check: async () => (await ui.find({ key: 'tab-rules' })) !== undefined })
    await ui.press({ key: 'tab-rules' })
    await until({ check: async () => (await text({ ui })).includes('Stale rules (1)') })
    expect(await text({ ui })).toContain('[U-014] Prefer early returns · never seen')
    await ui.press({ key: 'prune-0' })
    expect(fills).toEqual(['Use learn-feedback to prune this remembered rule: [U-014] Prefer early returns'])
    await ui.unmount()
  })

  test('a stale team rule is pruned with a record-team: prompt', MEMORY, async ($, on) => {
    const { fills } = world({ on })
    const ui = await mount({ $ })
    await until({ check: async () => (await ui.find({ key: 'tab-rules' })) !== undefined })
    await ui.press({ key: 'tab-rules' })
    await until({ check: async () => (await text({ ui })).includes('Stale rules (3)') })
    await ui.press({ key: 'prune-2' })
    expect(fills).toEqual(['record-team: Use learn-feedback to prune this remembered rule: Keep tests beside the code'])
    await ui.unmount()
  })

  test('a rule goes stale once the clock passes 30 days since it was last seen', MEMORY, async ($, on) => {
    // Seen 2 minutes short of 30 days ago, so one refresh tips it over.
    const seen = NOW - 30 * DAY + 120_000
    const stored = { ruleUsage: { [hashRule({ text: 'Prefer early returns' })]: { count: 1, firstSeen: seen, lastSeen: seen, recent: [seen] } } }
    const { clock } = world({ on, stored, files: { [PERSONAL]: '## Code\n- Prefer early returns  (stated by user 2x)\n' } })
    const ui = await mount({ $ })
    await until({ check: async () => (await ui.find({ key: 'tab-rules' })) !== undefined })
    await ui.press({ key: 'tab-rules' })
    await until({ check: async () => (await text({ ui })).includes('Stale rules (0)') })
    await clock.advance(120_000)
    await until({ check: async () => (await text({ ui })).includes('Stale rules (1)') })
    expect(await text({ ui })).toContain('Prefer early returns · seen 1× · last seen 30d ago')
    await ui.unmount()
  })

  test('shows no tabs while memory is off', MEMORY, async ($, on) => {
    world({ on, memory: MEMORY_OFF })
    const ui = await mount({ $ })
    await until({ check: async () => (await text({ ui })).includes('Threads:') })
    expect(await ui.find({ key: 'tab-rules' })).toBeUndefined()
    await ui.unmount()
  })
})

describe('parseEntries', () => {
  test('reads top-level bullets under ## headings, without their evidence', () => {
    expect(parseEntries({ text: '# Memory\n- loose\n## Code\n- prefer early returns  (stated by user 2x)\n  - detail\n- cite (a) and (b) (seen 2x)\n' }))
      .toEqual(['prefer early returns', 'cite (a) and (b)'])
  })

  test('drops a trailing applies-to: segment along with the evidence', () => {
    expect(parseEntries({ text: '## Code\n- prefer early returns  (seen 2x)  applies-to: **/*.md\n- use `x()` (not `y`)  (seen 3x)  applies-to: **/*.sh, **/*.bash\n' }))
      .toEqual(['prefer early returns', 'use `x()` (not `y`)'])
  })

  test('keeps a rule\'s leading ID', () => {
    expect(parseEntries({ text: '## Everywhere\n- [U-014] prefer early returns  (stated by user)\n- [T-002] use `x()` (not `y`)  (seen 3x)  applies-to: **/*.sh\n' }))
      .toEqual(['[U-014] prefer early returns', '[T-002] use `x()` (not `y`)'])
  })

  test('reads rules from several ## groups', () => {
    expect(parseEntries({ text: '## Comments\n- [U-001] a\n## TypeScript\n- [U-002] b\n' })).toEqual(['[U-001] a', '[U-002] b'])
  })

  test('skips rules under a ### heading until the next ## heading', () => {
    expect(parseEntries({ text: '## TypeScript\n- [U-001] a\n### Types\n- [U-002] b\n## Tests\n- [U-003] c\n' })).toEqual(['[U-001] a', '[U-003] c'])
  })

  test('reads only the first MEMORY_LIMIT lines', () => {
    const lines = ['## Code', ...Array.from({ length: MEMORY_LIMIT + 5 }, (_, index) => `- rule ${index + 1}`)]
    const rules = parseEntries({ text: lines.join('\n') })
    expect(rules).toHaveLength(MEMORY_LIMIT - 1)
    expect(rules.at(-1)).toBe(`rule ${MEMORY_LIMIT - 1}`)
  })
})

describe('parseReply', () => {
  test('reads brief bullets, caller-only bullets and sweep flags', () => {
    expect(parseReply({ text: '- prefer early returns  (stated by user 2x, from you)\ncaller only:\n- ask before pushing  (seen 2x, from team)' }))
      .toEqual(['prefer early returns', 'ask before pushing'])
    expect(parseReply({ text: '- a.ts:3  nested ifs  — rule: use `x()` (not `y`) (stated by user 2x, from you)' })).toEqual(['use `x()` (not `y`)'])
    expect(parseReply({ text: 'no relevant memory' })).toEqual([])
  })

  test('reads rules cited with their ID, or by ID alone', () => {
    expect(parseReply({ text: '- [U-014] prefer early returns  (stated by user, from you)' })).toEqual(['[U-014] prefer early returns'])
    expect(parseReply({ text: '- a.ts:3  nested ifs  — rule: [U-014] prefer early returns (stated by user, from you)' })).toEqual(['[U-014] prefer early returns'])
    expect(parseReply({ text: '- a.ts:3  nested ifs  — rule: [U-014]' })).toEqual(['[U-014]'])
    expect(parseReply({ text: '- a.ts:3  nested ifs  — rule: [U-014] (stated by user, from you)' })).toEqual(['[U-014]'])
    expect(parseReply({ text: 'clean' })).toEqual([])
  })
})

describe('parseApplied', () => {
  test('reads only the applied part, not the not-applied one', () => {
    expect(parseApplied({ text: 'applied: [U-001], [U-003]; not applied: [U-002] (not triggered)' })).toEqual(['[U-001]', '[U-003]'])
  })

  test('none reads as no rules', () => {
    expect(parseApplied({ text: 'applied: none; not applied: none' })).toEqual([])
    expect(parseApplied({ text: 'applied: none' })).toEqual([])
  })

  test('a bare ID reads as a bracketed one', () => {
    expect(parseApplied({ text: 'applied: U-014, [T-004]' })).toEqual(['[U-014]', '[T-004]'])
  })

  test('not-applied reasons with commas, semicolons and parentheses are left out', () => {
    expect(parseApplied({ text: 'applied: [U-001]; not applied: [U-002] (a, b; c (d)), [U-005] (no match; skipped)' })).toEqual(['[U-001]'])
  })

  test('not-applied is cut off whatever comes before it, and semicolons separate IDs', () => {
    expect(parseApplied({ text: 'applied: [U-001] — not applied: [U-002] (not triggered)' })).toEqual(['[U-001]'])
    expect(parseApplied({ text: 'applied: [U-001], not applied: [U-002] (x)' })).toEqual(['[U-001]'])
    expect(parseApplied({ text: 'applied: [U-001]; [U-003]' })).toEqual(['[U-001]', '[U-003]'])
  })

  test('finds the applied line among a reply\'s other lines', () => {
    expect(parseApplied({ text: 'changed: a.ts — x\napplied: [U-001] [T-004]\ndeviations: none' })).toEqual(['[U-001]', '[T-004]'])
  })

  test('a reply without an applied line reads as no rules', () => {
    expect(parseApplied({ text: 'not applied: [U-002] (not triggered)' })).toEqual([])
    expect(parseApplied({ text: 'changed: a.ts — x\ndeviations: none' })).toEqual([])
  })
})

describe('matching', () => {
  test('normalizes case, whitespace and trailing punctuation', () => {
    expect(normalize({ text: '  Prefer   early returns. ' })).toBe('prefer early returns')
    expect(hashRule({ text: 'Prefer early returns.' })).toBe(hashRule({ text: 'prefer  early returns' }))
    expect(hashRule({ text: 'prefer early returns' })).not.toBe(hashRule({ text: 'use pnpm' }))
  })

  test('matches equal text or a prefix either way, each entry once', () => {
    const entries = ['Prefer early returns', 'Keep tests beside the code', 'prefer early returns.']
    expect(matchEntries({ entries, cited: ['prefer early returns, always', 'PREFER EARLY RETURNS'] })).toEqual(['Prefer early returns'])
    expect(matchEntries({ entries, cited: ['keep tests'] })).toEqual(['Keep tests beside the code'])
    expect(matchEntries({ entries, cited: ['use pnpm', ''] })).toEqual([])
  })

  test('an ID prefix changes neither the hash nor text matching', () => {
    expect(normalize({ text: '[U-014] Prefer early returns.' })).toBe('prefer early returns')
    expect(hashRule({ text: '[U-014] Prefer early returns' })).toBe(hashRule({ text: 'Prefer early returns' }))
    expect(hashRule({ text: '[T-002] Prefer early returns' })).toBe(hashRule({ text: '[U-014] prefer  early returns' }))
    const entries = ['[U-014] Prefer early returns', '[T-002] Keep tests beside the code']
    expect(matchEntries({ entries, cited: ['prefer early returns, always'] })).toEqual(['[U-014] Prefer early returns'])
    expect(matchEntries({ entries: ['Prefer early returns'], cited: ['[U-014] prefer early returns'] })).toEqual(['Prefer early returns'])
  })

  test('matches a cited ID to the entry with that ID, each entry once', () => {
    const entries = ['[U-014] Prefer early returns', '[T-002] Keep tests beside the code']
    expect(matchEntries({ entries, cited: ['[T-002]', '[T-002] keep tests'] })).toEqual(['[T-002] Keep tests beside the code'])
    expect(matchEntries({ entries, cited: ['[U-099]', '[C-014]'] })).toEqual([])
  })

  test('counts a cited ID whose text another entry shares', () => {
    const entries = ['[U-003] Keep tests beside the code', '[T-001] Keep tests beside the code']
    expect(matchEntries({ entries, cited: ['[T-001]'] })).toHaveLength(1)
  })
})

describe('usage', () => {
  test('counts uses, keeping the latest 10 times', () => {
    const once = countUses({ usage: {}, keys: ['k'], flaggedKeys: [], matchedKeys: [], now: 5 })
    expect(once).toEqual({ k: { count: 1, firstSeen: 5, lastSeen: 5, recent: [5] } })
    const many = Array.from({ length: 11 }, (_, at) => at + 6).reduce((usage, now) => countUses({ usage, keys: ['k'], flaggedKeys: [], matchedKeys: [], now }), once)
    expect(many.k).toEqual({ count: 12, firstSeen: 5, lastSeen: 16, recent: [7, 8, 9, 10, 11, 12, 13, 14, 15, 16] })
  })

  test('a flagged key bumps count and flagged, a cited key only count, and no stored flagged reads as 0', () => {
    const stored = { k: { count: 1, firstSeen: 1, lastSeen: 1, recent: [1] } }
    expect(countUses({ usage: stored, keys: [], flaggedKeys: ['k'], matchedKeys: [], now: 9 }).k).toEqual({ count: 2, flagged: 1, firstSeen: 1, lastSeen: 9, recent: [1, 9] })
    expect(countUses({ usage: stored, keys: ['k'], flaggedKeys: [], matchedKeys: [], now: 9 }).k).toEqual({ count: 2, firstSeen: 1, lastSeen: 9, recent: [1, 9] })
    const flagged = countUses({ usage: {}, keys: [], flaggedKeys: ['k'], matchedKeys: [], now: 5 })
    expect(countUses({ usage: flagged, keys: ['k'], flaggedKeys: [], matchedKeys: [], now: 6 }).k).toMatchObject({ count: 2, flagged: 1 })
    expect(toRuleUsage({ stored })).toEqual(stored)
    expect(describeUse({ use: stored.k, now: 1 })).not.toContain('flagged')
  })

  test('a matched key bumps count and matched, and no stored matched reads as 0', () => {
    const stored = { k: { count: 1, firstSeen: 1, lastSeen: 1, recent: [1] } }
    expect(countUses({ usage: stored, keys: [], flaggedKeys: [], matchedKeys: ['k'], now: 9 }).k).toEqual({ count: 2, matched: 1, firstSeen: 1, lastSeen: 9, recent: [1, 9] })
    const matched = countUses({ usage: {}, keys: [], flaggedKeys: [], matchedKeys: ['k'], now: 5 })
    expect(countUses({ usage: matched, keys: ['k'], flaggedKeys: [], matchedKeys: [], now: 6 }).k).toMatchObject({ count: 2, matched: 1 })
    expect(countUses({ usage: matched, keys: [], flaggedKeys: [], matchedKeys: ['k'], now: 6 }).k).toMatchObject({ count: 2, matched: 2 })
    expect(toRuleUsage({ stored: { k: { count: 1, matched: 2, firstSeen: 1, lastSeen: 1, recent: [1] }, j: { count: 1, matched: 'x', firstSeen: 1, lastSeen: 1, recent: [1] } } })).toEqual({ k: { count: 1, matched: 2, firstSeen: 1, lastSeen: 1, recent: [1] } })
    expect(toRuleUsage({ stored })).toEqual(stored)
    expect(describeUse({ use: stored.k, now: 1 })).not.toContain('matched')
  })

  test('parses a thread\'s remembered line in automatic and needs-user, without its origin marker', () => {
    const text = 'automatic:\n  - thread: t1  comment: 1  at: a.ts:3\n    nature: authoritative\n    ask: x\n    remembered: [U-001] prefer early returns  (you)\nneeds-user:\n  - thread: t2  comment: 2  at: a.ts:9\n    reason: risky: y\n    ask: z\n    remembered: [T-002] keep tests beside code (team)'
    expect(parseThreadRules({ text })).toEqual(['[U-001] prefer early returns', '[T-002] keep tests beside code'])
  })

  test('splits a remembered line that names two rules, with or without a separator', () => {
    expect(parseThreadRules({ text: '    remembered: [U-001] prefer early returns (you); [T-001] keep tests beside the code (team)' })).toEqual(['[U-001] prefer early returns', '[T-001] keep tests beside the code'])
    expect(parseThreadRules({ text: '    remembered: [U-001] prefer early returns (you) [T-001] keep tests beside the code (team)' })).toEqual(['[U-001] prefer early returns', '[T-001] keep tests beside the code'])
  })

  test('ignores a none remembered line, the edit-rules list and a reply without remembered lines', () => {
    expect(parseThreadRules({ text: 'automatic:\n  - thread: t1\n    remembered: none' })).toEqual([])
    expect(parseThreadRules({ text: 'edit-rules:\n  - [U-003] use pnpm  (stated by user, from you)' })).toEqual([])
    expect(parseThreadRules({ text: 'already-handled:\n  - thread: t3  at: a.ts:1  note: done' })).toEqual([])
  })

  test('parses only the sweep-diff rule lines as flagged', () => {
    expect(parseFlagged({ text: '- a.ts:3  nested ifs  — rule: [U-014] prefer early returns (stated by user)\n- ask before pushing  (seen 2x)\nclean' })).toEqual(['[U-014] prefer early returns'])
  })

  test('parses a style flag naming a rule, with or without its ID', () => {
    expect(parseStyleFlags({ text: '- style: [U-001] prefer early returns  — rewrite the intro' })).toEqual(['[U-001] prefer early returns'])
    expect(parseStyleFlags({ text: '- style: [U-001]  — rewrite the intro' })).toEqual(['[U-001]'])
    expect(parseStyleFlags({ text: '- style: prefer early returns  — rewrite the intro' })).toEqual(['prefer early returns'])
  })

  test('ignores unsupported, missing and convention flags and clean', () => {
    expect(parseStyleFlags({ text: '- unsupported: [U-001] x  — y\n- missing: z  — w\n- convention: [U-002] q  — r' })).toEqual([])
    expect(parseStyleFlags({ text: 'clean' })).toEqual([])
  })

  test('parses only the style lines of a mixed reply', () => {
    expect(parseStyleFlags({ text: '- unsupported: claims a fix  — drop it\n- style: [U-001] prefer early returns  — a\n- convention: no Fixes  — b\n- style: [T-002] keep tests beside code  — c\nmemory-candidate: x' })).toEqual(['[U-001] prefer early returns', '[T-002] keep tests beside code'])
  })

  test('parses a review-pr reply\'s rule fields, skipping null and empty', () => {
    expect(parseReviewRules({ text: '  - path: a.ts\n    rule: [U-014] prefer early returns (stated by user)\n    rule: null\n    rule:\n    rule: "use pnpm"\n- a bullet' })).toEqual(['[U-014] prefer early returns', 'use pnpm'])
  })

  test('ignores rule lines inside a comment body block', () => {
    expect(parseReviewRules({ text: '  - path: a.yml\n    rule: null\n    body: |-\n      **Suggestion:** x\n      ```suggestion\n      rule: no\n      ```' })).toEqual([])
  })

  test('drops stored values that are not usage', () => {
    expect(toRuleUsage({ stored: { a: { count: 1, firstSeen: 1, lastSeen: 1, recent: [1] }, b: { count: 'x' }, c: null, d: { count: 1, flagged: 'x', firstSeen: 1, lastSeen: 1, recent: [1] } } })).toEqual({ a: { count: 1, firstSeen: 1, lastSeen: 1, recent: [1] } })
    expect(toRuleUsage({ stored: ['junk'] })).toEqual({})
  })

  test('sorts rules into stale and often', () => {
    const usage = {
      [hashRule({ text: 'a' })]: { count: 9, firstSeen: 0, lastSeen: NOW - 30 * DAY, recent: [NOW - 30 * DAY] },
      [hashRule({ text: 'b' })]: { count: 6, firstSeen: 0, lastSeen: NOW, recent: [NOW - 31 * DAY, NOW - DAY, NOW - DAY, NOW, NOW, NOW] },
      [hashRule({ text: 'c' })]: { count: 4, firstSeen: 0, lastSeen: NOW, recent: [NOW, NOW, NOW, NOW] },
    }
    const { stale, often } = describeRules({ entries: ['a', 'b', 'c', 'd', 'D.'], usage, now: NOW })
    expect(stale.map(row => row.rule)).toEqual(['a', 'd'])
    expect(often.map(row => [row.rule, row.recentUses])).toEqual([['b', 5]])
  })

  test('describes a rule\'s use', () => {
    expect(describeUse({ now: NOW })).toBe('never seen')
    expect(describeUse({ use: { count: 3, firstSeen: 0, lastSeen: NOW - 1000, recent: [] }, now: NOW })).toBe('seen 3× · last seen today')
    expect(describeUse({ use: { count: 1, firstSeen: 0, lastSeen: NOW - 31 * DAY, recent: [] }, now: NOW })).toBe('seen 1× · last seen 31d ago')
    expect(describeUse({ use: { count: 5, flagged: 3, firstSeen: 0, lastSeen: NOW - 2 * DAY, recent: [] }, now: NOW })).toBe('seen 5× · flagged 3× · last seen 2d ago')
    expect(describeUse({ use: { count: 5, flagged: 3, matched: 2, firstSeen: 0, lastSeen: NOW - 2 * DAY, recent: [] }, now: NOW })).toBe('seen 5× · flagged 3× · matched 2× · last seen 2d ago')
  })
})
