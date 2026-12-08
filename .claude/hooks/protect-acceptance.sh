#!/bin/bash
# 인수 시험 보호: dev 하위 에이전트의 Write · Edit 대상이 tests/acceptance/ 아래면 막는다
# (.claude/agents/dev.md의 hooks PreToolUse). 예외 없음 — 인수 시험은 매니저만 고친다.
P=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log((j.tool_input&&(j.tool_input.file_path||j.tool_input.notebook_path))||"")}catch{console.log("")}})')
case "$P" in
  */tests/acceptance/*|tests/acceptance/*)
    echo "인수 시험(tests/acceptance/)은 dev가 고칠 수 없다. 시험이 틀렸다고 보면 멈춤 보고로 매니저에게 올려라." >&2
    exit 2 ;;
esac
exit 0
