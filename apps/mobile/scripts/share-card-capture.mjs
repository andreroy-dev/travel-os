#!/usr/bin/env node
/**
 * Captures full-size (1080-wide) screenshots of share cards from the dev-only /share-card-lab web screen, named
 * like the design exports so share-card-golden.mjs can compare them.
 *
 *   npx expo start --web --port 8084          # in another terminal (dev build: the lab redirects in production)
 *   node scripts/share-card-capture.mjs --url http://localhost:8084/share-card-lab --expected <card-exports dir> --out <dir>
 *
 * It drives a headless Google Chrome over the DevTools protocol (Node's built-in WebSocket; no dependencies),
 * picks object / background / Wrapped card with the lab's buttons, then moves each card to <body> at 1:1 (out of its 0.2 scale
 * wrapper), hides the rest of the page and screenshots it with a transparent page background (so clear cards keep
 * their alpha). Only combinations that exist in --expected are captured; photo backgrounds and SLOT-MAP files
 * are skipped because the lab has no photo background. Sample data is the lab's first fixture for each object unless FIXTURE says otherwise.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
if (!args.url || !args.expected || !args.out) {
  console.log('usage: share-card-capture.mjs --url <lab url> --expected <card-exports dir> --out <dir> [--chrome <path>] [--only <substring>]');
  process.exit(2);
}
const CHROME = args.chrome ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9300 + Math.floor(Math.random() * 500);

// design export folder → [lab object button, registry template id]
const TEMPLATES = {
  'trip-ledger': ['trip', 'trip.ledger'], 'trip-route-poster': ['trip', 'trip.routePoster'], 'trip-stopline': ['trip', 'trip.stopline'],
  'map-route-line': ['map', 'map.routeLine'], 'map-country-fill': ['map', 'map.countryFill'], 'map-compass-stamp': ['map', 'map.compassStamp'],
  'country-unlock': ['newCountry', 'newCountry.unlock'], 'country-passport-stamp': ['newCountry', 'newCountry.passportStamp'], 'country-tally': ['newCountry', 'newCountry.tally'],
  'badge-medal': ['milestone', 'milestone.medal'], 'badge-ladder': ['milestone', 'milestone.ladder'], 'badge-headline': ['milestone', 'milestone.headline'],
  'wrapped-big-number': ['wrapped', 'wrapped.bigNumber'], 'wrapped-spotlight': ['wrapped', 'wrapped.spotlight'], 'wrapped-chart': ['wrapped', 'wrapped.chart'],
};
// Templates whose design export uses a sample other than the lab's first one (lab fixture button label).
const FIXTURE = { 'badge-ladder': 'continentsSilver', 'badge-headline': 'daysGold' };
const FORMATS = { '1080x1920': '9x16', '1080x1350': '4x5', '1080x1080': '1x1' };
const BGS = ['teal', 'night', 'paper', 'clear'];

function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])); }
const jobs = [];
for (const f of walk(args.expected)) {
  const stem = path.basename(f).replace(/\.(png|jpe?g)$/i, '');
  const m = stem.match(/^([a-z-]+?)(?:--card(\d))?--(1080x\d+)--([a-zA-Z-]+)$/);
  if (!m || !TEMPLATES[m[1]] || !BGS.includes(m[4])) continue;
  if (args.only && !stem.includes(args.only)) continue;
  const [object, id] = TEMPLATES[m[1]];
  jobs.push({ stem, object, id, fixture: FIXTURE[m[1]] ?? null, card: m[2] ? Number(m[2]) : null, format: FORMATS[m[3]], size: m[3].split('x').map(Number), bg: m[4] });
}
jobs.sort((a, b) => `${a.object}${a.fixture}${a.bg}${a.card}`.localeCompare(`${b.object}${b.fixture}${b.bg}${b.card}`));
fs.mkdirSync(args.out, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1400,2000', 'about:blank'], { stdio: 'ignore' });

let ws; let seq = 0; const pending = new Map();
function send(method, params = {}) { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { res, rej })); }
async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
async function clickWhere(finder) {
  const box = await evaluate(`(() => { const el = ${finder}; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) throw new Error(`not found: ${finder}`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await sleep(150);
}
const byTestId = (id) => `document.querySelector('[data-testid="${id}"]')`;
const byText = (t) => `[...document.querySelectorAll('div')].find((d) => d.textContent === ${JSON.stringify(t)} && d.children.length === 0)`;

async function main() {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); }
  }
  if (!target) throw new Error('Chrome did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 2000, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await send('Page.navigate', { url: args.url });
  for (let i = 0; i < 120; i++) { if (await evaluate(`!!${byTestId('lab-object-trip')}`).catch(() => false)) break; await sleep(500); }
  await sleep(1500);

  let state = {};
  let done = 0;
  for (const j of jobs) {
    if (state.object !== j.object) { await clickWhere(byTestId(`lab-object-${j.object}`)); state = { object: j.object, fixture: undefined }; await sleep(800); }
    if (state.fixture !== j.fixture) { await clickWhere(j.fixture ? byText(j.fixture) : `document.querySelector('[data-testid="lab-object-${j.object}"]').parentElement.children[5]`); state.fixture = j.fixture; await sleep(800); }
    if (state.bg !== j.bg) { await clickWhere(byText(j.bg)); state.bg = j.bg; await sleep(800); }
    if (j.card && state.card !== j.card) { await clickWhere(byTestId(`lab-card-${j.card}`)); state.card = j.card; await sleep(800); }
    const [w, h] = j.size;
    // Move the card to <body> at 1:1 with the rest of the page hidden and transparent, screenshot, then put it back.
    const ok = await evaluate(`(async () => {
      const host = ${byTestId(`card-${j.id}-${j.format}`)};
      if (!host) return false;
      const outer = host.firstElementChild, inner = outer.firstElementChild;
      const saved = [];
      const set = (el, css) => { saved.push([el, el.getAttribute('style')]); Object.assign(el.style, css); };
      const parent = host.parentElement, next = host.nextSibling;
      for (const el of [document.documentElement, document.body]) set(el, { backgroundColor: 'transparent' });
      set(document.getElementById('root') ?? document.body.firstElementChild, { visibility: 'hidden' });
      document.body.appendChild(host);
      set(host, { position: 'fixed', left: '0px', top: '0px', zIndex: '99999', visibility: 'visible' });
      set(outer, { width: '${w}px', height: '${h}px' });
      set(inner, { transform: 'none' });
      window.__restore = () => { parent.insertBefore(host, next); for (const [el, s] of saved.reverse()) s === null ? el.removeAttribute('style') : el.setAttribute('style', s); };
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return true;
    })()`);
    if (!ok) { console.log(`skip ${j.stem}: card-${j.id}-${j.format} not on page`); continue; }
    await sleep(300);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
    await evaluate('window.__restore()');
    fs.writeFileSync(path.join(args.out, `${j.stem}.png`), Buffer.from(shot.data, 'base64'));
    done++;
    console.log(`captured ${j.stem}`);
  }
  console.log(`\n${done}/${jobs.length} captured into ${args.out}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { try { ws?.close(); } catch {} chrome.kill(); setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 500); });
