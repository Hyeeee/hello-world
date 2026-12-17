const sfx = n => { try { window.AtmosSfx && window.AtmosSfx(n); } catch (e) {} };
// Atmos mood garden — every entry grows a plant. three.js, no external assets.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const UP = new THREE.Vector3(0, 1, 0);
const rngOf = seed => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const col = (h) => new THREE.Color(h);
const lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

/* ---------------- shared geometry ---------------- */
function leafGeo(w = .5, l = 1, fold = .35, curl = .25, serr = 0) {
  const s = new THREE.Shape();
  if (!serr) {
    s.moveTo(0, 0); s.bezierCurveTo(w * .62, l * .12, w * .58, l * .7, 0, l); s.bezierCurveTo(-w * .58, l * .7, -w * .62, l * .12, 0, 0);
  } else {             // serrated / spiky edge (thistle)
    const n = serr, pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n, y = t * l, ww = Math.sin(Math.PI * Math.pow(t, .8)) * w * .5; pts.push([ww * (i % 2 ? 1.35 : .7), y]); }
    s.moveTo(0, 0); pts.forEach(([x, y]) => s.lineTo(x, y)); s.lineTo(0, l); [...pts].reverse().forEach(([x, y]) => s.lineTo(-x, y)); s.lineTo(0, 0);
  }
  const g = new THREE.ShapeGeometry(s, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.abs(x) * fold - (y / l) * (y / l) * curl * l); }
  g.computeVertexNormals(); return g;
}
function taperTube(curve, seg, r0, r1, radial = 6) {
  const g = new THREE.TubeGeometry(curve, seg, r0, radial, false), p = g.attributes.position;
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), k = 1 - (i / seg) * (1 - r1 / r0);
    for (let j = 0; j <= radial; j++) { const idx = i * (radial + 1) + j; p.setXYZ(idx, c.x + (p.getX(idx) - c.x) * k, c.y + (p.getY(idx) - c.y) * k, c.z + (p.getZ(idx) - c.z) * k); }
  }
  g.computeVertexNormals(); return g;
}
const G = {
  leaf: leafGeo(.42, 1, .3, .18), leafWide: leafGeo(.8, 1, .25, .22), leafThin: leafGeo(.13, 1, .15, .35),
  leaflet: leafGeo(.34, 1, .2, .08), petal: leafGeo(.32, 1, .12, -.12), spiky: leafGeo(.5, 1, .35, .2, 14),
  blade: (() => { const g = new THREE.PlaneGeometry(.045, 1, 1, 5); g.translate(0, .5, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * .92)); p.setZ(i, y * y * .18); } g.computeVertexNormals(); return g; })(),
  bell: (() => { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(.02 + Math.pow(t, 1.6) * .16 + (t > .85 ? (t - .85) * .5 : 0), -t * .3)); } return new THREE.LatheGeometry(pts, 14); })(),
  sphere: new THREE.SphereGeometry(1, 12, 10), ico: new THREE.IcosahedronGeometry(1, 1),
  needle: (() => { const g = new THREE.CylinderGeometry(.004, .012, 1, 4); g.translate(0, .5, 0); return g; })(),
  plume: new THREE.SphereGeometry(1, 6, 5),
};
const M = {};   // shared materials, made lazily
const mat = (key, o) => M[key] ||= new THREE.MeshStandardMaterial(Object.assign({ roughness: .78, metalness: 0, side: THREE.DoubleSide }, o));

/* ---------------- instancing helper ---------------- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3();
function placeInst(im, i, pos, dir, roll, sx, sy, sz, color) {
  _q.setFromUnitVectors(UP, dir.clone().normalize()); _q2.setFromAxisAngle(dir.clone().normalize(), roll); _q.premultiply(_q2);
  _s.set(sx, sy, sz ?? sx); _m.compose(pos, _q, _s); im.setMatrixAt(i, _m); if (color) im.setColorAt(i, color);
}
function inst(geo, material, n) { const im = new THREE.InstancedMesh(geo, material, n); im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.setUsage(THREE.StaticDrawUsage); return im; }
function tube(points, r0, r1, material, seg = 20) { const c = new THREE.CatmullRomCurve3(points); const m = new THREE.Mesh(taperTube(c, seg, r0, r1), material); m.castShadow = true; m.receiveShadow = true; return { mesh: m, curve: c }; }

/* ---------------- weather at the moment of writing ---------------- */
function wxOf(e) {
  const c = e.cond || 'clear';
  return { wet: /rain|storm/.test(c), sun: /clear|partly/.test(c), snow: c === 'snow', wind: c === 'storm' ? 1 : c === 'rain' ? .5 : .2, fog: c === 'fog' };
}
function greenFor(r, wx, base = '#3E7D3A') {
  let c = col(base).offsetHSL((r() - .5) * .05, (r() - .5) * .12, (r() - .5) * .1);
  if (wx.wet) c.offsetHSL(0, .06, -.04);
  if (wx.fog) c.lerp(col('#9AA29A'), .25);
  if (wx.snow) c.lerp(col('#E9F0F2'), .28);
  return c;
}

/* ---------------- the six mood plants ---------------- */
/* ---------------- the six mood plants: soft-edged but still shaped like plants ---------------- */
const TOY = (c, o) => mat('toy' + c, Object.assign({ color: c, roughness: .6, side: THREE.DoubleSide }, o));
function ball(r0, c, x, y, z, sx = 1, sy = 1, sz = 1) { const m = new THREE.Mesh(G.toyBall || (G.toyBall = new THREE.SphereGeometry(1, 16, 12)), typeof c === 'string' ? TOY(c) : c); m.position.set(x, y, z); m.scale.set(r0 * sx, r0 * sy, r0 * sz); m.castShadow = true; m.receiveShadow = true; return m; }
function stem(h, rad, c, bend = 0) { const pts = [0, .5, 1].map(t => new THREE.Vector3(Math.sin(t * 1.6) * bend * t, t * h, 0)); return tube(pts, rad, rad * .75, TOY(c), 10); }
const _lq = new THREE.Quaternion(), _lq2 = new THREE.Quaternion();
function leafM(geo, c, pos, dir, roll, sx, sy) { const m = new THREE.Mesh(geo, TOY(c)); _lq.setFromUnitVectors(UP, dir.clone().normalize()); _lq2.setFromAxisAngle(dir.clone().normalize(), roll); _lq.premultiply(_lq2); m.quaternion.copy(_lq); m.position.copy(pos); m.scale.set(sx, sy, sx); m.castShadow = true; m.receiveShadow = true; return m; }
function hue(c, r, d = .03) { return '#' + col(c).offsetHSL((r() - .5) * d, 0, (r() - .5) * .05).getHexString(); }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PLANTS = {
  radiant(r, wx) {   // sunflower
    const g = new THREE.Group(), H = 1.45 + r() * .4 + (wx.wet ? .15 : 0);
    const st = stem(H, .055, '#5FAE45', (r() - .5) * .2); g.add(st.mesh);
    for (let i = 0; i < 4; i++) { const t = .2 + i * .15, a = i * 2.3 + r(); g.add(leafM(G.leafWide, hue('#6CC04C', r), st.curve.getPointAt(t), V(Math.cos(a), .55, Math.sin(a)), r() * 3, .5 - i * .05, .55 - i * .05)); }
    const top = st.curve.getPointAt(1), head = new THREE.Group(); head.position.copy(top); head.quaternion.setFromUnitVectors(V(0, 0, 1), V(.15 + r() * .2, .4, .9).normalize()); g.add(head);
    const np = 16, pc = hue('#FFC928', r);
    for (let i = 0; i < np; i++) { const a = i / np * Math.PI * 2; const pt = new THREE.Mesh(G.petal, TOY(i % 2 ? pc : hue('#FFB21E', r))); pt.position.set(Math.cos(a) * .2, Math.sin(a) * .2, (i % 2) * -.01); pt.quaternion.setFromUnitVectors(UP, V(Math.cos(a), Math.sin(a), .25).normalize()); pt.scale.set(.42, .38, .42); pt.castShadow = true; head.add(pt); }
    head.add(ball(.23, '#7A4A22', 0, 0, .03, 1, 1, .45)); head.add(ball(.17, '#5C3518', 0, 0, .08, 1, 1, .3));
    return g;
  },
  calm(r, wx) {      // fern
    const g = new THREE.Group(), n = 8 + (r() * 3 | 0);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + r() * .4, up = .55 + r() * .35, len = .85 + r() * .35;
      g.add(leafM(G.leaf, hue(i % 2 ? '#4DBE88' : '#6CD39E', r), V(0, .05, 0), V(Math.cos(a), up, Math.sin(a)), r() * .4, .55, len)); }
    for (let i = 0; i < 4; i++) { const a = r() * 6.28; g.add(leafM(G.leaf, '#86DDB0', V(0, .05, 0), V(Math.cos(a) * .3, 1, Math.sin(a) * .3), r() * 3, .4, .6)); }
    return g;
  },
  cozy(r, wx) {      // shrub with berries
    const g = new THREE.Group(), gc = hue('#58AE4A', r), gm = TOY(gc, { flatShading: true });
    [[0, .45, 0, .5], [-.3, .32, .1, .36], [.32, .32, -.05, .38], [.05, .72, -.05, .32], [-.1, .3, -.3, .3]].forEach(([x, y, z, k]) => { const b = new THREE.Mesh(G.ico, gm); b.position.set(x, y, z); b.scale.set(k, k * .9, k); b.rotation.set(r() * 3, r() * 3, 0); b.castShadow = b.receiveShadow = true; g.add(b); });
    for (let i = 0; i < 11; i++) { const a = r() * Math.PI * 2, e = .05 + r() * .9; const d = V(Math.cos(a) * Math.cos(e), Math.sin(e) * .85, Math.sin(a) * Math.cos(e)).multiplyScalar(.55); const fb = ball(.06, i % 3 ? '#FF5A3C' : '#FF8A3D', d.x, .45 + d.y, d.z); fb.userData.fruit = true; g.add(fb); }
    return g;
  },
  foggy(r, wx) {     // pampas plumes
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + r(), b = (r() - .5) * .5, h = 1 + r() * .45 - i * .08; const st = stem(h, .025, '#9DB87E', b); st.mesh.rotation.y = a; g.add(st.mesh);
      const tp = st.curve.getPointAt(1).applyAxisAngle(UP, a); const pl = ball(.13, hue('#F6EEDC', r), tp.x, tp.y + .2, tp.z, 1, 2.6, 1); pl.material = TOY('#F3EAD6', { flatShading: true }); pl.geometry = G.ico; g.add(pl); }
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28 + r() * .3; g.add(leafM(G.leafThin, hue('#9DB87E', r), V(0, 0, 0), V(Math.cos(a) * .6, 1, Math.sin(a) * .6), r(), .9, .75 + r() * .3)); }
    return g;
  },
  blue(r, wx) {      // bluebells
    const g = new THREE.Group(), bc = hue('#6F9CF5', r);
    for (let i = 0; i < 3; i++) { const a = i / 3 * 6.28 + r(), h = .85 + r() * .35; const st = stem(h, .03, '#5FAE45', .3); st.mesh.rotation.y = a; g.add(st.mesh);
      const tp = st.curve.getPointAt(1).applyAxisAngle(UP, a); const bell = new THREE.Mesh(G.bell, TOY(bc)); bell.position.set(tp.x, tp.y + .02, tp.z); bell.scale.setScalar(1.15); bell.castShadow = true; g.add(bell);
      g.add(ball(.035, '#FFF3B0', tp.x, tp.y - .32, tp.z)); }
    for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(); g.add(leafM(G.leaf, hue('#6CC04C', r), V(0, 0, 0), V(Math.cos(a) * .7, 1, Math.sin(a) * .7), r(), .38, .55)); }
    return g;
  },
  stormy(r, wx) {    // thistle
    const g = new THREE.Group(), pc = hue('#9B6BE0', r);
    for (let i = 0; i < 3; i++) { const a = i / 3 * 6.28 + r(), h = .95 + r() * .4; const st = stem(h, .035, '#5E9A55', (r() - .5) * .3); st.mesh.rotation.y = a; g.add(st.mesh);
      const tp = st.curve.getPointAt(1).applyAxisAngle(UP, a); const bud = new THREE.Mesh(G.ico, TOY('#6FA867', { flatShading: true })); bud.position.copy(tp); bud.scale.set(.1, .09, .1); g.add(bud);
      for (let k = 0; k < 14; k++) { const v = V((r() - .5) * .9, .6 + r() * .6, (r() - .5) * .9).normalize(); g.add(leafM(G.leafThin, k % 2 ? pc : '#B48CEB', tp.clone().add(V(0, .06, 0)), v, r(), .7, .22)); } }
    for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(); g.add(leafM(G.spiky, hue('#6AA35F', r), V(0, .02, 0), V(Math.cos(a), .35, Math.sin(a)), r(), .45, .5)); }
    return g;
  },
};

/* ---------------- birch tree for each completed week ---------------- */
function birchTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#EDE9E1'; x.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(30,28,26,${.4 + Math.random() * .5})`; const y = Math.random() * 256, w = 6 + Math.random() * 26; x.fillRect(Math.random() * 64 - w / 2, y, w, 1.5 + Math.random() * 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 3); return t;
}
let BIRCH_TEX = null;
function birch(r) {   // a tree for each completed week
  const g = new THREE.Group(), H = 1.6 + r() * .3;
  const tr = tube([V(0, 0, 0), V((r() - .5) * .15, H * .5, 0), V((r() - .5) * .2, H, (r() - .5) * .1)], .14, .08, TOY('#A57650'), 10); g.add(tr.mesh);
  const cm = TOY(hue('#62BC4E', r), { flatShading: true }), cm2 = TOY(hue('#86D263', r), { flatShading: true });
  [[0, H + .35, 0, .78], [-.45, H + .1, .15, .52], [.48, H + .15, -.1, .55], [.05, H + .78, -.05, .5], [.1, H + .2, .45, .45]].forEach(([x, y, z, k], i) => { const b = new THREE.Mesh(G.ico, i % 2 ? cm2 : cm); b.position.set(x, y, z); b.scale.set(k, k * .92, k); b.rotation.set(r() * 3, r() * 3, 0); b.castShadow = b.receiveShadow = true; g.add(b); });
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + r() * .4, e = .2 + r() * .6; const ap = ball(.09, '#E5332A', Math.cos(a) * .72 * Math.cos(e), H + .3 + Math.sin(e) * .5, Math.sin(a) * .72 * Math.cos(e)); ap.userData.fruit = true; g.add(ap); }
  return g;
}

/* ---------------- scene ---------------- */
let S = null;   // the mounted garden
// One renderer for every mount: the home view mounts the garden again when the weather arrives, and each new renderer
// compiled every shader again (three times in the first 3 s). Kept, it remembers them, and only one WebGL context is used.
let keep = null;   // { renderer, canvas }

function makeSky(colors) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: col(colors[0]) }, mid: { value: col(colors[1]) }, bot: { value: col(colors[2]) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP; void main(){ float h=vP.y; vec3 c = h>0.15 ? mix(mid, top, smoothstep(.15,.85,h)) : mix(bot, mid, smoothstep(-.1,.15,h)); gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}' });
  const s = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), m); s.renderOrder = -1; return s;
}
function cloudTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  for (let i = 0; i < 14; i++) { const gx = 30 + Math.random() * 68, gy = 50 + Math.random() * 30, rr = 18 + Math.random() * 24; const gr = x.createRadialGradient(gx, gy, 0, gx, gy, rr); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function dotTex() { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); const t = new THREE.CanvasTexture(c); return t; }

/* ---------------- city themes: a light local flavour, not a costume ---------------- */
const BASE_T = { g1: '#5E9636', g2: '#A6C658', top1: '#64903F', top2: '#8CAE52', soil: '#8A6646', soilB: '#5E4430', rock: '#9A958C', edge: null, accent: null };
const CITY_T = {
  jeju: { rock: '#4A484F', edge: '#3D3B42', g1: '#3F7A34', g2: '#86AE4C' },          // basalt shores
  busan: { edge: '#E6D7A8', accent: 'pine' }, seoul: { accent: 'pine', soil: '#8A6346' },
  tokyo: { accent: 'pine', rock: '#A09A92' }, kyoto: { accent: 'pine' }, osaka: { accent: 'pine' },
  la: { g1: '#768040', g2: '#CDBE6A', top1: '#6E7038', top2: '#A49C52', soil: '#A87A50', rock: '#CBB08A', accent: 'palm' },
  sf: { g1: '#557A3C', g2: '#A6B064', accent: 'cypress' }, miami: { edge: '#EEE2BC', accent: 'palm' }, honolulu: { edge: '#EEE2BC', accent: 'palm' },
  sydney: { edge: '#E9DBB0', accent: 'palm' }, dubai: { g1: '#8A8A48', g2: '#D2C278', top1: '#8C8452', top2: '#B8A866', soil: '#C29A68', rock: '#D8BE94', edge: '#E8D4A6', accent: 'palm' },
  rome: { accent: 'cypress', soil: '#A0704A', rock: '#CDBFA6' }, barcelona: { accent: 'cypress', edge: '#E8D9AE' }, lisbon: { accent: 'cypress' }, athens: { accent: 'cypress', rock: '#D8D2C6' },
  paris: { rock: '#C2B8A6' }, london: { g1: '#3F7436', g2: '#7FA454', rock: '#8E8C88' }, nyc: { rock: '#9C8E84' }, chicago: { g1: '#477633', g2: '#8AA850' },
  berlin: { rock: '#8D9096' }, stockholm: { accent: 'pine' }, oslo: { accent: 'pine' }, helsinki: { accent: 'pine' }, reykjavik: { rock: '#4A484F', accent: null, g1: '#4E6E3E', g2: '#8C9E66' },
  vancouver: { accent: 'pine' }, seattle: { accent: 'pine' }, toronto: { accent: 'pine' }, mexicocity: { accent: 'cactus', soil: '#A0704A' }, cairo: { g1: '#8A8A48', g2: '#D2C278', soil: '#C29A68', rock: '#D8BE94', accent: 'palm' },
};
const SKY_K = { seoul: ['hills', 'namsan', 'city'], busan: ['sea', 'hills', 'bridge', 'city'], jeju: ['sea', 'halla'], tokyo: ['fuji', 'city'], kyoto: ['hills', 'pagoda'], osaka: ['city', 'castle'],
  paris: ['eiffel', 'roofs'], london: ['wheel', 'clock', 'roofs'], nyc: ['sea', 'city', 'tall', 'empire'], chicago: ['city', 'tall'], la: ['sea', 'hills', 'palms', 'city'], sf: ['sea', 'hills', 'gate'], seattle: ['sea', 'rainier', 'needle', 'city'],
  sydney: ['sea', 'opera', 'city'], dubai: ['dunes', 'spire', 'city'], cairo: ['dunes', 'pyramids'], rome: ['roofs', 'dome', 'cypress'], athens: ['hills', 'temple'], barcelona: ['sea', 'hills', 'roofs', 'spires'],
  lisbon: ['sea', 'hills', 'roofs'], berlin: ['roofs', 'tv'], stockholm: ['roofs', 'pines'], oslo: ['sea', 'fjord', 'pines'], helsinki: ['roofs', 'pines'], reykjavik: ['sea', 'fjord', 'church'], vancouver: ['sea', 'fjord', 'city'],
  toronto: ['city', 'cn'], mexicocity: ['volcano', 'city'], honolulu: ['sea', 'halla', 'palms'], miami: ['sea', 'palms', 'city'], singapore: ['sea', 'city', 'tall'], hongkong: ['sea', 'hills', 'city', 'tall'], bangkok: ['city', 'pagoda'],
  slc: ['alps', 'city'], beijing: ['hills', 'pagoda', 'city', 'tall'], shanghai: ['sea', 'city', 'tall', 'tv'], taipei: ['hills', 'city', 'spire'], hanoi: ['hills', 'roofs', 'palms'],
  hcmc: ['palms', 'city', 'tall'], manila: ['sea', 'palms', 'city'], jakarta: ['palms', 'city', 'tall'], bali: ['sea', 'volcano', 'palms'], delhi: ['dome', 'city', 'palms'],
  mumbai: ['sea', 'palms', 'city', 'tall'], istanbul: ['sea', 'mosque', 'roofs'], madrid: ['roofs', 'dome'], milan: ['alps', 'roofs', 'spires'], amsterdam: ['gables'],
  copenhagen: ['sea', 'gables', 'spires'], vienna: ['roofs', 'spires', 'wheel'], prague: ['hills', 'roofs', 'spires'], zurich: ['alps', 'roofs'], boston: ['sea', 'city', 'tall'],
  dc: ['roofs', 'dome', 'obelisk'], austin: ['hills', 'city', 'dome'], saopaulo: ['hills', 'city', 'tall'], buenosaires: ['roofs', 'obelisk', 'city'], melbourne: ['sea', 'city', 'tall'],
  auckland: ['sea', 'volcano', 'city', 'cn'], capetown: ['sea', 'table', 'city'], nairobi: ['hills', 'city', 'palms'], marrakesh: ['dunes', 'palms', 'mosque'] };
function themeFor(o) {
  o = o || {}; const lat = Math.abs(o.lat ?? 40), r = rngOf(hash(String(o.id || 'home')));
  let T = { ...BASE_T };
  if (lat < 23) T = { ...T, g1: '#2F7F35', g2: '#A3C84A', top1: '#3E7A2E', top2: '#76A23E', soil: '#8A5E3A', rock: '#BFAF90', edge: '#E8D9AE', accent: 'palm' };
  else if (lat < 34) T = { ...T, g1: '#64803A', g2: '#BDB45E', top1: '#62723A', top2: '#94984E', soil: '#9A6C48', rock: '#C4A682' };
  else if (lat >= 50) T = { ...T, g1: '#365F38', g2: '#7C9C5C', top1: '#3A5634', top2: '#5C7646', soil: '#6A5446', rock: '#8F959E', accent: 'pine' };
  Object.assign(T, CITY_T[o.id] || {});
  const j = (r() - .5) * .04; for (const k of ['g1', 'g2', 'top1', 'top2']) T[k] = '#' + col(T[k]).offsetHSL(j, 0, 0).getHexString();
  T.sky = SKY_K[o.id] || (Math.abs(o.lat ?? 40) < 23 ? ['palms', 'hills'] : Math.abs(o.lat ?? 40) >= 50 ? ['pines', 'fjord'] : ['hills', 'roofs']);
  return T;
}
function accentTree(kind, r) {
  const g = new THREE.Group();
  if (kind === 'pine') { const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.07, .11, 1.2, 7), mat('ptrunk', { color: '#6A4A34' })); trunk.position.y = .6; g.add(trunk);
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(.75 - i * .15, .8, 9), mat('pine', { color: '#2F5A3A', flatShading: true })); c.position.y = 1 + i * .45; c.rotation.y = r() * 3; g.add(c); } }
  else if (kind === 'cypress') { const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.05, .08, .5, 6), mat('ptrunk', { color: '#6A4A34' })); trunk.position.y = .25; g.add(trunk);
    const c = new THREE.Mesh(new THREE.SphereGeometry(.42, 10, 10), mat('cypress', { color: '#3A5A34', flatShading: true })); c.scale.set(1, 3.6, 1); c.position.y = 1.7; g.add(c); }
  else if (kind === 'palm') { const pts = []; for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(Math.sin(i / 6 * 1.2) * .5, i / 6 * 2.6, 0));
    const t = tube(pts, .12, .07, mat('palmT', { color: '#9A7A56' }), 14); g.add(t.mesh);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const f = new THREE.Mesh(leafGeo(.32, 1.5, .3, .5), mat('palmL', { color: '#3F7A34', side: THREE.DoubleSide })); f.position.set(.5, 2.6, 0); f.rotation.set(0, a, 0); f.rotateX(-1.0); g.add(f); } }
  else if (kind === 'cactus') { const m = mat('cactus', { color: '#4F7A44' }); const b = new THREE.Mesh(new THREE.CapsuleGeometry(.2, 1.1, 4, 10), m); b.position.y = .75; g.add(b);
    [[-1, .7], [1, .95]].forEach(([sd, h]) => { const a1 = new THREE.Mesh(new THREE.CapsuleGeometry(.11, .3, 4, 8), m); a1.position.set(sd * .3, h, 0); a1.rotation.z = sd * 1.57; g.add(a1); const a2 = new THREE.Mesh(new THREE.CapsuleGeometry(.11, .35, 4, 8), m); a2.position.set(sd * .45, h + .25, 0); g.add(a2); }); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
/* ---------------- distant skyline: soft silhouettes in the haze ---------------- */
function buildBackdrop(kinds, sky) {
  const g = new THREE.Group(), r = rngOf(hash(kinds.join())), bot = col(sky[2]), mid = col(sky[1]), ink = col('#2A3040');
  const far = new THREE.MeshBasicMaterial({ color: bot.clone().lerp(mid, .3).lerp(ink, .22), fog: false }), near = new THREE.MeshBasicMaterial({ color: bot.clone().lerp(ink, .46), fog: false }),
    accent = new THREE.MeshBasicMaterial({ color: bot.clone().lerp(ink, .6), fog: false }), cap = new THREE.MeshBasicMaterial({ color: bot.clone().lerp(col('#ffffff'), .55), fog: false });
  const D = 46, Y0 = -13, night = bot.r * .3 + bot.g * .59 + bot.b * .11 < .42, lights = []; const at = (a, d = D) => [Math.sin(a) * d, Math.cos(a) * -d];   // a = 0 straight behind the island
  const put = (m, a, d, y = Y0, s = 1) => { const [x, z] = at(a, d); m.position.set(x, y, z); m.lookAt(0, y, 0); m.scale.multiplyScalar(s); g.add(m); return m; };
  const box = (w, h, d2, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d2), m); b.geometry.translate(0, h / 2, 0); return b; };
  const ridge = (m, d, amp, base, freq, ph) => { const N = 160, pts = []; for (let i = 0; i <= N; i++) { const a = (i / N - .5) * Math.PI * 2; const h = base + amp * (.55 * Math.sin(a * freq + ph) + .3 * Math.sin(a * freq * 2.3 + ph * 2) + .15 * Math.sin(a * freq * 5.1)); pts.push([a, Math.max(.5, h)]); }
    const pos = []; for (let i = 0; i < N; i++) { const [a1, h1] = pts[i], [a2, h2] = pts[i + 1], [x1, z1] = at(a1, d), [x2, z2] = at(a2, d); pos.push(x1, Y0 - 4, z1, x2, Y0 - 4, z2, x2, Y0 + h2, z2, x1, Y0 - 4, z1, x2, Y0 + h2, z2, x1, Y0 + h1, z1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const mm = new THREE.Mesh(geo, m); mm.material.side = THREE.DoubleSide; g.add(mm); };
  const cone = (rad, h, m, seg = 24) => { const c = new THREE.Mesh(new THREE.ConeGeometry(rad, h, seg), m); c.geometry.translate(0, h / 2, 0); return c; };
  const city = (n, spread, hMin, hMax, d, m) => { for (let i = 0; i < n; i++) { const a = (r() - .5) * spread, h = hMin + Math.pow(r(), 1.6) * (hMax - hMin) * (spread > 6 ? .55 + .45 * r() : 1 - Math.abs(a) / spread), w = 1.2 + r() * 2, dd = d + r() * 4; const b = put(box(w, h, 1.5, m), a, dd);
    if (night) { b.updateMatrixWorld(); for (let k = 0; k < h * w * .5; k++) if (r() < .55) { const v = new THREE.Vector3((r() - .5) * w * .8, 1 + r() * (h - 1.5), .8).applyMatrix4(b.matrix); lights.push(v.x, v.y, v.z); } } } };
  // always a gentle far ridge so every horizon has depth
  ridge(far, D + 12, 2.2, 3.2, 3, r() * 6);
  for (const k of kinds) switch (k) {
    case 'hills': ridge(near, D, 2.6, 2.6, 4, r() * 6); break;
    case 'fjord': ridge(far, D + 6, 6, 5, 5, r() * 6); ridge(near, D, 3, 2, 7, r() * 6); break;
    case 'dunes': ridge(near, D, 1.4, 2, 6, r() * 6); break;
    case 'city': city(96, 6.28, 2.5, 9, D - 2, near); break;
    case 'tall': city(30, 6.28, 9, 17, D - 1, accent); break;
    case 'roofs': for (let i = 0; i < 110; i++) { const a = (r() - .5) * 6.28, h = 2.2 + r() * 2.2, w = 1.6 + r() * 1.6; put(box(w, h, 1.4, near), a, D - 2 + r() * 3); if (r() < .6) { const rf = cone(w * .75, 1.2, near, 4); rf.rotation.y = Math.PI / 4; put(rf, a, D - 2, Y0 + h); } } break;
    case 'pines': for (let i = 0; i < 120; i++) put(cone(.9 + r() * .5, 3.5 + r() * 3, near, 6), (r() - .5) * 6.28, D - 3 + r() * 4, Y0 + 2 + r()); break;
    case 'palms': for (let i = 0; i < 28; i++) { const pg = new THREE.Group(); const t = box(.25, 7 + r() * 3, .25, accent); pg.add(t); for (let j = 0; j < 6; j++) { const f = box(.25, 2.4, .2, accent); f.position.y = t.geometry.parameters.height; f.rotation.z = (j / 6 - .5) * 3 + .2; f.geometry.translate(0, 0, 0); pg.add(f); } put(pg, (r() - .5) * 6.28, D - 5, Y0 + 1.5); } break;
    case 'namsan': { const hill = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), near); hill.scale.set(1, .55, .5); put(hill, .12, D - 3, Y0 + 1); const tw = new THREE.Group(); tw.add(box(.45, 7, .45, accent)); const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, .7, 1.2, 16), accent); pod.position.y = 6.2; tw.add(pod); const ant = box(.12, 3, .12, accent); ant.position.y = 6.8; tw.add(ant); put(tw, .12, D - 3, Y0 + 5.8); break; }
    case 'bridge': { const by = Y0 + 4; [-.22, .1].forEach(a => put(box(.6, 11, .6, accent), a, D - 4, Y0)); const deck = box(30, .4, .5, accent); put(deck, -.06, D - 4, by); break; }
    case 'gate': { const red = new THREE.MeshBasicMaterial({ color: bot.clone().lerp(col('#B4502E'), .45), fog: false }); [-.14, .14].forEach(a => { const t = new THREE.Group(); t.add(box(.45, 13, .45, red)); const x = box(2, .35, .35, red); x.position.y = 11; t.add(x); put(t, a, D - 4, Y0 + 1); });
      const [x1, z1] = at(-.14, D - 4), [x2, z2] = at(.14, D - 4), pts = []; for (let i = 0; i <= 30; i++) { const k = i / 30; pts.push(new THREE.Vector3(x1 + (x2 - x1) * k - (x2 - x1) * .45 + (x2 - x1) * .45, 0, 0)); }
      const span = Math.hypot(x2 - x1, z2 - z1); const cab = new THREE.Group(); const cv = []; for (let i = 0; i <= 30; i++) { const k = i / 30 * 1.9 - .45; const yy = 13 - 9 * (1 - Math.pow((k - .5) * 2, 2)); cv.push(new THREE.Vector3((k - .5) * span, Math.min(13, yy), 0)); }
      cab.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cv), 40, .1, 4), red)); const deck = box(span * 1.9, .35, .4, red); deck.position.set(0, 4.5, 0); cab.add(deck); put(cab, 0, D - 4, Y0 + 1); break; }
    case 'halla': { const v = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), near); v.scale.set(1.3, .5, .4); put(v, .05, D + 4, Y0 - 1); break; }
    case 'fuji': { const f = cone(16, 15, far, 40); put(f, .08, D + 8, Y0 - 1); const c = cone(5.4, 5, cap, 40); put(c, .08, D + 7.9, Y0 + 9); break; }
    case 'rainier': { const f = cone(14, 12, far, 30); put(f, -.2, D + 8, Y0 - 1); put(cone(4.5, 4.2, cap, 30), -.2, D + 7.9, Y0 + 6.9); break; }
    case 'volcano': { const f = cone(13, 11, far, 30); put(f, -.15, D + 8, Y0 - 1); put(cone(3.5, 3, cap, 30), -.15, D + 7.9, Y0 + 7.1); break; }
    case 'eiffel': { const e = new THREE.Group(); const legs = cone(3, 16, accent, 4); legs.rotation.y = Math.PI / 4; e.add(legs); const p1 = box(4.4, .4, 4.4, accent); p1.position.y = 4; e.add(p1); const p2 = box(2.6, .35, 2.6, accent); p2.position.y = 8.6; e.add(p2); const sp = box(.15, 2.5, .15, accent); sp.position.y = 15.5; e.add(sp); put(e, .1, D - 4, Y0 + 2); break; }
    case 'wheel': { const w = new THREE.Mesh(new THREE.TorusGeometry(5, .2, 6, 40), accent); w.position.y = 6.5; const wg = new THREE.Group(); wg.add(w); for (let i = 0; i < 8; i++) { const sp = box(.1, 10, .1, accent); sp.geometry.translate(0, -5, 0); sp.position.y = 6.5; sp.rotation.z = i / 8 * Math.PI; wg.add(sp); } put(wg, -.15, D - 4, Y0 + 2); break; }
    case 'clock': { const c = new THREE.Group(); c.add(box(1.6, 11, 1.6, accent)); const tp = cone(1.2, 3, accent, 4); tp.position.y = 11; tp.rotation.y = Math.PI / 4; c.add(tp); put(c, .14, D - 4, Y0 + 2); break; }
    case 'needle': { const n = new THREE.Group(); const sh = new THREE.Mesh(new THREE.CylinderGeometry(.25, .6, 12, 8), accent); sh.position.y = 6; n.add(sh); const top = new THREE.Mesh(new THREE.CylinderGeometry(2.2, .6, 1, 20), accent); top.position.y = 12; n.add(top); const a2 = box(.1, 2.5, .1, accent); a2.position.y = 12.4; n.add(a2); put(n, .14, D - 4, Y0 + 2); break; }
    case 'cn': case 'tv': case 'spire': { const n = new THREE.Group(); const H = k === 'spire' ? 26 : 19; const sh = new THREE.Mesh(new THREE.CylinderGeometry(.18, .7, H, 8), accent); sh.position.y = H / 2; n.add(sh); const pod = k === 'tv' ? new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), accent) : new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .9, 16), accent); pod.position.y = H * .72; if (k !== 'spire') n.add(pod); put(n, .16, D - 3, Y0 + 2); break; }
    case 'opera': for (let i = 0; i < 4; i++) { const sh = new THREE.Mesh(new THREE.SphereGeometry(3 - i * .4, 16, 10, 0, Math.PI, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: bot.clone().lerp(col('#ffffff'), .5), fog: false, side: THREE.DoubleSide })); sh.rotation.set(0, 0, 0); sh.scale.set(.5, 1.6, 1); put(sh, .02 + i * .045, D - 6, Y0 + 2); } break;
    case 'pyramids': [[-.1, 9], [.06, 7], [.16, 4.5]].forEach(([a, s]) => { const p = cone(s, s * .95, near, 4); p.rotation.y = Math.PI / 4; put(p, a, D - 2, Y0 + 1); }); break;
    case 'dome': { const d = new THREE.Group(); d.add(box(5, 3, 4, accent)); const dm = new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), accent); dm.position.y = 3; d.add(dm); put(d, .08, D - 4, Y0 + 2.5); break; }
    case 'cypress': for (let i = 0; i < 30; i++) { const c = new THREE.Mesh(new THREE.SphereGeometry(.6, 8, 8), accent); c.scale.set(1, 4, 1); put(c, (r() - .5) * 6.28, D - 6, Y0 + 4.2); } break;
    case 'temple': { const t = new THREE.Group(); const base = box(9, .6, 3, accent); t.add(base); for (let i = 0; i < 8; i++) { const c = box(.4, 3, .4, accent); c.position.set(-4 + i * 8 / 7, .6, 0); t.add(c); } const rf = box(9.4, .7, 3.2, accent); rf.position.y = 3.6; t.add(rf); const hill = new THREE.Mesh(new THREE.SphereGeometry(8, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), near); hill.scale.set(1, .45, .5); put(hill, .05, D - 2, Y0 + 1); put(t, .05, D - 2.5, Y0 + 4.2); break; }
    case 'spires': for (let i = 0; i < 4; i++) { const s2 = cone(.7, 9 + i % 2 * 2, accent, 8); put(s2, .1 + i * .02, D - 4, Y0 + 3); } break;
    case 'pagoda': { const p = new THREE.Group(); for (let i = 0; i < 5; i++) { const t = box(3 - i * .4, .9, 3 - i * .4, accent); t.position.y = i * 1.6; p.add(t); const rf = cone(2.6 - i * .35, .7, accent, 4); rf.position.y = i * 1.6 + .9; rf.rotation.y = Math.PI / 4; p.add(rf); } const sp = box(.12, 2, .12, accent); sp.position.y = 8.3; p.add(sp); put(p, -.12, D - 4, Y0 + 3); break; }
    case 'castle': { const c = new THREE.Group(); const b = box(4, 3, 3, accent); c.add(b); for (let i = 0; i < 3; i++) { const rf = cone(3.2 - i * .7, 1.3, accent, 4); rf.position.y = 3 + i * 1.6; rf.rotation.y = Math.PI / 4; c.add(rf); if (i < 2) { const t = box(2.4 - i * .6, 1, 2 - i * .5, accent); t.position.y = 3.9 + i * 1.6; c.add(t); } } put(c, .1, D - 4, Y0 + 3); break; }
    case 'alps': { ridge(far, D + 8, 7, 6, 6, r() * 6); for (let i = 0; i < 16; i++) { const a = (r() - .5) * 6.28, h = 9 + r() * 6; put(cone(6 + r() * 3, h, far, 5), a, D + 6); put(cone(2.2, h * .3, cap, 5), a, D + 5.9, Y0 + h * .7); } break; }
    case 'table': { const t = new THREE.Mesh(new THREE.CylinderGeometry(14, 18, 10, 6), far); t.scale.z = .35; t.geometry.translate(0, 5, 0); put(t, .05, D + 6); break; }
    case 'obelisk': { const o = new THREE.Group(); o.add(box(.9, 14, .9, accent)); const tp = cone(.65, 1.4, accent, 4); tp.position.y = 14; tp.rotation.y = Math.PI / 4; o.add(tp); put(o, -.1, D - 4, Y0 + 2); break; }
    case 'mosque': { const m = new THREE.Group(); m.add(box(8, 3, 4, accent)); const dm = new THREE.Mesh(new THREE.SphereGeometry(3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), accent); dm.position.y = 3; m.add(dm);
      [-5, 5, -6.5, 6.5].forEach((x, i) => { const mn = new THREE.Mesh(new THREE.CylinderGeometry(.3, .35, 10 - (i > 1 ? 2 : 0), 8), accent); mn.position.set(x, 5 - (i > 1 ? 1 : 0), 0); m.add(mn); const tp = cone(.4, 1.4, accent, 8); tp.position.set(x, 10 - (i > 1 ? 2 : 0), 0); m.add(tp); }); put(m, .06, D - 4, Y0 + 2.5); break; }
    case 'gables': for (let i = 0; i < 100; i++) { const a = (r() - .5) * 6.28, h = 2.6 + r() * 1.6, w = 1.3 + r() * .6; const hs = new THREE.Group(); hs.add(box(w, h, 1.2, near)); const rf = cone(w * .72, 1.6, near, 4); rf.position.y = h; rf.rotation.y = Math.PI / 4; rf.scale.z = .5; hs.add(rf); put(hs, a, D - 3 + r() * 2, Y0 + 1); } break;
    case 'empire': { const e = new THREE.Group(); [[5, 12], [3.8, 6], [2.6, 5], [1.6, 3]].reduce((y, [w, h]) => { const b = box(w, h, w * .8, accent); b.position.y = y; e.add(b); return y + h; }, 0); const sp = new THREE.Mesh(new THREE.CylinderGeometry(.12, .5, 5, 8), accent); sp.position.y = 28.5; e.add(sp); put(e, .1, D - 2, Y0 + 1); break; }
    case 'church': { const c = cone(2.4, 11, accent, 4); c.scale.z = .5; put(c, .05, D - 4, Y0 + 3); break; }
  }
  if (kinds.includes('sea')) { const sea = new THREE.Mesh(new THREE.RingGeometry(14, 140, 96), new THREE.MeshBasicMaterial({ color: bot.clone().lerp(col(night ? '#1C2E58' : '#3E78A8'), .45), fog: false })); sea.rotation.x = -Math.PI / 2; sea.position.y = Y0 + .6; g.add(sea);
  }
  if (lights.length) { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3)); g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: '#FFD98A', size: .32, sizeAttenuation: true, fog: false, transparent: true, opacity: .9 }))); }
  g.scale.set(1.25, 1.5, 1.25); g.renderOrder = -0.5; return g;
}
function tagProp(m, key) { m.userData.posKey = key; const v = S && S.pos && S.pos[key]; if (v) m.position.set(v[0], m.position.y, v[1]); if (S) (S.props || (S.props = [])).push(m); }
function buildGround(scene, snowy, R = 7.2, T = BASE_T) {
  const island = new THREE.Group(), K = R / 7.2;
  const topG = new THREE.CircleGeometry(R, 96, 0, Math.PI * 2); topG.rotateX(-Math.PI / 2);
  const p = topG.attributes.position; const cols = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / R; p.setY(i, (Math.sin(x * .9) * Math.cos(z * .7)) * .08 * (1 - d) - Math.pow(d, 6) * .25);
    const c = lerpC(T.top1, T.top2, (Math.sin(x * 2.1 + z * 1.3) + 1) / 2 * .6).lerp(col(T.soil), Math.pow(d, 8) * .8); if (T.edge && d > .86) c.lerp(col(T.edge), Math.min(1, (d - .86) / .06)); if (snowy) c.lerp(col('#EEF2F4'), .7); cols.push(c.r, c.g, c.b); }
  topG.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); topG.computeVertexNormals();
  const top = new THREE.Mesh(topG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); top.receiveShadow = true; island.add(top);
  const side = new THREE.Mesh(new THREE.CylinderGeometry(R, R * .82, 1.4, 96, 4, true), new THREE.MeshStandardMaterial({ color: T.soil, roughness: 1 })); side.position.y = -.95; side.receiveShadow = true; island.add(side);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(R * .82, 64), new THREE.MeshStandardMaterial({ color: col(T.soil).multiplyScalar(.75), roughness: 1 })); bottom.rotation.x = Math.PI / 2; bottom.position.y = -1.65; island.add(bottom);
  // stepping stones and rocks
  const r = rngOf(7), stoneM = new THREE.MeshStandardMaterial({ color: T.rock, roughness: .95 });
  for (let i = 0, nS = Math.round(9 * K); i < nS; i++) { const t = i / (nS - 1), x = (-5.8 + t * 11.6) * K, z = (Math.sin(t * 3.2) * 1.4 + 2.6) * K; const s = new THREE.Mesh(new THREE.CylinderGeometry(.42, .46, .08, 9), stoneM); s.position.set(x, .02, z); s.rotation.y = r() * 3; s.scale.set(1, 1, .75 + r() * .3); s.receiveShadow = true; s.castShadow = true; tagProp(s, 'stone:' + i); island.add(s); }
  for (let i = 0; i < 5; i++) { const a = r() * Math.PI * 2, rr = (4.5 + r() * 2.2) * K; const k = new THREE.Mesh(new THREE.DodecahedronGeometry(.35 + r() * .45, 1), stoneM); k.position.set(Math.cos(a) * rr, .05, Math.sin(a) * rr); k.scale.y = .6; k.rotation.set(r(), r(), r()); k.castShadow = k.receiveShadow = true; tagProp(k, 'rock:' + i); island.add(k); }
  scene.add(island);
  return island;
}
function buildGrass(scene, U, snowy, mobile, RL = 7.2, T = BASE_T) {
  const R = RL * (T.edge ? .86 : 1) - .2, n = Math.round(Math.min(mobile ? 22000 : 30000, (mobile ? 11000 : 14000) * (R / 7) ** 2)), m = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .9, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.time; sh.uniforms.uWind = U.wind;
    sh.vertexShader = 'uniform float uTime; uniform float uWind; attribute float aCut;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed *= aCut;   // mown blades are gone; they grow back whole
      vec4 ip = instanceMatrix[3]; float h = position.y; float ph = ip.x*.7 + ip.z*.9;
      float sw = (sin(uTime*1.7+ph)*.6 + sin(uTime*2.9+ph*1.7)*.25) * uWind;
      transformed.x += sw*h*h*.32; transformed.z += sw*h*h*.12;`);
  };
  const geo = G.blade.clone(), cut = new Float32Array(n).fill(1), bpos = new Float32Array(n * 2); geo.setAttribute('aCut', new THREE.InstancedBufferAttribute(cut, 1));
  const im = new THREE.InstancedMesh(geo, m, n); im.receiveShadow = true; im.userData.cut = cut; im.userData.pos = bpos;
  const r = rngOf(11);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * R; const x = Math.cos(a) * rr, z = Math.sin(a) * rr; const h = .1 + r() * .2; bpos[i * 2] = x; bpos[i * 2 + 1] = z;
    _q.setFromAxisAngle(UP, r() * Math.PI * 2); _q2.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (r() - .5) * .5); _q.multiply(_q2);
    _m.compose(new THREE.Vector3(x, (Math.sin(x * .9) * Math.cos(z * .7)) * .08 * (1 - rr / RL), z), _q, new THREE.Vector3(1.6, h, 1.6)); im.setMatrixAt(i, _m);
    const c = lerpC(T.g1, T.g2, r()).offsetHSL(0, 0, (r() - .5) * .1); if (snowy) c.lerp(col('#E8EEF0'), .55); im.setColorAt(i, c);
  }
  scene.add(im); return im;
}

/* ---------------- layout: where each entry grows ---------------- */
function weekKey(ts) { const d = new Date(ts); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.toDateString(); }
function dayKey(ts) { return new Date(ts).toDateString(); }
// the island grows in rings: every milestone of entries adds land
const TIERS = [0, 30, 60, 100, 150, 210, 280, 360, 450, 550];
const SPACING = 1.02;
function landTier(n) { let t = 0; while (t + 1 < TIERS.length && n > TIERS[t + 1]) t++; return t; }
function landR(n) { const t = landTier(n), cap = TIERS[t + 1] ?? (n + 60); return Math.max(7.2, SPACING * Math.sqrt(cap) + 1.6); }
function layout(all, R) {
  const seeds = all.filter(e => e.seed), entries = all.filter(e => !e.seed);
  const list = [...entries].sort((a, b) => a.createdAt - b.createdAt);
  const out = [], sp = SPACING;
  list.forEach((e, i) => { const r = rngOf(hash(String(e.id))); const rr = sp * Math.sqrt(i + .6) + (r() - .5) * .35, a = i * 2.39996 + (r() - .5) * .3;
    out.push({ e, kind: e.mood, x: Math.cos(a) * rr, z: Math.sin(a) * rr - .3, rot: r() * Math.PI * 2, at: e.createdAt }); });
  // a birch for every week where all seven days have an entry
  const weeks = new Map(); for (const e of list) { const w = weekKey(e.createdAt); if (!weeks.has(w)) weeks.set(w, new Map()); weeks.get(w).set(dayKey(e.createdAt), e.createdAt); }
  let wi = 0; for (const [w, days] of weeks) if (days.size >= 7) { const a = -2.2 + wi * .9 * 7.2 / R, rr = R - 1; out.push({ tree: true, id: 'tree:' + w, x: Math.cos(a) * rr, z: Math.sin(a) * rr, rot: wi, at: Math.max(...days.values()) }); wi++; }
  for (const e of seeds) { const r = rngOf(hash(String(e.id))); const a = r() * Math.PI * 2, rr = R - .85 + r() * .45; out.push({ e, kind: e.mood, seed: true, x: Math.cos(a) * rr, z: Math.sin(a) * rr, rot: r() * 6.28, at: e.createdAt }); }
  const P = (S && S.pos) || {}; for (const o of out) { const k = o.tree ? o.id : String(o.e.id), v = P[k]; if (v) { o.x = v[0]; o.z = v[1]; } }
  return out;
}

/* ---------------- neighbour islands ---------------- */
function island(moods, seed) {
  const g = new THREE.Group(), r = rngOf(seed);
  const top = new THREE.Mesh(new THREE.CircleGeometry(1.35, 28).rotateX(-Math.PI / 2), mat('nbGrass', { color: '#7DB04E', side: THREE.FrontSide })); top.receiveShadow = true; g.add(top);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.25, .16, 28, 1, true), mat('nbRim', { color: '#6A9A42' })); rim.position.y = -.08; g.add(rim);
  const under = new THREE.Mesh(new THREE.SphereGeometry(1.27, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('nbSoil2', { color: '#A27A55', side: THREE.FrontSide, roughness: .9, emissive: '#2A1E14' })); under.scale.y = .62; under.position.y = -.15; g.add(under);
  for (let i = 0; i < 4; i++) { const a = r() * 6.28; const rk = new THREE.Mesh(G.toyBall || (G.toyBall = new THREE.SphereGeometry(1, 20, 14)), mat('nbRock', { color: '#B8AFA2', roughness: .9 })); rk.scale.set(.18, .13, .16); rk.position.set(Math.cos(a) * .95, -.42 - r() * .2, Math.sin(a) * .95); g.add(rk); }
  moods.slice(0, 3).forEach((m, i) => { const p = (PLANTS[m] || PLANTS.calm)(r, { wet: false, sun: true, snow: false, wind: .2, fog: false }); const a = i / 3 * 6.28 + r(), rr = i ? .65 : 0; p.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr); p.scale.setScalar(.42); g.add(p); });
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function labelSprite(text) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = '500 44px Jost, system-ui, sans-serif'; x.font = f;
  const w = Math.ceil(x.measureText(text).width) + 56; c.width = w; c.height = 84; x.font = f;
  x.fillStyle = 'rgba(255,255,255,.92)'; x.beginPath(); x.roundRect(2, 2, w - 4, 80, 40); x.fill();
  x.fillStyle = '#141414'; x.textBaseline = 'middle'; x.fillText(text, 28, 44);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, fog: false })); sp.scale.set(w / 84 * .62, .62, 1); sp.renderOrder = 10; return sp;
}
function setNeighbors(list) { if (S && S.bare) return;
  if (!S) return; S.nbList = list || [];
  for (const n of S.isles) S.scene.remove(n.obj); S.isles = [];
  const K = Math.max(1, S.R / 7.2);
  const many = S.nbList.length > 4;
  S.nbList.slice(0, 48).forEach((n, i) => {
    const obj = island(n.moods, hash(n.key)); let a, R, y, sc;
    if (!many) { a = [-2.35, -1.05, -1.75, -.45][i]; R = [14, 14, 17.5, 17][i] * K; y = [1.7, 2, 3, 2.8][i] * K; sc = 1.15; }
    else { const rr = rngOf(hash(n.key)), ring = i % 3; a = -Math.PI / 2 + i * 2.39996 + (rr() - .5) * .3; R = (S.R + 7 + ring * 4.5 + rr() * 2.5) * Math.max(1, K * .9); y = (2 + ring * 1.6 + rr() * 2.2) * Math.sqrt(K); sc = 1.05 - ring * .12; }
    obj.position.set(Math.cos(a) * R, y, Math.sin(a) * R); obj.userData.neighbor = n.key; obj.scale.setScalar(sc * Math.sqrt(K));
    if (n.label) { const lb = labelSprite(n.label); lb.position.y = 1.9; lb.userData.isLabel = true; lb.visible = !many || i < 6; obj.userData.label = lb; obj.userData.labelOn = lb.visible; obj.add(lb); }
    S.scene.add(obj); S.isles.push({ obj, base: obj.position.y, ph: i * 1.7 });
  });
}

/* ---------------- public API ---------------- */
function mount(opts) {
  unmount();
  const { el, entries, sky, cond, slot, onPick } = opts;
  const mobile = Math.min(innerWidth, innerHeight) < 700;
  const page = el.querySelector('canvas');
  if (keep) { for (const a of page.attributes) keep.canvas.setAttribute(a.name, a.value); page.replaceWith(keep.canvas); }
  const canvas = keep ? keep.canvas : page;
  const renderer = keep ? keep.renderer : new THREE.WebGLRenderer({ canvas, antialias: true, alpha: !!opts.bare, powerPreference: 'high-performance' });
  if (opts.bare) renderer.setClearColor(0x000000, 0);
  keep = { renderer, canvas };
  const off = new AbortController(), on = (type, fn) => canvas.addEventListener(type, fn, { signal: off.signal });   // this mount's listeners, removed on unmount
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 2.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = slot === 'night' ? 1.3 : 1.22;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, .5, 220); camera.position.set(0, 8.5, 15.5);
  const controls = new OrbitControls(camera, canvas); controls.target.set(0, .6, 0); controls.enableDamping = true; controls.dampingFactor = .07; controls.enablePan = false;
  controls.minDistance = 5; controls.maxDistance = 26; controls.maxPolarAngle = 1.38; controls.minPolarAngle = .25; controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches; controls.autoRotateSpeed = .35;
  controls.addEventListener('start', () => { controls.autoRotate = false; if (S) { S.userMoved = true; S.touchT = performance.now(); } });

  const skyCols = sky; if (!opts.bare) scene.add(makeSky(sky)); if (!opts.bare) scene.fog = new THREE.Fog(col(sky[2]), cond === 'fog' ? 12 : 26, cond === 'fog' ? 40 : 90);
  const night = slot === 'night', warm = slot === 'dawn' || slot === 'dusk';
  const hemi = new THREE.HemisphereLight(col(sky[1]).lerp(col('#ffffff'), .4), col('#8A7458'), night ? 1.25 : 1.45); scene.add(hemi);
  const sun = new THREE.DirectionalLight(night ? '#AFC3FF' : warm ? '#FFC58A' : '#FFF4DE', night ? 1.45 : /cloudy|rain|storm|fog/.test(cond) ? 1.75 : 2.8);
  sun.position.set(night ? -6 : 7, warm ? 4.5 : 11, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; scene.add(sun);

  const U = { time: { value: 0 }, wind: { value: cond === 'storm' ? 1.4 : cond === 'rain' ? .8 : .45 } };

  // live weather above the garden
  const fx = new THREE.Group(); scene.add(fx); let rain = null, snow = null;
  const nClouds = opts.bare ? 0 : { clear: 0, partly: 4, cloudy: 9, fog: 5, rain: 8, snow: 7, storm: 9 }[cond] ?? 3;
  const ct = cloudTex(), cloudCol = /rain|storm/.test(cond) ? '#9AA0AE' : night ? '#8C93AA' : '#FFFFFF';
  for (let i = 0; i < nClouds; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, color: cloudCol, transparent: true, opacity: cond === 'storm' ? .95 : .85, depthWrite: false, fog: false })); sp.position.set(-12 + Math.random() * 24, 9 + Math.random() * 4, -10 + Math.random() * 14); sp.scale.set(7 + Math.random() * 5, 4 + Math.random() * 2, 1); sp.userData.v = .2 + Math.random() * .3; fx.add(sp); }
  if (/rain|storm/.test(cond)) { const n = mobile ? 900 : 1600, pos = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const x = (Math.random() - .5) * 18, y = Math.random() * 12, z = (Math.random() - .5) * 18; pos.set([x, y, z, x - .04, y - .35, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#CFE0FF', transparent: true, opacity: .45 })); fx.add(rain); }
  if (cond === 'snow') { const n = mobile ? 900 : 1500, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) pos.set([(Math.random() - .5) * 18, Math.random() * 12, (Math.random() - .5) * 18], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); snow = new THREE.Points(g, new THREE.PointsMaterial({ size: .12, map: dotTex(), transparent: true, depthWrite: false, color: '#fff' })); fx.add(snow); }
  if (night && /clear|partly/.test(cond)) { const n = 500, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = .15 + Math.random() * 1.2, R = 80; pos.set([Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); fx.add(new THREE.Points(g, new THREE.PointsMaterial({ size: .6, map: dotTex(), transparent: true, depthWrite: false, fog: false, color: '#FFF3C9' }))); }

  let flies = null;
  if (night && !/rain|storm|snow/.test(cond)) { const n = 40, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * 6; pos.set([Math.cos(a) * rr, .4 + Math.random() * 1.6, Math.sin(a) * rr], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); flies = new THREE.Points(g, new THREE.PointsMaterial({ size: .22, map: dotTex(), transparent: true, depthWrite: false, color: '#FFE38A', blending: THREE.AdditiveBlending })); flies.userData.base = pos.slice(); fx.add(flies);
    const lamp = new THREE.PointLight('#FFD58A', 6, 9, 1.6); lamp.position.set(0, 2.2, 0); scene.add(lamp); }
  const plants = new THREE.Group(); scene.add(plants);
  const decorG = new THREE.Group(); scene.add(decorG);
  S = { renderer, scene, camera, controls, U, plants, rain, snow, fx, sun, hemi, cond, el, onPick, onNeighbor: opts.onNeighbor, onGrow: opts.onGrow, onDecor: opts.onDecor, off, isles: [], items: [], byId: new Map(), time: Date.now(), raf: 0, last: performance.now(), mobile, R: 0, night, decorG, decor: new Map(), edit: null, anim: null, mowCells: opts.mow || {}, pos: opts.pos || {}, theme: themeFor(opts.place), skyCols, bare: !!opts.bare };
  if (opts.bare) { controls.autoRotateSpeed = 1.1; controls.enableZoom = false; }
  setBackdrop();
  setEntries(entries); setDecor(opts.decor || []); setNeighbors(opts.neighbors); S.ready = true;
  const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); const asp = w / h; camera.fov = asp < .75 ? 46 : 34; camera.updateProjectionMatrix(); S.asp = asp; S.vw = w; S.vh = h; fitCamera(); });
  ro.observe(el); S.ro = ro;

  // tap a plant to read its entry
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(); let down = null;
  const ground = new THREE.Plane(UP, 0), gp = new THREE.Vector3();
  const setRay = e => { const b = canvas.getBoundingClientRect(); v2.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); ray.setFromCamera(v2, camera); };
  const decorAt = () => { const h = ray.intersectObjects(S.decorG.children, true)[0]; let o = h && h.object; while (o && !o.userData.decorId && o.parent) o = o.parent; return o && o.userData.decorId; };
  let drag = null;
  const mowRay = e => { setRay(e); if (!ray.ray.intersectPlane(ground, gp)) return null; const r = Math.hypot(gp.x, gp.z); if (r > S.R - .3) return null; return gp; };
  on('pointerdown', e => { down = [e.clientX, e.clientY];
    if (S.anim) return;
    if (S.mow) { const p = mowRay(e); if (p) { S.mow.pid = e.pointerId; controls.enabled = false; canvas.setPointerCapture(e.pointerId); mowAt(p.x, p.z); } return; }
    if (S.fish) { if (reel()) return; setRay(e); const wp = new THREE.Plane(UP, .32), hp = new THREE.Vector3(); if (ray.ray.intersectPlane(wp, hp)) { const d = Math.hypot(hp.x, hp.z); if (d > S.R + .3 && d < S.R + 9 && (!S.fish.bob || S.fish.state === 'idle')) castAt(hp); else if (d <= S.R + .3) S.fish.cb && S.fish.cb('land'); } return; }
    if (S.arrange) { setRay(e); const roots = [...plants.children, ...(S.props || []), ...S.decorG.children]; const h = ray.intersectObjects(roots, true)[0]; let o = h && h.object;
      while (o && !o.userData.posKey && !o.userData.decorId && o.parent) o = o.parent;
      if (o && (o.userData.posKey || o.userData.decorId)) { drag = { arr: o, pid: e.pointerId }; controls.enabled = false; canvas.setPointerCapture(e.pointerId); S.arrange.sel = o; } return; }
    if (S.edit) { setRay(e); const id = decorAt(); if (id) { selectDecor(id); drag = { id, pid: e.pointerId }; controls.enabled = false; canvas.setPointerCapture(e.pointerId); } } });
  on('pointermove', e => {
    if (!S.mow && !drag && e.pointerType === 'mouse') { setRay(e); const ih = ray.intersectObjects(S.isles.map(i => i.obj), true)[0]; let q = ih && ih.object; while (q && !q.userData.neighbor && q.parent) q = q.parent;
      for (const it of S.isles) { const lb = it.obj.userData.label; if (lb) lb.visible = it.obj.userData.labelOn || it.obj === q; } canvas.style.cursor = q ? 'pointer' : ''; }
    if (S.mow) { const p = mowRay(e); if (S.mowRing) { S.mowRing.visible = !!p; if (p) S.mowRing.position.set(p.x, .04, p.z); } if (p && S.mow.pid === e.pointerId) mowAt(p.x, p.z); return; }
    if (!drag || e.pointerId !== drag.pid) return;
    if (drag.arr) { setRay(e); if (!ray.ray.intersectPlane(ground, gp)) return; const lim = S.R - .6, rr = Math.hypot(gp.x, gp.z); if (rr > lim) gp.multiplyScalar(lim / rr);
      const o = drag.arr; o.position.x = gp.x; o.position.z = gp.z; drag.moved = true;
      if (o.userData.decorId) { const d = S.decor.get(o.userData.decorId); if (d) { d.item.x = gp.x; d.item.z = gp.z; } }
      else { S.pos = S.pos || {}; S.pos[o.userData.posKey] = [+gp.x.toFixed(2), +gp.z.toFixed(2)]; const L = (S.lay || []).find(l => (l.tree ? l.id : String(l.e && l.e.id)) === o.userData.posKey); if (L) { L.x = gp.x; L.z = gp.z; } }
      return; } setRay(e); if (!ray.ray.intersectPlane(ground, gp)) return;
    const d = S.decor.get(drag.id); if (!d) return; const lim = S.R - .9, r = Math.hypot(gp.x, gp.z); if (r > lim) gp.multiplyScalar(lim / r);
    d.item.x = gp.x; d.item.z = gp.z; d.obj.position.set(gp.x, 0, gp.z); drag.moved = true; });
  const endDrag = () => { if (!drag) return; const m = drag.moved, a = drag.arr; drag = null; controls.enabled = true; if (!m) return; if (a) { if (a.userData.decorId) emitDecor(); else if (S.arrange && S.arrange.onChange) S.arrange.onChange({ ...S.pos }); } else emitDecor(); };
  on('pointercancel', endDrag);
  on('pointerup', e => { if (S.arrange) { endDrag(); return; } if (S.mow) { if (S.mow.pid === e.pointerId) { S.mow.pid = null; controls.enabled = true; S.mow.onChange && S.mow.onChange(tidyness(), true); } return; }
    const wasDrag = drag; endDrag(); if (wasDrag) return; if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || S.anim) return; setRay(e);
    if (S.edit) { const id = decorAt(); selectDecor(id || null); return; }
    if (S.guest && ray.intersectObject(S.guest.obj, true)[0]) { const g = S.guest; g.jump = 1; sfx('boing'); residentSayOn(g, g.say[(g.sayI = ((g.sayI ?? -1) + 1) % Math.max(1, g.say.length))] || 'Hi!'); return; }
    if (S.res && ray.intersectObject(S.res.obj, true)[0]) { pokeResident(); return; }
    const ih = ray.intersectObjects(S.isles.map(i => i.obj), true)[0]; if (ih) { let q = ih.object; while (q && !q.userData.neighbor && q.parent) q = q.parent; if (q && q.userData.neighbor && S.onNeighbor) { S.onNeighbor(q.userData.neighbor); return; } }
    const hit = ray.intersectObjects(plants.children, true)[0]; let o = hit && hit.object; while (o && !o.userData.entry && o.parent) o = o.parent; if (o && o.userData.entry && S.onPick) { sfx('pop'); S.onPick(o.userData.entry); return; }
    const me = S.guest || (!S.visiting && !S.hostLive && S.res); if (me && ray.ray.intersectPlane(ground, gp)) { const lim = S.R - .45, rr = Math.hypot(gp.x, gp.z); if (rr < S.R + .2) { if (rr > lim) gp.multiplyScalar(lim / rr); me.tgt = new THREE.Vector3(gp.x, 0, gp.z); me.go = true; me.idle = 0; me.fishing = false; sfx('step'); tapMark(gp.x, gp.z); } } });
  function tapMark(x, z) { const m = new THREE.Mesh(new THREE.RingGeometry(.12, .2, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, .05, z); scene.add(m); const t0 = performance.now();
    const f = () => { const k = (performance.now() - t0) / 600; if (k >= 1 || !S) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); return; } m.scale.setScalar(1 + k * 1.5); m.material.opacity = .9 * (1 - k); requestAnimationFrame(f); }; requestAnimationFrame(f); }

  const loop = t => {
    if (!S || !canvas.isConnected) { unmount(); return; }
    const dt = Math.min(.05, (t - S.last) / 1000); S.last = t; S.U.time.value += dt;
    if (S.anim) stepAnim(t); else controls.update();
    if (S.rush) stepRush(t, dt);
    stepResident(dt); stepClips(dt); S.decorG.traverse(o => { if (o.userData.spin) o.rotation.z += dt * 1.2; }); if (S.fish) stepFish(dt);
    if (S.landAnim) { const k = Math.min(1, (t - S.landAnim.t0) / 1800), e = 1 - Math.pow(1 - k, 3), sc = S.landAnim.from + (1 - S.landAnim.from) * e; S.landG.scale.set(sc, 1, sc); if (k >= 1) S.landAnim = null; }
    if (S.selRing) { S.selRing.material.opacity = .55 + Math.sin(S.U.time.value * 5) * .3; }
    for (const it of S.items) { const o = it.obj; if (!o.visible) continue; let k = it.target;
      let sy = 1, sx = 1;
      if (it.appear) { const p = Math.max(0, Math.min(1, (t - it.appear) / 1800));
        if (t < it.appear) { o.scale.setScalar(.001); continue; }
        // rises out of the ground (first 45%), stretched tall, then a springy settle
        const a = Math.min(1, p / .45), rise = 1 - Math.pow(1 - a, 3);
        o.position.y = (rise - 1) * 1.2;
        if (p < .45) { sy = .35 + .95 * rise; sx = .45 + .5 * rise; }
        else { const q = (p - .45) / .55, w = Math.sin(q * Math.PI * 2.5) * Math.pow(1 - q, 2); sy = 1 + .3 * w; sx = 1 - .15 * w; }
        if (p >= 1) { it.appear = 0; o.position.y = 0; sy = sx = 1; } }
      o.scale.set(k * sx, k * sy, k * sx); o.rotation.z = it.lean + Math.sin(S.U.time.value * 1.3 + it.ph) * .02 * S.U.wind.value; }
    for (const n of S.isles) { n.obj.position.y = n.base + Math.sin(S.U.time.value * .6 + n.ph) * .18; n.obj.rotation.y += dt * .05; }
    if (S.sparkMat) S.sparkMat.opacity = .55 + Math.sin(S.U.time.value * 2.4) * .35;
    for (const c of fx.children) if (c.isSprite) { c.position.x += c.userData.v * dt; if (c.position.x > 14) c.position.x = -14; }
    if (rain) { const p = rain.geometry.attributes.position; for (let i = 0; i < p.count; i += 2) { let y = p.getY(i) - dt * 14; if (y < 0) y += 12; p.setY(i, y); p.setY(i + 1, y - .35); } p.needsUpdate = true; }
    if (snow) { const p = snow.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * .9; if (y < 0) y += 12; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(S.U.time.value + i) * dt * .15); } p.needsUpdate = true; }
    if (flies) { const p = flies.geometry.attributes.position, b = flies.userData.base, tt = S.U.time.value; for (let i = 0; i < p.count; i++) { p.setXYZ(i, b[i * 3] + Math.sin(tt * .6 + i) * .4, b[i * 3 + 1] + Math.sin(tt * .9 + i * 1.7) * .25, b[i * 3 + 2] + Math.cos(tt * .5 + i * .7) * .4); } p.needsUpdate = true; flies.material.opacity = .7 + Math.sin(tt * 3) * .3; }
    if (S.cond === 'storm') { const f = Math.random() < .004 ? 3 : 0; S.hemi.intensity += ((f || .9) - S.hemi.intensity) * (f ? 1 : .15); }
    renderer.render(scene, camera); S.raf = requestAnimationFrame(loop);
  };
  S.raf = requestAnimationFrame(loop);
}
function fitCamera() {
  if (!S) return; const { camera, controls } = S, asp = S.asp || 1, K = S.R / 7.2;
  const baseFov = asp < .75 ? 46 : 34, hv = baseFov * Math.PI / 360, hh = Math.atan(Math.tan(hv) * asp), dist = Math.max(13 * K, S.R * 1.05 / Math.tan(hv), S.R * (asp < .75 ? .9 : 1.12) / Math.tan(hh));
  // orbit around the island's centre; lift the picture with a view offset so the bottom card doesn't cover it
  S.homeTgt = new THREE.Vector3(0, .4, 0);
  if (S.vw && S.vh) { const lift = Math.round(S.vh * (asp < .75 ? .1 : .07)); camera.setViewOffset(S.vw, S.vh, 0, lift, S.vw, S.vh); camera.updateProjectionMatrix(); } if (!S.anim && !S.visitAnim) controls.target.copy(S.homeTgt);
  S.homeDist = dist; S.homeDir = new THREE.Vector3(0, asp < .75 ? .78 : .5, 1).normalize();
  controls.maxDistance = dist * 1.6; controls.minDistance = 5;
  if (S.anim) return;
  const dir = S.userMoved ? camera.position.clone().sub(controls.target).normalize() : S.homeDir.clone(); camera.position.copy(controls.target).add(dir.multiplyScalar(dist));
}
function setLand(R) {
  const grow = S.R && R > S.R && S.ready, T = S.theme || BASE_T; S.props = [];
  if (S.landG) { S.scene.remove(S.landG); S.landG.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  const g = new THREE.Group(), snowy = S.cond === 'snow'; g.add(buildGround(new THREE.Group(), snowy, R, T)); S.grass = buildGrass(new THREE.Group(), S.U, snowy, S.mobile, R, T); g.add(S.grass); indexGrass(); applyMow();
  if (T.accent) { const rr = rngOf(hash(T.accent + R)); [2.35, 2.95, 1.75].slice(0, R > 9 ? 3 : 2).forEach((a, i) => { const t = accentTree(T.accent, rr); const d = R - (T.edge ? 1.4 : 1.1); t.position.set(Math.cos(a) * d, 0, Math.sin(a) * d - .2); t.rotation.y = rr() * 6; t.scale.setScalar(.7 + rr() * .2 - i * .08); g.add(t); }); }
  S.scene.add(g); S.landG = g;
  const sc = S.sun.shadow.camera, e = R + 2; Object.assign(sc, { left: -e, right: e, top: e, bottom: -e, far: 40 + R * 2 }); sc.updateProjectionMatrix();
  if (grow) S.landAnim = { t0: performance.now(), from: S.R / R };
  const prev = S.R; S.R = R; fitCamera(); if (S.nbList) setNeighbors(S.nbList);
  return grow && prev;
}
function setEntries(entries) { _setEntries(entries); applyHarvest(); }
function _setEntries(entries) {
  if (!S) return;
  const nE = entries.filter(e => !e.seed).length, R = landR(nE);
  if (R !== S.R) { const grew = setLand(R); if (grew && !S.visiting && S.onGrow) S.onGrow(landTier(nE), R); }
  S.lay = layout(entries, R);
  const keep = new Set(); let fresh = null;
  for (const L of S.lay) {
    const id = (L.tree ? L.id : String(L.e.id)) + (L.e && L.e.metooCount ? ':w' + Math.min(5, L.e.metooCount) : ''); keep.add(id);
    if (S.byId.has(id)) { S.byId.get(id).L = L; continue; }
    const r = rngOf(hash(id)); let obj, wx = { wet: false, sun: true, snow: false, wind: .2, fog: false };
    if (L.tree) { obj = birch(r); obj.userData.entry = { tree: true, id: L.id, mood: 'tree' }; } else { wx = wxOf(L.e); obj = (PLANTS[L.kind] || PLANTS.calm)(r, wx); obj.userData.entry = L.e; }
    if (!L.tree) { const pad = new THREE.Mesh(new THREE.CircleGeometry(.42, 20).rotateX(-Math.PI / 2), mat('pad', { color: '#6B5038', side: THREE.FrontSide, roughness: 1 })); pad.position.y = .012; pad.receiveShadow = true; obj.add(pad); }
    obj.userData.posKey = L.tree ? L.id : String(L.e.id); obj.position.set(L.x, 0, L.z); obj.rotation.y = L.rot; obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    let sizeK = L.tree ? 1 : (1.45 + Math.min(240, (L.e.text || '').length) / 240 * .45) * ({ radiant: .95, calm: 1.25, cozy: 1.15, foggy: 1.05, blue: 1.2, stormy: 1.2 }[L.kind] || 1);
    if (L.seed) sizeK *= .62;
    const water = L.tree ? 0 : (L.e.metooCount || 0); sizeK *= 1 + Math.min(.35, water * .07);
    if (water > 0) { const n = Math.min(14, 4 + water * 2), pos = new Float32Array(n * 3); for (let k = 0; k < n; k++) pos.set([(r() - .5) * .9, .5 + r() * 1.1, (r() - .5) * .9], k * 3);
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); S.sparkMat ||= new THREE.PointsMaterial({ size: .16, map: dotTex(), color: '#BFE6FF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      obj.add(new THREE.Points(pg, S.sparkMat)); }
    const it = { obj, L, size: sizeK, lean: L.tree ? 0 : (wx.wind > .6 ? .12 : 0) * (r() < .5 ? 1 : -1), ph: r() * 6, target: 1, appear: Date.now() - L.at < 120000 ? performance.now() + 700 : 0 };
    S.plants.add(obj); S.items.push(it); S.byId.set(id, it);
    if (it.appear && !L.tree && !S.visiting) { sproutFx(L.x, L.z, 550); fresh = L; }
  }
  for (const [id, it] of S.byId) if (!keep.has(id)) { S.plants.remove(it.obj); S.byId.delete(id); S.items = S.items.filter(x => x !== it); }
  if (!S.scrubbed) S.time = Math.max(S.time, Date.now());
  if (fresh) focusSprout(fresh.x, fresh.z);
  setTime(S.time, true);
}
function setTime(ts, quiet) {
  if (!S) return; if (!quiet) S.scrubbed = ts < Date.now() - 2 * 3600e3; const prev = S.time; S.time = ts; const now = performance.now();
  for (const it of S.items) {
    const at = it.L.at, show = at <= ts; const was = it.obj.visible;
    it.obj.visible = show; if (!show) continue;
    const age = (ts - at) / 864e5, grow = it.L.tree ? .6 + .4 * Math.min(1, age / 10) : .78 + .22 * Math.min(1, age / 3);
    it.target = grow * it.size;
    if (!quiet && !was && ts >= prev) it.appear = now;
  }
}
/* ---------------- a new entry: glow, ring and sparkles where the plant grows ---------------- */
function sproutFx(x, z, delay) {
  if (!S) return; const scene = S.scene, g = new THREE.Group(); g.position.set(x, 0, z); g.visible = false; scene.add(g);
  const add = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const ring = new THREE.Mesh(new THREE.RingGeometry(.34, .46, 48).rotateX(-Math.PI / 2), add('#FFE7A0')); ring.position.y = .06; g.add(ring);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(.34, .4, 48).rotateX(-Math.PI / 2), add('#FFFFFF')); ring2.position.y = .07; g.add(ring2);
  S.fxDot ||= dotTex();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: S.fxDot, color: '#FFF1C2', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); glow.position.y = .9; glow.scale.setScalar(3.6); g.add(glow);
  if (!S.fxBeam) { const c = document.createElement('canvas'); c.width = 4; c.height = 128; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); x.fillStyle = gr; x.fillRect(0, 0, 4, 128); S.fxBeam = new THREE.CanvasTexture(c); }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.55, .8, 6, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#FFE39A', map: S.fxBeam, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); beam.position.y = 3; g.add(beam);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(.18, .3, 6, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#FFFFFF', map: S.fxBeam, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); core.position.y = 3; g.add(core);
  const n = 40, pos = new Float32Array(n * 3), vel = [];
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, r0 = Math.random() * .3; pos.set([Math.cos(a) * r0, .15 + Math.random() * .3, Math.sin(a) * r0], i * 3); vel.push([Math.cos(a) * (.3 + Math.random() * .5), .9 + Math.random() * 1.3, Math.sin(a) * (.3 + Math.random() * .5)]); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pm = new THREE.PointsMaterial({ size: .2, map: S.fxDot, color: '#FFF6D8', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }); const pts = new THREE.Points(pg, pm); g.add(pts);
  const start = performance.now() + (delay || 0), dur = 3000, base = pos.slice();
  const f = () => { if (!S) return; const k = (performance.now() - start) / dur;
    if (k < 0) { requestAnimationFrame(f); return; }
    if (k >= 1) { scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); return; }
    g.visible = true; const out = 1 - Math.pow(1 - k, 3);
    ring.scale.setScalar(1 + out * 3.2); ring.material.opacity = .95 * (1 - k);
    const k2 = Math.max(0, k - .15) / .85; ring2.scale.setScalar(1 + (1 - Math.pow(1 - k2, 3)) * 2.2); ring2.material.opacity = k > .15 ? .7 * (1 - k2) : 0;
    beam.material.opacity = (k < .12 ? k / .12 : Math.max(0, 1 - (k - .12) / .7)) ; beam.scale.set(1 - k * .35, .6 + out * .5, 1 - k * .35); core.material.opacity = beam.material.opacity * .9; core.scale.copy(beam.scale);
    glow.material.opacity = (k < .2 ? k / .2 : 1 - (k - .2) / .8) ; glow.scale.setScalar(3.6 + out * 1.6);
    const p = pg.attributes.position; for (let i = 0; i < n; i++) { const v = vel[i]; p.setXYZ(i, base[i * 3] + v[0] * out, base[i * 3 + 1] + v[1] * out, base[i * 3 + 2] + v[2] * out); } p.needsUpdate = true;
    pm.opacity = k < .1 ? k / .1 : 1 - (k - .1) / .9;
    requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
/* ---------------- after a check-in: lean in to the new plant, then go back ---------------- */
function focusSprout(x, z) {
  if (!S || S.anim || S.visitAnim || S.arrange || S.mow || S.edit || S.fish || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const { camera, controls } = S, p0 = camera.position.clone(), t0 = controls.target.clone(), auto = controls.autoRotate, since = performance.now();
  const tgt = new THREE.Vector3(x, .7, z), dir = p0.clone().sub(t0).normalize(), dist = p0.distanceTo(t0) * .58;
  animCam(tgt.clone().add(dir.multiplyScalar(dist)), tgt, 1100, 'inOut', () => {
    setTimeout(() => { if (!S || S.anim || (S.touchT || 0) > since) return; animCam(p0, t0, 1400, 'inOut', () => { controls.autoRotate = auto; }); }, 1900); });
}
/* ---------------- camera moves: fly to a neighbour, arrive at a garden ---------------- */
const ease = { inOut: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, in: k => k * k * k, out: k => 1 - Math.pow(1 - k, 3) };
function animCam(toPos, toTgt, dur, curve, done, fovTo) {
  const { camera, controls } = S; controls.autoRotate = false;
  S.anim = { t0: performance.now(), dur, p0: camera.position.clone(), t0v: controls.target.clone(), p1: toPos, t1: toTgt, f0: camera.fov, f1: fovTo ?? camera.fov, curve, done };
}
function stepAnim(t) {
  const a = S.anim, k = Math.min(1, (t - a.t0) / a.dur), e = (ease[a.curve] || ease.inOut)(k), { camera, controls } = S;
  camera.position.lerpVectors(a.p0, a.p1, e); controls.target.lerpVectors(a.t0v, a.t1, e); camera.fov = a.f0 + (a.f1 - a.f0) * e; camera.updateProjectionMatrix(); camera.lookAt(controls.target);
  if (k >= 1) { S.anim = null; controls.update(); a.done && a.done(); }
}
function flyTo(key, done) {
  if (!S) return; const isle = S.isles.find(i => i.obj.userData.neighbor === key); if (!isle) { done && done(); return; }
  const p = isle.obj.position.clone(), dir = S.camera.position.clone().sub(p).setY(0).normalize();
  const to = p.clone().add(dir.multiplyScalar(1.4)).add(new THREE.Vector3(0, .9, 0));
  S.flying = true; animCam(to, p, 1150, 'in', () => { S.flying = false; done && done(); }, S.camera.fov + 14);
}
function arrive(done) {
  if (!S) return; const { camera, controls } = S; const tgt = S.homeTgt.clone();
  camera.fov = (S.asp || 1) < .75 ? 46 : 34; const base = camera.fov; S.anim = null; fitCamera(); const tgt2 = S.homeTgt.clone(); tgt.copy(tgt2);
  camera.position.set(0, S.homeDist * 1.9, S.homeDist * .25); controls.target.copy(tgt); camera.fov = base + 16; camera.updateProjectionMatrix(); camera.lookAt(tgt); S.userMoved = false;
  const dir = S.homeDir.clone().applyAxisAngle(UP, -.5);
  animCam(tgt.clone().add(dir.multiplyScalar(S.homeDist)), tgt, 1700, 'out', () => { controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches; done && done(); }, base);
}
function visit(on) { if (S) S.visiting = !!on; }
function setBackdrop() { if (S.bare) return; if (S.back) { S.scene.remove(S.back); S.back.traverse(o => o.geometry && o.geometry.dispose()); } S.back = buildBackdrop(S.theme.sky, S.skyCols); S.scene.add(S.back); }
function setTheme(o) { if (!S) return; S.theme = themeFor(o); setBackdrop(); if (S.R) { const R = S.R; S.R = 0; setLand(R); S.landAnim = null; } }
function puffTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), r = rngOf(5);
  const puffs = []; for (let i = 0; i < 48; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 72; puffs.push([128 + Math.cos(a) * d * 1.3, 138 + Math.sin(a) * d * .55 - r() * 18, 24 + r() * 36]); }
  puffs.sort((p, q) => q[1] - p[1]);
  for (const [gx, gy, rr] of puffs) { const g = x.createRadialGradient(gx - rr * .2, gy - rr * .35, rr * .05, gx, gy, rr);
    g.addColorStop(0, 'rgba(255,255,255,.98)'); g.addColorStop(.5, gy < 128 ? 'rgba(252,252,255,.85)' : 'rgba(226,231,242,.8)'); g.addColorStop(.85, 'rgba(214,220,234,.35)'); g.addColorStop(1, 'rgba(214,220,234,0)');
    x.fillStyle = g; x.beginPath(); x.arc(gx, gy, rr, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function cloudRush(on) {
  if (!S) return;
  if (on) { if (S.rush && S.rush.on) return; if (S.rush) S.camera.remove(S.rush.g);
    const g = new THREE.Group(), tex = S.puff ||= puffTex(), tint = S.night ? '#CDD0E6' : '#FFFFFF';
    for (let i = 0; i < 38; i++) { const m = new THREE.SpriteMaterial({ map: tex, color: tint, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false }); m.rotation = (Math.random() - .5) * .5;
      const sp = new THREE.Sprite(m); sp.position.set((Math.random() - .5) * 11, (Math.random() - .5) * 6.5, -1.2 - Math.random() * 15); const k = 3.2 + Math.random() * 3.5; sp.scale.set(k * 1.6, k, 1); sp.renderOrder = 30; sp.userData.v = 7 + Math.random() * 7; g.add(sp); }
    if (!S.camera.parent) S.scene.add(S.camera); S.camera.add(g); S.rush = { g, t0: performance.now(), on: true };
  } else if (S.rush && S.rush.on) { S.rush.on = false; S.rush.t1 = performance.now(); }
}
function stepRush(t, dt) {
  const R = S.rush; if (!R) return; const fadeIn = Math.min(1, (t - R.t0) / 700), fadeOut = R.on ? 1 : Math.max(0, 1 - (t - R.t1) / 1500);
  for (const sp of R.g.children) { sp.position.z += sp.userData.v * dt * (R.on ? 1 : .6); if (sp.position.z > -.6) { sp.position.z -= 15; sp.position.x = (Math.random() - .5) * 11; sp.position.y = (Math.random() - .5) * 6.5; }
    const near = Math.min(1, (-sp.position.z - .6) / 1.6), far = Math.min(1, (16.5 + sp.position.z) / 4); sp.material.opacity = .92 * fadeIn * fadeOut * near * far; }
  if (!R.on && fadeOut <= 0) { S.camera.remove(R.g); S.rush = null; }
}

/* ---------------- the little resident ---------------- */
const HAIR = ['#3A2A22', '#1E1A1A', '#7A4A2A', '#C8925A', '#8A3A2A', '#E3C27A'], SHIRT = ['#E8735A', '#5B8FD6', '#F2C14E', '#7FB685', '#B48AD6', '#F09BB4', '#F4F1EA'];
const SKIN = ['#F7DDC6', '#F4D6BC', '#E9C29E', '#D6A57E', '#B98160', '#8A5A3E'];
function buildResident(seed, look) {
  const r = rngOf(hash(String(seed || 'me'))), g = new THREE.Group(), body = new THREE.Group(); g.add(body); look = look || {};
  const skinC = look.skin || SKIN[1 + (r() * 3 | 0)], skin = mat('skin' + skinC, { color: skinC, roughness: .7 });
  const hairC = look.hair || HAIR[r() * HAIR.length | 0], shirtC = look.shirt || SHIRT[r() * SHIRT.length | 0];
  const style = look.style || (r() < .5 ? 'bun' : 'short'), pantsC = look.pants || '#4A5368';
  const hair = mat('hair' + hairC, { color: hairC, roughness: .6 }), shirt = mat('shirt' + shirtC, { color: shirtC, roughness: .8 }), dark = mat('eye', { color: '#1E1A1A', roughness: .4 }), pants = mat('pants' + pantsC, { color: pantsC, roughness: .9 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.17, .16, 4, 12), shirt); torso.position.y = .42; body.add(torso);
  const legs = []; [-.08, .08].forEach(x => { const l = new THREE.Mesh(new THREE.CapsuleGeometry(.06, .12, 3, 8), pants); l.position.set(x, .14, 0); l.geometry.translate(0, -.04, 0); body.add(l); legs.push(l); });
  const arms = []; [-1, 1].forEach(sd => { const a = new THREE.Mesh(new THREE.CapsuleGeometry(.05, .16, 3, 8), shirt); a.geometry.translate(0, -.1, 0); a.position.set(sd * .21, .52, 0); a.rotation.z = sd * .25; body.add(a); arms.push(a); });
  const head = new THREE.Group(); head.position.y = .86; body.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(.3, 20, 16), skin));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(.315, 20, 12, 0, Math.PI * 2, 0, 1.45), hair); cap.rotation.x = -.35; cap.position.set(0, .02, -.02); head.add(cap);
  const fringe = new THREE.Mesh(new THREE.SphereGeometry(.16, 12, 8), hair); fringe.scale.set(1.5, .5, .6); fringe.position.set(.06, .17, .22); fringe.rotation.z = -.3; head.add(fringe);
  if (style === 'bun') { const bun = new THREE.Mesh(new THREE.SphereGeometry(.11, 10, 8), hair); bun.position.set(0, .28, -.12); head.add(bun); }
  if (style === 'long') { const back = new THREE.Mesh(new THREE.CapsuleGeometry(.25, .12, 4, 12), hair); back.position.set(0, -.06, -.14); back.scale.z = .55; head.add(back); }
  if (style === 'pigtails') [-1, 1].forEach(sd => { const t = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8), hair); t.position.set(sd * .3, .02, -.05); t.scale.y = 1.4; head.add(t); });
  if (look.hat === 'beanie') { const b = new THREE.Mesh(new THREE.SphereGeometry(.33, 18, 10, 0, Math.PI * 2, 0, 1.25), mat('hat' + (look.hatC || '#E8735A'), { color: look.hatC || '#E8735A', roughness: .9 })); b.position.y = .05; b.rotation.x = -.15; head.add(b); const pom = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), mat('pom', { color: '#F4F1EA' })); pom.position.set(0, .36, -.02); head.add(pom); }
  if (look.hat === 'straw') { const hm = mat('straw', { color: '#E8C97A', roughness: .9 }); const brim = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .03, 28), hm); brim.position.y = .2; const top = new THREE.Mesh(new THREE.CylinderGeometry(.24, .28, .2, 20), hm); top.position.y = .3; const band = new THREE.Mesh(new THREE.CylinderGeometry(.285, .285, .05, 20), mat('band', { color: look.hatC || '#E8735A' })); band.position.y = .24; head.add(brim, top, band); }
  if (look.hat === 'flower') { const f = new THREE.Group(); for (let i = 0; i < 5; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), mat('fl' + (look.hatC || '#F09BB4'), { color: look.hatC || '#F09BB4' })); p.position.set(Math.cos(i * 1.256) * .06, Math.sin(i * 1.256) * .06, 0); f.add(p); } const c = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), mat('flc', { color: '#FFD45A' })); c.position.z = .02; f.add(c); f.position.set(.2, .22, .14); f.rotation.y = .5; head.add(f); }
  [-.1, .1].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 8), dark); e.scale.set(1, 1.3, .5); e.position.set(x, .0, .28); head.add(e);
    const ch = new THREE.Mesh(new THREE.CircleGeometry(.045, 12), mat('cheek', { color: '#F2A0A0', transparent: true, opacity: .7 })); ch.position.set(x * 1.45, -.07, .272); head.add(ch); });
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  g.userData = { body, legs, arms, head }; g.scale.setScalar(1.25);
  return g;
}
function bubbleSprite(text) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = '500 40px Jost, system-ui, sans-serif'; x.font = f; const MAXW = 620;
  const lines = []; let cur = ''; for (const ch of [...String(text)]) { const t = cur + ch; if (x.measureText(t).width > MAXW && cur) { const sp = cur.lastIndexOf(' '); if (sp > cur.length * .5) { lines.push(cur.slice(0, sp)); cur = cur.slice(sp + 1) + ch; } else { lines.push(cur); cur = ch; } } else cur = t; } if (cur) lines.push(cur);
  if (lines.length > 3) { lines.length = 3; lines[2] = lines[2].slice(0, -1).trim() + '…'; }
  const w = Math.ceil(Math.max(...lines.map(l => x.measureText(l).width))) + 60, lh = 50, bh = 26 + lines.length * lh; c.width = w; c.height = bh + 34; x.font = f;
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(4, 4, w - 8, bh, Math.min(38, bh / 2)); x.fill(); x.beginPath(); x.moveTo(w / 2 - 14, bh + 2); x.lineTo(w / 2, bh + 28); x.lineTo(w / 2 + 14, bh + 2); x.fill();
  x.fillStyle = '#141414'; x.textBaseline = 'middle'; x.textAlign = 'center'; lines.forEach((l, i) => x.fillText(l, w / 2, 4 + 13 + lh / 2 + i * lh));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const H = .55 * c.height / 110;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false })); sp.scale.set(w / c.height * H, H, 1); sp.renderOrder = 12; sp.center.set(.5, 0); return sp;
}
function setResident(o) {
  if (!S) return; if (S.res) { S.scene.remove(S.res.obj); S.res = null; } if (!o) return;
  const obj = buildResident(o.seed, o.look); obj.userData.resident = true; S.scene.add(obj);
  const a = Math.random() * 6.28, d = Math.min(2.5, S.R * .3); obj.position.set(Math.cos(a) * d, 0, Math.sin(a) * d + 1);
  S.res = { obj, say: o.say || [], tgt: null, idle: 1.5, jump: 0, bub: null, bubT: 0, walk: 0 };
}
function pickSpot() {
  for (let k = 0; k < 20; k++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * (S.R - 1.4); const x = Math.cos(a) * d, z = Math.sin(a) * d;
    let ok = true; for (const L of S.lay || []) if (Math.hypot(L.x - x, L.z - z) < .7) { ok = false; break; } if (ok) for (const dd of S.decor.values()) if (Math.hypot(dd.item.x - x, dd.item.z - z) < .8) { ok = false; break; }
    if (ok) return new THREE.Vector3(x, 0, z); }
  return new THREE.Vector3(0, 0, 0);
}
function residentSayOn(R, text, secs) { if (!R) return; if (R.bub) R.obj.remove(R.bub); R.bub = bubbleSprite(text); R.bub.position.y = 1.55; R.obj.add(R.bub); R.bubT = secs || 3.2; }
function sayMe(text) { if (!S) return; const R = S.guest || S.res; if (R) { R.jump = .6; residentSayOn(R, text, 4 + Math.min(5, text.length / 12)); } }
function sayRemote(id, text) { const r = S && S.remotes && S.remotes.get(id); if (r) { r.jump = .6; residentSayOn(r, text, 4 + Math.min(5, text.length / 12)); } }
function residentSay(text) { const R = S && S.res; if (!R) return; if (R.bub) R.obj.remove(R.bub); R.bub = bubbleSprite(text); R.bub.position.y = 1.55; R.obj.add(R.bub); R.bubT = 3.2; }
function pokeResident() { const R = S && S.res; if (!R) return; sfx('boing'); R.jump = 1; R.idle = Math.max(R.idle, 1.6); R.tgt = null; const c = S.camera.position; R.obj.rotation.y = Math.atan2(c.x - R.obj.position.x, c.z - R.obj.position.z);
  const lines = R.say.length ? R.say : ['Hi!']; residentSay(lines[(R.sayI = ((R.sayI ?? -1) + 1) % lines.length)]); }
const KEYS = new Set();
addEventListener('keydown', e => { const k = e.key; if (!/^(Arrow(Up|Down|Left|Right)|[wasdWASD])$/.test(k)) return; const tg = e.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return; if (!S || !(S.guest || (S.res && !S.visiting))) return; KEYS.add(k.toLowerCase()); e.preventDefault(); });
addEventListener('keyup', e => KEYS.delete(e.key.toLowerCase()));
addEventListener('blur', () => KEYS.clear());
function keyDir() { if (!KEYS.size || !S) return null; let f = 0, r = 0; if (KEYS.has('arrowup') || KEYS.has('w')) f++; if (KEYS.has('arrowdown') || KEYS.has('s')) f--; if (KEYS.has('arrowright') || KEYS.has('d')) r++; if (KEYS.has('arrowleft') || KEYS.has('a')) r--; if (!f && !r) return null;
  const fw = S.camera.getWorldDirection(new THREE.Vector3()); fw.y = 0; fw.normalize(); const rt = new THREE.Vector3().crossVectors(fw, UP).normalize(); return fw.multiplyScalar(f).add(rt.multiplyScalar(r)).normalize(); }
function stepResident(dt) { if (S.res && !S.hostLive) stepOne(S.res, dt, !S.guest); if (S.guest) stepOne(S.guest, dt, true); stepRemotes(dt); }
/* ---- other people in the same garden, live ---- */
function nameTag(text) { const sp = labelSprite(text); sp.scale.multiplyScalar(.7); sp.position.y = 1.75; return sp; }
function setRemote(id, o) { if (!S) return; S.remotes = S.remotes || new Map(); let r = S.remotes.get(id);
  if (!r) { const obj = buildResident(o.seed || id, o.look); obj.userData.resident = true; if (o.name) obj.add(nameTag(o.name)); obj.position.set(o.x ?? 0, 0, o.z ?? 0); S.scene.add(obj); r = { obj, tgt: new THREE.Vector3(o.x ?? 0, 0, o.z ?? 0), ry: 0, walk: 0, host: !!o.host }; S.remotes.set(id, r);
    if (r.host && S.res) { S.res.obj.visible = false; S.hostLive = true; } }
  return r; }
function moveRemote(id, st) { const r = S && S.remotes && S.remotes.get(id); if (!r) return; r.tgt.set(st.x, 0, st.z); r.ry = st.ry; if (st.jump) { r.jump = 1; } if (st.say) residentSayOn(r, st.say); }
function removeRemote(id) { const r = S && S.remotes && S.remotes.get(id); if (!r) return; S.scene.remove(r.obj); S.remotes.delete(id); if (r.host) { S.hostLive = [...S.remotes.values()].some(x => x.host); if (!S.hostLive && S.res) S.res.obj.visible = true; } }
function clearRemotes() { if (!S || !S.remotes) return; for (const id of [...S.remotes.keys()]) removeRemote(id); S.hostLive = false; if (S.res) S.res.obj.visible = true; }
function stepRemotes(dt) { if (!S.remotes) return; const T = S.U.time.value; for (const r of S.remotes.values()) { const o = r.obj, u = o.userData, d = r.tgt.clone().sub(o.position); d.y = 0; const L = d.length();
    if (L > 3) o.position.copy(r.tgt); else o.position.addScaledVector(d, Math.min(1, dt * 8));
    let dy = r.ry - o.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); o.rotation.y += dy * Math.min(1, dt * 10);
    r.walk += ((L > .03 ? 1 : 0) - r.walk) * Math.min(1, dt * 8); const w = r.walk, ph = T * 9;
    u.legs[0].rotation.x = Math.sin(ph) * .7 * w; u.legs[1].rotation.x = -Math.sin(ph) * .7 * w; u.arms[0].rotation.x = -Math.sin(ph) * .6 * w; u.arms[1].rotation.x = Math.sin(ph) * .6 * w;
    if (r.jump > 0) { r.jump = Math.max(0, r.jump - dt * 1.8); u.body.position.y = Math.sin((1 - r.jump) * Math.PI) * .45; } else u.body.position.y = Math.abs(Math.sin(ph)) * .05 * w;
    if (r.bub) { r.bubT -= dt; r.bub.material.opacity = Math.min(1, r.bubT * 2); if (r.bubT <= 0) { o.remove(r.bub); r.bub = null; } } } }
function myAvatar() { const R = S && (S.guest || S.res); if (!R) return null; const p = R.obj.position; return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), ry: +R.obj.rotation.y.toFixed(2) }; }
function setGuest(o) { if (!S) return; if (S.guest) { S.scene.remove(S.guest.obj); S.guest = null; } if (!o) return;
  const obj = buildResident(o.seed, o.look); obj.userData.resident = true; S.scene.add(obj); obj.position.set(.8, 0, S.R * .45); obj.rotation.y = Math.PI;
  S.guest = { obj, say: o.say || [], tgt: null, idle: 3, jump: 0, bub: null, bubT: 0, walk: 0, guest: true };
  if (S.res) { S.res.tgt = obj.position.clone().add(new THREE.Vector3(-.9, 0, -.3)); S.res.idle = 0; } }
function stepOne(R, dt, keysOn) {
  const o = R.obj, u = o.userData, T = S.U.time.value;
  if (R.jump > 0) { R.jump = Math.max(0, R.jump - dt * 1.8); u.body.position.y = Math.sin((1 - R.jump) * Math.PI) * .45; }
  if (R.bub) { R.bubT -= dt; R.bub.material.opacity = Math.min(1, R.bubT * 2); if (R.bubT <= 0) { o.remove(R.bub); R.bub = null; } }
  const kd = keysOn ? keyDir() : null;
  if (kd) { R.tgt = null; R.idle = 2.5; R.fishing = false; const want = Math.atan2(kd.x, kd.z); let dy = want - o.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); o.rotation.y += dy * Math.min(1, dt * 10);
    o.position.addScaledVector(kd, 1.9 * dt); const lim = S.R - .45, rr = Math.hypot(o.position.x, o.position.z); if (rr > lim) { o.position.x *= lim / rr; o.position.z *= lim / rr; } R.walk = Math.min(1, R.walk + dt * 5); }
  else if (S.edit || S.anim || (R.fishing && !R.tgt)) { R.walk *= .9; if (R.fishing && S.fish && S.fish.bob) { const b = S.fish.bob.position; R.obj.rotation.y = Math.atan2(b.x - R.obj.position.x, b.z - R.obj.position.z); } } else if (R.idle > 0) { R.idle -= dt; R.walk *= .85; if (R.idle <= 0) R.tgt = pickSpot(); }
  else if (R.tgt) { const d = R.tgt.clone().sub(o.position); d.y = 0; const L = d.length();
    if (L < .08) { R.tgt = null; R.idle = R.go ? 4 : 1.5 + Math.random() * 3.5; R.go = false; if (Math.random() < .25 && R.say.length && !R.bub) residentSay(R.say[Math.random() * R.say.length | 0]); }
    else { const want = Math.atan2(d.x, d.z); let dy = want - o.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); o.rotation.y += dy * Math.min(1, dt * 6); const sp = R.go ? 1.9 : .8; o.position.addScaledVector(d.normalize(), Math.min(L, sp * dt)); R.walk = Math.min(1, R.walk + dt * 4); } }
  const w = R.walk, ph = T * 9; u.legs[0].rotation.x = Math.sin(ph) * .7 * w; u.legs[1].rotation.x = -Math.sin(ph) * .7 * w; u.arms[0].rotation.x = -Math.sin(ph) * .6 * w; u.arms[1].rotation.x = Math.sin(ph) * .6 * w;
  if (!R.jump) u.body.position.y = Math.abs(Math.sin(ph)) * .05 * w + Math.sin(T * 2) * .008; u.head.rotation.z = Math.sin(T * 1.3) * .05;
}

/* ---------------- decorations ---------------- */
const DM = k => mat('d_' + k, ({ wood: { color: '#A27A55', roughness: .9 }, dark: { color: '#5B4532', roughness: .9 }, stone: { color: '#A39E94', roughness: .95 }, clay: { color: '#C4744A', roughness: .85 }, red: { color: '#C8483A', roughness: .6 }, cream: { color: '#F1E9D8', roughness: .7 }, leaf: { color: '#5E8A3A', roughness: .8 }, water: { color: '#6FA6C9', roughness: .15, metalness: .1, transparent: true, opacity: .88 }, metal: { color: '#3A3D42', roughness: .5, metalness: .4 }, glow: { color: '#FFE2A6', emissive: '#FFC66B', emissiveIntensity: 1.6 }, blue: { color: '#4C6FB5', roughness: .7 }, cloth: { color: '#E9D3A6', roughness: .95 },
  pink: { color: '#F29BB5', roughness: .7 }, yellow: { color: '#F2C14E', roughness: .7 }, white: { color: '#F7F4EE', roughness: .6 }, mint: { color: '#8FD3B6', roughness: .7 }, straw: { color: '#E3C27A', roughness: .9 }, orange: { color: '#F08A3D', roughness: .7 }, green: { color: '#4E9A45', roughness: .8 }, sky: { color: '#8EC5EC', roughness: .5 } })[k]);
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), DM(m)); o.position.set(x, y, z); return o; };
const cyl = (r0, r1, h, m, x = 0, y = 0, z = 0, seg = 12) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), DM(m)); o.position.set(x, y, z); return o; };
const sph = (r0, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r0, 14, 10), DM(m)); o.position.set(x, y, z); return o; };
const DECOR = {
  tulips: () => { const g = new THREE.Group(); [[-.25, 0, 'pink'], [0, .12, 'red'], [.25, -.04, 'yellow'], [.1, -.2, 'pink'], [-.12, -.18, 'white']].forEach(([x, z, c]) => { g.add(cyl(.015, .015, .4, 'green', x, .2, z)); const b = new THREE.Mesh(new THREE.SphereGeometry(.08, 10, 8, 0, 6.29, 0, 2.2), DM(c)); b.position.set(x, .44, z); b.scale.y = 1.3; g.add(b); }); return g; },
  sunflowerpot: () => { const g = new THREE.Group(); g.add(cyl(.18, .14, .26, 'clay', 0, .13, 0, 14)); g.add(cyl(.016, .016, .55, 'green', 0, .5, 0)); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28, p = sph(.07, 'yellow', Math.cos(a) * .13, .8 + Math.sin(a) * .13, .02); p.scale.z = .4; g.add(p); } const c = sph(.08, 'dark', 0, .8, .04); c.scale.z = .5; g.add(c); return g; },
  hedge: () => { const g = new THREE.Group(); const b = box(1.2, .5, .4, 'green', 0, .25, 0); g.add(b); [-.45, 0, .45].forEach(x => g.add(sph(.24, 'green', x, .5, 0))); return g; },
  arch: () => { const g = new THREE.Group(); [-.5, .5].forEach(x => g.add(box(.08, 1.2, .08, 'white', x, .6, 0))); const t = new THREE.Mesh(new THREE.TorusGeometry(.5, .04, 8, 24, Math.PI), DM('white')); t.position.y = 1.2; g.add(t); for (let i = 0; i < 12; i++) { const a = i / 11 * Math.PI; g.add(sph(.07, i % 3 ? 'pink' : 'green', Math.cos(a) * .5, 1.2 + Math.sin(a) * .5, (Math.random() - .5) * .1)); } return g; },
  well: () => { const g = new THREE.Group(); g.add(cyl(.42, .45, .42, 'stone', 0, .21, 0, 14)); g.add(cyl(.36, .36, .02, 'water', 0, .4, 0, 14)); [-.38, .38].forEach(x => g.add(box(.06, .7, .06, 'wood', x, .75, 0))); const roof = new THREE.Mesh(new THREE.ConeGeometry(.6, .35, 4), DM('red')); roof.position.y = 1.25; roof.rotation.y = Math.PI / 4; g.add(roof); return g; },
  windmill: () => { const g = new THREE.Group(); g.add(cyl(.22, .32, 1.2, 'cream', 0, .6, 0, 10)); const r = new THREE.Mesh(new THREE.ConeGeometry(.3, .3, 10), DM('red')); r.position.y = 1.35; g.add(r); const hub = new THREE.Group(); hub.position.set(0, 1.05, .3); for (let i = 0; i < 4; i++) { const bl = box(.12, .55, .02, 'wood', 0, .3, 0); bl.geometry.translate(0, 0, 0); const arm = new THREE.Group(); arm.add(bl); arm.rotation.z = i * Math.PI / 2; hub.add(arm); } hub.userData.spin = true; g.add(hub); return g; },
  scarecrow: () => { const g = new THREE.Group(); g.add(box(.05, 1, .05, 'wood', 0, .5, 0)); g.add(box(.8, .05, .05, 'wood', 0, .75, 0)); const b = box(.32, .38, .18, 'blue', 0, .72, 0); g.add(b); g.add(sph(.16, 'cloth', 0, 1.05, 0)); const hat = cyl(.26, .26, .03, 'straw', 0, 1.18, 0, 16); g.add(hat); g.add(cyl(.12, .14, .14, 'straw', 0, 1.25, 0, 12)); return g; },
  beehive: () => { const g = new THREE.Group(); g.add(box(.05, .5, .05, 'wood', 0, .25, 0)); [.18, .15, .12].forEach((r0, i) => g.add(cyl(r0, r0 + .02, .12, 'yellow', 0, .58 + i * .11, 0, 12))); g.add(sph(.03, 'dark', 0, .58, .19)); return g; },
  balloon: () => { const g = new THREE.Group(); [['pink', -.12, 1.2], ['sky', .12, 1.35], ['yellow', 0, 1.5]].forEach(([c, x, y]) => { const b = sph(.17, c, x, y, 0); b.scale.y = 1.2; g.add(b); const pts = [new THREE.Vector3(0, .05, 0), new THREE.Vector3(x, y - .2, 0)]; g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#888' }))); }); g.add(sph(.05, 'stone', 0, .05, 0)); return g; },
  umbrella: () => { const g = new THREE.Group(); g.add(cyl(.025, .025, 1.2, 'white', 0, .6, 0)); const top = new THREE.Mesh(new THREE.ConeGeometry(.75, .3, 8, 1, true), DM('orange')); top.material.side = THREE.DoubleSide; top.position.y = 1.25; g.add(top); g.add(cyl(.25, .25, .04, 'white', 0, .42, 0, 16)); g.add(cyl(.02, .02, .4, 'white', 0, .2, 0)); return g; },
  snowman: () => { const g = new THREE.Group(); g.add(sph(.3, 'white', 0, .28, 0)); g.add(sph(.22, 'white', 0, .7, 0)); g.add(sph(.15, 'white', 0, 1, 0)); const n = new THREE.Mesh(new THREE.ConeGeometry(.03, .14, 8), DM('orange')); n.rotation.x = Math.PI / 2; n.position.set(0, 1, .2); g.add(n); g.add(cyl(.12, .12, .16, 'dark', 0, 1.18, 0, 12)); return g; },
  gnome: () => { const g = new THREE.Group(); g.add(cyl(.14, .17, .3, 'blue', 0, .15, 0, 12)); g.add(sph(.1, 'cloth', 0, .38, 0)); const b = new THREE.Mesh(new THREE.ConeGeometry(.1, .18, 10), DM('white')); b.rotation.x = Math.PI; b.position.set(0, .3, .06); g.add(b); const h = new THREE.Mesh(new THREE.ConeGeometry(.13, .32, 12), DM('red')); h.position.y = .58; g.add(h); return g; },
  stones: () => { const g = new THREE.Group(); [[-.45, .1], [0, -.12], [.45, .08]].forEach(([x, z], i) => { const s = cyl(.3, .33, .14, 'stone', x * 1.2, .06, z * 1.2, 9); s.scale.z = .8; s.rotation.y = i; g.add(s); }); return g; },
  mushrooms: () => { const g = new THREE.Group(); [[0, 0, 1], [.22, .12, .7], [-.18, .16, .55]].forEach(([x, z, k]) => { g.add(cyl(.05 * k, .07 * k, .3 * k, 'cream', x, .15 * k, z)); const c = new THREE.Mesh(new THREE.SphereGeometry(.17 * k, 14, 8, 0, 6.29, 0, 1.6), DM('red')); c.position.set(x, .3 * k, z); g.add(c); }); return g; },
  pot: () => { const g = new THREE.Group(); g.add(cyl(.22, .16, .34, 'clay', 0, .17, 0, 16)); g.add(cyl(.25, .25, .06, 'clay', 0, .34, 0, 16)); for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), DM('leaf')); const a = i / 7 * 6.28; l.position.set(Math.cos(a) * .1, .5 + (i % 3) * .07, Math.sin(a) * .1); l.scale.set(1, 1.4, .6); l.rotation.y = a; g.add(l); } return g; },
  fence: () => { const g = new THREE.Group(); [-.7, 0, .7].forEach(x => { g.add(box(.08, .6, .08, 'cream', x, .3, 0)); g.add(new THREE.Mesh(new THREE.ConeGeometry(.06, .1, 4), DM('cream')).translateX(x).translateY(.65)); }); g.add(box(1.5, .06, .04, 'cream', 0, .42, 0)); g.add(box(1.5, .06, .04, 'cream', 0, .2, 0)); return g; },
  lantern: () => { const g = new THREE.Group(); g.add(cyl(.04, .05, 1.1, 'metal', 0, .55, 0, 8)); g.add(box(.2, .26, .2, 'glow', 0, 1.2, 0)); g.add(new THREE.Mesh(new THREE.ConeGeometry(.18, .14, 4), DM('metal')).translateY(1.4).rotateY(.785)); g.add(cyl(.12, .14, .05, 'metal', 0, .03, 0)); g.userData.glow = true; return g; },
  mailbox: () => { const g = new THREE.Group(); g.add(box(.08, .7, .08, 'wood', 0, .35, 0)); const b = new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, .4, 14, 1, false, 0, Math.PI), DM('blue')); b.rotation.z = Math.PI / 2; b.rotation.y = Math.PI / 2; b.position.y = .76; g.add(b); g.add(box(.28, .02, .4, 'blue', 0, .76, 0)); g.add(box(.02, .16, .08, 'red', .16, .9, .1)); return g; },
  bench: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) g.add(box(1.2, .04, .1, 'wood', 0, .36, -.12 + i * .12)); g.add(box(1.2, .2, .04, 'wood', 0, .56, -.2)); [-.5, .5].forEach(x => { g.add(box(.06, .36, .3, 'dark', x, .18, 0)); g.add(box(.05, .26, .05, 'dark', x, .5, -.2)); }); return g; },
  birdbath: () => { const g = new THREE.Group(); g.add(cyl(.2, .26, .08, 'stone', 0, .04, 0)); g.add(cyl(.08, .1, .55, 'stone', 0, .32, 0)); g.add(cyl(.36, .2, .12, 'stone', 0, .64, 0, 18)); g.add(cyl(.3, .3, .02, 'water', 0, .7, 0, 18)); return g; },
  pond: () => { const g = new THREE.Group(); const w = new THREE.Mesh(new THREE.CircleGeometry(.85, 28).rotateX(-Math.PI / 2), DM('water')); w.position.y = .03; w.scale.z = .7; g.add(w); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28, k = new THREE.Mesh(new THREE.DodecahedronGeometry(.13 + (i % 3) * .03, 0), DM('stone')); k.position.set(Math.cos(a) * .9, .05, Math.sin(a) * .65); k.scale.y = .6; g.add(k); } const pad = new THREE.Mesh(new THREE.CircleGeometry(.14, 12, .3, 5.8).rotateX(-Math.PI / 2), DM('leaf')); pad.position.set(.25, .04, .1); g.add(pad); return g; },
  blanket: () => { const g = new THREE.Group(); const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#F3EBDD' : '#D9584A'; x.fillRect(i * 8, j * 8, 8, 8); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: .95 })); b.position.y = .02; g.add(b); const bk = box(.3, .2, .2, 'cloth', .3, .12, -.15); g.add(bk); return g; },
  swing: () => { const g = new THREE.Group(); [-.6, .6].forEach(x => { const l = box(.07, 1.5, .07, 'wood', x, .75, 0); g.add(l); }); g.add(box(1.35, .08, .08, 'wood', 0, 1.5, 0)); [-.2, .2].forEach(x => g.add(cyl(.008, .008, 1, 'dark', x, 1, 0, 4))); g.add(box(.5, .04, .2, 'wood', 0, .5, 0)); return g; },
};
const DECOR_TYPES = Object.keys(DECOR);
function setDecor(list) {
  if (!S) return; const keep = new Set();
  for (const item of list || []) { if (!DECOR[item.type]) continue; keep.add(item.id); let d = S.decor.get(item.id);
    if (!d) { const obj = DECOR[item.type](); obj.userData.decorId = item.id; obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      if (obj.userData.glow && S.night) { const l = new THREE.PointLight('#FFD08A', 2.2, 4, 1.8); l.position.y = 1.2; obj.add(l); }
      S.decorG.add(obj); d = { obj, item: { ...item } }; S.decor.set(item.id, d); d.pop = performance.now(); }
    d.item = { ...item }; d.obj.position.set(item.x, 0, item.z); d.obj.rotation.y = item.rot || 0; }
  for (const [id, d] of S.decor) if (!keep.has(id)) { S.decorG.remove(d.obj); S.decor.delete(id); if (S.edit && S.edit.sel === id) selectDecor(null); }
}
function emitDecor() { if (S && S.onDecor) S.onDecor([...S.decor.values()].map(d => ({ ...d.item }))); }
function selectDecor(id) {
  if (!S) return; if (S.selRing) { S.selRing.parent && S.selRing.parent.remove(S.selRing); S.selRing = null; }
  if (S.edit) S.edit.sel = id; const d = id && S.decor.get(id);
  if (d) { const bb = new THREE.Box3().setFromObject(d.obj), r = Math.max(.35, Math.hypot(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2 + .1);
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + .07, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: .8, depthWrite: false })); ring.position.y = .04; ring.rotation.y = 0; d.obj.add(ring); S.selRing = ring; }
  S.edit && S.edit.onSelect && S.edit.onSelect(d ? d.item.type : null);
}
/* ---------------- mowing: grass grows back over a few days ---------------- */
const MOW_CELL = .8, REGROW = 864e5;
const cellKey = (x, z) => Math.floor(x / MOW_CELL) + ',' + Math.floor(z / MOW_CELL);
function indexGrass() { const g = S.grass; if (!g) return; const pos = g.userData.pos, n = pos.length / 2, idx = new Map();
  for (let i = 0; i < n; i++) { const k = cellKey(pos[i * 2], pos[i * 2 + 1]); let a = idx.get(k); if (!a) idx.set(k, a = []); a.push(i); } g.userData.idx = idx; }
function cutFactor(ts, now) { if (!ts) return 1; const age = (now - ts) / REGROW; return age < .25 ? 0 : age >= 1 ? 1 : Math.pow((age - .25) / .75, 1.5); }
function applyMow(keys) { const g = S.grass; if (!g || !g.userData.idx) return; const cut = g.userData.cut, now = Date.now(), cells = S.mowCells || {};
  const ks = keys || g.userData.idx.keys(); for (const k of ks) { const f = cutFactor(cells[k], now), list = g.userData.idx.get(k); if (list) for (const i of list) cut[i] = f; }
  g.geometry.attributes.aCut.needsUpdate = true; }
function setMowData(cells) { if (!S) return; S.mowCells = cells || {}; applyMow(); }
function tidyness() { const g = S && S.grass; if (!g || !g.userData.idx) return 0; const now = Date.now(); let t = 0, n = 0; for (const k of g.userData.idx.keys()) { t += 1 - cutFactor((S.mowCells || {})[k], now); n++; } return n ? t / n : 0; }
function mowAt(x, z) { const cells = S.mowCells || (S.mowCells = {}), now = Date.now(), rad = 1.05, changed = [];
  for (let cx = Math.floor((x - rad) / MOW_CELL); cx <= Math.floor((x + rad) / MOW_CELL); cx++) for (let cz = Math.floor((z - rad) / MOW_CELL); cz <= Math.floor((z + rad) / MOW_CELL); cz++) {
    const mx = (cx + .5) * MOW_CELL, mz = (cz + .5) * MOW_CELL; if (Math.hypot(mx - x, mz - z) > rad) continue; const k = cx + ',' + cz; if (cells[k] && now - cells[k] < 6e4) continue; cells[k] = now; changed.push(k); }
  if (changed.length) { sfx('snip'); applyMow(changed); spawnClippings(x, z, changed.length); if (S.mow && S.mow.onChange) S.mow.onChange(tidyness()); } }
function spawnClippings(x, z, n) { const m = mat('clip', { color: '#7FA448', side: THREE.DoubleSide }); for (let i = 0; i < Math.min(6, n * 2); i++) { const c = new THREE.Mesh(G.clip || (G.clip = new THREE.PlaneGeometry(.07, .03)), m);
    c.position.set(x + (Math.random() - .5) * .8, .15, z + (Math.random() - .5) * .8); c.userData.v = new THREE.Vector3((Math.random() - .5) * 1.2, 1.4 + Math.random(), (Math.random() - .5) * 1.2); c.userData.life = .7 + Math.random() * .4; S.scene.add(c); (S.clips || (S.clips = [])).push(c); } }
function setHarvested(keys) { if (!S) return; S.harvested = new Set(keys || []); applyHarvest(); }
function applyHarvest() { if (!S || !S.plants) return; const h = S.harvested || new Set(); for (const o of S.plants.children) { const off = h.has(o.userData.posKey); o.traverse(c => { if (c.userData.fruit) c.visible = !off; }); } }
function fruitPop(key) { sfx('pop'); const o = S && S.plants && S.plants.children.find(c => c.userData.posKey === String(key)); if (!o) return; const m = mat('pop', { color: '#E5332A' });
  o.traverse(c => { if (c.userData.fruit && c.visible) { const w = new THREE.Vector3(); c.getWorldPosition(w); const d = new THREE.Mesh(G.toyBall, c.material); d.scale.copy(c.scale); d.position.copy(w); d.userData.v = new THREE.Vector3((Math.random() - .5) * 1.5, 2 + Math.random(), (Math.random() - .5) * 1.5); d.userData.life = 1; S.scene.add(d); (S.clips || (S.clips = [])).push(d); } }); }
/* ---------------- water around the island, and fishing ---------------- */
function buildWater(R) { const g = new THREE.Group();
  const geo = new THREE.RingGeometry(R - .3, R + 26, 96, 3); geo.rotateX(-Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: '#5BA9D6', roughness: .25, metalness: .05, transparent: true, opacity: .92 });
  m.onBeforeCompile = sh => { sh.uniforms.uTime = S.U.time; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float d = length(position.xz); transformed.y += sin(d * 2.2 - uTime * 1.6) * .03 + sin(position.x * 1.3 + uTime) * .02;`); };
  const w = new THREE.Mesh(geo, m); w.position.y = -.32; w.receiveShadow = true; g.add(w);
  const foam = new THREE.Mesh(new THREE.RingGeometry(R - .05, R + .28, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#EAF6FF', transparent: true, opacity: .55 })); foam.position.y = -.28; g.add(foam);
  g.userData.water = w; return g; }
function setFishing(on, cb) { if (!S) return;
  if (!on) { if (S.fish && S.fish.bob) S.scene.remove(S.fish.bob, S.fish.line); S.fish = null; return; }
  S.fish = { cb, state: 'idle' }; S.controls.autoRotate = false; }
function castAt(p) { const F = S.fish; if (!F) return; if (F.bob) S.scene.remove(F.bob, F.line);
  const bob = new THREE.Group(); const top = new THREE.Mesh(new THREE.SphereGeometry(.09, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('bobR', { color: '#E8473A' })); const bot = new THREE.Mesh(new THREE.SphereGeometry(.09, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('bobW', { color: '#F7F4EE' })); bob.add(top, bot);
  bob.position.set(p.x, -.3, p.z); S.scene.add(bob); F.bob = bob; F.state = 'wait'; F.t = 0; F.biteAt = 1.6 + Math.random() * 3.8; F.at = p.clone();
  const R = S.res; let from = new THREE.Vector3(0, 1.2, 0); if (R) { const dir = p.clone().setY(0).normalize(); R.tgt = dir.multiplyScalar(S.R - .7); R.idle = 0; from = R.tgt.clone().setY(1.3); R.fishing = true; }
  const lg = new THREE.BufferGeometry().setFromPoints([from, bob.position]); F.line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: .7 })); S.scene.add(F.line);
  F.cb && F.cb('cast'); }
function stepFish(dt) { const F = S.fish; if (!F || !F.bob) return; F.t += dt; const b = F.bob, T = S.U.time.value;
  if (S.res && S.res.fishing && F.line) { const a = S.res.obj.position.clone().setY(1.35); F.line.geometry.setFromPoints([a, b.position]); }
  if (F.state === 'wait') { b.position.y = -.3 + Math.sin(T * 3) * .015; if (F.t > F.biteAt) { F.state = 'bite'; F.t = 0; F.cb && F.cb('bite'); } }
  else if (F.state === 'bite') { b.position.y = -.42 + Math.sin(T * 30) * .03; if (F.t > .95) { F.state = 'gone'; F.t = 0; F.cb && F.cb('miss'); } }
  else if (F.state === 'gone' || F.state === 'caught') { b.position.y += dt * (F.state === 'caught' ? 2 : -.2); if (F.t > .6) { S.scene.remove(b, F.line); F.bob = null; F.state = 'idle'; if (S.res) S.res.fishing = false; } } }
function reel() { const F = S && S.fish; if (!F) return false; if (F.state === 'bite') { F.state = 'caught'; F.t = 0; splashAtPoint(F.at); F.cb && F.cb('catch'); return true; } return false; }
function splashAtPoint(p) { const m = mat('drop', { color: '#6FB7FF', transparent: true, opacity: .9, roughness: .2 }); for (let i = 0; i < 14; i++) { const d = new THREE.Mesh(G.drop || (G.drop = new THREE.SphereGeometry(.045, 8, 6)), m); d.position.set(p.x, -.25, p.z); d.userData.v = new THREE.Vector3((Math.random() - .5) * 1.4, 1.5 + Math.random() * 1.5, (Math.random() - .5) * 1.4); d.userData.life = .9; S.scene.add(d); (S.clips || (S.clips = [])).push(d); } }
function splash(key) { sfx('water'); if (!S || !S.plants) return; const o = S.plants.children.find(c => c.userData.posKey === String(key)); if (!o) return; const m = mat('drop', { color: '#6FB7FF', transparent: true, opacity: .9, roughness: .2 });
  for (let i = 0; i < 16; i++) { const d = new THREE.Mesh(G.drop || (G.drop = new THREE.SphereGeometry(.045, 8, 6)), m); d.position.set(o.position.x + (Math.random() - .5) * .5, 2.2 + Math.random() * .6, o.position.z + (Math.random() - .5) * .5); d.userData.v = new THREE.Vector3((Math.random() - .5) * .3, -1 - Math.random(), (Math.random() - .5) * .3); d.userData.life = 1.4; d.scale.y = 1.6; S.scene.add(d); (S.clips || (S.clips = [])).push(d); }
  o.userData.bounce = 1; }
function stepClips(dt) { if (!S.clips || !S.clips.length) return; S.clips = S.clips.filter(c => { c.userData.life -= dt; c.userData.v.y -= 6 * dt; c.position.addScaledVector(c.userData.v, dt); c.rotation.x += dt * 9; c.rotation.y += dt * 7; if (c.userData.life <= 0 || c.position.y < -.4) { S.scene.remove(c); return false; } return true; }); }
function setArrange(on, onChange) { if (!S) return; S.arrange = on ? { onChange } : null; S.controls.autoRotate = false; S.controls.enabled = true; }
function setPositions(map) { if (!S) return; S.pos = map || {}; for (const p of S.props || []) { const v = S.pos[p.userData.posKey]; if (v) p.position.set(v[0], p.position.y, v[1]); } }
function resetPositions() { if (!S) return; S.pos = {}; const R = S.R; S.R = 0; setLand(R); S.landAnim = null; if (S.lay) { const ents = [...S.byId.values()].map(v => v.L && v.L.e).filter(Boolean); } }
function setMow(on, onChange) {
  if (!S) return; if (!on) { S.mow = null; if (S.mowRing) S.mowRing.visible = false; S.controls.enabled = true; return; }
  S.mow = { onChange }; S.controls.autoRotate = false;
  if (!S.mowRing) { S.mowRing = new THREE.Mesh(new THREE.RingGeometry(.95, 1.05, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .8, depthWrite: false })); S.mowRing.rotation.x = -Math.PI / 2; S.mowRing.position.y = .04; S.scene.add(S.mowRing); }
  S.mowRing.visible = false; onChange && onChange(tidyness());
}
function setEdit(on, onSelect) {
  if (!S) return; if (!on) { selectDecor(null); S.edit = null; S.controls.autoRotate = false; return; }
  S.edit = { sel: null, onSelect }; S.controls.autoRotate = false;
}
function addDecor(type) {
  if (!S || !DECOR[type]) return null; const { camera, controls } = S;
  const fwd = controls.target.clone().sub(camera.position).setY(0).normalize(); const base = fwd.multiplyScalar(-Math.min(2.6, S.R * .35));
  let best = null; for (let k = 0; k < 40; k++) { const a = k * 2.39996, r = Math.sqrt(k) * .55; const x = base.x + Math.cos(a) * r, z = base.z + Math.sin(a) * r; if (Math.hypot(x, z) > S.R - 1) continue;
    let near = 9; for (const L of S.lay || []) near = Math.min(near, Math.hypot(L.x - x, L.z - z)); for (const d of S.decor.values()) near = Math.min(near, Math.hypot(d.item.x - x, d.item.z - z)); if (near > .9) { best = [x, z]; break; } if (!best) best = [x, z]; }
  const id = type + ':' + Date.now().toString(36); const item = { id, type, x: best[0], z: best[1], rot: Math.atan2(camera.position.x - best[0], camera.position.z - best[1]) };
  setDecor([...[...S.decor.values()].map(d => d.item), item]); selectDecor(id); emitDecor(); return id;
}
function decorAction(act) {
  if (!S || !S.edit || !S.edit.sel) return; const d = S.decor.get(S.edit.sel); if (!d) return;
  if (act === 'rotate') { d.item.rot = (d.item.rot || 0) + Math.PI / 4; d.obj.rotation.y = d.item.rot; }
  if (act === 'remove') { const id = S.edit.sel; selectDecor(null); S.decorG.remove(d.obj); S.decor.delete(id); }
  emitDecor();
}

function unmount() { if (!S) return; cancelAnimationFrame(S.raf); S.ro && S.ro.disconnect(); S.controls.dispose(); S.off.abort();
  // Free this garden's shapes and pictures; the renderer and the materials stay, so their shaders stay compiled.
  S.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); [o.material].flat().forEach(m => m && Object.values(m).forEach(v => v && v.isTexture && v.dispose())); });
  S = null; }
function stats() { if (!S) return { plants: 0, trees: 0, seeds: 0 }; const vis = S.items.filter(i => i.obj.visible); return { plants: vis.filter(i => !i.L.tree && !i.L.seed).length, trees: vis.filter(i => i.L.tree).length, seeds: vis.filter(i => i.L.seed).length }; }

window.AtmosGarden = { mount, setEntries, setNeighbors, setTime, unmount, stats, flyTo, arrive, visit, cloudRush, setTheme, splash, SKIN, setGuest, sayMe, sayRemote, setRemote, moveRemote, removeRemote, clearRemotes, myAvatar, setHarvested, fruitPop, setFishing, reel, setMow, setMowData, tidyness, setArrange, setPositions, mowCells: () => (S ? S.mowCells : {}), setResident, themeFor, setDecor, setEdit, addDecor, decorAction, landTier, landR, TIERS, DECOR_TYPES, get mounted() { return !!S; }, get busy() { return !!(S && S.anim); } };
window.dispatchEvent(new Event('atmos-garden-ready'));
