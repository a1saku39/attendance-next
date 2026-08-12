/**
 * CSV パーサ（純粋関数）
 *
 * 移行のためだけに外部ライブラリを増やしたくないので自前で持つ。
 * RFC 4180 に沿って、引用符・引用符内の改行とカンマ・二重引用符を扱う。
 *
 * 移行元は Google スプレッドシートからの書き出しを想定しているが、
 * Excel を経由すると BOM が付くことがあるため取り除く。
 */

/** 先頭の BOM を落とす。Excel 経由の CSV に付いてくる */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * CSV 本文を二次元配列にする。
 * 空行は読み飛ばす（末尾の改行で空の行が増えるのを防ぐため）。
 */
export function parseCsv(text: string): string[][] {
  const src = stripBom(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  const pushField = () => {
    row.push(field);
    field = '';
  };

  const pushRow = () => {
    pushField();
    // 空行（列がひとつで中身も空）は捨てる
    if (!(row.length === 1 && row[0].trim() === '')) rows.push(row);
    row = [];
  };

  while (i < src.length) {
    const ch = src[i];

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      pushField();
      i += 1;
      continue;
    }
    if (ch === '\r') {
      // CRLF も LF も行区切りとして扱う
      if (src[i + 1] === '\n') i += 1;
      pushRow();
      i += 1;
      continue;
    }
    if (ch === '\n') {
      pushRow();
      i += 1;
      continue;
    }

    field += ch;
    i += 1;
  }

  // 最後の行に改行が無い場合の取りこぼしを防ぐ
  if (field !== '' || row.length > 0) pushRow();

  return rows;
}

export type CsvTable = {
  headers: string[];
  rows: Record<string, string>[];
};

export class CsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvError';
  }
}

/**
 * 1行目を見出しとして表に変換する。
 *
 * 見出しは前後の空白を落として突き合わせる。スプレッドシートから
 * 書き出すと見出しに全角空白が混ざっていることがあるため。
 */
export function toTable(text: string, required: string[] = []): CsvTable {
  const raw = parseCsv(text);
  if (raw.length === 0) {
    throw new CsvError('CSV が空です。');
  }

  const headers = raw[0].map((h) => h.replace(/[\s　]+/g, ''));
  const missing = required.filter((r) => !headers.includes(r));

  if (missing.length > 0) {
    throw new CsvError(
      `見出しが見つかりません: ${missing.join(', ')}\n` +
        `このファイルの見出し: ${headers.join(', ')}`
    );
  }

  const rows = raw.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = (cells[idx] ?? '').trim();
    });
    return record;
  });

  return { headers, rows };
}
