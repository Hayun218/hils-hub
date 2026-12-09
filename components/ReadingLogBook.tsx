'use client';
// 독서록 읽기 모양 = 책 한 권 (개발자 12/9 「하나의 책처럼」, B-61). 학생 상세 · 교직원 학생 자료 펼침이 같이 쓴다.
// 표지(분야 → 제목 → 지은이 · 출판사 → 선 → 읽은 기간 · 상태) → 차례(점선 채움, 누르면 그 챕터로) → 챕터마다 한 쪽(제 N 장 · 이름 · 읽은 날 · 본문)
// → 맺음(인상 깊은 구절은 노란 강조선 인용) → 책 뒤에 끼운 쪽지처럼 교사 피드백. 서식 칸은 lib/readingLog.ts 한 벌. 인쇄하면 이 모양 그대로 A4.
import type React from 'react';
import type { Submission } from '@/lib/types';
import { CLOSE_FIELDS, READING_FIELDS, chapterText } from '@/lib/readingLog';
import { Badge } from './ui';

export type BookData = Pick<Submission, 'id' | 'title' | 'author' | 'content' | 'chapters' | 'totalChapters' | 'doneAt' | 'feedback' | 'feedbackAt' | 'fileId' | 'fileName'> & { feedbackName?: string; web?: boolean };

const paras = (t: string) => t.split(/\n\s*\n/).map(x => x.replace(/^\n+|\n+$/g, '')).filter(Boolean);

export default function ReadingLogBook({ x, student, file, children }: {
  x: BookData;
  student?: boolean; // 학생 화면 말투 (빈 쪽지 문장)
  file?: React.ReactNode; // 올린 파일 열기 (화면마다 다름)
  children?: React.ReactNode; // 쪽지 아래 (교직원: 피드백 입력)
}) {
  const c = x.content || {};
  const chapters = (x.chapters || []).map(ch => ({ ...ch, text: chapterText(ch) })).filter(ch => ch.name || ch.date || ch.text);
  const by = [c.author || x.author, c.publisher].filter(Boolean).join(' · ');
  const closing = CLOSE_FIELDS.filter(f => c[f.key]);
  const quote = CLOSE_FIELDS.find(f => f.key === 'quote')!;
  const oldSummary = READING_FIELDS.find(f => f.key === 'summary')!;
  const anchor = (id: string) => `rl-ch-${x.id}-${id}`;
  const go = (id: string) => document.getElementById(anchor(id))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (<>
    <article className="rl-book">
      <header className="rl-cover">
        {c.category && <p className="rl-kicker">{c.category}</p>}
        <h1 className="rl-cover-title">{c.title || x.title}</h1>
        {by && <p className="rl-cover-by">{by}</p>}
        <hr className="rl-rule" />
        <p className="rl-cover-meta">{c.period && <span>{c.period}</span>}<Badge tone={x.doneAt ? 'green' : 'line'}>{x.doneAt ? '완료' : '읽는 중'}</Badge></p>
      </header>

      {chapters.length > 0 && <nav className="rl-toc" aria-label="차례">
        <p className="rl-kicker">차례</p>
        <ol>{chapters.map((ch, i) => (
          <li key={ch.id}><button type="button" onClick={() => go(ch.id)}>
            <span className="rl-toc-n">{i + 1}</span><span className="rl-toc-name">{ch.name || `${i + 1}번째 챕터`}</span><span className="rl-toc-dots" aria-hidden /><span className="rl-toc-date">{ch.date}</span>
          </button></li>
        ))}</ol>
        {x.totalChapters ? <p className="rl-toc-total">{chapters.length} / {x.totalChapters}장</p> : null}
      </nav>}

      {c.summary && <section className="rl-page"><p className="rl-kicker">{oldSummary.label}</p>{paras(c.summary).map((t, k) => <p key={k} className="rl-text">{t}</p>)}</section>}

      {chapters.map((ch, i) => (
        <section key={ch.id} id={anchor(ch.id)} className="rl-page">
          {i > 0 && <p className="rl-sep" aria-hidden>·  ·  ·</p>}
          <p className="rl-kicker">제 {i + 1} 장</p>
          <h2 className="rl-page-title">{ch.name || `${i + 1}번째 챕터`}</h2>
          {ch.date && <p className="rl-page-date">{ch.date}</p>}
          {ch.text ? paras(ch.text).map((t, k) => <p key={k} className="rl-text">{t}</p>) : <p className="rl-text rl-blank">–</p>}
        </section>
      ))}

      {closing.length > 0 && <section className="rl-page rl-end">
        <p className="rl-sep" aria-hidden>·  ·  ·</p>
        <p className="rl-kicker">맺음</p>
        {c.quote && <blockquote className="rl-quote" aria-label={quote.label}>{c.quote}</blockquote>}
        {closing.filter(f => f.key !== 'quote').map(f => <div key={f.key} className="rl-end-item"><h3>{f.label}</h3>{paras(c[f.key]).map((t, k) => <p key={k} className="rl-text">{t}</p>)}</div>)}
      </section>}

      {x.fileId && file && <p className="rl-file">{file}</p>}

      <aside className="rl-note" aria-label="교사 피드백">
        <p className="rl-note-h">교사 피드백{x.feedback && <span>{x.feedbackName || '교사'} · {x.feedbackAt}</span>}</p>
        {x.feedback ? paras(x.feedback).map((t, k) => <p key={k} className="rl-text">{t}</p>) : <p className="rl-note-empty">{student ? '아직 받은 피드백이 없어요.' : '아직 교사 피드백이 없습니다.'}</p>}
      </aside>
    </article>
    {children}
  </>);
}
