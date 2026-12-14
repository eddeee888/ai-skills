import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

// Runs `/cops:pr-start --autopilot` headless on each eval task, in a sandbox that can't reach GitHub,
// and keeps each run's transcript and checkout for score.ts. See README.md.

type Task = { id: string; size: string; pr: string; base: string; ask: string; expectedFiles: string[] }
type RunMeta = {
  id: string; size: string; pr: string; base: string; expectedFiles: string[]; model: string; budgetUsd: number
  copsVersion: string; memoryHead: string; command: string[]; startedAt: string; finishedAt?: string; exitCode?: number | null; confirmed?: boolean
}

const git = ({ cwd, args }: { cwd: string; args: string[] }): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

const { values } = parseArgs({
  options: {
    model: { type: 'string' },
    memory: { type: 'string' },
    username: { type: 'string', default: process.env.COPS_USERNAME },
    budget: { type: 'string', default: '5' },
    tasks: { type: 'string' },
    out: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
})
const dryRun = values['dry-run']
if (!dryRun && (!values.model || !values.memory || !values.username)) {
  console.error('Usage: pnpm eval:cops --model <opus|sonnet|haiku|id> --memory <COPS memory folder> --username <COPS username, default $COPS_USERNAME> [--budget 5] [--tasks pr-157,pr-86] [--out <dir>] [--dry-run]')
  process.exit(2)
}

const evalDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = git({ cwd: evalDir, args: ['rev-parse', '--show-toplevel'] })
const pluginDir = join(repoRoot, 'cops')
const copsVersion: string = JSON.parse(readFileSync(join(pluginDir, '.claude-plugin', 'plugin.json'), 'utf8')).version
const model = values.model || 'dry-run'
const budgetUsd = Number(values.budget)
const allTasks: Task[] = JSON.parse(readFileSync(join(evalDir, 'tasks.json'), 'utf8')).tasks
const wanted = values.tasks ? values.tasks.split(',') : allTasks.map(task => task.id)
const unknown = wanted.filter(id => !allTasks.some(task => task.id === id))
if (unknown.length > 0) {
  console.error(`Unknown task IDs: ${unknown.join(', ')}`)
  process.exit(2)
}
const tasks = allTasks.filter(task => wanted.includes(task.id))
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const runDir = resolve(values.out || join(evalDir, 'runs', `${stamp}-cops-${copsVersion}-${model}`))
mkdirSync(runDir, { recursive: true })

// gh fails on every call, so the run can't read or write GitHub; COPS falls back to git, and the
// autopilot run stops at opening the PR, after the push to the local origin.
const binDir = join(runDir, 'bin')
mkdirSync(binDir, { recursive: true })
writeFileSync(join(binDir, 'gh'), '#!/bin/sh\necho "gh is disabled in COPS evals" >&2\nexit 1\n')
chmodSync(join(binDir, 'gh'), 0o755)

// The memory snapshot: a copy of the repo holding the memory folder, so every task starts from the
// same rules and nothing a run writes reaches the real memory.
const memoryCopy = ((): { path: string; head: string } => {
  if (!values.memory) {
    return { path: '', head: 'none (dry run)' }
  }
  const memoryPath = resolve(values.memory)
  // The oracle reads personal rules from users/<username>/, so a username with no folder there runs without them.
  if (!existsSync(join(memoryPath, 'users', values.username || ''))) {
    console.error(`No users/${values.username}/ in ${memoryPath}: the run would load none of that user's rules.`)
    process.exit(2)
  }
  const memoryRepo = git({ cwd: memoryPath, args: ['rev-parse', '--show-toplevel'] })
  const copy = join(runDir, 'memory-repo')
  if (!existsSync(copy)) {
    cpSync(memoryRepo, copy, { recursive: true })
  }
  return { path: join(copy, relative(memoryRepo, memoryPath)), head: git({ cwd: memoryRepo, args: ['rev-parse', 'HEAD'] }) }
})()

const env = { ...process.env, PATH: `${binDir}:${process.env.PATH}`, COPS_MEMORY_PATH: memoryCopy.path, COPS_USERNAME: values.username }
const flags = [
  '--plugin-dir', pluginDir,
  '--setting-sources', 'project',
  '--strict-mcp-config',
  '--model', model,
  '--output-format', 'stream-json', '--verbose',
  '--dangerously-skip-permissions',
]

// Runs claude in the task's checkout, appending its stream-json to the task's transcript.
const runClaude = ({ taskDir, args }: { taskDir: string; args: string[] }): number | null => {
  const transcript = openSync(join(taskDir, 'transcript.jsonl'), 'a')
  const result = spawnSync('claude', args, { cwd: join(taskDir, 'work'), stdio: ['ignore', transcript, 'inherit'], env })
  closeSync(transcript)
  return result.status
}

// The result event of each claude call in the task's transcript so far, oldest first.
const readResults = ({ taskDir }: { taskDir: string }): Record<string, unknown>[] => {
  const transcriptPath = join(taskDir, 'transcript.jsonl')
  if (!existsSync(transcriptPath)) {
    return []
  }
  return readFileSync(transcriptPath, 'utf8').split('\n').flatMap(line => {
    try {
      const event = JSON.parse(line)
      return event.type === 'result' ? [event] : []
    } catch {
      return []
    }
  })
}

for (const task of tasks) {
  const taskDir = join(runDir, task.id)
  const work = join(taskDir, 'work')
  const origin = join(taskDir, 'origin.git')
  const metaPath = join(taskDir, 'meta.json')
  let meta: RunMeta
  if (existsSync(metaPath)) {
    meta = JSON.parse(readFileSync(metaPath, 'utf8'))
    // A confirmed task whose last call ended in an API error, such as a usage limit, is confirmed again.
    const lastResult = readResults({ taskDir }).at(-1)
    if (meta.confirmed && !(lastResult && lastResult.is_error)) {
      console.log(`${task.id}: already in ${taskDir}, skipped`)
      continue
    }
  } else {
    // A task stopped mid-run has no meta.json; start it again from a clean folder.
    rmSync(taskDir, { recursive: true, force: true })
    mkdirSync(taskDir, { recursive: true })

    // A checkout whose main is the task's base commit, pushing to a local bare origin.
    git({ cwd: taskDir, args: ['clone', '--quiet', '--no-checkout', repoRoot, work] })
    git({ cwd: work, args: ['checkout', '--quiet', '-B', 'main', task.base] })
    for (const branch of git({ cwd: work, args: ['for-each-ref', '--format=%(refname:short)', 'refs/heads'] }).split('\n')) {
      if (branch !== 'main') {
        git({ cwd: work, args: ['branch', '--quiet', '-D', branch] })
      }
    }
    git({ cwd: taskDir, args: ['init', '--quiet', '--bare', origin] })
    git({ cwd: work, args: ['remote', 'set-url', 'origin', origin] })
    git({ cwd: work, args: ['push', '--quiet', '-u', 'origin', 'main'] })
    git({ cwd: work, args: ['fetch', '--quiet', '--prune', 'origin'] })
    git({ cwd: origin, args: ['symbolic-ref', 'HEAD', 'refs/heads/main'] })

    const command = ['-p', `/cops:pr-start --autopilot ${task.ask}`, ...flags, '--max-budget-usd', String(budgetUsd)]
    meta = {
      id: task.id, size: task.size, pr: task.pr, base: task.base, expectedFiles: task.expectedFiles, model, budgetUsd,
      copsVersion, memoryHead: memoryCopy.head, command: ['claude', ...command], startedAt: new Date().toISOString(),
    }
    if (dryRun) {
      console.log(`${task.id}: sandbox ready at ${work} (main = ${task.base.slice(0, 7)})`)
      continue
    }
    console.log(`${task.id}: running on ${model} (cap $${budgetUsd})`)
    meta.exitCode = runClaude({ taskDir, args: command })
    writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`)
  }
  if (dryRun) {
    continue
  }

  // Autopilot still waits for the task card's confirmation, its only prompt, so answer it in the same
  // session within what is left of the task's budget.
  const pushed = git({ cwd: origin, args: ['for-each-ref', '--format=%(refname:short)', 'refs/heads'] }).split('\n').some(branch => branch && branch !== 'main')
  const results = readResults({ taskDir })
  const sessionId = String(results.at(-1)?.session_id || '')
  const remainingUsd = budgetUsd - results.reduce((sum, event) => sum + Number(event.total_cost_usd || 0), 0)
  if (!pushed && sessionId && remainingUsd > 0) {
    console.log(`${task.id}: confirming the task card ($${remainingUsd.toFixed(2)} left)`)
    meta.exitCode = runClaude({ taskDir, args: ['-p', 'Confirm', '--resume', sessionId, ...flags, '--max-budget-usd', remainingUsd.toFixed(2)] })
  }
  meta.confirmed = true
  meta.finishedAt = new Date().toISOString()
  writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`)
}

console.log(dryRun ? `Dry run done: ${runDir}` : `Done. Score it with: pnpm eval:cops:score ${relative(repoRoot, runDir)}`)
