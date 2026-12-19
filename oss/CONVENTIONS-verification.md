# Shared conventions: verification

A PR body's `## Verification` shows a reviewer why the change can be trusted.

## Verification checklist: name the test type, not the command

*Default* — the user's ask in this conversation, or an `overrides:` line in the `pr-oracle` profile naming this section (without the oracle: a different rule in the repo's `CLAUDE.md` or `CONTRIBUTING.md` — "Companion plugin: `cops`"), replaces it ("Defaults and contracts").

For checks run equivalently in CI, name the type: `- [x] Unit tests`, not `- [x] Ran \`pnpm test\``. Use literal commands only for manual checks beyond CI.

## Don't checklist an intentionally-failing check as done

For intentionally failing checkpoint tests, write `- [ ] Unit tests — intentionally failing, reproduces the bug`, never `- [x]`.

## Before and After: `### <name>` under `## Verification`

- **Verification is proof** on every PR. **Before/After is demonstration**, only for an observable surface. It never replaces Verification and never satisfies a card's Done when.

Show one `### <name>` subsection per scenario, `<name>` from the manifest's `name`, under `## Verification`, in card order, each Before then After: never top-level, side by side, or every Before grouped apart from every After. Each is `**Before** — <status> @ <sha>` or `**After** — <status> @ <sha>` then a fenced text block (`api` or `cli` input then output, `architecture` Mermaid labelled `drawn`, or a `mock` labelled `mock`), the `manual` block, or `pending: drop <name>.png here`. A flow lists its files in step order, pending as `pending: drop <name>-<step>.png here` per step. No After yet: `**After** — pending: run /cops:pr-wrap-up`. The collapsed `<details>` evidence manifest sits there; a rewritten body keeps all of it verbatim. A stale entry is labelled `stale since <sha>`, a stale screenshot goes back to `pending: drop <name>.png here`.

```text
manual: <scenario>
Needs: <what must be running or set up>
Expect: <what the output should show>
  <command>
```

Commands: the repo's own tooling or what the environment has, nothing invented (no tooling: say what is missing); `Needs:` and `Expect:` required. The agent never runs it.
