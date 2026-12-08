import './tokens.css';
import './globals.css';
import './system.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { HubProvider } from '@/lib/store';
import { AuthProvider } from '@/lib/auth';
import Shell from '@/components/Shell';
import Toaster from '@/components/Toaster';
import DiscardAskHost from '@/components/DiscardAsk';
import ModalFocus from '@/components/ModalFocus';

export const metadata: Metadata = {
  title: 'HILS Hub',
  description: 'HILS 학칙 기반 학교 운영 시스템 (시안)',
  icons: { icon: [{ url: '/hils-emblem.svg', type: 'image/svg+xml' }, { url: '/hils-logo.png', type: 'image/png' }], apple: '/icons/apple-touch-icon.png' },
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'HILS', statusBarStyle: 'default' },
};

// 휴대폰에서 화면 너비에 맞추고, 주소창 색을 학교 색으로
// viewportFit cover: 아이폰에서 env(safe-area-inset-*)가 실제 값이 되어 아래 탭이 홈 표시줄 위로 올라간다 (하윤 2026-12-08). 확대 금지 옵션은 넣지 않는다
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffffff', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        {/* 왼쪽 메뉴 접힘 상태를 그리기 전에 적용 (새로고침 때 펼쳤다 접히는 깜빡임 방지) */}
        <script dangerouslySetInnerHTML={{ __html: "try{document.documentElement.dataset.side=localStorage.getItem('hils-hub-side-collapsed')==='1'?'collapsed':'open'}catch(e){}" }} />
      </head>
      <body>
        <AuthProvider>
          <HubProvider>
            <Shell>{children}</Shell>
          </HubProvider>
          <Toaster />
          <DiscardAskHost />
          <ModalFocus />
        </AuthProvider>
      </body>
    </html>
  );
}
