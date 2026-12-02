// 커리큘럼 제안안 (코드에 고정): 교과 로드맵 "제안"에 버튼 한 번으로 넣는다. 교사회 검토용 초안이며 숫자·교재는 확정 전.
// 초등 교재안 (2026-11 제안): 영어·사회·과학은 키출판사 단계별 시리즈, 국어는 빠작(현행 유지), 수학은 디딤돌.
// 사고력·독서는 과목이라기보다 학교의 핵심 가치 — 모든 교과의 독해와 독서록으로 이어진다 (제17조 코어).
// 교재 판·단계는 출판사 최신판으로 다시 확인한다 (교재 페이지의 최신판 확인).
import type { RoadmapDef, RoadmapGuide, StageInfo } from './types';
import { newSubjectRoadmap } from './curriculum';
import { subjectKey } from './rules';

type Preset = {
  subject: string; // 로드맵 과목 이름 (없으면 새로 만든다)
  stages?: Record<string, Partial<StageInfo>>;
  guide?: Partial<RoadmapGuide>; // 초등 과정 안내
  blocks?: (number | null)[]; // 어니스트반 쿼터 1–4 주당 블록 안 (참고값: 로드맵에는 넣지 않고 과목 운영안·시간표에서 정한다)
};

const per = (cols: string[], f: (c: string, i: number) => Partial<StageInfo>) => Object.fromEntries(cols.map((c, i) => [c, f(c, i)]));
const E16 = ['초1', '초2', '초3', '초4', '초5', '초6'];
const E36 = ['초3', '초4', '초5', '초6'];

const READING = ['Preschool Starter (1)–(6)', 'Preschool (1)–(6)', 'Preschool Plus (1)–(4)', 'PreK (1)–(4)', 'K (1)–(4)', 'Easy (1)–(3)']; // 현행 학년 대응 그대로
const WORDS = ['단어가 읽기다 Starter 1', '단어가 읽기다 Starter 2', '단어가 읽기다 Level 1', '단어가 읽기다 Level 2', '단어가 읽기다 Level 3', '단어가 읽기다 Level 4'];
const GRAMMAR: Record<string, string> = { 초4: '초등 문법이 쓰기다 기본 1', 초5: '초등 문법이 쓰기다 기본 2 · 초등 구문이 독해다 1', 초6: '초등 문법이 쓰기다 기본 3 · 초등 구문이 독해다 2' };

export const ELEM_PROPOSAL: Preset[] = [
  {
    subject: '영어',
    stages: per(E16, (c, i) => ({
      books: [`미국교과서 읽는 리딩 ${READING[i]}`, `초등 영단어 ${WORDS[i]}`, GRAMMAR[c]].filter(Boolean).join(' · ') + ' (키출판사)',
      method: i < 2 ? 'Listening & Speaking · 파닉스와 소리 내어 읽기 · S.O.T 스스로 분량 정하기 · 단어 워크북' : 'Key Reading 그룹으로 함께 읽기 · S.O.T 스스로 분량 정하기 · 단어 워크북 · 읽은 글로 짧게 말하고 쓰기',
      evaluation: '영단어 시험 · 진단평가(영어 레벨, 매년 1쿼터 첫 주)',
    })),
    guide: {
      goal: 'EN-E 과정을 마치고 EN-MH에 도달, 영어로 자기소개 (별표 2)',
      method: '키출판사 리딩·단어·문법을 한 줄기로 이어 어휘를 겹쳐 쌓는다. 말하기·쓰기는 S.O.T와 영어 프로젝트로 채운다.',
      operation: '레벨 그룹 수업 + 개별 진도. 리딩 1권을 한 쿼터 안팎에 마치는 속도',
      evaluation: '영단어 시험, 쿼터 말 점검, 진단평가(매년 1쿼터 첫 주)',
    },
    blocks: [4, 4, 2, 2],
  },
  {
    subject: '수학',
    stages: per(E16, c => ({
      books: `디딤돌 기본+응용 ${c.slice(1)}-1·${c.slice(1)}-2 · 디딤돌 연산`,
      method: '개념 학습 (동영상 강의·워크북) → 오답 학습',
      evaluation: '단원평가 1·2회 → 인증평가 통과 후 다음 과정',
    })),
    guide: { goal: '초등 범위(수와 연산 6, 도형·측정 2)를 마치고 M-C 도달 (별표 2)', method: '개별 진도: 개념서로 혼자 읽고 풀고, 막힌 곳에서 교사가 코칭', operation: '영역별 단원(수와 연산·도형·측정·자료와 가능성) 순서대로', evaluation: '단원평가, 인증평가, 진단평가(매년 1쿼터 첫 주)' },
    blocks: [3, 3, 2, 2],
  },
  {
    subject: '국어',
    stages: {
      예비초: { books: '기탄국어 (A~D 과정)', method: '한글 떼기, 쓰기 중심', evaluation: '' },
      ...per(E16, (_, i) => ({ books: `빠작 ${i + 1}단계 (문학·비문학·어휘·문법, 동아출판)`, method: '스스로 읽고 풀기 → 교사 코칭 → 어휘 정리', evaluation: '단계 확인 문제 · 진단평가(문해력)' })),
    },
    guide: { goal: '교과서 수준의 글을 스스로 읽고 요약 (초졸 검정고시 국어 범위)', method: '빠작 영역(문학·비문학·어휘·문법)을 로드맵 행과 같게 진행. 보충이 필요하면 뿌리깊은 초등국어 독해력', operation: '기초교과: 코어 최소 시간 밖에서 배정 (제21조 제2항)', evaluation: '진단평가(문해력), 쿼터 말 점검' },
    blocks: [2, 2, 1, 1],
  },
  {
    subject: '사회',
    stages: {
      초1: { method: '통합교과: 영어 리딩·S.O.T의 사회 주제, 그림책 독서', books: '', evaluation: '' },
      초2: { method: '통합교과: 영어 리딩·S.O.T의 사회 주제, 그림책 독서', books: '', evaluation: '' },
      ...per(E36, c => ({ books: `사회도 독해가 먼저다 초등 ${c.slice(1)}학년 (키출판사)`, method: '개념 그림 정리 → 어휘 → 독해 3단계, 읽은 내용을 자기 말로 설명하기', evaluation: '단원 독해 확인 · 초졸 검정고시 사회 범위' })),
    },
    guide: { goal: '사회 교과서를 스스로 읽고 핵심 개념을 자기 말로 설명 · 초졸 검정고시 사회 범위', method: '교과 독해로 공부한다: 개념 → 어휘 → 독해. 코어 사고력·독서(학교의 핵심 가치)와 이어진다', operation: '기초교과 고정 수업 주 1블록 (과학과 합쳐 주 2회)', evaluation: '단원 독해 확인, 초졸 검정고시 모의평가' },
    blocks: [1, 1, 1, 1],
  },
  {
    subject: '과학',
    stages: {
      초1: { method: '통합교과: 영어 리딩·S.O.T의 과학 주제, 관찰·그림책 독서', books: '', evaluation: '' },
      초2: { method: '통합교과: 영어 리딩·S.O.T의 과학 주제, 관찰·그림책 독서', books: '', evaluation: '' },
      ...per(E36, c => ({ books: `과학도 독해가 먼저다 초등 ${c.slice(1)}학년 (키출판사)`, method: '개념 그림 정리 → 어휘 → 독해 3단계, 관찰·실험 한 가지를 글로 정리하기', evaluation: '단원 독해 확인 · 초졸 검정고시 과학 범위' })),
    },
    guide: { goal: '과학 교과서를 스스로 읽고 개념을 설명 · 초졸 검정고시 과학 범위', method: '교과 독해로 공부한다: 개념 → 어휘 → 독해. 코어 사고력·독서(학교의 핵심 가치)와 이어진다', operation: '기초교과 고정 수업 주 1블록 (사회와 합쳐 주 2회)', evaluation: '단원 독해 확인, 초졸 검정고시 모의평가' },
    blocks: [1, 1, 1, 1],
  },
  {
    subject: '사고력·독서 (역사 포함)',
    stages: per(E16, () => ({ books: '학교 필독서 목록 (초등, 교사회에서 정함)', method: '함께 읽기 · 하브루타 질문 만들기 · 독서록 쓰기 · 반 앞에서 3분 발표', evaluation: '독서록 수 (초등 수료 30권(안)) · 3분 발표' })),
    guide: {
      goal: '독서록 30권(안), 읽은 책에 대한 생각을 문단으로 쓰고 3분 발표 (별표 2)',
      method: '과목이라기보다 학교의 핵심 가치. 국어(빠작)·영어(리딩)·사회·과학(독해가 먼저다)의 독해와 독서록이 모두 여기로 이어진다',
      operation: '코어: 필독서 함께 읽기와 하브루타, 독서록은 매주',
      evaluation: '독서록, 발표, 진단평가(문해력)',
    },
    blocks: [2, 2, 1, 1],
  },
  {
    subject: '영성',
    stages: per(E16, () => ({ books: '성경 · 학교 암송 구절 목록 (초등 20구절(안))', method: '매일 고정 일과(묵상·성경 읽기) · 예배자 학교', evaluation: '암송 확인 · 성경 인물 이야기 설명' })),
    guide: { goal: '주기도문·사도신경과 지정 구절 20개(안) 암송, 성경 인물 이야기 10편(안)을 자기 말로 설명 (별표 2)', method: '매일 고정 일과 + 주 1블록 예배자 학교', operation: '목사님 담당 예배자 학교', evaluation: '암송 확인, 담임 확인' },
    blocks: [1, 1, 1, 1],
  },
];

/** 제안 로드맵에 초등 교재안을 넣는다: 과목이 있으면 초등 단계·과정 안내만 덮고, 없으면 새로 만든다 */
export function applyElemProposal(base: RoadmapDef[], newId: () => string): RoadmapDef[] {
  const out = [...base];
  for (const p of ELEM_PROPOSAL) {
    let i = out.findIndex(r => subjectKey(r.subject) === subjectKey(p.subject));
    if (i < 0) { out.push(newSubjectRoadmap(newId(), p.subject)); i = out.length - 1; }
    const r = out[i];
    const stages = { ...r.stages };
    for (const [col, v] of Object.entries(p.stages || {})) if (r.cols.includes(col)) stages[col] = { ...(stages[col] || { books: '', method: '', evaluation: '' }), ...v };
    out[i] = {
      ...r, stages,
      guides: p.guide ? { ...r.guides, 초등: { ...(r.guides?.초등 || { goal: '', method: '', operation: '', evaluation: '' }), ...p.guide } } : r.guides,
    };
  }
  return out;
}
