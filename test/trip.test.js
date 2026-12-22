// The trip planner on trips whose sensible answer is well known, and on days when things go wrong
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { Net } from '../public/js/net.js'; import { Planner, rank } from '../public/js/trip.js';
const data = JSON.parse(readFileSync(new URL('../public/data/net.json', import.meta.url))), at = s => Date.parse(s) / 1000, NOON = at('2026-12-22T13:00:00-05:00');
const P = (net, n, r) => { const [name, line] = n.split('|'); const p = net.places.find(p => (p.name === name || p.members.some(m => m.name === name)) && (!line || p.routes.includes(line))); assert.ok(p, 'no station ' + n); return p; };
// from, to, line sets that make sense, most minutes, most changes
export const KNOWN = [
  ['Times Sq-42 St', 'Atlantic Av-Barclays Ctr', ['Q', 'N', '2', '3'], 35, 0], ['Bedford Av|L', 'Times Sq-42 St', ['L>W', 'L>N', 'L>Q', 'L>R', 'L>1', 'L>2', 'L>3', 'L>A', 'L>C', 'L>E'], 35, 1], ['Flushing-Main St', 'Wall St|4', ['7>4', '7>5', '7>2', '7>3'], 75, 1], ['Coney Island-Stillwell Av', 'Grand Central-42 St', ['N>4', 'N>5', 'Q>4', 'D>7', 'Q>5', 'D>4', 'N>6', 'Q>6', 'F>7', 'N>7', 'Q>7', 'D>S'], 80, 2], ['Astoria-Ditmars Blvd', 'Bay Ridge-95 St', ['N>R', 'W>R'], 95, 1],
  ['Canarsie-Rockaway Pkwy', 'Inwood-207 St', ['L>A'], 105, 1], ['Van Cortlandt Park-242 St', 'South Ferry', ['1'], 75, 0], ['Wakefield-241 St', 'Flatbush Av-Brooklyn College', ['2', '2>5'], 115, 1], ['Court Sq', 'Church Av|G', ['G'], 50, 0], ['Jamaica Center-York College', 'World Trade Center', ['E'], 65, 0],
  ['Pelham Bay Park', 'Brooklyn Bridge-City Hall', ['6', '6>4', '6>5'], 75, 1], ['Woodlawn', 'Crown Hts-Utica Av', ['4'], 90, 0], ['Middle Village-Metropolitan Av', '34 St-Herald Sq', ['M'], 50, 0], ['Broad St', 'Jamaica Center-York College', ['J'], 65, 0], ['Tottenville', 'St George', ['SI'], 80, 0],
  ['Far Rockaway-Mott Av', 'Penn Station', ['A'], 90, 0], ['Norwood-205 St', 'Coney Island-Stillwell Av', ['D'], 105, 0], ['96 St|Q', 'Coney Island-Stillwell Av', ['Q'], 75, 0], ['Prospect Park', 'Botanic Garden', ['FS'], 15, 0], ['Rockaway Park-Beach 116 St', 'Broad Channel', ['H'], 35, 0]];
test('20 known trips', () => {
  const net = new Net(data); net.refresh(NOON); const T = new Planner(net), bad = [];
  for (const [a, b, lines, most, changes] of KNOWN) { let from, to; if (b === 'Penn Station') to = P(net, '34 St-Penn Station|A'); try { from = P(net, a); to ||= P(net, b); } catch (e) { bad.push(e.message); continue; } const r = T.plan(from, to, NOON, { timetable: true }), o = r.options[0]; if (!o) { bad.push(a + ' to ' + b + ': none'); continue; } const m = Math.round((o.arr - NOON) / 60); if (!lines.includes(o.lines.replace('GS', 'S')) || m > most || o.changes > changes) bad.push(`${a} to ${b}: ${o.lines} ${m} min`); assert.ok(r.options.length <= 3); }
  assert.deepEqual(bad, []);
});
test('every trip is possible: trains in order, enough time to change', () => {
  const net = new Net(data); net.refresh(NOON); const T = new Planner(net); let seed = 7, n = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, bad = [];
  for (let k = 0; k < 300; k++) { const a = net.places[Math.floor(rnd() * net.places.length)], b = net.places[Math.floor(rnd() * net.places.length)]; if (a === b) continue; const r = T.plan(a, b, NOON, { timetable: true }); if (!r.options.length && a.routes[0] !== 'SI' && b.routes[0] !== 'SI') bad.push(a.name + ' to ' + b.name);
    for (const o of r.options) { n++; let t = NOON + 120, at = a; for (const l of o.legs) { assert.equal(l.board, at); assert.ok(l.dep >= t + l.walk - 1, 'too early'); assert.ok(l.arr > l.dep); t = l.arr; at = l.alight; } assert.equal(at, b); } }
  assert.deepEqual(bad, []); assert.ok(n > 500);
});
test('fastest first, but an easier trip wins if it is at most 3 minutes slower', () => {
  const o = (arr, changes, lines) => ({ arr, changes, lines, dep: 0 }); assert.equal(rank([o(1000, 1, 'A>B'), o(1170, 0, 'C')])[0].lines, 'C'); assert.equal(rank([o(1000, 1, 'A>B'), o(1190, 0, 'C')])[0].lines, 'A>B');
});
const live = (net, trips, now, edit = x => x) => ({ at: now, trips: 0, trains: trips.map(t => { let a = t.t0; const A = [a, ...t.tm.map(x => a += x)]; return edit({ id: t.id, r: t.p.route, run: t.t0 <= now, stopped: false, stops: t.p.stops.map((s, i) => [net.stations[s].id + net.dir(t.p), A[i], A[i] - 20]).filter((s, i) => A[i] > now) }); }).filter(x => x && x.stops.length) });
const service = net => { net.loadDay(NOON); return net.trips.filter(t => t.t1 > NOON && t.t0 < NOON + 1800); };
test('a late train’s own times are used', () => {
  const net = new Net(data), S = service(net), a = P(net, 'Jamaica Center-York College'), b = P(net, 'World Trade Center'); net.setLive(live(net, S, NOON)); const T = new Planner(net), id = T.plan(a, b, NOON).options[0].legs[0].id, was = T.plan(a, b, NOON).options[0].arr;
  net.setLive(live(net, S, NOON + 1, x => x.r === 'E' ? { ...x, stops: x.stops.map(s => [s[0], s[1] + 600, s[2] + 600]) } : x)); const o = T.plan(a, b, NOON + 1).options.find(o => o.legs[0].id === id); assert.ok(o && Math.abs(o.arr - was - 600) < 5); assert.ok(o.legs[0].live);
});
test('a train that skips a stop is never offered for it', () => {
  const net = new Net(data), S = service(net), a = P(net, 'Times Sq-42 St'), b = P(net, 'Prince St'), gone = b.members.map(m => m.id); net.setLive(live(net, S, NOON, x => ({ ...x, stops: x.stops.filter(s => !gone.includes(s[0].slice(0, 3))) }))); const T = new Planner(net);
  for (const o of T.plan(a, b, NOON).options) for (const l of o.legs) assert.ok(!(l.live && l.alight === b), 'a live train was offered for a stop it skips');
});
test('a missed connection is noticed, with the next train as a backup', () => {
  const net = new Net(data), S = service(net), a = P(net, 'Canarsie-Rockaway Pkwy'), b = P(net, 'Inwood-207 St'); net.setLive(live(net, S, NOON)); const T = new Planner(net), o = T.plan(a, b, NOON).options[0]; assert.equal(o.lines, 'L>A'); assert.deepEqual(T.check(o, NOON).warn, []);
  net.setLive(live(net, S, NOON + 1, x => x.id === o.legs[0].id ? { ...x, stops: x.stops.map(s => [s[0], s[1] + 900, s[2] + 900]) } : x)); const c = T.check(o, NOON + 1); assert.equal(c.warn[0]?.kind, 'missed'); assert.ok(c.legs[1].backup.dep >= c.legs[0].arr + c.legs[1].walk);
});
test('a stop taken off a chosen train is noticed', () => {
  const net = new Net(data), S = service(net), a = P(net, 'Times Sq-42 St'), b = P(net, 'Prince St'); net.setLive(live(net, S, NOON)); const T = new Planner(net), o = T.plan(a, b, NOON).options.find(o => o.legs.length === 1), off = net.stations[o.legs[0].off].id; net.setLive(live(net, S, NOON + 1, x => ({ ...x, stops: x.stops.filter(s => !s[0].startsWith(off)) }))); assert.equal(T.check(o, NOON + 1).warn[0]?.kind, 'skips');
});
test('overnight trips use the lines that run at night', () => {
  for (const t of ['2026-12-23T03:00:00-05:00', '2026-12-22T23:50:00-05:00']) { const now = at(t), net = new Net(data); net.refresh(now); const T = new Planner(net); for (const [a, b] of [['Coney Island-Stillwell Av', 'Times Sq-42 St'], ['Flushing-Main St', 'Atlantic Av-Barclays Ctr'], ['Inwood-207 St', 'Far Rockaway-Mott Av'], ['Woodlawn', 'Bay Ridge-95 St']]) { const o = T.plan(P(net, a), P(net, b), now, { timetable: true }).options[0]; assert.ok(o, a + ' to ' + b + ' at ' + t); assert.ok(o.arr - now < 3.3 * 3600); if (t.includes('T03')) assert.ok(!/[BCWMZ]/.test(o.lines), o.lines); } }
});
test('same station, and stations with no way between them', () => {
  const net = new Net(data); net.refresh(NOON); const T = new Planner(net), a = P(net, 'Times Sq-42 St'); assert.equal(T.plan(a, a, NOON).why, 'same'); assert.equal(T.plan(a, P(net, 'Tottenville'), NOON, { timetable: true }).why, 'none');
});
