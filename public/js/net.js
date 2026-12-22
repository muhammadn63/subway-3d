// The network: track shapes, stations, timetable and live trains.
const undelta = a => { let x = 0, z = 0, n = a.length / 2, X = new Float32Array(n), Z = new Float32Array(n); for (let i = 0; i < n; i++) { x += a[2 * i]; z += a[2 * i + 1]; X[i] = x / 10; Z[i] = z / 10; } return [X, Z]; };
const unrle = a => { const o = []; for (let i = 0; i < a.length; i += 2) for (let k = 0; k < a[i + 1]; k++) o.push(a[i] / 10); return Float32Array.from(o); };
export const decodeTrack = e => { const [x, z] = undelta(e[0]); return { x, z, y: unrle(e[1]), w: unrle(e[2]) }; };

const CARS = { 7: [11, 15.6], GS: [4, 15.6], FS: [2, 18.4], H: [4, 18.4], SI: [5, 18.4], G: [5, 18.4], C: [8, 18.4], J: [8, 18.4], Z: [8, 18.4], M: [8, 18.4], L: [8, 18.4], R: [8, 18.4], W: [8, 18.4] };
export const consist = r => { const b = r.length > 1 && r.endsWith('X') ? r[0] : r; return CARS[b] || ('123456'.includes(b) ? [10, 15.6] : [10, 18.4]); };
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

export class Net {
  constructor(d) {
    this.d = d; this.origin = d.origin; this.routes = d.routes;
    this.stations = d.stations.map((s, i) => ({ i, id: s[0], name: s[1], x: s[2], z: s[3], y: s[4], complex: s[5], routes: s[6], note: s[7], N: s[8], S: s[9] }));
    this.byId = new Map(this.stations.map(s => [s.id, s]));
    this.patterns = d.patterns.map((p, i) => ({ i, route: p[0], shape: p[1], head: p[2], stops: p[3], d: p[4] }));
    this.byRoute = {}; for (const p of this.patterns) (this.byRoute[p.route] ||= []).push(p);
    this.shapes = d.shapes.map(() => null);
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
    this.under = 0; // 0: underground lines are drawn at street level, 1: at their depth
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
    for (const back of [1, 0]) {
      const m = nyc(n.midnight - back * 86400 + 43200);
      for (const s of this.services(m.ymd, m.dow)) {
        const tr = this.d.trips[s]; if (!tr) continue; let t = 0;
        for (let i = 0; i < tr.length; i += 3) { t += tr[i]; if (back && t < 72000) continue; this.trips.push({ id: s + back + '-' + i, t0: m.midnight + t, p: this.patterns[tr[i + 1]], tm: this.d.timings[tr[i + 2]] }); }
      }
    }
    for (const t of this.trips) t.t1 = t.t0 + t.tm.reduce((a, b) => a + b, 0);
    this.trips.sort((a, b) => a.t0 - b.t0);
  }
  make(id, p, A, from) { const [n, len] = consist(p.route); return { id, p, A, from, n, len, L: n * len, shape: this.shape(p.shape), route: p.route, s: null, h: { k: 0 } }; }
  // refresh the set of trains on the tracks
  refresh(now, force) {
    if (this.liveTrips && !force) return; this.loadDay(now); const seen = new Set();
    for (const t of this.trips) {
      if (t.t0 - 45 > now) break; if (t.t1 + 25 < now) continue; seen.add(t.id);
      if (!this.trains.has(t.id)) { let a = t.t0; this.trains.set(t.id, this.make(t.id, t.p, [a, ...t.tm.map(x => a += x)], 0)); }
    }
    for (const k of this.trains.keys()) if (!seen.has(k)) this.trains.delete(k);
  }
  matchPattern(r, ids) {
    let best = null, score = -1;
    for (const p of [...(this.byRoute[r] || []), ...(this.byRoute[r + 'X'] || []), ...(this.byRoute[r[0]] || [])]) {
      let k = p.stops.indexOf(ids[0]); if (k < 0) continue; let hit = 1, j = k; const first = k;
      for (let i = 1; i < ids.length; i++) { const f = p.stops.indexOf(ids[i], j + 1); if (f > 0) { hit++; j = f; } }
      const sc = hit * 100 - (j - first + 1 - hit) * 3 - (p.stops.at(-1) === ids.at(-1) ? 0 : 20) + (first > 0 ? 5 : 0) + p.stops.length * .01;
      if (hit * 2 > ids.length && sc > score) { score = sc; best = p; }
    }
    return best;
  }
  // live = {at, trains:[{id,r,run,stopped,stops:[[stopId,unix],...]}]}
  setLive(live) {
    this.liveAt = live.at; this.liveTrips = []; const seen = new Set(), clock = nyc(live.at);
    for (const t of live.trains) {
      const st = t.stops.map(([id, at]) => [this.byId.get(id.slice(0, 3))?.i, at]).filter(s => s[0] !== undefined && s[1] > 0); if (st.length < 1) continue;
      const old = this.trains.get(t.id), ids = st.map(s => s[0]);
      // stay on the route already chosen for this train as long as it still fits what is ahead
      const keep = old && ids.reduce((k, s) => k === -2 ? k : (k = old.p.stops.indexOf(s, k + 1)) < 0 ? -2 : k, -1) !== -2;
      const p = keep ? old.p : this.matchPattern(t.r, ids); if (!p) continue;
      const at = new Map(st), from = p.stops.indexOf(st[0][0]), A = Array(p.stops.length).fill(null);
      p.stops.forEach((s, i) => { if (i >= from && at.has(s)) A[i] = at.get(s); });
      for (let i = from + 1; i < A.length; i++) if (A[i] === null || A[i] < A[i - 1]) A[i] = A[i - 1] + (this.hop.get(p.stops[i - 1] * 1000 + p.stops[i]) || 90);
      for (let i = from - 1; i >= 0; i--) A[i] = A[i + 1] - (this.hop.get(p.stops[i] * 1000 + p.stops[i + 1]) || 90);
      this.liveTrips.push({ id: t.id, p, A, from, t0: A[0] });
      // leave out trains still waiting to depart, and trips whose last stop is behind them
      const starts = t.start == null ? null : clock.midnight + t.start + (!t.date || t.date === clock.ymd ? 0 : t.date > clock.ymd ? 86400 : -86400);
      const waiting = from === 0 && A[0] > live.at + 45 || starts !== null && starts > live.at + 45, done = A.at(-1) < live.at - 90;
      if (!t.run || waiting || done) continue; seen.add(t.id);
      let n = old;
      if (!n) this.trains.set(t.id, n = this.make(t.id, p, A, from));
      else if (n.p !== p) { const h = { ...n.h }, was = n.s; Object.assign(n, this.make(t.id, p, A, from), { v: n.v }); if (was !== null) n.s = this.nearest(n.shape, h.x, h.z); } // rerouted: same spot, new track
      n.A = A; n.from = from; n.hold = t.stopped ? from : -1; n.live = true; n.seen = live.at;
    }
    // a train can drop out of one update; only remove it once it stays gone
    for (const [k, t] of this.trains) if (!seen.has(k) && (!t.live || live.at - t.seen > 60 || t.A.at(-1) < live.at)) this.trains.delete(k);
  }
  // distance along a shape of the point closest to x,z; null if the shape doesn't pass there
  nearest(s, x, z) {
    let best = 120, at = null;
    for (let i = 1; i < s.x.length; i++) { const dx = s.x[i] - s.x[i - 1], dz = s.z[i] - s.z[i - 1], u = Math.max(0, Math.min(1, ((x - s.x[i - 1]) * dx + (z - s.z[i - 1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - s.x[i - 1] - dx * u, z - s.z[i - 1] - dz * u); if (d < best) { best = d; at = s.c[i - 1] + (s.c[i] - s.c[i - 1]) * u; } }
    return at;
  }
  // Live predictions jump about from one update to the next. Rather than follow every jump, a train
  // drives towards its predicted spot like a real one: limited speed and acceleration, stopping at stations, never in reverse.
  drive(t, aim, dt) {
    const d = t.p.d, n = d.length, half = t.L / 2;
    if (t.s === null || Math.abs(aim - t.s) > 1800) { t.s = aim; t.v = 0; t.aim = aim; }
    const step = (aim - t.aim) / Math.max(dt, .001); if (step >= 0 && step < 30) t.pace = step; t.aim = aim;
    let j = 0; while (j < n - 1 && (d[j] + half < t.s - 2 || aim > d[j] + half + 3)) j++;
    const left = Math.max(0, d[j] + half - t.s), gap = aim - t.s; let want = (t.pace || 0) + gap * .12;
    if (gap < 0 && left > 3) want = Math.max(want, 4); // ahead of the prediction: roll on gently and wait at the next stop
    want = Math.min(Math.max(0, want), 24, Math.sqrt(2.2 * left)); t.v += Math.max(-2.4 * dt, Math.min(1.2 * dt, want - t.v));
    t.s = Math.min(t.s + Math.max(0, t.v) * dt, Math.max(t.s, d[j] + half)); const rest = Math.max(0, d[j] + half - t.s); if (rest < .4 && aim <= d[j] + half + 3) t.v = 0;
    t.nx = j; t.gap = rest; t.moving = rest > 4 || t.v > .5;
  }
  // where a train is: s = distance of its nose along the shape
  place(t, now, dt) {
    const A = t.A, d = t.p.d, n = A.length; let i = Math.max(1, t.live ? t.from : 1); const half = t.L / 2;
    if (t.live && t.from === 0) i = 0;
    while (i < n && A[i] <= now && t.hold !== i) i++;
    let s; t.moving = false;
    if (i >= n) { s = d[n - 1]; t.nx = n - 1; }
    else if (i === 0 || t.hold === i) { s = d[i]; t.nx = i; }
    else {
      const leg = A[i] - A[i - 1], dw = Math.min(25, leg * .3), run = leg - dw; let u = (now - A[i - 1]) / run; t.nx = i;
      if (t.live) u = Math.max(u, .04);
      if (u >= 1) s = d[i]; else if (u <= 0) { s = d[i - 1]; t.nx = i - 1; } else { s = d[i - 1] + (d[i] - d[i - 1]) * ease(u); t.moving = true; }
      t.frac = Math.min(1, Math.max(0, u));
    }
    s += half;
    if (t.live) this.drive(t, s, dt); else { t.s = s; t.gap = Math.max(0, d[t.nx] + half - s); }
    this.at(t.shape, t.s, t.h); return t;
  }
  // when a train on the map reaches stop k: the MTA's time, unless the train is plainly running later than that
  eta(t, k, now) { if (!t.A) return null; if (k === t.nx && !t.moving) return now; const late = t.moving ? Math.max(0, now + t.gap / 13 - t.A[t.nx]) : 0; return Math.max(now, t.A[k] + late); }
  arrivals(place, now, timetable) {
    const lv = !timetable && this.liveTrips; if (!lv) this.loadDay(now); const ids = new Set(place.members.map(m => m.i)), o = [], seen = new Set();
    const put = (id, p, k, at) => { const s = this.stations[p.stops[k]], dir = this.dir(p); o.push({ id, route: p.route, head: p.head, at, dir, way: s[dir] && s[dir] !== 'Last Stop' ? s[dir] : 'To ' + p.head }); };
    for (const t of this.trains.values()) { // trains on the map first, so the list and the map always agree
      if (!t.A) continue; seen.add(t.id); const k = t.p.stops.findIndex((s, i) => i >= t.nx && ids.has(s)); if (k < 0 || k === t.p.stops.length - 1) continue; const at = this.eta(t, k, now); if (at < now + 2700) put(t.id, t.p, k, at);
    }
    for (const t of lv || this.trips) {
      if (!lv) { if (t.t0 > now + 2700) break; if (t.t1 < now) continue; } if (seen.has(t.id)) continue;
      const k = t.p.stops.findIndex(s => ids.has(s)); if (k < 0 || k === t.p.stops.length - 1) continue;
      let a; if (t.A) { if (k < t.from) continue; a = t.A[k]; } else { a = t.t0; for (let i = 0; i < k; i++) a += t.tm[i]; }
      if (a >= now - 5 && a < now + 2700) put(t.id, t.p, k, a);
    }
    return o.sort((a, b) => a.at - b.at);
  }
  dir(p) { return /\.\.S/.test(this.d.shapes[p.shape][0]) ? 'S' : 'N'; }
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
    const soon = (this.liveTrips && run.some(t => t.live) ? this.liveTrips.filter(t => same(t.p.route) && !this.trains.has(t.id) && t.A[t.from] > now - 60).map(t => ({ ...t, nx: t.from }))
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
