// 커리큘럼 제안안 (코드에 고정): 교과 로드맵 "제안"에 버튼 한 번으로 넣는다. 교사회 검토용 초안이며 숫자·교재는 확정 전.
// 2026-12-03 키출판사 자기주도 교재안: 교사 2~3명이 학생 20명을 맡으므로 수업은 "가르치기"가 아니라
// "학생이 스스로 계획 → 교재 · 무료 강의로 혼자 공부 → 스스로 채점 · 오답 → 진도 체크 → 담임 코칭"으로 돈다.
// 교재는 키출판사 교재 로드맵(keyedu.co.kr/book/road-map.php, 2026-12 확인)에 있는 시리즈만 썼고,
// 키출판사에 없는 칸(중3 수학 개념서, 고등 수학 · 과학 · 중학 사회)은 "(타 교재 확인)"으로 비워 둔다. 근거: docs/plan/curriculum-key-draft.md
// 사고력·독서와 영성은 학교 고유 과목이라 교재가 출판사와 무관하다 (제17조 코어).
import type { RoadmapDef, RoadmapGuide, StageInfo } from './types';
import { newSubjectRoadmap } from './curriculum.ts';
import { subjectKey } from './rules.ts';

type Band = '초등' | '중등' | '고등';
type Preset = {
  subject: string; // 로드맵 과목 이름 (없으면 새로 만든다)
  stages: Record<string, Partial<StageInfo>>;
  guides: Partial<Record<Band, Partial<RoadmapGuide>>>; // 학교급 과정 안내
};

/** 자기주도 한 바퀴 (모든 과목 공통). 학습 방법 칸 앞에 붙는다 */
export const SELF_LOOP = '주간 계획에 분량 정하기 → 교재 · 강의로 혼자 공부 → 정답지로 스스로 채점 · 오답 → 진도 체크 → 담임 주 1회 확인 · 코칭';
const KEY = ' (키출판사)';
const OTHER = '(타 교재 확인)';
const per = (cols: string[], f: (c: string, i: number) => Partial<StageInfo>) => Object.fromEntries(cols.map((c, i) => [c, f(c, i)]));
const E16 = ['초1', '초2', '초3', '초4', '초5', '초6'];
const E36 = ['초3', '초4', '초5', '초6'];
const M13 = ['중1', '중2', '중3'];
const H13 = ['고1', '고2', '고3'];

// ── 영어: 리딩(미국교과서 읽는 리딩) · 단어(단어가 읽기다) · 문법(문법이 쓰기다) · 구문(구문이 독해다)을 학년마다 한 줄로 ──
const EN: Record<string, string[]> = {
  초1: ['미국교과서 읽는 리딩 Preschool Starter (1)–(6)', 'Sight Word Key (1)–(2)', '초등 영단어 단어가 읽기다 Starter 1', '리스닝&스피킹 Preschool (1)'],
  초2: ['미국교과서 읽는 리딩 Preschool (1)–(6)', 'Sight Word Key (3)', '초등 영단어 단어가 읽기다 Starter 2', '초등 영문법 문법이 쓰기다 Starter (1)'],
  초3: ['미국교과서 읽는 리딩 Preschool Plus (1)–(4)', '초등 영단어 단어가 읽기다 Level 1', '초등 영문법 문법이 쓰기다 Starter (2)', '구문이 독해다 Starter'],
  초4: ['미국교과서 읽는 리딩 PreK (1)–(4)', '초등 영단어 단어가 읽기다 Level 2', '초등 영문법 문법이 쓰기다 기본 (1)', '초등 구문이 독해다 (1)'],
  초5: ['미국교과서 읽는 리딩 K (1)–(4)', '초등 영단어 단어가 읽기다 Level 3', '초등 영문법 문법이 쓰기다 기본 (2)', '초등 구문이 독해다 (2)'],
  초6: ['미국교과서 읽는 리딩 Easy (1)–(3)', '초등 영단어 단어가 읽기다 Level 4', '초등 영문법 문법이 쓰기다 기본 (3)', '중학 구문이 독해다 Starter'],
  중1: ['미국교과서 읽는 리딩 Basic (1)', '중학 영단어 단어가 읽기다 기본편', '중학 영문법 문법이 쓰기다 1학년 · 서술형 집중훈련 1', '중학 영어 구문이 독해다 (1)'],
  중2: ['미국교과서 읽는 리딩 Basic (2)–(3)', '중학 영단어 단어가 읽기다 실력편', '중학 영문법 문법이 쓰기다 2학년 · 서술형 집중훈련 2', '중학 영어 구문이 독해다 (2)'],
  중3: ['미국교과서 읽는 리딩 Core (1)–(2)', '중학 영단어 단어가 읽기다 어원편', '중학 영문법 문법이 쓰기다 3학년 · 서술형 집중훈련 3', '중학 영어 구문이 독해다 (3) · 예비 매3영 수능독해'],
  고1: ['미국교과서 읽는 리딩 Core (3)', '고등 영단어 단어가 읽기다', '매3영 문장구조 구문독해 · 매3영 어법어휘', '매3영 영어독해 기출 고1'],
  고2: ['매3영 전략독해', '수능 영어 빈출 기출 영단어가 전략이다', '매3영 영어독해 기출 고2'],
  고3: ['매3영 영어독해 기출 고3', '매3영 빈칸 순서 삽입', '매3영 기출하프모의고사'],
};

// ── 수학: 학기 개념서 + 막히는 단원만 "개념이 먼저다" 단권 ──
const MA: Record<string, string> = {
  초1: '그림으로 개념잡는 초등 수학 1-1 · 1-2 · 생각KEY 초등 연산 · 시계 보기',
  초2: '그림으로 개념잡는 초등 수학 2-1 · 2-2 · 구구단 · 곱셈 개념이 먼저다',
  초3: '그림으로 개념잡는 초등 수학 3-1 · 3-2 · 나눗셈 · 분수 개념이 먼저다 (필요한 단원만)',
  초4: '그림으로 개념잡는 초등 수학 4-1 · 4-2 · 분수 · 소수 · 문장제 개념이 먼저다 (필요한 단원만)',
  초5: '그림으로 개념잡는 초등 수학 5-1 · 5-2 · 분수 · 소수 · 비와 비례 개념이 먼저다 (필요한 단원만)',
  초6: '그림으로 개념잡는 초등 수학 6-1 · 6-2 · 초등 키 수학 총정리 12일 완성',
  중1: '그림으로 개념 잡고 문제로 내신 잡는 중등수학 1-1 · 1-2 · 정수와 유리수 · 소인수분해 · 일차방정식 개념이 먼저다',
  중2: '그림으로 개념 잡고 문제로 내신 잡는 중등수학 2-1 · 2-2 · 일차함수 개념이 먼저다',
  중3: `중3 개념서 ${OTHER} · 중학 수학 기출 KEY 3-2 · 중등 키 수학 총정리 28일 완성`,
};

// ── 국어: 어휘 → 독해 → 문법 · 쓰기 (초등), 갈래별 개념 독해 (중등), 매3 (고등) ──
const KO: Record<string, string> = {
  예비초: '맞춤법이 받아쓰기다 1 · 초등 글쓰기 학습지 글공',
  초1: '어휘력이 독해력이다 1A · 1B · 맞춤법이 받아쓰기다 2 · 한자가 어휘력이다 1단계',
  초2: '어휘력이 독해력이다 2A · 2B · 맞춤법이 받아쓰기다 3 · 한자가 어휘력이다 2단계',
  초3: '어휘력이 독해력이다 3A · 3B · 교과서 어휘가 핵심이다 3-1 · 한자가 어휘력이다 3단계 · 관용어편',
  초4: '어휘력이 독해력이다 4A · 4B · 교과서 어휘가 핵심이다 4-1 · 한자가 어휘력이다 4단계 · 키 초등 국어 맞춤법',
  초5: '어휘력이 독해력이다 5A · 5B · 초등 국어 문법이 쓰기다 1 · 한자가 어휘력이다 5단계 · 고전으로 깨치는 초등 독해',
  초6: '어휘력이 독해력이다 6A · 6B · 초등 국어 문법이 쓰기다 2 · 초등 매3비 · 초등 문해력 최상위 비문학 일3공',
  중1: '중학 국어 독해도 개념이 먼저다 시 편 · 소설 편 · 매3력',
  중2: '중학 국어 독해도 개념이 먼저다 품사 편 · 요약 편',
  중3: '중학 매3비 · 예비 매3문법(언어)/화법/작문',
  고1: '예비 매3비 · 예비 매3문 · 매3 언어와 매체',
  고2: '라이트 매3비 · 매3어휘',
  고3: '매3비 · 매3문',
};

const HISTORY: Record<string, string> = { 초5: '한국사도 독해가 먼저다 1–2', 초6: '한국사도 독해가 먼저다 3–4', 중1: '한국사도 독해가 먼저다 5–6' };

export const KEY_PROPOSAL: Preset[] = [
  {
    subject: '영어',
    stages: per([...E16, ...M13, ...H13], (c, i) => ({
      books: EN[c].join(' · ') + KEY,
      method: i < 2
        ? '듣고 따라 읽기(음원) · 파닉스와 사이트워드 · 단어 워크북 · ' + SELF_LOOP
        : i < 9
          ? '리딩 1과 → 그 과 단어 → 문법 1과를 한 묶음으로 · 강의는 막힌 곳만 · 읽은 글로 짧게 말하고 쓰기 · ' + SELF_LOOP
          : '기출 지문을 시간 재고 풀기 → 해설로 스스로 오답 · 단어는 매일 · ' + SELF_LOOP,
      evaluation: i < 9 ? '권 끝 확인 문제 · 영단어 시험 · 진단평가(매년 1쿼터 첫 주)' : '기출 모의고사 점수 · 고졸 검정고시 영어 범위',
    })),
    guides: {
      초등: { goal: 'EN-E 과정을 마치고 EN-MH에 도달, 영어로 자기소개 (별표 2)', method: '리딩 · 단어 · 문법이 같은 학년 단계로 이어지는 키출판사 한 줄기. 학생이 주간 계획에 과 수를 정하고 음원 · 강의로 혼자 공부한다', operation: '레벨 그룹 + 개별 진도. 담임은 주 1회 계획 확인 · 소리 내어 읽기 점검', evaluation: '영단어 시험, 권 끝 확인, 쿼터 말 점검, 진단평가' },
      중등: { goal: '중학 영문법 · 구문 독해를 스스로 마치고 서술형으로 문장 쓰기', method: '리딩 Basic → Core, 문법이 쓰기다(서술형 집중훈련 포함), 구문이 독해다를 학년별로. 강의는 막힌 단원만', operation: '개별 진도. 같은 단계 학생끼리 짝 점검', evaluation: '서술형 집중훈련 결과, 쿼터 말 점검, 진단평가' },
      고등: { goal: '고졸 검정고시 영어 통과, 원하는 학생은 수능 영어 대비', method: '매3영(매일 3지문) 기출로 시간 재고 풀기 → 해설로 오답', operation: '개별 진도 + 검정고시 응시 쿼터는 집중 시간표 (제24조 제3항)', evaluation: '기출 점수 추이, 검정고시' },
    },
  },
  {
    subject: '수학',
    stages: {
      ...per([...E16, ...M13], c => ({
        books: MA[c] + KEY,
        method: '개념서 1단원 → 강의(막힌 곳만) → 정답지로 채점 · 오답 노트 → ' + '단원 확인 문제 · ' + SELF_LOOP,
        evaluation: '단원평가 → 통과하면 다음 단원 (인증평가) · 진단평가',
      })),
      ...per(H13, () => ({ books: `고등 수학 개념서 ${OTHER} · 고졸 검정고시 수학 기출`, method: SELF_LOOP, evaluation: '단원평가 · 고졸 검정고시' })),
    },
    guides: {
      초등: { goal: '초등 범위(수와 연산 6, 도형·측정 2)를 마치고 M-C 도달 (별표 2)', method: '학기 개념서로 혼자 읽고 풀고, 막히는 단원만 "개념이 먼저다" 단권으로 메운다', operation: '개별 진도: 단원평가를 통과해야 다음 단원', evaluation: '단원평가, 인증평가, 진단평가' },
      중등: { goal: '중학 수학 개념 완성 · 중졸 검정고시 수학 범위', method: '그림으로 개념 잡는 중등수학 + 단원별 개념이 먼저다. 중3 개념서는 키출판사에 없어 교사회에서 고른다', operation: '개별 진도', evaluation: '단원평가, 기출 KEY, 진단평가' },
      고등: { goal: '고졸 검정고시 수학 통과', method: '고등 개념서는 키출판사에 없다 (교사회에서 고른다)', operation: '개별 진도', evaluation: '단원평가, 검정고시' },
    },
  },
  {
    subject: '국어',
    stages: per(['예비초', ...E16, ...M13, ...H13], (c, i) => ({
      books: KO[c] + KEY,
      method: (i <= 6 ? '하루 1회분: 어휘 → 짧은 글 → 긴 글 독해 · 모르는 낱말 정리 · ' : i <= 9 ? '갈래 개념 먼저 → 지문 독해 → 요약 쓰기 · ' : '매일 3지문(매3) 시간 재고 풀기 → 해설로 오답 · ') + SELF_LOOP,
      evaluation: i <= 9 ? '권 끝 확인 · 진단평가(문해력)' : '기출 점수 · 고졸 검정고시 국어',
    })),
    guides: {
      초등: { goal: '교과서 수준의 글을 스스로 읽고 요약 (초졸 검정고시 국어 범위)', method: '어휘력이 독해력이다 단계를 학년에 맞춰 매일 조금씩. 한자 · 맞춤법 · 문법으로 쓰기를 받친다', operation: '기초교과: 코어 최소 시간 밖에서 (제21조 제2항)', evaluation: '진단평가(문해력), 쿼터 말 점검' },
      중등: { goal: '시 · 소설 · 비문학을 갈래 개념으로 읽고 요약', method: '중학 국어 독해도 개념이 먼저다 → 중학 매3비', operation: '개별 진도', evaluation: '요약 쓰기, 진단평가' },
      고등: { goal: '고졸 검정고시 국어 통과, 원하는 학생은 수능 국어', method: '매3비 · 매3문 단계별', operation: '개별 진도', evaluation: '기출 점수, 검정고시' },
    },
  },
  {
    subject: '사회',
    stages: {
      초1: { method: '통합교과: 영어 리딩의 사회 주제, 그림책 독서', books: '', evaluation: '' },
      초2: { method: '통합교과: 영어 리딩의 사회 주제, 그림책 독서', books: '', evaluation: '' },
      ...per(E36, c => ({ books: `사회도 독해가 먼저다 ${c.slice(1)}학년${HISTORY[c] ? ' · ' + HISTORY[c] : ''}` + KEY, method: '개념 그림 → 어휘 → 독해, 읽은 내용을 자기 말로 설명하기 · ' + SELF_LOOP, evaluation: '단원 독해 확인 · 초졸 검정고시 사회 범위' })),
      중1: { books: `${HISTORY.중1}${KEY} · 중학 사회 ${OTHER}`, method: SELF_LOOP, evaluation: '중졸 검정고시 사회 범위' },
      중2: { books: `중학 사회 ${OTHER}`, method: SELF_LOOP, evaluation: '중졸 검정고시 사회 범위' },
      중3: { books: `중학 사회 ${OTHER}`, method: SELF_LOOP, evaluation: '중졸 검정고시 사회 범위' },
      고1: { books: '수능순공 통합사회 1' + KEY, method: SELF_LOOP, evaluation: '고졸 검정고시 사회' },
      고2: { books: '수능순공 통합사회 2' + KEY, method: SELF_LOOP, evaluation: '고졸 검정고시 사회' },
    },
    guides: {
      초등: { goal: '사회 교과서를 스스로 읽고 핵심 개념을 자기 말로 설명 · 초졸 검정고시 사회 범위', method: '교과 독해로 공부한다: 개념 → 어휘 → 독해. 초5부터 한국사도 독해가 먼저다를 함께', operation: '기초교과 주 1블록 (과학과 합쳐 주 2회)', evaluation: '단원 독해 확인, 초졸 검정고시 모의평가' },
      중등: { goal: '중졸 검정고시 사회 범위', method: '중학 사회 교재는 키출판사에 없어 교사회에서 고른다', operation: '개별 진도', evaluation: '검정고시 모의평가' },
      고등: { goal: '고졸 검정고시 사회 통과', method: '수능순공 통합사회 1 · 2', operation: '개별 진도', evaluation: '검정고시' },
    },
  },
  {
    subject: '과학',
    stages: {
      초1: { method: '통합교과: 영어 리딩의 과학 주제, 관찰 · 그림책 독서', books: '', evaluation: '' },
      초2: { method: '통합교과: 영어 리딩의 과학 주제, 관찰 · 그림책 독서', books: '', evaluation: '' },
      ...per(E36, c => ({ books: `과학도 독해가 먼저다 ${c.slice(1)}학년` + KEY, method: '개념 그림 → 어휘 → 독해, 관찰 · 실험 한 가지를 글로 정리 · ' + SELF_LOOP, evaluation: '단원 독해 확인 · 초졸 검정고시 과학 범위' })),
      중1: { books: '중학 과학 개념이해가 먼저다 1-1 · 1-2' + KEY, method: SELF_LOOP, evaluation: '단원 확인 · 중졸 검정고시 과학 범위' },
      중2: { books: '중학 과학 개념이해가 먼저다 2-1 · 2-2' + KEY, method: SELF_LOOP, evaluation: '단원 확인 · 중졸 검정고시 과학 범위' },
      중3: { books: `중3 개념서 ${OTHER} · 중학 과학 기출 KEY 3-2${KEY}`, method: SELF_LOOP, evaluation: '중졸 검정고시 과학 범위' },
      ...per(H13, () => ({ books: `고등 통합과학 ${OTHER}`, method: SELF_LOOP, evaluation: '고졸 검정고시 과학' })),
    },
    guides: {
      초등: { goal: '과학 교과서를 스스로 읽고 개념을 설명 · 초졸 검정고시 과학 범위', method: '교과 독해로 공부한다: 개념 → 어휘 → 독해', operation: '기초교과 주 1블록 (사회와 합쳐 주 2회)', evaluation: '단원 독해 확인, 초졸 검정고시 모의평가' },
      중등: { goal: '중졸 검정고시 과학 범위', method: '중학 과학 개념이해가 먼저다 1-1 → 2-2, 중3은 교사회에서 고른다', operation: '개별 진도', evaluation: '단원 확인, 검정고시' },
      고등: { goal: '고졸 검정고시 과학 통과', method: '고등 과학 교재는 키출판사에 없다 (교사회에서 고른다)', operation: '개별 진도', evaluation: '검정고시' },
    },
  },
  {
    subject: '사고력·독서 (역사 포함)',
    stages: per(E16, () => ({ books: '학교 필독서 목록 (초등, 교사회에서 정함)', method: '함께 읽기 · 하브루타 질문 만들기 · 독서록 쓰기 · 반 앞에서 3분 발표', evaluation: '독서록 수 (초등 수료 30권(안)) · 3분 발표' })),
    guides: {
      초등: {
        goal: '독서록 30권(안), 읽은 책에 대한 생각을 문단으로 쓰고 3분 발표 (별표 2)',
        method: '과목이라기보다 학교의 핵심 가치. 국어 · 영어 · 사회 · 과학의 독해와 독서록이 모두 여기로 이어진다',
        operation: '코어: 필독서 함께 읽기와 하브루타, 독서록은 매주',
        evaluation: '독서록, 발표, 진단평가(문해력)',
      },
    },
  },
  {
    subject: '영성',
    stages: per(E16, () => ({ books: '성경 · 학교 암송 구절 목록 (초등 20구절(안))', method: '매일 고정 일과(묵상 · 성경 읽기) · 예배자 학교', evaluation: '암송 확인 · 성경 인물 이야기 설명' })),
    guides: { 초등: { goal: '주기도문 · 사도신경과 지정 구절 20개(안) 암송, 성경 인물 이야기 10편(안)을 자기 말로 설명 (별표 2)', method: '매일 고정 일과 + 주 1블록 예배자 학교', operation: '목사님 담당 예배자 학교', evaluation: '암송 확인, 담임 확인' } },
  },
];

/** 제안 로드맵에 키출판사 자기주도 교재안을 넣는다: 과목이 있으면 그 단계 칸 · 학교급 안내만 덮고, 없으면 새로 만든다.
 *  로드맵에 없는 열(예: 예비초가 없는 로드맵)은 건너뛴다. 주당 블록은 건드리지 않는다 (과목 운영안 · 시간표의 일) */
export function applyKeyProposal(base: RoadmapDef[], newId: () => string): RoadmapDef[] {
  const out = [...base];
  for (const p of KEY_PROPOSAL) {
    let i = out.findIndex(r => subjectKey(r.subject) === subjectKey(p.subject));
    if (i < 0) { out.push(newSubjectRoadmap(newId(), p.subject)); i = out.length - 1; }
    const r = out[i];
    const stages = { ...r.stages };
    for (const [col, v] of Object.entries(p.stages)) if (r.cols.includes(col)) stages[col] = { ...(stages[col] || { books: '', method: '', evaluation: '' }), ...v };
    const guides = { ...(r.guides || {}) };
    for (const [band, g] of Object.entries(p.guides) as [Band, Partial<RoadmapGuide>][]) guides[band] = { ...(guides[band] || { goal: '', method: '', operation: '', evaluation: '' }), ...g };
    out[i] = { ...r, stages, guides, tracks: undefined }; // 교재안은 학년 단계로 덮어쓰므로 수업 갈래는 다시 stages에서 (오더 R)
  }
  return out;
}
