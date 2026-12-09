'use client';
// 예산 · 결산 (회계 권한, 개발자 12/9 범위 추가 15: 수납은 학생 교육비만, 학교 돈 흐름은 이 화면으로).
// 탭: 거래 내역(은행 파일 올리기 · 출금 분류 · 지원사업) · 예산(지원사업별 포함) · 결산. 계산 · 저장 · 문구는 components/Finance.tsx 그대로 쓴다.
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { useHub } from '@/lib/store';
import { today as kstToday } from '@/lib/rules';
import { fiscalMonths, schoolYearOf } from '@/lib/budget';
import { ListTabs, Select } from '@/components/ui';
import { BudgetTab, CloseTab, TxTab } from '@/components/Finance';

type Tab = '거래 내역' | '예산' | '결산';
const monthLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;

export default function BudgetPage() {
  const auth = useAuth();
  if (!can(auth.me, 'accounting')) {
    return <div className="page flat"><div className="page-head"><div><h1>예산 · 결산</h1><p>예산 · 결산은 회계 권한이 있는 교직원만 봅니다. 관리자에게 권한을 요청해 주세요.</p></div></div></div>;
  }
  return <BudgetBody />;
}

function BudgetBody() {
  const hub = useHub();
  const today = kstToday();
  const start = hub.schoolInfo?.fiscalStartMonth ?? 1;
  const months = fiscalMonths(today, start);
  const thisYear = schoolYearOf(today, start);
  const [tab, setTab] = useState<Tab>('거래 내역');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(thisYear);
  const name = (id?: string) => hub.students.find(s => s.id === id)?.name || '–';
  return (
    <div className="page flat">
      <div className="page-head"><div><h1>예산 · 결산</h1></div></div>
      <div className="fin-tabs"><ListTabs<Tab> value={tab} onChange={setTab} items={[
        { key: '거래 내역', short: '거래' }, // 숫자 없음: 올리기 구역이 늘 있어 빈 탭이 아니다
        { key: '예산' },
        { key: '결산' },
      ]} /></div>
      {/* 기간은 탭 줄 바로 아래 첫 줄 왼쪽(수납과 같은 자리): 거래 내역 · 결산 = 달, 예산 = 학년도 */}
      <div className="period-bar fin-period">
        {tab === '예산'
          ? <Select title="학년도" value={String(year)} onChange={v => setYear(Number(v))} options={[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map(y => ({ value: String(y), label: `${y}학년도` }))} />
          : <Select title="달" value={month} onChange={setMonth} options={months.map(m => ({ value: m, label: monthLabel(m) }))} />}
      </div>
      {tab === '거래 내역' && <TxTab month={month} name={name} />}
      {tab === '예산' && <BudgetTab year={year} />}
      {tab === '결산' && <CloseTab month={month} today={today} />}
    </div>
  );
}
