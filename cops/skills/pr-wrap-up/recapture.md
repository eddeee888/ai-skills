# pr-wrap-up: capture the after

Read this when the PR body holds a `<details>` evidence manifest. Manifest, statuses, stale check, `how` guardrail, hand-edited manifest and secret backstop: `CONVENTIONS-evidence.md`.

## Procedure

Runs with no oracle; the `how` path makes no model call.

1. Run the stale check per `CONVENTIONS-evidence.md`. A hand-edited manifest ends here.
2. Capture the after of each scenario with no after or a stale one, never the before, local-only: start the manifest's `serve` (if any) in the background and wait for its URL to answer (timeout → `not-captured`), then run `how`, or with no `how` capture it from its `input` and `expect` per `CONVENTIONS-evidence.md`, and stop the server. Success → the new `@ <sha>` and status. Failure or a stale screenshot: the labels in `CONVENTIONS-verification.md`.
3. Update the manifest and the Before/After entries in the body draft (`CONVENTIONS-verification.md` → "Before and After"); nothing else in them changes. A pasted `manual` result is recorded as `captured-by-user` after the secret backstop.

## Return item

`evidence (n captured, n stale, n none)`: scenarios captured, left stale, and with nothing to do.
