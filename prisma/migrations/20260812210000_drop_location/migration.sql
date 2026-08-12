-- 打刻時の位置情報を持たないようにする
--
-- 旧GAS版は記録していたが、プライバシー上の懸念から機能ごと見送ることになった。
-- 列を残しておくと誤って再導入されるため、スキーマからも削除する。
-- 本番稼働前で、この列に実データは入っていない。

ALTER TABLE "attendance_sessions"
  DROP COLUMN IF EXISTS "clockInLocation",
  DROP COLUMN IF EXISTS "clockOutLocation";
