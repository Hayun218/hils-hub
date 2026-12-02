# 피그마 작업 이어서 하기 (컨텍스트)

마지막 작업 2026-12-02. 기획의 기준은 `docs/plan/system-spec.md`(MD)이고, 피그마는 **확정본만** 옮긴다 (사용자 결정: 지금은 토큰을 아끼고 기능 정의 · 개발 먼저). 디자인 시스템은 피그마에도 정리해 둔다.

## 파일

| 파일 | 주소 | 용도 |
|---|---|---|
| HILS-HUB (디자인) | https://www.figma.com/design/GnVzaMRk2IM3tgggUgY2ST/HILS-HUB | 기획 페이지 · 디자인 시스템 페이지 · Hi-Fi |
| HILS Hub 다이어그램 (FigJam) | https://www.figma.com/board/b9lzWqCHacvozWzvXujZML | ERD 1 · 2, 사용자 흐름 1 · 2 |
| AIR 디자인시스템 (참고, **수정 금지**) | https://www.figma.com/design/eQ8xjN7pSw0UDtAKwdscvX (페이지 2:4250) | 구성 · 문서 양식 참고: 0 Brand → 1 Foundations → 2 Components → 3 Patterns → 4 Examples |

계정: Hayun Park, 팀 YUN(planKey `team::1428711473238327781`) 편집 가능.

## 기획 페이지 (HILS-HUB, 첫 페이지 0:1)

보드 1760 폭, 가로로 나란히 (x = 순서 × 1920). 문서 양식: 작은 라벨 "기획 · Pn"(deep) → 32 Bold 제목 → 16 회색 설명 → 가는 선 → 표(회색 머리 줄, 가는 가로줄, 첫 열 굵게, 규격 열 deep). **상자 · 점 · 부품 없음.**

| 보드 | id | 상태 |
|---|---|---|
| P0 개요 · 전제 | 14:35 | 교사 5명 → **2~3명**, 재무 추가로 고칠 것 |
| P1 레퍼런스 | 14:159 | |
| P2 메뉴 구조 (한눈에 보기 사이트맵 + 상세 표) | 14:228 (사이트맵 18:2 · 18:132) | **학부모 · 재무 메뉴 추가 필요** (system-spec 6장) |
| P3 사용자 흐름 (표) | 15:2 | FigJam 다이어그램이 본, 이 표는 보조 |
| P4 ERD (표) | 15:350 | 재무 모음 추가 필요 (system-spec 4-7) |
| P5 PRD | 17:2 | 우선순위를 system-spec 7장으로 바꿀 것 |
| P6 백로그 | 17:203 | 같음 |
| P7 정할 것 | 17:363 | system-spec 8장으로 |

FigJam: ERD 1(학생 · 기록), ERD 2(수업 · 학교 운영), 흐름 1(로그인 · 학생 한 주 · 출결), 흐름 2(면담 · 월간 일지 · 증명서). 다음에 **재무 ERD · 재무 흐름(은행 파일 → 매칭 → 결산)** 을 같은 FigJam에 `fileKey`로 더한다. 담임 표기는 "담임"(담당 ✕).

## 디자인 시스템 페이지 (HILS-HUB, 페이지 1:2)

**변수 (로컬)** — AIR DS와 같은 구조, 값만 HILS:
- `Primitives`: deep/50–950(700 = #124046), green/100·400·600(#1E8D8B)·700, gold/50·100·400·500(#FFC90F)·700, gray/0–950, orange · red(상태), bi/deep · green · gold, alpha/scrim
- `Color` (Light · Dark): text/* · surface/* · border/* · action/* · accent/line(gold) · accent/icon(green) · tone/ok · caution · danger · neutral (-fg · -bg)
- `Space`(space/0–64, layout/*), `Radius`(2–20, full), `Size`(control 32 · 40 · 48, touch 44, row 52, sidebar 248, tabbar 64, content-max 1200), `Motion`
- 글자 스타일: Text/Display · Title 1 · Title 2 · Heading 1 · 2 · Body 1 · 2 · Label 1 · 2 · Caption, Num/L · M, Table/Head · Body (피그마는 Noto Sans KR, 코드는 Pretendard)

**섹션 · 보드**
| 섹션 | 보드 | id | 상태 |
|---|---|---|---|
| 0 · Brand — BI | B1 BI (로고 · BI 색 역할 · 서체) | 22:4 | 완료. 로고 구역(22:9)을 2026-12-02 다시 정리: 엠블럼 4종 · 조합 3종 · 쓰는 규칙 · 뜻 · 로고 속 색 |
| | 부품 `Logo/Emblem` (종류 = 컬러 · 흰색 · 회색 · 회색 반전, 원본 .ai 벡터) | 30:356 | 완료. 보드 오른쪽, `reference/brand/README.md`와 짝 |
| 1 · Foundations | F1 Color · F2 Typography · F3 Space · Radius · Size | 22:47 · 22:171 · 22:243 | 완료 |
| 2 · Components | C1 Button (Type 4 × Size 3 × State 4 = 48, Label 속성) | 24:4 (세트 24:166) | 완료 |
| | C2 Input · Select · Textarea | — | 다음 |
| | C3 Tab(밑줄) · Segment · Chip · Badge(tone 4) · CountStrip | — | 다음 |
| | C4 Navigation: 사이드 메뉴 항목(기본 · hover · 선택 = 옅은 흰 바탕 + 굵게, **앞에 점 · 동그라미 없음**), 묶음 제목, 학생 아래 탭 | — | 다음 |
| | C5 Table 행 · 빈 상태 · 확인 창 | — | 다음 |
| 3 · Patterns | 고르기 규칙 · 나누기 · 글쓰기 (DESIGN.md 2장을 옮김) | — | 나중 |
| 4 · Examples | 로그인(한 화면, 위쪽 학생 · 교직원) · 교직원 홈 · 학생 홈 375 · 재무 이번 달 | — | 화면 확정 뒤 |

## 지켜야 할 것 (사용자 피드백)
- 메뉴 앞에 노랑 점 · 액센트 동그라미 금지, 왼쪽 끝 짧은 선(훅 모양) 금지. 고정 틀(정렬선)을 깨지 않는다.
- 기획 페이지에는 부품(컴포넌트)을 두지 않는다. 부품은 디자인 시스템 페이지에.
- 메뉴 구조는 표: 가로 = 1뎁스, 세로 = 하위 화면.
- ERD · 흐름은 다이어그램(FigJam) 형태.
- 로그인은 단계를 늘리지 않는다: 한 화면 위쪽에서 학생 | 교직원 고르고 바로 로그인.
- 참고 파일(AIR 디자인시스템)은 읽기만.

## 도구 메모
- `use_figma` 호출마다 skillNames `figma-use` + (`figma-generate-design` 또는 `figma-generate-library`). 세션은 `create_session`으로 새로 받는다.
- 변수는 `figma.variables.getLocalVariablesAsync()`로 이름 → 변수, 색은 `setBoundVariableForPaint`로 묶는다. 글자는 `textStyleId`로.
- 다이어그램은 `figma-generate-diagram` 스킬을 먼저 읽고 `generate_diagram`에 `fileKey: b9lzWqCHacvozWzvXujZML`.
