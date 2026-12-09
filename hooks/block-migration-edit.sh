#!/bin/bash
# PreToolUse guardrail (Write|Edit): block editing a Prisma migration that is
# already on the remote. Prisma stores each applied migration's checksum, so
# an edit makes the next `prisma migrate dev` demand a DB reset.
# - Exit 0 = allow, exit 2 = block. Fails closed when jq is missing.
# - "On the remote" is judged from every local remote-tracking ref
#   (refs/remotes/*); no fetch. ls-tree reads tree listings only, so a
#   partial clone never downloads a blob here.
# - A migration file that does not exist yet, or lives outside a git work
#   tree, is allowed.

if ! command -v jq >/dev/null 2>&1; then
  echo "BLOCKED: migration guardrail cannot parse tool input (jq missing)." >&2
  exit 2
fi

INPUT=$(cat)
TOOL_NAME=$(printf '%s' "$INPUT" | jq -r '.tool_name // empty')
FILE_PATH=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty')

case "$TOOL_NAME" in
  Write|Edit) ;;
  *) exit 0 ;;
esac
[ -z "$FILE_PATH" ] && exit 0
printf '%s' "$FILE_PATH" | grep -qE '(^|/)migrations/[^/]+/migration\.sql$' || exit 0
[ -f "$FILE_PATH" ] || exit 0

DIR=$(dirname "$FILE_PATH")
[ "$(git -C "$DIR" rev-parse --is-inside-work-tree 2>/dev/null)" = "true" ] || exit 0
PREFIX=$(git -C "$DIR" rev-parse --show-prefix 2>/dev/null) || exit 0
RELPATH="${PREFIX}$(basename "$FILE_PATH")"

while IFS= read -r REF; do
  if [ -n "$(git -C "$DIR" ls-tree --full-tree --name-only "$REF" -- "$RELPATH" 2>/dev/null)" ]; then
    echo "BLOCKED: ${RELPATH} is already on the remote (${REF#refs/remotes/}). Editing an applied migration breaks its checksum and the next prisma migrate dev demands a DB reset. Put the change in a new migration." >&2
    exit 2
  fi
done < <(git -C "$DIR" for-each-ref --format='%(refname)' refs/remotes/)

exit 0
