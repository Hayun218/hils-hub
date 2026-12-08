# HILS Hub · 작업 규칙

대안교육기관 HILS(초1–고3, 학생 20명 내외, 교사 2~3명 목표)의 학교 운영 시스템. 기획 기준: `docs/plan/system-spec.md`(피그마 이어서 할 일: `docs/plan/figma-handoff.md`, 2020~2026 과거 자료 정리: `docs/plan/past-reference.md`, 로고: `reference/brand/README.md`). 학칙("HILS 교육 방향성")이 기준이고, 시스템은 학칙을 그대로 실행하는 도구다.

세션 운영(manager · dev · check, 안전 장치)은 `docs/sessions.md`가 기준이다.

**화면을 만들거나 고치기 전에 `DESIGN.md`를 읽고 따른다.**

## 기준 (SOT)

- 학칙 원문: `content/hakchik.md`. 학칙 내용을 코드 쪽에서 임의로 바꾸지 않는다. 규칙이 학칙과 다르면 코드를 학칙에 맞춘다.
- 학칙 규칙의 코드 구현: `lib/rules.ts` (지도 단계, 쿼터, 메릿·디메릿 항목, 면담 제목), `lib/store.tsx` (디메릿 → 지도 사유 자동 생성), `lib/generators.ts` (시간표·당번표).
- 조문 앵커 규칙: `제N조` → `#artN`, `별표 N` → `#bpN`, `별지 N` → `/forms/N` (`lib/markdown.tsx`의 `anchorFor`).
- 데이터 모델: `lib/types.ts` ↔ `supabase/schema.sql`은 1:1. 한쪽을 바꾸면 다른 쪽도 바꾼다.

## 꼭 지킬 것

- **개인정보**: 시연 데이터는 가상 이름만. 실제 학생 이름, 관찰 기록, 연락처를 코드·커밋·이슈에 넣지 않는다. 실제 명단·당번표·개인 일과표는 `reference/private/`(git 제외)에만 두고, `/api/roster`가 `roster.csv`를 읽어 쓴다.
- **비공개 기록** (제38조): 지도 사유(`incident`)와 지도 면담(`interview`, kind=지도)은 항상 `private: true`. 학부모 월간 일지(`/reports`)와 쿼터 보고서에 절대 들어가면 안 된다.
- **색**: `app/globals.css`의 BI 변수만 사용. deep green `#124046`이 기본, `#1E8D8B`는 큰 글자·아이콘에만, 노란색 `#FFC90F`은 배경·강조선에만 (글자색 금지).
- **문구**: 화면 문구는 한국어, 학칙 용어 그대로 (메릿·디메릿, 지도 사유, 쿼터, 별지, 별표). 하윤이 정한 규칙(2026-12-08): 칸 이름 · 표 머리 · 상태 · 단추 · 탭 · 표시는 명사형, 사람에게 알리는 안내 문장(양식 안내, 빈 화면, 막힘 까닭, 확인 창)은 담백한 서술형 한 줄("~해 주세요"). "이번 · 지금" 대신 쿼터 이름 · "현재". 학생 화면만 학생에게 말하는 투. 이름: 별지 4 = "생활지도 기록"(예전 생활·훈육 기록지), 쿼터 KPI = "쿼터 성장 목표"(화면에 "KPI" 낱말 없음, 주소 · 저장 이름은 그대로), 면담 일지 둘째 탭 = "학생 신청".
- 입학 절차 (2026-12-08 다시 만듦, `lib/admissionFlow.ts`, `components/StudentForm.tsx`): 문의 → 상담 → 체험 입학 → 합격 여부(합격 · 불합격 · 보류) → 입학. 입학 화면은 단계 탭 5개 + 줄마다 다음 할 일 하나, 학생 상세 "입학 절차" 구역은 현재 단계만 펼쳐 서류 줄을 보여 준다. 상담 = 입학 상담 일지(별지 아님, 간략, `Student.admission.consults`) + 별지 9 · 10, 체험 입학 = 별지 2(학생마다 한 장), 입학 = 별지 11 + 입학 처리. 별지 2 · 9 · 10 · 11은 학생 안 양식(`/students/[id]?form=N`)에서 쓴다. 별지 9 주민번호 칸은 웹 입력을 막아 두었다(보안 저장 전까지. 하윤 결정: 암호화해 따로 저장, 관리자 + 풀타임 교사만 열람). 아래 "입학" 줄은 예전 설명이다.
- 하윤 검수 반영(2026-12-08, 생활 · 기록): 출석은 휴대폰 한 줄 · 반으로 좁혀 모두 출석, 생활 기록 교사 칸은 로그인 교사 자동, 면담 일지는 탭 둘(대면 면담 기록 | 학생 신청: 자기 평가 피드백 · 면담 신청 · 추가 진단 · 성장 목표 변경 요청), 성장 목표는 승인 뒤 학생이 못 고치고 "변경 요청"으로만(`QuarterKpi.changeRequest`), 학교생활기록부는 "기록 반영" 단추 하나로 출결 · 성적 · 독서록 · 검정고시 · 듣는 수업을 다시 가져온다(확정본을 고정하지 않음, 손으로 고친 칸은 골라 덮기).
- **고정 서식 (바꾸지 않는다)**: 학교가 쓰던 원본 양식을 따른 다음 화면·서식은 사용자가 요청하지 않는 한 모양과 문구를 바꾸지 않는다.
  - 학습 진도 보고서 (`components/ReportSheet.tsx`, `components/Roadmap.tsx`, 원본 `reference/private/2025-1학기-3월-학습진도보고서-원본.docx`). 로드맵 틀은 교과 로드맵 화면에서만 고친다.
  - 시간표 인쇄 양식 (`components/PosterHeader.tsx`, `.poster` 스타일, 원본 `reference/private/2026-2쿼터-개인일과표-*.webp`)
  - 입학원서·학부모 질문지(별지 9), 학부모 서약서 및 동의서(별지 11): 원본 `reference/admission/*.hwp` 문구 그대로. 내려받기는 원본 HWP(`public/forms/admission`)이고 Word를 만들지 않는다.
- **레퍼런스는 실제 자료다**: `reference/`(명단·교직원·학사일정·입학 서류·보고서 원본 등)와 화면에서 입력한 기록은 Supabase로 옮길 때 그대로 가져간다 (`reference/README.md`의 이관 목록).
- 한 번에 크게 바꾸지 않는다. 변경마다 무엇을 왜 바꿨는지 짧게 남긴다.
- **커밋할 때마다 `README.md`를 그 변경에 맞게 갱신해 같이 커밋한다** (사용자 요청). `.claude/hooks/readme-check.sh`가 README 없이 커밋하면 막는다. 반영할 것이 정말 없으면 명령에 `# readme:ok`.

## 운영 모드 (Supabase, 2026-12-02~)

- 프로젝트 `hils-hub` (서울, GitHub Hayun218/hils-hub 연결). `.env.local`(git 제외)의 `NEXT_PUBLIC_SUPABASE_URL`·`NEXT_PUBLIC_SUPABASE_ANON_KEY`·`SUPABASE_SERVICE_ROLE_KEY`가 있으면 운영 모드(`lib/supabase.ts` CLOUD), 없으면 예전 시안 모드(localStorage)로 돈다. 키는 사용자가 직접 넣는다.
- 1단계 저장(`supabase/hub_phase1.sql`, SQL Editor에서 실행함): `hub_kv`(HubState 모음별 jsonb 한 줄, 바뀐 모음만 저장·Realtime으로 받기, `lib/cloudSync.ts`) + `profiles`(계정) + Storage 비공개 버킷 `hub-files`(`lib/fileStore.ts`). RLS: 승인된 교직원만 hub_kv·파일. 정규화 표(`supabase/schema.sql`)는 2단계.
- 계정: Supabase Auth, 아이디는 `아이디@hils-hub.local`로 바꿔 쓴다. 첫 관리자 `scripts/create-admin.mjs`(hils1103, 첫 로그인 때 비밀번호 바꿈). 관리자가 교직원·학생 계정을 아이디+첫 비밀번호로 만든다(`app/api/accounts`, `components/AccountCreate.tsx`, 계정 · 권한 화면의 교직원/학생 탭). 로그인 첫 화면에서 학생/교직원을 고른다. 사용자는 세 종류: **관리자(운영자)** = 교직원 계정 + `admin` 권한(계정 · 권한 관리), **교사** = 교직원 계정 + 고른 권한, **학생** = 본인 화면만. 오른쪽 위 프로필은 내 계정(비밀번호 · 로그아웃)만, 교직원 · 학생 계정 만들기와 권한은 상단 "계정 관리" 탭(관리자만).
- 이관: 사용자 Chrome localhost:3000의 재학생 21명·교직원·교과 로드맵·보고서 양식·학사일정·졸업 기준·교재·보관함만 올렸다(2026-12-02, `app/api/dev-import` 개발 서버 전용). 출석·성적·면담·생활 기록 등은 더미라 빈 값으로 올렸다(사용자 결정).
- 학생 계정: `components/StudentHome.tsx`(본인 것만, `app/api/me`가 service role로 걸러 줌, 비공개 기록 제외): 홈·자기주도 학습 주간 계획·독서·자료(포트폴리오·실적·발표)·성적·진로 설계. 학생 화면은 사용자 요청으로 기획·디자인부터 다시 한다(frontend-design 스킬).
- 증명서 발급(`/admin/certificates`, `lib/certificates.ts`, `components/CertIssue.tsx`): 교직원 재직·경력, 학생 재학·졸업·수료·성적. 본인 신청 → 관리자 발급·반려, 번호 HILS-연도-0001(해마다 새로, 학교 정보의 "그해 시스템 전 마지막 번호"에 이어서). 양식은 학교 원본 경력증명서(2026-12)를 따른다: 발급번호·기관명·제목·표(성명|생년월일/소속|직위/근무기간(햇수)/담당업무/용도)·증명 문장·날짜·직인·기관명·주소·연혁. 직인 이미지는 파일 저장소에만(저장소 커밋 금지).
- 교직원 인사(`components/StaffHR.tsx`, 교직원 > 인사 · 증명서): 재직 상태·입사일·퇴직일·직위·담당업무·생년월일·주소.
- 디자인 규칙: `DESIGN.md` (AIR센터 "바이브 코딩을 위한 디자인 팁"의 기본 틀만 따르고 값은 HILS 토큰, 사용자 결정).

## 현재 상태 (운영 모드, 2026-12-02~)

- Next.js 15 App Router + React 19. 운영 모드 저장은 Supabase `hub_kv`(위 "운영 모드" 절), 로컬 모드(Supabase 키 없음)는 localStorage `hils-hub-demo-v2`. 정규화 표 `supabase/schema.sql`(`lib/types.ts`와 1:1)은 2단계.
- 메뉴(`components/Shell.tsx`, 2026-12-03 정리): 위쪽 1단계 탭(마우스를 올리면 세부 메뉴 펼침) + 왼쪽 2단계 메뉴(옆 손잡이 · `[` 키로 접기, 홈은 계정별 즐겨찾기). 생활 · 기록(출석, 생활 기록, 면담 일지, 쿼터 KPI, 학생 자료, 학교생활기록부, 선 아래 후순위: 주간 계획 · 월간 일지) / 학적(학생 명단, 입학, 졸업 요건, 증명서 — 2026-12-08 하윤 결정: 학적 = 사람과 신분, 생활 · 기록 = 교사가 적는 일) / 교과(교과 로드맵(+교재), 과목 운영안, 시간표, 진단평가, 성적, 학습 진도 보고서) / 행정(학사일정, 당번표, 정기 업무) / 재무(구입 신청, 결재, 수납, 회계 장부 — 권한 없는 메뉴는 숨김) / 학칙 · 서식 / 계정(관리자: 교직원, 계정 · 권한). 오른쪽 위 프로필 = 마이페이지(`/me`) · 로그아웃. 알림은 토스트(`lib/toast.ts`).
- 로그인 · 권한: 운영 모드는 Supabase Auth + `profiles` 권한, 데이터는 RLS(승인된 교직원, 비공개 기록은 `private` 또는 `admin`, 재무는 `accounting` 또는 `admin`, `supabase/hub_phase1*.sql`). 로컬 모드만 목업(`lib/auth.tsx`, `lib/permissions.ts`)으로 "관리자" 자동 진입하고 시안 표시가 있다 (`NEXT_PUBLIC_AUTO_ADMIN=off`로 끔).
- 명단 내보내기 (`components/RosterExport.tsx`, 학생 명단 화면 머리 "명단 내보내기"): 지금 보는 목록(거르기 그대로)을 반→학년→이름 순으로, 열을 골라 엑셀(.xlsx, `lib/xlsx.ts` jszip로 직접 만듦) · 이미지(PNG, `lib/tableImage.ts` 캔버스) · 인쇄·PDF(새 창). 보호자·연락처 열은 기본으로 빠져 있고 고르면 개인정보 경고.
- 실제 명단: `reference/private/roster.csv`, `staff.csv` (git 제외)를 `/api/roster`가 읽는다. 저장된 데이터가 있으면 비어 있는 칸(성별, 교직원)만 채운다. roster.csv의 `id` 열이 학생 기록과 연결되는 번호라 줄을 지워도 바뀌지 않는다. 명단에서 지운 학생(자퇴 등)은 저장된 기록과 함께 빠진다. 시연 데이터(`lib/seed.ts`)는 가상 학생 20명, 담임 4명(초등 1 · 중고등 3).
- 학습 진도 보고서 (`/reports`, 별지 3, 쿼터마다 — 학칙 0.9.7): 로드맵 양식은 학교 공통(`hub.roadmaps`, `/subjects/roadmap` 교과 로드맵), 학생별 진도는 `hub.progress`, 성적은 `/records/grades`, 메릿·디메릿 합계는 학생 기록에서 자동. 비공개 기록(제38조)은 들어가지 않는다.
- 별지 서식 (`/forms/[no]`): `content/forms/byeolji-N.md`를 `lib/formTemplate.ts`가 입력 템플릿으로 바꾼다. 웹 작성 기록 + Word 내려받기(`lib/formDocx.ts`, docx 패키지).
- 시간표 (`/admin/timetable`): 학칙 기준 자동 생성 → 블록 끌기·늘리기·추가. 학칙과 다르면 `lib/timetable.ts` checkRules가 경고만 한다. 별표 5 시간은 `lib/rules.ts` CLASS_HOURS 한 곳.
- 담임 제도는 2026-12-08 학칙에서 뺐다(교사 2명 풀타임 체제, 하윤 결정). 배정 화면 · 코드(`lib/homeroom.ts`)는 지우지 않고 `lib/homeroomSwitch.ts` `HOMEROOM_ON`(false)으로 꺼 두었다: 꺼진 동안 할 일 · 목록은 전체 학생 기준, 화면 글자는 "교사", 저장된 담임 값(`Student.homeroom` 등)은 그대로. 학생별 담당 교사를 둘지는 논의 중이라 하윤이 정하기 전에는 켜지 않는다. 정기 면담 근거는 제35조 제2항 제4호(학생별 면담 교사는 쿼터 시작 전 교사 회의에서 나눔). 지도 단계는 3단계(교사 → 학교장 → 학부모·학교장, 3건 이상 = 3단계, `lib/rules.ts` stageFor; 저장된 4단계는 "4단계 (예전)"). 학교생활기록부 머리 "담당 교사"는 머리 표에서 고르고(`SchoolRecordDoc.writer`) 비어 있으면 확정을 막는다. 별지 2 · 5 · 7 원문은 읽기 전용이라 담임 · 4단계 문구가 남아 있다(하윤이 풀면 고침).
- 학생 상세: 맨 위 입학원서(별지 9)·학부모 서약서(별지 11) 카드, 여정 막대를 누르면 전체 흐름, 검정고시(초졸·중졸·고졸, `components/GedPanel.tsx`: 성적표 PDF는 브라우저에서 pdf.js로 읽어 점수표를 채우고(`lib/pdfText.ts`, `lib/gedParse.ts`, AI 없음), 사진·스캔본만 AI), 재학이 아니면 기록 전체 ZIP + 드라이브 링크.
- 기록 ZIP (`lib/archive.ts`, 문서는 `lib/archiveDocs.ts`): `학적/`(학생정보·입학서류·검정고시·졸업 지표) · `NNNN학년도/`(생기부, `교과/` 진단평가·성적표·진도 보고서, `생활/` 출석부·생활기록·면담 일지) · `졸업과제/` · `비공개_제38조/` · `원자료/`. 쿼터·날짜는 파일 이름에. 문서는 Word.
- 학교생활기록부 (`/records/schoolrecord`): 학교가 쓰던 학교생활세부사항기록부(학교생활기록부 Ⅱ) 8개 항목 구성(`lib/schoolRecordModel.ts`), 항목별 작성 요령과 가상 학생 예시, Word(`lib/schoolRecord.ts`). 원본(블라인드)은 `reference/private/`에만.
- 졸업·수료 지표 (`/students/graduation`, `lib/graduation.ts`): 별표 2. 어니스트반=초등 수료, 드림반=중등 수료, 콜링반=고등 졸업. 학기 말(6·12월) 점검(제16조 제5항). 3P 바인더 등 매일 일과는 지표가 아니라 상시 기준(제16조 제6항). 독서록 양식(`components/ReadingLogPaper.tsx`), 포트폴리오는 PDF만. 2026-12-08부터 학생 기록 탭은 생활 · 기록 > **학생 자료**(`/students/materials`)로 나왔고 졸업 요건에는 현황 · 기준 설정 두 탭만 있으며 교사 기입은 현황 표의 줄 아래에서 고친다. (예전 설명) 탭: **학생 기록**(`components/GradRecords.tsx`, 첫 탭: 학생별 독서록·발표·과제 보관, 위에 지표 반영 요약) → 졸업 요건 현황(지표표, 기록에서 자동) → 기준 설정. 자료는 간결하게 한 줄로 남긴다(사용자 결정: 평가·소감 같은 칸은 두지 않는다, 목적은 학생 자료 일괄 보관): 종류 · 제목(비우면 파일 이름) · 날짜 · 파일 또는 링크. 발표는 kind `발표` + `presentType`(포트폴리오·3분·영어·프로젝트·진로·기타, 지표 자동 반영용). 지표 자동: 독서=독서록 수, 발표·보고서=초등 3분 발표/중등 독서 보고서/고등 포트폴리오 발표(포트폴리오 PDF만 있으면 "진행"), 초등 진로=진로 발표. 성경 읽기·암송·말씀 적용·공동체 역할·(초·중) 수료 확인은 **교사 기입**(사용자 결정): 학생 기록 탭의 "교사 기입" 줄에서 확인 + 메모, 졸업 요건 현황 표의 칸과 같은 값(`hub.gradChecks`). 여러 학생 파일은 "여러 파일 한 번에 올리기".
- 교과 로드맵 (`/subjects/roadmap`, 예전 `/reports/template`은 이동), 2026-12-07 다시 만듦): 커리큘럼 설계만. 화면 1 = **교육과정 지도**(`components/CurriculumMap.tsx`): 줄 = 과목(코어 → 일반 과목), 칸 = 어니스트 · 드림 · 콜링, 칸 안에는 그 반이 대상인 수업 이름 + 흐린 시간 · 횟수, 여러 반 대상 수업은 칸에 걸친 띠, 빈 칸에는 흐린 "+ 수업". 수업을 누르면 그 줄 아래 **수업 카드**(`components/LessonCard.tsx`): 수업 이름 · 대상 · 시간 · 횟수(자유 글, 시간표와 잇지 않음) · 수업 방식 · 교재(한 줄에서 시작해 더하는 목록, 줄마다 단계 이름은 선택 — 한 줄로 둘지 나눌지는 교사가 정함) · 평가 방법 · 통과 기준. 한 과목 안에 수업(갈래)이 여럿일 수 있다(`RoadmapDef.tracks`, `lib/roadmapSheet.ts`). 학습 진도 보고서는 원본 서식이라 예전 표 그대로(`bands={false}`). **주당 블록(시간 배분)은 로드맵에서 정하지 않는다** (사용자 결정: 과목 운영안·시간표의 일). 현행/제안은 머리 오른쪽, 덜 쓰는 일(채택·인쇄·보관함·처음 양식)은 "⋯" 메뉴. 인쇄 = A4 지도 1쪽 + 과목별 수업 카드. 커리큘럼은 아직 확정 전이라(2026-12-07) 레벨 이름 · 교재 내용을 전제로 한 기능은 만들지 않는다. 보고서 제목·과목 평가 기본 과목은 학습 진도 보고서 화면의 "보고서 설정"(`components/ReportSettings.tsx`).
- 커리큘럼 (`lib/curriculum.ts`, 학칙 제17조·제21조·별표 3): 과목 구분은 `lib/rules.ts` subjectKind(코어 `CORE_SUBJECTS`는 화면에서 바꾸지 않음), 코어 최소 블록 `CORE_MIN`(안). 로드맵마다 `stages`(열별 교재·방식·평가)·`blocks`(반별 쿼터 1–4 주당 블록, 저장된 값은 두되 로드맵 화면에서는 고치지 않음)·`inReport`(보고서에 넣는지, 기본 국어·영어·수학만). "현행" = `hub.roadmaps`(학습 진도 보고서 기준, 보고서에 적힌 교재·방식만 `CURRENT_STAGES`), "제안" = `hub.roadmapProposal`, 비교 보기 `components/RoadmapCompare.tsx`(단계 칸만). 시간 배분 검사 `components/CurriculumChecks.tsx`는 로드맵 화면에서 뺐다(옮길 곳 미정). 과목 운영안은 로드맵에서 불러오고 쿼터별 주당 블록은 운영안에서 정한다. 시간표 자동 생성의 "교과 로드맵 현행/제안" 조건은 아직 로드맵 `blocks`를 읽는다(`ClassPlan`).
- 키출판사 자기주도 교재안: 2026-12-07 보류(하윤), 화면 · 코드(`lib/curriculumPresets.ts`)에서 뺐다. 초안 문서 `docs/plan/curriculum-key-draft.md`만 남긴다. 제안이 비어 있으면 "현행 복사해서 시작" · "빈 지도에서 시작".
- 주간 계획 (`lib/studyPlan.ts`): 학생은 학생 화면 "계획"에서 과목별 할 일(`StudyPlan.items`: 과목 · 교재 · 분량 · done)을 적고 끝내면 체크(진도 체크, 바로 저장). 교재 목록은 `/api/me`가 교과 로드맵(현행)의 내 학년 열에서 보낸다. 교사는 학생 > 주간 계획(`/students/plans`)에서 주별 진도 · 돌아보기를 보고 피드백. 홈 할 일 "주간 계획 피드백".
- 자기 평가 · 면담 신청 (`lib/interviewRequest.ts`, `HubState.interviewRequests`): 학생 화면 "신청" 탭에서 쿼터 자기 평가(잘한 것 · 어려운 것 · 질문 · 추가 진단평가 신청, 쿼터마다 하나, 면담 전까지 고침) · 따로 면담 신청(기다리는 것 3개까지) · 증명서 신청. 교사는 면담 일지 화면 위 "학생이 보낸 자기 평가 · 면담 신청"에서 "면담 쓰기" → 면담 양식 위에 학생 글이 보이고, 저장하면 신청이 "면담 완료". 쿼터는 서버도 학사일정 기준(`setQuarterStarts`).
- 학부모 월간 일지 (`/students/monthly`, `lib/monthlyLog.ts`, `HubState.monthlyLogs`): 출결 · 상점/벌점 합계 · 독서 · 평가 · 주간 계획 · 다음 달 학사일정(검정고시 제외) · (회계 권한이면) 그 달 교육비로 초안 자동. 교사는 한마디만 쓰고 확인 → 복사 · 인쇄 → "발송 표시"(그때 글을 sentText로 보관). 비공개 기록 · 면담 내용은 절대 넣지 않는다(테스트). 홈: 매달 1~10일 "지난달 월간 일지 보내기". 카카오 알림톡 자동 발송은 기획 9장(후속).
- 재무 2단계 틀 (`lib/budget.ts`, 수납 화면 탭 "예산" · "결산"): 출금은 받는 분 규칙(손으로 한 번 고르면 기억) · 구입 완료 신청(금액 같고 7일 안)으로 자동 분류, 못 하면 거래 내역 "분류 필요". 예산(`hub.budgetLines`, 학년도 × 항목 · 고정/변동/특별)은 **틀만**: 지난 내역을 사용자가 올리면 분석해서 채운다(사용자 결정 2026-12-03). 월 결산 한 장(들어온 돈 · 나간 돈 · 잔액 · 확인할 것, 인쇄). 예산도 재무 모음(RLS `supabase/hub_phase1d.sql`). 지원사업 태그는 다음.
- 입학 (`/students/admission`, `lib/admission.ts`): 문의 → 상담 → 체험(체험입학) → 합격 → 입학 처리(학생 상세 창, `?admit=1`: 반 · 회계 권한이면 입학금 청구). 보류도 있다. `Student.admission`. 상태가 바뀌면 `Student.history`(학적 이력)에 자동으로 한 줄(`withHistory`, store.updateStudent), 학생 상세 학적에 보인다. 홈 할 일 "입학 문의 · 합격 처리".
- 정기 업무 (`/admin/routine`, `lib/recurring.ts`, `hub.duties` · `hub.documents`): 매주 · 매월 · 쿼터(3·6·9·12월) · 학기(6·12월) · 매년 일과 다음 기한("했음" = lastDone), 문서 · 계약 만료(보험 · 임대차 · 점검, 기본 30일 전 알림). 홈 할 일 "정기 업무" · "만료 다가오는 문서". 처음엔 예시 5개를 눌러 넣는다.
- 교육비 납입 증명서 (수납 → 청구 탭 아래, `lib/tuitionCert.ts`, `components/TuitionCert.tsx`): 학생 + 해(1–12월, 연말정산), 청구에 연결된 입금만 입금된 날 기준으로 합산, 학교 증명서 틀(직인 포함)로 인쇄. 증명서 번호는 쓰지 않는다.
- 지원사업 태그 (`BankTx.project`): 거래 내역 "지원사업" 칸(전에 쓴 이름 목록), 예산 탭 "지원사업별"(들어온 돈 · 쓴 돈 · 남은 돈, `projectSummary`). 정산 서류는 사람이 AI로.
- 창 바깥을 눌러 닫을 때 적어 둔 글이 있으면 묻는다 (`components/ui.tsx` backdropClose, 모든 `.modal-bg`). 입학 처리 창에서 반도 정한다. 교직원 증명서 신청은 마이페이지에서 바로.
- 교재 (`/subjects/books`, 메뉴 없이 교과 로드맵·과목 운영안에서 들어감, `app/api/books`): 교과·학년(레벨)별 교재, 학년도가 바뀌면 한 번 최신판 자동 확인과 구매 링크. `ALADIN_TTB_KEY` 또는 `KAKAO_REST_API_KEY`가 있어야 자동 확인 (Google Books 키 없이는 한도 초과가 잦음), 없으면 서점 검색 링크.
- 진단평가 (`/records/diagnosis`, `lib/diagnosis.ts`): 문해력·영어·수학. 정기(매년 1쿼터 첫 주, 전원) · 입학(입학 첫 주) · 추가(학생이 쿼터별 정기 면담에서 신청, 면담한 교사가 과목 교사와 시행 결정, 학기마다 1회까지, 레벨 이동은 다음 쿼터 첫 주) (제20조, 별표 7 제4호 초안). 회차별 문항지·결과 보관, 판정 레벨을 학생 레벨에 반영. 단원평가는 성적 입력.
- 대시보드 주기별 할 일 (`components/CadenceTodos.tsx`): 매일 출석 · 쿼터 정기 면담·성적·진도 보고서 · 학기 생기부·졸업 지표 점검. 전체 재학생 기준(담임 스위치가 꺼져 있는 동안).
- AI (`lib/ai.ts`, `app/api/ai/*`): OpenAI Responses API를 fetch로 호출 (SDK 없음). 생기부 초안·성적표 읽기·검정고시 사진 읽기. `OPENAI_API_KEY` 필요, 모델은 `OPENAI_MODEL` (기본 gpt-5). 학생 이름은 '학생'으로 바꾸고 비공개 기록은 보내지 않는다.
- 별지 원문 1–7은 읽기 전용 파일이었다. 별지 3은 0.9.7에서 쓰기 허용 후 교체.
- 연도별: 학사일정은 날짜로 학년도가 나뉘고(지난해 원본 이미지는 `public/calendar/연도.png`), 교과 로드맵·시간표는 보관함(`hub.archives`), 과목 운영안은 학년도 필드로 쌓인다.
- 재무(`/admin/finance`, `components/Finance.tsx`, 회계 권한만): 비용표(매월 · 쿼터 · 학기 · 한 번, 반별 금액, 기숙만) · 감면 → 학생별 청구 자동(`lib/finance.ts` generateInvoices, id `inv-학생-비용-YYYY-MM`) → 은행 거래내역 CSV(EUC-KR 자동) · XLSX 올리기(`lib/bankFile.ts`, 머리 줄 이름으로 열 찾기, 같은 파일 다시 올려도 겹치지 않음) → 입금자명 · 금액으로 자동 매칭, 못 맞춘 입금만 "확인할 입금"에서 학생을 고르면 입금자명 규칙(`matchRules`)으로 기억. 재무 모음은 RLS로 회계 권한자만(`supabase/hub_phase1c.sql`). 검사 `npm test`(node --test, `lib/*.test.ts`). 다음: 고정 지출 자동 분류 · 구입 신청 연결 · 예산 · 월 결산 · 교육비 납입 증명서.
- 회계(`/admin/accounting`): 신청(모두) → 확인 OK·반려 → 구입 완료 ✅ → 전표, 전체 장부·CSV는 회계 승인 권한. Slack #비품구입 신청 글 붙여넣기.
- 학칙 편집: `/hakchik/edit` → `content/hakchik.md`에 직접 쓴다 (개발 서버에서만, `.hakchik-history/`에 백업). 완성본 전이라 개정 이력 표는 지웠고 남기지 않는다 (사용자 요청).
- 학칙과 실제 운영이 다른 곳: `reference/README.md` 표. 학칙 원문은 사용자가 정한 뒤 고친다.
- 쿼터 경계 (`lib/rules.ts` quarterOf · quarterEnd): 학사일정의 "N쿼터 개학" 날짜로 나눈다(방학까지 그 쿼터, 제25조). 일정이 없는 해만 월 기준(1~3월 1쿼터). `lib/store.tsx`가 학사일정이 바뀔 때 setQuarterStarts로 넣는다.
- 기록 지우기 `removeRecord`: 그 벌점으로 자동 생긴 지도 사유(`data.fromRecord`)도 같이 지운다. 생활 기록 표의 "지우기", 출석에서 지각을 풀 때 묻는다.
- 오늘 날짜는 `today()`(`lib/rules.ts`, 한국 시간): 운영 모드는 항상 실제 날짜, 로컬 모드는 `NEXT_PUBLIC_DEMO_TODAY`가 있으면 그 날짜(Vercel 시안 배포용), 없으면 실제 날짜. 학년도 = 달력 해 `schoolYear()`. 준비 화면(시간표 · 당번표 · 로드맵 보관 · 과목 운영안)만 다음 쿼터 · 다음 해를 고른다. 쿼터 기한은 학사일정의 쿼터 기간(`quarterDeadline`), 수업 없는 날(토 · 일 · 학사일정 휴일 · 방학)은 `lib/weeks.ts` `isNoClassDay`.
- 디자인: `app/globals.css`의 "디자인 다듬기" 블록(모바일 블록 바로 앞)이 화면 공통 모양(Pretendard 글꼴, 카드 그림자·모서리 12px, 버튼·입력 높이, 흰 알약 세그먼트, 표, 사이드 메뉴)을 정한다. BI 색 값은 그대로라 고정 서식은 바뀌지 않고, 고정 서식은 Noto Sans KR 글꼴을 유지한다.
- 디자인 시스템 (Montage 기반): `app/tokens.css`(원티드 Montage 기초값 — 글자 크기·자간, 간격, 모서리, 회색 coolNeutral, 의미 색, 그림자 — 에 브랜드만 HILS deep, MIT 고지는 `THIRD_PARTY_NOTICES.md`) → `app/globals.css` → `app/system.css`(사이드 메뉴·버튼·입력·세그먼트·탭·배지·표·창 공통 모양) 순서로 읽는다 (`app/layout.tsx`). **튜닝은 `tokens.css` 맨 아래 "컴포넌트 토큰"에서만** (메뉴 글자 `--nav-font`, 버튼 높이 `--btn-h`, 화면 제목 `--page-title-font`, 구역 제목, 표, 배지 …): `system.css`는 숫자 대신 이 변수만 쓰므로 값 하나를 바꾸면 모든 화면에 한 번에 반영된다. 모든 화면은 `.page.flat`(카드 테두리·그림자 대신 가는 선과 글자 위계, 숫자 칸만 옅은 바탕). 새 화면도 `className="page flat"`. 목록 거르기는 `components/ui.tsx` 공통 부품: 상태는 밑줄 탭 `ListTabs`(0건은 흐리게), 반 등 좁히기는 `ClassFilter`/`FilterChips`, 묶음은 `FilterBar`(오른쪽 검색), 요약 수치는 `.summary-line` 글자 한 줄(버튼처럼 보이지 않게). **고르기 규칙 (사용자 피드백으로 정함)**: ① 기간·버전·대상(학년도, 쿼터, 회차, 학생)은 가로 토글이 아니라 펼침 목록 `Select`/`YearSelect`. ② 같은 목록을 좁히기(반, 종류, 과목)는 칩 `FilterChips`/`ClassFilter`. ③ 다른 내용으로 넘어가기(상태별 목록, 학교급, 보기)는 밑줄 탭 `ListTabs`/`.tabs`(문서 안은 `.tabs.sm`), 탭은 왼쪽 위에 두고 오른쪽 끝에 두지 않는다. ④ 세그먼트 `.seg`는 2~3개 값의 설정·모드(현행/제안, 상점/벌점, 작성중/검토/확정, 행마다 출결)에만, 한 줄에 두 개를 나란히 두지 않는다. ⑤ 양식 안에서 4개 이상 값은 입력 칸 `<select>`. ⑥ 수치 요약은 `CountStrip`·`.summary-line` 글자로, 버튼처럼 보이는 알약으로 만들지 않는다. 상태 색은 `tokens.css` `--tone-*` 네 가지뿐(ok 출석·충족 / caution 지각·조퇴·외출·진행 / danger 결석·미충족 / neutral 미기록), 수 요약은 `CountStrip`(점 + 숫자, 0이면 색 없음). 고정 서식(시간표·당번표 포스터 `.poster`·`.tt-card`·`.duty-sheet`, 학습 진도 보고서 `.rs`, A4 `.paper`·`.re-paper`, 별지 `.form-doc`, 학사일정 포스터)은 `system.css`의 FIXED 목록으로 빠져 모양이 그대로다.
- **레이아웃 통일 (2026-12-02 자동 검수 3회)**: 규칙은 `DESIGN.md` 0.5장 (한 시작선: 메뉴 24 · 본문 280/32/20, 구역은 선 없이 여백 `--section-gap` 48/40/32, 버튼 52·40·32, 칩 32, 배지 22, 표 머리 40·줄 52·첫·끝 칸 안쪽 0). 데스크톱 메뉴 = 상단 탭(묶음) + 왼쪽 메뉴(그 묶음의 세부 메뉴만, `components/Shell.tsx` topnav · nav-sub), 홈은 로고. 선택 = deep(탭 밑줄 · 칩 바탕 · 메뉴 옅은 바탕 + 굵게). 서랍(≤1000)은 전체 메뉴. 보조 버튼은 테두리 없는 회색, 주요(deep) 버튼은 화면에 하나. 숫자 요약은 상자 없이 글자. 대시보드 = 요약 한 줄 → 지금 처리할 일 + 학사일정 → 주기별 할 일. 휴대폰(≤760)은 교직원도 아래 탭(홈·학생·출석·일정·더보기). 학생 화면(`components/StudentHome.tsx`)은 교직원과 같은 웹 틀(학생은 휴대폰이 없다): 사이드 홈·계획·기록·성장, 휴대폰만 아래 탭. 휴대폰 "홈 화면에 추가"(PWA, `public/manifest.webmanifest`, `public/icons/`). 검수 스크립트는 세션 임시 폴더에만 있다.
- 모바일·태블릿: `app/globals.css` 맨 끝 "모바일·태블릿" 블록(`@media screen`, 인쇄 모양은 그대로). ≤1000px 위쪽 막대 + 왼쪽 서랍 메뉴(`components/Shell.tsx`), ≤760px 두 칸 배치 → 한 칸·표와 로드맵·시간표는 카드 안에서 옆으로·항목-값 A4 표는 한 줄에 하나·입력 글자 16px(iOS 확대 방지), ≤480px 여백 축소. 새 화면도 이 규칙을 따르면 따로 손볼 필요가 없다.
- **Supabase 이관 원본**: 사용자의 Chrome `localhost:3000`에 쌓인 기록(localStorage `hils-hub-demo-v2`·`hils-hub-auth-v1`, IndexedDB `hils-hub-files`)이 이관 원본이다(보존, 운영 데이터는 Supabase). Vercel 주소의 저장소는 따로라 비어 있다. 사이드 메뉴 "데이터 내보내기"(`lib/exportData.ts`, 형식 `hils-hub-export` v1: 학교 데이터 전체 + 계정(비밀번호 해시 제외) + 파일 base64)를 이관 원본으로 쓰고, 저장 키를 바꾸거나 저장된 데이터를 지우는 변경은 하지 않는다. 이관은 2026-12-02에 끝났다(위 "운영 모드" 절). 계정은 관리자가 아이디 + 첫 비밀번호로 만든다.
- `npm run typecheck` 통과. 빌드 시 타입 검사는 켰고 린트는 eslint 설정 전까지 끈 상태.

## 다음 작업 후보

1. 쿼터 성장 보고서(별지 3) 자동 생성, 졸업 심사(별지 5) 화면
2. 학생 상세에서 검정고시 응시 여부
3. 월간 일지 이메일 발송, 전표 사진 업로드
4. Vercel 배포
