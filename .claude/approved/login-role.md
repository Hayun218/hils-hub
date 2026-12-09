# 착수 승인 — B-48 로그인 역할 잘못 고르면 이유 표시 (card/login-role)

- 승인: 하윤 2026-12-09 "응 권장대로 진행해"
- 원인: 운영 login()이 세션을 먼저 열어 onAuthStateChange → loadMe가 me를 잠깐 채움 → AuthScreen 내려감 → signOut 뒤 새로 그려져 안내 · 탭 · 입력 사라짐
- 설계: lib/loginGate.ts(loginRefusal · createLoginGate) · 로그인 확인 중 인증 이벤트 막기 + 늦은 loadMe 버리기 · 문구 "~해 주세요"(처음 화면 빼기) · role="alert"
- 4번(권장 채택): 역할이 다를 때만 안내 칸 안 "교직원으로 로그인"/"학생으로 로그인" 단추 — 탭 바꾸고 입력값 그대로 바로 로그인
- 인수 시험: tests/acceptance/login-role/login-role.test.ts (6개, 착수 때 실패 확인)
- 하지 않을 것: 로그인 화면 디자인 개편 · 가입 흐름 · 비밀번호 바꾸기 흐름
