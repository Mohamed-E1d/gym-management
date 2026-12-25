import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/800.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './globals.css';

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
            __html: `try{if(localStorage.getItem('iron-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
