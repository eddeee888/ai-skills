# Shared conventions: docs

## Keep existing docs true

*Default* — the user's ask in this conversation, or an `overrides:` line in the `pr-oracle` profile naming this section (without the oracle: a different rule in the repo's `CLAUDE.md` or `CONTRIBUTING.md` — "Companion plugin: `cops`"), replaces it ("Defaults and contracts").

A change that makes an existing doc false corrects that doc in the same PR.

1. **Collect the public names** the change adds, renames, removes or alters: flags, env vars, commands, endpoints, exports, config keys, default values. For a rename or a new value, take the old one; for changed behavior, the name itself. No public name changed, as in an internal refactor → stop, no search.
2. **Start from the READMEs.** List the links in every tracked `README*`, one level deep. A hand-written file in the repo is a doc whatever its extension or folder; a source file is not.
3. **Search the docs once**, for fixed strings as whole words, code examples and config tables included: the READMEs, the files they link to, and other hand-written text docs.

   ```bash
   git grep -nIwF -e '<name>' -e '<name>' -- '*README*' '*.md' '*.mdx' '*.rst' '*.adoc' '*.txt' 'docs/' '*/docs/*' <linked files>
   ```

   A name too common to search → narrow it with its context: `--port`, not `port`. A name that starts or ends with punctuation and can touch a word, such as the endpoint `/users` in `https://api.example.com/users` → search it without `-w`.
4. **Read each hit** and keep only the lines the change makes false.

Limits:

- Edit only lines that became false. No rewording, restructuring or additions around them.
- Skip generated docs, released changelog entries, vendored files, and architecture maps, which `cops:arch-map` owns.
- A linked page outside the repo, such as a docs site, wiki or another repo → never edit it. If it looks related to a changed name, report `may need updating: <url>`.
- A new public feature with no docs → suggest docs in the report. Never write them unasked.
