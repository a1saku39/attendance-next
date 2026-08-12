import { describe, expect, it } from 'vitest';
import { CsvError, parseCsv, stripBom, toTable } from './csv';

describe('parseCsv', () => {
  it('単純な CSV を読む', () => {
    expect(parseCsv('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('CRLF 改行を扱う', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('引用符の中のカンマを値として扱う', () => {
    expect(parseCsv('a,b\n"東京, 本社",2')).toEqual([
      ['a', 'b'],
      ['東京, 本社', '2'],
    ]);
  });

  it('引用符の中の改行を値として扱う', () => {
    expect(parseCsv('a,b\n"1行目\n2行目",x')).toEqual([
      ['a', 'b'],
      ['1行目\n2行目', 'x'],
    ]);
  });

  it('二重引用符をエスケープとして扱う', () => {
    expect(parseCsv('a\n"彼は""了解""と言った"')).toEqual([
      ['a'],
      ['彼は"了解"と言った'],
    ]);
  });

  it('末尾に改行が無くても最後の行を落とさない', () => {
    expect(parseCsv('a,b\n1,2')).toHaveLength(2);
  });

  it('空行は読み飛ばす', () => {
    expect(parseCsv('a\n\n1\n\n')).toEqual([['a'], ['1']]);
  });

  it('BOM を取り除く', () => {
    expect(stripBom('﻿a,b')).toBe('a,b');
    expect(parseCsv('﻿日付,社員コード')[0]).toEqual(['日付', '社員コード']);
  });
});

describe('toTable', () => {
  it('1行目を見出しとして表にする', () => {
    const t = toTable('社員コード,氏名\n1001,山田 太郎');
    expect(t.headers).toEqual(['社員コード', '氏名']);
    expect(t.rows).toEqual([{ 社員コード: '1001', 氏名: '山田 太郎' }]);
  });

  it('見出しの空白（全角含む）を無視して突き合わせる', () => {
    const t = toTable('社員 コード,氏　名\n1001,山田', ['社員コード', '氏名']);
    expect(t.rows[0]['社員コード']).toBe('1001');
  });

  it('値の前後の空白を落とす', () => {
    const t = toTable('a,b\n  1  ,  2  ');
    expect(t.rows[0]).toEqual({ a: '1', b: '2' });
  });

  it('列が足りない行は空文字で埋める', () => {
    const t = toTable('a,b,c\n1,2');
    expect(t.rows[0]).toEqual({ a: '1', b: '2', c: '' });
  });

  it('必要な見出しが無ければ、実際の見出しを添えて失敗する', () => {
    expect(() => toTable('氏名\n山田', ['社員コード'])).toThrow(CsvError);
    try {
      toTable('氏名\n山田', ['社員コード']);
    } catch (e) {
      expect((e as Error).message).toContain('社員コード');
      expect((e as Error).message).toContain('氏名');
    }
  });

  it('空の CSV は失敗する', () => {
    expect(() => toTable('')).toThrow(CsvError);
  });
});
