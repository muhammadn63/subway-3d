// What makes trains feel alive: a voice, sounds, signals, busy stations and a few words from the train itself.
import * as T from './three.min.js';
import { baseOf, level, whatRuns } from './net.js';

/* ---------- what a train says about itself, from its own live data ---------- */
export function says(net, t, now, { recorded = false } = {}) {
  const st = k => net.stations[k].name, last = t.p.stops.length - 1, stop = st(t.p.stops[t.nx]), min = s => s < 90 ? 'a minute' : Math.round(s / 60) + ' minutes'; if (recorded || !t.A) return t.moving ? 'I’m on my way to ' + stop + '.' : 'I’m at ' + stop + '.';
  if (t.here && t.nx === last) return 'End of the line. Thanks for riding.'; if (t.here && t.p.stops[t.nx] === (t.usual?.stops || (t.live ? [] : t.p.stops))[0] && t.A[t.nx] > now + 45) return 'I leave in ' + min(t.A[t.nx] - now) + '.'; if (t.skips?.some(i => net.on[t.p.shape].get(i) + t.L / 2 > t.s)) return 'Heads up: I’m skipping some stops on this trip.';
  const same = [...net.trains.values()].filter(x => baseOf(x.route) === baseOf(t.route) && net.dir(x.p) === net.dir(t.p) && x.A), g = net.gaps(same).find(x => x.behind === t), L = baseOf(t.route).length > 1 ? 'train' : baseOf(t.route), wait = t.here && now - t.since > 75 && now - t.since < 3600 ? now - t.since : 0;
  if (wait) return 'I’ve been at ' + stop + ' for ' + min(wait) + '.'; if (g && g.gap < 120) return 'I’m right behind the ' + L + ' ahead of me.'; if (g) return 'I’m ' + min(g.gap) + ' behind the ' + L + ' ahead of me.'; if (t.nx >= last - 1) return 'Almost there. ' + st(t.p.stops[last]) + ' is my last stop.'; return 'No ' + L + ' ahead of me. I’m leading the way to ' + st(t.p.stops[last]) + '.';
}

/* ---------- spoken stops ---------- */
export class Voice {
  constructor(app) { Object.assign(this, app); this.key = ''; this.on = false; this.can = 'speechSynthesis' in window; this.$('capm').onclick = () => this.mute(); }
  set(on) { this.on = on; this.key = ''; if (!on) { if (this.can) speechSynthesis.cancel(); this.$('cap').hidden = true; } else { if (this.can) speechSynthesis.resume(); if (!this.sel.ride && !this.sel.cab) this.toast('Announcements start when you ride along or use the driver’s view.'); } }
  read(s) { return s.replace(/\bSts?\b/g, m => m === 'Sts' ? 'Streets' : 'Street').replace(/\bAvs?\b/g, m => m === 'Avs' ? 'Avenues' : 'Avenue').replace(/\bSq\b/g, 'Square').replace(/\bPkwy\b/g, 'Parkway').replace(/\bBlvd\b/g, 'Boulevard').replace(/\bHts\b/g, 'Heights').replace(/\bCtr\b/g, 'Center').replace(/\bPk\b/g, 'Park').replace(/\bRd\b/g, 'Road').replace(/\bPl\b/g, 'Place').replace(/[-/]/g, ', '); }
  say(text) { const { $ } = this; $('cap').hidden = false; $('capt').textContent = text; clearTimeout(this.h); this.h = setTimeout(() => $('cap').hidden = true, 9000); if (!this.can || this.set_.muted) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(this.read(text)); u.lang = 'en-US'; u.rate = .98; const v = speechSynthesis.getVoices().filter(v => /^en[-_]US/.test(v.lang)); u.voice = v.find(v => v.default) || v[0] || null; speechSynthesis.speak(u); }
  set_ = { muted: false };
  mute() { this.set_.muted = !this.set_.muted; if (this.set_.muted && this.can) speechSynthesis.cancel(); this.$('capm').textContent = this.set_.muted ? 'Unmute' : 'Mute'; }
  tick(now) {
    const t = this.sel.train; if (!this.on || !t || !(this.sel.ride || this.sel.cab)) { if (!this.$('cap').hidden && !(t && this.on)) this.$('cap').hidden = true; return; } const st = this.net.stations[t.p.stops[t.nx]], near = !t.here && t.gap < 160, k = t.id + st.i + (t.here ? 'at' : near ? 'near' : 'go'); if (k === this.key) return; const first = !this.key.startsWith(t.id); this.key = k;
    const place = this.net.placeOf.get(st.i), other = place ? this.net.serving(place, now).now.map(baseOf).filter(r => r !== baseOf(t.route)) : [], names = [...new Set(other)].map(r => this.lineName(r).replace(/ (train|line)$/i, '')), end = t.nx === t.p.stops.length - 1;
    if (t.here) { if (first || end) this.say('This is ' + st.name + '.' + (end ? ' This is the last stop.' : '')); return; } if (near) { this.say('Arriving at ' + st.name + '.' + (names.length ? ' Change here for the ' + (names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]) + '.' : '') + (end ? ' This is the last stop.' : '')); return; } this.say('Next stop, ' + st.name + '.');
  }
}

/* ---------- sounds, all made in the browser ---------- */
export class Sound {
  constructor(app) { Object.assign(this, app); this.on = false; this.doors = new Map(); }
  set(on) { this.on = on; if (!on) { if (this.ac) this.out.gain.setTargetAtTime(0, this.ac.currentTime, .1); return; } if (!this.ac) this.build(); this.ac.resume(); this.out.gain.setTargetAtTime(.5, this.ac.currentTime, .2); }
  build() {
    const A = this.ac = new (window.AudioContext || window.webkitAudioContext)(), n = A.sampleRate * 2, b = A.createBuffer(1, n, A.sampleRate), d = b.getChannelData(0); let q = 0; for (let i = 0; i < n; i++) { q = (q + .03 * (Math.random() * 2 - 1)) / 1.03; d[i] = q * 3.2; } this.out = A.createGain(); this.out.gain.value = 0; this.out.connect(A.destination);
    const loop = (type, f, Q) => { const s = A.createBufferSource(), k = A.createBiquadFilter(), g = A.createGain(); s.buffer = b; s.loop = true; k.type = type; k.frequency.value = f; k.Q.value = Q; g.gain.value = 0; s.connect(k).connect(g).connect(this.out); s.start(); return { s, k, g }; }; this.rail = loop('lowpass', 240, .6);
    this.motor = A.createOscillator(); this.motor.type = 'triangle'; this.mg = A.createGain(); this.mg.gain.value = 0; this.motor.connect(this.mg).connect(this.out); this.motor.start(); const s1 = A.createOscillator(), s2 = A.createOscillator(); this.sg = A.createGain(); this.sg.gain.value = 0; s1.frequency.value = 2350; s2.frequency.value = 2390; s1.connect(this.sg); s2.connect(this.sg); this.sg.connect(this.out); s1.start(); s2.start(); this.sq = [s1, s2];
  }
  chime(v) { const A = this.ac, t = A.currentTime; [523, 659, 784].forEach((f, i) => { const o = A.createOscillator(), g = A.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t + i * .16); g.gain.linearRampToValueAtTime(.16 * v, t + i * .16 + .02); g.gain.exponentialRampToValueAtTime(.0005, t + i * .16 + .5); o.connect(g).connect(this.out); o.start(t + i * .16); o.stop(t + i * .16 + .55); }); } // three rising notes, our own
  tick(cam, quiet) {
    if (!this.on || !this.ac) return; const A = this.ac, t0 = A.currentTime, to = (p, v) => p.setTargetAtTime(v, t0, .18); let best = null, bd = 420; for (const t of this.net.trains.values()) { for (const q of [0, .5, 1]) { this.net.at(t.shape, t.s - t.L * q, P); const d = Math.hypot(P.x - cam.x, P.y - cam.y, P.z - cam.z); if (d < bd) { bd = d; best = t; } } }
    const v = best && !quiet ? Math.pow(1 - bd / 420, 2) : 0, sp = best ? Math.min(1, (best.v || 0) / 18) : 0; to(this.rail.g.gain, v * (.05 + sp * .9)); to(this.rail.k.frequency, 140 + sp * 520); to(this.mg.gain, v * sp * .05); to(this.motor.frequency, 55 + sp * 210); let bend = 0; if (best && best.v > 3) { this.net.at(best.shape, best.s - 5, P); const a = Math.atan2(P.dz, P.dx); this.net.at(best.shape, best.s - 45, P); bend = Math.abs(Math.atan2(Math.sin(a - Math.atan2(P.dz, P.dx)), Math.cos(a - Math.atan2(P.dz, P.dx)))) / 40; } const sq = Math.min(1, Math.max(0, bend * 120 - .9)); to(this.sg.gain, v * sq * .018); this.sq.forEach((o, i) => to(o.frequency, 2250 + sp * 300 + i * 38));
    if (best && v > .02) { const open = best.door > .5, was = this.doors.get(best.id); if (was !== undefined && was !== open) this.chime(v); this.doors.clear(); this.doors.set(best.id, open); }
  }
}
const P = { k: 0 };

/* ---------- signals: red, yellow or green from how far ahead the next train is. Simulated ---------- */
export class Signals {
  constructor(net, scene) {
    this.net = net; this.next = 0; this.list = []; this.key = ''; const M = 160, g = new T.BoxGeometry(.5, 1.9, .55).translate(0, 3.2, 0), pg = new T.BoxGeometry(.16, 2.4, .16).translate(0, 1.2, 0); this.box = new T.InstancedMesh(g, new T.MeshLambertMaterial({ color: 0x22262b }), M); this.post = new T.InstancedMesh(pg, new T.MeshLambertMaterial({ color: 0x8b929b }), M); this.lamp = new T.InstancedMesh(new T.BoxGeometry(.14, .46, .46), new T.MeshBasicMaterial({ color: 0xffffff }), M * 3); this.lamp.setColorAt(0, new T.Color()); this.all = [this.box, this.post, this.lamp]; for (const m of this.all) { m.frustumCulled = false; m.count = 0; scene.add(m); }
  }
  get shown() { return this.list.length > 0 && this.box.visible; }
  tick(ts, x, z, dist, on) {
    const show = on && dist < 900; for (const m of this.all) m.visible = show; if (!show) { this.list = []; this.key = ''; return; } if (ts < this.next) return; this.next = ts + 400; const net = this.net, R = 420, near = [], cells = new Map(), c = (a, b) => Math.floor(a / 12) * 7919 + Math.floor(b / 12);
    for (const t of net.trains.values()) { if (Math.hypot(t.h.x - x, t.h.z - z) > 1500) continue; if (Math.hypot(t.h.x - x, t.h.z - z) < R + 250) near.push(t); for (let q = 0; q <= t.L; q += 9) { P.k = 0; net.at(t.shape, t.s - q, P); const X = P.x - P.dz * P.w, Z = P.z + P.dx * P.w, k = c(X, Z); (cells.get(k) || cells.set(k, []).get(k)).push([X, Z, P.raw, t]); } }
    const taken = (X, Z, raw) => { const i = Math.floor(X / 12), j = Math.floor(Z / 12); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const e of cells.get((i + a) * 7919 + j + b) || []) if (Math.abs(e[2] - raw) < 3 && Math.hypot(e[0] - X, e[1] - Z) < 2.6) return true; return false; };
    const seen = [], out = []; for (const si of new Set(near.map(t => t.p.shape))) { const s = net.shape(si), t = near.find(t => t.p.shape === si); for (let q = Math.ceil((t.s - 1100) / 240) * 240; q < Math.min(s.len, t.s + 1100); q += 240) { if (q < 20) continue; P.k = 0; net.at(s, q, P); const o = P.w + 2.1, X = P.x - P.dz * o, Z = P.z + P.dx * o; if (Math.hypot(X - x, Z - z) > R + 200 || seen.some(e => Math.hypot(e[0] - X, e[1] - Z) < 60 && Math.abs(e[2] - P.raw) < 3 && e[3] * P.dx + e[4] * P.dz > .5)) continue; seen.push([X, Z, P.raw, P.dx, P.dz]); const e = { X, Z, y: P.y, a: Math.atan2(-P.dz, P.dx) }; let hit = 9; for (let d = 8; d < 480 && q + d < s.len; d += 8) { net.at(s, q + d, P); if (taken(P.x - P.dz * P.w, P.z + P.dx * P.w, P.raw)) { hit = d < 240 ? 0 : 1; break; } } e.state = hit === 9 ? 2 : hit; out.push(e); if (out.length >= 160) break; } }
    this.list = out; const m4 = new T.Matrix4(), q4 = new T.Quaternion(), up = new T.Vector3(0, 1, 0), one = new T.Vector3(1, 1, 1), p = new T.Vector3(), col = new T.Color(), C = [0xff2a1a, 0xffc400, 0x22e06a]; out.forEach((e, i) => { q4.setFromAxisAngle(up, e.a); m4.compose(p.set(e.X, e.y, e.Z), q4, one); this.box.setMatrixAt(i, m4); this.post.setMatrixAt(i, m4); for (let k = 0; k < 3; k++) { m4.compose(p.set(e.X - Math.cos(e.a) * .32, e.y + 2.6 + k * .6, e.Z + Math.sin(e.a) * .32), q4, one); this.lamp.setMatrixAt(i * 3 + k, m4); this.lamp.setColorAt(i * 3 + k, col.set(k === e.state ? C[k] : 0x15181b)); } }); this.box.count = this.post.count = out.length; this.lamp.count = out.length * 3; for (const m of this.all) m.instanceMatrix.needsUpdate = true; this.lamp.instanceColor.needsUpdate = true;
  }
}

/* ---------- stations up close: stairs, name signs, lamps, benches and a few people. Stand-ins, not surveyed ---------- */
export class Stops {
  constructor(net, world, scene) { this.net = net; this.world = world; this.scene = scene; this.built = new Map(); this.grid = new Map(); for (const r of world.rows || []) { const k = Math.floor(r[0] / 300) + ',' + Math.floor(r[2] / 300); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(r); } this.box = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0); const M = c => new T.MeshLambertMaterial({ color: c }); this.mat = { people: M(0xffffff), steel: M(0x59636d), lamp: new T.MeshBasicMaterial({ color: 0xfff2cf }), stair: M(0xa7a39b), roof: M(0x4e6b62) }; }
  nearest(r) { let b = null, d = 260; for (const s of this.net.stations) { const e = Math.hypot(s.x - r[0], s.z - r[2]) + Math.abs(s.y - r[1]) * 6; if (e < d) { d = e; b = s; } } return b; }
  sign(name) { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 512; c.height = 72; g.fillStyle = '#15181c'; g.fillRect(0, 0, 512, 72); g.fillStyle = '#e8e4da'; g.fillRect(0, 5, 512, 3); g.fillStyle = '#fff'; g.font = '600 40px "Schibsted Grotesk","Helvetica Neue",Arial,sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(name, 256, 42, 490); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }
  build(key, rows) {
    const g = new T.Group(), L = { people: [], steel: [], lamp: [], stair: [], roof: [] }, tints = [], names = new Map(); let h = 7; const rnd = () => (h = h * 16807 % 2147483647) / 2147483647, CLOTH = [0x2b3a55, 0x6b2f2f, 0x3d4a3a, 0x222428, 0x8a7b62, 0x4b3b5c, 0xb8b2a6, 0x35566b]; h += [...key].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) & 0xffff;
    rows.forEach((r, i) => {
      const [x, y, z, a] = r, ca = Math.cos(a), sa = -Math.sin(a), at = (u, v, dy, sx, sy, sz, kind) => L[kind].push([x + ca * u - sa * v, y + 1.15 + dy, z + sa * u + ca * v, a, sx, sy, sz]); // u along the platform, v across it
      if (i % 2 === 0) { at(0, 0, 0, .22, 3.1, .22, 'steel'); at(0, 0, 3.0, 5.5, .14, .4, 'lamp'); if (y > 1) at(0, 0, 3.2, 18, .16, 3.7, 'roof'); } if (i % 5 === 2) { at(4, 0, .35, 2.2, .12, .55, 'steel'); at(4, 0, 0, 1.9, .35, .12, 'steel'); }
      if (i % 9 === 4) { for (let k = 0; k < 9; k++) at(-3.6 + k * .75, 0, k * .34, .8, .3, 1.7, 'stair'); at(-.6, .95, 0, 6.8, 1.1, .08, 'steel'); at(-.6, -.95, 0, 6.8, 1.1, .08, 'steel'); }
      const n = Math.floor(rnd() * 2.4); for (let k = 0; k < n && i % 9 !== 4; k++) { const u = (rnd() - .5) * 15, v = (rnd() - .5) * 2, s = .92 + rnd() * .16; at(u, v, 0, .34 * s, .8 * s, .3 * s, 'people'); tints.push(0x23262c); at(u, v, .8 * s, .46 * s, .62 * s, .32 * s, 'people'); tints.push(CLOTH[Math.floor(rnd() * 8)]); at(u, v, 1.45 * s, .25 * s, .27 * s, .25 * s, 'people'); tints.push([0x8d5a3c, 0xd9a57f, 0x5a3825, 0xc68a5f][Math.floor(rnd() * 4)]); }
      if (i % 3 === 1) { const s = this.nearest(r); if (s) (names.get(s.name) || names.set(s.name, []).get(s.name)).push([x, y + 1.15 + 2.35, z, a]); }
    });
    const m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), p = new T.Vector3(), sc = new T.Vector3(), col = new T.Color(), base = rows[0][1]; for (const k in L) { if (!L[k].length) continue; const m = new T.InstancedMesh(this.box, this.mat[k], L[k].length); L[k].forEach((e, i) => { m.setMatrixAt(i, m4.compose(p.set(e[0], e[1] - base, e[2]), q.setFromAxisAngle(up, e[3]), sc.set(e[4], e[5], e[6]))); if (k === 'people') m.setColorAt(i, col.set(tints[i])); }); m.computeBoundingSphere(); m.castShadow = k !== 'lamp'; g.add(m); }
    for (const [n, l] of names) { const tx = this.sign(n), mt = new T.MeshBasicMaterial({ map: tx, side: T.DoubleSide }), pg = new T.PlaneGeometry(4.6, .65); for (const e of l) for (const f of [0, 1]) { const m = new T.Mesh(pg, mt); m.position.set(e[0] + Math.sin(e[3]) * (f ? .06 : -.06), e[1] - base, e[2] + Math.cos(e[3]) * (f ? .06 : -.06)); m.rotation.y = e[3] + (f ? 0 : Math.PI); mt.side = T.FrontSide; g.add(m); } g.userData.free = (g.userData.free || []).concat(tx, mt, pg); } g.userData.base = base; this.scene.add(g); return g;
  }
  tick(x, z, dist, on, under) {
    const show = on && dist < 650, want = new Map(); if (show) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const cx = Math.floor(x / 300) + i, cz = Math.floor(z / 300) + j; for (const r of this.grid.get(cx + ',' + cz) || []) if (Math.hypot(r[0] - x, r[2] - z) < 420) { const k = cx + ',' + cz + ',' + Math.round(r[1] / 3); (want.get(k) || want.set(k, []).get(k)).push(r); } }
    let made = 0; for (const [k] of want) if (!this.built.has(k) && made++ < 1) { const [a, b, c] = k.split(','); this.built.set(k, this.build(k, this.grid.get(a + ',' + b).filter(r => Math.round(r[1] / 3) === +c))); }
    for (const [k, g] of this.built) { g.visible = show && want.has(k); g.position.y = level(g.userData.base, under); if (!want.has(k) && this.built.size > 24) { this.scene.remove(g); for (const m of g.children) m.dispose?.(); for (const f of g.userData.free || []) f.dispose(); this.built.delete(k); } }
  }
}
export const trainNote = r => { const w = whatRuns(r); return 'Typical train: ' + w.cars + ' cars, ' + w.model + '. The feed doesn’t confirm the model.'; };
