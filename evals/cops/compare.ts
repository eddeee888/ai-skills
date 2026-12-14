import { readFileSync } from 'node:fs'

// Prints what changed between two score.ts results files, baseline first, as Markdown. See README.md.

type Group = { tasks: number; finished: number; costUsd: number; costPerFinishedPrUsd: number | null; sweepFlags: number; rulesMissingFromApplied: number; outOfScopeFiles: number }
type TaskScore = { id: string; size: string; finished: boolean; costUsd: number; sweepFlags: number; rulesMissingFromApplied: string[]; outOfScopeFiles: string[] }
type Report = { run: string; model: string; copsVersion: string; memoryHead: string; overall: Group; bySize: Record<string, Group>; tasks: TaskScore[] }

const [basePath, headPath] = process.argv.slice(2)
if (!basePath || !headPath) {
  console.error('Usage: node evals/cops/compare.ts <baseline results .json> <new results .json>')
  process.exit(2)
}
const base: Report = JSON.parse(readFileSync(basePath, 'utf8'))
const head: Report = JSON.parse(readFileSync(headPath, 'utf8'))

// A change with its sign, and as a percentage of the baseline when that is above zero:
//   1.5 → 1.2, money  → '-$0.30 (-20%)'
//   2 → 3, count      → '+1 (+50%)'
//   0 → 2, count      → '+2'
//   2 → 2, count      → '±0'
//   null → 1.2, money → '–'
const delta = ({ before, after, money }: { before: number | null; after: number | null; money: boolean }): string => {
  if (before === null || after === null) {
    return '–'
  }
  const change = after - before
  const sign = change > 0 ? '+' : change < 0 ? '-' : '±'
  const amount = money ? `${sign}$${Math.abs(change).toFixed(2)}` : `${sign}${Math.abs(change)}`
  if (before <= 0 || change === 0) {
    return amount
  }
  const percent = Math.round((change / before) * 100)
  return `${amount} (${percent > 0 ? '+' : ''}${percent}%)`
}
const money = (value: number | null): string => (value === null ? '–' : `$${value.toFixed(2)}`)

const groupRows = ({ name, before, after }: { name: string; before: Group | undefined; after: Group | undefined }): string[] => {
  if (!before || !after) {
    return [`| ${name} | only in ${before ? 'baseline' : 'new run'} | | |`]
  }
  return [
    `| ${name}: finished | ${before.finished}/${before.tasks} | ${after.finished}/${after.tasks} | ${delta({ before: before.finished, after: after.finished, money: false })} |`,
    `| ${name}: cost | ${money(before.costUsd)} | ${money(after.costUsd)} | ${delta({ before: before.costUsd, after: after.costUsd, money: true })} |`,
    `| ${name}: cost per finished PR | ${money(before.costPerFinishedPrUsd)} | ${money(after.costPerFinishedPrUsd)} | ${delta({ before: before.costPerFinishedPrUsd, after: after.costPerFinishedPrUsd, money: true })} |`,
    `| ${name}: sweep flags | ${before.sweepFlags} | ${after.sweepFlags} | ${delta({ before: before.sweepFlags, after: after.sweepFlags, money: false })} |`,
    `| ${name}: rule IDs missing from \`applied:\` | ${before.rulesMissingFromApplied} | ${after.rulesMissingFromApplied} | ${delta({ before: before.rulesMissingFromApplied, after: after.rulesMissingFromApplied, money: false })} |`,
    `| ${name}: out-of-scope files | ${before.outOfScopeFiles} | ${after.outOfScopeFiles} | ${delta({ before: before.outOfScopeFiles, after: after.outOfScopeFiles, money: false })} |`,
  ]
}

// Only what differs besides the plugin keeps the comparison fair, so each other difference is called out.
const warnings = [
  base.model !== head.model ? `Different models: \`${base.model}\` → \`${head.model}\`.` : '',
  base.memoryHead !== head.memoryHead ? `Different memory commits: \`${base.memoryHead.slice(0, 7)}\` → \`${head.memoryHead.slice(0, 7)}\`.` : '',
  base.tasks.length !== head.tasks.length ? `Different task counts: ${base.tasks.length} → ${head.tasks.length}; only tasks in both are compared below.` : '',
].filter(Boolean)

const sizes = [...new Set([...Object.keys(base.bySize), ...Object.keys(head.bySize)])]
const shared = base.tasks.flatMap(before => {
  const after = head.tasks.find(task => task.id === before.id)
  return after ? [{ before, after }] : []
})

console.log([
  `# ${base.run} → ${head.run}`,
  '',
  `cops ${base.copsVersion} → ${head.copsVersion} on \`${head.model}\`.`,
  ...warnings.map(warning => `\n> [!WARNING]\n> ${warning}`),
  '',
  '| Metric | Baseline | New | Change |',
  '| --- | --- | --- | --- |',
  ...groupRows({ name: 'all', before: base.overall, after: head.overall }),
  ...sizes.flatMap(size => groupRows({ name: size, before: base.bySize[size], after: head.bySize[size] })),
  '',
  '| Task | Size | Finished | Cost | Sweep flags | Missing IDs | Out-of-scope files |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...shared.map(({ before, after }) => [
    `| ${before.id} | ${before.size}`,
    before.finished === after.finished ? (after.finished ? 'yes' : 'no') : `${before.finished ? 'yes' : 'no'} → ${after.finished ? 'yes' : 'no'}`,
    delta({ before: before.costUsd, after: after.costUsd, money: true }),
    delta({ before: before.sweepFlags, after: after.sweepFlags, money: false }),
    delta({ before: before.rulesMissingFromApplied.length, after: after.rulesMissingFromApplied.length, money: false }),
    `${delta({ before: before.outOfScopeFiles.length, after: after.outOfScopeFiles.length, money: false })} |`,
  ].join(' | ')),
  '',
].join('\n'))
