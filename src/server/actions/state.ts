/**
 * サーバーアクションの結果を画面へ返すための共通の型。
 *
 * このファイルを 'use server' から切り離しているのは、
 * 'use server' が付いたファイルは非同期関数しかエクスポートできないため
 * （初期値のようなオブジェクトを置くとビルド時に弾かれる）。
 */
export type ActionState = {
  error: string | null;
  message: string | null;
};

export const initialActionState: ActionState = { error: null, message: null };
