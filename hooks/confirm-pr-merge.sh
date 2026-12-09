#!/bin/bash
# PreToolUse guardrail: a PR merge needs the user's confirmation.
# - Does not block: on a merge command it prints a permissionDecision "ask"
#   so Claude Code shows the permission prompt, then exits 0.
# - Fails closed (exit 2) when the tool input cannot be parsed (jq missing),
#   like block-dangerous-git.sh.
# - Patterns anchor at a command position so quoted mentions (commit
#   messages, echo, PR titles) do not ask.
# - The graphql mutation name is searched in the whole command because
#   queries usually span several lines.

if ! command -v jq >/dev/null 2>&1; then
  echo "BLOCKED: merge guardrail cannot parse tool input (jq missing)." >&2
  exit 2
fi

INPUT=$(cat)
COMMAND=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')
[ -z "$COMMAND" ] && exit 0

P='((if|then|do|else|elif|while|until|\{|!|sudo|command|env|nice|time)[[:space:]]+|xargs([[:space:]]+[^[:space:];&|]+)*[[:space:]]+|[A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*'
REPO='([[:space:]]+(-R[[:space:]]+[^[:space:]]+|--repo(=|[[:space:]]+)[^[:space:]]+))*'
GH="(^|[;&|\`(])[[:space:]]*${P}([^[:space:]]*/)?gh${REPO}[[:space:]]+"
E='([[:space:];&|)]|$)'

PR_MERGE="${GH}pr${REPO}[[:space:]]+merge${E}"
REST_MERGE="${GH}api[[:space:]][^;&|]*/merges?([[:space:]'\"?;&|)]|$)"
GRAPHQL="${GH}api[[:space:]]([^;&|]*[[:space:]])?[\"']?graphql([\"'[:space:];&|)]|$)"
MUTATION='mergePullRequest|enablePullRequestAutoMerge|enqueuePullRequest|mergeBranch'

matches() {
  printf '%s\n' "$COMMAND" | grep -qE "$1"
}

if matches "$PR_MERGE" || matches "$REST_MERGE" || { matches "$GRAPHQL" && matches "$MUTATION"; }; then
  jq -n --arg reason 'PR 머지는 사용자 결정입니다(CLAUDE.md Hard Rules). 직접 지시한 머지일 때만 승인하세요.' \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: $reason}}'
fi

exit 0
