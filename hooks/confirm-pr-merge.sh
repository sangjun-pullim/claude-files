#!/bin/bash
# PreToolUse guardrail: a PR merge or a push to the default branch (main,
# master) needs the user's confirmation. Other pushes pass, so an agent can
# still push a work branch and open its PR.
# - Does not block: on such a command it prints a permissionDecision "ask"
#   so Claude Code shows the permission prompt, then exits 0.
# - A push that names its destination is judged by that name. Any other push
#   (no destination, HEAD, a variable) asks when it could run on the default
#   branch: that branch is checked out, the command may switch to it, or the
#   directory cannot be determined. The order of commands is not inferred, so
#   `git switch -c x && git push` on main asks; naming the branch avoids it.
#   `git -c push.*` or `-c remote.*` without a named destination, and a pushed
#   variable in a command that sets any variable to main, ask as well.
# - Fails closed (exit 2) when the tool input cannot be parsed (jq missing),
#   like block-dangerous-git.sh.
# - Patterns anchor at a command position, so most quoted mentions (commit
#   messages, echo, PR titles) do not ask. Quotes are not parsed: a mention that
#   starts a line or follows a backtick, `(`, `;`, `&` or `|` still asks.
# - The graphql mutation name is searched in the whole command because
#   queries usually span several lines.

if ! command -v jq >/dev/null 2>&1; then
  echo "BLOCKED: merge guardrail cannot parse tool input (jq missing)." >&2
  exit 2
fi

INPUT=$(cat)
COMMAND=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')
[ -z "$COMMAND" ] && exit 0
LINE_CONTINUATION=$'\\\n'
COMMAND=${COMMAND//"$LINE_CONTINUATION"/ }

QUOTED="\"[^\"]*\"|'[^']*'"
SUBSTITUTION='\$\([^()]*\)'
WORD="(${QUOTED}|${SUBSTITUTION}|[^[:space:]\"'])+"
ARGS="(${QUOTED}|${SUBSTITUTION}|[^;&|)\`\"'])*"

ENV='env([[:space:]]+(-u[[:space:]]+[^[:space:]]+|-[^[:space:]]+))*'
P="((if|then|do|else|elif|while|until|\\{|!|sudo|command|${ENV}|nice|time)[[:space:]]+|xargs([[:space:]]+[^[:space:];&|]+)*[[:space:]]+|[A-Za-z_][A-Za-z0-9_]*=(${WORD})?[[:space:]]+)*"
REPO='([[:space:]]+(-R[[:space:]]+[^[:space:]]+|--repo(=|[[:space:]]+)[^[:space:]]+))*'
GH="(^|[;&|\`(])[[:space:]]*${P}([^[:space:]]*/)?gh${REPO}[[:space:]]+"
E='([[:space:];&|)]|$)'

PR_MERGE="${GH}pr${REPO}[[:space:]]+merge${E}"
REST_MERGE="${GH}api[[:space:]][^;&|]*/merges?([[:space:]'\"?;&|)]|$)"
GRAPHQL="${GH}api[[:space:]]([^;&|]*[[:space:]])?[\"']?graphql([\"'[:space:];&|)]|$)"
MUTATION='mergePullRequest|enablePullRequestAutoMerge|enqueuePullRequest|mergeBranch'

GIT_OPTIONS="([[:space:]]+(-C[[:space:]]+${WORD}|-c[[:space:]]+${WORD}|--no-pager|--git-dir(=|[[:space:]]+)${WORD}|--work-tree(=|[[:space:]]+)${WORD}))*"
GIT="(^|[;&|\`(])[[:space:]]*${P}([^[:space:]]*/)?git${GIT_OPTIONS}[[:space:]]+"
GIT_PUSH="${GIT}push([[:space:]]${ARGS})?"
GIT_SWITCH="${GIT}(checkout|switch)[[:space:]]${ARGS}"
READ_GIT='git[[:space:]]+(branch|rev-parse|symbolic-ref|log|describe)[[:space:]][^()`]*'

CD_PATH="(${QUOTED}|[^[:space:];&|)\"'])+"
CHANGES_DIRECTORY="(^|[;&|\`(])[[:space:]]*${P}(cd|pushd|popd)${E}"
LEADING_CD="^[[:space:]]*cd[[:space:]]+(${CD_PATH})[[:space:]]*(&&|\\|\\||;|"$'\n'"|\$)"

DEFAULT_BRANCH="[\"']?(main|master)"
SETS_DEFAULT_BRANCH="(^|[[:space:];&|\`(])([A-Za-z_][A-Za-z0-9_]*=|for[[:space:]]+[A-Za-z_][A-Za-z0-9_]*[[:space:]]+in[[:space:]]([^;&|]*[[:space:]])?)${DEFAULT_BRANCH}([^A-Za-z0-9._/-]|\$)|\\\$\\{[^}]*[-=]${DEFAULT_BRANCH}\\}"

matches() {
  printf '%s\n' "$COMMAND" | grep -qE "$1"
}

ask() {
  jq -n --arg reason "$1" \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: $reason}}'
  exit 0
}

is_default_branch() {
  [ "$1" = main ] || [ "$1" = master ]
}

# Read-only git substitutions and ${...} become plain variables, because their
# parentheses and colons would otherwise be read as part of the push syntax.
with_plain_variables() {
  printf '%s\n' "$COMMAND" | sed -E "s#\\\$\\($READ_GIT\\)#\$OUTPUT#g; s#\`$READ_GIT\`#\$OUTPUT#g; s#\\\$\\{[^}]*\\}#\$VALUE#g"
}

# One unquoted word per line, up to a trailing comment, without redirections.
words() {
  local word skip=''
  while IFS= read -r word; do
    if [ -n "$skip" ]; then skip=''; continue; fi
    case "$word" in '#'*) return ;; esac
    if [[ "$word" =~ ^[0-9]*[\<\>]+$ ]]; then skip=1; continue; fi
    [[ "$word" =~ ^[0-9]*[\<\>] ]] && continue
    printf '%s\n' "${word%%[<>]*}" | tr -d "\"'"
  done < <(printf '%s\n' "$1" | grep -oE "$WORD")
}

# Whether a `git checkout` or `git switch` moves to the default branch, or to a
# branch whose name is not written out. Restoring files does not count.
may_switch_to_default() {
  local word target='' created='' track='' paths=''
  while IFS= read -r word; do
    [ -n "$paths" ] && return 1
    case "$word" in
      --) paths=1; continue ;;
      -b|-B|-c|-C|--create|--force-create|--orphan) created=1; continue ;;
      -t|--track) track=1; continue ;;
      -?*) continue ;;
    esac
    [ -n "$target" ] && { [ -n "$created" ] && break; return 1; }
    target="$word"
  done < <(words "$(printf '%s' "$1" | sed -E 's/.*[[:space:]](checkout|switch)[[:space:]]+//')")
  [ -z "$track" ] || [ -n "$created" ] || target="${target#*/}"
  case "$target" in -|@*|*'$'*) return 0 ;; esac
  is_default_branch "$target"
}

# Moves to the directory the push runs in: the session cwd, a single `cd` that
# starts the command, then one git -C. Fails when anything else decides it.
enter_push_directory() {
  local git="$1" dir count
  dir=$(printf '%s' "$INPUT" | jq -r '.cwd // empty')
  cd "${dir:-.}" 2>/dev/null || return 1
  count=$(printf '%s\n' "$COMMAND" | grep -oE "$CHANGES_DIRECTORY" | wc -l)
  if [ "$count" -gt 0 ]; then
    [ "$count" -eq 1 ] && [[ "$COMMAND" =~ $LEADING_CD ]] || return 1
    enter "${BASH_REMATCH[1]}" || return 1
  fi
  case "$git" in *--git-dir*|*--work-tree*|*GIT_DIR=*|*GIT_WORK_TREE=*) return 1 ;; esac
  dir=$(printf '%s\n' "$git" | grep -oE "[[:space:]]-C[[:space:]]+$WORD")
  [ -z "$dir" ] || enter "$(printf '%s' "$dir" | sed -E 's/^[[:space:]]-C[[:space:]]+//')"
}

enter() {
  local dir
  dir=$(printf '%s' "$1" | tr -d "\"'")
  case "$dir" in -*) return 1 ;; esac
  cd "${dir/#\~/$HOME}" >/dev/null 2>&1
}

# Whether a push with no written destination could run on the default branch.
may_run_on_default() {
  local git="$1" switch
  printf '%s' "$git" | grep -qE '[[:space:]]-c[[:space:]]+["'\'']?(push|remote)\.' && return 0
  while IFS= read -r switch; do
    may_switch_to_default "$switch" && return 0
  done < <(printf '%s\n' "$NORMALIZED" | grep -oE "$GIT_SWITCH")
  (
    enter_push_directory "$git" && git rev-parse --git-dir >/dev/null 2>&1 || exit 0
    is_default_branch "$(git symbolic-ref --short HEAD 2>/dev/null)"
  )
}

pushes_default_branch() {
  local push="$1" git word destination skip_value='' remote='' refspec='' tags='' unnamed=''
  git=$(printf '%s\n' "$push" | grep -oE "$GIT" | head -1)
  while IFS= read -r word; do
    if [ -n "$skip_value" ]; then skip_value=''; continue; fi
    case "$word" in
      --all|--branches|--mirror) return 0 ;;
      --tags) tags=1; continue ;;
      -o|--push-option|--receive-pack|--exec|--repo) skip_value=1; continue ;;
      -*) continue ;;
    esac
    if [ -z "$remote" ]; then remote="$word"; continue; fi
    refspec="$word"
    destination="${word##*:}"
    destination="${destination#+}"
    destination="${destination#refs/}"
    destination="${destination#heads/}"
    is_default_branch "$destination" && return 0
    case "$destination" in
      tags/*) ;;
      HEAD|@) unnamed=1 ;;
      *'$'*) unnamed=1; matches "$SETS_DEFAULT_BRANCH" && return 0 ;;
      ''|*[*?[{]*) return 0 ;;
    esac
  done < <(words "${push:$((${#git} + 4))}")
  [ -n "$refspec$tags" ] || unnamed=1
  [ -n "$unnamed" ] && may_run_on_default "$git"
}

if matches "$PR_MERGE" || matches "$REST_MERGE" || { matches "$GRAPHQL" && matches "$MUTATION"; }; then
  ask 'PR 머지는 사용자 결정입니다(CLAUDE.md Hard Rules). 직접 지시한 머지일 때만 승인하세요.'
fi

NORMALIZED=$(with_plain_variables)
while IFS= read -r push; do
  [ -n "$push" ] && pushes_default_branch "$push" &&
    ask '기본 브랜치(main/master) 푸시는 사용자 결정입니다(CLAUDE.md Hard Rules). 직접 지시한 푸시일 때만 승인하세요.'
done < <(printf '%s\n' "$NORMALIZED" | grep -oE "$GIT_PUSH")

exit 0
