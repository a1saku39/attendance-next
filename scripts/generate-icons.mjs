/**
 * PWA 用アイコンを生成する
 *
 * 外部の画像ライブラリを入れずに済ませるため、Node 標準の zlib だけで
 * PNG を組み立てている。図柄は単純な時計（円環＋長針・短針）で、
 * フォントを使わないため文字化けや環境差が起きない。
 *
 * 実行:  node scripts/generate-icons.mjs
 * 生成物は public/icons/ に置き、コミットする（ビルド時に生成しない）。
 */
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT_DIR = join(process.cwd(), 'public', 'icons');

/** 背景色（Tailwind slate-900）と前景色 */
const BG = [15, 23, 42];
const FG = [255, 255, 255];

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData) >>> 0);
  return Buffer.concat([len, typeAndData, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // フィルタなし
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // ビット深度
  ihdr[9] = 6; // カラータイプ RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * 図柄を描く。
 * ジャギーを抑えるため 3x3 のサブピクセルで塗りつぶし率を求める。
 *
 * @param size 一辺のピクセル数
 * @param inset 図柄を内側に寄せる割合（маスカブル用の余白）
 * @param rounded 背景の角を丸めるか（Apple 用は iOS 側が丸めるので false）
 */
function draw(size, { inset = 0, rounded = true } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const scale = 1 - inset * 2;

  const radiusOuter = size * 0.30 * scale;
  const ringWidth = size * 0.055 * scale;
  const radiusInner = radiusOuter - ringWidth;
  const cornerRadius = size * 0.22;

  // 針: 短針は 11 時方向、長針は 2 時方向（時計らしく見える角度）
  const hands = [
    { angle: -Math.PI / 2 - 0.5, length: radiusOuter * 0.55, half: size * 0.028 * scale },
    { angle: -Math.PI / 2 + 1.0, length: radiusOuter * 0.78, half: size * 0.022 * scale },
  ];

  const SUB = 3;
  const step = 1 / SUB;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bgHits = 0;
      let fgHits = 0;

      for (let sy = 0; sy < SUB; sy++) {
        for (let sx = 0; sx < SUB; sx++) {
          const px0 = x + (sx + 0.5) * step;
          const py0 = y + (sy + 0.5) * step;

          if (rounded && !insideRoundedRect(px0, py0, size, cornerRadius)) continue;
          bgHits++;

          const dx = px0 - c;
          const dy = py0 - c;
          const dist = Math.hypot(dx, dy);

          const onRing = dist <= radiusOuter && dist >= radiusInner;
          const onHand = hands.some((h) => nearSegment(dx, dy, h));

          if (onRing || onHand) fgHits++;
        }
      }

      const total = SUB * SUB;
      const alpha = Math.round((bgHits / total) * 255);
      const fgRatio = bgHits === 0 ? 0 : fgHits / bgHits;

      const i = (y * size + x) * 4;
      px[i] = Math.round(BG[0] + (FG[0] - BG[0]) * fgRatio);
      px[i + 1] = Math.round(BG[1] + (FG[1] - BG[1]) * fgRatio);
      px[i + 2] = Math.round(BG[2] + (FG[2] - BG[2]) * fgRatio);
      px[i + 3] = alpha;
    }
  }

  return px;
}

function insideRoundedRect(x, y, size, r) {
  if (x < r && y < r) return Math.hypot(x - r, y - r) <= r;
  if (x > size - r && y < r) return Math.hypot(x - (size - r), y - r) <= r;
  if (x < r && y > size - r) return Math.hypot(x - r, y - (size - r)) <= r;
  if (x > size - r && y > size - r) return Math.hypot(x - (size - r), y - (size - r)) <= r;
  return true;
}

/** 中心から伸びる針（線分）の太さ内に入っているか */
function nearSegment(dx, dy, hand) {
  const ex = Math.cos(hand.angle) * hand.length;
  const ey = Math.sin(hand.angle) * hand.length;
  const lenSq = ex * ex + ey * ey;
  let t = (dx * ex + dy * ey) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(dx - ex * t, dy - ey * t) <= hand.half;
}

const TARGETS = [
  { file: 'icon-192.png', size: 192, opts: {} },
  { file: 'icon-512.png', size: 512, opts: {} },
  // Android のアダプティブアイコン用。外周が切り取られるので内側に寄せる
  { file: 'icon-maskable-512.png', size: 512, opts: { inset: 0.12 } },
  // iOS は角丸を自分でかけるため、こちらは四角のまま出す
  { file: 'apple-icon-180.png', size: 180, opts: { rounded: false } },
];

mkdirSync(OUT_DIR, { recursive: true });

for (const t of TARGETS) {
  const png = encodePng(t.size, t.size, draw(t.size, t.opts));
  writeFileSync(join(OUT_DIR, t.file), png);
  console.log(`生成: public/icons/${t.file} (${t.size}x${t.size}, ${png.length} bytes)`);
}
