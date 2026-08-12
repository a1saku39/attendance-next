/**
 * 開発用シードデータ
 *
 * 拠点マスタは本番でもそのまま使える実データ。
 * 部署・社員は動作確認用のダミーで、本番投入前に scripts/import-csv.ts で
 * 既存スプレッドシートから移行する。
 *
 * 実行:  npm run db:seed
 * 何度実行しても同じ結果になるよう upsert で書いている。
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaNeon } from '@prisma/adapter-neon';
import { neonConfig } from '@neondatabase/serverless';
import ws from 'ws';

// 接続方式の理由は src/server/db.ts のコメントを参照（5432番ポートが塞がれているため）
neonConfig.webSocketConstructor = ws;

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL が設定されていません。.env を確認してください。');
}

const prisma = new PrismaClient({
  adapter: new PrismaNeon({ connectionString }),
});

/** 全国拠点。北から順に並べている（sortOrder は画面の表示順） */
const OFFICES = [
  '札幌',
  '仙台',
  '東京',
  '新潟',
  '長野',
  '東海',
  '金沢',
  '京都',
  '大阪',
  '中四国',
  '福岡',
];

/** 開発用のダミー部署 */
const DEPARTMENTS = ['営業部', '技術部', '総務部'];

async function main() {
  console.log('シード投入を開始します...');

  // --- 拠点 -----------------------------------------------------------------
  for (const [index, name] of OFFICES.entries()) {
    await prisma.office.upsert({
      where: { name },
      update: { sortOrder: index },
      create: { name, sortOrder: index },
    });
  }
  console.log(`拠点: ${OFFICES.length} 件`);

  // --- 部署 -----------------------------------------------------------------
  for (const [index, name] of DEPARTMENTS.entries()) {
    await prisma.department.upsert({
      where: { name },
      update: { sortOrder: index },
      create: { name, sortOrder: index },
    });
  }
  console.log(`部署: ${DEPARTMENTS.length} 件`);

  // 本番データを誤って上書きしないよう、社員のダミー投入は開発時のみ
  if (process.env.NODE_ENV === 'production') {
    console.log('本番環境のためダミー社員の投入はスキップしました。');
    return;
  }

  // --- 社員（ダミー） --------------------------------------------------------
  const tokyo = await prisma.office.findUniqueOrThrow({ where: { name: '東京' } });
  const osaka = await prisma.office.findUniqueOrThrow({ where: { name: '大阪' } });
  const sapporo = await prisma.office.findUniqueOrThrow({ where: { name: '札幌' } });
  const sales = await prisma.department.findUniqueOrThrow({ where: { name: '営業部' } });
  const eng = await prisma.department.findUniqueOrThrow({ where: { name: '技術部' } });
  const admin = await prisma.department.findUniqueOrThrow({ where: { name: '総務部' } });

  // 承認者を先に作る（部下から approverId で参照するため）
  const manager = await prisma.employee.upsert({
    where: { code: '1001' },
    update: {},
    create: {
      code: '1001',
      name: '山田 太郎',
      officeId: tokyo.id,
      departmentId: sales.id,
      stampName: '山田',
      isAdmin: true,
    },
  });

  const osakaManager = await prisma.employee.upsert({
    where: { code: '1002' },
    update: {},
    create: {
      code: '1002',
      name: '佐藤 花子',
      officeId: osaka.id,
      departmentId: sales.id,
      stampName: '佐藤',
    },
  });

  const members = [
    { code: '1003', name: '鈴木 一郎', officeId: tokyo.id, departmentId: sales.id, approverId: manager.id },
    { code: '1004', name: '田中 次郎', officeId: tokyo.id, departmentId: eng.id, approverId: manager.id },
    { code: '1005', name: '高橋 三郎', officeId: osaka.id, departmentId: sales.id, approverId: osakaManager.id },
    { code: '1006', name: '伊藤 四郎', officeId: osaka.id, departmentId: eng.id, approverId: osakaManager.id },
    { code: '1007', name: '渡辺 五郎', officeId: sapporo.id, departmentId: sales.id, approverId: manager.id },
    { code: '1008', name: '中村 六子', officeId: sapporo.id, departmentId: admin.id, approverId: manager.id },
    { code: '1009', name: '小林 七海', officeId: tokyo.id, departmentId: admin.id, approverId: manager.id },
    { code: '1010', name: '加藤 八重', officeId: osaka.id, departmentId: admin.id, approverId: osakaManager.id },
  ];

  for (const m of members) {
    await prisma.employee.upsert({
      where: { code: m.code },
      update: {},
      create: m,
    });
  }
  console.log(`社員: ${members.length + 2} 件（ダミー）`);

  // --- 休日設定（2026年の主な祝日。動作確認用） -------------------------------
  const holidays: Array<[string, string]> = [
    ['2026-01-01', '元日'],
    ['2026-01-12', '成人の日'],
    ['2026-02-11', '建国記念の日'],
    ['2026-02-23', '天皇誕生日'],
    ['2026-04-29', '昭和の日'],
    ['2026-05-03', '憲法記念日'],
    ['2026-05-04', 'みどりの日'],
    ['2026-05-05', 'こどもの日'],
    ['2026-08-11', '山の日'],
    ['2026-11-03', '文化の日'],
    ['2026-11-23', '勤労感謝の日'],
  ];

  for (const [date, name] of holidays) {
    await prisma.holidaySetting.upsert({
      where: { date: new Date(`${date}T00:00:00Z`) },
      update: { name, type: 'PUBLIC' },
      create: { date: new Date(`${date}T00:00:00Z`), name, type: 'PUBLIC' },
    });
  }
  console.log(`休日設定: ${holidays.length} 件`);

  console.log('シード投入が完了しました。');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
