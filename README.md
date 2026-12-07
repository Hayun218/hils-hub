# HILS Hub

대안교육기관 HILS(Hyoja International Leaders' School, 초1–고3, 학생 20명 내외, 교사 2~3명)의 학교 운영 시스템.
학칙 **「HILS 교육 방향성」**(`content/hakchik.md`)이 기준이고, 시스템은 학칙에 정한 절차와 서식(별지·별표)을 그대로 실행하고 기록을 남기는 도구다.

**지금은 운영 모드로 쓴다**: 기록은 Supabase(`hub_kv`, 2026-12-02부터, 재학생 · 교직원 · 로드맵 · 학사일정 등 이관), 교직원 · 학생은 Supabase Auth 계정으로 로그인한다. 2027-01-07(1쿼터 개학)부터 학교 전체가 쓴다(`docs/sessions.md`). 개발 · 검수는 운영 DB를 건드리지 않도록 **로컬 모드**로만 한다(`docs/sessions.md`).

- 기획: `docs/plan/system-spec.md` (피그마 인계 `figma-handoff.md`, 과거 자료 `past-reference.md`, 교재안 `curriculum-key-draft.md`)
- 화면 규칙: `DESIGN.md` · 작업 규칙: `CLAUDE.md`

## 실행

```bash
npm install
npm run dev        # http://localhost:3000 (.env.local이 있으면 운영 DB에 붙는다)
npm run typecheck  # 타입 검사
npm test           # 규칙 검사 (node --test, lib/*.test.ts)
```

- Node 20 이상
- 환경 변수는 `.env.example`을 보고 `.env.local`(git 제외)에 넣는다.

### 두 가지 모드

| 모드 | 조건 | 저장 | 로그인 |
| --- | --- | --- | --- |
| **운영** | `.env.local`에 `NEXT_PUBLIC_SUPABASE_URL` · `NEXT_PUBLIC_SUPABASE_ANON_KEY` · `SUPABASE_SERVICE_ROLE_KEY` | Supabase (`lib/supabase.ts`, `lib/cloudSync.ts`) | Supabase Auth |
| **로컬** (시안) | 키 없음 | 이 브라우저 localStorage `hils-hub-demo-v2` · 파일은 IndexedDB `hils-hub-files` | 목업, 관리자로 자동 진입 (`NEXT_PUBLIC_AUTO_ADMIN=off`로 끔) |

- 개발 · 검수(로컬 모드): `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= SUPABASE_SERVICE_ROLE_KEY= npx next dev -p 3100` — 빈 값이 `.env.local`보다 앞서 운영 DB에 붙지 않는다. 위쪽 막대의 "시안 · 이 브라우저에만 저장" 배지(좁은 폭은 안내 띠)로 확인. 3000은 이관 원본 브라우저 저장소라 쓰지 않는다.
- 오늘 날짜 `today()`(`lib/rules.ts`, 한국 시간): 운영 모드는 항상 실제 날짜. 로컬 모드는 `NEXT_PUBLIC_DEMO_TODAY`(Vercel 시안 배포용)가 있으면 그 날짜, 없으면 실제 날짜. 학년도 = 달력 해(`schoolYear()`)
- 선택 키: `OPENAI_API_KEY`(AI 초안, 모델 `OPENAI_MODEL` 기본 gpt-5), `ALADIN_TTB_KEY` 또는 `KAKAO_REST_API_KEY`(교재 최신판 확인)

### Supabase 설정 (운영 모드)

1. SQL Editor에서 `supabase/hub_phase1.sql` → `hub_phase1b.sql`(비공개 기록 RLS, 제38조) → `hub_phase1c.sql`(재무 RLS) → `hub_phase1d.sql`(예산) 순서로 실행
   - `hub_kv`: HubState 모음별 jsonb 한 줄, 바뀐 모음만 저장, Realtime으로 받기
   - `profiles`: 계정과 권한 · Storage 비공개 버킷 `hub-files`(`lib/fileStore.ts`)
   - RLS: 승인된 교직원만 기록·파일, 재무 모음은 회계 권한자만
2. 첫 관리자: `node scripts/create-admin.mjs` (첫 로그인 때 비밀번호 바꿈)
3. 관리자가 상단 **계정 관리**에서 교직원·학생 계정을 아이디 + 첫 비밀번호로 만든다 (아이디는 `아이디@hils-hub.local`로 저장)
4. 정규화 표 `supabase/schema.sql`(`lib/types.ts`와 1:1)은 2단계
- **백업**: 이 앱에는 운영 데이터 내보내기 화면이 없다(하윤 결정 2026-12-05). 백업은 Supabase 쪽뿐이다. Supabase 문서(Backups, 2026-12-05 확인) 기준으로 ① 자동 일일 백업은 Pro · Team · Enterprise 요금제만(보관 7 · 14 · 최대 30일), **Free 요금제에는 자동 백업이 없다** ② **DB 백업에는 Storage 파일(`hub-files` 버킷: 포트폴리오 · 스캔본 · 직인 등)이 들어가지 않는다** ③ 시점 복구(PITR)는 Pro부터 유료 추가 기능. 지금 요금제 · 백업 주기 · 파일 백업 방법은 **확인 필요**. 로컬 모드 프로필 메뉴의 "데이터 내보내기"는 그 브라우저 기록만 받는다.
5. **운영 DB 변경 절차** (하윤 승인 2026-12-05): 바꾸는 SQL은 변경마다 `supabase/changes/YYYY-MM-DD-이름.sql`(무엇 · 왜 · 오더 번호, 적용 SQL, 되돌리는 SQL) → 데이터를 고치면 먼저 백업(DB 안 `backup_YYYYMMDD_이름` 또는 `reference/private/backups/`) → check 검수 → 실행 → `docs/log`에 한 줄. DROP · TRUNCATE · 조건 없는 DELETE/UPDATE는 금지. 기존 `hub_phase1*.sql`은 고치지 않는다.

**사용자**: 관리자(교직원 + `admin` 권한) · 교사(교직원 + 고른 권한) · 학생(본인 화면만). 로그인 첫 화면에서 학생/교직원을 고른다.

## 개인정보

- 코드와 git에는 **실제 학생·교직원 이름을 넣지 않는다.** 실제 명단·당번표·개인 일과표·원본 서류는 `reference/private/`(git 제외)에만 둔다.
- `reference/private/roster.csv`, `staff.csv`가 있으면 `/api/roster`가 읽고, 없으면 가상 시연 데이터(`lib/seed.ts`, 학생 20명 · 담임 4명)로 동작한다.
- 지도 사유(별지 4)와 지도 면담(별지 8)은 항상 비공개(`private: true`)이며, 학습 진도 보고서 · 학부모 월간 일지 · 학생 화면 · AI 요청에 들어가지 않는다 (학칙 제38조).
- 안전 정보(보호자 · 비상 연락 · 알레르기 · 복용 약)는 교직원만 본다.
- 직인 이미지는 파일 저장소에만 두고 커밋하지 않는다.

## 메뉴와 화면

위쪽 1단계 탭(마우스를 올리거나 키보드로 가면 세부 메뉴, 프로필 메뉴와 합쳐 늘 하나만 · Esc로 닫기) + 왼쪽 2단계 메뉴(`[` 키로 접기, 홈은 계정별 즐겨찾기). 휴대폰은 아래 탭(홈 · 학생 · 출석 · 일정 · 더보기). 메뉴 정의와 **핵심 / 보조 구분은 `lib/menu.ts` 한 곳**(항목의 `more: true` 한 줄, 오더 M 재정정 2026-12-07): 보조 항목은 따로 모으지 않고 **제 묶음 안에서 가는 구분선 아래** 흐린 글자로 늘 보인다(위쪽 탭 메뉴 · 왼쪽 메뉴 · 서랍 · 즐겨찾기 고르기 모두). 학생: 입학 → 학생 명단 → 출석 → 생활 기록 → 쿼터 KPI → 면담 일지 → 학교생활기록부 → 졸업 요건 | 주간 계획 · 월간 일지 / 교과: 시간표 · 교과 로드맵 · 성적 · 학습 진도 보고서 | 과목 운영안 · 진단평가 / 행정: 학사일정 · 당번표 · 증명서 | 정기 업무 / 재무 · 학칙 · 서식 · 계정(관리자)은 제 탭. 위쪽 탭을 누르면 묶음의 `home`(학생 = 학생 명단) 또는 첫 항목. 승인 대기 배지는 위쪽 탭 · 접힌 서랍 묶음 · 메뉴 항목에 같은 붉은 배지. 홈 "지금 처리할 일"에서 보조 화면의 할 일(월간 일지 · 정기 업무 · 만료 문서)은 "그 밖의 할 일 N건" 한 줄로 접힌다(빨간 할 일은 앞에).

| 묶음 | 경로 | 내용 | 학칙 |
| --- | --- | --- | --- |
| 홈 | `/` | 요약 한 줄 → 지금 처리할 일 + 학사일정 → 주기별 할 일(매일 출석 · 쿼터 면담·성적·진도 보고서 · 학기 생기부·졸업 지표 · 월간 일지 · 정기 업무 · 입학) | 제16조, 제29조, 제35조 |
| **학생** | `/students` | 학생 명단(탭 재학 · 재학 아님(졸업 · 퇴교) · 전체, 표 이름 · 반 · 학년 · 담임 · 상태), 편집. 머리는 + 학생 추가 하나, 명단 내보내기(엑셀 · 이미지 · 인쇄) · 안전 정보 · 담임별 인원은 "⋯", 담임 미지정만 있을 때 한 줄 | 제34조, 제35조 |
| | `/students/[id]` | 학생 상세: 입학원서·학부모 서약서, 전체 흐름, 학적 이력, 검정고시, 기록 ZIP (Word 문서 표는 `lib/docxTable.ts`가 글 길이로 열 너비를 정해 고정 배치, 별지 Word · 독서록 · 학교생활기록부도 같은 방식) | 제28조 |
| | `/students/admission` | 입학: 문의 → 상담 → 체험 → 합격 → 입학 처리(반 · 담임 · 입학금). 탭은 진행 중(문의 · 상담 · 체험, 줄마다 단계 배지 · 날짜) · 합격 · 보류, 줄마다 다음 할 일 버튼 | 제28조 |
| | `/records/attendance` | 일별 출결, 월별 현황, 지각 벌점·저녁 설거지 | 제31조 |
| | `/records/life` | 메릿·디메릿 입력, 누적 결과, 생활·훈육 기록지 | 제31조–제33조, 별표 8, 별지 4 |
| | `/students/plans` | 주간 계획(더보기, 점검용): 학생이 쓰는 계획(진도 체크 · 돌아보기)을 교사가 필요할 때 본다. 피드백은 선택(주요 버튼 아님), 홈 할 일로 세지 않는다. 쿼터 KPI 검토 창 "주간 계획 보기" → `?student=`로 그 학생을 연 채 | |
| | `/students/kpi` | 쿼터 KPI: 학생이 쓴 KPI(1~3개, 출발 · 목표)를 검토해 승인 · 고쳐서 승인 · 돌려보내기(다음 학생으로), 반 전체에 예시 틀, 진행 중 목표 고치기 · 대신 마감, 발표 평가(우수 · 충족 · 보완)로 확정. 규칙은 `lib/quarterKpi.ts`. 홈 할 일 4가지(검토 · 안 쓴 학생(쿼터 첫 주, 쓰는 중 · 돌려받음 포함) · 발표 평가(지난 쿼터 장 포함, 화면에 "지난 쿼터 발표 평가 대기" 한 줄) · 마감 안 함(마지막 주), `lib/kpiTodos.ts`, 누르면 맞는 탭 `?tab=`). 담임 "대신 마감"은 쿼터 끝 2주 전부터 묻고 한다. 검토 창을 연 뒤 학생이 고쳐 보냈으면 승인이 막힌다. 쿼터 달성률 = 모든 KPI 평균(항목마다 100%에서 자름, 기록 없는 KPI는 0%, 모두 없으면 —), 마감 때 최종 값이 빈 KPI는 0%로 계산된다고 묻고 발표 평가 창에 "최종 값 없음", 졸업 · 수료 지표 학생 기록에 "쿼터 KPI · 1쿼터 달성 78% · 발표 충족", 기록 ZIP `NNNN학년도/교과/쿼터 KPI.docx`. 월간 일지 · 진도 보고서 · AI에는 들어가지 않는다(테스트) | |
| | (만드는 중) | 쿼터 KPI: 학생이 쿼터마다 1~3개(학업 결과 · 학업 과정 · 성장·진로) → 담임 승인 · 발표 평가(우수 · 충족 · 보완). 규칙 `lib/quarterKpi.ts`(달성률 = (지금 − 출발) ÷ (목표 − 출발)), 저장 `quarterKpis` | 묶음 K |
| | `/records/interviews` | 면담 일지 (정기·학습·지도), 학생이 보낸 자기 평가 · 면담 신청 | 제33조, 제35조, 별지 8 |
| | `/students/monthly` | 학부모 월간 일지: 출결 · 메릿·디메릿 · 독서 · 평가 · 다음 달 일정 자동 초안 → 담임 한마디 → 발송 표시. 주요 버튼은 상태에 따라 하나(작성중 "저장 · 확인", 확인 뒤 "복사"), "발송 표시"는 확인 뒤에만 | |
| | `/records/schoolrecord` | 학교생활기록부 8개 항목(원본 양식 그대로). 목록 = 이름 · 반 · 학년 · 상태 + 요약 한 줄, 편집 = 위 줄(종이 폭) 학생 · 학년도 · 상태 · (확정이면 Word 내려받기) · "⋯", 열면 문서 맨 위 · 목록으로 돌아오면 보던 자리(Word · 인쇄 · 작성 요령 모두 · 가상 예시 · 다시 가져오기 · 성적표 AI). 작성 요령은 항목 제목 옆 "?"(기본 접힘), 성적 · 독서록 · 검정고시는 기록을 처음 만들 때 한 번 자동(`lib/schoolRecordFill.ts`, 지운 줄은 다시 생기지 않음), 열어 보기만 한 빈 기록은 미작성으로 셈, AI 초안은 빈 칸에만 | 제38조 |
| | `/students/graduation` | 졸업 요건: 탭 둘(학생 기록 → 졸업 요건 현황), 기준 설정 · 여러 파일 올리기 · 빈 독서록 양식은 "⋯". 학생 기록은 지표 칸 + 독서 · 발표 · 과제 목록("+ 추가"를 누를 때만 넣는 줄), 교사 기입 지표는 지표 칸을 눌러 확인 · 메모, 다른 기록에서 가져온 값은 접힘. 현황 표는 영역 묶음 줄 + 지표 이름 | 제16조, 별표 2 |
| | `/students/safety` | 안전 정보 한 장 (반별 인쇄) | |
| **교과** | `/subjects/roadmap` | 교과 로드맵: 학교급 탭(초등·중등·고등), 과정 → 단계별 교재·방법 → 로드맵 표, 현행/제안·비교, 키출판사 교재안 | 제17조, 제21조, 별표 3 |
| | `/subjects/books` | 교재: 교과·학년별 교재, 최신판 확인·구매 링크 (로드맵에서 들어감) | 제21조 |
| | `/subjects/plans` | 과목 운영안: 로드맵에서 불러오기, 쿼터별 주당 블록, 주차별 계획 (다음 학년도 운영안을 미리 만듦) | 제21조, 별지 6 |
| | `/admin/timetable` | 시간표: 학칙 기준 자동 생성 → 블록 편집, 반·개인 시간표, 학칙 검사, 인쇄. "대상 쿼터"(이번 · 다음)로 다음 쿼터 시간표를 미리 준비. 블록 편집은 고른 블록 옆에 뜨는 패널, "전체" 보기에서 나란한 블록이 3개 이상인 요일은 화면에서만 넓히고 카드 안에서 옆으로 민다(인쇄 양식은 그대로, 하윤 결정 2026-12-05) | 제24조, 제26조, 별표 5 |
| | `/records/diagnosis` | 진단평가 (문해력·영어·수학): 정기·입학·추가, 문항지·결과, 판정 레벨 반영 | 제20조, 별표 7 |
| | `/records/grades` | 성적: 단원평가·영단어·검정고시. 점수 칸에서 Enter = 다음 학생의 같은 칸, 만점을 넘으면 칸 아래 "만점 N점을 넘었습니다"(저장은 됨) | 제29조 |
| | `/reports` | 학습 진도 보고서 (쿼터마다, 원본 양식) | 제29조, 별지 3 |
| **행정** | `/admin/calendar` | 학사일정 (연도별, 쿼터 경계 기준) | 제24조, 제25조, 제27조 |
| | `/admin/duty` | 설거지·청소 당번표, 인쇄 (대상 쿼터: 이번 · 다음) | 제31조 |
| | `/admin/staff` | 교직원: 역할 · 담임 · 운영 영역, 인사(재직 · 휴직 · **이직 예정** · 퇴직, 퇴직(예정)일). 이직 예정은 지금은 재직처럼 동작하고 고르는 목록에 "(이직 예정)", 예정일이 지나면 퇴직 취급(저장 값은 그대로, `lib/staff.ts` effectiveStatus). 퇴직은 새로 고르는 목록에서 빠지고 저장된 기록의 이름은 그대로, 남은 담임 · 시간표 · 정기 업무는 인사 표 경고와 관리자 홈 할 일로만 알린다. 운영 데이터 적용은 `scripts/ops/set-staff-status.mjs`(기본 dry-run, 백업, 되돌리기는 스크립트가 바꾼 사람의 재직 상태만 · 줄 전체는 `--restore-all`, `supabase/changes/2026-12-05-staff-status.sql`). 퇴직자의 로그인 계정 처리는 결정 대기 | 제35조 |
| | `/admin/certificates` | 증명서: 교직원 재직·경력, 학생 재학·졸업예정·졸업·수료·성적 (신청 → 발급·반려, HILS-연도-0001). 졸업예정은 재학 중인 콜링반만(다른 반은 결정 대기), 졸업 예정일은 발급할 때(기본 학사일정 4쿼터 끝, 지난 날짜 막음) | |
| | `/admin/routine` | 정기 업무(더보기): 매주 · 매월 · 쿼터 · 학기 · 매년 돌아오는 행정 일과 문서 · 계약 만료일을 적어 두면 기한이 다가올 때 홈에서 알려 준다. 비어 있으면 빈 표 대신 예시 버튼과 다음 할 일 한 줄. 쿼터 기한 = 학사일정의 쿼터 방학 전날(홈 "주기별 할 일"과 같은 `quarterDeadline`), 쿼터 · 학기 일은 기한 전에 끝내면 다음 기간으로 | |
| **재무** | `/admin/accounting` | 구입 신청 (모두) | |
| | `/admin/accounting/approve` | 결재 (회계 권한) | |
| | `/admin/finance` | 수납: 비용표 → 청구 자동(쿼터 비용은 학사일정 쿼터 개학 달, 학기 비용 달은 결정 대기). 달 목록 · 예산은 회계 연도(`SchoolInfo.fiscalStartMonth`, 기본 1월, 화면 칸 없음) → 은행 거래내역 CSV·XLSX → 입금 매칭, 출금 분류, 예산, 월 결산, 교육비 납입 증명서, 지원사업 (회계 권한) | |
| | `/admin/accounting/ledger` | 회계 장부 · CSV (회계 권한) | |
| **학칙 · 서식** | `/hakchik`, `/hakchik/edit` | 학칙 전문, 편집 (개발 서버에서만, `.hakchik-history/` 백업) | 제5조 |
| | `/forms`, `/forms/[no]` | 별지 1–11: 웹 작성·기록. 1–8은 Word, 9–11(입학 서류)은 원본 HWP | 별지 |
| **계정 관리** | `/admin/staff` | 교직원 역할·담임·과목, 인사(재직 상태 · 입사일 · 직위) · 증명서. "+ 교직원 추가"는 상세 창이 바로 열리고(이름 칸에 커서) "취소" · 이름 없이 닫기는 줄을 만들지 않는다 | 제35조 |
| (관리자) | `/admin/users` | 교직원 · 학생 계정 만들기, 권한 | |
| 프로필 | `/me` | 마이페이지: 비밀번호 · 로그아웃 · 증명서 신청 | |

**학생 화면** (`components/StudentHome.tsx`, 학생 계정): 홈(쿼터 KPI 요약 한 줄) · 주간 계획(맨 위 쿼터 KPI 띠 `components/StudentKpi.tsx`: 평소 접힌 한 줄씩, 쓸 때 · 돌려받음 · 발표 준비는 펼친 채, 매주 "지금까지" 값, 초1 · 2는 +1 · −1, 막대 없이 글자) + 과목별 할 일과 진도 체크 · 독서 · 자료(포트폴리오 · 발표) · 성적 · 진로 설계 · 신청(쿼터 자기 평가 · 면담 · 증명서). 본인 것만 `/api/me`가 걸러 보내고 비공개 기록은 빠진다(내용은 `lib/studentView.ts` 한 곳). **로컬 모드 미리보기** `/preview/student`: 가상 학생(`lib/seed.ts`)으로 학생 화면을 본다(반마다 한 명은 계획 · 독서록 · 성적 · 자기 평가 · 출결이 채워진 가상 기록, `lib/previewFixtures.ts`), 저장 · 파일 없음, 운영 모드에서는 404(`lib/preview.ts`).

## 고정 서식

학교가 쓰던 원본을 따른 다음 서식은 요청 없이 모양과 문구를 바꾸지 않는다.

- 학습 진도 보고서 (`components/ReportSheet.tsx`, `components/Roadmap.tsx` — 로드맵 틀은 교과 로드맵 화면에서만 고친다)
- 시간표 인쇄 양식 (`components/PosterHeader.tsx`, `.poster`)
- 입학원서·학부모 질문지(별지 9), 학부모 서약서 및 동의서(별지 11) — 원본 `reference/admission/*.hwp` 그대로, 내려받기도 원본 HWP
- 증명서는 학교 원본 경력증명서 양식을 따른다

## 학칙이 코드로 들어간 곳

| 규칙 | 코드 |
| --- | --- |
| 쿼터 경계(학사일정 "N쿼터 개학"), 학년 표기, 별표 5 수업 시간, 메릿·디메릿 항목과 누적 결과(별표 8), 과목 구분 | `lib/rules.ts` |
| 디메릿 → 지도 사유 자동 생성, 면담 단계 (제33조), 기록 지우기 | `lib/store.tsx` |
| 담임 배정 (제35조) | `lib/homeroom.ts` |
| 시간표 자동 생성·검사, 당번표 | `lib/generators.ts`, `lib/timetable.ts` |
| 커리큘럼·교과 로드맵 (제17조, 제21조, 별표 3) | `lib/curriculum.ts`, `lib/roadmaps.ts`, `lib/curriculumPresets.ts` |
| 졸업·수료 지표 (별표 2) | `lib/graduation.ts` |
| 진단평가 (제20조, 별표 7) | `lib/diagnosis.ts` |
| 별지 원문 → 입력 템플릿·Word | `lib/formTemplate.ts`, `lib/formDocx.ts` |
| 조문 앵커 (`제N조` → `#artN`, `별표 N` → `#bpN`, `별지 N` → `/forms/N`) | `lib/markdown.tsx` |
| 청구·입금 매칭·예산·납입 증명서 | `lib/finance.ts`, `lib/bankFile.ts`, `lib/budget.ts`, `lib/tuitionCert.ts` |
| 증명서 | `lib/certificates.ts` |

학칙과 실제 운영이 다른 곳은 `reference/README.md`에 정리한다.

## 구조

```
app/                  화면과 API (Next.js 15 App Router, React 19)
  api/                roster · me · accounts · ai · books · forms · hakchik
components/           공통 화면 요소 (Shell, 기록지, 로드맵, 학생 화면 등)
content/hakchik.md    학칙 원문 (기준 문서)
content/forms/        별지 1–11 원문 (마크다운 → 입력 템플릿)
lib/                  데이터 모델, 학칙 규칙, 저장소, 생성기, 검사(*.test.ts)
app/tokens.css        디자인 토큰 (튜닝은 맨 아래 "컴포넌트 토큰"에서만)
public/               로고, 입학 서류 원본 HWP, PWA 아이콘
reference/            실제 자료 (private/은 git 제외)
supabase/             hub_phase1*.sql (운영 1단계), schema.sql (정규화 2단계)
scripts/              create-admin.mjs, ops/count-demo-date.mjs (운영 DB 읽기 전용 점검)
docs/plan/            기획서
docs/superpowers/plans/  작업 계획 (묶음별)
docs/log/             세션 로그 (날짜별, 오더 · 검수 · 판정 한 줄씩)
docs/sessions.md      세션 운영 규칙 (manager · dev · check, 안전 장치) — 기준 문서
docs/decisions/       결정 기록 (날짜별, 결정 · 영향 · 관련 오더)
```

## 다음 단계

1. 학생 화면 기획·디자인 다시 하기
2. 정규화 표(`supabase/schema.sql`)로 옮기기 (2단계)
3. 쿼터 성장 보고서(별지 3) 자동 생성, 졸업 심사(별지 5) 화면
4. 담임 변경 검사 (2년 연속 금지, 제35조)
5. 월간 일지 발송 (이메일 · 카카오 알림톡), 전표 사진 업로드
6. 공휴일 자동 반영 (공공데이터포털 특일 정보 API)
