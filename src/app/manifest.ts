import type { MetadataRoute } from 'next';

/**
 * PWA マニフェスト
 *
 * スマホのホーム画面に追加してアプリのように使えるようにする。
 * ネイティブアプリではなく、あくまでこの Web アプリを全画面で開くだけ。
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '勤怠管理',
    short_name: '勤怠',
    description: '出退勤の打刻と月次承認',
    start_url: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#0f172a',
    lang: 'ja',
    orientation: 'portrait',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        // Android のアダプティブアイコン。外周が切り取られるため余白付きの図柄
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
