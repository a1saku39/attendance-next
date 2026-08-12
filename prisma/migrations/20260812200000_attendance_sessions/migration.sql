-- 同じ日に複数回の出退勤（緊急出動）を記録できるようにする
--
-- これまで出勤・退勤の時刻は attendance_records が1組だけ持っていたため、
-- 緊急で呼び出されて再度勤務した分を記録できなかった。
-- 時刻を attendance_sessions へ移し、1日に複数持てるようにする。
-- 「1社員1日1行」という重複行対策の一意制約は attendance_records 側に残す。
--
-- 【順序が重要】既存の打刻をセッションへ移してから旧列を削除する。
-- 自動生成される差分は削除が先になっており、そのまま流すとデータが消える。

-- CreateEnum
CREATE TYPE "SessionKind" AS ENUM ('REGULAR', 'EMERGENCY');

-- CreateTable
CREATE TABLE "attendance_sessions" (
    "id" TEXT NOT NULL,
    "attendanceRecordId" TEXT NOT NULL,
    "kind" "SessionKind" NOT NULL DEFAULT 'REGULAR',
    "clockInAt" TIMESTAMP(3),
    "clockOutAt" TIMESTAMP(3),
    "workMinutes" INTEGER,
    "clockInLocation" JSONB,
    "clockOutLocation" JSONB,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendance_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attendance_sessions_attendanceRecordId_idx" ON "attendance_sessions"("attendanceRecordId");

-- AddForeignKey
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_attendanceRecordId_fkey"
  FOREIGN KEY ("attendanceRecordId") REFERENCES "attendance_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 既存の打刻を1件のセッションへ移す。
-- 時刻を持たない日（有給・代休など）はセッションを作らない。
INSERT INTO "attendance_sessions" (
    "id", "attendanceRecordId", "kind",
    "clockInAt", "clockOutAt", "workMinutes",
    "clockInLocation", "clockOutLocation",
    "createdAt", "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    r."id",
    'REGULAR',
    r."clockInAt",
    r."clockOutAt",
    r."workMinutes",
    r."clockInLocation",
    r."clockOutLocation",
    r."createdAt",
    r."updatedAt"
FROM "attendance_records" r
WHERE r."clockInAt" IS NOT NULL OR r."clockOutAt" IS NOT NULL;

-- 移し終えたので旧列を削除する
ALTER TABLE "attendance_records"
  DROP COLUMN "clockInAt",
  DROP COLUMN "clockInLocation",
  DROP COLUMN "clockOutAt",
  DROP COLUMN "clockOutLocation";
