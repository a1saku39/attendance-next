import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 から、マイグレーション用の接続URLはスキーマではなくここに書く。
// アプリ実行時の接続は src/server/db.ts のドライバアダプタが担当する。
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: env('DATABASE_URL'),
  },
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
});
