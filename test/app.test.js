import test from 'node:test';
import assert from 'node:assert/strict';
import bindings from 'gtfs-realtime-bindings';
import { readFileSync } from 'node:fs';
import { parse } from '../feed.js';
import { impact } from '../alerts.js';
import { Net } from '../public/js/net.js';
const { FeedMessage } = bindings.transit_realtime, load = () => new Net(JSON.parse(readFileSync(new URL('../public/data/net.json', import.meta.url))));

test('feed keeps only the fields the map uses', () => {
  const trip = { tripId: '083700_7..N', routeId: '7', startDate: '20261221' };
  const d = parse(FeedMessage.encode(FeedMessage.fromObject({ header: { gtfsRealtimeVersion: '1.0', timestamp: 1000 }, entity: [
    { id: '1', tripUpdate: { trip, stopTimeUpdate: [{ stopId: '712N', arrival: { time: 1050 }, departure: { time: 1070 } }] } },
    { id: '2', vehicle: { trip, currentStatus: 1, stopId: '712N' } }] })).finish());
  assert.equal(d.at, 1000); assert.deepEqual(d.trains[0].stops, [['712N', 1070, 1050]]); assert.ok(d.trains[0].run && d.trains[0].stopped);
});
test('trains only move forward and reach their last stop', () => {
  const net = load(); net.loadDay(1797872400); const x = net.trips.find(x => x.p.route === '7' && x.t0 > 1797872400), id = x.id; net.trips = [x]; let was = -1, t; for (let s = x.t0 - 30; s < x.t1 + 400; s += .5) { net.refresh(s); net.step(s, .5); const k = net.trains.get(id); if (!k) { if (t) break; continue; } t = k; assert.ok(k.s >= was - .01); was = k.s; }
  assert.equal(t.nx, t.p.stops.length - 1); assert.ok(t.here);
});
test('a live train sits between the right pair of stops', () => {
  const net = load(), p = net.byRoute['7'].reduce((a, b) => b.stops.length > a.stops.length ? b : a), at = 1797872400, ids = p.stops.slice(5).map((s, i) => [net.stations[s].id + net.dir(p), at + 60 + i * 90, at + 40 + i * 90]);
  net.setLive({ at, trains: [{ id: 'a', r: '7', run: true, stops: ids }] }); const t = net.trains.get('a'), half = t.L / 2; assert.ok(t.s > p.d[4] + half && t.s <= p.d[5] + half + 1); assert.equal(net.stations[t.p.stops[t.nx]].id, ids[0][0].slice(0, 3));
});
test('assigned trains still waiting at the terminal are not drawn, but stay on the arrivals board', () => {
  const net = load(), p = net.byRoute['7'][0], at = 1797872400, mk = (id, first, extra) => ({ id, r: '7', run: true, stops: p.stops.map((s, i) => [net.stations[s].id + 'N', at + first + i * 90]), ...extra });
  const secs = (at - 18000) % 86400; // New York is UTC-5 on this date
  net.setLive({ at, trains: [mk('waiting', 600), mk('leaving', 20), mk('late start', 20, { date: '20261221', start: secs + 900 }), mk('gone', -90 * p.stops.length - 300)] });
  assert.deepEqual([...net.trains.keys()], ['leaving']); assert.equal(net.liveTrips.length, 4);
});
test('live trains never jump or reverse, however the predictions bounce', () => {
  const net = load(), at = 1797872400, p = net.byRoute.Q[0], all = p.stops.map((s, i) => [net.stations[s].id + 'N', at + i * 110]); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let was = null, v = 0, end = 0;
  for (let k = 0; k < 60 * 900; k++) { const now = at + 150 + k / 60;
    if (k % 900 === 0) { const j = (rnd() - .5) * 90; net.setLive({ at: now, trains: [{ id: 'q', r: 'Q', run: true, stops: all.map(([s, a]) => [s, Math.round(a + j)]).filter(x => x[1] > now) }] }); }
    net.step(now, 1 / 60); const t = net.trains.get('q');
    if (was !== null) { const nv = (t.s - was) * 60; assert.ok(nv > -.001, 'reversed'); assert.ok(nv < 43, 'jumped ' + nv); assert.ok(Math.abs(nv - v) < 3.4, 'lurched ' + v + ' to ' + nv); v = nv; } was = t.s; end = t; }
  assert.ok(end.s > 2000);
});
import { parseAlerts } from '../alerts.js';
import { Replay } from '../public/js/replay.js';
import { sun, light } from '../public/js/sky.js';
test('alerts: current ones kept, future ones dropped, HTML removed, lines and stations matched', () => {
  const T = text => ({ translation: [{ text: '<p>' + text + '</p>', language: 'en-html' }, { text, language: 'en' }] }), n = 1797890000;
  const d = parseAlerts(FeedMessage.encode(FeedMessage.fromObject({ header: { gtfsRealtimeVersion: '2.0', timestamp: n }, entity: [
    { id: 'lmm:planned_work:5:1', alert: { activePeriod: [{ start: n - 5, end: n + 50 }], informedEntity: [{ agencyId: 'MTASBWY', routeId: 'SI' }], headerText: T('Work') } },
    { id: 'lmm:alert:9:22', alert: { activePeriod: [{ start: n - 50 }], informedEntity: [{ agencyId: 'MTASBWY', routeId: '7X' }, { agencyId: 'MTASBWY', stopId: '712N' }], headerText: T('[7] delays') } },
    { id: 'lmm:alert:8:22', alert: { activePeriod: [{ start: n + 500 }], informedEntity: [{ agencyId: 'MTASBWY', routeId: 'A' }], headerText: T('Later') } },
    { id: 'lmm:alert:7:22', alert: { informedEntity: [{ agencyId: 'MTABC', routeId: 'Q10' }], headerText: T('Bus') } }] })).finish(), n);
  assert.deepEqual(d.alerts.map(a => [a.planned, a.routes[0], a.stops[0], a.title]), [[false, '7', '712', '[7] delays'], [true, 'SI', undefined, 'Work']]);
});
test('line health: quiet when trains run to schedule, flags a real gap and a real bunch', () => {
  const net = load(), now = 1797891600; net.loadDay(now); net.refresh(now);
  for (const r of ['A', '7', 'F', 'L', '1']) for (const d of net.health(r, now)) assert.ok(!d.late, r + d.dir + ' false gap');
  const L = [...net.trains.values()].filter(t => t.route === 'L' && net.dir(t.p) === 'S' && t.nx > 2).sort((a, b) => b.s - a.s); assert.ok(L.length > 5);
  const k = L[3], hold = L[2].A[k.p.stops.length - 1] - k.A[k.p.stops.length - 1]; k.A = k.A.map(a => a + hold + 30); k.R = k.R.map(a => a + hold + 30); for (const t of L.slice(4)) { t.A = t.A.map(a => a + 700); t.R = t.R.map(a => a + 700); }
  const h = net.health('L', now).find(d => d.dir === 'S'); assert.ok(h.late, 'missed the gap'); assert.ok(h.bunched.length || h.worst.gap > 600);
});
test('replay moves trains between two saved snapshots and skips empty stretches', () => {
  const net = load(), r = new Replay(net), t = 1797890400, p = net.byRoute.L[0].i; r.info = { hours: [], first: t, last: t + 630 }; r.snaps = [[t, 5, p, 1000], [t + 30, 5, p, 1300], [t + 600, -2, 5, net.patterns[p].shape, Object.keys(net.routes).indexOf('L'), 6000, net.patterns[p].stops[8]], [t + 630, -2, 5, net.patterns[p].shape, Object.keys(net.routes).indexOf('L'), 6200, net.patterns[p].stops[8]]]; r.use('recorded', t, t); r.tick(0); r.t = t + 15; r.tick(0);
  assert.equal(Math.round(net.trains.get('rec5').s), 1150); r.playing = true; r.speed = 1; r.t = t + 200; r.tick(.1); assert.equal(r.t, t + 600);
});
test('the sun sets over New York when it should', () => {
  const s = h => sun(Date.parse('2026-12-21T' + h + ':00-05:00') / 1000).alt; assert.ok(s('16:20') > -.9 && s('16:45') < -1.5); assert.ok(light(Date.parse('2026-12-21T17:30:00-05:00') / 1000).night > .95); assert.equal(light(Date.parse('2026-12-21T12:00:00-05:00') / 1000).day, 1);
});
test('crossing lines keep apart, and a train at the platform is listed as due now', () => {
  const net = load(), t = 1797872412; net.refresh(t); let n = 0;
  for (const k of net.trains.values()) if (!k.moving && k.nx < k.p.stops.length - 1) { n++; const a = net.arrivals(net.placeOf.get(k.p.stops[k.nx]), t).find(x => x.id === k.id); assert.ok(a && a.at <= t, k.id); } assert.ok(n > 15);
  const never = [['Q', 'G'], ['1', 'Q'], ['3', 'Q'], ['7', 'F'], ['L', '4'], ['A', 'F'], ['7', 'N'], ['G', '7'], ['J', 'N']], first = r => net.shape((net.byRoute[r] || []).reduce((a, b) => b.stops.length > a.stops.length ? b : a).shape); // lines that share no track, crossing anywhere
  for (const [a, b] of never) { const A = first(a), B = first(b); for (let i = 0; i < A.x.length; i++) for (let j = 0; j < B.x.length; j++) if (Math.abs(A.x[i] - B.x[j]) < 3 && Math.abs(A.z[i] - B.z[j]) < 3) assert.ok(Math.abs(A.y[i] - B.y[j]) > 4.5, a + ' and ' + b + ' at ' + Math.round(A.x[i]) + ',' + Math.round(A.z[i]) + ': ' + A.y[i] + ' ' + B.y[j]); }
});
test('alert text keeps its line breaks', () => {
  const h = { translation: [{ text: 'No trains at 52 St and 69 St All trains at one platform', language: 'en' }, { text: '<p>No trains at 52 St and 69 St</p><p>All trains at one platform</p>', language: 'en-html' }] };
  const d = parseAlerts(FeedMessage.encode(FeedMessage.fromObject({ header: { gtfsRealtimeVersion: '2.0', timestamp: 5 }, entity: [{ id: 'lmm:alert:1', alert: { informedEntity: [{ routeId: '7' }], headerText: h } }] })).finish(), 5);
  assert.equal(d.alerts[0].title, 'No trains at 52 St and 69 St\nAll trains at one platform');
});

test('accuracy rules hold on simulated service: next stop, agreement, no jumps, no overlaps', async () => {
  const { Sim } = await import('./sim.js'), { Checker } = await import('./checker.js');
  for (const at of ['2026-12-21T17:00:00-05:00', '2026-12-20T03:00:00-05:00']) { const t0 = Date.parse(at) / 1000, sim = new Sim(load(), t0, 5), net = load(), c = new Checker(net); let next = t0, ck = t0 + 15;
    for (let k = 0; k < 4 * 420; k++) { const now = t0 + k / 4; if (now >= next) { const f = sim.feed(now); c.observe(f); net.setLive(f); next = now + 15 + sim.rnd() * 15; } net.step(now, .25); c.motion(.25); if (now >= ck) { ck += 15; c.sample(now); } }
    const r = c.report().rules; for (const k in r) assert.equal(r[k].total, 0, at + ' ' + k + ': ' + r[k].examples.join('; ').slice(0, 300)); }
});
test('a skipped stop is named, and a dropped stop is never called skipped', () => {
  const net = load(), now = Date.parse('2026-12-21T12:00:00-05:00') / 1000; net.loadDay(now); const x = net.trips.find(t => t.p.route === 'Q' && t.t0 > now - 1500 && t.t0 < now - 1200), start = x.t0 - (now - 43200); let a = x.t0; const all = x.p.stops.map((i, k) => [net.stations[i].id + net.dir(x.p), a += k ? x.tm[k - 1] : 0, a - 25]), left = all.filter(s => s[1] > now), gone = left[3]; net.setLive({ at: now, trains: [{ id: 'z', r: 'Q', date: '20261221', start, run: true, stops: left.filter(s => s !== gone) }] });
  assert.deepEqual(net.trains.get('z').skips.map(i => net.stations[i].id), [gone[0].slice(0, 3)]);
});
test('stations show the lines that stop there at this hour', () => {
  const net = load(), at = s => Date.parse(s) / 1000, P = n => net.places.find(p => p.name.startsWith(n)); const s = P('Sutphin Blvd-Archer');
  assert.ok(!net.serving(s, at('2026-12-22T14:00:00-05:00')).now.includes('Z')); assert.equal(net.serving(s, at('2026-12-22T14:00:00-05:00')).later.find(l => l[0] === 'Z')[1], 'Rush hours'); assert.ok(net.serving(s, at('2026-12-22T08:00:00-05:00')).now.includes('Z'));
  for (const p of net.places) for (const h of ['03', '08', '14', '22']) { const v = net.serving(p, at('2026-12-22T' + h + ':10:00-05:00')); assert.equal(v.now.length + v.later.length, p.routes.length); }
});
test('alerts rank by what they do to a rider', () => {
  const o = [['No [G] trains between Court Sq and Bedford-Nostrand Avs', 0], ['[L] trains are delayed', 1], ['Northbound [F] trains skip York St', 2], ['[A] trains are running on the C line', 2], ['The elevator at 14 St is out of service', 4], ['The entrance at Broadway is closed', 4]]; for (const [t, n] of o) assert.equal(impact(t), n, t);
});
