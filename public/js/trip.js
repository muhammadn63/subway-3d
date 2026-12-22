// Trip planner: works on live trains' own stop lists first, and the timetable only for trains the feed doesn't list yet.
import { baseOf } from './net.js';
const AHEAD = 4 * 3600, RIDES = 4;

export class Planner {
  constructor(net) { this.net = net; this.placeAt = net.stations.map(s => net.placeOf.get(s.i)); }
  // seconds to change trains: a rough guess, since the feed gives no walking times
  walk(a, b) { if (a === b) return 60; const p = this.net.stations[a], q = this.net.stations[b]; return Math.round(Math.max(120, 75 + Math.hypot(p.x - q.x, p.z - q.z) / 1.1 + Math.abs(p.y - q.y) * 3)); }
  // every train someone could still catch: {id, p, k, A, R, live}. k is the next stop
  trains(now, timetable) {
    const net = this.net, out = [], seen = new Set(), last = new Map(), live = !timetable && net.liveTrips; net.loadDay(now);
    const put = (id, p, k, A, R, live) => { if (p.stops.length - k > 1) out.push({ id, p, k, A, R, live }); };
    if (live) for (const t of live) { const key = baseOf(t.p.route) + net.dir(t.p); last.set(key, Math.max(last.get(key) || 0, t.t0)); }
    for (const t of net.trains.values()) if (t.A) { seen.add(t.id); put(t.id, t.p, t.nx, t.A.map((a, i) => i < t.nx ? 0 : Math.max(a, i === t.nx && t.here ? now : 0)), t.R.map((_, i) => i < t.nx ? 0 : net.eta(t, i, now)), !!live); }
    if (live) for (const t of live) if (!seen.has(t.id) && t.A.at(-1) > now) { seen.add(t.id); put(t.id, t.p, Math.max(0, t.A.findIndex(a => a > now)), t.A, t.R, true); }
    for (const t of net.trips) {
      if (t.t0 > now + AHEAD) break; if (t.t1 < now || seen.has(t.id)) continue; if (live && t.t0 <= Math.max(now, (last.get(baseOf(t.p.route) + net.dir(t.p)) || 0) + 90)) continue; // the feed already speaks for these
      let a = t.t0; const A = [a, ...t.tm.map(x => a += x)], R = A.map((x, i) => i ? x - Math.min(25, t.tm[i - 1] * .3) : x); put(t.id, t.p, Math.max(0, A.findIndex(v => v > now)), A, R, false);
    }
    return out;
  }
  // earliest arrivals for up to RIDES trains. start: Map station -> {at, leg?}. Returns the best trip for each number of trains
  search(trains, start, goal, ban) {
    const net = this.net, N = net.stations.length; let ready = new Float64Array(N).fill(Infinity), from = new Array(N).fill(null); const best = new Float64Array(N).fill(Infinity), found = [];
    for (const [s, v] of start) { ready[s] = v.at; from[s] = v; } let cap = Infinity;
    for (let r = 0; r < RIDES; r++) {
      const got = new Map();
      for (const t of trains) {
        if (ban?.has(t.id) || ban?.has(baseOf(t.p.route))) continue; let on = -1, src = null; const S = t.p.stops;
        for (let i = t.k; i < S.length; i++) {
          const s = S[i]; if (on >= 0) { const at = t.R[i]; if (at < best[s] - .5 && at < cap) { best[s] = at; got.set(s, { at, t, on, off: i, src }); } }
          if (i < S.length - 1 && ready[s] <= t.A[i] && (on < 0 || from[s] && src && ready[s] < ready[S[on]] - 1e9)) { on = i; src = from[s]; }
        }
      }
      if (!got.size) break; let end = null; for (const m of goal.members) { const g = got.get(m.i); if (g && (!end || g.at < end.at)) end = g; } if (end) { found.push(this.unroll(end)); cap = end.at; }
      ready = new Float64Array(N).fill(Infinity); from = new Array(N).fill(null);
      for (const [s, g] of got) for (const m of this.placeAt[s]?.members || []) { const at = g.at + this.walk(s, m.i); if (at < ready[m.i]) { ready[m.i] = at; from[m.i] = { at, prev: g }; } }
    }
    return found;
  }
  unroll(end) { const legs = []; for (let g = end; g; g = g.src?.prev) legs.unshift({ t: g.t, on: g.on, off: g.off }); return legs; }
  // change where there is most time to spare, when two trains share more than one station
  comfort(legs) {
    for (let i = 0; i + 1 < legs.length; i++) { const a = legs[i], b = legs[i + 1]; let top = null; for (let x = a.on + 1; x < a.t.p.stops.length; x++) { const s = a.t.p.stops[x], pl = this.placeAt[s]; for (let y = b.t.k; y < b.off; y++) { const q = b.t.p.stops[y]; if (this.placeAt[q] !== pl) continue; const w = this.walk(s, q), spare = b.t.A[y] - a.t.R[x] - w; if (spare < 0) continue; const score = Math.min(spare, 240) - w * .8; if (!top || score > top.score + 1) top = { score, x, y }; } } if (top) { a.off = top.x; b.on = top.y; } }
    return legs;
  }
  // the trip as the page shows it
  build(legs, now, ready, trains) {
    const st = this.net.stations, L = legs.map(({ t, on, off, riding }) => ({ id: t.id, route: t.p.route, head: t.p.head, live: t.live, shape: t.p.shape, on: t.p.stops[on], off: t.p.stops[off], dep: t.A[on], arr: t.R[off], dFrom: t.p.d[on], dTo: t.p.d[off], stops: off - on, riding: !!riding }));
    for (let i = 0; i < L.length; i++) { const l = L[i]; l.board = this.placeAt[l.on]; l.alight = this.placeAt[l.off]; if (i) { const p = L[i - 1]; l.walk = this.walk(p.off, l.on); l.spare = l.dep - p.arr - l.walk; l.tight = l.spare < 120; } else { l.walk = 0; l.spare = l.dep - ready; } if ((l.tight || !i) && trains) l.backup = this.after(trains, l, l.dep + 1); }
    return { legs: L, arr: L.at(-1).arr, dep: L[0].dep, total: L.at(-1).arr - now, changes: L.length - 1, scheduled: L.some(l => !l.live), key: L.map(l => l.id + ':' + l.on + '>' + l.off).join('|'), lines: L.map(l => baseOf(l.route)).join('>') };
  }
  // a timetabled train that has since turned up in the live feed under its own id
  match(trains, l) { let b = null; for (const t of trains) { if (!t.live || baseOf(t.p.route) !== baseOf(l.route)) continue; const i = t.p.stops.indexOf(l.on, t.k), j = t.p.stops.indexOf(l.off, i + 1); if (i < 0 || j < 0) continue; const d = Math.abs(t.A[i] - l.dep); if (d < 300 && (!b || d < b.d)) b = { t, d }; } return b?.t; }
  // next train making the same hop after a given time
  after(trains, leg, t) {
    let b = null; for (const x of trains) { if (x.id === leg.id) continue; let on = -1, off = -1; for (let i = x.k; i < x.p.stops.length; i++) { const pl = this.placeAt[x.p.stops[i]]; if (on < 0 && pl === leg.board && x.A[i] >= t + (x.p.stops[i] === leg.on ? 0 : 60)) on = i; else if (on >= 0 && pl === leg.alight) { off = i; break; } } if (off > 0 && (!b || x.A[on] < b.dep)) b = { id: x.id, route: x.p.route, head: x.p.head, dep: x.A[on], arr: x.R[off], live: x.live }; } return b;
  }
  // from, to: places. opt.access: seconds to reach the first platform. opt.riding: id of a train already being ridden
  plan(from, to, now, { access = 120, timetable = false, riding = null } = {}) {
    if (!from || !to) return { options: [], why: 'missing' }; if (from === to) return { options: [], why: 'same' };
    const trains = this.trains(now, timetable), ready = now + access, start = new Map(), pre = riding && trains.find(t => t.id === riding); let options = [];
    if (pre) { const direct = pre.p.stops.findIndex((s, i) => i > pre.k - 1 && this.placeAt[s] === to); for (let i = pre.k; i < pre.p.stops.length; i++) { const s = pre.p.stops[i], g = { at: pre.R[i], t: pre, on: pre.k, off: i, src: null }; for (const m of this.placeAt[s]?.members || []) { const at = g.at + this.walk(s, m.i); if (!start.has(m.i) || at < start.get(m.i).at) start.set(m.i, { at, prev: g }); } } if (direct >= 0) options.push(this.build([{ t: pre, on: pre.k, off: direct, riding: true }], now, now, trains)); }
    else for (const m of from.members) start.set(m.i, { at: ready });
    const add = found => { for (const legs of found) { const o = this.build(this.comfort(legs), now, pre ? now : ready, trains); if (pre) o.legs[0].riding = true; if (o.legs.some((l, i) => i && l.board === l.alight || l.on === l.off)) continue; if (new Set(o.legs.map(l => l.board)).size < o.legs.length || o.legs.some(l => l.alight === from && !pre)) continue; if (!options.some(q => q.key === o.key || q.lines === o.lines && q.dep === o.dep)) options.push(o); } };
    add(this.search(trains, start, to)); if (!options.length) return { options, why: trains.length ? 'none' : 'notrains' };
    const first = [...options].sort((a, b) => a.arr - b.arr)[0]; if (!pre) { for (const l of new Set(first.legs.map(l => baseOf(l.route)))) add(this.search(trains, start, to, new Set([l]))); add(this.search(trains, start, to, new Set([first.legs[0].id]))); }
    return { options: rank(options), why: null };
  }
  // how a chosen trip stands now: fresh times, and anything that has gone wrong
  check(trip, now, { timetable = false } = {}) {
    const trains = this.trains(now, timetable), by = new Map(trains.map(t => [t.id, t])), warn = [], name = p => p.name, legs = trip.legs.map(l => ({ ...l })); let bad = -1;
    legs.forEach((l, i) => {
      if (l.done) return; let t = by.get(l.id); if (!t && !l.live) { t = this.match(trains, l); if (t) l.id = t.id; } const gone = now > l.dep, prev = legs[i - 1];
      if (!t) { if (now > l.arr - 30) { l.done = true; return; } if (bad < 0) { bad = i; warn.push({ leg: i, kind: 'gone', text: gone ? 'The ' + baseOf(l.route) + ' you were on is no longer in the live data.' : 'The ' + baseOf(l.route) + ' for ' + name(l.alight) + ' is no longer in the live data.' }); } return; }
      const S = t.p.stops, on = S.indexOf(l.on, t.k), off = S.indexOf(l.off, Math.max(t.k, on)); l.live = t.live; l.head = t.p.head; if (on >= 0) { l.dep = t.A[on]; l.shape = t.p.shape; l.dFrom = t.p.d[on]; }
      if (off >= 0) { l.arr = t.R[off]; l.shape = t.p.shape; l.dTo = t.p.d[off]; } else if (now > l.arr - 45 && l.boarded) { l.done = true; return; } else if (bad < 0) { bad = i; warn.push({ leg: i, kind: 'skips', text: 'This ' + baseOf(l.route) + ' no longer stops at ' + name(l.alight) + '.' }); }
      if (on < 0) { if (!l.boarded && l.dep > now + 20 && bad < 0) { bad = i; warn.push({ leg: i, kind: 'skips', text: 'This ' + baseOf(l.route) + ' no longer stops at ' + name(l.board) + '.' }); } else if (!l.boarded && prev && !prev.done && bad < 0) { bad = i; warn.push({ leg: i, kind: 'missed', text: 'The ' + baseOf(l.route) + ' has left ' + name(l.board) + ' before you get there.' }); } else l.boarded = true; }
      if (i && !l.boarded && !prev.done) { l.spare = l.dep - prev.arr - l.walk; l.tight = l.spare < 120; if (l.spare < 0 && bad < 0) { bad = i; warn.push({ leg: i, kind: 'missed', text: 'You’ll miss the ' + baseOf(l.route) + ' at ' + name(l.board) + ' by about ' + Math.max(1, Math.round(-l.spare / 60)) + ' min.' }); } } if (l.tight || !i) l.backup = this.after(trains, l, Math.max(l.dep + 1, prev && l.spare < 0 ? prev.arr + l.walk : 0)); if (l.spare < 0 && prev) l.backup = this.after(trains, l, prev.arr + l.walk);
    });
    const left = legs.filter(l => !l.done); return { ...trip, legs, warn, bad, arr: legs.at(-1).arr, total: legs.at(-1).arr - now, finished: !left.length, now: Math.max(0, legs.findIndex(l => !l.done)) };
  }
}
// fastest first, unless a trip with fewer changes is at most 3 minutes slower
export function rank(l) {
  const best = Math.min(...l.map(o => o.arr)); l = l.filter(o => !l.some(q => q !== o && (q.changes < o.changes - 1 && q.arr <= o.arr + 60 || q.changes < o.changes && q.arr <= o.arr && q.lines.split('>')[0] === o.lines.split('>')[0])) && o.arr <= best + Math.max(900, (best - l[0].dep) * .6)).sort((a, b) => a.arr - b.arr || a.changes - b.changes); const out = []; for (const o of l) { if (out.some(q => q.lines === o.lines && out.length > 1)) continue; out.push(o); if (out.length === 6) break; }
  const top = out[0], easy = out.filter(o => o.changes < top.changes && o.arr <= top.arr + 180).sort((a, b) => a.changes - b.changes || a.arr - b.arr)[0]; if (easy) out.splice(0, 0, ...out.splice(out.indexOf(easy), 1)); return out.slice(0, 3);
}
