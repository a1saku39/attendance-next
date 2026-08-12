import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 から、マイグレーション用の接続URLはスキーマではなくここに書く。
// アプリ実行時の接続は src/server/db.ts のドライバアダプタが担当する。
//
// ここは DATABASE_URL ではなく DIRECT_URL を使う。
// Neon の Pooled 接続は PgBouncer のトランザクションモードで動いており、
// マイグレーション（DDL・アドバイザリロック）が通らないため。
//   DATABASE_URL … Pooled。アプリ実行時のクエリ用（src/server/db.ts, prisma/seed.ts）
//   DIRECT_URL   … 直接接続。Prisma CLI のマイグレーション用（ここ）
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: env('DIRECT_URL'),
  },
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
});
