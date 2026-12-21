#!/usr/bin/env bash
# Identifies an attached COPS memory folder inside a Git repository without modifying Git state.

set -u

mode="${1:-claude}"
argument="${2:-}"
case "$argument" in
  '${'*'}') argument="" ;;
esac
username_argument="${3:-}"
case "$username_argument" in
  '${'*'}') username_argument="" ;;
esac
memory_path="${COPS_MEMORY_PATH:-${argument:-${CLAUDE_PLUGIN_OPTION_MEMORY_PATH:-}}}"
username="${COPS_USERNAME:-${username_argument:-${CLAUDE_PLUGIN_OPTION_USERNAME:-}}}"

# Expand portable home-relative configuration without evaluating arbitrary shell.
expand_path() {
  case "$1" in
    "~") printf '%s' "$HOME" ;;
    "~/"*) printf '%s/%s' "$HOME" "${1#\~/}" ;;
    '$HOME') printf '%s' "$HOME" ;;
    '$HOME/'*) printf '%s/%s' "$HOME" "${1#\$HOME/}" ;;
    *) printf '%s' "$1" ;;
  esac
}

# Resolve symlinks and relative segments; return nothing for a missing directory.
canonical_path() {
  [ -d "$1" ] && (cd "$1" 2>/dev/null && pwd -P)
}

# A tier's model as the user set it; unset, empty, or not a plain model name falls back to the default.
model_value() {
  if printf '%s' "$1" | grep -Eq '^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$'; then
    printf '%s' "$1"
  else
    printf '%s' "$2"
  fi
}

# Cursor hook output is JSON, so escape context text before interpolation.
json_escape() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/\\n}"
  value="${value//$'\r'/}"
  value="${value//$'\t'/\\t}"
  printf '%s' "$value"
}

context="COPS memory not configured: COPS_MEMORY_PATH is unset, so pr-oracle runs without memory. Pass \`memory-root: unavailable\` to it. At the first COPS skill or agent call this session, tell the user once that memory is off and that setting COPS_MEMORY_PATH and COPS_USERNAME enables it."
if [ -n "$memory_path" ]; then
  configured="$(canonical_path "$(expand_path "$memory_path")" || true)"
  inside_repo=""
  [ -n "$configured" ] &&
    inside_repo="$(GIT_TERMINAL_PROMPT=0 git -C "$configured" rev-parse --is-inside-work-tree 2>/dev/null || true)"

  if [ -n "$configured" ] && [ "$inside_repo" = true ]; then
    context="COPS memory root: $configured
Pass this exact path as \`memory-root\` to every pr-oracle call (never to pr-sidekick). COPS must not clone, pull, commit, or push it."
    # Rules sit one folder down: /r holds memory/team/ but no users/ or team/ → point at /r/memory.
    if [ ! -d "$configured/users" ] && [ ! -d "$configured/team" ] &&
      { [ -d "$configured/memory/users" ] || [ -d "$configured/memory/team" ]; }; then
      context="$context
COPS memory looks one level down: $configured has no users/ or team/ folder, but $configured/memory does. Tell the user once to set COPS_MEMORY_PATH to $configured/memory."
    fi
  else
    context="COPS memory unavailable: the configured path is not a folder inside a Git repository. Pass \`memory-root: unavailable\` to pr-oracle."
  fi
fi

# Only an explicitly configured GitHub login names the user: their personal memory tree, autopilot's human, approval signatures and own-PR checks. Never derive it.
if printf '%s' "$username" | grep -Eq '^[A-Za-z0-9]([A-Za-z0-9-]{0,38})$'; then
  context="$context
COPS username: $username
Pass \`cops-username: $username\` to every pr-oracle call."
else
  context="$context
COPS username unset: COPS_USERNAME is missing or not a GitHub login, so personal memory is skipped and autopilot is not offered. Ask the user for their GitHub login once before signing an approval or checking PR authorship. Pass \`cops-username: unset\` to pr-oracle."
fi

# Which model each subagent tier runs on, from the user's COPS_MODEL_* variables; `inherit` keeps the session's model.
# Claude Code's per-call aliases fill unset tiers; Cursor can't set a model per call, so its tiers inherit.
if [ "$mode" = cursor ]; then
  default_light=inherit default_standard=inherit default_deep=inherit
else
  default_light=haiku default_standard=sonnet default_deep=opus
fi
context="$context
COPS models: light=$(model_value "${COPS_MODEL_LIGHT:-}" "$default_light") standard=$(model_value "${COPS_MODEL_STANDARD:-}" "$default_standard") deep=$(model_value "${COPS_MODEL_DEEP:-}" "$default_deep")
Pass a call's tier value as the subagent model, or omit the model for \`inherit\` (\`CONVENTIONS-orchestration.md\` → \"Hand long loops to a subagent\")."

# COPS writing style: always name one file. A readable COPS_WRITING_STYLE file replaces the plugin's own CONVENTIONS-writing.md.
default_writing_dir="$(canonical_path "$(dirname "$0")/..")"
writing_file="$default_writing_dir/CONVENTIONS-writing.md"
writing_notice=""
writing_style="${COPS_WRITING_STYLE:-}"
if [ -n "$writing_style" ]; then
  user_file="$(expand_path "$writing_style")"
  user_dir="$(canonical_path "$(dirname "$user_file")" || true)"
  case "$user_file" in *$'\n'* | *$'\r'*) user_dir="" ;; esac
  if [ -n "$user_dir" ] && [ -f "$user_file" ] && [ -r "$user_file" ]; then
    writing_file="$user_dir/$(basename "$user_file")"
  else
    writing_notice="COPS writing style unavailable: COPS_WRITING_STYLE does not name a readable file, so \`CONVENTIONS-writing.md\` applies. At the first COPS skill or agent call this session, tell the user once.
"
  fi
fi
context="$context
${writing_notice}COPS writing style: $writing_file
Read this file before writing text, and pass \`writing-style: $writing_file\` to every pr-oracle call and every pr-sidekick call, or their fallback subagents (a style file, not memory)."

# Where cops:arch-map writes the architecture map, from COPS_ARCHITECTURE_PATH:
#   unset                      → local:<git top>/ARCHITECTURE.md
#   local:docs/arch.md         → local:<git top>/docs/arch.md
#   global:~/arch-maps/        → global:$HOME/arch-maps
#   anything else              → a notice, then the unset default
arch_value="${COPS_ARCHITECTURE_PATH:-local:./ARCHITECTURE.md}"
arch_notice=""
arch_store=""
arch_top="$(GIT_TERMINAL_PROMPT=0 git rev-parse --show-toplevel 2>/dev/null || true)"
case "$arch_value" in *$'\n'* | *$'\r'*) arch_value="invalid" ;; esac
for attempt in configured default; do
  case "$arch_value" in
    local:?*)
      arch_path="${arch_value#local:}"
      arch_path="${arch_path#./}"
      case "$arch_path" in
        /*) arch_store="local:$arch_path" ;;
        *) [ -n "$arch_top" ] && arch_store="local:$arch_top/$arch_path" ;;
      esac
      if [ -z "$arch_store" ]; then
        arch_store="local:./$arch_path"
        arch_notice="${arch_notice}COPS architecture map path is relative: this session isn't in a Git checkout, so resolve it against the checkout root.
"
      fi
      ;;
    global:?*)
      arch_path="$(expand_path "${arch_value#global:}")"
      while [ "${arch_path%/}" != "$arch_path" ] && [ "$arch_path" != / ]; do arch_path="${arch_path%/}"; done
      case "$arch_path" in /*) arch_store="global:$arch_path" ;; esac
      ;;
  esac
  [ -n "$arch_store" ] && break
  arch_notice="COPS architecture map setting invalid: COPS_ARCHITECTURE_PATH must be local:<file in the repo> or global:<absolute folder>, so the default applies. At the first COPS skill or agent call this session, tell the user once.
"
  arch_value="local:./ARCHITECTURE.md"
done
context="$context
${arch_notice}COPS architecture map: $arch_store
Pass it unchanged as \`arch-store:\` to every scout-repo call and to cops:arch-map. That is the root map: each package's map is the same file name under its package path. For \`global:<folder>\`, the root map is \`<folder>/<owner>/<repo>/ARCHITECTURE.md\`, with owner and repo from the checkout's origin remote; scout-repo and cops:arch-map add that, never the caller."

if [ "$mode" = cursor ]; then
  if [ -n "$context" ]; then
    printf '{"additional_context":"%s"}\n' "$(json_escape "$context")"
  else
    printf '{}\n'
  fi
elif [ -n "$context" ]; then
  printf '%s\n' "$context"
fi
