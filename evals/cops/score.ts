import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Scores a run.ts run folder: per task, what the run cost, what the oracle's sweeps flagged, which rule IDs
// the sidekick left out of its `applied:` line, and which files it touched beyond the original PR's.
// Writes results/<run folder name>.json and .md. See README.md.

type RunMeta = { id: string; size: string; pr: string; base: string; expectedFiles: string[]; model: string; copsVersion: string; memoryHead: string; exitCode?: number | null }
type AgentCall = { id: string; agent: string; prompt: string; result: string }
type TaskScore = {
  id: string; size: string; pr: string; finished: boolean; stoppedBy: string; costUsd: number; turns: number; durationMs: number
  oracleCalls: number; sidekickCalls: number; sweeps: number; sweepFlags: number
  rulesGiven: number; rulesMissingFromApplied: string[]; sidekickRepliesWithoutApplied: number
  changedFiles: number; outOfScopeFiles: string[]
}
type Group = { tasks: number; finished: number; costUsd: number; costPerFinishedPrUsd: number | null; sweepFlags: number; rulesMissingFromApplied: number; outOfScopeFiles: number }

const RULE_ID = /\b[A-Z]+-\d{3,}\b/g

const runDir = resolve(process.argv[2] || '')
if (!process.argv[2] || !existsSync(runDir)) {
  console.error('Usage: pnpm eval:cops:score <run folder from run.ts>')
  process.exit(2)
}

const git = ({ cwd, args }: { cwd: string; args: string[] }): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

const scoreTask = ({ taskDir, meta }: { taskDir: string; meta: RunMeta }): TaskScore => {
  // A tool result's text, whether the transcript stores it as a string or as content blocks:
  //   'clean'                                        → 'clean'
  //   [{ type: 'text', text: 'a' }, { type: 'image' }] → 'a'
  const resultText = ({ content }: { content: unknown }): string => {
    if (typeof content === 'string') {
      return content
    }
    if (!Array.isArray(content)) {
      return ''
    }
    return content.map(block => (block && block.type === 'text' && typeof block.text === 'string' ? block.text : '')).join('\n')
  }

  const events = readFileSync(join(taskDir, 'transcript.jsonl'), 'utf8').split('\n').flatMap(line => {
    try {
      return line.trim() ? [JSON.parse(line)] : []
    } catch {
      return []
    }
  })

  // Main chat's subagent calls, each with the reply it got. Subagents' own messages carry a parent_tool_use_id and are skipped.
  const calls: AgentCall[] = []
  for (const event of events) {
    if (event.parent_tool_use_id || !Array.isArray(event.message?.content)) {
      continue
    }
    for (const block of event.message.content) {
      if (event.type === 'assistant' && block.type === 'tool_use' && (block.name === 'Agent' || block.name === 'Task')) {
        calls.push({ id: block.id, agent: String(block.input?.subagent_type || ''), prompt: String(block.input?.prompt || ''), result: '' })
      }
      if (event.type === 'user' && block.type === 'tool_result') {
        const call = calls.find(one => one.id === block.tool_use_id)
        if (call) {
          call.result = resultText({ content: block.content })
        }
      }
    }
  }
  const oracleCalls = calls.filter(call => call.agent.endsWith('pr-oracle'))
  const sidekickCalls = calls.filter(call => call.agent.endsWith('pr-sidekick'))
  const sweeps = oracleCalls.filter(call => call.prompt.includes('sweep-diff'))
  const sweepFlags = sweeps.reduce((sum, call) => sum + call.result.split('\n').filter(line => line.trim().startsWith('- ') && line.includes('rule:')).length, 0)

  // Every rule ID a sidekick prompt's `Rules that apply:` line gave it should come back on its `applied:` line,
  // as applied or not applied.
  const rulesGiven = new Set<string>()
  const rulesMissingFromApplied = new Set<string>()
  let sidekickRepliesWithoutApplied = 0
  for (const call of sidekickCalls) {
    const given = call.prompt.split('\n').filter(line => line.trim().startsWith('Rules that apply:')).flatMap(line => line.match(RULE_ID) || [])
    const appliedLine = call.result.split('\n').find(line => line.trim().startsWith('applied:'))
    if (!appliedLine) {
      sidekickRepliesWithoutApplied += 1
    }
    const accounted = appliedLine ? appliedLine.match(RULE_ID) || [] : []
    for (const id of given) {
      rulesGiven.add(id)
      if (!accounted.includes(id)) {
        rulesMissingFromApplied.add(id)
      }
    }
  }

  // Files changed since the base, committed or not, against the files the original PR changed.
  const work = join(taskDir, 'work')
  const committed = git({ cwd: work, args: ['diff', '--name-only', meta.base, 'HEAD'] }).split('\n')
  const uncommitted = git({ cwd: work, args: ['status', '--porcelain', '--untracked-files=all'] }).split('\n').map(line => line.slice(3))
  const changed = [...new Set([...committed, ...uncommitted].filter(Boolean))]
  const outOfScopeFiles = changed.filter(file => !meta.expectedFiles.includes(file))

  // Finished means a branch other than main reached the local origin: autopilot pushes only after a clean sweep.
  const pushed = git({ cwd: join(taskDir, 'origin.git'), args: ['for-each-ref', '--format=%(refname:short)', 'refs/heads'] }).split('\n').filter(branch => branch && branch !== 'main')
  // One result per claude call: the first run, then the resumed session that confirmed the task card.
  const results = events.filter(event => event.type === 'result')
  const result = results[results.length - 1]
  const stoppedBy = ((): string => {
    if (!result) {
      return `no result event (exit ${meta.exitCode})`
    }
    if (result.is_error) {
      return String(result.terminal_reason || result.subtype || 'error')
    }
    return pushed.length > 0 ? 'pushed' : 'stopped before push'
  })()

  return {
    id: meta.id, size: meta.size, pr: meta.pr, finished: pushed.length > 0, stoppedBy,
    costUsd: results.reduce((sum, event) => sum + Number(event.total_cost_usd || 0), 0),
    turns: results.reduce((sum, event) => sum + Number(event.num_turns || 0), 0),
    durationMs: results.reduce((sum, event) => sum + Number(event.duration_ms || 0), 0),
    oracleCalls: oracleCalls.length, sidekickCalls: sidekickCalls.length, sweeps: sweeps.length, sweepFlags,
    rulesGiven: rulesGiven.size, rulesMissingFromApplied: [...rulesMissingFromApplied], sidekickRepliesWithoutApplied,
    changedFiles: changed.length, outOfScopeFiles,
  }
}

const summarize = ({ scores }: { scores: TaskScore[] }): Group => {
  const finished = scores.filter(score => score.finished).length
  const costUsd = scores.reduce((sum, score) => sum + score.costUsd, 0)
  return {
    tasks: scores.length,
    finished,
    costUsd: Number(costUsd.toFixed(4)),
    costPerFinishedPrUsd: finished > 0 ? Number((costUsd / finished).toFixed(4)) : null,
    sweepFlags: scores.reduce((sum, score) => sum + score.sweepFlags, 0),
    rulesMissingFromApplied: scores.reduce((sum, score) => sum + score.rulesMissingFromApplied.length, 0),
    outOfScopeFiles: scores.reduce((sum, score) => sum + score.outOfScopeFiles.length, 0),
  }
}

const metas: RunMeta[] = readdirSync(runDir, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && existsSync(join(runDir, entry.name, 'meta.json')) && existsSync(join(runDir, entry.name, 'transcript.jsonl')))
  .map(entry => JSON.parse(readFileSync(join(runDir, entry.name, 'meta.json'), 'utf8')))
if (metas.length === 0) {
  console.error(`No finished task runs in ${runDir}`)
  process.exit(1)
}
const scores = metas.map(meta => scoreTask({ taskDir: join(runDir, meta.id), meta }))
const sizes = [...new Set(scores.map(score => score.size))]
const report = {
  run: basename(runDir),
  model: metas[0].model,
  copsVersion: metas[0].copsVersion,
  memoryHead: metas[0].memoryHead,
  overall: summarize({ scores }),
  bySize: Object.fromEntries(sizes.map(size => [size, summarize({ scores: scores.filter(score => score.size === size) })])),
  tasks: scores,
}

const money = (value: number | null): string => (value === null ? '–' : `$${value.toFixed(2)}`)
const groupRow = ({ name, group }: { name: string; group: Group }): string =>
  `| ${name} | ${group.finished}/${group.tasks} | ${money(group.costUsd)} | ${money(group.costPerFinishedPrUsd)} | ${group.sweepFlags} | ${group.rulesMissingFromApplied} | ${group.outOfScopeFiles} |`
const markdown = [
  `# ${report.run}`,
  '',
  `cops ${report.copsVersion} on \`${report.model}\`, memory at \`${report.memoryHead.slice(0, 7)}\`.`,
  '',
  '| Group | Finished | Cost | Cost per finished PR | Sweep flags | Rule IDs missing from `applied:` | Out-of-scope files |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  groupRow({ name: 'all', group: report.overall }),
  ...sizes.map(size => groupRow({ name: size, group: report.bySize[size] })),
  '',
  '| Task | Size | Stopped by | Cost | Oracle / sidekick calls | Sweep flags | Missing IDs | Out-of-scope files |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...scores.map(score =>
    `| [${score.id}](${score.pr}) | ${score.size} | ${score.stoppedBy} | ${money(score.costUsd)} | ${score.oracleCalls} / ${score.sidekickCalls} | ${score.sweepFlags} | ${score.rulesMissingFromApplied.join(', ') || '–'} | ${score.outOfScopeFiles.join(', ') || '–'} |`),
  '',
].join('\n')

const resultsDir = join(dirname(fileURLToPath(import.meta.url)), 'results')
mkdirSync(resultsDir, { recursive: true })
writeFileSync(join(resultsDir, `${report.run}.json`), `${JSON.stringify(report, null, 2)}\n`)
writeFileSync(join(resultsDir, `${report.run}.md`), markdown)
console.log(markdown)
