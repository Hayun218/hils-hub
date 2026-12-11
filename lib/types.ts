// HILS Hub 데이터 모델. Supabase 테이블(supabase/schema.sql)과 1:1로 맞춘다.

export type SchoolLevel = '초등' | '중고등';
export type StudentStatus = '문의' | '체험입학' | '재학' | '졸업' | '퇴교';

/** 입학 진행 (기획 2장 입학 파이프라인): 문의 → 상담 → 체험 → 합격 → (입학 처리 = 재학). 보류는 연락이 끊기거나 다음으로 미룬 문의 */
export type AdmissionStage = '문의' | '상담' | '체험' | '합격' | '보류' | '불합격'; // 불합격 = 합격 여부의 결과(오더 AA 2026-12-08), status는 문의로
/** 입학 상담 일지 (제28조 제1항 제2호 학생·학부모 면담, 오더 AA): 양식 없이 간략히. 재학생 면담 일지(별지 8)와 따로, 비공개 아님. 한 학생에 여러 번 */
export interface AdmissionConsult {
  id: string;
  date: string;
  time?: string; // HH:MM
  by: string; // 상담자 교직원 id (기본 학교장)
  attendees: string[]; // 학생 · 어머니 · 아버지 · 그 밖
  traits?: string; // 학생 특이 사항
  attitude?: string; // 태도
  family?: string; // 가정 · 학부모 (지원 동기 · 요청)
}
export interface Admission { stage: AdmissionStage; inquiredAt: string; consultAt?: string; trialFrom?: string; trialTo?: string /* 체험 끝 (시작 + 3주, 오더 AE) */; decidedAt?: string; source?: string; note?: string; consults?: AdmissionConsult[] }
/** 학적 이력 한 줄: 상태가 바뀔 때마다 자동으로 남는다 (입학 · 졸업 · 퇴교 …) */
export interface StatusEvent { date: string; status: StudentStatus; note?: string }

export interface Student {
  id: string;
  name: string;
  birthYear: number;
  schoolLevel: SchoolLevel;
  boarding: boolean; // 기숙 여부
  commuteReason?: { reason: string; fileId?: string; fileName?: string; at: string; by: string }; // 중등 이상(드림 · 콜링) 통학 사유 (B-05, 기숙으로 바꿔도 지우지 않음)
  status: StudentStatus;
  homeroom: string; // 예전 담임 교사 id. 담임 제도는 없앴다(오더 Z, 2026-12-08) — 저장 값만 남기고 읽지 않는다. 학생별 면담 교사를 나누게 되면 되살릴 수 있다
  enLevel?: string; // EN-E · EN-MH · EN-B · EN-A
  mathLevel?: string; // M-A · M-B · M-C · 초등
  admittedAt?: string; // 정식 입학일
  guardian: string;
  guardianPhone: string;
  // 안전 정보 (기획 2장 · 7번): 교직원만 본다. 학부모 일지 · 학생 화면에는 보내지 않는다
  emergencyContact?: string; // 비상 연락 (보호자 말고 한 명 더: 이름 · 관계 · 번호)
  allergy?: string; // 알레르기 (음식 · 약)
  medication?: string; // 복용 약 · 건강 메모
  consent: boolean; // 학생 기록 수집·이용 동의 (제28조 제4항)
  devicesSubmitted: boolean; // 전자기기 제출 (제31조 제2항)
  gedThisQuarter?: boolean; // 이번 쿼터 검정고시 응시 (제24조 제3항: 개별 시간표)
  gender?: Gender; // 당번표 성비 맞추기
  classGroup?: string; // 반: 어니스트반(초등) · 드림반(중등) · 콜링반(고등)
  dutyExempt?: boolean; // 당번표에서 제외
  leaveType?: LeaveType; // 퇴교 구분 (제34조)
  statusDate?: string; // 상태가 바뀐 날 (퇴교일·졸업일 등)
  statusReason?: string; // 퇴교·졸업 등 상태 사유
  note?: string; // 비고
  gedLevels?: GedLevel[]; // 검정고시 응시 대상 (초졸·중졸·고졸)
  archiveUrl?: string; // 재학이 아닐 때 기록 묶음(ZIP)을 올린 드라이브 링크
  archivedAt?: string;
  admission?: Admission; // 입학 진행 (재학 전)
  history?: StatusEvent[]; // 학적 이력
  personalTimetable?: '편집 중' | '고정'; // 개인 시간표 상태 (제24조 제3항 개별 시간표 등)
}

export type GedLevel = '초졸' | '중졸' | '고졸';
export type GedStatus = '응시 예정' | '합격' | '불합격' | '일부 과목 합격';
// ───────── 교재 (교과 로드맵의 교과·학년과 연결, 매년 최신판·구매 링크 확인) ─────────
export type TextbookUse = '주교재' | '부교재' | '필독서' | '검정고시' | '참고';
export interface BookEdition { title: string; author: string; publisher: string; date: string; isbn: string; link: string; price?: string; cover?: string; source: string }
export interface Textbook {
  id: string;
  subject: string; // 교과 (교과 로드맵의 교과 이름)
  target: string; // 대상: 학년·레벨 (예: 중1–중2, EN-B)
  use: TextbookUse;
  title: string; // 교재 이름 (검색어)
  author?: string;
  publisher?: string;
  isbn?: string;
  date?: string; // 지금 쓰는 판의 발행일
  link?: string; // 구매 링크
  price?: string;
  cover?: string;
  note?: string; // 활용 방법·순서
  checkedYear?: number; // 최신판을 확인한 학년도 (매년 한 번 자동 확인)
  checkedAt?: string;
  newer?: BookEdition; // 더 새 판이 있으면 (교사가 확인 후 바꾼다)
}

// ───────── 진단평가 (제20조, 제25조 제2항, 별표 7 제4호) ─────────
export type DiagSubject = '문해력' | '영어' | '수학';
export type DiagRound = '정기' | '추가' | '입학'; // 정기: 매년 1쿼터 첫 주 · 추가: 학생 신청 + 담임 결정, 학기마다 1회까지 · 입학: 입학 첫 주
export interface DiagResult {
  scores: Record<string, string>; // 영역 → 점수 (또는 묶음 정답 수)
  level: string; // 판정 (영어·수학 레벨, 문해력 4단계)
  gaps?: string; // 빈 단원·보충할 곳
  note?: string;
  applied?: boolean; // 학생 레벨에 반영함
}
export interface DiagnosticExam {
  id: string;
  subject: DiagSubject;
  round: DiagRound;
  date: string;
  title: string;
  place: string;
  teacher: string; // 담당 교사 id
  form: '가형' | '나형'; // 학기마다 다른 문항 (별표 7 제4호 ③)
  sections: string[]; // 평가 영역
  files: { id: string; name: string }[]; // 문항지·정답 (lib/fileStore.ts → 운영: Supabase Storage)
  students: string[];
  results: Record<string, DiagResult>; // studentId → 결과
  note?: string;
}

/** 검정고시 실제 응시 기록과 성적표 (모의 진단평가는 GradeSheet) */
export interface GedExam {
  id: string;
  studentId: string;
  level: GedLevel;
  round: string; // 예: 2027년 제1회
  date: string;
  status: GedStatus;
  scores: Record<string, string>; // 과목 → 점수
  electives?: string; // 선택 과목 이름
  reportUrl?: string; // 성적표 드라이브 링크
  reportFileId?: string; // 성적표 파일 (lib/fileStore.ts IndexedDB → 운영: Supabase Storage)
  reportFileName?: string;
  reportFile?: { name: string; type: string; dataUrl: string }; // 예전 버전: 작은 파일을 데이터로 저장
  note?: string;
}

/** 제34조 제1항: 자퇴 = 보호자 신청(제1호), 퇴학 = 학교장 결정(제2호). 전학은 학칙에 없는 운영 구분 */
export type LeaveType = '자퇴' | '퇴학' | '전학';

export type Gender = '남' | '여';

export type StaffRole = '학교장' | '목사' | '교사' | '행정';
export interface Teacher {
  id: string;
  name: string;
  subjects: string[];
  areas: string[]; // 운영 영역 (제35조 제3항): 교육과정 · 생활교육 · 행정·대외협력, (정)/(부)
  role?: StaffRole;
  homeroomFor?: '초등' | '중고등'; // 예전 담임 구분. 담임 제도는 없앴다(오더 Z, 2026-12-08) — 저장 값만 남기고 읽지 않는다
  leaving?: boolean; // 다음 학년도 이직 예정 (예전 표시, employStatus '이직 예정'과 같은 뜻으로 읽는다)
  strengths?: string[]; // Gallup 강점 TOP 5 (역할 배치 참고)
  note?: string;
  // 인사 (재직증명서 자동 발행)
  employStatus?: EmployStatus; // 없으면 재직
  hireDate?: string; // 입사일 YYYY-MM-DD
  leaveDate?: string; // 퇴직(예정)일: 퇴직이면 퇴직일, 이직 예정이면 예정일(없으면 미정)
  position?: string; // 직위 (재직증명서에 적는 이름, 예: 교사·교장·교목·행정실장). 없으면 역할
  birthDate?: string; // 생년월일 (재직증명서)
  address?: string; // 주소 (재직증명서)
  duties?: string; // 담당 업무 (재직·경력증명서)
}
export type EmployStatus = '재직' | '휴직' | '이직 예정' | '퇴직'; // 이직 예정: 지금은 재직처럼, leaveDate가 지나면 퇴직 취급(lib/staff.ts effectiveStatus)
/** 학교 정보 (재직증명서 등 학교 이름으로 내는 문서) */
export interface SchoolInfo {
  name: string; // 기관명 (예: 대안교육기관 HILS)
  address: string; phone: string; principal: string;
  registration?: string; // 등록번호
  history?: string; // 연혁 (증명서 아래 기관 정보)
  sealFileId?: string; // 직인 이미지 (파일 저장소, 저장소에는 올리지 않는다)
  certIssuedBefore?: Record<string, number>; // 연도 → 이 시스템 전에 그해 이미 낸 마지막 번호 (예: { '2026': 3 } → 다음은 0004)
  fiscalStartMonth?: number; // 회계 연도 시작 달 1–12 (없으면 1월 = 달력 해, 결정 대기라 화면 칸 없음)
  paymentNotice?: string; // 납부 안내 문구(계좌 · 예금주), 학부모 안내문 끝에 붙는다. 실제 계좌는 화면에서만 넣는다
}
/** 증명서 종류: 교직원(재직·경력), 학생(재학·졸업·수료·성적) */
export type CertKind = '재직증명서' | '경력증명서' | '재학증명서' | '졸업예정증명서' | '졸업증명서' | '수료증명서' | '성적증명서';
/** 증명서 발급 대장 (번호 HILS-연도-0001) */
export interface CertificateIssue { id: string; no: string; kind: CertKind; teacherId?: string; studentId?: string; purpose: string; submitTo?: string; year?: number; /** 졸업예정증명서의 졸업 예정일 (YYYY-MM-DD, 발급할 때 넣음) */ expectedGradDate?: string; issuedAt: string; issuedBy?: string; requestId?: string }
/** 교육비 납입 증명서 발급 기록 (재무, 회계 권한만, B-64): 기간 'YYYY-MM' ~ 'YYYY-MM', 발급 때 합계 · 건수 */
export interface TuitionCertIssue { id: string; studentId: string; from: string; to: string; total: number; count: number; payer?: string; issuedAt: string; issuedBy: string }
/** 증명서 신청: 교직원·학생 본인이 신청 → 관리자가 발급 또는 반려 */
export interface CertRequest { id: string; kind: CertKind; teacherId?: string; studentId?: string; purpose: string; submitTo?: string; year?: number; requestedBy: string; requestedAt: string; status: '신청' | '발급' | '반려'; certificateId?: string; certNo?: string; note?: string; decidedBy?: string; decidedAt?: string } // 오더 C: 학생 신청은 교직원 누구나 승인(발급) · 반려(사유 필수), 누가 언제 정했는지

export type RecordType =
  | 'diagnosis' // 진단 (별지 2)
  | 'level' // 레벨 변경
  | 'reading' // 독서 기록
  | 'merit' // 상점 (별표 8)
  | 'demerit' // 벌점 (별표 8)
  | 'incident' // 지도 사유 (별지 4)
  | 'interview'; // 면담 일지 (별지 8)

/** 면담 종류 (오더 I 2026-12-07): 정기 · 신청 · 지도. 예전 '학습'은 저장 값에만 남고 읽을 때 신청 + 주제 교과(lib/interviewKind.ts) */
export type InterviewKind = '정기' | '신청' | '지도';
/** 면담 주제 (여러 개, data.topics = "교과,생활"): 지도 면담에는 없다 */
export type InterviewTopic = '교과' | '생활' | '진로';
export type IncidentReason = '제32조 행동' | '전자기기' | '벌점 누적' | '기타';

export interface StudentRecord {
  id: string;
  studentId: string;
  type: RecordType;
  date: string; // YYYY-MM-DD
  title: string;
  author: string; // 교사 id
  private: boolean; // 비공개 기록 (제38조 제2항): 학부모 일지에 넣지 않는다
  data: Record<string, string | number | boolean>;
}

/** 비품 구입: 신청 → 확인(OK, 회계 관리자) → 구입 완료(✅) → 전표 등록. 반려 가능 (Slack #비품구입 절차를 옮김) */
export type PurchaseStatus = '신청' | '승인' | '반려' | '구매완료' | '전표등록';

export interface PurchaseRequest {
  id: string;
  date: string; // 신청일
  item: string; // 신청 물품
  quantity?: string; // 수량 (예: 3set, 1 set = 4개)
  amount: number; // 예상 금액 (범위면 큰 값)
  amountMin?: number; // 예상 금액 범위의 작은 값
  vendor?: string; // 구입처
  category: string; // 예산 항목
  reason: string; // 구입 목적
  requester: string; // Teacher.id
  status: PurchaseStatus;
  decidedBy?: string;
  decidedAt?: string;
  rejectReason?: string;
  purchasedBy?: string; // 구입한 교직원
  purchasedAt?: string;
  actualAmount?: number; // 실제 금액
  purchaseNote?: string; // 대체 구입 등 (예: 1.0이 없어서 다른 제품)
  voucher?: {
    no: string;
    date: string;
    method: '법인카드' | '계좌이체' | '현금';
    vendor: string;
    amount: number;
  };
}

// ───────── 재무: 비용표 → 청구 → 은행 거래 매칭 (docs/plan/system-spec.md 4장, 회계 권한만) ─────────

export type FeeCycle = '한 번' | '매월' | '쿼터' | '학기';
/** 비용표 한 줄: 등록금 · 입학금 · 기숙비 등. 반마다 금액이 다르면 classAmounts */
export interface FeeItem {
  id: string;
  name: string;
  amount: number; // 원
  cycle: FeeCycle; // 매월 = 매달, 쿼터 = 3·6·9·12월, 학기 = 3·9월, 한 번 = 입학 때 손으로
  dueDay: number; // 그달 납부 기한 (일)
  classAmounts?: Record<string, number>; // 반 이름 → 금액
  studentAmounts?: { studentId: string; amount: number; from: string; reason: string; by: string; at: string }[]; // 학생별 금액 조정 (from = 시작 달 YYYY-MM, 반별 · 기본 금액 대신, 감면은 그 위에)
  boardingOnly?: boolean; // 기숙 학생만 (기숙비)
  entrySeason?: '시즌' | '시즌 밖'; // '한 번' 항목의 입학 시기 (없으면 구분 없음, lib/finance.ts entrySeason)
  active: boolean;
  activeFrom?: string; // 사용을 켠 달 YYYY-MM (자동 청구는 이 달부터, 없으면 예전 규칙)
}
/** 감면: 형제 · 장학 등. feeId가 없으면 모든 비용에 */
export interface Discount { id: string; studentId: string; feeId?: string; percent?: number; amount?: number; from: string; to?: string; reason: string }
export type InvoiceStatus = '청구' | '일부' | '납부' | '면제' | '취소';
/** 학생별 청구 한 건 (비용 × 기간) */
export interface Invoice {
  id: string; // inv-학생-비용-기간
  studentId: string;
  feeId: string;
  feeName: string;
  period: string; // 2027-03 (한 번 청구는 청구한 달)
  amount: number;
  paid: number;
  due: string; // YYYY-MM-DD
  status: InvoiceStatus;
  txIds: string[]; // 연결된 은행 거래
  note?: string;
  notices?: { at: string; by: string; channel: '복사' }[]; // 학부모 납부 안내를 보낸 기록 (가정의 그달 청구마다 한 줄, 알림톡은 후속 카드에서 channel 추가)
}
/** 은행 거래 한 줄 (거래내역 파일 올리기). id는 내용으로 만든 값이라 같은 파일을 두 번 올려도 겹치지 않는다 */
export interface BankTx {
  id: string;
  account: string; // 계좌 이름 (예: 운영 계좌)
  date: string; // YYYY-MM-DD
  time?: string; // 거래 시각 HH:MM(:SS), 파일에 있을 때만 (같은 입금 판정)
  inAmount: number;
  outAmount: number;
  memo: string; // 적요 · 입금자명 · 받는 분
  balance?: number;
  category?: string; // 예산 항목 (출금)
  link?: { kind: 'invoice' | 'purchase' | 'other'; ids: string[] };
  project?: string; // 지원사업 이름 (지원사업별로 모아 정산)
  confirmedBy?: string; // 'auto' 또는 교직원 이름
  uploadedAt: string;
}
/** 예산 한 줄 (학년도 × 항목). 값은 지난 내역을 분석해 채운다 (재무 2단계 틀) */
/** 정기 업무 (기획 7장 7번): 주기마다 돌아오는 일. dueDay = 매주면 요일(1 월 … 7 일), 매월 · 쿼터 · 학기면 그 달의 날짜, 매년은 dueMonthDay(MM-DD) */
export type Cadence = '매주' | '매월' | '쿼터' | '학기' | '매년';
export interface RecurringTask { id: string; title: string; cadence: Cadence; dueDay?: number; dueMonthDay?: string; owner?: string; lastDone?: string; href?: string; note?: string }
/** 문서 · 계약 만료 알림: 만료일 remindDays일 전부터 홈에 뜬다 (기본 30일) */
export interface SchoolDocument { id: string; title: string; kind: '보험' | '계약' | '점검' | '인허가' | '기타'; expiresAt: string; remindDays?: number; owner?: string; url?: string; note?: string }
export interface BudgetLine { id: string; year: number; category: string; kind: '고정' | '변동' | '특별'; amount: number; note?: string }
/** 매칭 규칙: memo에 pattern이 들어 있으면 그 학생(입금) 또는 항목(출금). 손으로 한 번 고르면 생긴다 */
export interface MatchRule { id: string; pattern: string; studentId?: string; category?: string }

// ───────── 교직원 계정 (시안: localStorage, 운영: Supabase auth.users + staff) ─────────

export type AccountStatus = '대기' | '승인' | '거절';
export type Permission = 'admin' | 'accounts' | 'certificates' | 'hakchik' | 'students' | 'private' | 'accounting' | 'schedule';
/** 교직원 역할 (B-05, 하윤 2026-12-09): 고르면 기본 권한이 채워지고 관리자가 칸별로 바꾼다. 관리자(admin)는 역할과 따로 */
export const STAFF_ROLES = ['관리자', '학교장', '교사', '파트 교사', '보조 직원'] as const; // 관리자 = 관리자 표시(admin, 모든 권한), 관리자만 줄 수 있다
export type StaffAccountRole = typeof STAFF_ROLES[number]; // 계정 역할 (Teacher.role의 StaffRole = 인사 직위와 다름)

export interface Account {
  id: string;
  email: string;
  name: string;
  status: AccountStatus; // 가입 → 관리자 승인 후 사용
  permissions: Permission[];
  teacherId?: string; // 연결된 교사 (Teacher.id)
  staffRole?: StaffAccountRole; // 교직원 역할 (비어 있으면 역할 미정, 학생 계정은 없음)
  createdAt: string;
  approvedBy?: string; // Account.id
  salt: string; // 시안 전용: 비밀번호 해시. 운영에서는 Supabase Auth가 맡는다
  hash: string;
  // 운영(Supabase profiles, supabase/hub_phase1.sql)
  role?: 'staff' | 'student'; // 학생 계정은 본인 대시보드만 본다
  studentId?: string; // 학생 계정과 연결된 Student.id
  mustChangePassword?: boolean; // 관리자가 만든 첫 비밀번호는 첫 로그인 때 바꾼다
}

// ───────── 학습 진도 보고서 (학부모 전달용, reference/private/2025-1학기-3월-학습진도보고서-원본.docx) ─────────

export type RoadmapState = '진행중' | '이수완료' | '면제';

/** 로드맵 양식 (학교 공통). 고치면 모든 학생 보고서에 함께 적용된다. r: 행 범위, c: 열 범위 (0부터, 끝 포함) */
export interface RoadmapItem { id: string; label: string; r: [number, number]; c: [number, number] }
/** 단계(로드맵 열: 학년 또는 레벨)별 교재·수업 방식·평가 (제21조 제1항). 빈 칸은 "미정" */
export interface StageInfo { books: string; method: string; evaluation: string; pass?: string } // pass: 통과 기준 (다음 단계로 가는 조건, 오더 R)
/** 수업 갈래의 단계 줄 (오더 R 보강): 이름은 학년(중1) 또는 레벨. 비어 있는 방식 · 평가 · 통과 기준은 갈래 줄 값을 쓴다 */
export interface StageRow extends Required<StageInfo> { name: string }
export type TrackTarget = '전체' | '어니스트반' | '드림반' | '콜링반';
/** 한 과목 안의 수업 갈래 (오더 R 보강, 하윤 2026-12-07): 예) 레벨별 진도 수업 · 공통 책 토론. levels가 있으면 레벨별로 나눈 갈래 */
export interface Track extends Required<StageInfo> { id: string; name: string; target: TrackTarget[]; levels?: StageRow[]; time?: string } // time: 시간 · 횟수 자유 글(예: 매일 50분). 시간표 · 주당 블록과 잇지 않는다
export type ClassGroupName = '어니스트반' | '드림반' | '콜링반';
/** 학교급 과정 안내 (교과 로드맵의 초등·중등·고등 탭): 이 과정의 목표, 학습 방법, 수업 운영, 평가 */
export interface RoadmapGuide { goal: string; method: string; operation: string; evaluation: string }
export interface RoadmapDef {
  id: string;
  subject: string;
  title: string;
  level: '전체' | '초등' | '중고등'; // 새 보고서에 기본으로 넣는 대상
  cols: string[];
  rowLabels: { label: string; r: [number, number] }[];
  rows: number;
  items: RoadmapItem[];
  guides?: Partial<Record<'초등' | '중등' | '고등', RoadmapGuide>>; // 학교급 과정 안내
  stages?: Record<string, StageInfo>; // 열 이름 → 단계별 교재·수업 방식·평가 (·통과 기준)
  tracks?: Track[]; // 과목 한 장의 수업 갈래 (없으면 stages를 학교급마다 갈래 하나로 보여 줌, 처음 고칠 때 생김 · lib/roadmapSheet.ts)
  blocks?: Partial<Record<ClassGroupName, (number | null)[]>>; // 반 → 쿼터 1–4 주당 블록 (null·없음 = 미정)
  inReport?: boolean; // 학습 진도 보고서에 넣는지 (기본: 국어·영어·수학만, 원본 서식)
}
export interface ReportTemplate {
  title: string; // 보고서 제목
  elemSubjects: string[]; // 초등 과목 평가 기본 과목
  secSubjects: string[]; // 중고등 과목 평가 기본 과목
}
export interface RoadmapCell { state: RoadmapState; date?: string } // date: 이수 완료일
/** 학생별 로드맵 진도: itemId → 상태 (lib/roadmaps.ts). 달이 바뀌어도 이어진다 */
export type RoadmapProgress = Record<string, RoadmapCell>;

export type ReportStatus = '작성중' | '검토완료' | '발송';
export interface ProgressReport {
  id: string;
  studentId: string;
  period: string; // 'YYYY-Qn' 쿼터 (제29조). 예전 기록은 'YYYY-MM'
  date: string; // 보고서 날짜
  sections: { grades: boolean; career: boolean; life?: boolean }; // life: 상점·벌점 합계 (제31조 제6항)
  roadmapsOff: string[]; // 이 보고서에서 뺀 로드맵 id
  comments: { subject: string; text: string }[]; // 과목 평가
  career: string; // 진로·입시 (고등)
  status: ReportStatus;
  snapshot?: RoadmapProgress; // 발송 시점의 로드맵 (지난 보고서가 바뀌지 않게)
  updatedAt: string;
}

// ───────── 과목 운영안 (별지 6, 제21조): 실라버스 + 주차별 계획 ─────────

export interface SyllabusWeek { topic: string; task: string; note?: string } // note: 학사일정 칸에 직접 적은 내용
export interface SyllabusPlan {
  id: string;
  subject: string;
  target: string; // 대상: 반·레벨 (예: 콜링반, EN-B)
  year: number;
  teacher: string; // Teacher.id
  status: '작성중' | '검토' | '승인'; // 제21조 제2항: 교육과정 담당 검토 → 학교장 승인
  goal: string; // 졸업 시점의 목표 (별표 2)
  profile: string; // 연결되는 졸업생 상 (별표 1)
  levels: string; // 레벨 정의 (별표 7)
  method: string; // 수업 방식
  textbooks: string;
  readings: string; // 필독서·독서와의 연결
  evaluation: { diagnosis: string; formative: string; final: string };
  blocks: Record<number, number>; // 쿼터 → 주당 블록 (별표 4)
  focus: Record<number, string>; // 쿼터 → 중점 내용
  weekly: Record<string, SyllabusWeek>; // 'q-주차' → 계획
  notes: string; // 운영상 필요 사항
  updatedAt: string;
}

// ───────── 졸업 과제 제출·졸업 요건 (제16조, 별표 2) ─────────

export type SubmissionKind = '독서록' | '독서 보고서' | '포트폴리오' | '발표' | '실적' | '진로 탐색 보고서' | '진로 계획서' | '말씀·기도 노트' | '프로젝트 결과물' | '기타';
/** 발표 종류 (별표 2): 초등 3분 발표·진로 발표, 중등 영어 발표, 고등 포트폴리오 발표(제30조), 쿼터 프로젝트 발표 */
export type PresentType = '포트폴리오 발표' | '3분 발표' | '영어 발표' | '프로젝트 발표' | '진로 발표' | '기타 발표';
export interface Submission {
  id: string;
  studentId: string;
  kind: SubmissionKind;
  title: string; // 독서록이면 책 제목
  author?: string; // 독서록: 지은이
  date: string;
  fileId?: string; // lib/fileStore.ts (IndexedDB) → 운영: Supabase Storage
  fileName?: string;
  url?: string; // 드라이브 링크
  note?: string;
  content?: Record<string, string>; // 웹에서 쓴 독서록 (lib/readingLog.ts 칸)
  presentType?: PresentType; // 발표: 종류 (졸업 지표 자동 반영에 씀)
  by?: 'student' | 'teacher'; // 올린 사람 (학생 계정이 올린 자료는 student)
  chapters?: ReadingChapter[]; // 독서록 챕터별 기록 (늘어나는 줄, lib/readingLog.ts CHAPTER_FIELDS, B-61)
  totalChapters?: number; // 독서록: 책의 전체 챕터 수 (선택, 「3 / 12장」)
  doneAt?: string; // 독서록: 학생이 완료 표시한 날 YYYY-MM-DD
  feedback?: string; // 독서록 교사 피드백 (학생은 못 씀, lib/studentWrite.ts가 이전 값으로 덮음)
  feedbackBy?: string; // 피드백한 교사 id
  feedbackAt?: string; // 피드백한 날 YYYY-MM-DD
  lang?: '국문' | '영문'; // 독서록 언어 (비우면 제목으로 판정, B-63 lib/commonGoal bookLang)
}
/** 쿼터 공통 목표 한 줄 (B-63): 학교가 쿼터마다 정하는 필수 지표. lang이 있으면 그 언어의 읽기 완료 독서록 수로 자동 집계, classes가 비면 전체 반 */
export interface CommonGoal { id: string; name: string; lang?: '국문' | '영문'; target: number; classes?: ClassGroupName[] }
/** 쿼터 공통 목표 한 벌: period 'YYYY-Qn'. 그 쿼터 이후는 다음 벌이 생길 때까지 이 값이 이어진다 */
export interface CommonGoalSet { period: string; items: CommonGoal[]; by?: string; at?: string }
/** 독서록 챕터 한 덩어리: 챕터(「1장. 챕터 제목」 꼴, 챕터 하나 = 덩어리 하나) · 읽은 날 · 기록(읽은 내용과 생각을 통으로, 줄바꿈 그대로) */
export interface ReadingChapter { id: string; name: string; date: string; text: string }

// ───────── 학생 계정: 자기주도 학습 · 진로 설계 (학생이 쓰고 담임이 피드백) ─────────
/** 한 주 자기주도 학습 계획: 월요일에 목표, 금요일에 돌아보기, 담임 피드백 */
/** 주간 계획 한 줄: 과목 · 교재 · 분량, 학생이 끝내면 done (진도 체크) */
export interface PlanItem { id: string; subject: string; book: string; amount: string; done: boolean; added?: boolean } // added: 작성 기간이 끝난 뒤 학생이 더한 할 일 (B-61, lib/studyPlan mergeStudentPlan)
export interface StudyPlan {
  id: string;
  studentId: string;
  week: string; // 그 주 월요일 YYYY-MM-DD
  items?: PlanItem[]; // 이번 주 할 일 (과목별 분량) — 진도 체크의 단위 (2026-12-03)
  goals: string; // 메모: 이번 주 목표 · 방법 (예전 계획은 여기에만 있다)
  reading: string; // 이번 주 읽을 책·분량
  reflection: string; // 돌아보기: 지킨 것·못 지킨 것·다음 주
  feedback?: string; // 담임 피드백
  feedbackBy?: string;
  reopenUntil?: string; // 교사가 다시 연 마지막 날 YYYY-MM-DD (그날 끝까지 학생이 다시 고침, B-61)
  updatedAt: string;
}
/** 쿼터 KPI (묶음 K, spec docs/superpowers/specs/2026-12-05-quarter-kpi-design.md · 규칙 lib/quarterKpi.ts).
 *  학생이 쿼터마다 1~5개(KPI_MAX, 구분은 겹쳐도 됨)를 쓰고 교사가 승인 · 발표 평가한다. 비공개 기록이 아니다 */
export type KpiKind = '학업 결과' | '학업 과정' | '성장·진로';
export type KpiStatus = '작성 중' | '검토 대기' | '돌려받음' | '승인' | '마감 제출' | '확정'; // 저장 값
export type ShownStatus = KpiStatus | '미작성' | '작성 안 함'; // 화면용 계산 값, 저장하지 않음
export interface KpiItem {
  id: string; kind: KpiKind;
  name: string; measure: string; unit: string;
  start: number | null; target: number | null; // 빈 칸 = null(쓰는 중 · 초안). 제출 · 승인에는 둘 다 숫자여야 한다. target < start면 감소형
  log: Record<string, number>;            // 주(월요일 YYYY-MM-DD) → 그 주의 "지금까지" 값
  fromCareerGoal?: string;
}
export interface QuarterKpi {
  id: string;                             // `kpi-${studentId}-${period}`
  studentId: string;
  period: string;                         // 'YYYY-Qn', 서버가 정한다
  status: KpiStatus;
  items: KpiItem[];
  returnNote?: string;
  draftedBy?: string;
  approvedBy?: string; approvedAt?: string;
  closedBy?: string;
  presentation?: { grade: string; note?: string; by: string; at: string };
  history: { at: string; by: string; text: string; toStudent?: boolean }[];
  /** 성장 목표 변경 요청서 (오더 AD 나 4): 승인 뒤 학생은 목표를 직접 못 고치고 요청한다. 한 번에 하나, 끝난 요청은 이력에 한 줄 */
  changeRequest?: KpiChangeRequest;
  /** 나의 목표 한 문장 (B-61, 형용사 + 명사 예 "끝까지 묻는 연구자"): 쿼터마다 한 장이라 지난 쿼터 문장이 남는다. 학생이 그 쿼터 안에서 고친다 */
  sentence?: string;
  updatedAt: string;
}
export type KpiChangeField = 'target' | 'measure' | 'name';
export interface KpiChangeRequest { itemId: string; field: KpiChangeField; from: string; to: string; why: string; at: string; status: '대기' | '승인' | '반려'; note?: string; by?: string; decidedAt?: string }

/** 학생이 면담 전에 보내는 것 (기획 U3): 쿼터 정기 면담 전 자기 평가, 또는 따로 면담 신청.
 *  추가 진단평가는 쿼터 정기 면담에서 신청한다 (제20조 · 별표 7) — wantDiagnosis로 함께 보낸다 */
export interface InterviewRequest {
  id: string;
  studentId: string;
  kind: '자기 평가' | '면담 신청';
  period: string; // 쿼터 'YYYY-Qn'
  good: string; // 잘한 것 · 지킨 것
  hard: string; // 어려운 것 · 못 지킨 것
  ask: string; // 선생님께 묻고 싶은 것 · 면담하고 싶은 이야기
  wantDiagnosis?: '영어' | '수학' | '문해력'; // 추가 진단평가 신청 과목
  createdAt: string;
  status: '신청' | '면담 완료';
  interviewId?: string; // 반영한 면담 일지
  // 쿼터 돌아보기 (오더 Q, lib/quarterReflection.ts): 자기 평가를 넓힌다. 돌아보기 칸은 교사 확정으로만, ask · wantDiagnosis는 면담 완료로 잠김
  kpiNotes?: Record<string, string>; // KPI 항목 id → 이렇게 된 까닭 · 내가 한 것
  next?: string; // 다음 쿼터에 바꿀 것
  draft?: boolean; // 돌아보기 쓰는 중(제출 전)
  submittedAt?: string;
  writtenBy?: string; // 담임이 대신 적었으면 교사 id (초1 · 2)
  feedback?: string; feedbackBy?: string; feedbackAt?: string; // 교사 피드백(학생에게 보임). 저장 ≠ 확정
  confirmedAt?: string; confirmedBy?: string;
  // 추가 진단평가 신청 결정 (오더 AD 나 3, 면담 일지 "학생 신청" 탭): 반려는 사유 필수, 학생 화면에 보임
  diagnosisDecision?: '승인' | '반려'; diagnosisNote?: string; diagnosisBy?: string; diagnosisAt?: string;
}
/** 학부모 월간 일지 (기획 7장 4번): 숫자 · 목록은 기록에서 매번 다시 계산하고, 담임이 쓴 한마디와 상태만 저장한다.
 *  보낼 때(발송) 그때의 글 전체를 sentText로 남긴다 (나중에 기록이 바뀌어도 보낸 것은 그대로). 비공개 기록(제38조)은 절대 들어가지 않는다 */
export interface MonthlyLog {
  id: string; // ml-학생-YYYY-MM
  studentId: string;
  month: string; // YYYY-MM
  note: string; // 담임 한마디
  status: '작성중' | '확인' | '발송';
  sentAt?: string;
  sentText?: string;
}
export type CareerTerm = '올해' | '졸업까지' | '졸업 후';
/** 진로 설계: 학생이 직접 쓰고 고치며, 담임·교사가 피드백을 남긴다 (별표 2 비전과 진로) */
export interface CareerPlan {
  studentId: string;
  vision: string; // 하나님이 주신 소명·되고 싶은 사람
  strengths: string; // 나의 강점·좋아하는 것
  interests: string; // 관심 분야·직업
  goals: { id: string; term: CareerTerm; text: string; done?: boolean }[];
  steps: string; // 실천 계획 (활동·자격·진학)
  feedback: { id: string; by: string; date: string; text: string }[];
  updatedAt: string;
}
export interface GradCheck { done: boolean; date?: string; note?: string }
export type GradTrack = '초등' | '중등' | '고등'; // 초등 수료 · 중등 수료 · 고등 졸업 (별표 2)
export interface GradTrackSettings {
  readingCount: number | null; // 독서 권수 (제16조 제2항: 학교장이 정해 별표 2에 적음, 지금 값은 확정 전 초안)
  enMin: string; // 영어 최소 레벨
  mathMin: string; // 수학 최소 도달 수준
  volunteerHours: number | null; // 봉사 시간 (생기부 봉사활동 실적 합계)
}
export type GradSettings = Record<GradTrack, GradTrackSettings>;

// ───────── 학교생활기록부 (교육부 학교생활기록부 기재요령 항목, 모든 학교급) ─────────

// 학교가 쓰던 학교생활세부사항기록부(학교생활기록부 Ⅱ) 구성: 학년도마다 1부, 출력은 학년 누적
export interface SrAward { semester: string; name: string; grade: string; date: string; org: string; target: string } // 수상경력
export interface SrCert { kind: string; name: string; number: string; date: string; issuer: string } // 자격증 및 인증
export interface SrActivity { hours: string; text: string; club?: string; hope?: string } // 창체 영역 (동아리 이름, 진로 희망분야)
export interface SrVolunteer { period: string; place: string; content: string; hours: string } // 봉사활동 실적 (place: (학교)/(개인)/기관)
export type SrSubjectKind = '일반' | '진로 선택' | '체육·예술';
export interface SchoolRecordSubject {
  kind: SrSubjectKind;
  semester: string; // 1, 2
  area: string; // 교과 (수학, 영어, 신앙 …)
  subject: string; // 과목
  units: string; // 단위수
  score: string; // 원점수/과목평균(표준편차)
  achievement: string; // 성취도(수강자수)
  rank: string; // 석차등급 (진로 선택: 성취도별 분포비율)
  detail: string; // 세부능력 및 특기사항
  note?: string;
}
export interface SrBook { area: string; semester: string; books: string } // 독서활동: 영역(공통·문학·신앙 …), 학기, 책(지은이)
export type SrCause = { 질병: number; 미인정: number; 기타: number };
export interface SrAttendance { days: number; perfect: boolean; grid: { 결석: SrCause; 지각: SrCause; 조퇴: SrCause; 결과: SrCause } } // 기록 반영 때 저장한 출결
export interface SchoolRecordDoc {
  id: string;
  studentId: string;
  year: number; // 학년도
  special: string; // 인적·학적 특기사항 (검정고시 합격 등)
  attendanceNote: string; // 출결 특기사항 (개근 등)
  awards: SrAward[];
  certificates: SrCert[];
  activities: { autonomy: SrActivity; club: SrActivity; career: SrActivity };
  volunteer: SrVolunteer[];
  subjects: SchoolRecordSubject[];
  reading: SrBook[];
  behavior: string; // 행동특성 및 종합의견
  writer?: string; // 작성 교사 id — 머리 표 "담당 교사" 칸 (오더 Z, 예전 "담임성명")
  // "기록 반영" 단추 (오더 AD 나 5): 누른 때의 출결을 저장해 화면 · Word가 같은 숫자. 없으면(예전 기록) 열 때 출석 기록에서 계산
  attendance?: SrAttendance;
  syncedAt?: string; // 마지막으로 기록 반영한 때
  status: '작성중' | '검토' | '확정';
  updatedAt: string;
}

// ───────── 연도별 보관 (지난 학년도 교과 로드맵·시간표 보기) ─────────

export interface ArchiveEntry {
  id: string;
  kind: 'roadmaps' | 'timetable';
  year: number;
  label: string; // 예: 2027학년도, 2027학년도 1쿼터
  data: unknown; // roadmaps: RoadmapDef[] / timetable: TimetableBlock[]
  savedAt: string;
}

// ───────── 학사일정 ─────────

export interface CalendarEvent { id: string; start: string; end?: string; title: string; kind: '학사' | '방학' | '휴일' | '행사' | '검정고시' | '상담'; note?: string }

// ───────── 시간표 블록 (자동 생성 후 직접 편집) ─────────

export interface TimetableBlock {
  id: string;
  day: number; // 0 월 … 6 일
  start: string; // 'HH:MM'
  end: string;
  subject: string;
  group: string; // 대상 이름 (전체, 초등, 중고등, 레벨 그룹, 학생 이름)
  students: string[]; // 대상 학생 id
  teacher?: string; // Teacher.id
  room?: string;
  note?: string;
  fixed?: boolean; // 고정 일과 (제26조 제1항)
  owner?: string; // 학생 개인 시간표 블록이면 그 학생 id (공통 시간표는 없음)
}

// ───────── 출석 (제31조 제7항·제8항) ─────────

export type AttendanceStatus = '출석' | '지각' | '결석' | '조퇴' | '외출';
export interface AttendanceEntry { status: AttendanceStatus; note?: string }

// ───────── 성적 (단원평가, 영단어, 검정고시 진단평가 등). 진도 보고서에 자동으로 들어간다 ─────────

export type GradeKind = '단원평가' | '영단어' | '검정고시 진단평가' | '모의고사' | '기타';
export interface GradeSheet {
  id: string;
  kind: GradeKind;
  subject: string;
  title: string; // 예: 수와 연산 3-2 4단원 분수 1회, Word Building 1015, 24-1회차
  date: string;
  columns: string[]; // 점수 칸. 단원평가 ['점수'], 검정고시 ['국어','사회','수학','과학','도덕','영어']
  max?: number; // 만점
  students: string[];
  scores: Record<string, Record<string, string>>; // studentId → 칸 → 점수
  author?: string;
}

// ───────── 별지 서식 기록 (content/forms/byeolji-N.md 템플릿으로 작성) ─────────

export type FormValue = string | boolean | string[] | string[][];
export interface FormRecord {
  id: string;
  formNo: number;
  title: string;
  studentId?: string;
  date: string;
  author: string; // 작성한 교직원 이름
  values: Record<string, FormValue>;
  status: '작성중' | '완료';
  private: boolean; // 제38조 제2항
  updatedAt: string;
}

export interface HubState {
  students: Student[];
  teachers: Teacher[];
  records: StudentRecord[];
  purchases: PurchaseRequest[];
  progress: Record<string, RoadmapProgress>; // studentId → 로드맵 진도
  reports: ProgressReport[];
  prayers: Record<string, string>; // period → 기도제목 (그 쿼터 모든 보고서에 공통)
  timetable: TimetableBlock[];
  attendance: Record<string, Record<string, AttendanceEntry>>; // date → studentId → 출결
  grades: GradeSheet[];
  forms: FormRecord[];
  gedExams: GedExam[];
  diagnostics: DiagnosticExam[]; // 진단평가 (제20조, 별표 7 제4호)
  textbooks: Textbook[]; // 교재 소개 (교과 로드맵과 연결)
  syllabi: SyllabusPlan[];
  archives: ArchiveEntry[];
  submissions: Submission[];
  schoolRecords: SchoolRecordDoc[];
  gradChecks: Record<string, Record<string, GradCheck>>; // studentId → 항목 → 확인
  gradSettings: GradSettings;
  calendar: CalendarEvent[]; // 학사일정 (기본: 2027학년도, lib/calendar.ts)
  calendarTheme?: string;
  roadmaps: RoadmapDef[]; // 교과 로드맵 "현행" (학습 진도 보고서 기준)
  roadmapProposal?: RoadmapDef[]; // 교과 로드맵 "제안" (현행과 나란히 비교, 채택하면 현행이 된다)
  reportTemplate: ReportTemplate;
  schoolInfo?: SchoolInfo;
  certificates?: CertificateIssue[]; // 증명서 발급 대장
  certRequests?: CertRequest[]; // 증명서 신청
  studyPlans?: StudyPlan[]; // 학생 자기주도 학습 주간 계획
  quarterKpis?: QuarterKpi[]; // 쿼터 KPI (학생 × 쿼터 한 장)
  commonGoals?: CommonGoalSet[]; // 쿼터 공통 목표 (B-63, 쿼터마다 한 벌, 다음 쿼터는 가장 최근 벌이 이어짐 lib/commonGoal)
  interviewRequests?: InterviewRequest[]; // 학생 자기 평가 · 면담 신청 (면담 일지로 이어짐)
  monthlyLogs?: MonthlyLog[]; // 학부모 월간 일지 (담임 한마디 · 상태 · 보낸 글)
  budgetLines?: BudgetLine[]; // 재무: 학년도 예산 (회계 권한만)
  duties?: RecurringTask[]; // 정기 업무 (매주 · 매월 · 쿼터 · 학기 · 매년)
  documents?: SchoolDocument[]; // 문서 · 계약 만료 (보험 · 임대차 · 점검)
  careerPlans?: Record<string, CareerPlan>; // studentId → 진로 설계
  feeItems?: FeeItem[]; // 재무: 비용표
  discounts?: Discount[]; // 재무: 감면
  invoices?: Invoice[]; // 재무: 학생별 청구
  bankTx?: BankTx[]; // 재무: 은행 거래
  matchRules?: MatchRule[]; // 재무: 매칭 규칙
  tuitionCerts?: TuitionCertIssue[]; // 재무: 교육비 납입 증명서 발급 기록
}
