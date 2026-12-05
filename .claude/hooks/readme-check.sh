#!/bin/bash
# git commit 전에 README.md가 함께 스테이징됐는지 확인한다.
# 없으면 커밋을 막고, 바뀐 내용을 README에 반영해 같이 커밋하라고 알린다.
# README에 반영할 것이 정말 없으면 명령에 `# readme:ok`를 붙여 통과시킨다.
cmd=$(jq -r '.tool_input.command // ""')
echo "$cmd" | grep -qE '(^|[;&|[:space:]])git[[:space:]]+commit' || exit 0
echo "$cmd" | grep -q 'readme:ok' && exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
# 커밋 명령 안에서 git add를 함께 하는 경우도 있으니, add 대상에 README가 있으면 통과
echo "$cmd" | grep -qE 'git[[:space:]]+add[^;&|]*(README\.md|[[:space:]]-A|[[:space:]]\.([[:space:]]|$)|--all)' && \
  { git status --porcelain README.md | grep -q . || true; exit 0; }
staged=$(git diff --cached --name-only)
[ -z "$staged" ] && echo "$cmd" | grep -qvE 'git[[:space:]]+add|commit[^;&|]*-a' && exit 0
echo "$staged" | grep -qx 'README.md' && exit 0
jq -n '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"커밋 전에 README.md를 이번 변경에 맞게 갱신하고 git add README.md 하세요. README에 반영할 것이 정말 없으면 명령 끝에 `# readme:ok`를 붙이세요."}}'
