import * as T from './three.min.js';
import { Net, nyc, badge, consist, level, baseOf, whatRuns } from './net.js';
import { World, U, widen } from './world.js';
import { Replay } from './replay.js';
import { light } from './sky.js';
import { TripUI } from './tripui.js';
import { Extras } from './extras.js';
import { City } from './city.js';
import { Fun } from './fun.js';
import { says, Voice, Sound, Signals, Stops, trainNote } from './life.js';

const $ = id => document.getElementById(id), el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const still = matchMedia('(prefers-reduced-motion:reduce)').matches, clamp = (v, a, b) => v < a ? a : v > b ? b : v, FONT = '"Schibsted Grotesk","Helvetica Neue",Arial,sans-serif';
let net, world, renderer, scene, cam, sun, hemi, cars, blocks, glow, hosted = false;
const view = { x: 0, z: 0, y: 0, dist: 9000, yaw: .9, pitch: .8 }, sel = { train: null, ride: false, rel: Math.PI - .6, line: null, place: null, cab: false, look: 0, tilt: 0, all: false };
let fly = null, W = 0, H = 0, dpr = 1, lift = 0, shift = 0;
const now = () => Date.now() / 1000;
const color = r => '#' + (net.routes[r]?.[0] || '7C858C'), ink = r => '#' + (net.routes[r]?.[1] || 'FFFFFF');
const bullet = r => { const b = el('i', 'b' + (r.length > 1 && r.endsWith('X') ? ' x' : ''), ''); b.append(el('span', '', badge(r))); b.style.background = color(r); b.style.color = ink(r); b.setAttribute('aria-label', (SHUTTLE[r] ? SHUTTLE[r] + ' Shuttle' : badge(r) + ' train')); b.setAttribute('role', 'img'); return b; };
const when = (a, tn) => a.here ? 'Now' : a.due ? 'Due' : mins(a.at - tn); // due: its time has come but it isn't at the platform yet
const mins = s => s < 45 ? '<1 min' : // “Now” is only for a train standing at the platform
  Math.max(1, Math.round(s / 60)) + ' min';
const far = m => m < 300 ? Math.max(10, Math.round(m * 3.281 / 10) * 10) + ' ft' : (m / 1609).toFixed(1) + ' mi';

const lineOrder = ['1', '2', '3', '4', '5', '6', '7', 'A', 'C', 'E', 'B', 'D', 'F', 'M', 'G', 'J', 'Z', 'L', 'N', 'Q', 'R', 'W', 'GS', 'FS', 'H', 'SI'];
const SHUTTLE = { GS: '42 St', FS: 'Franklin Av', H: 'Rockaway' }; // three different lines, all lettered S
const lineName = r => SHUTTLE[r] ? SHUTTLE[r] + ' Shuttle' : net.routes[r][2];
const nameOf = p => { const f = document.createDocumentFragment(); f.append(p.name); if (p.note) f.append(el('small', 'note', p.note)); return f; };
/* ---------- train cars: one shape, tinted by route ---------- */
const night = { value: 0 }, holiday = { value: 0 }, MAXC = 9000; let aux = null; // for each car: doors open, braking, model look, place in the train (1 front, 2 rear, 3 both)
function carShape() {
  const p = [], n = [], t = [], g = [], part = []; let now = [0, 0]; const V = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const quad = (a, b, c, d, tint, glow = 0) => { const u = V(a, b), v = V(a, d), k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...k) || 1; for (const q of [a, b, c, a, c, d]) { p.push(...q); n.push(k[0] / l, k[1] / l, k[2] / l); t.push(...tint); g.push(glow); part.push(...now); } };
  const E = .474, PAINT = [0, 0, 0, 0], SIDE = [.80, .70, .58, .3], ROOM = [.86, .80, .66, 1], SILVER = [.62, .62, .60, .92], GLASS = [.10, .115, .125, .9], DOOR = [.45, .45, .43, .88], DARK = [.03, .032, .035, 1];
  const strip = (x0, x1, prof, tints, glow) => { for (const s of [1, -1]) for (let i = 0; i + 1 < prof.length; i++) { const [z0, y0] = prof[i], [z1, y1] = prof[i + 1], A = [x0, y0, z0 * s], B = [x1, y0, z0 * s], C = [x1, y1, z1 * s], D = [x0, y1, z1 * s]; s > 0 ? quad(A, B, C, D, tints[i], glow?.[i]) : quad(B, A, D, C, tints[i], glow?.[i]); } };
  strip(-E, E, [[1.2, .25], [1.2, .95], [1.5, .95], [1.53, 1.6]], [DARK, DARK, SIDE]);
  now = [0, 1]; strip(-E, E, [[1.53, 2.65], [1.5, 2.95], [1.36, 3.3], [1.0, 3.55], [0, 3.68]], [SILVER, PAINT, PAINT, PAINT]); now = [0, 0]; // bare metal up close, line color from far away
  for (const c of [-.245, .245]) strip(c - .05, c + .05, [[1.545, 2.68], [1.535, 2.93]], [PAINT], [1.05]); // line-color signs above the windows
  now = [0, 5]; for (const q of [1, -1]) for (let i = 0; i < 26; i++) { const x = -.46 + i * .92 / 25, y = 3.02 - .1 * Math.sin(i * Math.PI / 2.5) ** 2, z = 1.6 * q, d = .009; q > 0 ? quad([x - d, y - .15, z], [x + d, y - .15, z], [x + d, y + .15, z], [x - d, y + .15, z], [i % 5 / 5, 0, 0, 1], 0) : quad([x + d, y - .15, z], [x - d, y - .15, z], [x - d, y + .15, z], [x + d, y + .15, z], [i % 5 / 5, 0, 0, 1], 0); } now = [0, 0];
  const cut = [-E]; for (const d of [-.36, -.13, .13, .36]) cut.push(d - .033, d - .004, d + .004, d + .033); cut.push(E);
  for (let i = 0; i + 1 < cut.length; i++) { // windows, and at each doorway two leaves that slide apart over a lit doorway
    const k = (i - 1) % 4, door = i > 0 && i < cut.length - 2 && k < 3; if (!door) { strip(cut[i], cut[i + 1], [[1.535, 1.6], [1.53, 2.65]], [GLASS], [1]); continue; } if (k !== 1) continue; const a = cut[i - 1], b = cut[i + 2], m = (a + b) / 2; strip(a, b, [[1.522, .95], [1.522, 2.6]], [ROOM], [1.2]);
    for (const [x0, x1, d] of [[a, m - .0006, -1], [m + .0006, b, 1]]) { now = [d, 0]; const w = (x1 - x0) * .22; strip(x0, x1, [[1.55, .95], [1.55, 1.6]], [DOOR], [0]); strip(x0, x0 + w, [[1.55, 1.6], [1.548, 2.6]], [DOOR], [0]); strip(x1 - w, x1, [[1.55, 1.6], [1.548, 2.6]], [DOOR], [0]); strip(x0 + w, x1 - w, [[1.549, 1.6], [1.547, 2.6]], [GLASS], [.6]); now = [0, 0]; }
  }
  for (const s of [1, -1]) { // cab ends and gangways
    const f = (z0, y0, z1, y1, c, gl, e = E) => { const a = [e * s, y0, z0], b = [e * s, y0, z1], d = [e * s, y1, z1], h = [e * s, y1, z0]; s > 0 ? quad(b, a, h, d, c, gl) : quad(a, b, d, h, c, gl); };
    now = [0, 2]; f(-1.5, .95, 1.5, 2.95, PAINT, 0); f(-1.36, 2.95, 1.36, 3.3, PAINT, 0); f(-1.0, 3.3, 1.0, 3.55, PAINT, 0); now = [0, 0]; f(-1.25, 1.75, -.42, 2.6, GLASS, .5, E + .001); f(.42, 1.75, 1.25, 2.6, GLASS, .5, E + .001); f(-.34, 1.5, .34, 2.6, GLASS, .3, E + .001); f(-.55, 2.72, .55, 3.12, PAINT, 1.05, E + .0015); now = [0, 6]; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, z = Math.cos(a) * .42, y = 1.28 + Math.sin(a) * .42; f(z - .13, y - .13, z + .13, y + .13, [.05, .34, .13, 1], 0, E + .003); } f(-.13, .72, .13, 1.0, [.85, .06, .06, 1], .5, E + .004); now = [0, s > 0 ? 3 : 4]; f(-1.25, 1.1, -.85, 1.35, [1, .97, .85, 1], 2, E + .001); f(.85, 1.1, 1.25, 1.35, [1, .97, .85, 1], 2, E + .001); now = [0, 0];
    strip(s > 0 ? E : -.5, s > 0 ? .5 : -E, [[1.2, .7], [1.24, 2.9], [.95, 3.3], [0, 3.42]], [DARK, DARK, DARK]);
  }
  const G = new T.BufferGeometry(); G.setAttribute('position', new T.BufferAttribute(Float32Array.from(p), 3)); G.setAttribute('normal', new T.BufferAttribute(Float32Array.from(n), 3)); G.setAttribute('tint', new T.BufferAttribute(Float32Array.from(t), 4)); G.setAttribute('glow', new T.BufferAttribute(Float32Array.from(g), 1)); G.setAttribute('part', new T.BufferAttribute(Float32Array.from(part), 2)); G.setAttribute('aux', aux = new T.InstancedBufferAttribute(new Float32Array(MAXC * 4), 4)); aux.setUsage(T.DynamicDrawUsage); return G;
}
function makeCars() {
  const m = new T.MeshLambertMaterial();
  m.onBeforeCompile = s => {
    s.uniforms.uN = night; s.uniforms.uHol = holiday; s.uniforms.uTime = U.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint; attribute float glow; attribute vec2 part; attribute vec4 aux; uniform float uHol; uniform float uTime; varying vec4 vT; varying float vGl;').replace('#include <begin_vertex>', `#include <begin_vertex>
 vT=tint; vGl=glow; transformed.x+=part.x*aux.x*.029; float cd=distance(cameraPosition,instanceMatrix[3].xyz), nr=1.-smoothstep(170.,420.,cd);
 if(part.y>.5&&part.y<2.5){ vec3 metal=part.y>1.5&&aux.z<.5?vec3(.085,.09,.10):vec3(.63,.65,.67); vT=mix(vT,vec4(metal,.94),nr); }
 if(part.y>4.5){ if(uHol<.5||(part.y>5.5&&!((position.x>0.&&(aux.w==1.||aux.w==3.))||(position.x<0.&&aux.w>1.5)))) transformed*=0.; else if(part.y<5.5){ float c=fract(tint.x+.01); vec3 k=c<.2?vec3(1.,.12,.1):c<.4?vec3(.15,1.,.3):c<.6?vec3(1.,.75,.15):c<.8?vec3(.2,.45,1.):vec3(1.,.3,.8); vT=vec4(k*(2.2+1.6*sin(uTime*3.+tint.x*31.)),1.); vGl=0.; } }
 else if(part.y>2.5){ bool head=part.y<3.5; bool lit=head?(aux.w==1.||aux.w==3.):(aux.w>1.5); vT=!lit?vec4(.12,.12,.13,1.):head?tint:vec4(1.,.07,.04,1.); vGl=!lit?0.:head?2.:.0; if(lit&&!head) vGl=-(.55+aux.y*1.6); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uN; varying vec4 vT; varying float vGl;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vT.rgb,vT.a);').replace('#include <opaque_fragment>', 'outgoingLight+=vec3(1.,.86,.6)*(uN*clamp(vGl,0.,1.)*.8+max(0.,vGl-1.)*(.4+.9*uN))+vec3(1.,.05,.02)*max(0.,-vGl)+diffuseColor.rgb*(1.-vT.a)*(.12+.3*uN);\n#include <opaque_fragment>');
  };
  cars = new T.InstancedMesh(carShape(), m, MAXC); cars.setColorAt(0, new T.Color()); cars.instanceMatrix.setUsage(T.DynamicDrawUsage); cars.instanceColor.setUsage(T.DynamicDrawUsage); cars.castShadow = cars.receiveShadow = true; cars.frustumCulled = false; scene.add(cars);
  const lm = new T.MeshLambertMaterial(); blocks = new T.InstancedMesh(new T.BoxGeometry(.96, 2.7, 3).translate(0, 2.3, 0), lm, MAXC); blocks.setColorAt(0, new T.Color()); blocks.instanceMatrix.setUsage(T.DynamicDrawUsage); blocks.frustumCulled = false; scene.add(blocks);
  const bg = new T.BufferGeometry(), P = [], C = [], N = 10, X = [1, 7, 20, 46], K = [.25, 1, .4, 0]; for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { const x = X[b], e = a / N * 2 - 1, w = e * (1.6 + x * .1), k = K[b] * (1 - e * e); P.push(x, .32, w); C.push(k, k * .9, k * .7); } // pool of light thrown ahead of each train
  bg.setAttribute('position', new T.BufferAttribute(Float32Array.from(P), 3)); bg.setAttribute('color', new T.BufferAttribute(Float32Array.from(C), 3)); glow = new T.InstancedMesh(bg, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide }), 700); glow.instanceMatrix.setUsage(T.DynamicDrawUsage); glow.frustumCulled = false; scene.add(glow);
}
// from the driver's seat, only what could really be seen: nothing below ground from above, and in a tunnel only trains on the track ahead
const ahead = (x, z, raw) => { const dx = x - cam.position.x, dz = z - cam.position.z, f = dx * Math.cos(cabYaw) + dz * Math.sin(cabYaw), s = Math.abs(dz * Math.cos(cabYaw) - dx * Math.sin(cabYaw)); return f > 0 && f < 420 && s < 9 + f * .12 && Math.abs(raw - sel.train.h.raw) < 5; };
const buried = t => sel.cab && veil < .5 && t.h.raw < -5; // in a tunnel, while the driver's view is above ground
const P0 = { k: 0 }, P1 = { k: 0 }, cache = new Map();
const rgb = r => { let c = cache.get(r); if (!c) { const k = new T.Color(color(r)); cache.set(r, c = [k.r, k.g, k.b]); } return c; };
const shown = t => !sel.line || t.route === sel.line || t.route[0] === sel.line[0] && t.route.length > 1 && t.route.endsWith('X') || t === sel.train;
function drawCars(tnow, step1) {
  const cp = cam.position, cnt = [0, 0], sets = [cars, blocks], G = glow.instanceMatrix.array; let lamps = 0;
  for (const t of net.trains.values()) {
    const h = t.h, away = Math.hypot(h.x - cp.x, h.y - cp.y, h.z - cp.z), f = t.f = widen(away), mine = !route || route.ids.has(t.id), c0 = rgb(t.route), c = route ? mine ? [c0[0] * 1.9 + .1, c0[1] * 1.9 + .1, c0[2] * 1.9 + .1] : [.3, .31, .33] : c0; if (!shown(t) || buried(t)) continue;
    if (Math.hypot(h.x - view.x, h.z - view.z) > 700) { let on = false; for (const k of [0, .5, 1]) { P1.k = 0; net.at(t.shape, t.s - t.L * k, P1); const p = proj(P1.x, P1.y, P1.z); if (p && p[0] > -W * .3 && p[0] < W * 1.3 && p[1] > -H * .3 && p[1] < H * 1.3) { on = true; break; } } if (!on) continue; }
    { const go = t.here && tnow - t.since > 1.2 && !(t.A && t.nx < t.p.stops.length - 1 && t.A[t.nx] - tnow < 1.5 && tnow - t.since > 7) ? 1 : 0, d = t.door || 0; t.door = clamp(d + Math.sign(go - d) * Math.min(Math.abs(go - d), step1 * 1.1), 0, 1); } // doors slide over about a second
    const S = away > 2200 ? 1 : 0, M = sets[S].instanceMatrix.array, C = sets[S].instanceColor.array; let n = cnt[S], q = t.s; P0.k = h.k; net.at(t.shape, q, P0);
    let ax = P0.x - P0.dz * P0.w * f, ay = P0.y, az = P0.z + P0.dx * P0.w * f;
    if (glow.visible && away < 2600 && lamps < 700) { const o = lamps++ * 16; G[o] = P0.dx; G[o + 1] = 0; G[o + 2] = P0.dz; G[o + 3] = 0; G[o + 4] = 0; G[o + 5] = 1; G[o + 6] = 0; G[o + 7] = 0; G[o + 8] = -P0.dz * f; G[o + 9] = 0; G[o + 10] = P0.dx * f; G[o + 11] = 0; G[o + 12] = ax; G[o + 13] = ay; G[o + 14] = az; G[o + 15] = 1; }
    for (let i = 0; i < t.n && n < MAXC; i++) {
      q -= t.len; P1.k = P0.k; net.at(t.shape, q, P1); const bx = P1.x - P1.dz * P1.w * f, by = P1.y, bz = P1.z + P1.dx * P1.w * f, dx = ax - bx, dy = ay - by, dz = az - bz, L = Math.hypot(dx, dy, dz) || 1, l2 = Math.hypot(dx, dz) || 1, o = n * 16;
      M[o] = dx; M[o + 1] = dy; M[o + 2] = dz; M[o + 3] = 0; M[o + 4] = -dx * dy / (L * l2) * f; M[o + 5] = l2 / L * f; M[o + 6] = -dz * dy / (L * l2) * f; M[o + 7] = 0; M[o + 8] = -dz / l2 * f; M[o + 9] = 0; M[o + 10] = dx / l2 * f; M[o + 11] = 0; M[o + 12] = (ax + bx) / 2; M[o + 13] = (ay + by) / 2 + .1; M[o + 14] = (az + bz) / 2; M[o + 15] = 1;
      C[n * 3] = c[0]; C[n * 3 + 1] = c[1]; C[n * 3 + 2] = c[2]; if (!S) { const o = n * 4, X = aux.array; X[o] = t.door || 0; X[o + 1] = t.braking || t.here ? 1 : 0; X[o + 2] = t.old ??= whatRuns(t.route).old ? 1 : 0; X[o + 3] = (i === 0 ? 1 : 0) + (i === t.n - 1 ? 2 : 0); } n++; ax = bx; ay = by; az = bz; P0.k = P1.k;
    }
    cnt[S] = n;
  }
  aux.needsUpdate = true; glow.count = lamps; glow.instanceMatrix.needsUpdate = true;
  sets.forEach((m, i) => { m.count = cnt[i]; m.visible = cnt[i] > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; });
}

let voice, sound, signals, stops, town, fun, wx = null, wxAt = 0;
async function pollWeather() { try { const r = await fetch('api/weather'); if (r.ok && (r.headers.get('content-type') || '').includes('json')) { wx = await r.json(); wxAt = now(); useWeather(); } } catch { /* try again later */ } setTimeout(pollWeather, 600000); }
const weatherOn = () => extras.set.weather && wx && !replay && now() - wx.at < 7200;
function useWeather() { const w = weatherOn() ? { ...wx } : null, hol = extras.set.holiday; holiday.value = hol ? 1 : 0; town.weather(hol && !(w?.snow > .3) ? { rain: 0, snow: .3, fog: 0, cloud: w?.cloud || .3, wind: 4 } : w); lit = ''; $('wx').textContent = !wx ? 'No weather data yet' : wx.temp + '°F, ' + wx.name.toLowerCase() + ' · Open-Meteo estimate'; }
function life(ts, tn, step1) {
  const near = sel.cab ? 200 : view.dist, still_ = sel.cab ? sel.train.h : view, plain = extras.set.simple; signals.tick(ts, still_.x, still_.z, near, !plain && (!replay || replay.src !== 'recorded')); stops.tick(still_.x, still_.z, near, !plain, net.under); sound.tick(cam.position, !!replay && replay.speed > 1); fun.tick(ts, step1);
  town.tick(tn, step1, cam.position, sel.cab ? { x: cam.position.x + Math.cos(cabYaw) * 60, y: cam.position.y - 2, z: cam.position.z + Math.sin(cabYaw) * 60 } : view, near, { cab: sel.cab, inside: veil > .5, under: veil, plain, still });
}

/* ---------- time: now, or wherever the time machine is ---------- */
const loading = () => replay?.src === 'recorded' && (replay.loading || replay.gap && !replay.snaps.length);
let replay = null, tape = null, waitingFeed = null, liveTrains = null;
const clock = () => replay ? replay.t : now();
const timetableOnly = () => !!replay && replay.src === 'timetable';

/* ---------- a planned trip on the map ---------- */
let trip = null, extras = null, route = null, dim = 0; // route: what the chosen trip lights up
function highlight(o, fit) {
  if (!o) { if (route) { route = null; world.route(null); } return; } const legs = o.legs.filter(l => !l.done), key = legs.map(l => l.id + l.on + l.off + Math.round(l.dFrom)).join(); if (!legs.length) { route = null; world.route(null); return; }
  if (route?.key !== key) { const places = new Map(), put = (p, word, r) => { const v = places.get(p) || places.set(p, { word, lines: [] }).get(p); if (!v.lines.includes(r)) v.lines.push(r); }; legs.forEach((l, i) => { put(l.board, i || o.now ? 'Change' : 'Start', baseOf(l.route)); put(l.alight, i === legs.length - 1 ? 'Arrive' : 'Change', baseOf(l.route)); }); route = { key, ids: new Set(legs.map(l => l.id)), places }; world.route(legs.map(l => ({ shape: net.shape(l.shape), from: l.dFrom, to: l.dTo, color: color(l.route) }))); }
  if (!fit) return; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; const at = {}; for (const l of legs) for (let q = l.dFrom; q <= l.dTo; q += 200) { at.k = 0; net.at(net.shape(l.shape), q, at); a = Math.min(a, at.x); b = Math.max(b, at.x); c = Math.min(c, at.z); d = Math.max(d, at.z); } sel.follow = sel.ride = false; flyTo({ x: (a + b) / 2, z: (c + d) / 2, dist: Math.max(1800, Math.hypot(b - a, d - c) * (W < 720 ? 2.3 : 1.65)), pitch: 1.05 }, 1500);
}
let toastT = 0; function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 6000); }

/* ---------- camera ---------- */
const lerpA = (a, b, u) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u, held = new Set(), sunDir = new T.Vector3(.7, .6, .4);
let fov = 38, cabYaw = 0, dig = 0, digTo = 0, veil = 0;
function flyTo(to, ms = 1500) { fly = { from: { ...view }, to: { y: 0, ...view, ...to }, t: performance.now(), ms: still ? 1 : ms, hop: Math.min(1.2, Math.hypot((to.x ?? view.x) - view.x, (to.z ?? view.z) - view.z) / 9000) }; }
function lens(want, near, dt) { fov += (want - fov) * Math.min(1, dt * 5); cam.fov = fov; cam.near = near; }
function moveCam(ts, dt) {
  const t = sel.train, k = held.size && dt * 620; let gx, gz, gy, gyaw;
  if (k) { const x = (held.has('ArrowLeft') ? 1 : 0) - (held.has('ArrowRight') ? 1 : 0), y = (held.has('ArrowUp') ? 1 : 0) - (held.has('ArrowDown') ? 1 : 0); sel.cab || sel.ride ? turn(-x * k * .5, y * k * .4) : pan(x * k, y * k); }
  if (t && sel.cab) { // through the front window
    net.at(t.shape, t.s + .6, P0); const x = P0.x - P0.dz * P0.w, z = P0.z + P0.dx * P0.w, y = P0.y + 2.95; let ax = 0, ay = 0, az = 0; for (const q of [18, 40, 70]) { P1.k = P0.k; net.at(t.shape, t.s + q, P1); ax += (P1.x - P1.dz * P1.w - x) / q; ay += (P1.y + 2.95 - y) / q; az += (P1.z + P1.dx * P1.w - z) / q; }
    const aim = Math.atan2(az, ax); cabYaw = sel.cabNew ? aim : lerpA(cabYaw, aim, Math.min(1, dt * 3.2)); sel.cabNew = false; const w = cabYaw + sel.look, slope = ay / 3 - .04 + sel.tilt;
    cam.position.set(x, y, z); cam.lookAt(x + Math.cos(w) * 30, y + slope * 30, z + Math.sin(w) * 30); lens(64, .25, dt); cam.far = 5000; scene.fog.near = 260 - 230 * veil; scene.fog.far = 1900 - 1560 * veil; cam.clearViewOffset(); cam.updateProjectionMatrix(); Object.assign(view, { x, z, y, yaw: cabYaw + Math.PI }); fly = null; U.aim.value.w = 0; U.eye.value.copy(cam.position);
  } else {
    if (t && sel.follow) { net.at(t.shape, t.s - Math.min(t.L * .5, 14 + view.dist * .12), P0); gx = P0.x - P0.dz * P0.w; gz = P0.z + P0.dx * P0.w; gy = P0.y + 2; if (sel.ride) gyaw = Math.atan2(P0.dz, P0.dx) + sel.rel; }
    if (fly) {
      let u = clamp((ts - fly.t) / fly.ms, 0, 1); const e = u * u * (3 - 2 * u), a = fly.from, b = fly.to; if (gx !== undefined) { b.x = gx; b.z = gz; b.y = gy; if (gyaw !== undefined) b.yaw = gyaw; }
      view.x = a.x + (b.x - a.x) * e; view.z = a.z + (b.z - a.z) * e; view.y = a.y + (b.y - a.y) * e; view.yaw = lerpA(a.yaw, b.yaw, e); view.pitch = a.pitch + (b.pitch - a.pitch) * e;
      view.dist = Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * e + fly.hop * Math.sin(Math.PI * e)); if (u >= 1) fly = null;
    } else if (gx !== undefined) { view.x = gx; view.z = gz; view.y = gy; if (gyaw !== undefined) view.yaw = lerpA(view.yaw, gyaw, Math.min(1, dt * 2.2)); }
    else view.y += (-24 * dig - view.y) * Math.min(1, dt * 3);
    const c = Math.cos(view.pitch), D = view.dist; cam.position.set(view.x + Math.cos(view.yaw) * c * D, view.y + Math.sin(view.pitch) * D, view.z + Math.sin(view.yaw) * c * D); cam.lookAt(view.x, view.y, view.z); U.eye.value.copy(cam.position); U.aim.value.set(view.x, view.y, view.z, sel.train && sel.follow && D < 700 ? 24 : 0);
    lens(38, Math.max(.5, D * .03), dt); const murk = extras.set.simple ? 0 : Math.max(town.sky.fog, town.sky.snow * .35, town.sky.rain * .22); cam.far = D * 30 + 6000; scene.fog.near = D * 1.6 + 500; scene.fog.far = D * 9 + 5000; if (murk > .01) { scene.fog.near *= 1 - .8 * murk; scene.fog.far *= 1 - .72 * murk; }
    const card = !$('trip').hidden ? $('trip') : !$('sheet').hidden && $('sheet'), open = !!card, want = W < 720 && open ? card.offsetHeight * .5 : 0; lift += (want - lift) * Math.min(1, dt * 6); shift += ((W >= 720 && open ? -Math.min(150, W * .14) : 0) - shift) * Math.min(1, dt * 6); cam.setViewOffset(W, H, shift, lift, W, H);
  }
  cam.updateMatrixWorld();
  const D = sel.cab ? 200 : view.dist, on = D < 3200 && veil < .99 && !extras.set.simple; sun.castShadow = on; if (on) { const r = clamp(D * 1.35, 140, 1700), s = sun.shadow.camera; if (Math.abs(s.right - r) > r * .08) { s.left = s.bottom = -r; s.right = s.top = r; s.near = 10; s.far = 7000; s.updateProjectionMatrix(); sun.shadow.normalBias = r / 700; } const q = r / 512, x = Math.round((view.x - Math.cos(view.yaw) * r * .4) / q) * q, z = Math.round((view.z - Math.sin(view.yaw) * r * .4) / q) * q; sun.target.position.set(x, 0, z); } sun.position.copy(sun.target.position).addScaledVector(sunDir, 3000); sun.target.updateMatrixWorld();
}
const free = () => { fly = null; if (sel.follow) { sel.follow = sel.ride = false; paintSheet(); } };
function pan(dx, dy) { free(); const k = 2 * Math.tan(cam.fov * Math.PI / 360) * view.dist / H, f = dy * k / Math.max(.35, Math.sin(view.pitch)), s = dx * k, a = view.yaw; view.x = clamp(view.x - Math.sin(a) * s - Math.cos(a) * f, -34000, 26000); view.z = clamp(view.z + Math.cos(a) * s - Math.sin(a) * f, -24000, 28000); }
function turn(dx, dy) { if (sel.cab) { sel.look = clamp(sel.look - dx * .003, -1.7, 1.7); sel.tilt = clamp(sel.tilt + dy * .003, -.5, .6); return; } fly = null; const a = dx * .0055; if (sel.ride) sel.rel += a; view.yaw += a; view.pitch = clamp(view.pitch + dy * .0045, .13, 1.54); }
function zoom(k) { if (sel.cab) return; fly = null; view.dist = clamp(view.dist * k, 22, 52000); }
function controls(c) {
  const pts = new Map(); let mid = null, down = null;
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); mid = null; $('tip').hidden = true; down = pts.size === 1 ? [e.clientX, e.clientY] : null; });
  c.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') hover(e.clientX, e.clientY); return; } const dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) down = null; if (down) return; p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size === 1) (e.buttons & 2 || e.ctrlKey || e.shiftKey || sel.ride || sel.cab) ? turn(dx, dy) : pan(dx, dy);
    else if (pts.size === 2) { const [a, b] = [...pts.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1]), Math.atan2(b[1] - a[1], b[0] - a[0])]; if (mid) { zoom(mid[2] / m[2]); const r = Math.atan2(Math.sin(m[3] - mid[3]), Math.cos(m[3] - mid[3])); turn(-r / .0055, (m[1] - mid[1]) * .8); if (!sel.follow) pan(m[0] - mid[0], 0); } mid = m; }
  });
  const up = e => { pts.delete(e.pointerId); mid = null; if (down && e.type === 'pointerup') tap(down[0], down[1]); down = null; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('pointerleave', () => { mouse = hov = hovPlace = null; $('tip').hidden = true; });
  c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('wheel', e => { e.preventDefault(); e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? zoom(Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .009 : .0016))) : turn(-e.deltaX * .4, 0); }, { passive: false });
  $('zin').onclick = () => zoom(.62); $('zout').onclick = () => zoom(1.6);
}
/* one listener for every shortcut; silent while someone is typing */
function shortcuts() {
  addEventListener('keydown', e => { if (['Tab', 'Enter', ' '].includes(e.key) || e.key.startsWith('Arrow')) document.body.classList.add('kbd'); }, true); addEventListener('pointerdown', () => document.body.classList.remove('kbd'), true);
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const a = e.target, typing = a.matches?.('input:not([type=range]),textarea,select,[contenteditable]'), slider = a.matches?.('input[type=range]'), k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 'Escape') { escape(); return; } if (typing) return;
    if (k.startsWith('Arrow')) { if (slider || a.closest?.('#trip,#find,#board,#full,#alerts,#info')) return; held.add(k); e.preventDefault(); return; }
    const on = { '/': () => { if ($('find').hidden) openFind(); $('q').focus(); }, r: rideKey, d: cabKey, v: cabKey, u: () => setDig(!digTo), t: () => trip.shown ? trip.close() : trip.open(), m: () => replay ? closeTime() : openTime(), '+': () => zoom(.8), '=': () => zoom(.8), '-': () => zoom(1.25), q: () => turn(-30, 0), e: () => turn(30, 0), '?': () => { toggle('info'); if (!$('info').hidden) $('keys').previousElementSibling.scrollIntoView(); } }[k];
    if (k === ' ' && replay && !a.closest?.('button')) { playPause(); e.preventDefault(); return; } if (on) { on(); e.preventDefault(); }
  });
  addEventListener('keyup', e => held.delete(e.key)); addEventListener('blur', () => held.clear());
}
function escape() { if (fun.photo) fun.setPhoto(false); else if (fun.race) fun.closeRace(); else if (!$('find').hidden) { closeFind(); $('open').focus(); } else if (SIDE.some(x => !$(x).hidden)) { for (const x of SIDE) $(x).hidden = true; } else if (!$('guide').hidden) extras.tip(9); else if (sel.cab) cab(false); else if (trip.shown) trip.close(); else if (!$('sheet').hidden) back(); else if (replay) closeTime(); }
const centreTrain = () => sel.train || [...net.trains.values()].filter(shown).reduce((m, t) => { const d = Math.hypot(t.h.x - view.x, t.h.z - view.z); return !m || d < m[0] ? [d, t] : m; }, null)?.[1];
function rideKey() { if (sel.cab) cab(false); const t = centreTrain(); if (!t) return; if (t !== sel.train) pickTrain(t); ride(); }
function cabKey() { if (sel.cab) return cab(false); const t = centreTrain(); if (!t) return; if (t !== sel.train) pickTrain(t); cab(true); }

/* ---------- labels drawn over the scene ---------- */
const AREAS = [['New Jersey', -11800, -3200], ['New Jersey', -15500, 6500], ['Manhattan', -3300, -5800], ['Brooklyn', -500, 8800], ['Queens', 9500, -800], ['The Bronx', 4600, -13200], ['Staten Island', -17800, 16200], ['Long Island', 24500, -1500], ['Westchester', 9500, -21500]];
let hov = null, hovPlace = null, bunch = new Set(); // under the pointer; trains running too close together
function beside(s) { if (s.nx === undefined) { s.nx = s.nz = 0; const m = s.members[0], p = net.patterns.find(q => q.stops.includes(m.i)); if (p) { net.at(net.shape(p.shape), p.d[p.stops.indexOf(m.i)], P0); const f = P0.dx > 0 ? -1 : 1; s.nx = -P0.dz * f; s.nz = P0.dx * f; } } return s.nx || s.nz; }
const O = {}, hits = [], v3 = new T.Vector3(), sprites = new Map(), ly = y => level(y, net.under);
const proj = (x, y, z) => { v3.set(x, y, z).project(cam); return v3.z < 1 && v3.z > -1 ? [(v3.x + 1) * W / 2, (1 - v3.y) * H / 2] : null; };
function sprite(r, s, ring) {
  const k = r + s + ring; let c = sprites.get(k); if (c) return c; const x = r.length > 1 && r.endsWith('X'), R = s / 2 + 3; c = document.createElement('canvas'); c.width = c.height = Math.ceil(R * 2 * dpr); const g = c.getContext('2d'); g.scale(dpr, dpr); g.translate(R, R);
  const path = q => { g.beginPath(); if (x) { g.moveTo(0, -q * 1.12); g.lineTo(q * 1.12, 0); g.lineTo(0, q * 1.12); g.lineTo(-q * 1.12, 0); g.closePath(); } else g.arc(0, 0, q, 0, 7); };
  if (ring) { path(s / 2 + (s < 12 ? 1.2 : 1.8)); g.fillStyle = '#fff'; g.fill(); } path(s / 2); g.fillStyle = color(r); g.fill(); if (s >= 12) { const b = badge(r); g.fillStyle = ink(r); g.font = `700 ${b.length > 1 ? s * .38 : s * .62}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const m = g.measureText(b); g.fillText(b, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); } sprites.set(k, c); return c;
}
const stamp = (r, x, y, s, ring = 1) => { const c = sprite(r, s, ring), w = c.width / dpr; O.g.drawImage(c, x - w / 2, y - w / 2, w, w); };
const over = (b, x, y, w, h) => x < b[2] && x + w > b[0] && y < b[3] && y + h > b[1];
// places a name can go around its station, nearest first: [across, down]
const SPOTS = [[1, 0], [-1, 0], [0, -1], [0, 1], [.8, -.9], [-.8, -.9], [.8, .9], [-.8, .9]];
function drawLabels(tnow, dt) {
  const g = O.g, N = dark(), D = sel.cab ? 60 : view.dist; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); hits.length = 0; const taken = [[0, 0, W, 64]], trains = [], list = [];
  for (const id of ['sheet', 'zoom', 'time', 'hud', 'legend', 'trip', 'tripbar', 'stale', 'alerts', 'info', 'menu', 'guide', 'toast']) if (!$(id).hidden) { const r = $(id).getBoundingClientRect(); taken.push([r.left, r.top, r.right, r.bottom]); }
  const dots = D > (sel.line ? 12000 : 7000), size = dots ? D > 20000 ? 6 : 8 : D < 2500 ? 22 : 18, up = Math.round(clamp(3600 / D, 0, 30));
  for (const t of net.trains.values()) {
    if (!shown(t) || route && !route.ids.has(t.id) && t !== sel.train || sel.cab && t === sel.train || buried(t) || sel.cab && veil > .5 && !ahead(t.h.x, t.h.z, t.h.raw)) continue; const h = t.h, f = t.f || 1, x = h.x - h.dz * h.w * f - h.dx * 4, z = h.z + h.dx * h.w * f - h.dz * 4, y = h.y + 4.2 * f, p = proj(x, y, z); if (!p || p[0] < -40 || p[0] > W + 40 || p[1] < -20 || p[1] > H + 40) continue;
    const d = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z); if (d > (sel.cab ? 900 : D * 9 + 1500) && t !== sel.train) continue; // no pile of badges on the horizon
    const s = t === sel.train ? 25 : size, r = s / 2 + 2; list.push({ t, p, d, s, a: dots ? null : proj(x + h.dx * d * .05, y, z + h.dz * d * .05) }); trains.push([p[0] - r, p[1] - up - r, p[0] + r, p[1] - up + r]);
  }
  list.sort((a, b) => b.d - a.d); for (const q of list) if (q.t !== sel.train) mark(q, up); const me = list.find(q => q.t === sel.train); if (me) mark(me, up);
  // station names: move each one to the clearest spot around its station, and draw it above the trains
  const max = sel.cab ? 4 : D < 1500 ? 14 : D < 3500 ? 12 : D < 7000 ? 9 : 6, pad = D > 3500 ? 12 : 4, need = D > 26000 ? 7 : D > 15000 ? 6 : D > 7000 ? 5 : D > 4500 ? 2 : 1, st = []; g.font = `600 13px ${FONT}`; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (const s of net.places) {
    if (route ? !route.places.has(s) && s !== sel.place : sel.line ? !s.routes.includes(sel.line) : s.routes.length < need && s !== sel.place || sel.cab && veil > .5 && !(sel.train && net.placeOf.get(sel.train.p.stops[sel.train.nx]) === s && ahead(s.x, s.z, sel.train.h.raw))) { s.spot = null; continue; } const d = Math.hypot(s.x - cam.position.x, s.z - cam.position.z, cam.position.y), p = d > (sel.cab ? 700 : D * 5 + 900) ? null : proj(s.x, ly(s.y) + 1, s.z);
    if (!p || p[0] < -10 || p[0] > W + 10 || p[1] < 50 || p[1] > H + 10) { s.spot = null; continue; } st.push([s, p, s === sel.place ? -1 : d / (1 + s.routes.length * (D > 4000 ? .5 : .06)) * (s.spot ? .8 : 1)]);
  }
  st.sort((a, b) => a[2] - b[2]); let n = 0;
  for (const [s, p] of st) {
    if (n >= max) { s.spot = null; continue; } s.tw ||= g.measureText(s.name).width; const tr = route?.places.get(s), word = tr?.word || '', show = tr ? tr.lines : s.show || s.routes, ww = word ? word.length * 7 + 8 : 0, bw = show.length * 15 + ww, bad = warned.has(s.key), w = Math.max(s.tw + (bad ? 20 : 0), bw) + 10, h = 36; let best = null;
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < SPOTS.length; i++) {
      const [ax, ay] = SPOTS[i], gap = ring * 34 + (dots ? 7 : 22), x = p[0] + ax * (w / 2 + gap) - w / 2, y = p[1] + ay * (h / 2 + gap) - h / 2; if (x < 4 || x + w > W - 4 || y + h > H - 4 || taken.some(b => over(b, x - pad, y - pad, w + pad * 2, h + pad * 2))) continue;
      let c = i * .1 + ring * .9; for (const b of trains) if (over(b, x, y, w, h)) c += 1.5; const id = ring * 8 + i; if (s.spot?.id === id) c -= 1; if (!best || c < best.c) best = { c, id, x: x - p[0], y: y - p[1] };
    }
    if (!best) { s.spot = null; continue; } n++; const o = s.spot, k = Math.min(1, dt * 9); s.spot = { id: best.id, x: o ? o.x + (best.x - o.x) * k : best.x, y: o ? o.y + (best.y - o.y) * k : best.y }; if (taken.some(b => over(b, p[0] + s.spot.x, p[1] + s.spot.y, w, h))) { s.spot.x = best.x; s.spot.y = best.y; } // a name sliding to a new spot never crosses another
    taken.push([p[0] + s.spot.x, p[1] + s.spot.y, p[0] + s.spot.x + w, p[1] + s.spot.y + h], [p[0] + best.x, p[1] + best.y, p[0] + best.x + w, p[1] + best.y + h]);
    const x = p[0] + s.spot.x, y = p[1] + s.spot.y, cx = x + w / 2, ex = clamp(p[0], x, x + w), ey = clamp(p[1], y, y + h);
    if (Math.hypot(ex - p[0], ey - p[1]) > 9) { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(ex, ey); g.lineWidth = 1.5; g.strokeStyle = N ? 'rgba(232,236,243,.6)' : 'rgba(20,22,26,.5)'; g.stroke(); } g.beginPath(); g.arc(p[0], p[1], dots ? 2.5 : 3.5, 0, 7); g.fillStyle = N ? '#f1f3f7' : '#16181b'; g.fill();
    const tx = cx + (bad ? 10 : 0); g.textAlign = 'center'; g.lineWidth = 4.5; g.strokeStyle = N ? 'rgba(14,18,26,.92)' : 'rgba(255,255,255,.88)'; g.strokeText(s.name, tx, y + 10); g.fillStyle = N ? '#f1f3f7' : '#16181b'; g.fillText(s.name, tx, y + 10); if (bad) triangle(cx - s.tw / 2 - 3, y + 9); if (word) { g.font = `700 12px ${FONT}`; g.textAlign = 'left'; g.strokeText(word, cx - bw / 2, y + 27); g.fillText(word, cx - bw / 2, y + 27); g.font = `600 13px ${FONT}`; g.textAlign = 'center'; } show.forEach((r, i) => stamp(r, cx - bw / 2 + ww + 7.5 + i * 15, y + 27, 13, 0)); hits.push({ x0: x - 3, y0: y - 4, x1: x + w + 3, y1: y + h + 2, place: s });
  }
  if (D > 5500 && !sel.cab) for (const [t, x, z] of AREAS) { const p = proj(x, 0, z); g.font = `600 14px ${FONT}`; const w = g.measureText(t).width; if (!p || p[0] - w / 2 < 6 || p[0] + w / 2 > W - 6 || p[1] < 74 || p[1] > H - 14 || taken.some(b => over(b, p[0] - w / 2 - 6, p[1] - 12, w + 12, 24)) || trains.some(b => over(b, p[0] - w / 2, p[1] - 10, w, 20))) continue; taken.push([p[0] - w / 2 - 6, p[1] - 12, p[0] + w / 2 + 6, p[1] + 12]); hits.push({ area: t, x0: p[0] - w / 2, x1: p[0] + w / 2, y0: p[1] - 9, y1: p[1] + 9 }); g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = N ? 'rgba(14,18,26,.8)' : 'rgba(255,255,255,.7)'; g.strokeText(t, p[0], p[1]); g.fillStyle = N ? '#a9b4c6' : '#5a5e64'; g.fillText(t, p[0], p[1]); }
  const pt = hov && list.find(q => q.t === hov); if (pt) tag(pt.t, [pt.p[0], pt.p[1] - up]);
}
function triangle(x, y) { const g = O.g; g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 8, y + 6); g.lineTo(x - 8, y + 6); g.closePath(); g.fillStyle = '#ffa000'; g.strokeStyle = '#ffa000'; g.lineWidth = 2; g.stroke(); g.fill(); g.fillStyle = '#16181b'; g.fillRect(x - 1, y - 3, 2, 5); g.fillRect(x - 1, y + 3.4, 2, 2); }
function mark({ t, p: p0, a: a0, s }, up) { // the line's letter floats above the train's nose on a short stem
  const g = O.g, p = [p0[0], p0[1] - up]; if (up) { g.fillStyle = dark() ? 'rgba(232,236,243,.7)' : 'rgba(20,22,26,.6)'; g.fillRect(p[0] - .75, p[1], 1.5, up); }
  if (bunch.has(t.id)) { g.beginPath(); g.arc(p[0], p[1], s / 2 + 5, 0, 7); g.lineWidth = 3; g.strokeStyle = '#ffa000'; g.stroke(); }
  if (a0 && s > 13) { const an = Math.atan2(a0[1] - p0[1], a0[0] - p0[0]), r = s / 2 + 1.8; g.save(); g.translate(p[0], p[1]); g.rotate(an); g.beginPath(); g.moveTo(r + 6, 0); g.lineTo(r * .62, -r * .74); g.lineTo(r * .62, r * .74); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.restore(); }
  stamp(t.route, p[0], p[1], s); const q = Math.max(12, s / 2 + 5); hits.push({ x0: p[0] - q, y0: p[1] - q, x1: p[0] + q, y1: p[1] + q, train: t });
}
function tag(t, p) {
  const g = O.g, N = dark(), nm = net.stations[t.p.stops[t.nx]].name, a = t.moving ? 'Next: ' + nm : 'At ' + nm, b = t.moving ? ' · ' + far(t.gap) : ''; g.textAlign = 'left'; g.font = `600 13px ${FONT}`; const wa = g.measureText(a).width; g.font = `400 13px ${FONT}`; const w = wa + g.measureText(b).width + 22, y = p[1] - 47, x = clamp(p[0] - w / 2, 6, Math.max(6, W - w - 66));
  g.beginPath(); g.roundRect(x, y, w, 26, 13); g.fillStyle = N ? 'rgba(24,29,39,.96)' : 'rgba(250,249,247,.97)'; g.fill(); g.lineWidth = 2; g.strokeStyle = color(t.route); g.stroke(); g.fillStyle = N ? '#f1f3f7' : '#16181b'; g.font = `600 13px ${FONT}`; g.fillText(a, x + 11, y + 13.5); g.fillStyle = N ? '#aab3c2' : '#5c6066'; g.font = `400 13px ${FONT}`; g.fillText(b, x + 11 + wa, y + 13.5);
}
const hit = (x, y) => { for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (!h.area && x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) return h; } let best = null, bd = 26; for (const t of net.trains.values()) { if (!shown(t) || sel.cab && t === sel.train) continue; for (let k = .1; k < 1; k += .2) { net.at(t.shape, t.s - t.L * k, P1); const p = proj(P1.x - P1.dz * P1.w * t.f, P1.y + 2, P1.z + P1.dx * P1.w * t.f); if (p) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = t; } } } } return best && { train: best }; };
let hv = 0, mouse = null; const hover = (x, y) => { mouse = [x, y]; const t = performance.now(); if (t - hv < 60) return; hv = t; const h = hit(x, y); hov = h?.train || null; if (h?.place !== hovPlace) { hovPlace = h?.place || null; paintTip(); } $('gl').style.cursor = h ? 'pointer' : 'grab'; };
const tap = (x, y) => { closeFind(); const h = hit(x, y); if (h?.train) pickTrain(h.train); else if (h?.place) pickPlace(h.place); };
// arrivals at a station, grouped by direction: [[direction, trains], ...], soonest direction first
const byWay = (p, tn) => { const m = new Map(); for (const a of net.arrivals(p, tn, timetableOnly())) (m.get(a.way) || m.set(a.way, []).get(a.way)).push(a); return [...m]; };
// next few trains at the station under the pointer
function paintTip() {
  const p = hovPlace, b = $('tip'); if (!p || p === sel.place || sel.cab) { b.hidden = true; return; } const h = hits.find(q => q.place === p); if (!h) { b.hidden = true; return; } const tn = clock();
  const ways = byWay(p, tn), each = ways.length < 3 ? 3 : 2, rows = replay?.src === 'recorded' ? [el('p', '', 'Recordings hold train positions, not arrival times.')] : ways.slice(0, 5).flatMap(([w, l]) => [el('p', 'way', w), ...l.slice(0, each).map(a => { const r = el('div'); r.append(bullet(a.route), el('span', 'to', a.head), el('span', 'at', when(a, tn))); return r; })]);
  const h1 = el('b'); h1.append(nameOf(p)); const oth = net.serving(p, tn).later; if (oth.length) { const o = el('p', 'also'); o.append(...others(oth)); rows.push(o); } b.replaceChildren(h1, ...(rows.length ? rows : [el('p', '', 'No trains due soon.')])); b.hidden = false; const w = b.offsetWidth, hh = b.offsetHeight; b.style.left = clamp((h.x0 + h.x1) / 2 - w / 2, 8, W - w - 8) + 'px'; b.style.top = (h.y1 + hh + 10 < H ? h.y1 + 6 : Math.max(70, h.y0 - hh - 6)) + 'px';
}

/* ---------- service alerts ---------- */
let alerts = [], alertsAt = 0, marked = false; const warned = new Set(); // stations named in a current alert
const base = r => r.length > 1 && r.endsWith('X') ? r[0] : r, ALERT = '#ffa000', alertsFor = r => alerts.filter(a => a.routes.includes(base(r)));
const rich = s => { const f = document.createDocumentFragment(); s.split(/\[([A-Z0-9]{1,3})\]/).forEach((q, i) => f.append(i % 2 ? net.routes[q === 'SIR' ? 'SI' : q] ? bullet(q === 'SIR' ? 'SI' : q) : q : q)); return f; };
function alertRow(a, lines) {
  const d = el('details', a.planned ? 'plan' : ''), s = el('summary'); if (lines) for (const r of a.routes.slice(0, 8)) if (!a.title.includes('[' + r + ']')) s.append(bullet(r)); const h = el('span', 'tt'); h.append(rich(a.title)); s.append(el('em', '', a.planned ? 'Planned work' : a.impact === 4 ? 'Station' : a.impact < 2 ? 'Delays' : a.impact === 2 ? 'Change' : 'Note'), h); d.append(s);
  if (a.text) { const t = el('p'); t.append(rich(a.text)); d.append(t); } if (a.stops.length) { const n = [...new Set(a.stops.map(i => net.byId.get(i)?.name).filter(Boolean))]; if (n.length) d.append(el('p', 'at', 'Stations: ' + n.slice(0, 12).join(', ') + (n.length > 12 ? ' and ' + (n.length - 12) + ' more' : ''))); }
  if (a.routes.length && lines) { const b = el('button', 'pill', 'Show ' + (a.routes.length > 1 ? 'the ' + badge(a.routes[0]) : 'line')); b.onclick = () => { $('alerts').hidden = true; sel.train = sel.place = null; wholeLine(a.routes[0]); }; d.append(b); } return d;
}
async function pollAlerts() {
  try { const r = await fetch('api/alerts'); if (r.ok) { const d = await r.json(); alerts = (d.alerts || []).map(a => ({ impact: 3, ...a })); alertsAt = now(); useAlerts(); } } catch { /* try again next time */ } setTimeout(pollAlerts, 60000);
}
const KINDS = [['Delays and stopped service', a => a.impact < 2 && !a.planned], ['Skipped stops and reroutes', a => a.impact === 2 && !a.planned], ['Other service notes', a => a.impact === 3 && !a.planned], ['Planned work', a => a.planned && a.impact < 4], ['Entrances, elevators and machines', a => a.impact === 4]];
let alertLine = null; const troubles = () => alerts.filter(a => !a.planned && a.impact < 4);
function paintAlerts() {
  const lines = [...new Set(alerts.flatMap(a => a.routes))].sort((a, b) => lineOrder.indexOf(a) - lineOrder.indexOf(b)); if (alertLine && !lines.includes(alertLine)) alertLine = null;
  const pick = (label, r) => { const b = el('button', r ? 'chip' : 'pill', r ? undefined : label); if (r) b.append(bullet(r)); b.setAttribute('aria-pressed', alertLine === r); b.setAttribute('aria-label', r ? 'Only alerts for ' + lineName(r) : 'Alerts for all lines'); b.onclick = () => { alertLine = r; paintAlerts(); $('afil').children[r ? lines.indexOf(r) + 1 : 0]?.focus(); }; return b; };
  $('afil').replaceChildren(...(lines.length > 1 ? [pick('All', null), ...lines.map(r => pick('', r))] : [])); const list = alertLine ? alerts.filter(a => a.routes.includes(alertLine)) : alerts;
  $('al').replaceChildren(...(list.length ? KINDS.flatMap(([n, f]) => { const l = list.filter(f); return l.length ? [el('h3', '', n), ...l.map(a => alertRow(a, true))] : []; }) : [el('p', 'none', alertsAt ? 'No service alerts right now.' : 'Alerts haven’t loaded yet.')]));
}
// the track an alert covers: between the stations it names, or every branch of its lines when it names none
function alertTrack(a) {
  const marks = []; for (const r of a.routes) { const pats = [...(net.byRoute[r] || []), ...(net.byRoute[r + 'X'] || [])], done = new Set(), ids = a.stops.map(i => net.byId.get(i)?.i).filter(i => i !== undefined);
    for (const p of pats.sort((x, y) => y.stops.length - x.stops.length)) { const at = ids.map(i => p.stops.indexOf(i)).filter(i => i >= 0).map(i => p.d[i]), fresh = ids.length ? at.length : p.stops.some(i => !done.has(net.dir(p) + i)); if (!fresh || ids.length && done.has(net.dir(p) + at.length)) continue; if (ids.length) done.add(net.dir(p) + at.length); else for (const i of p.stops) done.add(net.dir(p) + i); marks.push({ shape: net.shape(p.shape), from: at.length ? Math.min(...at) - 350 : p.d[0] - 60, to: at.length ? Math.max(...at) + 350 : p.d.at(-1) + 60 }); } }
  return marks;
}
function useAlerts() {
  const cur = troubles(), marks = replay ? [] : cur.flatMap(alertTrack); warned.clear(); if (!replay) for (const a of cur) for (const i of a.stops) { const s = net.byId.get(i); if (s) warned.add(s.complex); }
  world.warn(marks); marked = marks.length > 0; if (replay) $('alerts').hidden = true;
  $('bell').hidden = !!replay || !hosted; $('bell').classList.toggle('on', cur.length > 0); $('bn').textContent = cur.length || ''; $('bell').setAttribute('aria-label', cur.length ? cur.length + ' service alerts' : 'Service alerts');
  const hot = new Set(cur.flatMap(a => a.routes)), plan = new Set(alerts.filter(a => a.planned && a.impact < 4).flatMap(a => a.routes)); for (const b of $('lines').children) { const r = b.dataset.r, h = !replay && hot.has(r), p = !replay && !h && plan.has(r); b.classList.toggle('hot', h); b.classList.toggle('plan', p); b.setAttribute('aria-label', lineName(r) + (h ? ', service alert' : p ? ', planned work' : '')); } $('dots').hidden = replay || !alerts.length;
  paintAlerts(); whyKey = ''; paintSheet();
}
let whyKey = '';
function paintWhy(list) { const k = list.map(a => a.id).join() + (sel.train?.id || sel.place?.key || sel.line); if (k === whyKey) return; whyKey = k; $('why').replaceChildren(...list.slice(0, 4).map(a => alertRow(a))); $('why').hidden = !list.length; }

function legend() { const rows = []; if (marked && !sel.cab) rows.push(['al', 'Track with a service alert']); if (bunch.size) rows.push(['bu', 'Trains too close together']); if (signals.shown) rows.push(['sg', 'Signals are simulated']); const k = rows.join(); if (k === legend.k) return; legend.k = k; $('legend').replaceChildren(...rows.map(([c, t]) => { const e = el(c === 'al' ? 'button' : 'div', 'row'); e.append(el('i', c), t); if (c === 'al') e.onclick = () => toggle('alerts'); return e; })); $('legend').hidden = !rows.length; }

/* ---------- panels ---------- */
function deselect() { sel.train = sel.place = null; sel.follow = sel.ride = false; if (sel.cab) cab(false); }
function pickTrain(t, o = {}) { trip.tuck(); const cabOn = sel.cab; sel.train = t; sel.place = null; sel.follow = true; sel.ride = o.ride ?? false; sel.all = false; if (cabOn) { sel.cabNew = true; return paintHud(); } if (sel.line && !shown(t)) sel.line = null; world.trace(sel.line && t.shape, color(t.route)); if (sel.ride) sel.rel = Math.PI - .6; flyTo({ dist: o.dist ?? Math.min(view.dist, 420), pitch: o.pitch ?? clamp(view.pitch, .35, .75) }, 1400); open(); }
function ride() { sel.follow = true; sel.ride = !sel.ride; if (sel.ride) { sel.rel = Math.PI - .5; flyTo({ dist: 105, pitch: sel.train.h.y > 4 ? .44 : .62 }, 1600); } paintSheet(); }
function cab(on) { if (on === !!sel.cab) return; sel.cab = on; sel.look = sel.tilt = 0; sel.cabNew = true; $('hud').hidden = !on; $('sheet').hidden = on || !(sel.train || sel.place || sel.line); $('tip').hidden = true; if (on) { closeFind(); for (const id of SIDE) $(id).hidden = true; sel.follow = true; $('hx').focus({ preventScroll: true }); paintHud(); } else { if (sel.train) { sel.ride = true; sel.rel = Math.PI - .5; view.dist = 40; view.pitch = .25; flyTo({ dist: 115, pitch: .46 }, 1300); } paintSheet(true); } }
function paintHud() { const t = sel.train; if (!t || !sel.cab) return; const s = net.stations[t.p.stops[t.nx]].name; $('hb').replaceChildren(bullet(t.route)); $('hs').textContent = (t.moving ? 'Next: ' : 'At ') + s; $('hi').textContent = (t.moving ? far(t.gap) + (t.A ? ' · ' + (net.due(t, t.nx, clock()) ? 'Due' : mins(net.eta(t, t.nx, clock()) - clock())) : '') : t.nx === t.p.stops.length - 1 ? 'End of the line' : 'Stopped') + ' · to ' + t.p.head; $('mph').textContent = Math.round((t.spd || 0) * 2.237); }
function wholeLine(r, shape) { trip.tuck();
  sel.line = r; sel.follow = sel.ride = false; shape ||= net.shape((net.byRoute[r] || []).reduce((a, b) => b.stops.length > a.stops.length ? b : a).shape); world.trace(shape, color(r)); let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < shape.x.length; i++) { a = Math.min(a, shape.x[i]); b = Math.max(b, shape.x[i]); c = Math.min(c, shape.z[i]); d = Math.max(d, shape.z[i]); }
  flyTo({ x: (a + b) / 2, z: (c + d) / 2, dist: Math.max(4000, Math.hypot(b - a, d - c) * (W < 720 ? 1.9 : 1.45)), pitch: 1.0, yaw: view.yaw }, 1900); open();
}
function pickPlace(p, dist = 900) { trip.tuck(); if (sel.cab) cab(false); sel.place = p; sel.train = null; sel.follow = sel.ride = false; $('tip').hidden = true; if (sel.line && !p.routes.includes(sel.line)) { sel.line = null; world.trace(null); } flyTo({ x: p.x, z: p.z, dist, pitch: .62 }, 1700); open(); }
function back() { if (sel.line && (sel.train || sel.place)) { if (sel.train && sel.fromLine) { deselect(); wholeLine(sel.line); sel.fromLine = false; return; } sel.line = null; world.trace(null); paintSheet(true); return; } deselect(); sel.line = null; world.trace(null); $('sheet').hidden = true; }
function open() { $('sheet').hidden = false; paintSheet(true); }
const at = t => { const { secs } = nyc(t), h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60; return (h % 12 || 12) + ':' + String(m).padStart(2, '0'); };
// lines that serve a station at other times, grouped by when
let serveKey = ''; function others(later) { const m = new Map(); for (const [q, w] of later) (m.get(w) || m.set(w, []).get(w)).push(q); return [...m].map(([w, l]) => { const e = el('span', 'other'); e.append(w + ' ', ...l.map(bullet)); return e; }); }
let headKey = '', healthAt = 0;
function paintSheet(fresh) {
  const t = sel.train, p = sel.place, tn = clock(); bunch.clear(); if ($('sheet').hidden) return; $('acts').hidden = !t; $('strip').hidden = !t || sel.all; $('full').hidden = !t || !sel.all; $('more').hidden = !t; $('board').hidden = !p; $('health').hidden = !(sel.line && !t && !p); extras.paintPlace(); if (!t) $('skip').hidden = true;
  $('says').hidden = $('kind').hidden = !t; if (t && (fresh || sel.saidBy !== t.id)) { sel.saidBy = t.id; sel.said = performance.now(); $('says').textContent = says(net, t, tn, { recorded: replay?.src === 'recorded' }); $('kind').textContent = trainNote(t.route); }
  if (t) {
    const c = color(t.route), k = t.id + t.p.head; $('sheet').style.setProperty('--r', c); if (fresh || headKey !== k) $('hd').replaceChildren(bullet(t.route), el('h2', '', 'to ' + t.p.head)); headKey = k;
    const end = t.nx === t.p.stops.length - 1; $('state').textContent = t.moving ? 'Moving · next stop ' + net.stations[t.p.stops[t.nx]].name : 'At ' + net.stations[t.p.stops[t.nx]].name + (end ? ' · end of the line' : '');
    const row = (i, long) => { const li = el('li'), here = i === t.nx && !t.moving, due = net.eta(t, i, tn), when = here ? 'Here now' : !due ? '' : net.due(t, i, tn) ? 'Due' : mins(due - tn); li.append(el('b', '', net.stations[t.p.stops[i]].name)); if (long) li.append(el('span', '', when), el('span', 'cl', due && !here ? at(due) : '')); else li.append(el('span', '', when + (i === t.nx && t.moving ? (when ? ' · ' : '') + far(t.gap) : ''))); return li; };
    const skip = (t.skips || []).filter(i => net.on[t.p.shape].get(i) + t.L / 2 > t.s); $('skip').hidden = !skip.length; $('skip').textContent = skip.length ? 'Service change: skips ' + skip.slice(0, 5).map(i => net.stations[i].name).join(', ') + (skip.length > 5 ? ' and ' + (skip.length - 5) + ' more' : '') : ''; const rest = t.p.stops.length - t.nx; if (sel.all) { const o = []; for (let i = t.nx; i < t.p.stops.length; i++) o.push(row(i, true)); const y = $('full').scrollTop; $('full').replaceChildren(...o); $('full').scrollTop = fresh ? 0 : y; } else { const o = []; for (let i = t.nx; i < t.p.stops.length && o.length < 4; i++) o.push(row(i)); $('strip').replaceChildren(...o); }
    $('more').textContent = sel.all ? 'Show fewer stops' : 'Show all ' + rest + ' stops'; $('more').setAttribute('aria-expanded', !!sel.all); $('more').hidden = rest <= (W < 720 ? 3 : 4);
    $('ride').setAttribute('aria-pressed', sel.ride); $('ride').textContent = sel.ride ? 'Riding' : 'Ride along'; $('follow').hidden = sel.follow; $('line').textContent = sel.line ? 'All lines' : 'Whole line'; paintWhy(replay ? [] : alertsFor(t.route));
  } else if (p) {
    if (fresh) { const h = el('h2'); h.append(nameOf(p)); $('hd').replaceChildren(h); } { const v = net.serving(p, tn), k = p.key + v.now.join() + v.later.join(); if (fresh || serveKey !== k) { serveKey = k; $('state').replaceChildren(...(v.now.length ? v.now.map(bullet) : [el('span', '', 'No trains stop here at this hour')]), ...others(v.later)); } } const ids = p.members.map(m => m.id); paintWhy(replay ? [] : alerts.filter(a => a.stops.some(s => ids.includes(s)) || !a.stops.length && !a.planned && a.impact < 4 && a.routes.some(r => p.routes.includes(r)))); $('follow').hidden = true;
    if (replay?.src === 'recorded') { $('board').replaceChildren(el('li', 'none', 'Recordings hold train positions, not arrival times.')); return; }
    const rows = byWay(p, tn).flatMap(([way, list]) => {
      const groups = new Map(); for (const a of list) { const k = a.route + '|' + a.head, g = groups.get(k) || groups.set(k, []).get(k); if (g.length < 3) g.push(a); }
      return [el('li', 'way', way), ...[...groups.values()].map(g => { const li = el('li'), b = el('button'); b.append(bullet(g[0].route), el('span', 'to', g[0].head), el('span', 'at', g.map(a => when(a, tn).replace(' min', '')).join(', ') + (g.every(a => a.here || a.due) ? '' : ' min'))); b.onclick = () => { const q = g.map(a => net.trains.get(a.id)).find(Boolean); q ? pickTrain(q) : wholeLine(base(g[0].route)); }; li.append(b); return li; })];
    });
    const f = document.activeElement?.closest?.('#board'); if (!f || fresh) $('board').replaceChildren(...(rows.length ? rows : [el('li', 'none', 'No trains due in the next 45 minutes.')]));
  } else if (sel.line) {
    const r = sel.line; if (fresh) $('hd').replaceChildren(bullet(r), el('h2', '', lineName(r))); const n = [...net.trains.values()].filter(shown).length; $('state').textContent = n ? n + (n === 1 ? ' train' : ' trains') + (replay ? '' : ' running now') : 'Not running at this time'; $('follow').hidden = true; paintWhy(replay ? [] : alertsFor(r)); paintHealth(r, tn, fresh);
  }
}
let rows = [];
function paintHealth(r, tn, fresh) {
  const rec = replay?.src === 'recorded'; if (fresh || Math.abs(tn - healthAt) > (replay ? 60 : 4)) { healthAt = tn; rows = rec ? [] : net.health(r, tn); }
  for (const d of rows) for (const b of d.bunched) { bunch.add(b.ahead.id); bunch.add(b.behind.id); } if (document.activeElement?.closest?.('#health') && !fresh) return;
  const m = s => s < 60 ? 'under 1 min' : Math.round(s / 60) + ' min', go = (txt, t) => { const b = el('button', 'lk', txt); b.onclick = () => { const q = net.trains.get(t.id); if (q) { sel.fromLine = true; pickTrain(q, { dist: 700, pitch: .7 }); } }; return b; };
  $('health').replaceChildren(...(rec ? [el('p', 'none', 'Gaps between trains can’t be worked out from a recording.')] : rows.length ? rows.map(d => {
    const o = el('div'), top = el('div', 'hr'), few = d.avg === null, v = few ? '' : d.late ? 'Big gap' : d.bunched.length ? 'Bunched' : 'Running evenly'; top.append(el('b', '', 'To ' + d.to.join(' or '))); if (v) top.append(el('span', 'vd' + (d.late || d.bunched.length ? ' no' : ''), v)); o.append(top);
    if (few) { o.append(el('p', '', 'Too few trains to compare.')); return o; }
    o.append(el('p', '', 'A train every ' + m(d.avg) + ' on average' + (d.planned ? ', ' + m(d.planned) + ' planned' : ''))); const w = el('p'); w.append('Longest wait: ' + m(d.worst.gap) + ' at ', go(net.stations[d.worst.at].name, d.worst.behind)); if (d.worst.usual) w.append(' (usually about ' + m(d.worst.usual.avg) + ')'); o.append(w);
    if (d.bunched.length) { const b = el('p'); b.append('Too close together: '); d.bunched.slice(0, 4).forEach((x, i) => b.append(i ? ', ' : '', go('near ' + net.stations[x.at].name, x.behind))); o.append(b); } return o;
  }) : [])); 
}
/* find */
const SIDE = ['info', 'alerts', 'menu']; // panels that share the right-hand side
const closeFind = () => { $('find').hidden = true; $('open').setAttribute('aria-expanded', 'false'); };
const toggle = id => { const h = $(id).hidden; closeFind(); if (W < 900) trip.tuck(); for (const x of SIDE) $(x).hidden = true; $(id).hidden = !h; };
function openFind() { const f = $('find'); if (!f.hidden) return closeFind(); fun.closeRace(); trip.tuck(); if (sel.cab) cab(false); f.hidden = false; $('loc').hidden = true; $('open').setAttribute('aria-expanded', 'true'); for (const x of SIDE) $(x).hidden = true; if (matchMedia('(hover:hover)').matches) $('q').focus(); results(); }
function search(raw) {
  const q = raw.trim().toLowerCase().replace(/\bstreet\b/g, 'st').replace(/\bavenue\b/g, 'av').replace(/(\d+)(st|nd|rd|th)\b/g, '$1'), words = q.split(/[\s-]+/).filter(Boolean);
  return words.length ? net.places.filter(p => { const n = (p.name + ' ' + p.members.map(m => m.name).join(' ')).toLowerCase(); return words.every(w => n.includes(w)); }).sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q) || b.routes.length - a.routes.length) : [...net.places].sort((a, b) => b.routes.length - a.routes.length);
}
const lineRow = p => { const s = el('span', 'bs'), v = net.serving(p, clock()); s.append(...(v.now.length ? v.now : p.routes).map(q => { const e = bullet(q); if (!v.now.length) e.classList.add('off'); return e; })); return s; };
function results() {
  const m = search($('q').value), mine = $('q').value.trim() ? [] : extras.saved(); $('saved').hidden = !mine.length; $('saved').replaceChildren(...mine.map(({ label, place }) => { const b = el('button'), n = el('span', 'to'); n.append(label ? label + ' · ' : '★ ', nameOf(place)); b.append(n, lineRow(place)); b.onclick = () => { closeFind(); pickPlace(place); }; const li = el('li'); li.append(b); return li; }));
  $('res').replaceChildren(...(m.length ? m.slice(0, 40).map(p => { const li = el('li'), b = el('button'), s = lineRow(p); const n = el('span', 'to'); n.append(nameOf(p)); b.append(n, s); b.onclick = () => { closeFind(); pickPlace(p); }; li.append(b); return li; }) : [el('li', 'none', 'No station with that name.')]));
}
// the station closest to this device
function locate(ok, no) {
  if (!navigator.geolocation) return no('This browser can’t share your location.'); navigator.geolocation.getCurrentPosition(g => { const [a, b, kx, ky] = net.origin, x = (g.coords.longitude - b) * kx, z = -(g.coords.latitude - a) * ky, p = net.places.reduce((m, s) => Math.hypot(s.x - x, s.z - z) < Math.hypot(m.x - x, m.z - z) ? s : m); Math.hypot(p.x - x, p.z - z) > 40000 ? no('You seem to be outside New York.') : ok(p); }, e => no(e.code === 1 ? 'Your browser is blocking location for this site.' : 'Your location couldn’t be found.'), { timeout: 9000 });
}
function nearMe() {
  const done = () => { $('near').textContent = 'Near me'; $('near').disabled = false; }; $('near').textContent = 'Locating…'; $('near').disabled = true; $('loc').hidden = true;
  navigator.geolocation.getCurrentPosition(g => { done(); const [a, b, kx, ky] = net.origin, x = (g.coords.longitude - b) * kx, z = -(g.coords.latitude - a) * ky, p = net.places.reduce((m, s) => Math.hypot(s.x - x, s.z - z) < Math.hypot(m.x - x, m.z - z) ? s : m); if (Math.hypot(p.x - x, p.z - z) > 40000) return noPlace('You seem to be outside New York.', []); closeFind(); pickPlace(p); },
    e => { done(); e.code === 1 ? noPlace('Your browser is blocking location for this site.', ['Click the icon at the left end of the address bar, turn on Location, then try again.', 'On a Mac, also check System Settings, Privacy & Security, Location Services, and turn on your browser.', 'On a phone, allow location for your browser in the phone’s settings.']) : noPlace(e.code === 3 ? 'Finding you took too long.' : 'Your device couldn’t work out where it is.', ['Check that Wi-Fi is on, then try again.']); }, { timeout: 9000 });
}
function noPlace(why, steps) { const u = el('ul'); u.append(...steps.map(t => el('li', '', t))); const b = el('button', 'pill', 'Try again'), c = el('button', 'pill', 'Pick a station'); b.onclick = nearMe; c.onclick = () => { $('loc').hidden = true; $('q').value = ''; results(); $('q').focus(); }; const d = el('div', 'r'); d.append(b, c); $('loc').replaceChildren(el('b', '', why), u, d); $('loc').hidden = false; }

/* ---------- underground view and light ---------- */
function setDig(on) { // tip the camera low on the way in, so the levels separate
  digTo = on ? 1 : 0; $('dig').setAttribute('aria-pressed', on); if (sel.cab) return; const near = sel.follow ? Math.min(view.dist, 420) : clamp(view.dist, 500, 1300); if (on) flyTo({ pitch: .36, dist: near }, 1500); else if (view.pitch < .5) flyTo({ pitch: .6 }, 900);
}
let lit = '', nightNow = 0; const dark = () => nightNow > .45 || veil > .5;
function lighting(t, dt) {
  const inside = sel.cab && sel.train?.h.raw < -4; // the driver's view goes properly underground
  if (sel.cab) { dig = 1; veil = clamp(veil + (inside ? 1 : -1) * dt * 5, 0, 1); } else { dig += clamp(digTo - dig, -dt * 1.6, dt * 1.6); if (still) dig = digTo; veil = dig; }
  if (sel.cab) world.tunnels(); if (world.tubes) world.tubes.visible = sel.cab && sel.train?.h.raw < -1.5; const h = dig * dig * (3 - 2 * dig), e = veil * veil * (3 - 2 * veil); world.dig(h, e); net.under = h; dim = clamp(dim + (route && !sel.cab ? 1 : -1) * dt * 3, 0, 1); const k = Math.floor(t / 20) + '|' + e.toFixed(3) + sel.cab + dim.toFixed(2) + (town.sky.rain + town.sky.snow + town.sky.fog * 3 + town.sky.cloud * 5).toFixed(2); if (k === lit) return; lit = k;
  const l = light(t), wf = town.sky, grey = Math.max(wf.rain * .5, wf.snow * .4, wf.fog * .5, wf.cloud * .3) * (1 - e), u = 1 - e, dk = 1 - .5 * dim, c = (world.snow = extras.set.simple ? 0 : wf.snow, world).tint({ day: l.day * u, dusk: l.dusk * u, night: l.night * u, under: e }); if (sel.cab && e > .5) { world.M.bed.color.multiplyScalar(.45); world.M.line.color.multiplyScalar(.4); } nightNow = l.night * u; night.value = Math.max(l.night, e * .8); c.sky.multiplyScalar(1 - .35 * dim); scene.background.copy(c.sky); scene.fog.color.copy(c.sky); sun.color.copy(c.sun); sun.intensity = c.sunI * (l.power * u + e) * dk * (1 - .75 * grey); sun.shadow.intensity = u; hemi.color.copy(c.hemiA); hemi.groundColor.copy(c.hemiB); hemi.intensity = c.hemiI * dk; sunDir.fromArray(l.dir); glow.visible = night.value > .03; glow.material.opacity = night.value * .26;
}

/* ---------- time machine ---------- */
const SPEEDS = [1, 10, 60, 300];
async function openTime() {
  if (replay) return; tape ||= new Replay(net); await tape.index(); if (replay) return; if (sel.cab) cab(false); trip.end(); deselect(); if (!sel.line) $('sheet').hidden = true; liveTrains = net.trains; replay = tape; const n = nyc(now()), rec = !!tape.info; replay.use(rec ? 'recorded' : 'timetable', rec ? Math.max(tape.info.first, tape.info.last - 3600) : n.midnight + 16 * 3600, n.midnight); replay.playing = true; replay.speed = rec && tape.info.last - tape.info.first < 900 ? 10 : 60;
  if (hosted) useAlerts(); useWeather(); $('time').hidden = false; $('tm').setAttribute('aria-pressed', 'true'); paintTime(true); paintSheet(true); if (rec) extras.highlights();
}
function closeTime() { if (!replay) return; replay.playing = false; replay = null; deselect(); net.trains = new Map(); if (waitingFeed) net.feed = waitingFeed; net.reset(now()); if (waitingFeed) net.liveAt = waitingFeed.at; waitingFeed = null; lastRef = 0; useWeather(); if (hosted) useAlerts(); $('time').hidden = true; $('tm').setAttribute('aria-pressed', 'false'); if (sel.line) paintSheet(true); else $('sheet').hidden = true; lastUi = 0; }
function source(s) { if (s === 'recorded' && !tape.info) return; const n = nyc(replay.t); deselect(); replay.use(s, replay.t, n.midnight); $('hl').hidden = true; if (s === 'recorded') extras.highlights(); paintTime(true); paintSheet(true); if (!sel.line) $('sheet').hidden = true; }
function playPause() { if (replay.t >= replay.max) replay.t = replay.min; replay.playing = !replay.playing; paintTime(); }
const stampOf = t => new Date(t * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' });
function paintTime(fresh) {
  const r = replay; if (!r) return; if (fresh) { $('ts').min = r.min; $('ts').max = r.max; $('ta').textContent = stampOf(r.min); $('tb').textContent = stampOf(r.max); $('rec').disabled = !tape.info; for (const [id, s] of [['rec', 'recorded'], ['sch', 'timetable']]) $(id).setAttribute('aria-pressed', r.src === s);
    $('tn').textContent = r.src === 'recorded' ? 'Real train positions your server saved. It keeps the last 48 hours.' : tape.info ? 'Where the MTA schedule puts every train.' : tape.none && hosted ? 'Where the MTA schedule puts every train. This host doesn’t save recordings.' : hosted ? 'Where the MTA schedule puts every train. Recording has just started; real positions appear here after a minute or two.' : 'Where the MTA schedule puts every train. Real positions need the hosted version, which records them.'; }
  if (document.activeElement !== $('ts') || r.playing) $('ts').value = r.t; $('ts').setAttribute('aria-valuetext', stampOf(r.t)); $('tt').textContent = stampOf(r.t) + (r.gap ? loading() ? ' · loading' : ' · nothing recorded' : ''); $('play').setAttribute('aria-label', r.playing ? 'Pause' : 'Play'); $('play').firstElementChild.firstElementChild.setAttribute('d', r.playing ? 'M8 5v14M16 5v14' : 'M8 5l11 7-11 7z'); $('sp').textContent = r.speed + '×';
}

// Simple graphics: no shadows, weather, traffic, signals or station details, and fewer pixels
function simple(v) { renderer.shadowMap.enabled = !v; sun.castShadow = !v; res = v ? 1 : 1.5; q.done = false; scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); size(); lit = ''; }

/* ---------- live feed ---------- */
async function poll() {
  try {
    const r = await fetch('api/trains', { cache: 'no-store' }); if (r.status === 404 || !(r.headers.get('content-type') || '').includes('json')) return; if (!hosted) { hosted = true; $('near').hidden = !navigator.geolocation; pollAlerts(); extras.pollOutages(); pollWeather(); } const d = await r.json(); if (!r.ok || !d.trains?.length) throw 0;
    if (replay) waitingFeed = d; else { net.setLive(d); if (sel.train && !net.trains.has(sel.train.id)) { deselect(); $('sheet').hidden = !sel.line; begin(); } } setTimeout(poll, 15000);
  } catch { if (hosted) { if (!replay && net.liveTrips && now() - net.liveAt > 300) { net.liveTrips = null; net.trains.clear(); } setTimeout(poll, 20000); } }
}
let started = false;
function begin() { // open on a moving train up on a viaduct
  const c = [...net.trains.values()].filter(t => t.moving && t.h.y > 7 && t.s > t.L + 60 && t.gap > 250 && t.R[t.nx] > now() + 20); if (!c.length) return; const k = c.filter(t => t.route[0] === '7'); const s = net.places.find(p => p.name === '46 St-Bliss St') || net.places[0]; const t = (k.length ? k : c).sort((a, b) => Math.hypot(a.h.x - s.x, a.h.z - s.z) - Math.hypot(b.h.x - s.x, b.h.z - s.z))[0];
  Object.assign(view, { x: t.h.x, z: t.h.z, dist: still ? 135 : 900, pitch: .5, yaw: Math.atan2(t.h.dz, t.h.dx) + Math.PI - .6 }); pickTrain(t, { ride: true, dist: 135, pitch: .46 });
}

/* ---------- start ---------- */
function size() { W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2); renderer.setPixelRatio(Math.min(dpr, res)); renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); const c = $('ov'); c.width = W * dpr; c.height = H * dpr; sprites.clear(); }
let shownHour = 0, res = 1.5, last = 0, lastUi = 0, lastRef = 0, lastHud = 0, lastTip = 0, q = { n: 0, t: 0, was: 0, done: false };
function frame(ts) {
  const ms = last ? ts - last : 16, dt = Math.min(.1, ms / 1000); last = ts;
  if (ms > 3000 && !replay) { net.reset(now()); if (sel.train && !net.trains.has(sel.train.id)) deselect(); else if (sel.train) sel.train = net.trains.get(sel.train.id); } // back from another tab: go straight to the current positions
  // every 60 frames, trade sharpness for speed if this computer is struggling; stop if it isn't helping
  if (!q.done && ms < 400 && ++q.n > 0) { q.t += ms; if (q.n === 60) { const avg = q.t / 60; if (q.was && avg > q.was * .92) { res = Math.min(1.5, res + .25); q.done = true; size(); } else if (avg > 21 && res > .8) { q.was = avg; res = Math.max(.75, res - .25); size(); } else q.was = 0; if (avg > 33 && res <= 1 && !extras.set.simple && !q.told) { q.told = true; toast('This is running slowly here. Turn on Simple graphics in the More menu.'); } q.n = -10; q.t = 0; } }
  step(ts, dt); if (!window.HOLD) requestAnimationFrame(frame);
}
function step(ts, dt, fixed, budget = 2) {
  let tn = fixed ?? now(); const sim = replay ? dt * (replay.playing ? replay.speed : 0) : dt; if (replay) tn = replay.tick(dt); else if (ts - lastRef > 3000 || !lastRef) { lastRef = ts; net.refresh(tn); }
  if (replay?.src === 'recorded') for (const t of net.trains.values()) net.at(t.shape, t.s, t.h); else if (!replay || sim > 0 || replay.moved) net.step(tn, sim, replay && (replay.speed > 1 || replay.moved)); if (replay) replay.moved = false;
  if (sel.train) sel.train.spd = (sel.train.spd || 0) + ((sel.train.v || 0) - (sel.train.spd || 0)) * Math.min(1, dt * 4);
  if (!started && !replay && net.trains.size) { started = true; begin(); }
  if (sel.train && !net.trains.has(sel.train.id)) { deselect(); if (!sel.line) $('sheet').hidden = true; else paintSheet(true); }
  lighting(tn + (window.APP.light || 0), dt); moveCam(ts, dt); world.update(view.x, view.z, -Math.cos(view.yaw), -Math.sin(view.yaw), sel.cab ? 560 : view.dist, budget); drawCars(tn, dt); life(ts, tn, dt); renderer.render(scene, cam); fun.photo || fun.tour ? O.g.clearRect(0, 0, W, H) : drawLabels(tn, dt); $('ndl').style.transform = `rotate(${-(view.yaw * 180 / Math.PI + 90) + 180}deg)`;
  if (ts - lastHud > 200) { lastHud = ts; voice.tick(tn); if (sel.cab) paintHud(); if (replay) paintTime(); if (sel.train && sel.train.p.stops[sel.train.nx] !== sel.shownNx) { sel.shownNx = sel.train.p.stops[sel.train.nx]; paintSheet(); } }
  if (ts - lastUi > (replay ? 400 : 1000) || !lastUi) { lastUi = ts; $('clock').firstChild.textContent = at(tn); $('ap').textContent = nyc(tn).secs < 43200 ? 'AM' : 'PM'; const age = Math.round(tn - net.liveAt), L = !!net.liveTrips, old = !replay && hosted && (!L || age > 90); $('stale').hidden = !old || sel.cab; if (old) $('stale').textContent = L ? 'Live data is ' + Math.round(age / 60) + (age < 90 * 1.34 ? ' minute' : ' minutes') + ' old. Trains may not be where they’re drawn.' : 'Live data is missing. Showing where the timetable says trains should be.'; $('st').className = replay ? 'past' : L ? age > 90 ? 'late' : 'live' : hosted ? 'late' : ''; $('stt').textContent = replay ? replay.src === 'recorded' ? loading() ? 'Loading replay' : 'Replay' : 'Timetable replay' : L ? W < 560 ? 'Live' : 'Live · ' + (age < 120 ? age + ' s' : Math.round(age / 60) + ' min') + ' ago' : hosted ? 'No live data' : 'Timetable'; { const k = Math.floor(tn / 3600); if (k !== shownHour) { shownHour = k; for (const p of net.places) p.show = net.serving(p, tn).now; } } $('cnt').textContent = loading() ? '' : net.trains.size + ' trains'; legend(); paintSheet(); if (sel.train && ts - sel.said > 9000) { sel.said = ts; $('says').textContent = says(net, sel.train, tn, { recorded: replay?.src === 'recorded' }); } if (!replay) trip.tick(ts); } if (hovPlace && ts - lastTip > 250) { lastTip = ts; const h = mouse && hit(mouse[0], mouse[1]); if (h?.place === hovPlace) paintTip(); else { hovPlace = null; $('tip').hidden = true; } }
}
async function load(name) {
  const r = await fetch('data/' + name + '.json'); if (!r.ok) throw Error(name); const rd = r.body.getReader(), parts = []; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); load.n = (load.n || 0) + value.length; $('msg').textContent = 'Loading the network, ' + (load.n / 1e6).toFixed(1) + ' MB'; } return JSON.parse(await new Blob(parts).text());
}
(async () => {
  try {
    const [d, city] = await Promise.all([load('net'), load('city')]); $('msg').textContent = 'Building the city'; await new Promise(r => setTimeout(r, 30)); net = new Net(d);
    renderer = new T.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
    scene = new T.Scene(); scene.background = new T.Color(); scene.fog = new T.Fog(0, 1, 2); cam = new T.PerspectiveCamera(38, 1, 1, 1e5); sun = new T.DirectionalLight(); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; hemi = new T.HemisphereLight(); scene.add(sun, sun.target, hemi);
    O.g = $('ov').getContext('2d'); world = new World(scene, city); world.platforms(net, consist); world.covers(net); makeCars(); size(); addEventListener('resize', size); controls($('gl')); shortcuts();
    trip = new TripUI({ net, sel, $, el, bullet, color, clock, at, search, locate, highlight, toast, pickTrain, pickPlace, lines: lineRow, hosted: () => hosted, replaying: () => !!replay, live: closeTime, saved: () => extras.saved(), clear: () => { closeFind(); if (sel.cab) cab(false); for (const id of SIDE) $(id).hidden = true; deselect(); $('sheet').hidden = true; if (sel.line) { sel.line = null; world.trace(null); } } });
    extras = new Extras({ net, sel, view, $, el, bullet, badge, toast, pickTrain, pickPlace, wholeLine, flyTo, cab, setDig, dug: () => digTo, trip: () => trip, replaying: () => replay, openTime: async (src, t) => { if (!replay) await openTime(); if (replay && src && replay.src !== src) source(src); if (replay) { replay.t = clamp(t, replay.min, replay.max); replay.moved = true; } } });
    signals = new Signals(net, scene); stops = new Stops(net, world, scene); voice = new Voice({ net, sel, $, lineName, toast }); sound = new Sound({ net });
    extras.on.voice = v => voice.set(v); extras.on.sound = v => sound.set(v); if (extras.set.voice) voice.on = true; if (extras.set.sound) addEventListener('pointerdown', () => sound.set(extras.set.sound), { once: true });
    town = new City(net, world, scene, city); fun = new Fun({ net, sel, view, $, el, bullet, badge, color, toast, clock, when, search, lines: lineRow, pickTrain, pickPlace, flyTo, get bunch() { return bunch; }, draw: () => renderer.render(scene, cam), clear: () => { closeFind(); trip.end(); if (sel.cab) cab(false); for (const id of SIDE) $(id).hidden = true; $('guide').hidden = true; if (!fun?.photo) { deselect(); if (sel.line) { sel.line = null; world.trace(null); } } $('sheet').hidden = true; } });
    fun.still = still; Object.assign(extras.acts, { photo: () => fun.setPhoto(true), tour: () => fun.setTour(true), race: () => { closeTime(); fun.openRace(); } }); extras.on.weather = extras.on.holiday = useWeather; extras.on.simple = v => { simple(v); };
    const on = (id, f) => $(id).onclick = f; on('open', openFind); on('tripb', () => trip.shown ? trip.close() : trip.open()); $('q').oninput = results; $('q').onkeydown = e => { if (e.key === 'Enter') $('res').querySelector('button')?.click(); }; on('near', nearMe); on('back', back); on('ride', ride); on('cab', () => cab(true)); on('hx', () => cab(false)); on('more', () => { sel.all = !sel.all; paintSheet(true); }); on('follow', () => { sel.follow = true; flyTo({}, 900); paintSheet(); });
    on('line', () => { const t = sel.train; if (sel.line) { sel.line = null; world.trace(null); pickTrain(t); } else { sel.fromLine = true; wholeLine(base(t.route), t.shape); } }); on('north', () => { if (sel.ride) { sel.ride = false; paintSheet(); } flyTo({ yaw: Math.PI / 2 }, 700); });
    on('city', () => { closeFind(); if (sel.cab) cab(false); deselect(); sel.line = null; world.trace(null); $('sheet').hidden = true; flyTo({ x: -2600, z: -1500, dist: W < 720 ? 15000 : 11000, pitch: .78, yaw: Math.PI / 2 + .5 }, 2000); }); on('inf', () => toggle('info')); on('bell', () => toggle('alerts')); on('moreb', () => toggle('menu')); on('mx', () => $('menu').hidden = true); on('ix', () => $('info').hidden = true); on('ax', () => $('alerts').hidden = true);
    on('dig', () => setDig(!digTo)); on('tm', () => replay ? closeTime() : openTime()); on('tx', closeTime); on('play', playPause); on('sp', () => { replay.speed = SPEEDS[(SPEEDS.indexOf(replay.speed) + 1) % SPEEDS.length]; paintTime(); }); on('rec', () => source('recorded')); on('sch', () => source('timetable')); $('ts').oninput = () => { replay.t = +$('ts').value; replay.moved = true; paintTime(); };
    $('lines').replaceChildren(...lineOrder.filter(r => net.byRoute[r]).map(r => { const b = el('button', SHUTTLE[r] ? 'wide' : ''); b.append(bullet(r)); if (SHUTTLE[r]) b.append(SHUTTLE[r]); b.dataset.r = r; b.title = lineName(r); b.setAttribute('aria-label', lineName(r)); b.onclick = () => { closeFind(); deselect(); wholeLine(r); }; return b; }));
    document.fonts?.ready.then(() => { sprites.clear(); for (const p of net.places) p.tw = 0; }); window.APP = { T, toast, get fun() { return fun; }, get town() { return town; }, set weather(w) { wx = { at: now(), temp: 30, name: 'Test', rain: 0, snow: 0, fog: 0, cloud: 0, wind: 8, from: 300, ...w }; useWeather(); }, get life() { return { signals, stops, sound, voice }; }, get extras() { return extras; }, get trip() { return trip; }, highlight, U, cam, scene, hits, get veil() { return veil; }, net, world, view, sel, step, size, pickTrain, pickPlace, wholeLine, flyTo, cab, setDig, openTime, closeTime, get replay() { return replay; }, set fakeAlerts(a) { alerts = a; hosted = true; useAlerts(); }, alertTrack, paintAlerts, paintSheet, paintHud, bullet, renderer }; lastRef = lastUi = 0; useWeather(); if (extras.set.simple) simple(true); await poll(); $('app').hidden = false; const linked = location.hash.includes('='); if (linked) started = true; requestAnimationFrame(frame); $('load').remove(); if (linked) { net.trains.size || net.refresh(now()); view.dist = 9000; await extras.openLink(); } else extras.welcome();
  } catch (e) { console.error(e); $('msg').textContent = /webgl|context/i.test(e.message) ? 'This browser can’t draw 3D graphics. Turn on hardware acceleration, or try another browser.' : 'The map didn’t load. Reload the page to try again.'; }
})();
