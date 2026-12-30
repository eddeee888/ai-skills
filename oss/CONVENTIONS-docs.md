# Shared conventions: docs

## Keep existing docs true

*Default* — the user's ask in this conversation, or an `overrides:` line in the `pr-oracle` profile naming this section (without the oracle: a different rule in the repo's `CLAUDE.md` or `CONTRIBUTING.md` — "Companion plugin: `cops`"), replaces it ("Defaults and contracts").

A change that makes an existing doc false corrects that doc in the same PR.

1. **Collect the public names** the change adds, renames, removes or alters: flags, env vars, commands, endpoints, exports, config keys, default values. For a rename or a new value, take the old one; for changed behavior, the name itself. No public name changed, as in an internal refactor → stop, no search.
2. **Check the docs:** every README in the repo, and the hand-written docs in the repo they link to, one level deep. Nothing else.
3. **Find where they mention those names**, including in code examples, config tables and full URLs, and keep only the lines the change makes false.

Limits:

- Edit only lines that became false. No rewording, restructuring or additions around them.
- Skip generated docs, released changelog entries, vendored files, and architecture maps, which `cops:arch-map` owns.
- A linked page outside the repo, such as a docs site, wiki or another repo → never edit it. If it looks related to a changed name, report `may need updating: <url>`.
- A new public feature with no docs → suggest docs in the report. Never write them unasked.
