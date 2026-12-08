// 쿼터 성장 목표 검토 화면(/students/kpi/[학생])의 이전 / 다음 학생 순서와 돌아갈 목록 주소 (오더 AE 다).
// 목록에서 줄을 누를 때 그때 보던 순서(탭 · 반 칩)를 남긴다. sessionStorage라 브라우저 탭 하나에서만, 저장소 데이터가 아니다.
export type KpiQueue = { period: string; ids: string[]; back: string };
const QKEY = 'hils-kpi-queue';
export function saveKpiQueue(q: KpiQueue) { try { sessionStorage.setItem(QKEY, JSON.stringify(q)); } catch { /* 저장 못 해도 화면은 열린다 */ } }
export function loadKpiQueue(): KpiQueue | null { try { return JSON.parse(sessionStorage.getItem(QKEY) || 'null'); } catch { return null; } }
