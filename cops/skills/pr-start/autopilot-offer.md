# pr-start: autopilot offer

Read this at Step 3, before showing any card, flag or not, and at Step 1 when `--autopilot` was passed. It holds the gate check and what the card offers. [autopilot.md](autopilot.md) holds the run itself.

## Username

`COPS username unset:` → autopilot is refused, as "Gate check" says; the card shows `🤖 Autopilot: not offered — COPS_USERNAME unset`.

## Gate check

Run this before the card; it only reads, after SKILL.md Step 1's own checks.

```bash
gh api repos/<owner>/<repo> --jq .permissions.push
```

- **Write access:** `permissions.push` is `true` (passes). Anything else is unknown, never a refusal: `false` (an app token reports it even when it can push), `gh` missing, unauthenticated or erroring, no `permissions` field, or `Resource not accessible by integration`. Record `push access unverified`. Run no MCP or host-tool check.
- **Username:** `COPS username unset:` refuses; a login passes.

The `autopilot` label is optional and never a gate.

Only an unset username refuses autopilot: with the flag, say so and offer the normal run; without it, the card shows `🤖 Autopilot: not offered — <failed gate>`. An unverified check refuses nothing. The normal run goes on from Step 2.

## At the card

When the username is set and the gate check passes or is unverified, autopilot is offered, and choosing it is the user's call; the card shows no `Autopilot:` line unless a note applies. Each note is a bullet under `🤖 Autopilot: advisory`:

- `Large` when the Size is Large;
- `high-risk scope (<area>)` when the scope touches security or auth, data loss, infrastructure or a public API;
- `Done when is an observable behavior` when it is not a test or a command;
- `push access unverified — the run stops at the push if it fails` when the gate check was unverified.

A note informs the choice and blocks nothing. Once offered:

- **With the flag**, `preapproved` too, the card gains this line above `Confirm, or edit any line.`:

  ```text
  Autopilot authorises: push, open PR, post review, push fixes, edit title and body, post notes, assign <login>
  ```

- **Without the flag**, the confirm screen offers two choices, `Confirm` and `Confirm on autopilot`; the second one's description is that same line. Without a question tool, print the line under the card as the offer.
- **A card that asks a question or shows options** keeps the offer. The choices are each answer, then `<recommended answer> on autopilot` with that same line as its description, then `Edit` if it still fits the question tool's option limit; the user can always edit in words.
- **A plan's `autopilot: no`** only means the item isn't preapproved (`cops:pr-series`). The card offers autopilot as it would anywhere else.

A typed answer that names autopilot, such as `A, autopilot`, counts as picking it.

The card is the only prompt. After an edit, show the card again with its notes updated.
