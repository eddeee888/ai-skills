// Reports whether COPS is set up correctly, from the session-start hook's `COPS …` lines on stdin.
// Read-only: it reads the plugin manifest and the MEMORY.md files and runs read-only git commands, and never writes, commits or pushes memory.
// Usage: printf '%s\n' '<COPS lines>' | node doctor.ts --pr-oracle=<ok|fallback|inline> --pr-sidekick=<ok|fallback|inline> [--verbose]

import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { countLines } from '../../hooks/status-line.ts'
import { parseMemoryGit } from '../../hooks/memory-git.ts'
import { buildReport, parseSession, type AgentState } from './report.ts'

// Both hosts' manifests carry the same version, and an install has both.
const version = ((): string | undefined => {
  try {
    const manifest: { version?: unknown } = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
    return typeof manifest.version === 'string' ? manifest.version : undefined
  } catch {
    return undefined
  }
})()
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
const agentState = ({ name }: { name: string }): AgentState | undefined => {
  const value = process.argv.find(arg => arg.startsWith(`--${name}=`))?.split('=')[1]
  return value === 'ok' || value === 'fallback' || value === 'inline' ? value : undefined
}
const report = buildReport({
  version,
  session,
  verbose: process.argv.includes('--verbose'),
  usage: {
    personal: root && session.username ? lineCount({ file: `${root}/users/${session.username}/MEMORY.md` }) : undefined,
    team: root ? lineCount({ file: `${root}/team/MEMORY.md` }) : undefined,
  },
  git: porcelain === undefined ? undefined : parseMemoryGit({ porcelain, ahead }),
  isWritingStyleFound,
  agents: { oracle: agentState({ name: 'pr-oracle' }), sidekick: agentState({ name: 'pr-sidekick' }) },
})
process.stdout.write(`${report}\n`)
