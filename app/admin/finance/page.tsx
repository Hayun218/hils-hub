'use client';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import Finance from '@/components/Finance';

export default function FinancePage() {
  const auth = useAuth();
  if (!can(auth.me, 'accounting')) {
    return <div className="page flat"><div className="page-head"><div><h1>재무</h1><p>재무는 회계 권한이 있는 교직원만 봅니다. 관리자에게 권한을 요청해 주세요.</p></div></div></div>;
  }
  return <div className="page flat"><Finance /></div>;
}
