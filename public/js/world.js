// The city: ground, streets, track beds, viaducts and buildings.
import * as T from './three.min.js';
import { decodeTrack, level, DEEP } from './net.js';

export const LOOK = {
  day: { sky: 0xd3d2ce, water: 0x6d8b9b, land: 0xa9a299, near: 0x9d978f, park: 0x8b9875, street: 0xe6e2dc, bed: 0x484d54, line: 0xffffff, wall: 0xd6c8b4, roof: 0xaaa298, steel: 0xc6b89e, sun: 0xfff1dc, sunI: 3.0, hemiA: 0xe4ebf3, hemiB: 0xa89d92, hemiI: 2.15, night: 0 },
  dusk: { sky: 0xdcbba6, water: 0x647690, land: 0x968d8b, near: 0x888084, park: 0x768069, street: 0xcfc3bc, bed: 0x3f434c, line: 0xfff6ee, wall: 0xcab5a3, roof: 0x978d8b, steel: 0xb9a698, sun: 0xffc091, sunI: 2.3, hemiA: 0xc9b6cf, hemiB: 0x80706f, hemiI: 1.9, night: 0 },
  under: { sky: 0x0c0e13, water: 0x0e1620, land: 0x12151b, near: 0x101319, park: 0x121a16, street: 0x9aa4b5, bed: 0x66707f, line: 0xe8edf5, wall: 0x8f98a8, roof: 0x8f98a8, steel: 0x7d8492, sun: 0xffffff, sunI: 1.2, hemiA: 0xdfe7f5, hemiB: 0x8d8f98, hemiI: 2.6, night: 0 },
  night: { sky: 0x131a26, water: 0x2b5073, land: 0x3a3e48, near: 0x2c323d, park: 0x35573f, street: 0x7d8696, bed: 0x20242b, line: 0x99a3b3, wall: 0x565761, roof: 0x40434c, steel: 0x595a60, sun: 0xa9bfea, sunI: 1.5, hemiA: 0x7f92b8, hemiB: 0x2c2a30, hemiI: 2.1, night: 1 }
};
const PAL = {}; for (const k in LOOK) { PAL[k] = {}; for (const n in LOOK[k]) if (!/I$|night/.test(n)) PAL[k][n] = new T.Color(LOOK[k][n]); }
export const widen = d => Math.min(5, Math.max(1, d / 900)); // tracks and trains swell with distance so they stay visible
export const U = { night: { value: 0 }, under: { value: 0 }, veil: { value: 0 }, wall: { value: new T.Color() }, roof: { value: new T.Color() }, sky: { value: new T.Color() }, time: { value: 0 }, wet: { value: 0 }, white: { value: 0 }, eye: { value: new T.Vector3() }, aim: { value: new T.Vector4() } }; // aim.w = how wide a sightline to keep clear
const ground = (order) => m => { m.renderOrder = order - 20; m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; return m; };

const LEVEL = `uniform float uUnder; float lv(float y){ return y<0.?mix(min(0.,y+14.),y*${DEEP.toFixed(2)},uUnder):y; }`; // same rule as level() in net.js
// flat ribbon whose half-width can grow with camera distance (in the shader)
function ribbon(tracks) {
  let n = 0, q = 0; for (const t of tracks) { n += t.x.length * 2; q += (t.x.length - 1) * 6; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), off = new Float32Array(n * 3), lat = new Float32Array(n * 2), idx = new Uint32Array(q); let v = 0, f = 0;
  for (const t of tracks) {
    let along = 0; const m = t.x.length;
    for (let i = 0; i < m; i++) {
      const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1); let dx = t.x[b] - t.x[a], dz = t.z[b] - t.z[a]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i) along += Math.hypot(t.x[i] - t.x[i - 1], t.z[i] - t.z[i - 1]);
      for (const s of [-1, 1]) {
        pos.set([t.x[i], t.y ? t.y[i] : 0, t.z[i]], v * 3); nor[v * 3 + 1] = 1; off.set([-dz * s, dx * s, t.w[i] ?? t.w], v * 3); lat.set([s, along], v * 2); v++;
      }
      if (i) { const k = v - 4; idx.set([k, k + 1, k + 2, k + 1, k + 3, k + 2], f); f += 6; }
    }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('off', new T.BufferAttribute(off, 3)); g.setAttribute('lat', new T.BufferAttribute(lat, 2)); g.setIndex(new T.BufferAttribute(idx, 1)); return g;
}
const slice = (t, a, b) => ({ x: t.x.slice(a, b), y: t.y.slice(a, b), z: t.z.slice(a, b), w: t.w.slice(a, b) });

function ribbonMat(o, { grow = '1.', extra = 0, rails = false, edge = false, drop = 0, rim = 0 } = {}) {
  const m = new T.MeshLambertMaterial({ side: T.DoubleSide, ...o });
  m.onBeforeCompile = s => {
    s.uniforms.uUnder = U.under; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + LEVEL + '\nvarying float vD; attribute vec3 off; attribute vec2 lat; varying vec3 vR; varying float vG;')
      .replace('#include <begin_vertex>', `vec3 transformed=position; vD=position.y; transformed.y=lv(position.y)-float(${drop}); float gd=distance(cameraPosition,transformed); float gf=${grow}; float hw=off.z*gf+float(${extra})*max(1.,gd/450.); transformed.xz+=off.xy*hw; vR=vec3(lat.x*off.z,lat.y,off.z); vG=gf;`);
    s.uniforms.uVeil = U.veil; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR; varying float vG; varying float vD; uniform float uVeil; uniform float uUnder;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      if(vD<-5.&&uUnder>.5&&uVeil<.5) discard; ${rim ? `if(abs(vR.x)<vR.z-float(${rim})) discard;` : ''} // tunnels stay out of sight from a driver's seat above ground
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.15,.42),uVeil*.62*clamp((-vD-14.)/9.,0.,1.));
      ${rails ? `{ float px=fwidth(vR.x), a=abs(vR.x); float ln=vR.z>6.?min(abs(a-2.2),abs(a-6.2)):abs(a-2.2);
        float near=1.-smoothstep(.05,.3,px);
        float tie=step(ln,1.25)*step(.55,fract(vR.y/.85)); float rail=smoothstep(.12+px,.04,abs(ln-.75));
        diffuseColor.rgb*=1.-.28*tie*near; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.9+.05,rail*near*.75);
        ${edge ? 'diffuseColor.rgb=mix(diffuseColor.rgb,EDGE,smoothstep(vR.z-.3-px*1.6,vR.z-.25-px*.6,a));' : ''} }` : ''}`.replace('EDGE', 'uEdge'));
    if (edge) { s.uniforms.uEdge = m.userData.edge; s.fragmentShader = 'uniform vec3 uEdge;\n' + s.fragmentShader; }
  };
  m.customProgramCacheKey = () => 'r' + grow + extra + rails + edge + drop + rim; m.userData.edge = { value: new T.Color(1, 1, 1) }; return m;
}
const GROW = 'clamp(gd/900.,1.,5.)';

function flat(polys, mat, order) {
  const g = new T.ShapeGeometry(polys.map(p => { const ring = r => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new T.Vector2(r[i], -r[i + 1])); return o; }; const s = new T.Shape(ring(p[0])); s.holes = p.slice(1).map(r => new T.Path(ring(r))); return s; }));
  const m = new T.Mesh(g, mat); g.rotateX(-Math.PI / 2); return ground(order)(m);
}
// ripples that catch the sky, and at night broken-up city light
const SEA = `{ vec3 p3=vec3(vG.x,0.,vG.y), e=normalize(p3-cameraPosition); float k=1.-smoothstep(900.,5200.,distance(cameraPosition,p3)), t=uTime*.8; vec2 q=vG*.045;
 vec2 g=vec2(cos(q.x*1.7+t)+cos(q.x*.9-q.y*1.3+t*1.4)*.8+cos((q.x+q.y)*3.1-t*2.)*.4, cos(q.y*1.9-t*1.1)+cos(q.y*1.1+q.x*.7+t)*.8+cos((q.x-q.y)*2.7+t*1.7)*.4)*.045*k;
 vec3 nn=normalize(vec3(g.x,1.,g.y)), rr=reflect(e,nn); float fr=.05+.95*pow(1.-max(0.,dot(-e,nn)),4.); outgoingLight=mix(outgoingLight,uSky*(1.05+.4*rr.y),clamp(fr,0.,.6));
 vec2 h=floor(vG/vec2(22.,22.)); float sp=step(.9,fract(sin(dot(h,vec2(12.9,78.2)))*43758.5)); outgoingLight+=vec3(1.,.8,.5)*uN*sp*k*fr*(.5+.5*sin(uTime*2.+h.x*3.+h.y))*.5; }`;
const CH = 400;
const rnd = s => () => (s = Math.imul(s ^ s >>> 15, 1 | s), s ^= s + Math.imul(s ^ s >>> 7, 61 | s), ((s ^ s >>> 14) >>> 0) / 4294967296);

export class World {
  constructor(scene, city) {
    this.scene = scene; const fl = (c, a = 23000, b = 34000, pale = 0, sea = false) => { const m = new T.MeshLambertMaterial({ color: c, depthTest: false, depthWrite: false }); m.onBeforeCompile = s => { s.uniforms.uSky = U.sky; s.uniforms.uTime = U.time; s.uniforms.uN = U.night; s.uniforms.uWhite = U.white; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vG=position.xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform vec3 uSky; uniform float uTime; uniform float uN; uniform float uWhite;').replace('#include <opaque_fragment>', `${sea ? SEA : 'outgoingLight=mix(outgoingLight,vec3(.80,.84,.90)*(1.-.75*uN),uWhite*.45);'}\noutgoingLight=mix(outgoingLight,uSky,max(float(${pale}),smoothstep(float(${a}),float(${b}),length(vG*vec2(1.,.95)-vec2(-1500.,1500.)))));\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'flat' + a + pale + sea; return m; }; // the map melts into the haze before its data runs out
    const M = this.M = { water: fl(0, 17000, 27000, 0, true), land: fl(0), near: fl(0, 11000, 19000, .35), park: fl(0) };
    const w = new T.PlaneGeometry(240000, 240000); w.rotateX(-Math.PI / 2); const sea = ground(1)(new T.Mesh(w, M.water)), shore = flat(city.near, M.near, 2); sea.receiveShadow = shore.receiveShadow = false;
    scene.add(sea, shore, flat(city.land, M.land, 3), flat(city.parks, M.park, 4));
    const streets = city.streets.map(s => { const n = s.length / 2, x = new Float32Array(n), z = new Float32Array(n); let a = 0, b = 0; for (let i = 0; i < n; i++) { x[i] = a += s[2 * i]; z[i] = b += s[2 * i + 1]; } return { x, z, w: 8 }; });
    M.street = ribbonMat({ depthTest: false, depthWrite: false }, { grow: 'clamp(gd/1800.,1.,3.)' });
    scene.add(ground(5)(new T.Mesh(ribbon(streets), M.street)));
    // track beds: at street level where the line runs below ground, on a deck where it is raised
    const low = [], high = [];
    for (const e of city.bed) {
      const t = decodeTrack(e), n = t.x.length; let a = 0; const up = i => t.y[i] > .5;
      for (let i = 1; i <= n; i++) if (i === n || up(i) !== up(a)) { const s = slice(t, up(a) ? Math.max(0, a - 1) : a, Math.min(n, up(a) ? i + 1 : i + 1)); if (s.x.length > 1) (up(a) ? high : low).push(s); a = i; }
    }
    M.line = ribbonMat({ depthTest: false, depthWrite: false }, { grow: GROW, extra: .35, drop: .15 }); M.bed = ribbonMat({ depthTest: false, depthWrite: false }, { grow: GROW, rails: true });
    const lg = ribbon(low); scene.add(ground(6)(new T.Mesh(lg, M.line)), ground(7)(new T.Mesh(lg, M.bed)));
    this.low = low; const cp = [], cn = [], ct = [], ci = []; // walls beside sunken track: seen where a line dips under another, and all along the tunnels in the underground view
    for (const t of low) for (let i = 1; i < t.x.length; i++) { if (t.y[i] > -1 && t.y[i - 1] > -1) continue; const dx = t.x[i] - t.x[i - 1], dz = t.z[i] - t.z[i - 1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; for (const s of [-1, 1]) { const k = cp.length / 3; for (const j of [i - 1, i]) for (const h of [0, 1]) { cp.push(t.x[j] + nx * s * t.w[j], t.y[j], t.z[j] + nz * s * t.w[j]); cn.push(-nx * s, .2, -nz * s); ct.push(h); } s < 0 ? ci.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) : ci.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
    { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(cp), 3)); g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(cn), 3)); g.setAttribute('top', new T.BufferAttribute(Float32Array.from(ct), 1)); g.setIndex(ci);
      M.curb = new T.MeshLambertMaterial(); M.curb.onBeforeCompile = s => { s.uniforms.uUnder = U.under; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float top; ' + LEVEL).replace('#include <begin_vertex>', 'float by=lv(position.y); vec3 transformed=vec3(position.x,by+top*mix(-min(0.,by),2.6,uUnder),position.z);'); }; this.curb = new T.Mesh(g, M.curb); this.curb.frustumCulled = false; scene.add(this.curb); }
    // Raised track is split into tiles so that only the part in view is drawn
    M.deck = ribbonMat({}, { grow: GROW, rails: true, edge: true }); M.steel = new T.MeshLambertMaterial({ side: T.DoubleSide });
    const TILE = 1500, tiles = new Map(), tile = (x, z) => { const k = Math.floor(x / TILE) + ',' + Math.floor(z / TILE); return tiles.get(k) || tiles.set(k, { deck: [], sp: [], sn: [], si: [], bents: [] }).get(k); };
    for (const t of high) {
      for (let a = 0, i = 1; i < t.x.length; i++) if (i === t.x.length - 1 || tile(t.x[i], t.z[i]) !== tile(t.x[a], t.z[a])) { tile(t.x[a], t.z[a]).deck.push(slice(t, a, i + 1)); a = i; }
      let acc = 9;
      for (let i = 1; i < t.x.length; i++) {
        const dx = t.x[i] - t.x[i - 1], dz = t.z[i] - t.z[i - 1], l = Math.hypot(dx, dz); if (l < .01) continue; const ux = dx / l, uz = dz / l, { sp, sn, si, bents } = tile(t.x[i], t.z[i]);
        for (const s of [-1, 1]) { const k = sp.length / 3; for (const j of [i - 1, i]) { const w = t.w[j]; for (const d of [0.02, Math.min(1.7, t.y[j])]) { sp.push(t.x[j] - uz * s * w, t.y[j] - d, t.z[j] + ux * s * w); sn.push(-uz * s, 0, ux * s); } } si.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        for (acc += l; acc > 18; acc -= 18) { const u = 1 - (acc - 18) / l, y = t.y[i - 1] + (t.y[i] - t.y[i - 1]) * u; if (y > 3 && u >= 0) bents.push([t.x[i - 1] + dx * u, t.z[i - 1] + dz * u, y, Math.atan2(-uz, ux), t.w[i]]); }
      }
    }
    const leg = new T.BoxGeometry(.9, 1, .9).translate(0, .5, 0), beam = new T.BoxGeometry(.9, 1, 1), m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0); this.bents = [];
    const put = (g, m) => { const o = new T.Mesh(g, m); g.computeBoundingSphere(); g.boundingSphere.radius += 60; o.castShadow = o.receiveShadow = true; scene.add(o); };
    for (const t of tiles.values()) {
      if (t.deck.length) put(ribbon(t.deck), M.deck);
      if (t.si.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(t.sp), 3)); g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(t.sn), 3)); g.setIndex(t.si); put(g, M.steel); }
      if (!t.bents.length) continue; const L = new T.InstancedMesh(leg, M.steel, t.bents.length * 2), B = new T.InstancedMesh(beam, M.steel, t.bents.length);
      t.bents.forEach(([x, z, y, a, w], i) => { q.setFromAxisAngle(up, a); const sx = Math.sin(a), cz = Math.cos(a); for (const s of [0, 1]) { const o = (s ? 1 : -1) * (w - 1.4); L.setMatrixAt(i * 2 + s, m4.compose(new T.Vector3(x + sx * o, 0, z + cz * o), q, new T.Vector3(1, y - 1.5, 1))); } B.setMatrixAt(i, m4.compose(new T.Vector3(x, y - 2.1, z), q, new T.Vector3(1, 1, w * 2))); });
      for (const m of [L, B]) { m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; scene.add(m); this.bents.push(m); }
    }
    // index of streets and tracks, so buildings keep clear of them
    this.idx = new Map(); const add = (t, w) => { for (let i = 1; i < t.x.length; i++) { const s = [t.x[i - 1], t.z[i - 1], t.x[i], t.z[i], w], n = Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / 50) || 1, seen = new Set(); for (let k = 0; k <= n; k++) { const key = this.key(s[0] + (s[2] - s[0]) * k / n, s[1] + (s[3] - s[1]) * k / n); if (!seen.has(key)) { seen.add(key); this.idx.get(key)?.push(s) ?? this.idx.set(key, [s]); } } } };
    streets.forEach(t => add(t, 9)); low.concat(high).forEach(t => add(t, 13));
    this.mask(city); this.wallMat(); this.real(city.buildings);
    this.chunks = new Map(); this.queue = [];
  }
  key(x, z) { return Math.floor(x / 100) * 10007 + Math.floor(z / 100); }
  mask(city) {
    const S = this.S = { x: -26000, z: -21500, r: 20, n: 2600 }, c = document.createElement('canvas'); c.width = c.height = S.n; const g = c.getContext('2d', { willReadFrequently: true });
    const draw = (P, col) => { g.fillStyle = col; for (const p of P) { g.beginPath(); for (const r of p) for (let i = 0; i < r.length; i += 2) g[i ? 'lineTo' : 'moveTo']((r[i] - S.x) / S.r, (r[i + 1] - S.z) / S.r); g.fill('evenodd'); } };
    draw(city.land, '#f00'); draw(city.parks, '#000'); const d = g.getImageData(0, 0, S.n, S.n).data; this.land = new Uint8Array(S.n * S.n); for (let i = 0; i < this.land.length; i++) this.land[i] = d[i * 4] > 200 ? 1 : 0;
  }
  dry(x, z) { const S = this.S, i = Math.floor((x - S.x) / S.r), j = Math.floor((z - S.z) / S.r); return i >= 0 && j >= 0 && i < S.n && j < S.n && this.land[j * S.n + i]; }
  wallMat() {
    const m = this.M.wall = new T.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = s => {
      s.uniforms.uN = U.night; s.uniforms.uUnder = U.veil; s.uniforms.uWall = U.wall; s.uniforms.uRoof = U.roof; s.uniforms.uEye = U.eye; s.uniforms.uAim = U.aim; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uEye; uniform vec4 uAim; uniform float uUnder; varying vec3 vW; varying float vUp; varying vec3 vTag;').replace('#include <begin_vertex>', `#include <begin_vertex>
 vTag=vec3(color.rg,1.); transformed.y*=1.-.97*uUnder;
#ifdef USE_INSTANCING_COLOR
 vTag.z=instanceColor.r;
#endif
#ifdef USE_INSTANCING
 if(uAim.w>0.){ vec2 b=instanceMatrix[3].xz, d=uAim.xz-uEye.xz; float u=clamp(dot(b-uEye.xz,d)/dot(d,d),-.1,1.); float r=distance(b,uEye.xz+d*u); transformed.y*=mix(.12,1.,smoothstep(uAim.w,uAim.w*1.7,r)); }
#endif`).replace('#include <project_vertex>', '#include <project_vertex>\n vec4 wp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\n wp=instanceMatrix*wp;\n#endif\n vW=(modelMatrix*wp).xyz; vUp=normal.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uN; uniform vec3 uEye; uniform vec4 uAim; uniform float uUnder; uniform vec3 uWall; uniform vec3 uRoof; varying vec3 vW; varying float vUp; varying vec3 vTag;').replace('#include <color_fragment>', 'diffuseColor.rgb=mix(uWall,uRoof,step(.5,vTag.x))*vTag.y*vTag.z; diffuseColor.a=mix(1.,.05,uUnder);').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if(uAim.w>0.&&vW.y>4.){ vec3 d=uAim.xyz-uEye; float u=dot(vW-uEye,d)/dot(d,d); if(u<.97&&distance(vW,uEye+d*u)<uAim.w*.8) discard; }').replace('#include <opaque_fragment>', `if(uN>.02&&uUnder<.5&&vUp<.5){ vec2 c=vec2((vW.x+vW.z)*.36,vW.y/3.4); vec2 f=fract(c); float h=fract(sin(dot(floor(c),vec2(12.99,78.23)))*43758.5); float px=max(fwidth(c.x),fwidth(c.y)); float on=step(.72,h)*step(.2,f.x)*step(f.x,.75)*step(.25,f.y)*step(f.y,.75); outgoingLight+=vec3(1.,.78,.46)*mix(on,.07,smoothstep(.3,1.,px))*.62*uN; }\n#include <opaque_fragment>`);
    };
    const g = this.box = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0), n = g.attributes.normal, p = g.attributes.position, c = new Float32Array(n.count * 3); 
    for (let i = 0; i < n.count; i++) { c[i * 3] = n.getY(i) > .5 ? 1 : 0; c[i * 3 + 1] = n.getY(i) < .5 && p.getY(i) < .1 ? .78 : 1; } // red: is it roof, green: shade
    g.setAttribute('color', new T.BufferAttribute(c, 3));
  }
  real(B) { // surveyed Lower Manhattan footprints and heights
    const pos = [], nor = [], tag = [], ix = []; this.boxes = new Map();
    for (const b of B) {
      const h = b[0], P = []; let x = 0, z = 0; for (let i = 1; i < b.length; i += 2) { x += b[i]; z += b[i + 1]; P.push(new T.Vector2(x / 2, z / 2)); }
      if (T.ShapeUtils.area(P) < 0) P.reverse(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      P.forEach((a, i) => { const c = P[(i + 1) % P.length], l = a.distanceTo(c) || 1, nx = (c.y - a.y) / l, nz = -(c.x - a.x) / l, k = pos.length / 3; pos.push(a.x, 0, a.y, c.x, 0, c.y, a.x, h, a.y, c.x, h, c.y); for (let q = 0; q < 4; q++) nor.push(nx, 0, nz); tag.push(.2, .2, 0, 0); ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); x0 = Math.min(x0, a.x); x1 = Math.max(x1, a.x); z0 = Math.min(z0, a.y); z1 = Math.max(z1, a.y); });
      const k = pos.length / 3; for (const a of P) { pos.push(a.x, h, a.y); nor.push(0, 1, 0); tag.push(1); } for (const f of T.ShapeUtils.triangulateShape(P, [])) ix.push(k + f[0], k + f[2], k + f[1]);
      for (let i = Math.floor(x0 / 50); i <= x1 / 50; i++) for (let j = Math.floor(z0 / 50); j <= z1 / 50; j++) { const q = i * 10007 + j; (this.boxes.get(q) || this.boxes.set(q, []).get(q)).push([x0, z0, x1, z1]); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(nor), 3)); g.setAttribute('color', new T.BufferAttribute(Float32Array.from(tag.flatMap(t => [t === 1 ? 1 : 0, t > .1 && t < .5 ? .78 : 1, 0])), 3)); g.setIndex(ix);
    this.M.realM = this.M.wall; const m = this.realMesh = new T.Mesh(g, this.M.wall); m.castShadow = m.receiveShadow = true; this.scene.add(m);
  }
  // blend the palettes by weight, e.g. {dusk: .4, night: .6}
  tint(mix) {
    const C = this.mixC ||= {}, one = (n, key) => { const c = C[n] ||= new T.Color(); let r = 0, g = 0, b = 0; for (const k in mix) if (mix[k] > 0) { const q = PAL[k][key || n], w = mix[k]; r += q.r * w; g += q.g * w; b += q.b * w; } return c.setRGB(r, g, b, T.LinearSRGBColorSpace); }, M = this.M;
    for (const n of ['water', 'land', 'near', 'park', 'street', 'line', 'bed', 'steel']) M[n].color.copy(one(n)); M.deck.color.copy(C.bed); M.lid?.color.copy(C.bed); M.deck.userData.edge.value.copy(C.line); M.curb.color.copy(C.bed).multiplyScalar(1.25); if (M.plat) M.plat.color.copy(C.steel).lerp(C.line, .35); U.wall.value.copy(one('wall')); U.roof.value.copy(one('roof')); if (this.snow) U.roof.value.lerp(this.white ||= new T.Color(.82, .86, .92), this.snow * .6 * (1 - .7 * (mix.night || 0))); U.white.value = this.snow || 0;
    const num = n => { let v = 0; for (const k in mix) v += LOOK[k][n] * mix[k]; return v; }; U.night.value = num('night');
    U.sky.value.copy(one('sky')); return { sky: one('sky'), sun: one('sun'), hemiA: one('hemiA'), hemiB: one('hemiB'), sunI: num('sunI'), hemiI: num('hemiI'), night: U.night.value };
  }
  // height: how far tunnels sit below the street. veil: how much streets and buildings fade
  dig(height, veil) {
    U.under.value = height; if (veil === this.dug) return; this.dug = U.veil.value = veil; const on = veil > .001, M = this.M;
    if (M.wall.transparent !== on) { for (const m of [M.wall, M.street]) { m.transparent = on; m.depthWrite = !on && m === M.wall; m.needsUpdate = true; } M.street.depthTest = on; for (const m of [M.bed, M.line]) m.depthTest = m.depthWrite = on; }
    M.street.opacity = 1 - .93 * veil; if (this.shafts) { this.shafts.visible = on; this.shafts.scale.y = Math.max(.001, veil); }
  }
  // where one line passes over another at street level, a solid piece of track hides the line beneath
  covers(net) {
    const parts = []; for (const [i, d, half] of net.d.lids || []) { const s = net.shape(i), x = [], y = [], z = [], w = [], at = { k: 0 }; for (let q = -half; q <= half; q += 6) { net.at(s, d + q, at); x.push(at.x); z.push(at.z); y.push(at.raw); w.push(at.w + 2.75); } parts.push({ x, y, z, w }); }
    this.M.lid = ribbonMat({}, { grow: GROW, rails: true, edge: true, drop: -.05 }); this.M.lid.userData.edge = this.M.deck.userData.edge; const m = new T.Mesh(ribbon(parts), this.M.lid); m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m);
  }
  // tunnel interior for the driver's view: walls, roof, columns, lamps. Built on first use
  tunnels() {
    if (this.tubes) return; this.tubes = new T.Group(); this.scene.add(this.tubes); const TILE = 900, tiles = new Map(), tile = (x, z) => { const k = Math.floor(x / TILE) + ',' + Math.floor(z / TILE); return tiles.get(k) || tiles.set(k, { p: [], c: [], i: [], posts: [], lamps: [] }).get(k); };
    const cell = (x, z) => Math.floor(x / 40) * 10007 + Math.floor(z / 40), segs = new Map(), stops = new Map(); for (const r of this.rows || []) if (r[1] < -2) { const k = cell(r[0], r[2]); (stops.get(k) || stops.set(k, []).get(k)).push(r); }
    this.low.forEach((t, n) => { for (let i = 1; i < t.x.length; i++) { if (t.y[i] > -2) continue; const s = [t.x[i - 1], t.z[i - 1], t.x[i], t.z[i], t.w[i], t.y[i], n], m = Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / 20) || 1, seen = new Set(); for (let j = 0; j <= m; j++) { const k = cell(s[0] + (s[2] - s[0]) * j / m, s[1] + (s[3] - s[1]) * j / m); if (!seen.has(k)) { seen.add(k); (segs.get(k) || segs.set(k, []).get(k)).push(s); } } } });
    const around = (map, x, z, f) => { for (let a = -40; a < 41; a += 40) for (let b = -40; b < 41; b += 40) for (const s of map.get(cell(x + a, z + b)) || []) if (f(s)) return true; return false; };
    const inTrack = (x, z, y, n, pad) => around(segs, x, z, s => { if (s[6] === n || Math.abs(s[5] - y) > 3.5) return false; const dx = s[2] - s[0], dz = s[3] - s[1], u = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - s[0] - dx * u, z - s[1] - dz * u) < s[4] + pad; });
    const atStop = (x, z, y) => around(stops, x, z, r => Math.abs(r[1] - y) < 5 && Math.hypot(r[0] - x, r[2] - z) < 13.5), H = 5.1;
    this.low.forEach((t, n) => {
      let along = 0, post = 0, lamp = 0;
      for (let i = 1; i < t.x.length; i++) {
        const X = t.x[i] - t.x[i - 1], Z = t.z[i] - t.z[i - 1], L = Math.hypot(X, Z); if (L < .05) continue; if (t.y[i] > -2.5 || t.y[i - 1] > -2.5) { along += L; continue; } const m = Math.ceil(L / 12), ux = X / L, uz = Z / L;
        for (let j = 0; j < m; j++) {
          const f0 = j / m, f1 = (j + 1) / m, x0 = t.x[i - 1] + X * f0, z0 = t.z[i - 1] + Z * f0, x1 = t.x[i - 1] + X * f1, z1 = t.z[i - 1] + Z * f1, r0 = t.y[i - 1] + (t.y[i] - t.y[i - 1]) * f0, r1 = t.y[i - 1] + (t.y[i] - t.y[i - 1]) * f1, y0 = r0 * DEEP - .1, y1 = r1 * DEEP - .1, w = t.w[i - 1] + (t.w[i] - t.w[i - 1]) * f1, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (r0 + r1) / 2, q = tile(mx, mz), stop = atStop(mx - uz * (w + 2), mz + ux * (w + 2), my) || atStop(mx + uz * (w + 2), mz - ux * (w + 2), my), out = w + (stop ? 4 : .35), a0 = along + L * f0, a1 = along + L * f1, s = stop ? 1 : 0;
          const face = (P, C) => { const k = q.p.length / 3; for (const v of P) q.p.push(...v); for (const v of C) q.c.push(...v); q.i.push(k, k + 1, k + 2, k, k + 2, k + 3); };
          for (const e of [-1, 1]) { const ox = -uz * e * out, oz = ux * e * out; if (inTrack(mx + ox * .97, mz + oz * .97, my, n, e ? .2 : 0)) continue; const A = [x0 + ox, y0, z0 + oz], B = [x1 + ox, y1, z1 + oz], C = [x1 + ox, y1 + H, z1 + oz], D = [x0 + ox, y0 + H, z0 + oz]; e > 0 ? face([B, A, D, C], [[a1, 0, s], [a0, 0, s], [a0, 1, s], [a1, 1, s]]) : face([A, B, C, D], [[a0, 0, s], [a1, 0, s], [a1, 1, s], [a0, 1, s]]); }
          face([[x0 - uz * out, y0 + H, z0 + ux * out], [x0 + uz * out, y0 + H, z0 - ux * out], [x1 + uz * out, y1 + H, z1 - ux * out], [x1 - uz * out, y1 + H, z1 + ux * out]], [[a0, 2, s], [a0, 2, s], [a1, 2, s], [a1, 2, s]]);
          const step = L / m, yaw = Math.atan2(-uz, ux);
          for (post += step; post > 7; post -= 7) for (const o of w > 7 ? [-4.2, 0, 4.2] : [0]) { const px = mx - uz * o, pz = mz + ux * o; if (!inTrack(px, pz, my, n, -.6)) q.posts.push([px, (y0 + y1) / 2, pz, yaw]); }
          for (lamp += step; lamp > (stop ? 12 : 20); lamp -= stop ? 12 : 20) for (const e of [-1, 1]) { const o = e * (stop ? w + 1.8 : out - .12); if (!inTrack(mx - uz * o, mz + ux * o, my, n, .2)) q.lamps.push([mx - uz * o, (y0 + y1) / 2 + (stop ? H - .15 : 3.3), mz + ux * o, yaw, stop ? 5 : 1.1]); }
        }
        along += L;
      }
    });
    const wall = new T.MeshBasicMaterial({ color: 0xffffff }); wall.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tc; varying vec3 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vC=tc;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <color_fragment>', `float gap=vC.z>.5?12.:20.; float d=(fract(vC.x/gap)-.5)*gap; float h=vC.y>1.5?1.:abs(vC.y-.65)*4.; float lit=exp(-d*d/22.)*exp(-h*h*.35);
        vec3 c=vec3(.20,.21,.22)+.02*step(.5,fract(vC.x/3.)); vec3 tile=vec3(.80,.82,.80); tile*=1.-.10*step(.93,fract(vC.x*1.2)); tile=mix(tile,vec3(.16,.34,.55),step(.6,vC.y)*step(vC.y,.72));
        diffuseColor.rgb=vC.z>.5?(vC.y>1.5?vec3(.42,.43,.44):tile)*(.62+.4*exp(-d*d/40.)):c*(.30+2.2*lit);`); };
    const steel = new T.MeshBasicMaterial({ color: 0x343a40 }), light = new T.MeshBasicMaterial({ color: 0xfff3d2 }), pb = new T.BoxGeometry(.26, 5.1, .26).translate(0, 2.55, 0), lb = new T.BoxGeometry(1, .22, .16), m4 = new T.Matrix4(), q4 = new T.Quaternion(), up = new T.Vector3(0, 1, 0), P = new T.Vector3(), S = new T.Vector3();
    for (const q of tiles.values()) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(q.p), 3)); g.setAttribute('tc', new T.BufferAttribute(Float32Array.from(q.c), 3)); g.setIndex(q.i); if (q.i.length) this.tubes.add(new T.Mesh(g, wall));
      for (const [l, b, mat, long] of [[q.posts, pb, steel, 0], [q.lamps, lb, light, 1]]) { if (!l.length) continue; const m = new T.InstancedMesh(b, mat, l.length); l.forEach((r, i) => m.setMatrixAt(i, m4.compose(P.set(r[0], r[1], r[2]), q4.setFromAxisAngle(up, r[3]), S.set(long ? r[4] : 1, 1, 1)))); m.computeBoundingSphere(); this.tubes.add(m); }
    }
  }
  // station platforms, plus a post from each underground station up to the street
  platforms(net, consist) {
    const at = {}, box = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0), rows = [], posts = [];
    for (const s of net.stations) {
      let best = null; for (const p of net.patterns) { const i = p.stops.indexOf(s.i); if (i < 0) continue; at.k = 0; net.at(net.shape(p.shape), p.d[i], at); if (!best || at.w > best.w + .5) best = { w: at.w, p, d: p.d[i] }; } if (!best) continue;
      const [n, len] = consist(best.p.route), sh = net.shape(best.p.shape), half = n * len / 2; if (s.y < 0) posts.push([s.x, s.y, s.z]);
      for (let q = -half + 9; q < half; q += 18) { at.k = 0; net.at(sh, best.d + q, at); const raw = this.rawY(sh, best.d + q); for (const e of [-1, 1]) { const o = (at.w + 2.6 + 2) * e; rows.push([at.x - at.dz * o, raw, at.z + at.dx * o, Math.atan2(-at.dz, at.dx)]); } }
    }
    this.rows = rows; const mat = this.M.plat = new T.MeshLambertMaterial(); mat.onBeforeCompile = s => { s.uniforms.uUnder = U.under; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + LEVEL).replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float iy=instanceMatrix[3].y; if(iy<0.) transformed.y+=(lv(iy)-iy)/instanceMatrix[1].y;\n#endif'); };
    const tiles = new Map(), m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), P = new T.Vector3(), S = new T.Vector3(18.2, 1.15, 3.4); for (const r of rows) { const k = Math.floor(r[0] / 3000) + ',' + Math.floor(r[2] / 3000); (tiles.get(k) || tiles.set(k, []).get(k)).push(r); }
    this.plats = []; for (const l of tiles.values()) { const m = new T.InstancedMesh(box, mat, l.length); l.forEach((r, i) => m.setMatrixAt(i, m4.compose(P.set(r[0], r[1], r[2]), q.setFromAxisAngle(up, r[3]), S))); m.computeBoundingSphere(); m.boundingSphere.radius += 20; m.receiveShadow = true; this.scene.add(m); this.plats.push(m); }
    const pm = this.shafts = new T.InstancedMesh(box, new T.MeshBasicMaterial({ color: 0xaeb9cc, transparent: true, opacity: .55, depthWrite: false }), posts.length); posts.forEach((r, i) => pm.setMatrixAt(i, m4.compose(P.set(r[0], r[1] * DEEP, r[2]), q.identity(), new T.Vector3(1.6, -r[1] * DEEP, 1.6)))); pm.frustumCulled = false; pm.visible = false; this.scene.add(pm);
  }
  rawY(s, q) { let a = 0, b = s.c.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (s.c[m] <= q) a = m; else b = m; } const u = Math.max(0, Math.min(1, (q - s.c[a]) / (s.c[b] - s.c[a] || 1))); return s.y[a] + (s.y[b] - s.y[a]) * u; }
  // amber edging along the stretches of track with a service alert
  warn(list) { // [{shape, from, to}] in metres along the shape
    for (const m of this.warned || []) { this.scene.remove(m); m.geometry.dispose(); } this.warned = []; if (!list.length) return; const lows = [], highs = [];
    for (const { shape: s, from, to } of list) { let a = 0, b = s.c.length - 1; while (a < b && s.c[a + 1] < from) a++; while (b > a && s.c[b - 1] > to) b--; let i0 = a; const part = (i, j) => { const w = Array.from(s.w.slice(i, j + 1), v => v + 3.4), up = s.y[Math.min(j, i + 1)] > .5; if (j > i) (up ? highs : lows).push({ x: s.x.slice(i, j + 1), z: s.z.slice(i, j + 1), y: Array.from(s.y.slice(i, j + 1), v => up ? v + .3 : v), w }); }; for (let i = a + 1; i <= b; i++) if (i === b || s.y[i] > .5 !== s.y[i0 + 1] > .5) { part(i0, i); i0 = i; } }
    const c = { color: 0xffa000, emissive: 0x8a4a00 }; this.wLow ||= ribbonMat({ ...c, depthTest: false, depthWrite: false }, { grow: GROW, extra: .3, rim: 3.2 }); this.wHigh ||= ribbonMat({ ...c, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }, { grow: GROW, extra: .3, rim: 3.2 });
    if (lows.length) this.warned.push(ground(7.5)(new T.Mesh(ribbon(lows), this.wLow))); if (highs.length) { const m = new T.Mesh(ribbon(highs), this.wHigh); m.frustumCulled = false; this.warned.push(m); } this.scene.add(...this.warned);
  }
  clear(x, z, r) { // distance test against streets and tracks
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const s of this.idx.get(this.key(x + i * 100, z + j * 100)) || []) { const dx = s[2] - s[0], dz = s[3] - s[1], u = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - s[0] - dx * u, z - s[1] - dz * u); if (d < r + s[4]) return false; }
    return true;
  }
  tall(x, z) { const g = (a, b, r, h) => h * Math.exp(-((x - a) ** 2 + (z - b) ** 2) / (r * r)); return .5 * (g(-3150, -2850, 1500, 95) + g(-5700, 2500, 900, 105) + g(-400, -1950, 650, 60) + g(-3700, 4150, 750, 55) + g(-1500, -5100, 1900, 28) + g(-3500, -5600, 1900, 30) + g(-1850, -300, 2600, 6)); }
  build(cx, cz) {
    const R = rnd((cx * 73856093 ^ cz * 19349663) >>> 0 || 1), mx = (cx + .5) * CH, mz = (cz + .5) * CH, out = [];
    // turn the chunk's lots to the streets around it
    let sx = 0, sy = 0; for (let i = -3; i < 4; i++) for (let j = -3; j < 4; j++) for (const s of this.idx.get(this.key(mx + i * 100, mz + j * 100)) || []) { const l = Math.hypot(s[2] - s[0], s[3] - s[1]), a = Math.atan2(s[3] - s[1], s[2] - s[0]) * 4; sx += Math.cos(a) * l; sy += Math.sin(a) * l; }
    const man = mx < -500 - mz * .25 && mz > -13000 && mz < 3200 && mx < -300; const a = Math.atan2(sy, sx) / 4 + (man ? 0 : 0), ca = Math.cos(a), sa = Math.sin(a), H = CH * .72, t0 = this.tall(mx, mz);
    const depth = t0 > 22 ? 30 : 19, row = depth * 2 + 7 + 15; let ri = 0;
    for (let v = -H; v < H; v += row, ri++) for (const side of [0, 1]) for (let u = -H, blk = 0; u < H;) {
      const big = R() < .07, wd = (t0 > 22 ? 18 + R() * 24 : 11 + R() * R() * 26) * (big ? 1.7 : 1), c = u + wd / 2, vv = v + depth / 2 + side * (depth + 7); u += wd + (R() < .5 ? 0 : 1.2); blk += wd; if (blk > 170) { u += 16; blk = 0; }
      const x = mx + c * ca - vv * sa, z = mz + c * sa + vv * ca; if (Math.abs(x - mx) > CH / 2 || Math.abs(z - mz) > CH / 2 || !this.dry(x, z) || R() < .05) continue;
      const dp = depth * (.8 + R() * .3), r = wd / 2; let ok = true; for (const p of [-r + 2, 0, r - 2]) if (!this.clear(x + p * ca, z + p * sa, dp / 2) || !this.dry(x + p * ca * 2.4, z + p * sa * 2.4)) { ok = false; break; } if (!ok) continue;
      if ((this.boxes.get(Math.floor(x / 50) * 10007 + Math.floor(z / 50)) || []).some(b => x > b[0] - r && x < b[2] + r && z > b[1] - r && z < b[3] + r)) continue;
      const t = this.tall(x, z); let h = 6 + R() * 4.5 + (big ? 5 : 0) + t * (.25 + R() * R() * 2.1); const s = .86 + R() * .22;
      if (h > 60 && wd > 16) { const hb = h * (.25 + R() * .3); out.push([x, z, wd, dp, hb, s]); out.push([x, z, wd * .66, dp * .66, h, s]); } else { out.push([x, z, wd, dp, h, s]); if (R() < .3) out.push([x + (R() - .5) * wd * .4, z + (R() - .5) * dp * .4, 3.5, 3.5, h + 2.6, s * .95]); }
    }
    const m = new T.InstancedMesh(this.box, this.M.wall, out.length), m4 = new T.Matrix4(), q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -a), p = new T.Vector3(), sc = new T.Vector3(), col = new T.Color();
    out.forEach((b, i) => { m.setMatrixAt(i, m4.compose(p.set(b[0], 0, b[1]), q, sc.set(b[2], b[4], b[3]))); m.setColorAt(i, col.setRGB(b[5], b[5], b[5] * .985)); });
    m.castShadow = m.receiveShadow = true; if (out.length) m.computeBoundingSphere(); this.scene.add(m); return m;
  }
  update(tx, tz, fx, fz, dist, budget = 2) {
    const near = dist < 7000; for (const m of this.bents) m.visible = dist < 5000; for (const m of this.plats || []) m.visible = dist < 3500; const R = Math.min(2900, Math.max(900, dist * 1.5 + 700)), x = tx + fx * R * .5, z = tz + fz * R * .5;
    if (near) {
      const want = []; for (let i = Math.floor((x - R) / CH); i <= (x + R) / CH; i++) for (let j = Math.floor((z - R) / CH); j <= (z + R) / CH; j++) { const d = Math.hypot((i + .5) * CH - x, (j + .5) * CH - z); if (d < R + 200 && !this.chunks.has(i * 10007 + j)) want.push([Math.hypot((i + .5) * CH - tx, (j + .5) * CH - tz), i, j]); }
      want.sort((a, b) => a[0] - b[0]); this.pending = want.length; for (const w of want.slice(0, budget)) { const m = this.build(w[1], w[2]); m.userData = { x: (w[1] + .5) * CH, z: (w[2] + .5) * CH }; this.chunks.set(w[1] * 10007 + w[2], m); }
    }
    for (const [k, m] of this.chunks) { const d = Math.hypot(m.userData.x - x, m.userData.z - z); m.visible = near && d < R + 500; if (d > 7000) { this.scene.remove(m); m.dispose(); this.chunks.delete(k); } }
  }
  // a planned trip: only the stretches ridden, one colour per train
  route(list) {
    for (const m of this.rt || []) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } this.rt = []; for (const { shape: s, from, to, color } of list || []) {
      const x = [], y = [], z = [], put = q => { let k = 1; while (k < s.c.length - 1 && s.c[k] < q) k++; const u = Math.max(0, Math.min(1, (q - s.c[k - 1]) / (s.c[k] - s.c[k - 1] || 1))), f = a => a[k - 1] + (a[k] - a[k - 1]) * u; x.push(f(s.x)); y.push(f(s.y) + .5); z.push(f(s.z)); };
      put(from); for (let k = 0; k < s.c.length; k++) if (s.c[k] > from + 1 && s.c[k] < to - 1) { x.push(s.x[k]); y.push(s.y[k] + .5); z.push(s.z[k]); } put(to);
      const mt = ribbonMat({ polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -14 }, { grow: 'clamp(gd/330.,1.,60.)' }); mt.color.set(color); mt.emissive.set(color).multiplyScalar(.75); const m = new T.Mesh(ribbon([{ x, y, z, w: 1.5 }]), mt); m.frustumCulled = false; m.renderOrder = 9; this.scene.add(m); this.rt.push(m);
    }
  }
  // coloured line laid over one route's track
  trace(shape, color) {
    if (this.tr) { this.scene.remove(this.tr); this.tr.geometry.dispose(); this.tr = null; } if (!shape) return;
    this.trM ||= ribbonMat({ polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }, { grow: 'clamp(gd/500.,1.,40.)' }); this.trM.color.set(color); this.trM.emissive.set(color).multiplyScalar(.35);
    const y = shape.y.map(v => v + .45), m = this.tr = new T.Mesh(ribbon([{ x: shape.x, y, z: shape.z, w: .9 }]), this.trM); m.frustumCulled = false; m.renderOrder = 8; this.scene.add(m);
  }
}
