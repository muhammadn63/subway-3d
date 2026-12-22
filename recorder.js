// The time machine's memory: every 30 seconds, write down where each live train is.
// One file per hour in history/, kept for 48 hours (roughly 25 MB a day).
import { mkdir, readdir, readFile, appendFile, unlink } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { live } from './feed.js';
import { Net } from './public/js/net.js';
import { Highlights } from './highlights.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = process.env.HISTORY_DIR || path.join(HERE, 'history'), KEEP = 48, EVERY = 30;
const net = new Net(JSON.parse(readFileSync(path.join(HERE, 'public/data/net.json')))), keys = new Map(), lines = Object.keys(net.routes);
let nextKey = Math.floor(Date.now() / 1000) % 100000 * 10, last = 0, clock = 0; // short train numbers that don't repeat after a restart

export async function record() {
  const d = await live(), now = Date.now() / 1000; if (d.at <= last) return; last = d.at;
  if (now - clock > 90) net.trains.clear(); // the computer was asleep
  net.setLive(d); for (let t = Math.max(clock, now - 60); t < now; t++) net.step(t, 1);
  clock = now; const row = [Math.round(now), -2]; // -2 marks the format: key, track, line, distance, next stop
  for (const t of net.trains.values()) { if (!keys.has(t.id)) keys.set(t.id, nextKey++); row.push(keys.get(t.id), t.p.shape, lines.indexOf(t.route), Math.round(t.s), t.p.stops[t.nx]); }
  for (const k of keys.keys()) if (!net.trains.has(k)) keys.delete(k);
  if (row.length > 2) await appendFile(path.join(DIR, Math.floor(now / 3600) + '.jsonl'), JSON.stringify(row) + '\n');
}
const hours = async () => (await readdir(DIR)).map(f => +(/^(\d+)\.jsonl$/.exec(f) || [])[1]).filter(Boolean).sort((a, b) => a - b);
async function tidy() { const old = Math.floor(Date.now() / 3600000) - KEEP; for (const h of await hours()) if (h < old) await unlink(path.join(DIR, h + '.jsonl')); }
export async function startRecorder() {
  await mkdir(DIR, { recursive: true }); const go = () => record().catch(e => console.error('recorder', e.message));
  go(); setInterval(go, EVERY * 1000).unref(); tidy().catch(() => {}); setInterval(() => tidy().catch(() => {}), 3600000).unref();
}
// the biggest gap, bunch and delay in what has been saved; worked out again at most every 5 minutes
let best = null, working = null;
async function highlights() {
  const H = new Highlights(new Net(net.d)); for (const h of await hours()) { for (const l of (await readFile(path.join(DIR, h + '.jsonl'), 'utf8')).split('\n')) if (l) try { H.add(JSON.parse(l)); } catch { /* a half-written line */ } await new Promise(r => setImmediate(r)); } return H.best();
}
export async function highlightsHandler(req, res) {
  res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store');
  try { if (!best || Date.now() - best.t > 300000) { working ||= highlights().then(l => best = { t: Date.now(), l }).finally(() => working = null); await working; } res.end(JSON.stringify(best.l)); } catch (e) { console.error('highlights', e.message); res.end('[]'); }
}
export async function historyHandler(req, res) {
  const h = new URL(req.url, 'http://x').searchParams.get('h'), send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-encoding': 'gzip' }); res.end(gzipSync(body)); };
  try {
    if (h !== null) { if (!/^\d{1,8}$/.test(h)) return send(400, '[]'); return send(200, '[' + (await readFile(path.join(DIR, h + '.jsonl'), 'utf8')).trim().split('\n').join(',') + ']'); }
    const hs = await hours(); if (!hs.length) return send(200, '{"hours":[]}');
    const stamp = async (x, end) => { const l = (await readFile(path.join(DIR, x + '.jsonl'), 'utf8')).trim().split('\n'); return JSON.parse(end ? l.at(-1) : l[0])[0]; };
    send(200, JSON.stringify({ hours: hs, first: await stamp(hs[0]), last: await stamp(hs.at(-1), true) }));
  } catch { send(h !== null ? 404 : 200, h !== null ? '[]' : '{"hours":[]}'); }
}
