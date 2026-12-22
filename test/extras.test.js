import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { Net } from '../public/js/net.js'; import { Highlights } from '../highlights.js'; import { parseOutages } from '../outages.js'; import { sky } from '../weather.js';
const data = JSON.parse(readFileSync(new URL('../public/data/net.json', import.meta.url))), T0 = Date.parse('2026-12-22T13:00:00-05:00') / 1000;
test('replay highlights find a planted gap and a planted delay', () => {
  const net = new Net(data), H = new Highlights(new Net(data)), lines = Object.keys(net.routes); net.loadDay(T0); // L trains on time, except that from one train on, everything stands still for 25 minutes
  const run = net.trips.filter(x => x.p.route === 'L' && net.dir(x.p) === 'N' && x.t1 > T0 - 1800 && x.t0 < T0 + 5400).sort((a, b) => a.t0 - b.t0), hold = run.findIndex(x => x.t0 > T0 - 900);
  for (let t = T0; t < T0 + 5400; t += 30) { const row = [t, -2]; run.forEach((x, i) => { const c = i < hold ? t : t < T0 + 600 ? t : Math.max(T0 + 600, t - 1500); if (c < x.t0 || c > x.t1) return; let a = x.t0; const A = [a, ...x.tm.map(v => a += v)], k = net.make('x', x.p, A, A); net.byTime(k, c); row.push(i + 1, x.p.shape, lines.indexOf('L'), Math.round(k.s), k.p.stops[k.nx]); }); H.add(row); }
  const b = H.best(), gap = b.find(h => h.kind === 'gap'), delay = b.find(h => h.kind === 'delay'); assert.equal(gap?.line, 'L'); assert.ok(gap.len > gap.usual * 2); assert.ok(delay.len > 1200 && delay.len < 1700);
});
test('elevator outages: only current ones, tied to stations', () => {
  const l = parseOutages([{ station: '14 St', trainno: 'A/C/E/L', equipment: 'EL127', equipmenttype: 'EL', serving: 'street to mezzanine', estimatedreturntoservice: '12/22/2026 11:00:00 PM', reason: 'Repair', isupcomingoutage: 'N' }, { equipment: 'ES1', isupcomingoutage: 'Y' }], [{ equipmentno: 'EL127', elevatorsgtfsstopid: 'A31/L01' }]); assert.equal(l.length, 1); assert.deepEqual(l[0].stops, ['A31', 'L01']); assert.equal(l[0].kind, 'elevator'); assert.deepEqual(l[0].lines, ['A', 'C', 'E', 'L']);
});
test('weather codes become rain, snow and fog', () => { assert.equal(sky({ weather_code: 75 }).snow, 1); assert.ok(sky({ weather_code: 61, precipitation: 1 }).rain > 0); assert.equal(sky({ weather_code: 45 }).name, 'Fog'); assert.equal(sky({ weather_code: 0, cloud_cover: 5 }).name, 'Clear'); });
