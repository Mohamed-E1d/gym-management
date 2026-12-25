import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/800.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './globals.css';
import { LocaleProvider } from '@/lib/i18n';

export const metadata: Metadata = {
  title: 'IRON HOUSE — Train Strong. Live Better.',
  description: 'Gym memberships, personal training, attendance and payments in one professional system.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* تطبيق الثيم قبل الرسم عشان ما يحصلش وميض */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('iron-theme')==='dark')document.documentElement.classList.add('dark');var l=localStorage.getItem('iron-locale');if(l==='ar'){document.documentElement.lang='ar';document.documentElement.dir='rtl'}}catch(e){}
window.addEventListener('error',function(e){var t=e&&e.target;var src=t&&(t.src||t.href);if(src&&src.indexOf('/_next/static/')>-1){try{var k='iron-chunk-reload';var last=Number(sessionStorage.getItem(k)||0);if(Date.now()-last>30000){sessionStorage.setItem(k,String(Date.now()));location.reload()}}catch(_){location.reload()}}},true);`,
          }}
        />
      </head>
      <body><LocaleProvider>{children}</LocaleProvider></body>
    </html>
  );
}
