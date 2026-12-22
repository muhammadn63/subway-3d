import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handler } from './feed.js';
import { alertsHandler } from './alerts.js';
import { outagesHandler } from './outages.js';
import { weatherHandler } from './weather.js';
import { startRecorder, historyHandler, highlightsHandler } from './recorder.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public'), PORT = process.env.PORT || 3000, zipped = new Map();
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' };
const API = { '/api/trains': handler, '/api/alerts': alertsHandler, '/api/outages': outagesHandler, '/api/weather': weatherHandler, '/api/history': historyHandler, '/api/highlights': highlightsHandler };
http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname; const api = API[p]; if (api) return api(req, res);
  let f; try { f = path.join(ROOT, decodeURIComponent(p === '/' ? '/index.html' : p)); } catch { res.writeHead(400).end(); return; }
  if (!f.startsWith(ROOT + path.sep) || !TYPE[path.extname(f)]) { res.writeHead(404).end('Not found'); return; }
  try {
    const { mtimeMs } = await stat(f); let z = zipped.get(f); // re-read a file whenever it changes on disk
    if (z?.mtimeMs !== mtimeMs) { const raw = await readFile(f); zipped.set(f, z = { mtimeMs, raw, gz: gzipSync(raw) }); }
    const gz = /gzip/.test(req.headers['accept-encoding'] || '');
    res.writeHead(200, { 'content-type': TYPE[path.extname(f)], 'cache-control': 'no-cache', vary: 'accept-encoding', ...(gz && { 'content-encoding': 'gzip' }) });
    res.end(gz ? z.gz : z.raw);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(PORT, () => console.log('Subway in 3D is at http://localhost:' + PORT));
startRecorder().catch(e => console.error('The time machine can’t record here:', e.message)); // history/ holds the last 48 hours
