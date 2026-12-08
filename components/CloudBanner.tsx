'use client';
// 운영 모드 안내 띠: Supabase가 비어 있으면 관리자에게 "이 브라우저 기록 올리기", 저장 오류는 바로 알린다.
import { ask } from '@/components/ui';
import { askDo } from '@/lib/messages';
import { useState } from 'react';
import { useHub } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/permissions';
import { toast } from '@/lib/toast';

export default function CloudBanner() {
  const hub = useHub();
  const auth = useAuth();
  const [step, setStep] = useState('');
  const { status, message } = hub.cloud;
  if (status === 'ready' && !message) return null;
  if (status === 'error' || message) return <div className="demo-banner no-print cloud-error">Supabase 연결 문제: {message || '알 수 없는 오류'} · 새로고침해 보고, 계속되면 관리자에게 알려 주세요.</div>;
  if (status !== 'empty') return null;
  const admin = can(auth.me, 'admin');
  const upload = async () => {
    if (!await ask(askDo('이 브라우저의 기록을 Supabase로 올리시겠습니까?', '올리기', `학생 ${hub.students.length}명 등 기록과 파일을 모든 교사가 함께 보게 됩니다. 이 브라우저의 기록은 지우지 않습니다.`))) return;
    try { const m = await hub.cloud.upload(setStep); toast(m, 'ok'); setTimeout(() => location.reload(), 1500); }
    catch (e) { setStep(''); toast(`올리지 못했습니다: ${e instanceof Error ? e.message : e}`, 'error'); }
  };
  return (
    <div className="demo-banner no-print">
      Supabase가 아직 비어 있습니다. {admin
        ? <>화면의 기록은 이 브라우저에 저장된 기록입니다 (아직 저장되지 않음). <button className="btn sm primary" onClick={upload} disabled={!!step}>{step || '이 브라우저 기록을 Supabase로 올리기'}</button></>
        : '관리자가 기록을 올릴 때까지 기다려 주세요.'}
    </div>
  );
}
