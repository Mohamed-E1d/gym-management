'use client';

import { useEffect, useState } from 'react';

// بعد كل نشر، التبويب المفتوح من قبل ممكن يطلب ملفات JS قديمة اتشالت
// فيطلع ChunkLoadError ويوقع الصفحة. الحل: إعادة تحميل مرة واحدة تلقائيًا
// عشان المتصفح يجيب النسخة الجديدة، وبعدها لو الخطأ كرر نعرض زر إعادة المحاولة.
const CHUNK_ERROR = /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|error loading dynamically imported module/i;

export function useChunkReload(error: Error) {
  useEffect(() => {
    if (!CHUNK_ERROR.test(error?.message || '')) return;
    try {
      const key = 'iron-chunk-reload';
      const last = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - last < 30_000) return; // ما نعملش لوب إعادة تحميل
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, [error]);
}

export function ErrorFallback({ error, reset }: { error: Error; reset?: () => void }) {
  useChunkReload(error);
  const [ar, setAr] = useState(false);
  useEffect(() => {
    try { setAr(localStorage.getItem('iron-locale') === 'ar'); } catch { /* ignore */ }
  }, []);
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="flex min-h-[70vh] flex-col items-center justify-center gap-4 bg-[#0b0d10] px-6 text-center text-white">
      <p className="text-sm font-bold tracking-[0.3em] text-orange-500">IRON HOUSE</p>
      <h1 className="text-2xl font-extrabold">{ar ? 'حصلت مشكلة في تحميل الصفحة' : 'Something went wrong loading this page'}</h1>
      <p className="max-w-md text-sm text-white/70">
        {ar ? 'ممكن تكون نسخة قديمة مفتوحة عندك. جرّب إعادة التحميل وهتشتغل.' : 'You may have an older version open. Reload and it should work.'}
      </p>
      <div className="flex gap-3">
        <button
          onClick={() => window.location.reload()}
          className="min-h-11 bg-orange-600 px-6 font-bold text-black [clip-path:polygon(0_0,100%_0,100%_calc(100%-10px),calc(100%-10px)_100%,0_100%)]"
        >
          {ar ? 'إعادة تحميل' : 'Reload page'}
        </button>
        {reset ? (
          <button onClick={reset} className="min-h-11 border border-white/30 px-6 font-bold">
            {ar ? 'حاول تاني' : 'Try again'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
