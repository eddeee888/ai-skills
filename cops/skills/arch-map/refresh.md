# arch-map: keeping the map current

`cops:pr-start` and `cops:pr-wrap-up` read this when their `scout-repo` profile's `architecture:` line reads anything but `none` or `current`; `cops:pr-wrap-up` also reads it for `none` and `current` with a `local:` store. The line names the map, its stale packages and its stale filtered maps (`scout-repo.md`).

A `global:` map is refreshed without asking: it lives outside the product repository and describes the default branch. A `local:` map is updated only in the PR that made it stale, since updating it is a change to that PR.

## Refreshing

Given the stale packages, a git range and a `ref:`:

1. **Check.** Call `cops:pr-oracle` in `arch-map` mode on the `light` tier with `check: <range>`, the stale packages, never `.`, as `packages:`, and `map-base:` and `map-file:` as [SKILL.md](SKILL.md) Step 1 sets them ([arch-map.md](../../references/pr-oracle/modes/arch-map.md) → "Check before a rebuild"). Mark the handoff `arch-map check`. A failed call → treat every package as `changed`.
2. **Unchanged packages** → no rebuild. In a `global:` map, set the `%% built-from:` line in each one's map file, and in a stale root map, to `ref:`'s full sha so it stops reading stale. In a `local:` map, leave them.
3. **Changed packages** → rebuild only those, as [SKILL.md](SKILL.md) Steps 2–3 say, with them as `packages:` and `mode:` read from each one's map heading: one call per mode, never asking. Never pass the root map (`.`) as a package: its `System` view draws from the packages' sources and is redrawn by every `components` call. Mark each handoff `arch-map`.
4. **Nothing to write** → every file's text is the same as before: write nothing and commit nothing.

## Filtered maps

A filtered map covers one endpoint or prefix (`/cops:arch-map components --path`) and sits next to that code. Find them all, with or without a root map: the `*ARCHITECTURE.md` files under the map base that hold `<!-- cops:arch-map:start -->` and whose `Regenerate:` line has `--path`. In a checkout:

```bash
git grep --untracked -lE -e '^Regenerate: .* --path ' -- '*ARCHITECTURE.md'
```

Refresh the stale ones with the steps above, in calls of their own:

- **Check** → one call for all of them, with their files as `path:` and no `packages:` ([arch-map-path.md](../../references/pr-oracle/modes/arch-map-path.md) → "Check").
- **Rebuild** → one call per changed map, with `mode: components`, `path:` the pattern from its own `Regenerate:` line, and `packages:` the package paths after that pattern; none → the package holding the file, or `all` in a single-package repository. Write it as SKILL.md → "Writing a filtered map" says, but keep the old `Regenerate:` line in the new block, so a package the refresh picked is never added to it.
- **`no match`** → the endpoint was removed or renamed. Keep the file and report it: `<file> maps --path "<pattern>", which matches no endpoint now; delete it or move it.` Never delete it yourself.
- **The map comes back under another `file:`** → the handler or router moved. Write the new file, keep the old one, and report the old one the same way, naming the new file.

A report from the last two goes in the final report, or the autopilot stage report, even when nothing was written.

## pr-start

At Step 2, after the oracle reply and before the card:

- **`global … stale`** → refresh it now with range `<oldest stale built-from>..origin/<default branch>` and `ref: origin/<default branch>`, on autopilot too. The card's evidence and size then read the current map. A failed rebuild → say so in one line and go on with the stale map.
- **`local … stale`** → do nothing on this PR: the default branch's map is behind. Say once in the final report, before `Handoffs:`: `<file>'s architecture map is behind <default branch>; /cops:arch-map refreshes it.` For a filtered map, name its file and the command on its `Regenerate:` line.
- **`unchecked`** → do nothing.

## pr-wrap-up

At Step 7, after the PR is updated. The profile's `architecture:` line can be stale from base-branch drift, and on autopilot it is pr-start's, read before this PR's commits. So whatever triggered this, check a `local` map yourself against this PR's own files: run `git diff --name-only origin/<base>...HEAD` and match the result against the `%% sources:` globs in each map file, filtered maps included. Skip changed files named `*ARCHITECTURE.md`: they are maps, not code. No match, or no map → go on to "Missing maps".

- **`local`, packages or filtered maps matched** → run "Refreshing" steps 1–2 with range `origin/<base>...HEAD`. Every one `unchanged` → don't ask; go on to "Missing maps". Otherwise ask, as one question (`CONVENTIONS-posts.md` → "Approving drafts: one question per item"): `This PR changes how <the changed packages, or filtered maps' patterns> fit together, and the <file> architecture map shows them. Update the map in this PR?`
  - Yes → run steps 3–4 with `ref: HEAD`. Text changed → commit the changed map files alone as `docs: refresh architecture map`, with the trailers in `CONVENTIONS-pr-metadata.md` → "Commit trailers" (`Skill: cops:pr-wrap-up`, and `Approved-by:` since the user said yes), and push.
  - No → leave it, and don't ask again for this PR in this conversation.
  - Autopilot → don't ask: do as for yes, without `Approved-by:`. The stage report says `architecture map refreshed`, or `architecture map current` when nothing was written.
- **`global … stale`** → do nothing: the `global:` map follows the default branch, and the next `pr-start` after this PR merges refreshes it. Skip "Missing maps" too.

## Missing maps

`cops:pr-wrap-up` with a `local:` store ends its map step here. From `git diff origin/<base>...HEAD`, tests aside, list what this PR adds or edits that has no map yet:

- **A new API** → a package this PR adds that serves HTTP requests, with no map of its own: `/cops:arch-map components <package path>`, or `/cops:arch-map components` in a single-package repository. Don't also list its endpoints.
- **An endpoint added or edited** in any other package → its registration, or its handler's code, is in the diff, and no filtered map's pattern matches it: `/cops:arch-map components --path "<METHOD> <path>"`, with its full registered path, and `GET` when registered for any method. Always one endpoint, never a group. A package map does not cover an endpoint here. Skip removed endpoints.

Nothing listed → say nothing. Otherwise ask once, as one question where the user can pick any of them, or none: `This PR adds or edits <endpoints and APIs> with no architecture map. Generate one?` Each option is one entry, its description the command it runs. More entries than the question tool takes → offer all, none, or a typed selection, with every entry in the question.

- Picked → for each, run [SKILL.md](SKILL.md) Steps 1–3 with that command and `ref: HEAD`, one at a time, and mark each handoff `arch-map`. A run that stops, such as a file that already holds a different map → report its message and go on. Then commit the new and changed map files alone as `docs: add architecture map`, with the trailers and push as for a refresh.
- Not picked → leave it, and don't offer it again for this PR in this conversation.
- Autopilot → create nothing; list each command in the stage report.
