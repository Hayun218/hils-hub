// 표를 이미지(PNG)로: 캔버스에 직접 그린다 (따로 패키지 없음). 카톡·문자로 보내기 좋은 깔끔한 명단 한 장.
// 색은 BI: 제목 deep, 머리 줄 옅은 deep 바탕, 줄 구분은 옅은 회색. 2배 해상도.

export async function tablePng(opts: { title: string; subtitle?: string; header: string[]; rows: string[][]; align?: ('left' | 'center')[] }): Promise<Blob> {
  const { title, subtitle, header, rows, align = [] } = opts;
  const font = (w: number, px: number) => `${w} ${px}px 'Pretendard Variable', Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif`;
  try { await document.fonts?.ready; } catch { /* 글꼴을 못 기다려도 그린다 */ }
  const S = 2, PAD = 32, ROW = 34, HEAD = 38, CELL = 14;
  const m = document.createElement('canvas').getContext('2d')!;
  const width = (t: string, w: number) => { m.font = font(w, 13.5); return m.measureText(t).width; };
  const cols = header.map((h, i) => Math.ceil(Math.max(width(h, 700), ...rows.map(r => width(r[i] || '', 400))) + CELL * 2));
  const tableW = cols.reduce((a, b) => a + b, 0);
  m.font = font(700, 22);
  const W = Math.max(tableW, m.measureText(title).width) + PAD * 2;
  const top = PAD + 30 + (subtitle ? 22 : 0) + 16;
  const H = top + HEAD + rows.length * ROW + PAD;

  const cv = document.createElement('canvas');
  cv.width = Math.ceil(W * S); cv.height = Math.ceil(H * S);
  const g = cv.getContext('2d')!;
  g.scale(S, S);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'middle';
  g.fillStyle = '#124046'; g.font = font(700, 22); g.fillText(title, PAD, PAD + 14);
  if (subtitle) { g.fillStyle = '#70737C'; g.font = font(400, 13); g.fillText(subtitle, PAD, PAD + 42); }

  // 머리 줄
  g.fillStyle = '#E7ECEC'; g.fillRect(PAD, top, tableW, HEAD);
  let x = PAD;
  header.forEach((h, i) => {
    g.fillStyle = '#124046'; g.font = font(700, 13.5);
    const a = align[i] || 'left';
    g.textAlign = a; g.fillText(h, a === 'center' ? x + cols[i] / 2 : x + CELL, top + HEAD / 2);
    x += cols[i];
  });
  // 본문
  rows.forEach((r, ri) => {
    const y = top + HEAD + ri * ROW;
    if (ri % 2 === 1) { g.fillStyle = '#F7F7F8'; g.fillRect(PAD, y, tableW, ROW); }
    let cx = PAD;
    r.forEach((v, i) => {
      g.fillStyle = '#171719'; g.font = font(i === 1 ? 600 : 400, 13.5);
      const a = align[i] || 'left';
      g.textAlign = a; g.fillText(v, a === 'center' ? cx + cols[i] / 2 : cx + CELL, y + ROW / 2);
      cx += cols[i];
    });
    g.fillStyle = '#E1E2E4'; g.fillRect(PAD, y + ROW - 1, tableW, 1);
  });
  g.fillStyle = '#124046'; g.fillRect(PAD, top + HEAD - 1, tableW, 1);
  g.textAlign = 'left';
  return new Promise(res => cv.toBlob(b => res(b!), 'image/png'));
}
