# arch-map: keeping the map current

`cops:pr-start` and `cops:pr-wrap-up` read this when their `scout-repo` profile's `architecture:` line reads anything but `none` or `current`. The line names the map and its stale packages (`scout-repo.md`).

A `global:` map is refreshed without asking: it lives outside the product repository and describes the default branch. A `local:` map is updated only in the PR that made it stale, since updating it is a change to that PR.

## Refreshing

Given the stale packages, a git range and a `ref:`:

1. **Check.** Call `cops:pr-oracle` in `arch-map` mode on the `light` tier with `check: <range>`, the stale packages, never `.`, as `packages:`, and `map-base:` and `map-file:` as [SKILL.md](SKILL.md) Step 1 sets them ([arch-map.md](../../references/pr-oracle/modes/arch-map.md) → "Check before a rebuild"). Mark the handoff `arch-map check`. A failed call → treat every package as `changed`.
2. **Unchanged packages** → no rebuild. In a `global:` map, set the `%% built-from:` line in each one's map file, and in a stale root map, to `ref:`'s full sha so it stops reading stale. In a `local:` map, leave them.
3. **Changed packages** → rebuild only those, as [SKILL.md](SKILL.md) Steps 2–3 say, with them as `packages:` and `mode:` read from each one's map heading: one call per mode, never asking. Never pass the root map (`.`) as a package: its `System` view draws from the packages' sources and is redrawn by every `components` call. Mark each handoff `arch-map`.
4. **Nothing to write** → every file's text is the same as before: write nothing and commit nothing.

## pr-start

At Step 2, after the oracle reply and before the card:

- **`global … stale`** → refresh it now with range `<oldest stale built-from>..origin/<default branch>` and `ref: origin/<default branch>`, on autopilot too. The card's evidence and size then read the current map. A failed rebuild → say so in one line and go on with the stale map.
- **`local … stale`** → do nothing on this PR: the default branch's map is behind. Say once in the final report, before `Handoffs:`: `<file>'s architecture map is behind <default branch>; /cops:arch-map refreshes it.`
- **`unchecked`** → do nothing.

## pr-wrap-up

At Step 7, after the PR is updated. The profile's `architecture:` line can be stale from base-branch drift, and on autopilot it is pr-start's, read before this PR's commits. So whatever triggered this, check a `local` map yourself against this PR's own files: run `git diff --name-only origin/<base>...HEAD` and match the result against the `%% sources:` globs in each map file. No match leaves the map current, and nothing below applies.

- **`local`, packages matched** → run "Refreshing" steps 1–2 with range `origin/<base>...HEAD`. Every package `unchanged` → stop here, without asking. Otherwise ask, as one question (`CONVENTIONS-posts.md` → "Approving drafts: one question per item"): `This PR changes how <the changed packages> fit together, and the <file> architecture map shows them. Update the map in this PR?`
  - Yes → run steps 3–4 with `ref: HEAD`. Text changed → commit the changed map files alone as `docs: refresh architecture map`, with the trailers in `CONVENTIONS-pr-metadata.md` → "Commit trailers" (`Skill: cops:pr-wrap-up`, and `Approved-by:` since the user said yes), and push.
  - No → leave it, and don't ask again for this PR in this conversation.
  - Autopilot → don't ask: do as for yes, without `Approved-by:`. The stage report says `architecture map refreshed`, or `architecture map current` when nothing was written.
- **`global … stale`** → do nothing: the `global:` map follows the default branch, and the next `pr-start` after this PR merges refreshes it.
