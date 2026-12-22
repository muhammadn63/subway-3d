// The moments worth jumping to in the time machine: big gaps, bunched trains, and trains that stood still.
// Worked out from the saved positions, which are themselves estimates between stations.
import { nyc, baseOf } from './public/js/net.js';

export class Highlights {
  constructor(net) { this.net = net; this.lines = Object.keys(net.routes); this.trains = new Map(); this.passed = new Map(); this.last = 0; this.gaps = []; this.bunches = []; this.stops = []; this.plans = new Map(); }
  // how often this line is meant to stop here around this time: [average gap, longest gap] in seconds
  usual(line, dir, stop, t) {
    const day = nyc(t).ymd; let P = this.plans.get(day); if (!P) { this.net.day = null; this.net.loadDay(t); P = new Map(); for (const x of this.net.trips) { let a = x.t0; const k = baseOf(x.p.route) + this.net.dir(x.p); x.p.stops.forEach((s, i) => { if (i) a += x.tm[i - 1]; const q = k + s; (P.get(q) || P.set(q, []).get(q)).push(a); }); } for (const l of P.values()) l.sort((a, b) => a - b); this.plans.set(day, P); }
    const l = (P.get(line + dir + stop) || []).filter(a => Math.abs(a - t) < 2700); if (l.length < 3) return null; let most = 0; for (let i = 1; i < l.length; i++) most = Math.max(most, l[i] - l[i - 1]); return [(l.at(-1) - l[0]) / (l.length - 1), most];
  }
  add(row) { // one saved moment: [time, -2, key, track, line, distance, next stop, ...]
    if (row[1] !== -2) return; const t = row[0], N = this.net; if (t - this.last > 95) { this.trains.clear(); this.passed.clear(); } this.last = t; const here = new Set();
    for (let i = 2; i < row.length; i += 5) {
      const k = row[i], shape = row[i + 1], line = baseOf(this.lines[row[i + 2]]), s = row[i + 3], next = row[i + 4]; here.add(k); const o = this.trains.get(k), dir = /\.S\d/.test(N.d.shapes[shape][0]) ? 'S' : 'N'; if (!o) { this.trains.set(k, { next, s, shape, still: t, line, dir, born: t }); continue; }
      if (o.next !== next && N.on[shape].has(o.next) && N.on[shape].get(o.next) < (N.on[shape].get(next) ?? 0)) { // it has left a station
        const q = line + dir + o.next, was = this.passed.get(q); this.passed.set(q, { t, k }); if (was && was.k !== k) { const gap = t - was.t, u = this.usual(line, dir, o.next, t); if (u) { if (gap > u[1] + 300 && gap > u[0] * 2) this.gaps.push({ kind: 'gap', at: Math.round(was.t), len: Math.round(gap), usual: Math.round(u[0]), line, dir, stop: o.next, score: gap - u[1] }); else if (gap <= 95 && u[0] >= 240) this.bunches.push({ kind: 'bunch', at: Math.round(t - 30), len: Math.round(gap), usual: Math.round(u[0]), line, dir, stop: o.next, score: u[0] / Math.max(30, gap) }); } }
      }
      if (Math.abs(s - o.s) > 6 || o.next !== next) { this.rest(o, k, t); o.still = t; } Object.assign(o, { next, s, shape });
    }
    for (const [k, o] of this.trains) if (!here.has(k)) this.trains.delete(k); if (this.gaps.length > 4000) this.trim();
  }
  rest(o, k, t) { const len = t - o.still, on = [...this.net.on[o.shape].keys()]; if (len > 240 && o.still > o.born + 60 && o.next !== on.at(-1) && o.next !== on[0]) this.stops.push({ kind: 'delay', at: Math.round(o.still), len: Math.round(len), line: o.line, dir: o.dir, stop: o.next, score: len }); }
  trim() { for (const f of ['gaps', 'bunches', 'stops']) this[f] = this[f].sort((a, b) => b.score - a.score).slice(0, 200); }
  best() { this.trim(); return [this.gaps[0], this.bunches[0], this.stops[0]].filter(Boolean).map(({ score, ...h }) => h); }
}
