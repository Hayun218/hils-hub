// 학부모 월간 일지 스위치 하나 (B-70, 2026-12-10). false = 꺼 둠.
// 꺼 두는 것: 메뉴 「월간 일지」(lib/menu.ts), 홈 할 일 「지난달 월간 일지 보내기」(app/page.tsx),
// 정기 업무 예시(app/admin/routine/page.tsx), 흐름 화면 안내 문구(app/flow/page.tsx).
// 화면(/students/monthly) · 계산(lib/monthlyLog.ts) · 저장(hub.monthlyLogs)은 그대로 둔다. 다시 켜려면 true로 바꾼다.
// 근거: 학부모 보고는 쿼터 말 보고(B-69)로 일원화 (위키 카드 2026-12-09).
export const MONTHLY_ON = false;
