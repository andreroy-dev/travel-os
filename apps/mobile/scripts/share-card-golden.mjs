#!/usr/bin/env node
/**
 * Golden image comparison for share cards (spec §10.6).
 *
 *   node scripts/share-card-golden.mjs --actual <dir> --expected <card-exports dir> [--threshold 0.1] [--max-diff 1.5] [--diff-out <dir>]
 *   npm run golden:share-cards -- --actual <dir> --expected <dir>
 *
 * Every image in --actual is matched by file name (basename without extension) to an image anywhere under
 * --expected. PNG is decoded in pure JS (node:zlib); JPEG is converted to PNG with macOS `sips` first, since
 * the repo has no JPEG decoder. The per-pixel test is pixelmatch's YIQ colour distance (same maths, no
 * dependency): a pixel "differs" when its delta exceeds threshold² × 35215. Defaults follow the spec:
 * threshold 0.1 and at most 1.5% differing pixels. Transparent pixels are blended onto white before comparing,
 * like pixelmatch does, so clear PNGs compare by what is visible. Pass/fail uses the full-size score only; the
 * "coarse%" column (same test after an 8× box downsample) is a hint: high coarse% means layout or content moved,
 * low coarse% with high diff% means mostly glyph rendering / anti-aliasing. "alpha≠" is the share of pixels
 * whose alpha differs by more than 64 (only meaningful for clear PNGs). Exits 1 if any pair fails or is unmatched.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

function parseArgs(argv) {
  const out = { threshold: 0.1, maxDiff: 1.5, actual: null, expected: null, diffOut: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    if (a === '--actual') { out.actual = v; i++; }
    else if (a === '--expected') { out.expected = v; i++; }
    else if (a === '--threshold') { out.threshold = Number(v); i++; }
    else if (a === '--max-diff') { out.maxDiff = Number(v); i++; }
    else if (a === '--diff-out') { out.diffOut = v; i++; }
    else if (a === '-h' || a === '--help') { out.help = true; }
  }
  return out;
}

// ---------- PNG decode / encode (8-bit, colour types 0, 2, 3, 4, 6; non-interlaced) ----------
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('not a PNG');
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  let palette = null, trns = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (bitDepth !== 8) throw new Error(`unsupported PNG bit depth ${bitDepth}`);
  if (interlace) throw new Error('interlaced PNG not supported');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported PNG colour type ${colorType}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rgba = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c; const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[x] = (line[x] + add) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const s = x * channels;
      if (colorType === 6) { rgba[o] = line[s]; rgba[o + 1] = line[s + 1]; rgba[o + 2] = line[s + 2]; rgba[o + 3] = line[s + 3]; }
      else if (colorType === 2) { rgba[o] = line[s]; rgba[o + 1] = line[s + 1]; rgba[o + 2] = line[s + 2]; rgba[o + 3] = 255; }
      else if (colorType === 0) { rgba[o] = rgba[o + 1] = rgba[o + 2] = line[s]; rgba[o + 3] = 255; }
      else if (colorType === 4) { rgba[o] = rgba[o + 1] = rgba[o + 2] = line[s]; rgba[o + 3] = line[s + 1]; }
      else { const i = line[s]; rgba[o] = palette[i * 3]; rgba[o + 1] = palette[i * 3 + 1]; rgba[o + 2] = palette[i * 3 + 2]; rgba[o + 3] = trns && i < trns.length ? trns[i] : 255; }
    }
    prev = line;
  }
  return { width, height, data: rgba };
}

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
export function encodePng({ width, height, data }) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) data.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([PNG_SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function loadImage(file, tmp) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.png') return decodePng(fs.readFileSync(file));
  if (ext === '.jpg' || ext === '.jpeg') {
    const out = path.join(tmp, `${path.basename(file)}.png`);
    try { execFileSync('sips', ['-s', 'format', 'png', file, '--out', out], { stdio: 'ignore' }); }
    catch { throw new Error(`cannot decode JPEG ${file}: needs macOS sips (or convert the JPEGs to PNG first)`); }
    return decodePng(fs.readFileSync(out));
  }
  throw new Error(`unsupported image type ${file}`);
}

// ---------- pixelmatch-style YIQ colour delta ----------
function blend(c, a) { return 255 + (c - 255) * a; }
function yiqDelta(r1, g1, b1, a1, r2, g2, b2, a2) {
  if (a1 < 255) { a1 /= 255; r1 = blend(r1, a1); g1 = blend(g1, a1); b1 = blend(b1, a1); }
  if (a2 < 255) { a2 /= 255; r2 = blend(r2, a2); g2 = blend(g2, a2); b2 = blend(b2, a2); }
  const y = (r1 - r2) * 0.29889531 + (g1 - g2) * 0.58662247 + (b1 - b2) * 0.11448223;
  const i = (r1 - r2) * 0.59597799 - (g1 - g2) * 0.2741761 - (b1 - b2) * 0.32180189;
  const q = (r1 - r2) * 0.21147017 - (g1 - g2) * 0.52261711 + (b1 - b2) * 0.31114694;
  return 0.5053 * y * y + 0.299 * i * i + 0.1957 * q * q;
}

export function compare(a, b, threshold) {
  const maxDelta = 35215 * threshold * threshold;
  const diff = Buffer.alloc(a.width * a.height * 4);
  let bad = 0;
  let alphaMismatch = 0;
  for (let p = 0; p < a.width * a.height; p++) {
    const o = p * 4;
    const d = yiqDelta(a.data[o], a.data[o + 1], a.data[o + 2], a.data[o + 3], b.data[o], b.data[o + 1], b.data[o + 2], b.data[o + 3]);
    if (Math.abs(a.data[o + 3] - b.data[o + 3]) > 64) alphaMismatch++;
    if (d > maxDelta) { bad++; diff[o] = 255; diff[o + 1] = 0; diff[o + 2] = 0; diff[o + 3] = 255; }
    else { const g = 255 - (255 - (a.data[o] * 0.3 + a.data[o + 1] * 0.59 + a.data[o + 2] * 0.11)) * 0.1; diff[o] = diff[o + 1] = diff[o + 2] = g; diff[o + 3] = 255; }
  }
  const n = a.width * a.height;
  return { pct: (bad / n) * 100, alphaPct: (alphaMismatch / n) * 100, diff: { width: a.width, height: a.height, data: diff } };
}

/** Box-average down by n (after blending alpha onto white), so a second "coarse" score ignores anti-aliasing and font hinting and shows layout shifts. */
function downsample(img, n) {
  const w = Math.floor(img.width / n), h = Math.floor(img.height / n);
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) {
      const o = ((y * n + dy) * img.width + x * n + dx) * 4; const a = img.data[o + 3] / 255;
      r += blend(img.data[o], a); g += blend(img.data[o + 1], a); b += blend(img.data[o + 2], a);
    }
    const o = (y * w + x) * 4; const k = n * n;
    out[o] = r / k; out[o + 1] = g / k; out[o + 2] = b / k; out[o + 3] = 255;
  }
  return { width: w, height: h, data: out };
}

function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])); }
const isImage = (f) => /\.(png|jpe?g)$/i.test(f);
const stem = (f) => path.basename(f).replace(/\.(png|jpe?g)$/i, '');

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.actual || !args.expected) {
    console.log('usage: share-card-golden.mjs --actual <screenshots dir> --expected <card-exports dir> [--threshold 0.1] [--max-diff 1.5] [--diff-out <dir>]');
    process.exit(args.help ? 0 : 2);
  }
  const expected = new Map(walk(args.expected).filter(isImage).map((f) => [stem(f), f]));
  const actual = walk(args.actual).filter(isImage).sort();
  if (actual.length === 0) { console.error(`no images in ${args.actual}`); process.exit(2); }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'golden-'));
  if (args.diffOut) fs.mkdirSync(args.diffOut, { recursive: true });
  const rows = [];
  for (const file of actual) {
    const name = stem(file);
    const ref = expected.get(name);
    if (!ref) { rows.push({ name, size: '-', pct: NaN, coarse: NaN, alpha: '-', result: 'NO REF' }); continue; }
    try {
      const a = loadImage(file, tmp);
      const b = loadImage(ref, tmp);
      if (a.width !== b.width || a.height !== b.height) { rows.push({ name, size: `${a.width}x${a.height} vs ${b.width}x${b.height}`, pct: NaN, coarse: NaN, alpha: '-', result: 'FAIL' }); continue; }
      const r = compare(a, b, args.threshold);
      const coarse = compare(downsample(a, 8), downsample(b, 8), args.threshold).pct;
      if (args.diffOut) fs.writeFileSync(path.join(args.diffOut, `${name}--diff.png`), encodePng(r.diff));
      rows.push({ name, size: 'ok', pct: r.pct, coarse, alpha: `${r.alphaPct.toFixed(1)}%`, result: r.pct <= args.maxDiff ? 'PASS' : 'FAIL' });
    } catch (e) { rows.push({ name, size: '-', pct: NaN, coarse: NaN, alpha: '-', result: `ERROR ${e.message}` }); }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  const w = Math.max(4, ...rows.map((r) => r.name.length));
  console.log(`threshold ${args.threshold} (YIQ), fail above ${args.maxDiff}% differing pixels\n`);
  console.log(`${'name'.padEnd(w)}  ${'size'.padEnd(10)}  ${'diff %'.padStart(7)}  ${'coarse%'.padStart(7)}  ${'alpha≠'.padStart(7)}  result`);
  for (const r of rows) console.log(`${r.name.padEnd(w)}  ${r.size.padEnd(10)}  ${(Number.isNaN(r.pct) ? '-' : r.pct.toFixed(2)).padStart(7)}  ${(Number.isNaN(r.coarse) ? '-' : r.coarse.toFixed(2)).padStart(7)}  ${r.alpha.padStart(7)}  ${r.result}`);
  const passed = rows.filter((r) => r.result === 'PASS').length;
  console.log(`\n${passed}/${rows.length} passed`);
  process.exit(passed === rows.length ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
