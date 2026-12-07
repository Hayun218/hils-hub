'use client';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { LedgerTab } from '@/components/Accounting';
import { PageHead } from '@/components/ui';

export default function LedgerPage() {
  const auth = useAuth();
  if (!can(auth.me, 'accounting')) return <div className="page flat"><PageHead title="회계 장부" /><div className="callout red">회계 승인 권한이 있는 교직원만 봅니다.</div></div>;
  return (
    <div className="page flat">
      <PageHead title="회계 장부" />
      <LedgerTab />
    </div>
  );
}
