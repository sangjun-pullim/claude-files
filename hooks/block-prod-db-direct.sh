#!/bin/bash
# PreToolUse guardrail: the production DB tunnel (localhost:15432, seen from
# containers as host.docker.internal:15432) is reached only through
# ~/bin/prod-db-ro, which opens a read-only session with timeouts.
# Exit 0 = allow, Exit 2 = block. Fails closed when jq is missing.
#
# - The tunnel port is one nothing else uses, so the port number alone (or the
#   RDS host name) marks a command as aimed at production.
# - The command is judged per segment (split at unquoted ; & |), and a segment
#   that starts with a text-reading command passes, so grep/cat of the same
#   strings in docs and code are allowed.
# - String matching only: a script or env file that holds the connection
#   string, or a wrapper such as bash -c "...", is not seen.

MESSAGE='운영 DB는 prod-db-ro 스크립트로만 접속합니다.'

if ! command -v jq >/dev/null 2>&1; then
  echo "BLOCKED: prod DB guardrail cannot parse tool input (jq missing)." >&2
  exit 2
fi

INPUT=$(cat)
COMMAND=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')
[ -z "$COMMAND" ] && exit 0

# Join continuation lines so one command is matched as one line.
JOINED=$(printf '%s\n' "$COMMAND" | awk '{ if (sub(/\\$/, " ")) printf "%s", $0; else print }')

deny() {
  echo "BLOCKED: ${MESSAGE} ($1)" >&2
  exit 2
}

matches() {
  printf '%s\n' "$JOINED" | grep -qE -- "$1"
}

START='(^|[;&|`(])[[:space:]]*'
WORDS='([[:space:]]+[^[:space:];&|]+)*[[:space:]]+'
P="((if|then|do|else|elif|while|until|\\{|!|sudo|command|env|nice|time|exec)[[:space:]]+|xargs${WORDS}|[A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*"

GUARDED='(prod-db-ro|block-prod-db-direct\.sh)'
GUARDED_END='([[:space:];&|)"'"'"']|$)'
MUTATE="${START}${P}([^[:space:]]*/)?(rm|mv|cp|chmod|chown|ln|unlink|truncate|tee|install|dd)[[:space:]][^;&|]*${GUARDED}${GUARDED_END}"
INPLACE="${START}${P}([^[:space:]]*/)?(sed|gsed|perl)[[:space:]]([^;&|]*[[:space:]])?(-i|--in-place|-[A-Za-z0-9]*pi)[^;&|]*${GUARDED}${GUARDED_END}"
REDIRECT=">[>|]?[[:space:]]*[\"']?[^[:space:];&|\"']*${GUARDED}${GUARDED_END}"
if matches "$MUTATE" || matches "$INPLACE" || matches "$REDIRECT"; then
  deny 'prod-db-ro와 이 훅 파일은 Bash로 수정·삭제하지 않습니다'
fi

TUNNEL_PORT='(^|[^0-9])15432([^0-9]|$)'
RDS='luxury-collector-db\.'
# A reading segment is still judged when it can run another command itself.
RUNS_COMMAND='\$\(|`|[<>]\(|[[:space:]]-(exec|execdir|ok|okdir)([[:space:]]|$)'
# nc and lsof only probe the port. awk is left out: system() and print | "cmd"
# run commands from inside its program.
READER='(grep|egrep|fgrep|rg|ag|cat|bat|head|tail|less|more|wc|ls|nl|sort|uniq|cut|sed|jq|diff|find|echo|printf|git|nc|lsof|prod-db-ro)'

SEGMENT=
seg_has() {
  printf '%s\n' "$SEGMENT" | grep -qE -- "$1"
}

# Splits at ; & | outside quotes; a quoted string spanning lines stays in one
# segment, and a # comment ends its line so an apostrophe in it opens no quote.
split_segments() {
  printf '%s\n' "$JOINED" | awk '
    {
      n = length($0)
      for (i = 1; i <= n; i++) {
        c = substr($0, i, 1)
        if (sq) { if (c == "\047") sq = 0; out = out c; continue }
        if (c == "\\") { out = out c substr($0, i + 1, 1); i++; continue }
        if (dq) { if (c == "\"") dq = 0; out = out c; continue }
        if (c == "#" && (i == 1 || substr($0, i - 1, 1) ~ /[ \t;&|(]/)) break
        if (c == "\047") { sq = 1; out = out c; continue }
        if (c == "\"") { dq = 1; out = out c; continue }
        if (c == ";" || c == "&" || c == "|") { print out; out = ""; continue }
        out = out c
      }
      if (sq || dq) out = out " "; else { print out; out = "" }
    }
    END { if (out != "") print out }'
}

while IFS= read -r SEGMENT; do
  if seg_has "^[[:space:]]*([^[:space:]]*/)?${READER}([[:space:]]|\$)" && ! seg_has "$RUNS_COMMAND"; then
    continue
  fi
  seg_has "$TUNNEL_PORT" && deny '터널 포트 15432가 들어간 명령'
  seg_has "$RDS" && deny 'RDS 호스트명이 들어간 명령'
done < <(split_segments)

exit 0
