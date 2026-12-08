// Gallup CliftonStrengths 34개 테마의 4개 영역. 공식 이름과 한국어 진단의 다른 이름(시뮬레이션 명칭)을 모두 받는다.
import { HOMEROOM_ON } from './homeroomSwitch.ts';
export type Domain = '실행력' | '영향력' | '관계 구축' | '전략적 사고';

const MAP: Record<Domain, string[]> = {
  실행력: ['성취', '정리', '조율', '신념', '공정성', '공정', '심사숙고', '신중', '체계', '규율', '집중', '책임', '복구', '복원'],
  영향력: ['행동', '촉진', '주도력', '지휘', '커뮤니케이션', '소통', '승부', '경쟁', '최상화', '극대화', '자기 확신', '확신', '존재감', '의미', '사교성', '친화'],
  '관계 구축': ['적응', '연결성', '연결', '개발', '육성', '공감', '화합', '조화', '포용', '개별화', '긍정', '절친', '친밀'],
  '전략적 사고': ['회고', '맥락', '미래지향', '미래', '발상', '아이디어', '수집', '지적사고', '사색', '배움', '학습', '전략', '분석'],
};

export const DOMAINS = Object.keys(MAP) as Domain[];
export const domainOf = (theme: string): Domain | undefined => DOMAINS.find(d => MAP[d].includes(theme.trim()));
export const DOMAIN_CLS: Record<Domain, string> = { 실행력: 'd-ex', 영향력: 'd-in', '관계 구축': 'd-re', '전략적 사고': 'd-st' };

/** 학칙의 역할(제35조)과 잘 맞는 강점. 배치 참고용 — 강점은 사람을 나누는 기준이 아니다 */
export const ROLE_HINTS_ALL: { role: string; themes: string[]; why: string }[] = [
  { role: '초등 담임', themes: ['공감', '육성', '개발', '개별화', '긍정', '포용', '조화', '화합'], why: '어린 학생의 정서와 작은 성장을 살핌' },
  { role: '중고등 담임 (혼합 연령 소그룹)', themes: ['개별화', '친화', '사교성', '커뮤니케이션', '소통', '포용', '조화', '책임', '연결성'], why: '나이가 섞인 그룹을 묶고 개별 면담' },
  { role: '교육과정 담당', themes: ['집중', '조율', '정리', '규율', '체계', '전략', '분석', '책임'], why: '일정·서식·기록 체계와 마감 관리' },
  { role: '생활교육 담당', themes: ['신중', '심사숙고', '공정', '공정성', '지휘', '주도력', '복원', '복구', '신념'], why: '단계별 지도 면담, 훈육 기준 맞추기, 위기 대응' },
  { role: '행정·대외협력 담당', themes: ['커뮤니케이션', '소통', '친화', '사교성', '발상', '아이디어', '촉진', '행동'], why: '학부모 안내·세미나, 외부 기관 협력' },
];
/** 담임 스위치가 꺼져 있으면 담임 역할 줄은 뺀다 (오더 Z) */
export const ROLE_HINTS = HOMEROOM_ON ? ROLE_HINTS_ALL : ROLE_HINTS_ALL.filter(h => !h.role.includes('담임'));
