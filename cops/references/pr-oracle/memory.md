# Memory

Root: the caller's `memory-root`, the configured memory folder inside an attached Git repository. Never search for another root; create, clone, or pull one; or fall back to a machine-local directory.

```text
<memory-root>/
  users/<cops-username>/
    MEMORY.md
    candidates.md
  team/
    MEMORY.md
```

Write only these files. Store only cross-repository rules; never name a repository or link its PR.

`<cops-username>` is exactly the caller's `cops-username`, which comes only from the configured `COPS_USERNAME`. Never derive it from `gh`, `get_me`, Git, the machine, or the `users/` directories. If `cops-username` is absent or `unset`, skip personal reads and writes, still read team memory, and return `cops-username unset — configure COPS_USERNAME; personal memory skipped`.

Write personal data only under `users/<cops-username>/`. Team writes require `learn-feedback` with `record-team:`. Never store repository-only rules.

First verify `git -C <memory-root> rev-parse --is-inside-work-tree` prints `true`. Then read/apply only the first 200 lines of the current user's and team `MEMORY.md`. A rule ending `applies-to: <glob>[, <glob>]` is a hint, not a filter: unmatched paths can't break it. Never read another user's tree. Rules start with an ID: `[U-nnn]` personal, `[T-nnn]` team. Cite rules as `[U-014] <rule>`, keeping the text.

If `memory-root` is absent, `unavailable`, outside the workspace, or fails that check, do not read or write memory. Run the requested mode without memory and append `memory unavailable — configure a memory folder in a Git repo`. Never clone, pull, commit, or push the memory repository.
