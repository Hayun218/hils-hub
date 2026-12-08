# 인수 시험

카드의 완료 기준을 시험으로 옮긴 것. 매니저가 착수 전에 `tests/acceptance/<카드>/*.test.ts`로 쓰고, 실패를 확인한 뒤 하윤의 착수 승인을 받는다.

- 매니저만 고친다(고치면 착수 승인을 다시 받는다). dev는 hook(`.claude/hooks/protect-acceptance.sh`)으로 막혀 있다.
- `npm test`에 함께 돈다. `lib/`은 `../../../lib/이름.ts`로 가져온다.
- 가상 이름만 쓴다.
