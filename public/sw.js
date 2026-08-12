/*
 * Service Worker
 *
 * ホーム画面に追加できる（インストール可能な）PWA として認識されるために置いている。
 * Chrome は fetch ハンドラを持つ Service Worker が無いとインストールを提案しない。
 *
 * 【意図的に何もキャッシュしていない】
 * このアプリは打刻・承認状況といった「今の状態」を扱うため、
 * 古い画面が残ると実際と食い違って事故になる。
 * 例えば退勤済みなのに未退勤の画面が出れば二重打刻を招く。
 * オフラインで使えても正しく打刻できるわけではない（サーバーに記録できない）ので、
 * 通信をそのまま通すだけにしてある。
 *
 * 将来オフライン対応が必要になった場合は、
 * 「打刻をローカルに貯めて後で送る」仕組みとセットで設計すること。
 * 画面だけキャッシュしても解決しない。
 */

self.addEventListener('install', () => {
  // 新しい版をすぐ有効にする（古い版が残って画面が食い違うのを防ぐ）
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // 素通し。キャッシュしない理由は上のコメントを参照
  event.respondWith(fetch(event.request));
});
