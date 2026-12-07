// 졸업 · 수료 지표 한 칸의 표시 (manager 14:05 반드시 5): 두 탭(학생 기록 · 졸업 요건 현황)이 같은 모양 —
// 상태 색은 tokens.css --tone-* 한 벌: 충족 = ok 꽉 찬 점, 진행 = caution 꽉 찬 점, 미충족(기록 없음 포함) = neutral 빈 점, 해당 없음 = "–".
// 색만으로 뜻을 전하지 않게 화면 읽기용 이름(aria-label)과 범례를 둔다.
import type { GradStatus } from '@/lib/graduation';

export const GRAD_TONE: Record<GradStatus, 'ok' | 'caution' | 'neutral' | 'na'> = { 충족: 'ok', 진행: 'caution', 미충족: 'neutral', '해당 없음': 'na' };

export default function GradMark({ status }: { status: GradStatus }) {
  const tone = GRAD_TONE[status];
  if (tone === 'na') return <span className="grad-mark na" aria-label={status}>–</span>;
  return <span className={`grad-mark ${tone}`} role="img" aria-label={status} />;
}

/** 범례 한 줄 */
export function GradLegend() {
  return (
    <span className="grad-legend tiny muted">
      <span><GradMark status="충족" /> 충족</span><span><GradMark status="진행" /> 진행</span><span><GradMark status="미충족" /> 미충족</span><span><GradMark status="해당 없음" /> 해당 없음</span>
    </span>
  );
}
