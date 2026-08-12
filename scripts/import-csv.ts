/**
 * 旧スプレッドシートからのデータ移行
 *
 * 対象は 社員マスタ / 打刻 / 月次承認記録 / 設定_休日 の4種。
 * それ以外（日報・掲示板・アンケート等）は移行しない（docs/00-設計方針.md 参照）。
 *
 * 実行:
 *   npm run db:import -- --dir ./migration-csv --dry-run   # 書き込まずに確認
 *   npm run db:import -- --dir ./migration-csv             # 実際に取り込む
 *
 * 【冪等】すべて upsert なので、同じCSVを何度流しても結果は同じ。
 * 途中で失敗しても直して流し直せる。
 *
 * 見出し名は候補を複数受け付ける。実際の書き出しと合わない場合は
 * そのファイルの見出し一覧を出すので、下の CANDIDATES に足すこと。
 */
import 'dotenv/config';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaNeon } from '@prisma/adapter-neon';
import { neonConfig } from '@neondatabase/serverless';
import ws from 'ws';
import { CsvError, toTable, type CsvTable } from '../src/lib/csv';
import {
  buildAttendanceRecords,
  indexByName,
  normalizeDate,
  normalizeTime,
  resolveApprover,
  type MigrationIssue,
  type RawAttendanceRow,
} from '../src/lib/migration';
import { calcWorkMinutes, formatMinutes, parseJstDate, parseJstLocalDateTime } from '../src/lib/time';

// 接続方式の理由は src/server/db.ts のコメントを参照（5432番ポートが塞がれているため）
neonConfig.webSocketConstructor = ws;

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL が設定されていません。.env を確認してください。');
}
const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString }) });

// ---------------------------------------------------------------------------
// 引数
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const dirIndex = args.indexOf('--dir');
const dir = dirIndex >= 0 ? args[dirIndex + 1] : './migration-csv';

/** 論理項目 → CSV見出しの候補。実際の書き出しに合わせて増やす */
const CANDIDATES = {
  code: ['社員コード', 'コード', '社員番号', 'ID'],
  name: ['氏名', '名前', '社員名'],
  department: ['部署', '部署名', '所属部署'],
  office: ['拠点', '拠点名', '事業所', '営業所'],
  approver: ['承認者', '第1承認者', '第一承認者', '上長'],
  stampName: ['承認印', '承認印表示名', '印字名', '表示名'],
  email: ['メール', 'メールアドレス', 'Email'],
  date: ['日付', '年月日'],
  dayTypeLabel: ['種別', '打刻種別', '区分'],
  clockIn: ['出勤時刻', '出勤', '出社時刻'],
  clockOut: ['退勤時刻', '退勤', '退社時刻'],
  remarks: ['備考', 'メモ'],
  yearMonth: ['年月', '対象年月'],
  selfConfirmedBy: ['本人確認者', '担当者印', '本人確認'],
  selfConfirmedAt: ['本人確認日時', '本人確認日'],
  approvedBy: ['承認者', '承認者印'],
  approvedAt: ['承認日時', '承認日'],
  holidayType: ['種別', '休日種別', '区分'],
  holidayName: ['名称', '名前', '休日名'],
} as const;

type FieldKey = keyof typeof CANDIDATES;

/** 見出しの候補から実際に使われているものを1つ選ぶ */
function pick(table: CsvTable, field: FieldKey): string | null {
  return CANDIDATES[field].find((c) => table.headers.includes(c)) ?? null;
}

function require_(table: CsvTable, field: FieldKey, file: string): string {
  const found = pick(table, field);
  if (!found) {
    throw new CsvError(
      `${file}: 「${CANDIDATES[field].join(' / ')}」のいずれかの列が必要です。\n` +
        `  このファイルの見出し: ${table.headers.join(', ')}\n` +
        `  列名が違う場合は scripts/import-csv.ts の CANDIDATES に追加してください。`
    );
  }
  return found;
}

function readTable(file: string): CsvTable | null {
  const path = join(dir, file);
  if (!existsSync(path)) return null;
  return toTable(readFileSync(path, 'utf8'));
}

// ---------------------------------------------------------------------------
// 集計
// ---------------------------------------------------------------------------

type Report = {
  file: string;
  read: number;
  created: number;
  updated: number;
  skipped: number;
  issues: string[];
};

const reports: Report[] = [];

function newReport(file: string): Report {
  const r: Report = { file, read: 0, created: 0, updated: 0, skipped: 0, issues: [] };
  reports.push(r);
  return r;
}

// ---------------------------------------------------------------------------
// 1. 社員マスタ
// ---------------------------------------------------------------------------

/**
 * 取り込み後の社員一覧。
 *
 * dry-run では実際に社員を作らないため、DB を引くだけだと
 * 後続の打刻・承認がすべて「社員マスタにありません」になり、
 * 肝心の突合（合計勤務時間）が確認できない。
 * そこで「作られるはずの社員」も含めた状態をここで持ち回る。
 */
type EmployeeRegistry = {
  byCode: Map<string, string>;
  byName: Map<string, string[]>;
};

async function loadRegistry(): Promise<EmployeeRegistry> {
  const employees = await prisma.employee.findMany({
    select: { id: true, code: true, name: true },
  });
  return {
    byCode: new Map(employees.map((e) => [e.code, e.id])),
    byName: indexByName(employees),
  };
}

function addToRegistry(reg: EmployeeRegistry, code: string, name: string, id: string): void {
  reg.byCode.set(code, id);
  const key = name.replace(/[\s　]/g, '');
  const list = reg.byName.get(key) ?? [];
  if (!list.includes(id)) list.push(id);
  reg.byName.set(key, list);
}

async function importEmployees(registry: EmployeeRegistry): Promise<void> {
  const table = readTable('社員マスタ.csv');
  if (!table) {
    console.log('社員マスタ.csv が見つかりません。この工程は飛ばします。');
    return;
  }

  const report = newReport('社員マスタ.csv');
  const cCode = require_(table, 'code', '社員マスタ.csv');
  const cName = require_(table, 'name', '社員マスタ.csv');
  const cDept = pick(table, 'department');
  const cOffice = pick(table, 'office');
  const cStamp = pick(table, 'stampName');
  const cEmail = pick(table, 'email');
  const cApprover = pick(table, 'approver');

  report.read = table.rows.length;

  // 部署・拠点はマスタとして先に作る（旧版は社員行に名前が直接書かれていた）
  const deptNames = new Set<string>();
  const officeNames = new Set<string>();
  for (const row of table.rows) {
    if (cDept && row[cDept]) deptNames.add(row[cDept]);
    if (cOffice && row[cOffice]) officeNames.add(row[cOffice]);
  }

  const deptIds = new Map<string, string>();
  const officeIds = new Map<string, string>();

  for (const name of deptNames) {
    if (dryRun) {
      deptIds.set(name, 'dry-run');
      continue;
    }
    const d = await prisma.department.upsert({
      where: { name },
      create: { name },
      update: {},
    });
    deptIds.set(name, d.id);
  }
  for (const name of officeNames) {
    if (dryRun) {
      officeIds.set(name, 'dry-run');
      continue;
    }
    const o = await prisma.office.upsert({ where: { name }, create: { name }, update: {} });
    officeIds.set(name, o.id);
  }

  if (deptNames.size > 0) report.issues.push(`部署 ${deptNames.size} 件を確認・作成`);
  if (officeNames.size > 0) report.issues.push(`拠点 ${officeNames.size} 件を確認・作成`);

  // 1回目: 社員そのものを作る（承認者はまだ設定しない。相互参照があるため）
  for (const [i, row] of table.rows.entries()) {
    const code = row[cCode]?.trim();
    const name = row[cName]?.trim();

    if (!code || !name) {
      report.skipped += 1;
      report.issues.push(`${i + 2}行目: 社員コードか氏名が空のため飛ばしました。`);
      continue;
    }

    if (dryRun) {
      // 実際には作らないが、後続の工程が解決できるよう仮のIDで登録しておく
      if (registry.byCode.has(code)) report.updated += 1;
      else {
        report.created += 1;
        addToRegistry(registry, code, name, `dry:${code}`);
      }
      continue;
    }

    const data = {
      name,
      stampName: cStamp ? row[cStamp] || null : undefined,
      email: cEmail ? row[cEmail] || null : undefined,
      departmentId: cDept && row[cDept] ? deptIds.get(row[cDept]) : undefined,
      officeId: cOffice && row[cOffice] ? officeIds.get(row[cOffice]) : undefined,
    };

    const existing = await prisma.employee.findUnique({ where: { code } });
    if (existing) {
      await prisma.employee.update({ where: { code }, data });
      report.updated += 1;
    } else {
      const created = await prisma.employee.create({ data: { code, ...data } });
      addToRegistry(registry, code, name, created.id);
      report.created += 1;
    }
  }

  // 2回目: 承認者を氏名から引いて結ぶ
  if (!cApprover) {
    report.issues.push('承認者の列が無いため、承認者は設定していません。');
    return;
  }

  const { byCode, byName } = registry;

  for (const [i, row] of table.rows.entries()) {
    const code = row[cCode]?.trim();
    const approverName = row[cApprover]?.trim();
    if (!code || !approverName) continue;

    const { id, issue } = resolveApprover(approverName, byName);
    if (issue) {
      report.issues.push(`${i + 2}行目(${code}): ${issue}`);
      continue;
    }
    const selfId = byCode.get(code);
    if (id && selfId && id === selfId) {
      report.issues.push(`${i + 2}行目(${code}): 自分自身が承認者になっています。設定していません。`);
      continue;
    }
    if (!dryRun && id && selfId) {
      await prisma.employee.update({ where: { id: selfId }, data: { approverId: id } });
    }
  }
}

// ---------------------------------------------------------------------------
// 2. 休日設定
// ---------------------------------------------------------------------------

async function importHolidays(): Promise<void> {
  const table = readTable('休日設定.csv') ?? readTable('設定_休日.csv');
  if (!table) {
    console.log('休日設定.csv が見つかりません。この工程は飛ばします。');
    return;
  }

  const report = newReport('休日設定.csv');
  const cDate = require_(table, 'date', '休日設定.csv');
  const cType = pick(table, 'holidayType');
  const cName = pick(table, 'holidayName');
  report.read = table.rows.length;

  for (const [i, row] of table.rows.entries()) {
    const iso = normalizeDate(row[cDate] ?? '');
    if (!iso) {
      report.skipped += 1;
      report.issues.push(`${i + 2}行目: 日付を解釈できません（${row[cDate]}）。`);
      continue;
    }

    const label = (cType ? row[cType] : '') ?? '';
    const type = label.includes('法定')
      ? 'LEGAL'
      : label.includes('祝')
        ? 'PUBLIC'
        : 'COMPANY';

    if (dryRun) {
      report.created += 1;
      continue;
    }

    const date = parseJstDate(iso)!;
    const normalized = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    );
    const existing = await prisma.holidaySetting.findUnique({ where: { date: normalized } });

    await prisma.holidaySetting.upsert({
      where: { date: normalized },
      create: { date: normalized, type, name: cName ? row[cName] || null : null },
      update: { type, name: cName ? row[cName] || null : null },
    });

    if (existing) report.updated += 1;
    else report.created += 1;
  }
}

// ---------------------------------------------------------------------------
// 3. 打刻
// ---------------------------------------------------------------------------

async function importAttendance(registry: EmployeeRegistry): Promise<number> {
  const table = readTable('打刻.csv') ?? readTable('打刻データ_全体.csv');
  if (!table) {
    console.log('打刻.csv が見つかりません。この工程は飛ばします。');
    return 0;
  }

  const report = newReport('打刻.csv');
  const cDate = require_(table, 'date', '打刻.csv');
  const cCode = require_(table, 'code', '打刻.csv');
  const cIn = pick(table, 'clockIn');
  const cOut = pick(table, 'clockOut');
  const cType = pick(table, 'dayTypeLabel');
  const cRemarks = pick(table, 'remarks');
  report.read = table.rows.length;

  const raw: RawAttendanceRow[] = table.rows.map((row, i) => ({
    date: row[cDate] ?? '',
    code: row[cCode] ?? '',
    clockIn: cIn ? (row[cIn] ?? '') : '',
    clockOut: cOut ? (row[cOut] ?? '') : '',
    dayTypeLabel: cType ? (row[cType] ?? '') : '',
    remarks: cRemarks ? (row[cRemarks] ?? '') : '',
    lineNo: i + 2,
  }));

  const { records, issues } = buildAttendanceRecords(raw);
  pushIssues(report, issues);

  const merged = records.filter((r) => r.mergedFromNextDay).length;
  if (merged > 0) {
    report.issues.push(`日跨ぎ勤務 ${merged} 件を1日の記録にまとめました。`);
  }

  const byCode = registry.byCode;

  let totalMinutes = 0;
  const unknownCodes = new Set<string>();

  for (const rec of records) {
    const employeeId = byCode.get(rec.code);
    if (!employeeId) {
      unknownCodes.add(rec.code);
      report.skipped += 1;
      continue;
    }

    const workMinutes = calcWorkMinutes(rec.clockInAt, rec.clockOutAt);
    if (workMinutes) totalMinutes += workMinutes;

    if (dryRun) {
      report.created += 1;
      continue;
    }

    const workDate = new Date(`${rec.date}T00:00:00.000Z`);
    const existing = await prisma.attendanceRecord.findUnique({
      where: { employeeId_workDate: { employeeId, workDate } },
    });

    const saved = await prisma.attendanceRecord.upsert({
      where: { employeeId_workDate: { employeeId, workDate } },
      create: {
        employeeId,
        workDate,
        dayType: rec.dayType,
        workMinutes,
        remarks: rec.remarks,
      },
      update: {
        dayType: rec.dayType,
        workMinutes,
        remarks: rec.remarks,
        deletedAt: null,
      },
    });

    // 旧版は1日に1組の出退勤しか持てなかったため、勤務は1回分として取り込む。
    // 何度流しても増えないよう、いったん消してから作り直す。
    await prisma.attendanceSession.deleteMany({ where: { attendanceRecordId: saved.id } });

    if (rec.clockInAt || rec.clockOutAt) {
      await prisma.attendanceSession.create({
        data: {
          attendanceRecordId: saved.id,
          kind: 'REGULAR',
          clockInAt: rec.clockInAt,
          clockOutAt: rec.clockOutAt,
          workMinutes,
        },
      });
    }

    if (existing) report.updated += 1;
    else report.created += 1;
  }

  if (unknownCodes.size > 0) {
    report.issues.push(
      `社員マスタに無い社員コード ${unknownCodes.size} 件の打刻を飛ばしました: ${[...unknownCodes].slice(0, 10).join(', ')}${unknownCodes.size > 10 ? ' …' : ''}`
    );
  }

  return totalMinutes;
}

// ---------------------------------------------------------------------------
// 4. 月次承認記録
// ---------------------------------------------------------------------------

async function importApprovals(registry: EmployeeRegistry): Promise<void> {
  const table = readTable('月次承認記録.csv') ?? readTable('月次承認記録_個人.csv');
  if (!table) {
    console.log('月次承認記録.csv が見つかりません。この工程は飛ばします。');
    return;
  }

  const report = newReport('月次承認記録.csv');
  const cYm = require_(table, 'yearMonth', '月次承認記録.csv');
  const cCode = require_(table, 'code', '月次承認記録.csv');
  const cSelfBy = pick(table, 'selfConfirmedBy');
  const cSelfAt = pick(table, 'selfConfirmedAt');
  const cAppBy = pick(table, 'approvedBy');
  const cAppAt = pick(table, 'approvedAt');
  report.read = table.rows.length;

  const { byCode, byName } = registry;

  for (const [i, row] of table.rows.entries()) {
    const code = row[cCode]?.trim();
    const ym = (row[cYm] ?? '').trim().replace(/\//g, '-').slice(0, 7);

    if (!code || !/^\d{4}-\d{2}$/.test(ym)) {
      report.skipped += 1;
      report.issues.push(`${i + 2}行目: 社員コードまたは年月を解釈できません（${row[cYm]}）。`);
      continue;
    }

    const employeeId = byCode.get(code);
    if (!employeeId) {
      report.skipped += 1;
      report.issues.push(`${i + 2}行目: 社員コード ${code} が社員マスタにありません。`);
      continue;
    }

    const selfId = cSelfBy ? resolveApprover(row[cSelfBy] ?? '', byName).id : null;
    const approvedId = cAppBy ? resolveApprover(row[cAppBy] ?? '', byName).id : null;
    const selfAt = cSelfAt ? toDateTime(row[cSelfAt]) : null;
    const approvedAt = cAppAt ? toDateTime(row[cAppAt]) : null;

    if (dryRun) {
      report.created += 1;
      continue;
    }

    const existing = await prisma.monthlyApproval.findUnique({
      where: { employeeId_yearMonth: { employeeId, yearMonth: ym } },
    });

    const data = {
      selfConfirmedById: selfId,
      selfConfirmedAt: selfAt,
      approvedById: approvedId,
      approvedAt,
    };

    await prisma.monthlyApproval.upsert({
      where: { employeeId_yearMonth: { employeeId, yearMonth: ym } },
      create: { employeeId, yearMonth: ym, ...data },
      update: data,
    });

    if (existing) report.updated += 1;
    else report.created += 1;
  }
}

/** "2026/08/12 9:00:00" のような値を JST として解釈する */
function toDateTime(value: string | undefined): Date | null {
  const iso = normalizeDate(value ?? '');
  if (!iso) return null;
  const time = normalizeTime(value ?? '') ?? '00:00';
  return parseJstLocalDateTime(`${iso}T${time}`) ?? null;
}

function pushIssues(report: Report, issues: MigrationIssue[]): void {
  // 同じ内容が大量に出ると読めないので種類ごとに件数でまとめる
  const grouped = new Map<string, number>();
  for (const issue of issues) {
    const key = issue.message.replace(/[:：].*$/, '');
    grouped.set(key, (grouped.get(key) ?? 0) + 1);
  }
  for (const [message, count] of grouped) {
    report.issues.push(`${message}（${count} 件）`);
  }
  for (const issue of issues.slice(0, 20)) {
    report.issues.push(`  ${issue.lineNo}行目 ${issue.code} ${issue.date}: ${issue.message}`);
  }
  if (issues.length > 20) {
    report.issues.push(`  （ほか ${issues.length - 20} 件は省略）`);
  }
}

// ---------------------------------------------------------------------------

async function main() {
  console.log(`移行元ディレクトリ: ${dir}`);
  console.log(dryRun ? '★ dry-run（データベースには書き込みません）\n' : '★ 実行モード（書き込みます）\n');

  if (!existsSync(dir)) {
    throw new Error(
      `ディレクトリが見つかりません: ${dir}\n` +
        'スプレッドシートを CSV で書き出し、次の名前で置いてください:\n' +
        '  社員マスタ.csv / 打刻.csv / 月次承認記録.csv / 休日設定.csv'
    );
  }

  const registry = await loadRegistry();

  await importEmployees(registry);
  await importHolidays();
  const totalMinutes = await importAttendance(registry);
  await importApprovals(registry);

  console.log('\n===== 取り込み結果 =====');
  for (const r of reports) {
    console.log(`\n【${r.file}】`);
    console.log(`  読み込み: ${r.read} 行 / 新規: ${r.created} / 更新: ${r.updated} / 飛ばした: ${r.skipped}`);
    for (const issue of r.issues) console.log(`  - ${issue}`);
  }

  console.log('\n===== 突合用の数値 =====');
  console.log(`  取り込んだ打刻の合計勤務時間: ${formatMinutes(totalMinutes)}（${totalMinutes} 分）`);
  console.log('  スプレッドシート側の合計と一致するか確認してください。');

  if (dryRun) {
    console.log('\n※ dry-run のため書き込んでいません。問題がなければ --dry-run を外して再実行してください。');
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch(async (e) => {
    console.error('\n移行に失敗しました:');
    console.error(e instanceof Error ? e.message : e);
    await prisma.$disconnect();
    process.exit(1);
  });
