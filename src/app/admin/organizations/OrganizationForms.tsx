'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  createOrganizationAction,
  updateOrganizationAction,
} from '@/server/actions/admin';
import { initialActionState } from '@/server/actions/state';

export type OrgKind = 'office' | 'department';

export type OrgItem = {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  employeeCount: number;
};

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

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
    >
      {pending ? '保存中…' : label}
    </button>
  );
}

function AddForm({ kind, label }: { kind: OrgKind; label: string }) {
  const [state, formAction] = useActionState(createOrganizationAction, initialActionState);

  return (
    <form action={formAction} className="space-y-3 border-t border-slate-100 pt-4">
      <input type="hidden" name="kind" value={kind} />

      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
        <div>
          <label
            htmlFor={`new-${kind}-name`}
            className="block text-sm font-medium text-slate-700"
          >
            {label}名
          </label>
          <input
            id={`new-${kind}-name`}
            name="name"
            type="text"
            required
            maxLength={50}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
          />
        </div>

        <div>
          <label
            htmlFor={`new-${kind}-sortOrder`}
            className="block text-sm font-medium text-slate-700"
          >
            表示順
          </label>
          <input
            id={`new-${kind}-sortOrder`}
            name="sortOrder"
            type="number"
            min={0}
            max={9999}
            defaultValue={0}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
          />
        </div>

        <Submit label="追加する" />
      </div>

      <Notice error={state.error} message={state.message} />
    </form>
  );
}

function EditRow({ kind, item, label }: { kind: OrgKind; item: OrgItem; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(updateOrganizationAction, initialActionState);

  return (
    <li className="bg-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">
            {item.name}
            {!item.isActive ? (
              <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">
                使用しない
              </span>
            ) : null}
          </p>
          <p className="text-xs text-slate-500">
            表示順 {item.sortOrder} / 所属 {item.employeeCount} 名
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
        >
          {open ? '閉じる' : '編集'}
        </button>
      </div>

      {open ? (
        <form action={formAction} className="space-y-3 border-t border-slate-100 px-4 py-4">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="id" value={item.id} />

          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <div>
              <label
                htmlFor={`name-${item.id}`}
                className="block text-sm font-medium text-slate-700"
              >
                {label}名
              </label>
              <input
                id={`name-${item.id}`}
                name="name"
                type="text"
                defaultValue={item.name}
                required
                maxLength={50}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor={`sortOrder-${item.id}`}
                className="block text-sm font-medium text-slate-700"
              >
                表示順
              </label>
              <input
                id={`sortOrder-${item.id}`}
                name="sortOrder"
                type="number"
                min={0}
                max={9999}
                defaultValue={item.sortOrder}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={item.isActive}
              className="size-4"
            />
            使用する
          </label>
          <p className="text-xs text-slate-500">
            チェックを外すと新規の選択肢から外れます。既に所属している
            {item.employeeCount > 0 ? ` ${item.employeeCount} 名の` : ''}社員の所属はそのまま残ります。
          </p>

          <Notice error={state.error} message={state.message} />
          <Submit label="保存する" />
        </form>
      ) : null}
    </li>
  );
}

export function OrganizationSection({
  kind,
  label,
  items,
}: {
  kind: OrgKind;
  label: string;
  items: OrgItem[];
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-base font-bold text-slate-900">{label}マスタ</h2>
      <p className="mt-0.5 text-sm text-slate-500">
        {items.length} 件（うち使用中 {items.filter((i) => i.isActive).length} 件）
      </p>

      {items.length > 0 ? (
        <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-lg ring-1 ring-slate-200">
          {items.map((item) => (
            <EditRow key={item.id} kind={kind} item={item} label={label} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          まだ登録されていません。
        </p>
      )}

      <div className="mt-4">
        <AddForm kind={kind} label={label} />
      </div>
    </section>
  );
}
