// The network: track shapes, stations, timetable and live trains.
import { drive, signal, arrange } from './traffic.js';
const undelta = a => { let x = 0, z = 0, n = a.length / 2, X = new Float32Array(n), Z = new Float32Array(n); for (let i = 0; i < n; i++) { x += a[2 * i]; z += a[2 * i + 1]; X[i] = x / 10; Z[i] = z / 10; } return [X, Z]; };
const unrle = a => { const o = []; for (let i = 0; i < a.length; i += 2) for (let k = 0; k < a[i + 1]; k++) o.push(a[i] / 10); return Float32Array.from(o); };
export const decodeTrack = e => { const [x, z] = undelta(e[0]); return { x, z, y: unrle(e[1]), w: unrle(e[2]) }; };

// typical length and car model for each line. 75-foot cars run in eights, 60-foot cars in tens
const CARS = { 7: [11, 15.6], GS: [4, 15.6], FS: [2, 22.9], H: [5, 18.4], SI: [5, 18.4], G: [5, 18.4], B: [8, 22.9], D: [8, 22.9], C: [8, 18.4], J: [8, 18.4], Z: [8, 18.4], M: [8, 18.4], L: [8, 18.4] };
const MODEL = { 1: 'R62A', 2: 'R142', 3: 'R62', 4: 'R142 or R142A', 5: 'R142', 6: 'R62A or R142A', 7: 'R188', A: 'R211', C: 'R211', E: 'R160', B: 'R68 or R211', D: 'R68 or R211', F: 'R160', M: 'R160', G: 'R211', J: 'R160 or R179', Z: 'R160 or R179', L: 'R143 or R160', N: 'R160 or R68', Q: 'R160', R: 'R160', W: 'R160 or R68', GS: 'R62A', FS: 'R68', H: 'R211', SI: 'R211' };
export const whatRuns = r => { const b = r.length > 1 && r.endsWith('X') ? r[0] : r; return { cars: consist(r)[0], model: MODEL[b] || 'model unknown', old: /^R6/.test(MODEL[b] || '') }; };
export const consist = r => { const b = r.length > 1 && r.endsWith('X') ? r[0] : r; return CARS[b] || ('123456'.includes(b) ? [10, 15.6] : [10, 18.4]); };
export const baseOf = r => r.length > 1 && r.endsWith('X') ? r[0] : r;
export const badge = r => ({ GS: 'S', FS: 'S', H: 'S', SI: 'SIR' }[r] || (r.length > 1 && r.endsWith('X') ? r[0] : r));

// New York wall clock for a unix time in seconds
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
export function nyc(t) {
  const p = Object.fromEntries(fmt.formatToParts(t * 1000).map(q => [q.type, q.value]));
  const secs = +p.hour * 3600 + +p.minute * 60 + +p.second;
  return { ymd: p.year + p.month + p.day, secs, midnight: Math.floor(t) - secs, dow: new Date(Date.UTC(+p.year, p.month - 1, +p.day)).getUTCDay() };
}

// Height to draw a point of track at. Tunnels are stored from -14 down. At street level they are drawn flat,
// dipping only where one line passes under another; in the underground view (u = 1) at full, stretched depth.
export const DEEP = 1.6, level = (y, u) => { if (y >= 0) return y; const s = Math.min(0, y + 14); return s + (y * DEEP - s) * u; };
const AC = .22; // share of a run spent accelerating, and again braking
const ease = u => { u = u < 0 ? 0 : u > 1 ? 1 : u; const k = 1 / (1 - AC); return u < AC ? k * u * u / (2 * AC) : u > 1 - AC ? 1 - k * (1 - u) * (1 - u) / (2 * AC) : k * (u - AC / 2); };

// a plain name for the hours in three 24-bit masks: weekday, Saturday, Sunday
export function whenRuns([w, sa, su]) {
  const only = (m, hs) => m && [...Array(24).keys()].every(h => !(m >> h & 1) || hs.includes(h)), night = [22, 23, 0, 1, 2, 3, 4, 5, 6], rush = [6, 7, 8, 9, 10, 15, 16, 17, 18, 19, 20];
  if (!w && (sa || su)) return only(sa | su, night) ? 'Late nights' : 'Weekends'; if (only(w | sa | su, night)) return 'Late nights'; if (w && !sa && !su) return only(w, rush) ? 'Rush hours' : 'Weekdays'; return 'Not at this hour';
}
export class Net {
  constructor(d) {
    this.d = d; this.origin = d.origin; this.routes = d.routes;
    this.stations = d.stations.map((s, i) => ({ i, id: s[0], name: s[1], x: s[2], z: s[3], y: s[4], complex: s[5], routes: s[6], note: s[7], N: s[8], S: s[9] }));
    this.byId = new Map(this.stations.map(s => [s.id, s]));
    this.patterns = d.patterns.map((p, i) => ({ i, route: p[0], shape: p[1], head: p[2], stops: p[3], d: p[4] }));
    this.byRoute = {}; for (const p of this.patterns) (this.byRoute[p.route] ||= []).push(p);
    this.shapes = d.shapes.map(() => null); this.on = d.passes.map(l => { const m = new Map(); for (let i = 0; i < l.length; i += 2) m.set(l[i], l[i + 1]); return m; }); // stations along each shape
    this.shapesOf = {}; for (const p of this.patterns) (this.shapesOf[baseOf(p.route)] ||= new Set()).add(p.shape);
    // whole-station complexes, for labels and search
    const c = new Map();
    for (const s of this.stations) {
      const k = c.get(s.complex) || { key: s.complex, name: s.name, x: 0, z: 0, y: -99, routes: [], members: [] };
      k.members.push(s); for (const r of s.routes) if (!k.routes.includes(r)) k.routes.push(r); c.set(s.complex, k);
    }
    const order = r => d.routes[r] ? Object.keys(d.routes).indexOf(r) : 99;
    this.places = [...c.values()].filter(k => k.routes.length).map(k => {
      for (const m of k.members) { k.x += m.x / k.members.length; k.z += m.z / k.members.length; k.y = Math.max(k.y, m.y); }
      const busiest = k.members.reduce((a, b) => b.routes.length > a.routes.length ? b : a); k.name = busiest.name; k.note = k.members.find(m => m.note)?.note || '';
      k.routes = k.routes.filter(r => !(r.endsWith('X') && k.routes.includes(r[0]))).sort((a, b) => order(a) - order(b)); return k;
    });
    this.placeOf = new Map(); for (const p of this.places) for (const m of p.members) this.placeOf.set(m.i, p);
    // typical minutes for each hop, used to place live trains between stops
    this.hop = new Map();
    for (const tr of Object.values(d.trips)) for (let i = 1; i < tr.length; i += 3) {
      const st = d.patterns[tr[i]][3], tm = d.timings[tr[i + 1]];
      for (let k = 0; k < tm.length; k++) { const key = st[k] * 1000 + st[k + 1]; if (!this.hop.has(key)) this.hop.set(key, tm[k]); }
    }
    this.finished = new Map(); this.known = new Map(); // every stop the feed has listed for a train, including ones it has since dropped
    this.offTrack = this.moved = 0; this.under = 0; // 0: underground lines are drawn at street level, 1: at their depth
    this.day = null; this.trains = new Map(); this.liveTrips = null; this.liveAt = 0; this.next = 0;
  }
  shape(i) {
    if (this.shapes[i]) return this.shapes[i];
    const s = decodeTrack(this.d.shapes[i].slice(1)), n = s.x.length; s.c = new Float32Array(n);
    for (let k = 1; k < n; k++) s.c[k] = s.c[k - 1] + Math.hypot(s.x[k] - s.x[k - 1], s.z[k] - s.z[k - 1]);
    s.len = s.c[n - 1]; return this.shapes[i] = s;
  }
  // point at distance q along shape s; runs on straight past either end
  at(s, q, o) {
    let a = 0, b = s.c.length - 1;
    if (o.k > 0 && o.k < b && s.c[o.k - 1] <= q && s.c[o.k] >= q) b = o.k; else while (b - a > 1) { const m = (a + b) >> 1; if (s.c[m] <= q) a = m; else b = m; }
    if (o.k === b) a = b - 1; else a = b - 1;
    const L = s.c[b] - s.c[a] || 1, u = (q - s.c[a]) / L, uc = u < 0 ? 0 : u > 1 ? 1 : u;
    o.k = b; o.dx = (s.x[b] - s.x[a]) / L; o.dz = (s.z[b] - s.z[a]) / L;
    o.x = s.x[a] + (s.x[b] - s.x[a]) * u; o.z = s.z[a] + (s.z[b] - s.z[a]) * u;
    o.y = s.y[a] + (s.y[b] - s.y[a]) * uc; o.raw = o.y; if (o.y < 0) o.y = level(o.y, this.under); o.w = s.w[a] + (s.w[b] - s.w[a]) * uc; return o;
  }
  services(ymd, dow) {
    const on = new Set(this.d.cal.filter(c => c[1][dow] === '1' && c[2] <= ymd && ymd <= c[3]).map(c => c[0]));
    for (const [s, date, t] of this.d.exc) if (date === ymd) t === 1 ? on.add(s) : on.delete(s);
    if (!on.size) on.add(dow === 0 ? 'Sunday' : dow === 6 ? 'Saturday' : 'Weekday'); // past the timetable's last day
    return on;
  }
  loadDay(now) {
    const n = nyc(now); if (this.day === n.ymd) return; this.day = n.ymd; this.trips = [];
    for (const back of [1, 0, -1]) { // yesterday's late trains, today's, and the first few hours of tomorrow's
      const m = nyc(n.midnight - back * 86400 + 43200);
      for (const s of this.services(m.ymd, m.dow)) {
        const tr = this.d.trips[s]; if (!tr) continue; let t = 0;
        for (let i = 0; i < tr.length; i += 3) { t += tr[i]; if (back > 0 && t < 72000 || back < 0 && t > 18000) continue; this.trips.push({ id: s + m.ymd + '-' + i, t0: m.midnight + t, p: this.patterns[tr[i + 1]], tm: this.d.timings[tr[i + 2]] }); }
      }
    }
    for (const t of this.trips) t.t1 = t.t0 + t.tm.reduce((a, b) => a + b, 0);
    this.trips.sort((a, b) => a.t0 - b.t0);
  }
  make(id, p, A, R) { const [n, len] = consist(p.route); return { id, p, A, R, nx: 0, n, len, L: n * len, shape: this.shape(p.shape), route: p.route, s: null, v: 0, here: false, since: 0, skips: [], h: { k: 0 } }; }

  /* ---------- timetable trains ---------- */
  refresh(now, force) {
    if (this.liveTrips && !force) return; this.loadDay(now); const seen = new Set(), fresh = new Set();
    for (const t of this.trips) {
      if (t.t0 - 45 > now) break; if (t.t1 + 25 < now && !this.trains.has(t.id)) continue; if (t.t1 + 300 < now) continue; seen.add(t.id); if (this.trains.has(t.id) || !force && this.finished.has(t.id)) continue;
      let a = t.t0; const A = [a, ...t.tm.map(x => a += x)], R = A.map((x, i) => i ? x - Math.min(25, t.tm[i - 1] * .3) : x), k = this.make(t.id, t.p, A, R); this.trains.set(t.id, k); this.byTime(k, now); fresh.add(k);
    }
    for (const [k, t] of this.trains) if (!seen.has(k) || t.done) { this.trains.delete(k); if (t.done) this.finished.set(k, now); }
    if (fresh.size) this.settle(fresh, now);
  }
  // put a train exactly where its times say, with no memory of where it was
  byTime(t, now) {
    const { d } = t.p, A = t.A, R = t.R, half = t.L / 2, n = A.length; let i = 0; while (i < n - 1 && A[i] <= now) i++; t.nx = i; const last = i === n - 1; t.v = 0; t.lim = Infinity;
    if (i === 0 || now >= R[i]) { t.s = d[i] + half; t.here = true; t.since = i ? R[i] : now - 60; t.done = last && now > R[i] + 25; } else { t.here = false; t.s = d[i - 1] + (d[i] - d[i - 1]) * ease((now - A[i - 1]) / Math.max(1, R[i] - A[i - 1])) + half; }
    t.moving = !t.here; t.gap = Math.max(0, d[i] + half - t.s); this.at(t.shape, t.s, t.h);
  }
  // after trains appear, pull apart any that overlap (one with no room at the start of its track waits to appear), and make sure each still heads for the first stop in front of it
  settle(set, now) { for (const t of arrange(this, set)) { t.v = 0; if (t.s < t.L - 4) { this.trains.delete(t.id); this.junctions.drop(t); continue; } this.aim(t, now); } }
  aim(t, now) {
    const half = t.L / 2, d = t.p.d; if (t.live) { // a stop the feed has just dropped may now be in front again
      const have = new Set(t.p.stops), first = d[0]; for (const i of [...new Set([...(this.known.get(t.id) || []), ...(t.usual?.stops || [])])].sort((a, b) => (this.on[t.p.shape].get(b) || 0) - (this.on[t.p.shape].get(a) || 0))) { const q = this.on[t.p.shape].get(i); if (q === undefined || have.has(i) || q >= first || q + half < t.s - .04) continue; t.p.stops.unshift(i); d.unshift(q); t.A.unshift(now); t.R.unshift(now); t.nx = 0; } }
    let k = 0; while (k < d.length - 1 && d[k] + half < t.s - .04) k++; t.nx = k; const left = d[k] + half - t.s; t.here = Math.abs(left) < .5; if (t.here) t.since = now - 20; t.moving = !t.here; t.gap = Math.max(0, left); this.at(t.shape, t.s, t.h);
  }

  /* ---------- live trains ---------- */
  // distances of these stops along a shape, or null if the shape doesn't pass them all in order
  fit(si, F) { const m = this.on[si], o = []; let last = -1e9; for (const f of F) { const q = m.get(f[0]); if (q === undefined || q <= last) return null; o.push(last = q); } return o; }
  track(route, F, usual, dir) {
    if (usual) { const d = this.fit(usual.shape, F); if (d) return [usual.shape, d]; } const best = l => { let b = null; for (const si of l) { const d = this.fit(si, F); if (!d) continue; const len = d.at(-1) - d[0], tail = this.shape(si).len - d.at(-1); if (!b || len + tail * .01 < b[2]) b = [si, d, len + tail * .01]; } return b; };
    const way = l => [...l].filter(si => (/\.S\d/.test(this.d.shapes[si][0]) ? 'S' : 'N') === dir), own = this.shapesOf[baseOf(route)] || [], all = [...this.d.shapes.keys()]; // same direction first: a short stop list can fit both
    const b = best(way(own)) || best(way(all)) || best(own) || best(all); if (b) return b;
    this.offTrack++; let top = null; for (const si of this.d.shapes.keys()) { const m = this.on[si]; let last = -1e9, n = 0; const keep = F.filter(f => { const q = m.get(f[0]); if (q === undefined || q <= last) return false; last = q; n++; return true; }); if (!top || n > top[2]) top = [si, keep, n]; } // no single track passes every stop: use the one that passes most
    return top && top[2] ? [top[0], this.fit(top[0], top[1]), 0, top[1]] : null;
  }
  // the timetabled trip this is, found by line, direction and departure time
  usualTrip(t, dir, clock) {
    if (t.start == null) return null; const t0 = clock.midnight + t.start + (!t.date || t.date === clock.ymd ? 0 : t.date > clock.ymd ? 86400 : -86400);
    if (this.slotDay !== this.day) { this.slotDay = this.day; this.slots = new Map(); for (const x of this.trips) { const k = baseOf(x.p.route) + this.dir(x.p) + Math.round(x.t0 / 30); this.slots.set(k, x.p); } }
    const k = baseOf(t.r) + dir, n = Math.round(t0 / 30); return this.slots.get(k + n) || this.slots.get(k + (n - 1)) || this.slots.get(k + (n + 1)) || null;
  }
  // live = {at, trains:[{id,r,run,stopped,stops:[[stopId,leaves,arrives],...]}]}
  setLive(live) {
    this.feed = live; const now = live.at, clock = nyc(now), seen = new Set(), fresh = new Set(), first = !this.liveTrips; this.loadDay(now); this.liveAt = now; this.liveTrips = []; if (first) this.trains.clear();
    for (const x of live.trains) {
      let F = x.stops.map(([id, dep, arr]) => [this.byId.get(id.slice(0, 3))?.i, dep || arr, arr || dep]).filter(f => f[0] !== undefined && f[1] > 0); if (!F.length) continue;
      { const l = this.known.get(x.id) || [], ids = F.map(f => f[0]), k = l.indexOf(ids[0]); this.known.set(x.id, (k < 0 ? l.filter(i => !ids.includes(i)) : l.slice(0, k)).concat(ids)); }
      const old = this.trains.get(x.id), dir = x.stops[0][0][3] || 'N'; let usual = old?.usual; if (usual === undefined) { usual = this.usualTrip(x, dir, clock); if (usual && F.filter(f => usual.stops.includes(f[0])).length < F.length * .6) usual = null; }
      let si, d; if (old && (d = this.fit(old.p.shape, F))) si = old.p.shape; else { const b = this.track(x.r, F, usual, dir); if (!b) continue; [si, d] = b; if (b[3]) F = b[3]; }
      const ends = F.at(-1)[0], p = { route: this.routes[x.r] ? x.r : baseOf(x.r), shape: si, head: usual && usual.stops.at(-1) === ends ? usual.head : this.stations[ends].name, stops: F.map(f => f[0]), d: d.slice() }, A = F.map(f => f[1]), R = F.map(f => f[2]);
      const at = i => this.on[si].get(i), skips = usual ? usual.stops.filter(i => !p.stops.includes(i) && at(i) > d[0] && at(i) < d.at(-1)) : [];
      this.liveTrips.push({ id: x.id, p, A, R, from: 0, nx: 0, t0: A[0], skips });
      const origin = usual ? usual.stops[0] === F[0][0] : false, starts = x.start == null ? null : clock.midnight + x.start + (!x.date || x.date === clock.ymd ? 0 : x.date > clock.ymd ? 86400 : -86400);
      if (!old) { if (!x.run || this.finished.has(x.id) || origin && A[0] > now + 45 || starts !== null && starts > now + 45 || A.at(-1) < now - 90) continue; const t = this.make(x.id, p, A, R); Object.assign(t, { live: true, usual, skips, held: x.stopped, seen: now }); this.enter(t, now, origin); t.born = now; this.trains.set(x.id, t); fresh.add(t); seen.add(x.id); continue; }
      seen.add(x.id); this.update(old, p, A, R, now); Object.assign(old, { usual, skips, held: x.stopped, seen: now, live: true });
    }
    for (const [k, t] of this.trains) { // gone from the feed: let it finish its last stop or two, otherwise remove it
      if (seen.has(k)) continue; const rest = t.p.stops.length - t.nx, gone = now - (t.seen || 0); if (!t.live || t.done || gone > 300 || gone > 75 && rest > 2) this.trains.delete(k); else if (rest <= 2) for (let i = t.nx; i < t.R.length; i++) { t.R[i] = Math.min(t.R[i], now + 20 * (i - t.nx)); t.A[i] = Math.min(t.A[i], now + 20 * (i - t.nx)); }
    }
    if (fresh.size) this.settle(fresh, now); for (const [k, t] of this.finished) if (now - t > 7200) this.finished.delete(k); if (this.known.size > 4000) { const on = new Set(live.trains.map(x => x.id)); for (const k of this.known.keys()) if (!on.has(k)) this.known.delete(k); }
  }
  // start afresh from the last update, for example after the computer has been asleep
  reset(now) { this.trains.clear(); this.junctions = null; if (!this.liveTrips) { this.finished.clear(); return this.refresh(now); } const at = this.liveAt; this.setLive({ ...this.feed, at: now }); this.liveAt = at; }
  // first sight of a live train: on the way from the stop before, by the clock
  enter(t, now, origin) {
    const { stops, d } = t.p, half = t.L / 2, on = this.on[t.p.shape]; let before = null, bi = null; const u = t.usual, k = u ? u.stops.indexOf(stops[0]) : -1; if (k > 0) { bi = u.stops[k - 1]; before = on.get(bi); }
    if (before === undefined || before === null || before >= d[0]) { before = null; if (!origin) for (const [i, q] of on) if (q < d[0] - 60 && (before === null || q > before) && (this.d.hours[i][baseOf(t.route)])) { before = q; bi = i; } }
    if (origin || before === null || t.held || now >= t.R[0]) { t.s = d[0] + half; t.here = true; t.since = now - 20; t.moving = false; t.gap = 0; } else {
      const hop = d[0] - before, T = Math.max(20, (this.hop.get(bi * 1000 + stops[0]) || hop / 11 + 30) - 25), u = 1 - (t.R[0] - now) / T; t.s = before + Math.max(Math.min(t.L + 12, hop * .4), hop * ease(u)) + half; t.gap = d[0] + half - t.s; t.here = false; t.moving = true; if (t.gap < 1) { t.s = d[0] + half; t.here = true; t.since = now; t.moving = false; } }
    this.at(t.shape, t.s, t.h);
  }
  // new times for a train already on the map. It keeps its place; stops it has not reached yet stay on its list
  update(t, p, A, R, now) {
    const half = t.L / 2; if (p.shape !== t.p.shape) { const q = this.nearest(this.shape(p.shape), t.h.x, t.h.z); t.shape = this.shape(p.shape); t.h.k = 0; if (q === null) { t.p = p; t.A = A; t.R = R; this.moved++; this.junctions?.drop(t); t.zones = null; this.enter(t, now, false); return; } t.s = q; t.lim = Infinity; this.junctions?.drop(t); t.zones = null; }
    const on = this.on[p.shape], cur = t.p.stops[t.nx], wasHere = t.here, keep = [];
    for (let i = t.nx; i < t.p.stops.length; i++) { const s = t.p.stops[i], q = on.get(s); if (q === undefined || q >= p.d[0] || q + half < t.s - .04 || p.stops.includes(s)) continue; keep.push([s, q, Math.min(t.R[i], now), Math.min(t.A[i], now)]); }
    let cut = 0; while (cut < p.stops.length - 1 && p.d[cut] + half < t.s - .04) cut++; // stops the drawing has already served
    t.p = { ...p, stops: [...keep.map(k => k[0]), ...p.stops.slice(cut)], d: [...keep.map(k => k[1]), ...p.d.slice(cut)] }; t.A = [...keep.map(k => k[3]), ...A.slice(cut)]; t.R = [...keep.map(k => k[2]), ...R.slice(cut)]; t.nx = 0;
    t.here = wasHere && t.p.stops[0] === cur; if (!t.here) { t.gap = Math.max(0, t.p.d[0] + half - t.s); t.moving = true; }
  }
  // move everything on by dt seconds. leap: jump straight to the timetable, for fast replays
  step(now, dt, leap) {
    if (leap) { for (const t of this.trains.values()) this.byTime(t, now); this.settle(new Set(this.trains.values()), now); return; }
    this.tick = (this.tick || 0) + dt; if (this.tick >= .5 || !this.space) { this.tick = 0; signal(this, now); }
    for (const t of this.trains.values()) { drive(this, t, now, dt); this.at(t.shape, t.s, t.h); }
  }
  // distance along a shape of the point closest to x,z; null if the shape doesn't pass there
  nearest(s, x, z) {
    let best = 120, at = null;
    for (let i = 1; i < s.x.length; i++) { const dx = s.x[i] - s.x[i - 1], dz = s.z[i] - s.z[i - 1], u = Math.max(0, Math.min(1, ((x - s.x[i - 1]) * dx + (z - s.z[i - 1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - s.x[i - 1] - dx * u, z - s.z[i - 1] - dz * u); if (d < best) { best = d; at = s.c[i - 1] + (s.c[i] - s.c[i - 1]) * u; } }
    return at;
  }
  // when a train reaches stop k: always the MTA's time, or now if it is standing there
  eta(t, k, now) { return !t.A ? null : k === t.nx && t.here ? now : Math.max(now, (t.R || t.A)[k]); }
  // its time has passed but it isn't there yet
  due(t, k, now) { return !(k === t.nx && t.here) && (t.R || t.A)[k] < now + 5; }
  arrivals(place, now, timetable) {
    const lv = !timetable && this.liveTrips; if (!lv) this.loadDay(now); const ids = new Set(place.members.map(m => m.i)), o = [], seen = new Set();
    const put = (id, p, k, at, due, here) => { const s = this.stations[p.stops[k]], dir = this.dir(p); o.push({ id, route: p.route, head: p.head, at, dir, way: s[dir] && s[dir] !== 'Last Stop' ? s[dir] : 'To ' + p.head, due: !!due, here: !!here }); };
    for (const t of this.trains.values()) { // trains on the map first, so the list and the map always agree
      if (!t.A) continue; seen.add(t.id); const k = t.p.stops.findIndex((s, i) => i >= t.nx && ids.has(s)); if (k < 0 || k === t.p.stops.length - 1) continue; const at = this.eta(t, k, now); if (at < now + 2700) put(t.id, t.p, k, at, this.due(t, k, now), k === t.nx && t.here);
    }
    for (const t of lv || this.trips) {
      if (!lv) { if (t.t0 > now + 2700) break; if (t.t1 < now) continue; } if (seen.has(t.id)) continue;
      const k = t.p.stops.findIndex(s => ids.has(s)); if (k < 0 || k === t.p.stops.length - 1) continue;
      let a; if (t.A) a = t.R[k]; else { a = t.t0; for (let i = 0; i < k; i++) a += t.tm[i]; }
      if (a >= now - 5 && a < now + 2700) put(t.id, t.p, k, a);
    }
    return o.sort((a, b) => a.at - b.at);
  }
  // which lines stop here at this time, and when the others do
  serving(place, t) {
    const n = nyc(t), h = Math.floor(n.secs / 3600), key = n.ymd + h; if (place.at === key) return place.serve; const on = this.services(n.ymd, n.dow), day = on.has('Weekday') ? 0 : on.has('Saturday') ? 1 : on.has('Sunday') ? 2 : n.dow === 0 ? 2 : n.dow === 6 ? 1 : 0, now = [], later = [];
    for (const r of place.routes) { const b = [0, 0, 0]; for (const m of place.members) { const x = this.d.hours[m.i][r]; if (x) for (let i = 0; i < 3; i++) b[i] |= x[i]; } if (b[day] >> h & 1) now.push(r); else later.push([r, whenRuns(b)]); }
    place.at = key; return place.serve = { now, later };
  }
  dir(p) { return /\.S\d/.test(this.d.shapes[p.shape][0]) ? 'S' : 'N'; }
  // gap between each train and the one ahead of it, in seconds, measured at the next stop they share
  gaps(list, soon = []) { // soon: trips about to start part-way along, which will fill a gap
    const o = [], pool = list.concat(soon);
    for (const b of list) {
      let best = null;
      for (const a of pool) {
        if (a === b) continue; let i = a.nx, j = -1; for (; i < a.A.length; i++) if ((j = b.p.stops.indexOf(a.p.stops[i], b.nx)) >= 0) break; if (j < 0) continue; // first stop still ahead of both
        const x = a.p.stops[i], g = b.A[j] - a.A[i]; if (g < 0 || g === 0 && a.id > b.id) continue; if (!best || g < best.gap) best = { ahead: a, behind: b, gap: g, at: x };
      }
      if (best) o.push(best);
    }
    return o;
  }
  // is a line running evenly? one row for each direction
  health(route, now) {
    const same = r => r === route || r === route + 'X', run = [...this.trains.values()].filter(t => same(t.route) && t.A && t.nx < t.p.stops.length); this.loadDay(now);
    const plan = this.trips.filter(t => same(t.p.route) && t.t0 <= now && t.t1 > now).map(t => { let a = t.t0; const A = [a, ...t.tm.map(v => a += v)]; return { id: t.id, p: t.p, A, nx: Math.max(0, A.findIndex(v => v > now)) }; });
    const soon = (this.liveTrips && run.some(t => t.live) ? this.liveTrips.filter(t => same(t.p.route) && !this.trains.has(t.id) && t.A[0] > now - 60)
      : this.trips.filter(t => same(t.p.route) && t.t0 > now && t.t0 < now + 3600 && !this.trains.has(t.id)).map(t => ({ id: t.id, p: t.p, A: t.tm.reduce((l, v) => (l.push(l.at(-1) + v), l), [t.t0]), nx: 0 })));
    // the usual gap at one stop around this time, since branches and express stops see fewer trains
    const known = {}, usual = (stop, dir) => { const k = stop + dir; if (k in known) return known[k]; const at = []; for (const t of this.trips) { if (!same(t.p.route) || t.t0 > now + 3000 || t.t1 < now - 2400) continue; const i = t.p.stops.indexOf(stop); if (i < 0 || this.dir(t.p) !== dir) continue; let a = t.t0; for (let j = 0; j < i; j++) a += t.tm[j]; if (Math.abs(a - now) < 2700) at.push(a); } at.sort((a, b) => a - b); let most = 0; for (let i = 1; i < at.length; i++) most = Math.max(most, at[i] - at[i - 1]); return known[k] = at.length > 2 ? { avg: (at.at(-1) - at[0]) / (at.length - 1), most } : null; };
    const mean = l => l.length ? l.reduce((s, g) => s + g.gap, 0) / l.length : null;
    return ['N', 'S'].map(d => {
      const mine = run.filter(t => this.dir(t.p) === d), g = this.gaps(mine, soon.filter(t => this.dir(t.p) === d)), planned = mean(this.gaps(plan.filter(t => this.dir(t.p) === d))), avg = mean(g), heads = {};
      for (const t of mine.length ? mine : []) heads[t.p.head] = (heads[t.p.head] || 0) + 1;
      for (const x of g) { x.usual = usual(x.at, d); x.late = !!x.usual && x.gap > Math.max(x.usual.avg * 1.7, x.usual.most + 90, x.usual.avg + 210); x.close = !!x.usual && x.gap < Math.min(150, x.usual.avg * .4); }
      const over = g.filter(x => x.late), worst = (over.length ? over : g).reduce((a, b) => !a || b.gap > a.gap ? b : a, null);
      return { dir: d, trains: mine.length, to: Object.keys(heads).sort((a, b) => heads[b] - heads[a]).slice(0, 2), avg, planned, worst, late: over.length > 0, bunched: route === 'GS' ? [] : g.filter(x => x.close && x.ahead.p.route === x.behind.p.route) };
    }).filter(d => d.trains);
  }
}
