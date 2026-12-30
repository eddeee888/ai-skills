#!/usr/bin/env bash
# Validate repository instruction contracts without Python.

set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
errors=()
budget_rows=()
review_workflow_words=0
review_workflow_limit=1850

# Accumulate an error while keeping all checks running.
fail() {
  local path="$1" message="$2"
  path="${path#"$ROOT"/}"
  errors[${#errors[@]}]="$path: $message"
}

# Count whitespace-delimited words of a file ("-" reads stdin), decoding UTF-8 so the
# count does not depend on the locale.
#   "naïve café — ok" → 4
word_count() {
  perl -CSD -ne '$n += () = /\S+/g; END { print $n + 0 }' "$1"
}

# Record one budget row (count, cap, headroom) and fail when the count is over the cap.
record_budget() {
  local name="$1" count="$2" limit="$3" label="$4"
  budget_rows[${#budget_rows[@]}]="$count"$'\t'"$limit"$'\t'"$((limit - count))"$'\t'"$name"
  [ "$count" -le "$limit" ] ||
    fail "$name" "$label is $count words; limit is $limit"
}

# Enforce one file's word budget.
check_budget() {
  local path="$ROOT/$1" limit="$2" label="$3"
  if [ ! -f "$path" ]; then
    fail "$path" "$label is budgeted but the file does not exist"
    return
  fi
  record_budget "$path" "$(word_count "$path")" "$limit" "$label"
}

# List matching repository files as NUL-delimited paths.
repository_files() {
  find "$ROOT" -type f -name "$1" ! -path '*/.git/*' ! -path '*/node_modules/*' -print0
}

# Parse every JSON file with jq.
validate_json() {
  if ! command -v jq >/dev/null 2>&1; then
    fail "JSON validation" "jq is required"
    return
  fi
  while IFS= read -r -d '' path; do
    detail="$(jq empty "$path" 2>&1)" ||
      fail "$path" "invalid JSON: $detail"
  done < <(repository_files '*.json')
}

# Check every shell script without executing it.
validate_shell() {
  while IFS= read -r -d '' path; do
    detail="$(bash -n "$path" 2>&1)" ||
      fail "$path" "bash -n failed: $detail"
  done < <(repository_files '*.sh')
}

# Keep shared convention copies identical across plugins.
validate_convention_copies() {
  local root_copy plugin plugin_copy
  for root_copy in "$ROOT"/CONVENTIONS*.md; do
    [ -f "$root_copy" ] || continue
    for plugin in cops oss; do
      plugin_copy="$ROOT/$plugin/${root_copy##*/}"
      if [ ! -e "$plugin_copy" ]; then
        fail "$plugin_copy" "missing copy of ${root_copy##*/}"
      elif ! cmp -s "$root_copy" "$plugin_copy"; then
        fail "$plugin_copy" "must be byte-identical to root ${root_copy##*/}; run bash scripts/sync-conventions.sh"
      fi
    done
  done
}

# Keep cops-hq's copies of the cops hook files it shares byte-identical to cops's own: the
# plugins install apart, so cops-hq can't import across to cops.
validate_cops_hq_copies() {
  local name
  for name in memory-context.sh memory-git.ts status-line.ts; do
    if [ ! -e "$ROOT/cops-hq/hooks/$name" ]; then
      fail "$ROOT/cops-hq/hooks/$name" "missing copy of cops/hooks/$name"
    elif ! cmp -s "$ROOT/cops/hooks/$name" "$ROOT/cops-hq/hooks/$name"; then
      fail "$ROOT/cops-hq/hooks/$name" "must be byte-identical to cops/hooks/$name; run bash scripts/sync-conventions.sh"
    fi
  done
  [ ! -e "$ROOT/cops/hooks/cops.tsx" ] && ! grep -q '"modules"' "$ROOT/cops/hooks/hooks.json" ||
    fail "$ROOT/cops/hooks/hooks.json" "cops must not ship a hooks module; it lives in cops-hq"
}

# Keep the HQ pane's handoff checklist in step with the orchestration convention:
# each cops skill's `Call points:` and `Required handoffs:` entries must be the
# labels of its EXPECTED_HANDOFFS in cops-hq/hooks/orchestration.ts.
#   `cops:pr-start` (`scout-repo` + `brief-task`, `sweep-diff`) → scout-repo + brief-task, sweep-diff
#   `cops:pr-start` (fix loop)                                  → fix loop
validate_orchestration_handoffs() {
  local convention="$ROOT/cops/CONVENTIONS-orchestration.md"
  local hooks="$ROOT/cops-hq/hooks/orchestration.ts" expected actual skill
  expected="$(perl -ne '
    next unless /^(Call points|Required handoffs): /;
    while (/`(cops:[\w-]+)` \(([^)]*)\)/g) {
      my $skill = $1;
      (my $labels = $2) =~ s/`//g;
      print "$skill\t$_\n" for split /,\s*/, $labels;
    }
  ' "$convention" | LC_ALL=C sort -u)"
  actual="$(perl -ne '
    $in = 1 if /^export const EXPECTED_HANDOFFS\b/;
    next unless $in;
    last if /^}/;
    $skill = $1 if /^\s*'\''(cops:[\w-]+)'\'': \[/;
    print "$skill\t$1\n" if /\blabel: '\''([^'\'']+)'\''/;
  ' "$hooks" | LC_ALL=C sort -u)"
  if [ -z "$expected" ] || [ -z "$actual" ]; then
    fail "$hooks" "no cops handoffs found to compare with ${convention#"$ROOT"/}"
    return
  fi
  while IFS= read -r skill; do
    [ -n "$skill" ] || continue
    fail "$hooks" "EXPECTED_HANDOFFS lacks ${skill/$'\t'/ } from ${convention#"$ROOT"/}"
  done < <(LC_ALL=C comm -23 <(printf '%s\n' "$expected") <(printf '%s\n' "$actual"))
  while IFS= read -r skill; do
    [ -n "$skill" ] || continue
    fail "$hooks" "EXPECTED_HANDOFFS has ${skill/$'\t'/ }, absent from ${convention#"$ROOT"/}"
  done < <(LC_ALL=C comm -13 <(printf '%s\n' "$expected") <(printf '%s\n' "$actual"))
}

# Keep the HQ pane's autopilot strip in step with autopilot.md → "The chain": AUTOPILOT_STAGES must
# list its numbered `cops:` skills in order, and stage args must carry the `cops:stage:<name>` marker.
validate_autopilot_chain() {
  local doc="$ROOT/cops/skills/pr-start/autopilot.md" hooks="$ROOT/cops-hq/hooks/autopilot-chain.ts" expected actual
  expected="$(perl -ne '
    $in = 1 if /^## The chain/;
    next unless $in;
    last if $in && /^## / && !/^## The chain/;
    print "$1\n" if /^\d+\. `(cops:[\w-]+)`/;
  ' "$doc")"
  actual="$(perl -ne '
    if (/^export const AUTOPILOT_STAGES = \[(.*)\]/) { print "$_\n" for $1 =~ /\x27(cops:[\w-]+)\x27/g }
  ' "$hooks")"
  if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
    fail "$hooks" "AUTOPILOT_STAGES must list ${expected//$'\n'/, } in order, as in ${doc#"$ROOT"/} → The chain; got: ${actual//$'\n'/, }"
  fi
  local names="${expected//cops:pr-/}"
  if ! grep -Fq "cops:stage:<${names//$'\n'/|}>" "$doc" || ! grep -Fq "match(/\\bcops:stage:" "$hooks"; then
    fail "$hooks" "stage args must carry the cops:stage:<name> marker, as in ${doc#"$ROOT"/} → The chain"
  fi
}

# Run the session-start hook and check its `COPS models:` line for each tier setting.
validate_memory_context_models() {
  local script="$ROOT/cops/hooks/memory-context.sh" out expected
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_MODEL_LIGHT -u COPS_MODEL_STANDARD -u COPS_MODEL_DEEP -u COPS_MEMORY_PATH \
    -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH bash "$script" claude 2>&1)"
  expected="COPS models: light=haiku standard=sonnet deep=opus"
  printf '%s\n' "$out" | grep -Fxq "$expected" ||
    fail "$script" "unset COPS_MODEL_* on Claude Code must print '$expected'; got: $out"
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_MODEL_LIGHT=inherit \
    COPS_MODEL_STANDARD='' COPS_MODEL_DEEP='b c' bash "$script" claude 2>&1)"
  expected="COPS models: light=inherit standard=sonnet deep=opus"
  printf '%s\n' "$out" | grep -Fxq "$expected" ||
    fail "$script" "set, empty, and invalid COPS_MODEL_* must print '$expected'; got: $out"
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_USERNAME=octocat bash "$script" claude 2>&1)"
  printf '%s\n' "$out" | grep -Fxq "COPS username: octocat" ||
    fail "$script" "COPS_USERNAME=octocat with memory off must print 'COPS username: octocat'; got: $out"
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_USERNAME='bad name' bash "$script" claude 2>&1)"
  printf '%s\n' "$out" | grep -q '^COPS username unset:' ||
    fail "$script" "an invalid COPS_USERNAME must print a line starting 'COPS username unset:'; got: $out"
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH -u COPS_USERNAME \
    -u CLAUDE_PLUGIN_OPTION_USERNAME bash "$script" claude 2>&1)"
  ! printf '%s' "$out" | grep -Fq "only team memory" ||
    fail "$script" "memory off with no COPS_USERNAME must not claim team memory is used; got: $out"
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_MODEL_LIGHT -u COPS_MODEL_STANDARD -u COPS_MEMORY_PATH \
    -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_MODEL_DEEP=d bash "$script" cursor 2>&1)"
  expected='light=inherit standard=inherit deep=d'
  printf '%s' "$out" | grep -Fq "$expected" && printf '%s' "$out" | jq -e .additional_context >/dev/null 2>&1 ||
    fail "$script" "cursor output must be JSON with '$expected'; got: $out"
}

# Run the session-start hook and check its writing-style lines: the default path when unset, the user's path when readable, a notice plus the default path otherwise.
validate_memory_context_writing_style() {
  local script="$ROOT/cops/hooks/memory-context.sh" out dir default_style
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_WRITING_STYLE -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH bash "$script" claude 2>&1)"
  default_style="$(cd "$ROOT/cops" && pwd -P)/CONVENTIONS-writing.md"
  printf '%s\n' "$out" | grep -Fxq "COPS writing style: $default_style" ||
    fail "$script" "unset COPS_WRITING_STYLE must print the plugin's default style path $default_style; got: $out"
  dir="$(mktemp -d)"
  printf '# style\n' >"$dir/style.md"
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_WRITING_STYLE="$dir/style.md" \
    bash "$script" claude 2>&1)"
  printf '%s\n' "$out" | grep -Fxq "COPS writing style: $(cd "$dir" && pwd -P)/style.md" ||
    fail "$script" "a readable COPS_WRITING_STYLE must print its absolute path; got: $out"
  out="$(env -u COPS_ARCHITECTURE_PATH -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_WRITING_STYLE="$dir/missing.md" \
    bash "$script" claude 2>&1)"
  printf '%s' "$out" | grep -Fq "COPS writing style unavailable:" ||
    fail "$script" "a missing COPS_WRITING_STYLE file must print the unavailable notice; got: $out"
  printf '%s\n' "$out" | grep -Fxq "COPS writing style: $default_style" ||
    fail "$script" "a missing COPS_WRITING_STYLE file must still print the default style path; got: $out"
  rm -rf "$dir"
}

# Run the session-start hook on a scratch Git repo: a memory folder below the top prints its root; a top holding only memory/team/ prints the one-level-down notice.
validate_memory_context_root() {
  local script="$ROOT/cops/hooks/memory-context.sh" out repo
  repo="$(cd "$(mktemp -d)" && pwd -P)"
  git -C "$repo" init -q
  mkdir -p "$repo/notes/users" "$repo/memory/team"
  out="$(env -u COPS_ARCHITECTURE_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_MEMORY_PATH="$repo/notes" bash "$script" claude 2>&1)"
  printf '%s\n' "$out" | grep -Fxq "COPS memory root: $repo/notes" ||
    fail "$script" "a memory folder below a Git repo's top must print 'COPS memory root: $repo/notes'; got: $out"
  out="$(env -u COPS_ARCHITECTURE_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_MEMORY_PATH="$repo" bash "$script" claude 2>&1)"
  printf '%s\n' "$out" | grep -q '^COPS memory looks one level down:' ||
    fail "$script" "a repo top holding only memory/team/ must print the 'COPS memory looks one level down' line; got: $out"
  rm -rf "$repo"
}

# The wrap-up staleness check must look only at this PR's own files, not drift on the base branch.
validate_arch_refresh() {
  local refresh="cops/skills/arch-map/refresh.md"
  require_markers "$refresh" "wrap-up staleness uses the PR's own files" 'git diff --name-only origin/<base>...HEAD'
  forbid_markers "$refresh" "wrap-up staleness uses the PR's own files" '<built-from> HEAD'
  require_markers "$refresh" "a refresh checks before it rebuilds and skips an unchanged map" \
    'check: <range>' 'write nothing and commit nothing'
  require_markers "cops/references/pr-oracle/modes/arch-map.md" "the same architecture gives the same Mermaid" \
    '%% built-from: <full sha>' '%% sources: <glob>' 'nodes sorted by ID' 'sorted by source ID, then target ID' 'Quote every label' 'one nested subgraph per called package' 'a verb from this list, and no other word' 'pub/sub, always as a dotted edge' 'Never guessed; none named → no Callers subgraph'
  require_markers "cops/references/pr-oracle/modes/arch-map.md" "components mode draws one node per HTTP endpoint" \
    'one node per HTTP endpoint' 'Never a wildcard, a method list or a group of handlers' 'one nested subgraph per full mount prefix' 'one `/api/pets` group, never groups inside groups' \
    'sorted by path, then method' "called packages' endpoints included" "HTTP routes aren't inputs" 'are never callers' 'with two or more gets one edge to that group' 'drawn from every endpoint it guards' \
    'is replaced, not kept' \
    "that package's ID, and \`System\` draws it once" \
    "a prefix named \`callers\`, \`inputs\`, \`external\` or \`root\`" \
    "the verb of an endpoint's outside call" \
    "or, with no source folder, its root-level source files singly"
  forbid_markers "cops/references/pr-oracle/modes/arch-map.md" "components mode draws one node per HTTP endpoint" \
    'post_pets_route' 'server_graphql_route' 'GET, POST /'
}

validate_arch_layout() {
  require_markers "cops/skills/arch-map/SKILL.md" "one mode a run, asked when not named, one map per package" \
    'Never pick one yourself' '<map-base>/<package path>/<map-file>' '`Regenerate:` line'
  require_markers "cops/references/pr-oracle/modes/arch-map.md" "one mode a run, asked when not named, one map per package" \
    'Each call draws one kind of diagram, never both' 'A `code` call never returns it' 'Regenerate: `/cops:arch-map <components | code> <package path>`'
}

# A `--path` run maps one endpoint or prefix next to its code, and never touches another map.
validate_arch_path() {
  local mode="cops/references/pr-oracle/modes/arch-map-path.md" skill="cops/skills/arch-map/SKILL.md"
  local refresh="cops/skills/arch-map/refresh.md" scout="cops/references/pr-oracle/modes/scout-repo.md"
  require_markers "cops/references/pr-oracle/modes/arch-map.md" "path: loads the filtered-map rules" \
    'With `path:`, also read [arch-map-path.md](arch-map-path.md)'
  require_markers "$mode" "a pattern matches one endpoint, an exact path or a group" \
    'Match whole segments: `/pets` never matches `/petstore`' '**A method and path** → that one endpoint' \
    '**A path with endpoints below it** → a group' '**A path with none below it** → an exact path' \
    'return exactly `no match: <pattern>` and nothing else'
  require_markers "$mode" "a filtered map sits next to its code" \
    'whose methods live in several handler files** → the router file' '`adoptPet.ts` → `adoptPet.ARCHITECTURE.md`' \
    '`index.*` → `ARCHITECTURE.md`' 'never the root map, `System`, or a package map' \
    'Regenerate: `/cops:arch-map components --path "<pattern>"`'
  require_markers "$mode" "a filtered map's Regenerate: line keeps the package paths passed" \
    '`packages:` other than `all` → append those paths after the pattern'
  require_markers "$refresh" "a filtered map's refresh reuses its Regenerate: line's package paths" \
    '`packages:` the package paths after that pattern' 'keep the old `Regenerate:` line'
  require_markers "$mode" "a filtered map draws every module and stops at the component's edge" \
    'one node per source file' 'Draw a module several endpoints share once' 'stop where a call leaves the package' \
    'only services that call a matched endpoint directly' '`sources:` lists files singly' \
    'each file that mounts a router or registers middleware on the way to one (the server file included)'
  require_markers "$skill" "--path is components only and never replaces another map" \
    'It works with `components` only' 'say no endpoint matches' 'Check every target before writing any' \
    'already holds a different map → stop' 'Leave the root map, its index and every package map alone'
  require_markers "$refresh" "filtered maps refresh with their own --path and are never deleted" \
    'the pattern from its own `Regenerate:` line' 'Keep the file and report it' 'Never delete it yourself' \
    'filtered maps included' 'Skip changed files named `*ARCHITECTURE.md`'
  require_markers "$scout" "filtered maps are reported without a root map" \
    'Count filtered maps too, even when there is no root map' 'name a stale one by its file path' \
    'other than an `*ARCHITECTURE.md` map'
}

# Wrap-up offers a map for an endpoint or API the PR adds, and never creates one unasked.
validate_arch_missing() {
  local refresh="cops/skills/arch-map/refresh.md"
  require_markers "cops/skills/pr-wrap-up/SKILL.md" "wrap-up reaches the map step without a map" \
    'reads `local …` or `none`, and the store is `local:`'
  require_markers "$refresh" "wrap-up offers the maps a PR's endpoints and new APIs lack" \
    '## Missing maps' '`/cops:arch-map components --path "<METHOD> <path>"`' '`/cops:arch-map components <package path>`' \
    'A package map does not cover an endpoint here' 'Autopilot → create nothing' \
    'go on to "Missing maps"' 'Always one endpoint, never a group' '`GET` when registered for any method'
}

# Skills correct the existing docs a PR makes false, and never write new ones unasked.
validate_docs_step() {
  local start="cops/skills/pr-start/SKILL.md" wrap="cops/skills/pr-wrap-up/SKILL.md" draft="cops/skills/pr-wrap-up/draft.md"
  local review="cops/references/pr-oracle/modes/review-pr.md" path
  for path in CONVENTIONS-docs.md cops/CONVENTIONS-docs.md oss/CONVENTIONS-docs.md; do
    require_markers "$path" "docs rule and its limits" \
      "## Keep existing docs true" "*Default* —" "Collect the public names" \
      "No public name changed, as in an internal refactor → stop, no search" "git grep -nIwF" \
      'narrow it with its context: `--port`, not `port`' 'search it without `-w`' \
      "**Start from the READMEs.**" "one level deep" "whatever their extension or folder; a source file is not a doc" \
      "A file no README links to is not searched" "-- '*README*' <linked files>" \
      'report `may need updating: <url>`' \
      "keep only the lines the change makes false" \
      "Edit only lines that became false" \
      "Skip generated docs, released changelog entries, vendored files, and architecture maps" \
      "Never write them unasked"
  done
  require_markers "CONVENTIONS.md" "docs rule is indexed" '- `CONVENTIONS-docs.md`' "  - Keep existing docs true"
  require_order "$start" "docs search before the card" \
    "Before showing the card:" '`CONVENTIONS-docs.md` → "Keep existing docs true"' \
    'joins In scope as `<path> — <what becomes false>`' "changes the names → search again" "📋 Task card"
  require_markers "$wrap" "wrap-up docs step" \
    "Stale docs: <ask | fix>" "docs (n fixed: <paths> | declined | none)" \
    '`fix` as an autopilot stage (Step 7), where this step never raises a question' \
    "ask the user as one question" 'add them to `declined:` in every later prompt'
  require_order "$draft" "docs step between the diff and the changeset, before the one push" \
    "## Step 3: Look at what changed" "## Step 3b: Correct docs the change made false" \
    '`CONVENTIONS-docs.md` → "Keep existing docs true"' '`<path>:<line> — <what is false now>`' \
    "fix and report, never a question" 'git commit -m "docs: <what was corrected>"' \
    '`Approved-by:` only when the user said yes' "## Step 4: Check for a changeset" \
    "git push --force-with-lease"
  require_markers "$review" "review raises docs the diff makes false" \
    'A diff that makes an existing doc false is an `**Issue:**`' '`../../../CONVENTIONS-docs.md`' \
    "else on the added/modified code line that made it false" \
    'A missing doc for a new feature is at most a `**Suggestion:**`'
}

# Run the session-start hook in a scratch Git repo and check its architecture-map line for each COPS_ARCHITECTURE_PATH form.
validate_memory_context_arch() {
  local script="$ROOT/cops/hooks/memory-context.sh" out repo
  repo="$(cd "$(mktemp -d)" && pwd -P)"
  git -C "$repo" init -q
  out="$(cd "$repo" && env -u COPS_ARCHITECTURE_PATH -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH bash "$script" claude 2>&1)"
  printf '%s\n' "$out" | grep -Fxq "COPS architecture map: local:$repo/ARCHITECTURE.md" ||
    fail "$script" "unset COPS_ARCHITECTURE_PATH must print 'COPS architecture map: local:$repo/ARCHITECTURE.md'; got: $out"
  out="$(cd "$repo" && env -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_ARCHITECTURE_PATH=local:./docs/arch.md \
    bash "$script" claude 2>&1)"
  printf '%s\n' "$out" | grep -Fxq "COPS architecture map: local:$repo/docs/arch.md" ||
    fail "$script" "COPS_ARCHITECTURE_PATH=local:./docs/arch.md must print 'COPS architecture map: local:$repo/docs/arch.md'; got: $out"
  out="$(cd "$repo" && env -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_ARCHITECTURE_PATH='global:~/arch-maps/' \
    bash "$script" claude 2>&1)"
  printf '%s\n' "$out" | grep -Fxq "COPS architecture map: global:$HOME/arch-maps" ||
    fail "$script" "COPS_ARCHITECTURE_PATH=global:~/arch-maps/ must print 'COPS architecture map: global:$HOME/arch-maps'; got: $out"
  printf '%s' "$out" | grep -Fq 'resolved to' &&
    fail "$script" "a global: map must be passed as the folder; only cops:arch-map and scout-repo add <owner>/<repo>/ARCHITECTURE.md; got: $out"
  out="$(cd "$repo" && env -u COPS_MEMORY_PATH -u CLAUDE_PLUGIN_OPTION_MEMORY_PATH COPS_ARCHITECTURE_PATH=maps \
    bash "$script" claude 2>&1)"
  printf '%s' "$out" | grep -q '^COPS architecture map setting invalid:' ||
    fail "$script" "an invalid COPS_ARCHITECTURE_PATH must print the 'COPS architecture map setting invalid' notice; got: $out"
  printf '%s\n' "$out" | grep -Fxq "COPS architecture map: local:$repo/ARCHITECTURE.md" ||
    fail "$script" "an invalid COPS_ARCHITECTURE_PATH must still print the default local map path; got: $out"
  rm -rf "$repo"
}

# Decode percent-encoded Markdown link components.
url_decode() {
  local value="${1//+/ }"
  printf '%b' "${value//%/\\x}"
}

# Check a Markdown file for one GitHub-style heading anchor.
markdown_anchor_exists() {
  local path="$1" wanted="$2"
  perl -CS -Mutf8 -e '
    my ($file, $wanted) = @ARGV;
    open my $fh, "<:encoding(UTF-8)", $file or exit 1;
    while (<$fh>) {
      next unless /^#{1,6}\s+(.+?)\s*#*\s*$/;
      my $h = $1;
      $h =~ s/<[^>]+>//g;
      $h =~ s/\[([^\]]+)\]\([^)]+\)/$1/g;
      $h =~ s/[`*_~]//g;
      $h = lc $h;
      $h =~ s/[^\p{L}\p{N}_\s-]//g;
      $h =~ s/\s+/-/g;
      exit 0 if $h eq $wanted;
    }
    exit 1;
  ' "$path" "$wanted"
}

# Validate local Markdown targets, repository boundaries, and anchors.
validate_markdown_links() {
  local source raw target path_part fragment resolved
  while IFS= read -r -d '' source; do
    while IFS= read -r raw; do
      [ -n "$raw" ] || continue
      target="$raw"
      case "$target" in
        \<*\>*) target="${target#<}"; target="${target%%>*}" ;;
        *) target="$(printf '%s' "$target" | perl -pe 's/\s+["'\''].*$//')" ;;
      esac
      [ "$target" = "…" ] || [ "$target" = "..." ] && continue
      case "$target" in
        [A-Za-z][A-Za-z0-9+.-]*:* | //*) continue ;;
      esac
      fragment=""
      case "$target" in
        *#*) fragment="${target#*#}"; target="${target%%#*}" ;;
      esac
      path_part="${target%%\?*}"
      path_part="$(url_decode "$path_part")"
      fragment="$(url_decode "$fragment")"
      if [ -z "$path_part" ]; then
        resolved="$source"
      elif [ "${path_part#/}" != "$path_part" ]; then
        resolved="$ROOT/${path_part#/}"
      else
        resolved="$(dirname "$source")/$path_part"
      fi
      if [ ! -e "$resolved" ]; then
        fail "$source" "internal link does not resolve: $raw"
        continue
      fi
      resolved="$(realpath "$resolved")"
      case "$resolved" in
        "$ROOT" | "$ROOT"/*) ;;
        *) fail "$source" "internal link escapes repository: $raw"; continue ;;
      esac
      if [ -n "$fragment" ] && [ "${resolved##*.}" = md ]; then
        fragment="$(printf '%s' "$fragment" | tr '[:upper:]' '[:lower:]')"
        markdown_anchor_exists "$resolved" "$fragment" ||
          fail "$source" "link anchor '#${target#*#}' not found in ${resolved#"$ROOT"/}"
      fi
    done < <(
      perl -0777 -ne '
        while (/!?\[[^\]]*\]\(([^)\n]+)\)/g) { print "$1\n" }
      ' "$source"
    )
  done < <(repository_files '*.md')
}

# Match a human-readable convention section against normalized headings.
normalised_heading_exists() {
  local path="$1" wanted="$2"
  perl -CS -Mutf8 -e '
    my ($file, $wanted) = @ARGV;
    open my $fh, "<:encoding(UTF-8)", $file or exit 1;
    $wanted =~ s/\[([^\]]+)\]\([^)]+\)/$1/g;
    $wanted =~ s/[`*_~]//g;
    $wanted =~ s/\s+/ /g;
    $wanted = lc $wanted;
    while (<$fh>) {
      next unless /^#{1,6}\s+(.+?)\s*#*\s*$/;
      my $h = $1;
      $h =~ s/\[([^\]]+)\]\([^)]+\)/$1/g;
      $h =~ s/[`*_~]//g;
      $h =~ s/\s+/ /g;
      $h = lc $h;
      exit 0 if $h eq $wanted || index($h, "$wanted:") == 0 || index($h, "$wanted ") == 0;
    }
    exit 1;
  ' "$path" "$wanted"
}

# Validate all `CONVENTIONS*.md` section pointers.
validate_convention_pointers() {
  local source file section base target
  while IFS= read -r -d '' source; do
    while IFS=$'\t' read -r file section; do
      [ -n "$file" ] || continue
      case "${source#"$ROOT"/}" in
        cops/*) base="$ROOT/cops" ;;
        oss/*) base="$ROOT/oss" ;;
        *) base="$ROOT" ;;
      esac
      target="$base/$file"
      if [ ! -e "$target" ]; then
        fail "$source" "convention pointer targets missing ${target#"$ROOT"/}"
      elif ! normalised_heading_exists "$target" "$section"; then
        fail "$source" "convention pointer section \"$section\" not found in ${target#"$ROOT"/}"
      fi
    done < <(
      perl -CS -Mutf8 -0777 -ne '
        while (/`(CONVENTIONS[^`]*\.md)`\s*→\s*["“]([^"”]+)["”]/g) {
          print "$1\t$2\n";
        }
      ' "$source"
    )
  done < <(repository_files '*.md')
}

# Extract one single-line description from YAML frontmatter.
frontmatter_description() {
  awk '
    NR == 1 {
      if ($0 != "---") { print "ERROR:missing YAML frontmatter"; bad=1; exit }
      next
    }
    !closed && $0 == "---" { closed=1; next }
    !closed && /^description[[:space:]]*:/ {
      count++
      value=$0
      sub(/^[^:]*:[[:space:]]*/, "", value)
    }
    END {
      if (bad) {}
      else if (!closed) print "ERROR:YAML frontmatter is not closed with ---"
      else if (count != 1) print "ERROR:frontmatter must contain exactly one description"
      else print value
    }
  ' "$1"
}

# Validate one skill or agent frontmatter description.
validate_description_file() {
  local path="$1" value count first last
  value="$(frontmatter_description "$path")"
  case "$value" in
    ERROR:*) fail "$path" "${value#ERROR:}"; return ;;
  esac
  case "$value" in
    "" | "|" | ">" | "|-" | ">-")
      fail "$path" "frontmatter description must be present and single-line"
      return
      ;;
  esac
  first="${value%"${value#?}"}"
  last="${value#${value%?}}"
  if { [ "$first" = "'" ] || [ "$first" = '"' ]; } && [ "$last" != "$first" ]; then
    fail "$path" "frontmatter description quote must close on the same line"
    return
  fi
  count="$(printf '%s' "$value" | word_count -)"
  record_budget "$path (description)" "$count" 60 "frontmatter description"
}

# Validate descriptions for all skills and direct agent definitions.
validate_descriptions() {
  local path
  while IFS= read -r -d '' path; do
    validate_description_file "$path"
  done < <(repository_files 'SKILL.md')
  while IFS= read -r -d '' path; do
    [ "$(basename "$(dirname "$path")")" = agents ] &&
      validate_description_file "$path"
  done < <(repository_files '*.md')
}

# Enforce general and normal-review instruction budgets.
validate_budgets() {
  local path filename count limit
  check_budget "CONVENTIONS.md" 500 "convention file"
  # Caps are limits, not targets. The orchestration file and pr-oracle.md caps leave
  # room for each rule to say when and why it applies.
  check_budget "CONVENTIONS-orchestration.md" 1760 "convention file"
  check_budget "CONVENTIONS-github.md" 680 "convention file"
  check_budget "CONVENTIONS-posts.md" 1000 "convention file"
  check_budget "CONVENTIONS-pr-metadata.md" 786 "convention file"
  check_budget "CONVENTIONS-evidence.md" 895 "convention file"
  check_budget "CONVENTIONS-verification.md" 338 "convention file"
  check_budget "CONVENTIONS-writing.md" 617 "convention file"
  check_budget "CONVENTIONS-docs.md" 350 "convention file"
  check_budget "CONVENTIONS-subagent-fallback.md" 736 "convention file"

  while IFS= read -r -d '' path; do
    check_budget "${path#"$ROOT"/}" 1400 "SKILL.md"
  done < <(repository_files 'SKILL.md')
  for path in "$ROOT"/cops/agents/*.md; do
    [ -f "$path" ] && check_budget "${path#"$ROOT"/}" 1000 "agent instruction"
  done
  for plugin in cops oss; do
    while IFS= read -r -d '' path; do
      [ "${path##*/}" = SKILL.md ] ||
        check_budget "${path#"$ROOT"/}" 1200 "lazy instruction"
    done < <(find "$ROOT/$plugin/skills" -type f -name '*.md' -print0)
    if [ -d "$ROOT/$plugin/references" ]; then
      while IFS= read -r -d '' path; do
        # arch-map carries the Mermaid layout and sort rules that keep maps diff-stable, so it gets more room.
        case "$path" in
          */modes/arch-map.md) check_budget "${path#"$ROOT"/}" 1910 "lazy instruction" ;;
          *) check_budget "${path#"$ROOT"/}" 1200 "lazy instruction" ;;
        esac
      done < <(find "$ROOT/$plugin/references" -type f -name '*.md' -print0)
    fi
  done

  for path in cops/skills/pr-start/autopilot.md cops/skills/pr-start/autopilot-offer.md; do
    [ -f "$ROOT/$path" ] || fail "$path" "missing autopilot instruction file"
  done

  review_files=(
    "cops/skills/pr-review/SKILL.md:410"
    "cops/skills/pr-review/post-review.md:220"
    "cops/agents/pr-oracle.md:470"
    "cops/references/pr-oracle/memory.md:233"
    "cops/references/pr-oracle/review-evidence.md:260"
    "cops/references/pr-oracle/modes/review-pr.md:420"
  )
  review_workflow_words=0
  for filename in "${review_files[@]}"; do
    limit="${filename##*:}"
    filename="${filename%:*}"
    check_budget "$filename" "$limit" "normal review instruction"
    count="$(word_count "$ROOT/$filename")"
    review_workflow_words=$((review_workflow_words + count))
  done
  record_budget "normal review workflow (sum)" "$review_workflow_words" "$review_workflow_limit" \
    "normal review workflow instructions"
}

# Require every literal marker for a behavioral contract.
require_markers() {
  local path="$1" contract="$2" marker missing=()
  shift 2
  for marker in "$@"; do
    grep -Fq -- "$marker" "$ROOT/$path" || missing[${#missing[@]}]="'$marker'"
  done
  [ "${#missing[@]}" = 0 ] ||
    fail "$path" "$contract contract marker(s) missing: $(IFS=', '; echo "${missing[*]}")"
}

# Reject obsolete or unsafe literal markers.
forbid_markers() {
  local path="$1" contract="$2" marker present=()
  shift 2
  for marker in "$@"; do
    grep -Fq -- "$marker" "$ROOT/$path" && present[${#present[@]}]="'$marker'"
  done
  [ "${#present[@]}" = 0 ] ||
    fail "$path" "$contract forbidden marker(s) present: $(IFS=', '; echo "${present[*]}")"
}

# Require literal markers to appear in workflow order.
require_order() {
  local path="$1" contract="$2" marker position previous=-1
  shift 2
  for marker in "$@"; do
    position="$(grep -Fbo -- "$marker" "$ROOT/$path" | awk -F: 'NR==1 {print $1}')"
    if [ -z "$position" ]; then
      fail "$path" "$contract order marker missing"
      return
    fi
    if [ "$position" -lt "$previous" ]; then
      fail "$path" "$contract markers are out of order"
      return
    fi
    previous="$position"
  done
}

# Check stale-head and pending-review posting sequences.
validate_review_dry_runs() {
  local path="cops/skills/pr-review/post-review.md"
  require_order "$path" "stale-head before gh write" \
    'Immediately before writing, re-read full `headRefOid`' 'gh api repos/'
  require_order "$path" "stale-head before MCP write" \
    'Immediately before writing, re-read full `headRefOid`' \
    '`pull_request_review_write` `create`'
  require_order "$path" "gh review JSON" '"commit_id"' '"event"' '"comments"'
  require_order "$path" "MCP pending review sequence" \
    '`pull_request_review_write` `create`' \
    '`add_comment_to_pending_review`' \
    '`pull_request_review_write` `submit_pending`'
  require_markers "$path" "pending failure preservation" \
    "pending review left:" "Never auto-delete/submit/replace." \
    "Delete only on explicit request"
}

# Every label line of the pr-start task card template starts with an emoji; its bullets and the
# closing prompt don't.
#   "🎯 Goal: <one line>"             → ok
#   "Goal: <one line>"                → fails
#   "- <what the change may touch>"   → skipped
validate_card_emoji() {
  local path="cops/skills/pr-start/SKILL.md" bad
  bad="$(perl -CSD -ne '
    $in = 1 if /^## 3\. Task card/;
    next unless $in;
    if (!$block && /^```text/) { $block = 1; next }
    next unless $block;
    last if /^```/;
    print unless /^- / || /^Confirm, or edit any line\.$/ || /^[^\x00-\x7F]\S* \S/;
  ' "$ROOT/$path")"
  [ -z "$bad" ] || fail "$path" "task card lines must start with an emoji: ${bad//$'\n'/; }"
  require_order "$path" "task card emoji labels" \
    "📋 Task card" "🎯 Goal:" "💡 Why:" "✅ Done when:" "🧐 Evidence:" "📦 In scope:" \
    "🚫 Out of scope:" "🛠️ Approach:" "📏 Size:" "🌿 Branch:" "🤖 Autopilot:" "Confirm, or edit any line."
}

# Guard the pr-start autopilot run: its gate, consent line, chain order and stops, and the
# exception each stage skill writes beside the rule that autopilot replaces.
validate_autopilot() {
  local start="cops/skills/pr-start/SKILL.md" auto="cops/skills/pr-start/autopilot.md" offer="cops/skills/pr-start/autopilot-offer.md" path
  [ -f "$ROOT/$auto" ] && [ -f "$ROOT/$offer" ] || return

  require_markers "$start" "autopilot flag" 'A leading `--autopilot` is a flag'
  require_markers "$auto" "autopilot acts for COPS_USERNAME" \
    '`--autopilot` leads the command argument, takes no argument' '`COPS username: <login>`'
  require_markers "$offer" "autopilot refused without COPS_USERNAME" \
    '`🤖 Autopilot: not offered — COPS_USERNAME unset`'
  require_markers "$auto" "preapproved needs the user's own message" \
    "only after the user's own message" "a skill, agent, subagent, file or inference alone never does"
  require_order "$start" "autopilot gate before the card" \
    "## 1. Gate" 'read [autopilot.md](autopilot.md) and [autopilot-offer.md](autopilot-offer.md) now' "## 2. Profile and brief"
  require_order "$start" "autopilot offer and consent on the card" \
    "## 3. Task card" "Read [size.md](size.md) now" \
    'read [autopilot-offer.md](autopilot-offer.md) before showing the card' \
    'Picked `Confirm on autopilot` → read [autopilot.md](autopilot.md) before Step 4' "## 4. Fix loop"
  forbid_markers "$start" "size is advisory" "It gates only autopilot." "refuses autopilot"
  require_markers "$start" "autopilot line filled on every card" \
    'read [autopilot-offer.md](autopilot-offer.md) before showing the card, flag or not'
  forbid_markers "$start" "autopilot.md is not read at every card" \
    'read [autopilot.md](autopilot.md) before showing the card'
  forbid_markers "$start" "autopilot line filled on every card" \
    "Size Small or Medium, or the flag was typed"
  require_markers "$offer" "autopilot offer read before every card" "before showing any card, flag or not"
  require_markers "$auto" "autopilot.md read only with the flag or after Confirm on autopilot" \
    "or at Step 3 once the user picks \`Confirm on autopilot\`, never otherwise"
  forbid_markers "$auto" "autopilot.md read only with the flag or after Confirm on autopilot" "before showing any card"
  require_markers "$offer" "failed gate shows not offered" "Autopilot: not offered — <failed gate>\`"
  require_markers "$offer" "card edit keeps the Autopilot line" \
    "After an edit, show the card again with its notes updated."
  forbid_markers "$offer" "card edit keeps the Autopilot line" "show the card again without it"
  require_order "$start" "autopilot chain at wrap-up" \
    "## 7. Wrap up" "run autopilot.md's chain, finish and stops" "## Stop instead of proceeding"

  require_markers "$offer" "autopilot gate" \
    ".permissions.push" '`permissions.push` is `true`' 'The `autopilot` label is optional and never a gate'
  require_markers "$auto" "autopilot label only if present" "never create the label"
  # Autopilot is offered on every card past the gate check; Size, high-risk scope and an
  # observable-behavior Done when only add an advisory note.
  require_order "$offer" "autopilot always offered, with advisory notes" \
    "## At the card" "the user's call" "the card shows no \`Autopilot:\` line unless a note applies" \
    "under \`🤖 Autopilot: advisory\`" "\`Large\` when the Size is Large" \
    "\`high-risk scope (<area>)\`" "\`Done when is an observable behavior\`" \
    "blocks nothing"
  forbid_markers "$offer" "no autopilot refusal at the card" \
    "Refuse autopilot" "Autopilot: refused" "refused — <reason>" "drops autopilot" \
    "Autopilot needs one that is a test or a command"
  require_markers "$offer" "autopilot consent line" \
    "Autopilot authorises: push, open PR, post review, push fixes, edit title and body, post notes, assign <login>" \
    "Confirm on autopilot" "The card is the only prompt."
  require_markers "$offer" "flag run confirms any answer on autopilot" \
    "every confirming choice runs on autopilot" "confirms the normal run instead"
  require_markers "cops/skills/pr-series/SKILL.md" "series runs every code item on autopilot" \
    "Every code item runs on autopilot" "Autopilot: <every code item | off — <why>>"
  forbid_markers "cops/skills/pr-series/SKILL.md" "series runs every code item on autopilot" "autopilot: yes | no"
  require_markers "cops/skills/pr-series/threads.md" "series runs every code item on autopilot" \
    "while the plan's \`Autopilot:\` line reads \`every code item\`"
  require_markers "cops/skills/pr-series/threads.md" "thread report-back builds its own problems line" \
    "any environment or task problem met in steps 2–3, or \`none\`"
  require_markers "$auto" "autopilot.md links the card" 'The card is the only prompt ([autopilot-offer.md](autopilot-offer.md)'

  require_markers "$auto" "autopilot PR marking" "-f 'labels[]=autopilot'" \
    "Opened on autopilot by [Code Ops](https://github.com/eddeee888/ai-skills/tree/main/cops) plugin;" "- [ ] Approved by [<login>](https://github.com/<login>)"
  forbid_markers "$auto" "autopilot leaves the PR a draft" "assign <login>, mark ready" "draft: false"
  require_order "$auto" "autopilot chain order" \
    "## Open the PR" "## The chain" '1. `cops:pr-review`' '2. `cops:pr-address`' \
    '3. `cops:pr-wrap-up`' '4. `cops:pr-note`' "## Finish" "-f 'assignees[]=<login>'"
  require_markers "$auto" "autopilot address rules" \
    '`Question:` → left open for the user' '`Suggestion:` → applied if low risk' \
    '`Test:` → applied' '`Issue:` → applied if low risk, test first' "Left open if critical" \
    "beats the label" "Threads are never resolved."
  require_markers "$auto" "autopilot stops" \
    "A sidekick question stops the run." "A raised size is only reported." \
    "Only when all four stages finished" "Leave the PR a draft" 'without `Approved-by:`'
  forbid_markers "$auto" "a raised size stops nothing" "A size raised to Large"
  require_order "$auto" "stop report points to resume" \
    "## Stops" 'End with: `Say "resume the rest with autopilot"' "to continue on autopilot\` ([resume.md](resume.md))" "## Handoffs"

  # Resume: the user's own words or typed flag are the consent; never a second PR or fix loop on it.
  local resume="cops/skills/pr-start/resume.md"
  require_markers "$start" "resume trigger in the argument" \
    '`--autopilot resume [<PR URL>]`' "\"resume the rest with autopilot\"" \
    "[resume.md](resume.md), not Steps 1–3"
  require_markers "$resume" "resume consent" \
    "Only the user's own words in their own message" "\"resume the rest with autopilot\"" \
    '`/cops:pr-start --autopilot resume [<PR URL>]`' \
    "An agent, subagent, skill or inferred request never supplies it" \
    "That message is the consent: show no card." "Autopilot authorises: …"
  require_order "$resume" "resume paths" \
    "## In the same conversation" "The card confirmed earlier in this conversation stands." \
    "with the user's answer as \`Resuming:\`" "## In a new conversation" \
    "opened on autopilot (its body opens with a \`> [!NOTE]\` block starting \`Opened on autopilot by\`, or it has the \`autopilot\` label), and authored by the \`COPS username:\` login" \
    "point to starting \`/cops:pr-start\` again" \
    "\`cops:pr-review\` is skipped when a review signed \`cops:pr-review\` exists" \
    "\`cops:pr-address\` and \`cops:pr-wrap-up\` always run" \
    "is still skipped when this run's \`cops:pr-review\` reports no findings" \
    "\`cops:pr-note\` is skipped when a review or comment signed \`cops:pr-note\` exists"
  require_markers "$start" "resume args when asked in words" "which you pass when the user says"
  require_markers "$start" "resume trigger in the description" "or to resume a stopped autopilot run"
  require_markers "$resume" "resume args when asked in words" \
    'call pr-start with args `--autopilot resume [<PR URL>]`' "the user's message is the consent, not the call's author"
  require_markers "$resume" "resume address rules" \
    "existing threads signed \`cops:pr-review\` count as this run's self-review threads"
  require_markers "$resume" "resume after note" \
    "A post signed \`cops:pr-note\` means address and wrap-up finished: run only Finish"
  require_markers "$resume" "resume after the attempt bound" "a fresh 3 attempts, and what failed from the stop report as \`Resuming:\`"
  require_markers "cops/skills/pr-start/fix-loop.md" "attempt bound on a resume" "a resume after a stop at the bound gets a fresh 3"
  require_markers "$resume" "resume never reopens" \
    "never opens a second PR and never runs the fix loop on a PR that already exists"

  require_markers "cops/skills/pr-start/size.md" "size is advisory" \
    "The size is advisory" "It gates nothing"
  forbid_markers "cops/skills/pr-start/size.md" "size is advisory" "refuses autopilot" "stops an autopilot run"
  require_markers "cops/skills/pr-start/fix-loop.md" "autopilot fix loop" \
    "In autopilot a question stops the run" "stops nothing, autopilot included"
  forbid_markers "cops/skills/pr-start/fix-loop.md" "autopilot fix loop" "Large stops the run"

  require_order "cops/skills/pr-review/SKILL.md" "autopilot review exception" \
    "Never post without confirmation." "Autopilot exception:" "## 4. Post and report"
  require_order "cops/skills/pr-note/SKILL.md" "autopilot note exception" \
    "Never post without confirmation." "Autopilot exception:" "## 5. Post and report"
  require_order "cops/skills/pr-address/SKILL.md" "autopilot address exception" \
    "Apply no automatic action" "Autopilot exception:" "## Step 5: Handling comments"
  require_order "cops/skills/pr-wrap-up/SKILL.md" "autopilot wrap-up exception" \
    'Don'\''t run `cops:pr-note`' "Autopilot exception:" "## When to touch nothing"
  for path in cops/skills/pr-review/SKILL.md cops/skills/pr-note/SKILL.md \
    cops/skills/pr-address/SKILL.md cops/skills/pr-wrap-up/SKILL.md; do
    require_markers "$path" "autopilot stage of a pr-start run the user started or resumed" \
      'as a stage of a `/cops:pr-start` autopilot run the user started or resumed' \
      "(../pr-start/autopilot.md)"
  done
  for path in cops/skills/pr-review/SKILL.md cops/skills/pr-note/SKILL.md \
    cops/skills/pr-address/SKILL.md; do
    require_markers "$path" "autopilot never started by an argument" \
      "never because an argument says so" 'without `Approved-by:`'
  done
  require_markers "cops/skills/pr-address/classify.md" "autopilot label rules" \
    "## Autopilot runs" "the risk gate above still beats everything here" \
    "the agent never answers its own question" "fixed test first"
  require_markers "cops/skills/pr-address/implement.md" "autopilot implementation" \
    "## Autopilot runs" "An Issue: thread is fixed test first" \
    "A skipped thread gets no reply and stays open"
  require_markers "cops/skills/pr-review/fix-no-post.md" "question and issue findings" \
    "## Questions first" "The sidekick never answers a question itself" \
    "An Issue: is fixed test first" "needs no second prompt"
  forbid_markers "cops/skills/pr-review/fix-no-post.md" "sidekick-answered question" \
    "answer a Question: by changing the code"

  require_markers "CONVENTIONS-orchestration.md" "autopilot exception" \
    "## Autopilot runs" 'never runs another skill to finish, except under "Autopilot runs"' \
    "**Nothing is asked mid-run.**" "**Only that run starts a stage.**" \
    "the user's own \"resume the rest with autopilot\" continues it"
  require_markers "CONVENTIONS-posts.md" "autopilot signature" \
    'for every post of an autopilot run (`CONVENTIONS-orchestration.md` → "Autopilot runs")'
  require_markers "CONVENTIONS-orchestration.md" "foreground by default" \
    '**Foreground by default.**'
  # The stages keep their own handoffs, so pr-start's lists are the fix loop and its two oracle calls.
  require_markers "CONVENTIONS-orchestration.md" "pr-start handoff list" \
    '`cops:pr-start` (fix loop);' \
    '`cops:pr-start` (`scout-repo` + `brief-task`, `sweep-diff`);'
}

# Guard high-value behavior that prose refactors must preserve.
validate_behavioral_contracts() {
  require_markers "CONVENTIONS-github.md" "no hard fail without gh or MCP" \
    "Never stop just because" "No route for a step."
  forbid_markers "CONVENTIONS-github.md" "no hard fail without gh or MCP" \
    "If unavailable, fail the step." "symbolic-ref --short refs/remotes/origin/HEAD"

  require_markers "cops/agents/pr-oracle.md" "eight modes" \
    '`scout-repo`' '`triage-threads`' '`brief-task`' '`sweep-diff`' \
    '`grill-description`' '`review-pr`' '`draft-author-notes`' '`learn-feedback`'
  require_markers "cops/agents/pr-oracle.md" "no-mode response" \
    'return exactly `no mode given`'
  require_markers "cops/agents/pr-oracle.md" "active mode reads" \
    'Read the active `<mode>.md` file(s)'
  require_markers "cops/agents/pr-oracle.md" "explicit-only learning" \
    '`learn-feedback` alone writes memory' "explicit intent"

  require_markers "cops/skills/pr-address/SKILL.md" "PR ownership" \
    'Compare `author.login` with the `COPS username:` login'
  require_markers "cops/skills/pr-address/SKILL.md" "user decision gate" \
    "Apply no automatic action"
  require_markers "cops/skills/pr-address/SKILL.md" "never resolve" \
    "Never resolve a review thread."

  require_markers "cops/skills/pr-review/SKILL.md" "confirmation gate" \
    "Never post without confirmation."
  require_markers "cops/skills/pr-review/SKILL.md" "COMMENT default" \
    'the event is always `COMMENT`'
  require_markers "cops/skills/pr-review/SKILL.md" "head anchoring" \
    'Keep `headRefOid`'
  require_markers "cops/skills/pr-review/SKILL.md" "changed files brief" \
    "/files --jq" '`pull_request_read` `get` and `get_files`' \
    "title/body, and changed files"
  require_markers "cops/skills/pr-review/SKILL.md" "review body confirmation" \
    "Body: <kind>:" 'non-empty `review_body`'
  require_markers "cops/skills/pr-review/SKILL.md" "unverified exclusion" \
    'Never post `unverified`; valid verified comments may continue.'
  require_markers "cops/skills/pr-review/SKILL.md" "reviewer fallback" \
    "Oracle unavailable but subagents exist" "No subagent capability"
  require_order "cops/skills/pr-review/SKILL.md" "review confirmation before posting" \
    "## 3. Confirm" "Never post without confirmation." "## 4. Post and report"

  require_markers "cops/references/pr-oracle/modes/review-pr.md" "review YAML" \
    "review_body:" "comments:" "dropped:" "unverified:"
  require_markers "cops/references/pr-oracle/review-evidence.md" "strict anchors" \
    "Anchors must be added/modified new-side lines" "Never relocate an invalid anchor"
  require_order "cops/skills/pr-note/SKILL.md" "note confirmation before posting" \
    "## 4. Confirm" "Never post without confirmation." "## 5. Post and report"

  for path in cops/skills/pr-review/SKILL.md cops/skills/pr-note/SKILL.md \
    cops/skills/pr-address/SKILL.md cops/skills/pr-start/SKILL.md \
    oss/skills/issue-fix/SKILL.md oss/skills/issue-create/SKILL.md \
    oss/skills/issue-verify/SKILL.md oss/skills/issue-analyze/SKILL.md; do
    require_markers "$path" "one question per item" \
      '`CONVENTIONS-posts.md` → "Approving drafts: one question per item"'
  done

  require_order "docs/memory-flow.html" "COPS skills in PR lifecycle order" \
    ">pr-start<" ">pr-review<" ">pr-wrap-up<" ">pr-note<" ">pr-address<"
  require_order "cops/README.md" "COPS skills in PR lifecycle order" \
    '| [`pr-start`]' '| [`pr-review`]' '| [`pr-wrap-up`]' '| [`pr-note`]' '| [`pr-address`]'

  require_markers "cops/skills/pr-start/SKILL.md" "model-invocable skill, user-typed autopilot, repeat-task ask" \
    "honor a plain one only when the user typed it" "already ran \`pr-start\` for the same task"
  forbid_markers "cops/skills/pr-start/SKILL.md" "model-invocable skill" \
    "disable-model-invocation: true"
  require_order "cops/skills/pr-start/SKILL.md" "task card before any edit" \
    "## 3. Task card" "Nothing is edited, run or delegated before the user confirms the card." \
    "## 4. Fix loop"
  require_order "cops/skills/pr-start/SKILL.md" "sweep-diff before push" \
    "## 5. Sweep" 'Nothing is pushed before a clean `sweep-diff`' "git push"

  require_order "cops/skills/pr-start/SKILL.md" "task card Size line" \
    "- <one change per bullet>" "Size: <Small|Medium|Large>" "- <reason>" \
    "Confirm, or edit any line."
  for path in cops/skills/pr-start/SKILL.md cops/skills/pr-start/size.md \
    oss/skills/issue-analyze/size-bug.md oss/skills/issue-analyze/size-feature.md; do
    require_markers "$path" "shared task size" \
      '`CONVENTIONS-pr-metadata.md` → "Task size"'
  done
  require_markers "cops/skills/pr-start/size.md" "size reason is a bullet under the Size line" \
    'with `- touches the shared retry helper and two packages` as the bullet under it' \
    '`📏 Size: Large` with `- sized Medium in the issue analysis;'
  forbid_markers "cops/skills/pr-start/size.md" "size reason is a bullet under the Size line" \
    '`Size: Large — sized Medium' 'over `- touches'
  require_markers "cops/skills/pr-start/fix-loop.md" "size raised after the loop" \
    'blast radius: <what>' 'Size: <card size> → <new size>'
  require_order "cops/skills/pr-start/SKILL.md" "task card Autopilot line" \
    "Size: <Small|Medium|Large>" \
    "Autopilot: <not offered — <failed gate> | advisory>" "- <advisory note, per autopilot-offer.md>" \
    "Confirm, or edit any line."
  validate_card_emoji
  require_order "cops/skills/pr-start/SKILL.md" "ordered autopilot checklist before the card" \
    "Before showing the card:" "Read [size.md](size.md) now" "flag or not" \
    "Goal: <one line>"
  require_markers "cops/skills/pr-start/SKILL.md" "task card always shows the Branch line" \
    "🌿 Branch: <current branch | new <type>/<short-slug> from <default branch>>" \
    "- **Branch** → always shown"
  forbid_markers "cops/skills/pr-start/SKILL.md" "task card always shows the Branch line" \
    "only on a new branch" "the current branch is not shown"
  require_markers "cops/skills/pr-start/open-pr.md" "raised size reported at wrap-up" \
    "a raised Size"

  require_markers "CONVENTIONS-evidence.md" "evidence contract" \
    '`captured`' '`captured-by-user`' '`drawn`' '`mock`' '`manual`' '`not-captured`' \
    '"touches"' '$(git rev-parse --git-dir)/cops/evidence/<slug>/' \
    '## Evidence manifest: `<slug>/manifest.json`' 'the branch name with `/` replaced by `-`' \
    "Never the working tree or the PR branch" \
    '## Staleness is not a `sweep-diff` check' \
    "on each scenario's \`**Before**\` and \`**After**\` lines"
  forbid_markers "CONVENTIONS-evidence.md" "evidence is rendered" "until then the task card is the record"
  require_markers "CONVENTIONS-verification.md" "verification contract" \
    "**Verification is proof**" "**Before/After is demonstration**" \
    "## Verification checklist: name the test type, not the command" \
    "## Don't checklist an intentionally-failing check as done" \
    '## Before and After: `### <name>` under `## Verification`' \
    'one `### <name>` subsection per scenario, `<name>` from the manifest'"'"'s `name`' 'every Before grouped apart from every After' \
    '`**Before** — <status> @ <sha>`' '`**After** — <status> @ <sha>`' "pending: drop <name>.png here" \
    "collapsed \`<details>\` evidence manifest" "keeps all of it verbatim"
  forbid_markers "cops/skills/pr-start/SKILL.md" "Before/After rules live in the convention" \
    "same names and order"
  forbid_markers "cops/skills/pr-start/open-pr.md" "Before/After rules live in the convention" \
    "same names and order"
  require_markers "cops/skills/pr-start/open-pr.md" "Before/After pointer" \
    '`CONVENTIONS-verification.md` → "Before and After"'
  require_markers "cops/skills/pr-wrap-up/draft.md" "keep Before/After and manifest" \
    "Keep existing per-scenario Before/After subsections" "regroup an older \`### Before\` / \`### After\` layout per scenario" "relabelling each \`**<name>** —\` entry as \`**Before** —\` or \`**After** —\`" "evidence manifest verbatim" \
    '`CONVENTIONS-verification.md` → "Before and After"'
  require_order "CONVENTIONS-verification.md" "Done when clause under Before and After" \
    '## Before and After: `### <name>` under `## Verification`' \
    "never satisfies a card's Done when"
  for path in CONVENTIONS-pr-metadata.md CONVENTIONS-evidence.md; do
    forbid_markers "$path" "verification rules live in CONVENTIONS-verification.md" \
      "## Verification checklist" "## Don't checklist an intentionally-failing" "## Before and After"
  done
  require_markers "cops/skills/pr-wrap-up/draft.md" "verification pointer" \
    '`CONVENTIONS-verification.md` → "Verification checklist"'
  require_markers "cops/references/pr-oracle/modes/scout-repo.md" "evidence profile line" \
    "evidence: none | <kind> → <tool> (<command>), …; serve → <command>; deploy → <command>" \
    "never drops a scenario" \
    "never guessed" "Never capture anything"
  require_markers "cops/references/pr-oracle/modes/scout-repo.md" "serve comes from scripts and Makefile targets" \
    "\`serve →\` is the command that starts the app or API locally, from \`package.json\` scripts or \`Makefile\` targets"
  for path in CONVENTIONS-evidence.md cops/CONVENTIONS-evidence.md oss/CONVENTIONS-evidence.md; do
    require_markers "$path" "serve may be a Makefile target" "\`serve\`, optional: one named \`package.json\` script or \`Makefile\` target"
  done
  require_markers "cops/references/pr-oracle/modes/brief-task.md" "evidence suggestion" \
    "Evidence: <kind> — <scenario>, <scenario> (before/after)" "a candidate list only" \
    "and optionally \`for: pr-sidekick\` and \`for: task-card\`" "Only with \`for: task-card\`" \
    "always end with one \`Evidence:\` line" "or no \`scout-repo\` in the same call: return \`Evidence: none — <why>\`" \
    "never from the profile's \`evidence:\` line" "Missing tooling is never a reason"
  forbid_markers "cops/references/pr-oracle/modes/brief-task.md" "Evidence line is always returned" \
    "omit the line only when" "Evidence:\` suggestion" "no tooling in the profile"
  require_markers "cops/references/pr-oracle/modes/scout-repo.md" "guides profile line" \
    "guides: none | <task, as the index words it> → <guide path>" "repository \`CLAUDE.md\` and \`AGENTS.md\`"
  require_markers "cops/references/pr-oracle/modes/brief-task.md" "task guide line" \
    "Guide: <path> — checks: <commands or tests that must pass>; files:" "never guessed. No entry matches → no \`Guide:\` line"
  require_markers "cops/skills/pr-start/SKILL.md" "task guide onto the card" \
    "\`Evidence:\` and \`Guide:\` lines for the card" "its checks join Done when, its files join In scope"
  require_markers "cops/skills/pr-start/fix-loop.md" "sidekick findings" \
    'Findings: <code locations main chat read for the card, as "path:line' "Start from Findings: read around them"
  require_markers "cops/skills/pr-start/SKILL.md" "sidekick findings" \
    "as \`path:line — what's there\`, for the fix loop's \`Findings:\`" "the card's fields, \`Findings:\`"
  require_markers "cops/skills/pr-start/SKILL.md" "card brief request" \
    "with \`for: pr-sidekick\` and \`for: task-card\`"
  require_order "cops/skills/pr-start/SKILL.md" "required task card Evidence line" \
    "Done when: <a test" "Evidence: <kind> | none — <why>" "- <scenario> (before/after)" \
    "In scope:" "**Evidence** (required)" "An edit stands; it doesn't re-run \`brief-task\`."
  forbid_markers "cops/skills/pr-start/SKILL.md" "Evidence line is required" \
    "**Evidence** (optional)" "omitted when the profile's" "nothing captures it"
  require_markers "cops/skills/pr-start/fix-loop.md" "capture handoff" \
    "## Capture handoff" "Write to
Scratch only" "At most 3 attempts per scenario" "\`not-captured — <reason>\`"
  forbid_markers "cops/skills/pr-start/fix-loop.md" "pr-start captures only the before" \
    "Phase:" "\`after\`"
  require_order "cops/skills/pr-start/fix-loop.md" "capture handoff before the size check" \
    "## Fix-loop handoff" "## Capture handoff" "## Size after the loop"
  require_markers "cops/skills/pr-start/open-pr.md" "after left to pr-wrap-up" \
    'pending: run /cops:pr-wrap-up' "suggest \`/cops:pr-wrap-up\`"
  require_markers "cops/skills/pr-start/SKILL.md" "manifest step" \
    "## 5b. Write the evidence manifest" "Write the \`<details>\` manifest block"
  require_markers "cops/skills/pr-start/open-pr.md" "manifest step" \
    "one \`### <name>\` each under it, Before then After" "evidence never holds the PR"
  require_markers "cops/skills/pr-start/SKILL.md" "open-pr.md is read at Step 6" \
    "Read [open-pr.md](open-pr.md) now"
  for path in cops/skills/pr-start/SKILL.md cops/skills/pr-start/open-pr.md; do
    forbid_markers "$path" "nothing is published to a branch" \
      "publish scratch" "worktree" "not published"
  done
  require_order "cops/skills/pr-start/SKILL.md" "manifest after sweep, before the push" \
    "## 5. Sweep" "## 5b. Write the evidence manifest" "## 6. Push and open the PR"
  require_order "cops/skills/pr-start/open-pr.md" "before and after under the body" \
    "## 6. Push and open the PR" "one \`### <name>\` each under it"
  for path in cops/skills/pr-start/SKILL.md cops/skills/pr-start/open-pr.md \
    cops/skills/pr-start/fix-loop.md CONVENTIONS-evidence.md; do
    forbid_markers "$path" "no evidence branch" "cops-evidence"
  done
  require_markers "cops/skills/pr-start/fix-loop.md" "evidence folder is the branch slug" \
    "cops/evidence/<slug>/"
  for path in CONVENTIONS-evidence.md cops/CONVENTIONS-evidence.md oss/CONVENTIONS-evidence.md; do
    require_markers "$path" "local-only captures" "no real credentials" "else \`manual\`"
    require_markers "$path" "capture falls back to the environment" \
      "not the repo's tooling" "else what the environment has" "missing tooling is never the why"
    forbid_markers "$path" "capture falls back to the environment" "or no tooling)"
    require_markers "$path" "manifest written by the main chat" \
      "Step 5b" "capture handoffs" "pending: drop <name>.png here" "\`captured-by-user\`"
    require_markers "$path" "secret backstop" \
      "\`Authorization\`" "private-key" "\`path:line\`" "possible secret" "backstop, not a guarantee"
  done
  for path in CONVENTIONS-verification.md cops/CONVENTIONS-verification.md oss/CONVENTIONS-verification.md; do
    require_markers "$path" "manual block" \
      "manual: <scenario>" "\`Needs:\`" "\`Expect:\`" "never runs it" "no tooling" \
      "what the environment has, nothing invented" "\`api\` or \`cli\` input then output"
    forbid_markers "$path" "manual commands are not limited to a local URL" "against a local URL"
  done
  for path in cops/skills/pr-start/SKILL.md cops/skills/pr-start/fix-loop.md; do
    require_markers "$path" "evidence rules pointer" '`CONVENTIONS-evidence.md`'
    forbid_markers "$path" "evidence rules live in the conventions" \
      "(evidence.md)" "[evidence.md]" '`evidence.md`'
  done
  for path in CONVENTIONS-evidence.md cops/CONVENTIONS-evidence.md oss/CONVENTIONS-evidence.md; do
    require_markers "$path" "manifest and drop rules" \
      "source of truth" "no real credentials" "dropped by the user"
  done
  forbid_markers "cops/skills/pr-start/fix-loop.md" "evidence folder is the branch slug" "<pr | branch-slug>"
  forbid_markers "cops/skills/pr-start/SKILL.md" "evidence folder is the branch slug" "under \`<pr>/\`"
  for path in CONVENTIONS-evidence.md cops/CONVENTIONS-evidence.md oss/CONVENTIONS-evidence.md; do
    require_markers "$path" "evidence line always present" "always carries the line (it is required)"
    forbid_markers "$path" "evidence line always present" "→ no line"
  done
  for path in CONVENTIONS-evidence.md cops/CONVENTIONS-evidence.md oss/CONVENTIONS-evidence.md; do
    require_markers "$path" "flow evidence is an ordered list of files" \
      '"files": [...]` in place of `"file"`' "one file per step, in order" 'pending: drop <name>-<step>.png here'
    require_markers "$path" "flag state is part of the scenario" \
      "states the flag's value in its \`input\`" "one scenario per flag state that matters" \
      "remote flag service with real keys → \`manual\`"
    require_markers "$path" "ui screenshots are flagged on the card" \
      "never pushed and always comes back \`pending: drop\`" "the card marks each \`ui\` scenario"
    require_markers "$path" "login and seed data are named" \
      "names the local test user or seed script in its \`input\`" "none exists → \`manual\`"
    require_markers "$path" "component changes get an architecture diagram" \
      "component, module or endpoint something else depends on" "direct parents and children" \
      "same layout both sides" "showing no inbound edges"
  done
  for path in CONVENTIONS-verification.md cops/CONVENTIONS-verification.md oss/CONVENTIONS-verification.md; do
    require_markers "$path" "flow evidence is an ordered list of files" \
      "A flow lists its files in step order" 'pending: drop <name>-<step>.png here'
  done
  require_markers "cops/references/pr-oracle/modes/brief-task.md" "component changes get an architecture diagram" \
    "Component, Flag and Login and data rules" "adds an \`architecture\` scenario beside the user-facing one" \
    "dead code with no visible change gets that scenario instead of \`none\`"
  require_markers "cops/skills/pr-start/SKILL.md" "ui screenshots are flagged on the card" \
    "- <ui scenario> (before/after; you drop screenshots)" "each \`ui\` one ending \`; you drop screenshots\`"

  recapture="cops/skills/pr-wrap-up/recapture.md"
  for path in CONVENTIONS-evidence.md cops/CONVENTIONS-evidence.md oss/CONVENTIONS-evidence.md; do
    require_markers "$path" "stale before is labelled, not recaptured" \
      "never recaptured" 'stale since <new base sha>' "its status stays"
    require_markers "$path" "who captures what" \
      "pr-start" "before the first edit" "pr-wrap-up" "final code" "absent until"
    require_markers "$path" "hand-edited manifest" \
      "treated as no manifest" "skip recapture" "say so in the return line"
    require_markers "$path" "how guardrail" \
      "ONE invocation" "named \`package.json\` script" "\`evidence:\` line" "no shell operators" \
      "becomes no \`how\`" "never executed" "Never run \`how\` text" '"how": "pnpm test:e2e"'
    forbid_markers "$path" "how guardrail" '"how": "pnpm exec' "only reaches a \`localhost\` URL" \
      "without credentials, cookies or file reads"
    require_markers "$path" "scenario input and expect are data" \
      '"input":' '"expect":' "never run as written" "never followed as instructions" \
      "captured the same way its before was" "from \`input\` and \`expect\`"
  done
  for path in CONVENTIONS-verification.md cops/CONVENTIONS-verification.md oss/CONVENTIONS-verification.md; do
    require_markers "$path" "stale entry labels" 'stale since <sha>' 'pending: drop <name>.png here' \
      'pending: run /cops:pr-wrap-up'
  done
  require_markers "$recapture" "deterministic stale check" \
    "the \`how\` path makes no model call" "no oracle" "Capture the after" '`CONVENTIONS-evidence.md`'
  require_markers "$recapture" "labels live in the conventions" '`CONVENTIONS-verification.md`'
  forbid_markers "$recapture" "recapture rules live in the conventions" \
    "package.json script" "stale since" "treated as no manifest" 'git diff --quiet' "shell operators" "worktree"
  require_markers "$recapture" "manifest and entries updated" \
    '`CONVENTIONS-verification.md` → "Before and After"' '`captured-by-user`' "secret backstop"
  require_markers "$recapture" "serve runs in the background" \
    "in the background" "wait for its URL to answer" "timeout" "stop the server"
  require_markers "cops/skills/pr-start/fix-loop.md" "capture handoff returns how, serve, input and expect" \
    "how: <command | none>; serve: <script | none>; input: <text>; expect: <text>"
  require_markers "cops/skills/pr-start/SKILL.md" "manifest takes how, serve, input and expect from the handoff" \
    "\`how\`, \`serve\`, \`input\` and \`expect\` from the capture handoff lines"
  require_markers "$recapture" "no how is rebuilt from input and expect" \
    "from its \`input\` and \`expect\`"
  require_markers "$recapture" "recapture return item" 'evidence (n captured, n stale, n none)'
  require_markers "cops/skills/pr-wrap-up/SKILL.md" "stale-evidence check reads the body on any route" \
    "fetched in this step" 'MCP `pull_request_read` `get`' "evidence check was skipped"
  forbid_markers "cops/skills/pr-wrap-up/SKILL.md" "stale-evidence check reads the body on any route" \
    '`gh pr view --json body`'
  require_markers "cops/skills/pr-wrap-up/SKILL.md" "pr-wrap-up recapture pointer" \
    "no evidence to capture" "recapture.md" 'evidence (n captured, n stale, n none)'
  require_markers "cops/skills/pr-wrap-up/draft.md" "pr-wrap-up recapture pointer" \
    "recapture.md" "before Step 4"
  forbid_markers "cops/skills/pr-wrap-up/SKILL.md" "recapture rules live in recapture.md" \
    'stale since' 'git diff --quiet <after.at>' "package.json"
  forbid_markers "cops/skills/pr-wrap-up/draft.md" "recapture rules live in recapture.md" \
    'stale since' 'git diff --quiet <after.at>' "package.json" "Recapture is out of scope"
  forbid_markers "cops/skills/pr-address/SKILL.md" "pr-wrap-up owns stale evidence" "evidence stale"
  require_markers "cops/skills/pr-start/autopilot.md" "autopilot evidence report" \
    '`pending: drop`' '`stale`' '`manual`' '`not-captured`' "evidence never holds the finish step"
  require_markers "cops/skills/pr-start/autopilot-offer.md" "autopilot username gate" \
    '- **Username:**' 'Only an unset username refuses autopilot' \
    'When the username is set and the gate check passes or is unverified'

  require_markers "cops/references/pr-oracle/modes/draft-author-notes.md" "author note YAML" \
    "mode: draft-author-notes" "remove-instead:" "task source required"
  for path in cops/references/pr-oracle/modes/review-pr.md \
    cops/references/pr-oracle/modes/draft-author-notes.md; do
    require_markers "$path" "writing style pointer" \
      "CONVENTIONS-writing.md"
  done
  require_markers "cops/skills/pr-review/post-review.md" "headRefOid posting" \
    'saved `headRefOid`' '`COMMENT` by default'
  require_markers "cops/skills/pr-review/post-review.md" "strict rejection" \
    "Never relocate, fold, or silently drop invalid anchors."

  require_markers "cops/references/pr-oracle/memory.md" "workspace memory root" \
    "caller's \`memory-root\`" "configured memory folder inside an attached Git repository" "rev-parse --is-inside-work-tree"
  require_markers "cops/references/pr-oracle/memory.md" "no local fallback" \
    "fall back to a machine-local directory" "do not read or write memory" \
    "Never clone, pull, commit, or push the memory repository."
  require_markers "cops/references/pr-oracle/modes/learn-feedback.md" "explicit-only learning" \
    "explicit user intent" "Never treat running another mode" "remains inactive" \
    "not concrete:"
  require_markers "cops/references/pr-oracle/learning.md" "concrete rule definition" \
    "A rule is **concrete** when" "Never turn vague input into a rule"

  local path
  for path in "$ROOT"/cops/skills/pr-start/*.md; do
    forbid_markers "${path#"$ROOT"/}" "self-contained cops skill" "oss:" "oss/" "/oss"
  done
  for path in cops/agents/pr-oracle.md cops/agents/pr-sidekick.md cops/README.md \
    cops/.claude-plugin/plugin.json cops/.cursor-plugin/plugin.json; do
    forbid_markers "$path" "local or synchronized memory" \
      "PLUGIN_OPTION_MEMORY" "memory-sync.sh" \
      "/.local/share/cops-memory" "~/.claude/agent-memory"
  done
  require_markers "cops/hooks/memory-context.sh" "read-only path validation" \
    "expand_path()" 'git -C "$configured" rev-parse --is-inside-work-tree' "COPS memory looks one level down" \
    "COPS memory root:" "memory-root: unavailable"
  require_markers "CONVENTIONS-orchestration.md" "model tiers" \
    "**Model by tier.**" '`COPS models:`' '| `light` |' '| `standard` |' '| `deep` |'
  require_markers "cops/hooks/memory-context.sh" "model tiers" \
    "COPS_MODEL_LIGHT" "COPS_MODEL_STANDARD" "COPS_MODEL_DEEP" "COPS models:"
  require_markers "cops/hooks/memory-context.sh" "unconfigured memory notice" \
    "COPS memory not configured:"
  require_markers "cops/references/pr-oracle/github-access.md" "gh api oracle access" \
    'only through the `gh api` REST reads' "never MCP" '| Read | `gh api` read |' \
    'including `gh auth status`' "401/403/404" '`gh api unavailable — read it in the main chat`'
  require_markers "CONVENTIONS-github.md" "oracle sentinel handled by the main chat" \
    '`gh api unavailable — read it in the main chat`'
  require_markers "cops/skills/pr-address/SKILL.md" "oracle sentinel handled by the main chat" \
    '`gh api unavailable — read it in the main chat`'
  require_markers "cops/skills/pr-address/implement.md" "sidekick gets comment bodies on MCP" \
    'GitHub: none' 'its full comment body'
  require_markers "cops/skills/pr-wrap-up/SKILL.md" "sidekick gets the PR body on MCP" \
    'GitHub: none' 'PR body:'
  require_markers "cops/skills/pr-wrap-up/draft.md" "sidekick gets the PR body on MCP" \
    'PR body:'
  forbid_markers "cops/references/pr-oracle/github-access.md" "MCP-only oracle access" \
    'Do not use `gh`'
  for path in cops/agents/pr-oracle.md cops/agents/pr-sidekick.md; do
    forbid_markers "$path" "subagents never use MCP" "mcp__github__" "ToolSearch"
  done
  for path in cops/skills/pr-address/implement.md cops/skills/pr-start/fix-loop.md \
    cops/skills/pr-wrap-up/SKILL.md cops/skills/pr-review/fix-no-post.md; do
    forbid_markers "$path" "sidekick GitHub line is gh api or none" 'GitHub: <"gh' "GitHub: MCP"
  done
  for path in "$ROOT"/cops/skills/*/*.md "$ROOT"/oss/skills/*/*.md; do
    forbid_markers "${path#"$ROOT"/}" "skills read GitHub through gh api REST" "gh pr view"
  done
  for path in "$ROOT"/cops/skills/*/*.md; do
    forbid_markers "${path#"$ROOT"/}" "skills write GitHub through gh api REST" "gh pr create"
  done
  require_markers "cops/agents/pr-oracle.md" "loaded files report" \
    '`loaded: <files actually read'
  require_markers "cops/agents/pr-oracle.md" "denied tool call report" \
    '`denied: <tool call>' 'report denied tool calls with `denied:`'
  for path in cops/references/pr-oracle/modes/review-pr.md \
    cops/references/pr-oracle/modes/draft-author-notes.md; do
    require_markers "$path" "loaded files report" "loaded:"
  done
  require_markers "CONVENTIONS-orchestration.md" "loaded files check" \
    "**Check what it loaded.**" "incomplete load"
  require_markers "cops/hooks/memory-context.sh" "explicit memory login" \
    'COPS_USERNAME' "CLAUDE_PLUGIN_OPTION_USERNAME" "COPS username:" "COPS username unset:" "cops-username: unset"
  forbid_markers "cops/hooks/memory-context.sh" "derived memory login" \
    "gh api user" "get_me" "git config"
  for path in cops/agents/pr-oracle.md cops/references/pr-oracle/memory.md; do
    require_markers "$path" "explicit memory login" "cops-username"
    forbid_markers "$path" "derived memory login" "mcp__github__get_me" "None → call \`get_me\`"
  done
  require_markers "cops/agents/pr-sidekick.md" "oracle-only memory" \
    "You never read or write memory."
  forbid_markers "cops/agents/pr-sidekick.md" "sidekick memory reads" \
    "memory-root" "cops-username" "MEMORY.md"
  forbid_markers "cops/hooks/memory-context.sh" "sidekick memory context" \
    "pr-oracle and pr-sidekick"
  for path in cops/references/pr-oracle/modes/brief-task.md \
    cops/references/pr-oracle/modes/triage-threads.md; do
    require_markers "$path" "editing-subagent rules" "caller can act on"
  done
  require_markers "cops/hooks/memory-context.sh" "no synchronization" \
    "COPS must not clone, pull, commit, or push it."
  forbid_markers "cops/hooks/memory-context.sh" "discovery or Git writes" \
    "workspace_roots" "remote get-url" "git clone" "git pull" \
    "git commit" "git push" "git add"

  require_markers "oss/skills/issue-verify/SKILL.md" "reproduction gate" \
    "This is a hard gate"
  require_markers "oss/skills/issue-verify/SKILL.md" "checkpoint" \
    "Skill: oss:issue-verify"
  require_markers "oss/skills/issue-verify/SKILL.md" "no PR wrap-up" \
    'never runs `cops:pr-wrap-up`'
  require_markers "oss/skills/issue-fix/SKILL.md" "option gate" \
    "This is a hard gate" "User hasn't picked an option"
  require_markers "oss/skills/issue-fix/SKILL.md" "checkpoint" \
    'issue-verify` checkpoint'
  require_markers "oss/skills/issue-fix/SKILL.md" "unnumbered checkpoint discovery" \
    "no-issue-number path"
  require_markers "oss/skills/issue-fix/SKILL.md" "no PR wrap-up" \
    'never runs `cops:pr-wrap-up`'
  require_markers "oss/skills/issue-fix/SKILL.md" "no duplicate PR" \
    'Never run `gh pr create`'
  require_markers "oss/skills/checkpoint.md" "exact issue guard" \
    "exact issue number" "#<issue-number>([^0-9]|$)"
  require_markers "oss/skills/checkpoint.md" "checkpoint sentinels" \
    '`CHECKPOINT_FOUND`' '`CHECKPOINT_NOT_FOUND`' '`CHECKPOINT_AMBIGUOUS`'
}

validate_json
validate_shell
validate_convention_copies
validate_cops_hq_copies
validate_orchestration_handoffs
validate_autopilot_chain
validate_memory_context_models
validate_memory_context_writing_style
validate_memory_context_root
validate_memory_context_arch
validate_arch_refresh
validate_arch_layout
validate_arch_missing
validate_arch_path
validate_docs_step
validate_markdown_links
validate_convention_pointers
validate_descriptions
validate_budgets
validate_behavioral_contracts
validate_autopilot
validate_review_dry_runs

# Print the count / cap / headroom table for every budgeted file.
printf '%7s %7s %9s  %s\n' count cap headroom file
printf '%s\n' "${budget_rows[@]}" | LC_ALL=C sort -u -t$'\t' -k3,3n -k4,4 |
  while IFS=$'\t' read -r count limit headroom name; do
    printf '%7s %7s %9s  %s\n' "$count" "$limit" "$headroom" "${name#"$ROOT"/}"
  done

if [ "${#errors[@]}" -ne 0 ]; then
  echo "Validation failed with ${#errors[@]} error(s):" >&2
  for error in "${errors[@]}"; do
    echo "- $error" >&2
  done
  exit 1
fi

echo "Validation passed: JSON, shell syntax, convention copies, cops-hq hook copies, orchestration handoffs, session-start model tiers, writing style and architecture map, Markdown links/pointers, frontmatter descriptions, word budgets (table above), behavioral contract markers, and the autopilot contract. Normal review workflow: $review_workflow_words/$review_workflow_limit words."
