#!/bin/bash
# 세션 시작(/clear · 새 세션 · 압축 뒤): 매니저 진행 노트의 「지금」 칸과 리뷰 맥락 ① 을 새 맥락에 넣는다.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
N=".claude/manager-notes.md"; R=".claude/review-context.md"
[ -f "$N" ] || exit 0
echo "[매니저 진행 노트 — 지금] (전체: $N)"
awk '/^## 지금/{f=1;next} /^## /{f=0} f' "$N"
if [ -f "$R" ]; then
  echo "[리뷰 맥락 ① 사용자 리뷰 항목] (전체: $R)"
  awk '/^## ① /{f=1;next} /^## /{f=0} f' "$R"
fi
exit 0
