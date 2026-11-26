import type { Metadata, Viewport } from 'next';

import { config } from '@/lib/config';

import './globals.css';

const title = 'RariRoom 放映厅';
const description = 'RariRoom 的线上同步放映厅：一起看同一块屏幕，坐在同一间放映厅里。';

export const metadata: Metadata = {
  metadataBase: new URL(config.baseUrl),
  title: {
    default: title,
    template: '%s · RariRoom',
  },
  description,
  applicationName: 'RariRoom',
  authors: [{ name: 'ZERO' }],
  creator: 'ZERO',
  keywords: ['RariRoom', '放映厅', 'ZERO', '一起看', '哔哩哔哩'],
  openGraph: {
    type: 'website',
    locale: 'zh_CN',
    siteName: 'RariRoom',
    title,
    description,
    url: '/',
  },
  twitter: {
    card: 'summary',
    title,
    description,
  },
  alternates: { canonical: '/' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

// 防闪烁：首帧前按 localStorage / 系统偏好写入 data-theme，并同步 theme-color。
// 主题选择由 ThemeToggle 维护；这里只负责在 CSS 生效前把状态放好。
const noFlashScript = `(function(){try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark'){t=(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';}document.documentElement.setAttribute('data-theme',t);var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement('meta');m.setAttribute('name','theme-color');document.head.appendChild(m);}m.setAttribute('content',t==='dark'?'#131517':'#F8FAFC');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: noFlashScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
