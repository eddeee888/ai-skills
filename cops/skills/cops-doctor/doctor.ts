// Reports whether COPS is set up correctly, from the session-start hook's `COPS …` lines on stdin.
// Read-only: it reads the MEMORY.md files and runs read-only git commands, and never writes, commits or pushes memory.
// Usage: printf '%s\n' '<COPS lines>' | node doctor.ts [--verbose]

import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { countLines } from '../../hooks/status-line.ts'
import { parseMemoryGit } from '../../hooks/memory-git.ts'
import { buildReport, parseSession } from './report.ts'

const session = parseSession({ text: readFileSync(0, 'utf8') })
const root = session.memory.state === 'on' ? session.memory.root : undefined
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
    return session.writingStyle !== undefined && statSync(session.writingStyle.path).isFile()
  } catch {
    return false
  }
})()
const report = buildReport({
  session,
  verbose: process.argv.includes('--verbose'),
  usage: {
    personal: root && session.username ? lineCount({ file: `${root}/users/${session.username}/MEMORY.md` }) : undefined,
    team: root ? lineCount({ file: `${root}/team/MEMORY.md` }) : undefined,
  },
  git: porcelain === undefined ? undefined : parseMemoryGit({ porcelain, ahead }),
  isWritingStyleFound,
})
process.stdout.write(`${report.join('\n')}\n`)
