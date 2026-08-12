'use client';

import { useEffect } from 'react';

/**
 * Service Worker を登録する。
 *
 * 本番でのみ登録する。開発中に登録すると、コードを直しても
 * 古い応答が返ることがあり、原因の切り分けが難しくなるため。
 * 登録に失敗しても画面は普通に使えるので、握りつぶさず警告だけ出す。
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker.register('/sw.js').catch((e) => {
      console.warn('Service Worker の登録に失敗しました:', e);
    });
  }, []);

  return null;
}
