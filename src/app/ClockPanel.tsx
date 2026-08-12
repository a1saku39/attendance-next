'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { recordLeaveAction, stampAction } from '@/server/actions/attendance';
import { initialActionState } from '@/server/actions/state';

type Geo = { lat: number; lng: number; accuracy?: number };

function Notice({ error, message }: { error: string | null; message: string | null }) {
  if (error) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {error}
      </p>
    );
  }
  if (message) {
    return (
      <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
        {message}
      </p>
    );
  }
  return null;
}

const TONE = {
  in: 'bg-emerald-600 hover:bg-emerald-700',
  out: 'bg-orange-600 hover:bg-orange-700',
  emergency: 'bg-rose-600 hover:bg-rose-700',
} as const;

function StampButton({
  intent,
  label,
  tone,
  small = false,
}: {
  intent: 'in' | 'out' | 'emergency';
  label: string;
  tone: keyof typeof TONE;
  small?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      className={`flex-1 rounded-xl px-4 font-bold text-white transition-colors disabled:opacity-50 ${
        small ? 'py-3 text-base' : 'py-6 text-lg'
      } ${TONE[tone]}`}
    >
      {pending ? '記録中…' : label}
    </button>
  );
}

function LeaveSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
    >
      {pending ? '登録中…' : '登録する'}
    </button>
  );
}

export function ClockPanel({
  today,
  working,
  showEmergency,
}: {
  today: string;
  /** 退勤していない勤務があるか */
  working: boolean;
  /** 一度退勤済みか。緊急出動の選択肢を出すかの判断に使う */
  showEmergency: boolean;
}) {
  const [stampState, stampFormAction] = useActionState(stampAction, initialActionState);
  const [leaveState, leaveFormAction] = useActionState(
    recordLeaveAction,
    initialActionState
  );

  const [geo, setGeo] = useState<Geo | null>(null);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [showDetails, setShowDetails] = useState(false);
  const [showLeave, setShowLeave] = useState(false);

  // 位置情報は明示的に押されたときだけ取得する（開いた瞬間に許可を求めない）
  function captureLocation() {
    if (!('geolocation' in navigator)) {
      setGeoStatus('error');
      return;
    }
    setGeoStatus('loading');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        setGeoStatus('idle');
      },
      () => setGeoStatus('error'),
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  return (
    <div className="space-y-6">
      <form action={stampFormAction} className="space-y-3">
        {geo ? (
          <>
            <input type="hidden" name="lat" value={geo.lat} />
            <input type="hidden" name="lng" value={geo.lng} />
            {geo.accuracy != null ? (
              <input type="hidden" name="accuracy" value={geo.accuracy} />
            ) : null}
          </>
        ) : null}

        <div className="flex gap-3">
          <StampButton intent="in" label="出勤" tone="in" />
          <StampButton intent="out" label="退勤" tone="out" />
        </div>

        {/* 一度退勤したあとに再度呼び出された場合の入口。
            勤務中は押しても新しい勤務にならないので出さない */}
        {showEmergency && !working ? (
          <div className="flex">
            <StampButton intent="emergency" label="緊急出動で出勤" tone="emergency" small />
          </div>
        ) : null}

        {working ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            勤務中です。退勤を押すと今の勤務が終わります。
          </p>
        ) : null}

        <Notice error={stampState.error} message={stampState.message} />

        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="text-sm text-slate-500 underline underline-offset-2"
        >
          {showDetails ? '詳細を閉じる' : '備考・時刻・位置情報を指定する'}
        </button>

        {showDetails ? (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
            <div>
              <label htmlFor="remarks" className="block text-sm font-medium text-slate-700">
                備考
              </label>
              <input
                id="remarks"
                name="remarks"
                type="text"
                maxLength={500}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="at" className="block text-sm font-medium text-slate-700">
                打刻時刻（空欄なら現在時刻）
              </label>
              <input
                id="at"
                name="at"
                type="datetime-local"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <button
                type="button"
                onClick={captureLocation}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-100"
              >
                {geoStatus === 'loading' ? '取得中…' : '現在地を添付'}
              </button>
              <p className="mt-1 text-xs text-slate-500">
                {geo
                  ? `位置情報を添付します（誤差 約${Math.round(geo.accuracy ?? 0)}m）`
                  : geoStatus === 'error'
                    ? '位置情報を取得できませんでした。位置情報なしで打刻できます。'
                    : '任意です。添付しなくても打刻できます。'}
              </p>
            </div>
          </div>
        ) : null}
      </form>

      <div className="border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={() => setShowLeave((v) => !v)}
          className="text-sm text-slate-500 underline underline-offset-2"
        >
          {showLeave ? '休暇の登録を閉じる' : '有給休暇・代休を登録する'}
        </button>

        {showLeave ? (
          <form action={leaveFormAction} className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-white p-4">
            <div>
              <label htmlFor="leaveDate" className="block text-sm font-medium text-slate-700">
                対象日
              </label>
              <input
                id="leaveDate"
                name="date"
                type="date"
                defaultValue={today}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="dayType" className="block text-sm font-medium text-slate-700">
                種別
              </label>
              <select
                id="dayType"
                name="dayType"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              >
                <option value="PAID_LEAVE">有給休暇</option>
                <option value="COMPENSATORY_LEAVE">代休</option>
              </select>
            </div>

            <div>
              <label htmlFor="leaveRemarks" className="block text-sm font-medium text-slate-700">
                備考
              </label>
              <input
                id="leaveRemarks"
                name="remarks"
                type="text"
                maxLength={500}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <Notice error={leaveState.error} message={leaveState.message} />
            <LeaveSubmit />
          </form>
        ) : null}
      </div>
    </div>
  );
}
