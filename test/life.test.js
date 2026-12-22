import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { Net, whatRuns } from '../public/js/net.js'; import { says } from '../public/js/life.js';
const data = JSON.parse(readFileSync(new URL('../public/data/net.json', import.meta.url))), T0 = Date.parse('2026-12-22T13:00:00-05:00') / 1000;
test('what a train says matches its own data', () => {
  const net = new Net(data); net.refresh(T0); let n = 0; for (const t of net.trains.values()) { const s = says(net, t, T0); assert.ok(s.length > 5 && s.length < 110 && !/undefined|NaN/.test(s), s); const m = /I’m (\d+) minutes behind/.exec(s); if (m) { n++; const g = net.gaps([...net.trains.values()].filter(x => x.route[0] === t.route[0] && x.route.replace('X', '') === t.route.replace('X', '') && net.dir(x.p) === net.dir(t.p))).find(g => g.behind === t); assert.equal(+m[1], Math.round(g.gap / 60)); } } assert.ok(n > 50);
});
test('every line has a typical train', () => { for (const r of Object.keys(data.routes)) { const w = whatRuns(r); assert.ok(w.cars >= 2 && w.model !== 'model unknown', r); } });
