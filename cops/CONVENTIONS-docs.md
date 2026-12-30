# Shared conventions: docs

## Keep existing docs true

*Default* — the user's ask in this conversation, or an `overrides:` line in the `pr-oracle` profile naming this section (without the oracle: a different rule in the repo's `CLAUDE.md` or `CONTRIBUTING.md` — "Companion plugin: `cops`"), replaces it ("Defaults and contracts").

A change that makes an existing doc false corrects that doc in the same PR.

1. **Collect the public names** the change adds, renames, removes or alters: flags, env vars, commands, endpoints, exports, config keys, default values. For a rename or a new value, take the old one; for changed behavior, the name itself. No public name changed, as in an internal refactor → stop, no search.
2. **Search the tracked docs once**, for fixed strings as whole words: `README*`, `docs/`, and other hand-written Markdown or MDX, code examples and config tables included.

   ```bash
   git grep -nIwF -e '<name>' -e '<name>' -- '*README*' '*.md' '*.mdx' 'docs/' '*/docs/*'
   ```

   A name too common to search → narrow it with its context: `--port`, not `port`. A name that starts or ends with punctuation and can touch a word, such as the endpoint `/users` in `https://api.example.com/users` → search it without `-w`.
3. **Read each hit** and keep only the lines the change makes false.

Limits:

- Edit only lines that became false. No rewording, restructuring or additions around them.
- Skip generated docs, released changelog entries, vendored files, and architecture maps, which `cops:arch-map` owns.
- A new public feature with no docs → suggest docs in the report. Never write them unasked.
