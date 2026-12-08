#!/bin/bash
# 자동 검사: dev 하위 에이전트가 끝날 때 돈다(.claude/agents/dev.md의 hooks).
# 타입 검사 + 테스트. 실패하면 종료 코드 2로 결과를 dev에게 돌려 이어서 고치게 한다.
# 3번 연속 실패하면 더 붙잡지 않고 보내 준다(매니저가 결과 파일을 본다).
# 결과 요약은 .claude/last-check.txt (git 제외) — reviewer 입력.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
OUT=".claude/last-check.txt"; CNT=".claude/.check-fails"
T=$(npm run -s typecheck 2>&1); TC=$?
U=$(npm test 2>&1); UC=$?
PASS=$(printf '%s\n' "$U" | grep -E "^ℹ pass" | tail -1); FAIL=$(printf '%s\n' "$U" | grep -E "^ℹ fail" | tail -1)
{
  echo "자동 검사 $(date '+%Y-%m-%d %H:%M') · $(git rev-parse --abbrev-ref HEAD 2>/dev/null)"
  echo "타입 검사: $([ $TC -eq 0 ] && echo 통과 || echo 실패)"
  echo "테스트: ${PASS:-결과 없음} / ${FAIL:-}"
} > "$OUT"
if [ $TC -eq 0 ] && [ $UC -eq 0 ]; then rm -f "$CNT"; exit 0; fi
N=$(( $(cat "$CNT" 2>/dev/null || echo 0) + 1 )); echo "$N" > "$CNT"
{
  [ $TC -ne 0 ] && { echo "[타입 검사 실패]"; printf '%s\n' "$T" | grep -E "error" | head -20; }
  [ $UC -ne 0 ] && { echo "[테스트 실패]"; printf '%s\n' "$U" | grep -E "^not ok|✖|AssertionError|expected|actual" | head -30; }
} >> "$OUT"
if [ "$N" -ge 3 ]; then
  echo "자동 검사 3번 연속 실패 — 매니저에게 넘김" >> "$OUT"; rm -f "$CNT"; exit 0
fi
echo "자동 검사 실패 ($N/3). 아래를 고친 뒤 다시 끝내라. 인수 시험 · 테스트 기대값은 고치지 않는다." >&2
tail -n +4 "$OUT" >&2
exit 2
