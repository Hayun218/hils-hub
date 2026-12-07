'use client';
// 화면 전환 양식(종이 한 장) 주소 (오더 U 패턴 1-4): 열면 주소에 params를 붙이고, 브라우저 뒤로 = 목록, 앞으로 = 다시 열기.
// 적어 둔 글이 있으면(dirty) 뒤로 때 양식에 머물고 askLeave로 묻는다. 화면의 "← 목록"으로 닫으면 붙인 한 칸을 되돌려 뒤로 기록이 쌓이지 않게.
// 면담 일지(?form=1) · 학교생활기록부(?student=…&year=…)가 같이 쓴다.
import { useEffect, useRef } from 'react';

type Opts = {
  /** 양식이 열려 있는가 */
  open: boolean;
  /** 열려 있을 때 주소에 둘 값. 첫 키가 있으면 "양식 주소"로 본다 */
  params: Record<string, string>;
  /** 브라우저 뒤로로 목록에 왔을 때 (양식을 닫는다) */
  onBack: () => void;
  /** 앞으로 가기 · 주소로 바로 들어왔을 때 (그 값으로 양식을 연다) */
  onOpen: (q: URLSearchParams) => void;
  /** 적어 둔 글이 있는가 (없으면 묻지 않음) */
  dirty?: () => boolean;
  /** dirty일 때 뒤로 — 양식에 머문 채 묻는 창을 띄운다 */
  askLeave?: () => void;
};

export function useFormRoute({ open, params, onBack, onOpen, dirty, askLeave }: Opts) {
  const key = Object.keys(params)[0];
  const pushed = useRef(false);
  const openRef = useRef(open);
  const cb = useRef({ onBack, onOpen, dirty, askLeave });
  cb.current = { onBack, onOpen, dirty, askLeave };
  const sig = JSON.stringify(params);
  const urlWith = (p: Record<string, string>) => { const u = new URL(window.location.href); Object.entries(p).forEach(([k, v]) => u.searchParams.set(k, v)); return u.pathname + u.search; };
  const urlWithout = () => { const u = new URL(window.location.href); Object.keys(params).forEach(k => u.searchParams.delete(k)); return u.pathname + u.search; };

  // 처음: 주소에 양식 값이 있으면 그 양식을 연다 (새로 고침 · 링크)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (key && q.has(key) && !openRef.current) cb.current.onOpen(q);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    openRef.current = open;
    const has = new URLSearchParams(window.location.search).has(key);
    if (open && !has) { window.history.pushState(window.history.state, '', urlWith(params)); pushed.current = true; }
    else if (open && has && urlWith(params) !== window.location.pathname + window.location.search) window.history.replaceState(window.history.state, '', urlWith(params));
    else if (!open && has) {
      if (pushed.current) { pushed.current = false; window.history.back(); }
      else window.history.replaceState(window.history.state, '', urlWithout());
    }
  }, [open, sig]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onPop = () => {
      const q = new URLSearchParams(window.location.search);
      const inForm = q.has(key);
      if (inForm && !openRef.current) { pushed.current = true; cb.current.onOpen(q); return; }
      if (!openRef.current || inForm) return;
      if (cb.current.dirty?.()) { // 머물고 묻는다: 주소를 다시 양식으로
        window.history.pushState(window.history.state, '', urlWith(JSON.parse(sig))); pushed.current = true;
        cb.current.askLeave?.(); return;
      }
      pushed.current = false; cb.current.onBack();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [key, sig]); // eslint-disable-line react-hooks/exhaustive-deps
}
