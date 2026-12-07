#!/bin/bash
# PreToolUse guardrail: block in-place file edits through sed or perl.
# Edit shows the user a diff and fails when its target text is missing or
# ambiguous; sed -i shows nothing and succeeds silently on a pattern that no
# longer matches.
# - Fails closed when the tool input cannot be parsed (jq missing), like
#   block-dangerous-git.sh.
# - The command-position anchor keeps quoted mentions (commit messages,
#   git log -S'sed -i') from blocking. Accepted false positives: text after
#   ; & | or " -exec " inside quotes. Tying -exec to a preceding find/fd
#   instead misses continuation lines and chained -exec.
# - Edits whose last argument is under /tmp or /private/tmp pass: scratch
#   files are outside the Edit rule. The exception does not apply when the
#   files come from a redirect, $(...), backticks, xargs, or find -exec,
#   because then the last argument is a file list, not the edited file.

if ! command -v jq >/dev/null 2>&1; then
  echo "BLOCKED: in-place edit guardrail cannot parse tool input (jq missing)." >&2
  exit 2
fi

INPUT=$(cat)
COMMAND=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')
[ -z "$COMMAND" ] && exit 0

P='((if|then|do|else|elif|while|until|\{|!|sudo|command|env|nice|time)[[:space:]]+|xargs([[:space:]]+[^[:space:];&|]+)*[[:space:]]+|[A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*'
EXEC='(-exec|-execdir|-ok|-okdir|-x|-X|--exec|--exec-batch)'
A="(^|[;&|\`(]|[[:space:]]${EXEC}[[:space:]])[[:space:]]*${P}([^[:space:]]*/)?"
SED="g?sed[[:space:]]([^;&|]*[[:space:]])?(-[a-zA-Z]*i[^[:space:]]*|--in-place[^[:space:]]*)([[:space:]]|$)"
PERL="perl[[:space:]]([^;&|]*[[:space:]])?-[0-9a-z]*i[a-zA-Z.]*([[:space:]]|$)"
EDIT="${A}(${SED}|${PERL})"
FILE_LIST="[<>\`]|\\\$\\(|xargs|[[:space:]]${EXEC}[[:space:]]"

SEGMENTS=$(printf '%s\n' "$COMMAND" | grep -oE "${EDIT}[^;&|]*")
[ -z "$SEGMENTS" ] && exit 0

while IFS= read -r segment; do
  if ! printf '%s' "$segment" | grep -qE "$FILE_LIST"; then
    last=$(printf '%s' "$segment" | awk '{print $NF}' | tr -d "'\"")
    case "$last" in
      /tmp/*|/private/tmp/*) continue ;;
    esac
  fi
  echo "BLOCKED: in-place edit with sed/perl. Use the Edit tool so the user sees the diff and a pattern that does not match fails loudly. If the user asked for this shell transformation, give them the command to run themselves with '!'." >&2
  exit 2
done <<< "$SEGMENTS"

exit 0
