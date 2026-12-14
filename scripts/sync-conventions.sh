#!/usr/bin/env bash
# Copy the root CONVENTIONS*.md files over each plugin's copy (cops/ and oss/), and the
# cops hook files cops-hq shares over cops-hq's copies.

set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

for root_copy in "$ROOT"/CONVENTIONS*.md; do
  [ -f "$root_copy" ] || continue
  for plugin in cops oss; do
    cp "$root_copy" "$ROOT/$plugin/${root_copy##*/}" || exit 1
  done
done

for name in memory-context.sh memory-git.ts status-line.ts; do
  cp "$ROOT/cops/hooks/$name" "$ROOT/cops-hq/hooks/$name" || exit 1
done

echo "Synced root CONVENTIONS*.md to cops/ and oss/, and the shared hook files to cops-hq/."
