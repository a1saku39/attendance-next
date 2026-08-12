import { PrismaClient } from '@prisma/client';
import { PrismaNeon } from '@prisma/adapter-neon';
import { neonConfig } from '@neondatabase/serverless';
import ws from 'ws';

// Prisma 7 はドライバアダプタ経由で接続する。
//
// アダプタに Neon の serverless ドライバを使う理由:
// 社内ネットワークが PostgreSQL の 5432 番ポートを塞いでいるため、
// 通常の TCP 接続（@prisma/adapter-pg）では接続できない。
// serverless ドライバは WebSocket（443番ポート）で通信するので通る。
// サーバーレス環境へデプロイする場合もこちらが推奨構成になる。
//
// HTTP 版（PrismaNeonHttp）ではなく WebSocket 版を使うのは、
// 承認処理などで対話的トランザクションが必要なため。
//
// クライアントは「最初に使われた時」に作る（遅延初期化）。
// import しただけで接続を組み立てると、DB を触らない純粋関数を
// テストするだけでも DATABASE_URL が必須になってしまうため。

// Node 環境には WebSocket 実装を明示的に渡す必要がある
neonConfig.webSocketConstructor = ws;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      'DATABASE_URL が設定されていません。.env.example をコピーして .env を作成してください。'
    );
  }

  return new PrismaClient({
    adapter: new PrismaNeon({ connectionString }),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

function getClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrismaClient();
  }
  return globalForPrisma.prisma;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getClient();
    const value = Reflect.get(client, property) as unknown;
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
