/**
 * マイグレーション適用（HTTPS 経由）
 *
 * 社内ネットワークが PostgreSQL の 5432 番ポートを塞いでいるため、
 * `prisma migrate deploy` が使えない環境向けの代替経路。
 * Neon の serverless ドライバ（WebSocket / 443番ポート）で接続して
 * prisma/migrations/ 配下の未適用SQLを順に流す。
 *
 * 適用状況は Prisma と同じ _prisma_migrations テーブルで管理するため、
 * 将来 5432 が開通したら `prisma migrate` にそのまま移行できる。
 *
 * 実行:  npm run db:migrate:http
 *
 * マイグレーションSQLの作り方（スキーマ変更後）:
 *   npx prisma migrate diff --from-schema <前回のschema> --to-schema prisma/schema.prisma --script
 *   → prisma/migrations/<timestamp>_<name>/migration.sql として保存
 */
import 'dotenv/config';
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool, neonConfig } from '@neondatabase/serverless';
import ws from 'ws';

// Node 環境では WebSocket 実装を明示する必要がある
neonConfig.webSocketConstructor = ws;

const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations');

// Prisma が管理に使うテーブル。定義は Prisma 本体と同じにしてある。
const CREATE_MIGRATIONS_TABLE = `
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id"                    VARCHAR(36) PRIMARY KEY NOT NULL,
  "checksum"              VARCHAR(64) NOT NULL,
  "finished_at"           TIMESTAMPTZ,
  "migration_name"        VARCHAR(255) NOT NULL,
  "logs"                  TEXT,
  "rolled_back_at"        TIMESTAMPTZ,
  "started_at"            TIMESTAMPTZ NOT NULL DEFAULT now(),
  "applied_steps_count"   INTEGER NOT NULL DEFAULT 0
);`;

function listMigrations(): { name: string; sql: string; checksum: string }[] {
  return readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .map((name) => {
      const sql = readFileSync(join(MIGRATIONS_DIR, name, 'migration.sql'), 'utf8');
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    });
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL が設定されていません。.env を確認してください。');
  }

  const pool = new Pool({ connectionString });
  const client = await pool.connect();

  try {
    await client.query(CREATE_MIGRATIONS_TABLE);

    const applied = new Set<string>(
      (
        await client.query<{ migration_name: string }>(
          'SELECT migration_name FROM "_prisma_migrations" WHERE rolled_back_at IS NULL'
        )
      ).rows.map((r) => r.migration_name)
    );

    const pending = listMigrations().filter((m) => !applied.has(m.name));

    if (pending.length === 0) {
      console.log('未適用のマイグレーションはありません。');
      return;
    }

    for (const m of pending) {
      console.log(`適用中: ${m.name}`);
      await client.query('BEGIN');
      try {
        await client.query(m.sql);
        await client.query(
          `INSERT INTO "_prisma_migrations"
             (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
           VALUES ($1, $2, $3, now(), now(), 1)`,
          [randomUUID(), m.checksum, m.name]
        );
        await client.query('COMMIT');
        console.log(`  完了: ${m.name}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      }
    }

    console.log(`\n${pending.length} 件のマイグレーションを適用しました。`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error('マイグレーションに失敗しました:', e instanceof Error ? e.message : e);
  process.exit(1);
});
