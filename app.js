import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PRODUCTS, PATTERNS, FINISHES, defaultState, buildGeometry, createProduct, createFootball } from './models.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const KINDS = Object.keys(PRODUCTS);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;

/* ---------- durum ---------- */
const KEY = 'gridforge-v1';
const HEX = /^#[0-9a-f]{6}$/i;
function sanitize(raw) {
  const out = {};
  for (const k of KINDS) {
    const d = defaultState(k), s = raw?.[k];
    if (s) {
      for (const z in d.colors) if (HEX.test(s.colors?.[z])) d.colors[z] = s.colors[z];
      if (PATTERNS.some(p => p[0] === s.pattern)) d.pattern = s.pattern;
      if (FINISHES.some(p => p[0] === s.finish)) d.finish = s.finish;
      if (PRODUCTS[k].options.values.some(v => v[0] === s.option)) d.option = s.option;
      if (PRODUCTS[k].models.some(v => v[0] === s.model)) d.model = s.model;
      if (typeof s.name === 'string') d.name = s.name.slice(0, 12);
      if (typeof s.number === 'string') d.number = s.number.replace(/\D/g, '').slice(0, 2);
    }
    out[k] = d;
  }
  return out;
}
let saved = window.claude?.hot?.data;
if (!saved?.glove) { try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { saved = null; } }
let state = sanitize(saved);
window.claude?.hot?.snapshot?.(() => state);
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

/* ---------- ortak sahne araçları ---------- */
function makeRenderer(host) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.08;
  host.prepend(r.domElement);
  return r;
}
// stadyum ışıklarını taklit eden yansıma ortamı
function makeEnv(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x3d4766, side: THREE.BackSide })));
  const panel = (w, h, x, y, z, color, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(9, 5, 3, 9, 7, 0xffffff, 3.2);
  panel(2, 12, -11, 2, 3, 0xbcd0ff, 2.6);
  panel(2, 12, 11, 1, -3, 0xffffff, 2.2);
  panel(12, 2, 0, 3, -11, 0x6d8cff, 2.4);
  panel(10, 10, 0, -11, 2, 0x5b6275, .9);
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, .02).texture;
  p.dispose();
  return t;
}
function lights(scene, rim = 0x4f6bff) {
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(3, 5, 4);
  const back = new THREE.DirectionalLight(rim, 2.4); back.position.set(-4, 2, -4);
  scene.add(key, back, new THREE.HemisphereLight(0xdfe6ff, 0x1a1d2c, .55));
}
function fitRenderer(view) {
  const w = view.host.clientWidth, h = view.host.clientHeight;
  if (!w || !h) return;
  if (w !== view.w || h !== view.h) {
    view.w = w; view.h = h;
    view.renderer.setSize(w, h, false);
    view.camera.aspect = w / h;
    view.camera.updateProjectionMatrix();
  }
}
const visible = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };

/* ---------- açılış sahnesi ---------- */
const WAYS = [
  { main:'#ff4a0e', trim:'#f5f6f2', palm:'#10131c', finger:'#ff4a0e', wrist:'#10131c', cap:'#10131c', lace:'#f5f6f2', sole:'#f5f6f2', stud:'#10131c', pad:'#2b3040', mask:'#20242f', strap:'#f5f6f2', visor:'#2340f5', pat:'#b32600', text:'#f5f6f2' },
  { main:'#2340f5', trim:'#f5f6f2', palm:'#0d1020', finger:'#2340f5', wrist:'#f5f6f2', cap:'#0d1020', lace:'#f5f6f2', sole:'#e9ebf2', stud:'#ff4a0e', pad:'#141a3a', mask:'#e9ebf2', strap:'#f5f6f2', visor:'#10131c', pat:'#0b1a8f', text:'#f5f6f2' },
  { main:'#eef0ea', trim:'#2340f5', palm:'#10131c', finger:'#eef0ea', wrist:'#10131c', cap:'#c9cdda', lace:'#10131c', sole:'#ffffff', stud:'#2340f5', pad:'#c9cdda', mask:'#2340f5', strap:'#10131c', visor:'#ff4a0e', pat:'#b9bfd0', text:'#10131c' },
  { main:'#12151f', trim:'#ff4a0e', palm:'#05060a', finger:'#12151f', wrist:'#ff4a0e', cap:'#05060a', lace:'#ff4a0e', sole:'#20242f', stud:'#c9cdda', pad:'#20242f', mask:'#8d93a5', strap:'#c9cdda', visor:'#ff4a0e', pat:'#2b3040', text:'#f5f6f2' },
];
function makeHero() {
  const host = $('#heroStage');
  const renderer = makeRenderer(host);
  const scene = new THREE.Scene();
  scene.environment = makeEnv(renderer);
  lights(scene, 0xff6a2a);
  const camera = new THREE.PerspectiveCamera(32, 1, .1, 60);
  camera.position.set(0, 0, 12);
  const bodies = [];
  const small = innerWidth < 700;
  const plan = ['helmet','cleat','ball','glove','sleeve','ball','helmet','glove','cleat','ball','glove','sleeve','cleat','helmet','ball','glove'].slice(0, small ? 10 : 16);
  plan.forEach((kind, i) => {
    let obj;
    if (kind === 'ball') obj = createFootball();
    else {
      const way = WAYS[(i * 3 + 1) % 4], d = defaultState(kind);
      for (const z in d.colors) d.colors[z] = way[z] ?? d.colors[z];
      d.finish = i % 3 === 0 ? 'metal' : 'gloss';
      d.model = PRODUCTS[kind].models[i % PRODUCTS[kind].models.length][0];
      d.name = ''; d.number = String([12, 7, 88, 21, 4, 56][i % 6]);
      obj = createProduct(kind, d).root;
    }
    const s = { helmet: .82, cleat: .66, ball: .82, glove: .72, sleeve: .64 }[kind] * (small ? .85 : 1);
    const big = small ? 1 : 1.45;
    obj.scale.setScalar(s * big);
    const a = i * 2.4, rr = 2 + (i % 5) * .8;
    obj.position.set(Math.cos(a) * rr * 1.6, Math.sin(a) * rr * .8, ((i * 7) % 5 - 2) * .7);
    obj.rotation.set(i * 1.3, i * .7, i * .4);
    scene.add(obj);
    bodies.push({ obj, v: new THREE.Vector3(), r: (kind === 'sleeve' ? 1.15 : 1.1) * s * big, spin: new THREE.Vector3(Math.sin(i) * .25, Math.cos(i * 2) * .3, Math.sin(i * 3) * .2) });
  });
  const pointer = new THREE.Vector2(9, 9), target = new THREE.Vector3(99, 99, 0);
  host.addEventListener('pointermove', e => {
    const r = host.getBoundingClientRect();
    pointer.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    const h = Math.tan(THREE.MathUtils.degToRad(16)) * 12;
    target.set(pointer.x * h * camera.aspect, pointer.y * h, 0);
  });
  host.addEventListener('pointerleave', () => { pointer.set(9, 9); target.set(99, 99, 0); });
  const d = new THREE.Vector3();
  const view = { host, renderer, camera };
  function physics(dt) {
    const wide = clamp(camera.aspect, .6, 2.4);
    for (const b of bodies) {
      const p = b.obj.position;
      b.v.x -= p.x * 1.4 / (wide * wide) * dt; b.v.y -= p.y * 2.2 * dt; b.v.z -= p.z * 2.2 * dt;
      d.set(p.x - target.x, p.y - target.y, 0);
      const l = d.length(), min = b.r + 1.1;
      if (l < min) b.v.addScaledVector(d.divideScalar(l || 1), (min - l) * 28 * dt);
      b.v.multiplyScalar(Math.pow(.18, dt));
    }
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      d.subVectors(b.obj.position, a.obj.position);
      const l = d.length(), min = a.r + b.r;
      if (l < min && l > 1e-4) {
        d.divideScalar(l);
        const push = (min - l) * .5;
        a.obj.position.addScaledVector(d, -push * .5); b.obj.position.addScaledVector(d, push * .5);
        a.v.addScaledVector(d, -push * 1.5); b.v.addScaledVector(d, push * 1.5);
      }
    }
    for (const b of bodies) {
      b.obj.position.addScaledVector(b.v, dt);
      const boost = 1 + b.v.length() * 1.5;
      b.obj.rotation.x += b.spin.x * dt * boost; b.obj.rotation.y += b.spin.y * dt * boost; b.obj.rotation.z += b.spin.z * dt * boost;
    }
  }
  for (let i = 0; i < 260; i++) physics(1 / 60);
  view.frame = dt => {
    fitRenderer(view);
    if (!reduced) physics(dt);
    camera.position.x = lerp(camera.position.x, Math.abs(pointer.x) < 2 ? pointer.x * .7 : 0, .04);
    camera.position.y = lerp(camera.position.y, Math.abs(pointer.y) < 2 ? pointer.y * .5 : 0, .04);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };
  return view;
}

/* ---------- kaydırma filmi ---------- */
function turfTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#14452c' : '#103a26'; x.fillRect(0, i * 128, 1024, 128); }
  for (let i = 0; i < 26000; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '150,220,150'},.13)`; x.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 3); }
  x.fillStyle = 'rgba(245,246,242,.85)';
  for (let i = 0; i <= 8; i++) x.fillRect(0, i * 128 - 3, 1024, 6);
  for (let y = 0; y < 1024; y += 25.6) for (const px of [340, 660]) x.fillRect(px, y, 34, 4);
  x.font = 'italic 900 84px Archivo, sans-serif'; x.textAlign = 'center';
  ['20','30','40','50'].forEach((t, i) => { x.fillText(t, 150, 160 + i * 256); x.fillText(t, 874, 160 + i * 256); });
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  return tx;
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.18, 'rgba(210,225,255,.65)'); g.addColorStop(1, 'rgba(140,170,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function makeFilm() {
  const host = $('#filmPin'), section = $('#film');
  const renderer = makeRenderer(host);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090e1d);
  scene.fog = new THREE.Fog(0x090e1d, 9, 30);
  scene.environment = makeEnv(renderer);
  lights(scene);
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 80);
  const tex = turfTexture(); tex.repeat.set(1, 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 52), new THREE.MeshStandardMaterial({ map: tex, roughness: .95, envMapIntensity: .25 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.85; scene.add(floor);
  const glow = glowTexture();
  for (const x of [-9, -5.5, 5.5, 9]) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.position.set(x, 3.7 - Math.abs(x) * .05, -13); s.scale.setScalar(2.3); scene.add(s);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.05, .016, 8, 160), new THREE.MeshBasicMaterial({ color: 0xff4a0e }));
  ring.rotation.x = Math.PI / 2; ring.position.y = -1.82; scene.add(ring);
  const N = 500, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) pos.set([(Math.random() - .5) * 18, Math.random() * 8 - 1.8, (Math.random() - .5) * 16], i * 3);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: .06, map: glow, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(dust);
  const items = KINDS.map(k => { const p = createProduct(k, state[k]); p.root.visible = false; scene.add(p.root); return p; });
  const chapters = $$('.chapter');
  const view = { host, renderer, camera, items };
  let smooth = 0, time = 0;
  view.frame = dt => {
    fitRenderer(view);
    time += dt;
    const r = section.getBoundingClientRect();
    const goal = clamp(-r.top / Math.max(r.height - innerHeight, 1), 0, .9999);
    smooth = reduced || Math.abs(goal - smooth) > .4 ? goal : lerp(smooth, goal, 1 - Math.pow(.002, dt));
    const u = smooth * KINDS.length, i = Math.floor(u), f = u - i;
    const inK = i === 0 ? 1 : clamp(f / .18, 0, 1), outK = i === KINDS.length - 1 ? 0 : clamp((f - .82) / .18, 0, 1);
    const ease = t => t * t * (3 - 2 * t);
    const wide = camera.aspect > 1;
    items.forEach((p, k) => {
      p.root.visible = k === i;
      if (k !== i) return;
      const a = ease(inK), b = ease(outK);
      p.root.position.set(wide ? 1.25 : 0, (wide ? 0 : .7) + Math.sin(time * 1.3) * .07 + (1 - a) * -2.4 + b * 2.8, 0);
      p.root.rotation.y = -1.1 + f * 2.5 + (1 - a) * -2 + b * 2;
      p.root.rotation.z = p.kind === 'sleeve' ? -.3 : p.kind === 'glove' ? .12 : 0;
      p.root.scale.setScalar((p.kind === 'cleat' ? 1.02 : p.kind === 'sleeve' ? .95 : 1.15) * (wide ? 1 : .7) * (.6 + .4 * a) * (1 - .3 * b));
    });
    ring.position.x = wide ? 1.25 : 0;
    const dist = (wide ? 9.2 : 11) - Math.sin(f * Math.PI) * 1.5;
    camera.position.set(Math.sin((f - .5) * .5) * 2, 1.5 - f * .9, dist);
    camera.lookAt(0, -.15, 0);
    chapters.forEach((el, k) => {
      const o = k === i ? Math.min(ease(inK), 1 - ease(outK)) : 0;
      el.style.opacity = o; el.style.visibility = o > .02 ? 'visible' : 'hidden';
      el.style.transform = `translateY(${(1 - o) * 30}px)`;
    });
    $('#yard').style.top = smooth * 88 + '%';
    dust.rotation.y = time * .025;
    tex.offset.y = smooth * .5;
    renderer.render(scene, camera);
  };
  return view;
}

/* ---------- stüdyo ---------- */
let current = 'glove', zone = 'main', hiT = 0, studio, film, hero;
const logos = {};
const HOME = {
  glove: [[2.45, .06, 0], [-1.05, .1, 0], [-.3, .08, 0]],
  cleat: [[.55, .22, 0], [1.5, .15, 0], [3.7, .25, 0]],
  sleeve: [[.25, .05, 0], [1.5, .05, 0], [3.35, .05, 0]],
  helmet: [[-.9, .12, 0], [0, .05, 0], [2.4, .2, 0]],
};
// eldiven sırtı ve numara ön görünümde kameraya baksın
HOME.glove = [[.35, .06], [-1.25, .1], [3.14, .08]];
HOME.cleat = [[.5, .24], [0, .1], [-2.4, .25]];
HOME.sleeve = [[.2, .05], [1.5, .05], [3.35, .05]];
HOME.helmet = [[.75, .14], [0, .05], [-2.2, .2]];
const ZOOM = { glove: 7.6, cleat: 8.4, sleeve: 8.8, helmet: 7.2 };

function makeStudio() {
  const host = $('#view');
  const renderer = makeRenderer(host);
  const scene = new THREE.Scene();
  scene.environment = makeEnv(renderer);
  lights(scene);
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false; controls.enableZoom = false; controls.enableDamping = true;
  controls.minPolarAngle = .35; controls.maxPolarAngle = 2.6;
  controls.autoRotate = !reduced; controls.autoRotateSpeed = 1.1;
  renderer.domElement.style.touchAction = 'pan-y';
  const shadowC = document.createElement('canvas'); shadowC.width = shadowC.height = 128;
  const sx = shadowC.getContext('2d'), g = sx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); sx.fillStyle = g; sx.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowC), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -1.75; scene.add(shadow);
  const items = {};
  for (const k of KINDS) { items[k] = createProduct(k, state[k]); items[k].root.visible = false;
    if (k === 'sleeve') items[k].root.rotation.z = -.32; scene.add(items[k].root); }
  let dist = ZOOM.glove, goalDist = dist, fly = null, pop = 1;
  const sph = new THREE.Spherical();
  const fitDist = () => dist * Math.max(1, .95 / camera.aspect);
  function place(az, el) { camera.position.setFromSphericalCoords(fitDist(), Math.PI / 2 - el, az); camera.lookAt(0, 0, 0); }
  const view = { host, renderer, camera, items, scene, controls };
  view.look = (i, instant) => {
    const [az, el] = HOME[current][i];
    if (instant || reduced) { place(az, el); fly = null; }
    else fly = { az, el };
  };
  view.select = k => {
    Object.values(items).forEach(p => p.root.visible = false);
    items[k].root.visible = true;
    dist = goalDist = ZOOM[k]; pop = reduced ? 1 : 0;
    view.look(0, true);
  };
  view.zoom = d => goalDist = clamp(goalDist * (d > 0 ? .82 : 1.22), ZOOM[current] * .5, ZOOM[current] * 1.4);
  controls.addEventListener('start', () => { fly = null; controls.autoRotate = false; $('#spin').setAttribute('aria-pressed', 'false'); });
  view.frame = dt => {
    fitRenderer(view);
    pop = Math.min(1, pop + dt * 2.2);
    const e = 1 - Math.pow(1 - pop, 3);
    const root = items[current].root;
    root.scale.setScalar(.6 + .4 * e);
    root.rotation.y = (1 - e) * -2.2;
    dist = lerp(dist, goalDist, 1 - Math.pow(.01, dt));
    sph.setFromVector3(camera.position);
    if (fly) {
      let da = fly.az - sph.theta; da = Math.atan2(Math.sin(da), Math.cos(da));
      const k = 1 - Math.pow(.004, dt);
      sph.theta += da * k; sph.phi = lerp(sph.phi, Math.PI / 2 - fly.el, k);
      if (Math.abs(da) < .005) fly = null;
    }
    sph.radius = fitDist();
    camera.position.setFromSpherical(sph);
    controls.update(dt);
    hiT = Math.max(0, hiT - dt);
    items[current].highlight(zone, Math.sin(Math.min(hiT / .7, 1) * Math.PI) * .55);
    renderer.render(scene, camera);
  };
  // saydam zeminli ürün fotoğrafı
  view.snapshot = (k, w, h, az, el) => {
    const keep = { size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio(), pos: camera.position.clone(), aspect: camera.aspect };
    const vis = {}; for (const n of KINDS) { vis[n] = items[n].root.visible; items[n].root.visible = n === k; }
    const root = items[k].root, s = root.scale.x, ry = root.rotation.y;
    root.scale.setScalar(1); root.rotation.y = 0; items[k].highlight(zone, 0);
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    camera.position.setFromSphericalCoords(ZOOM[k] * Math.max(1, .95 / camera.aspect) * .93, Math.PI / 2 - el, az); camera.lookAt(0, 0, 0);
    shadow.visible = false;
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    shadow.visible = true;
    for (const n of KINDS) items[n].root.visible = vis[n];
    root.scale.setScalar(s); root.rotation.y = ry;
    renderer.setPixelRatio(keep.ratio); renderer.setSize(keep.size.x, keep.size.y, false);
    camera.aspect = keep.aspect; camera.updateProjectionMatrix(); camera.position.copy(keep.pos); camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    return url;
  };
  return view;
}

/* ---------- arayüz ---------- */
const SWATCHES = [['#f5f6f2','Beyaz'],['#10131c','Siyah'],['#8d93a5','Gümüş'],['#ff4a0e','Turuncu'],['#d8102e','Kırmızı'],['#7a1030','Bordo'],['#ffc20e','Altın sarısı'],['#c6f218','Neon yeşil'],['#0f6b45','Çim yeşili'],['#12b5a5','Turkuaz'],['#4bb4ff','Gök mavisi'],['#2340f5','Saha mavisi'],['#0b1a4f','Lacivert'],['#6a2bd9','Mor'],['#ff3d9a','Pembe']];
const TEAMS = [
  ['Gece maçı', '#10131c', '#c6f218', '#f5f6f2'],
  ['Buz fırtınası', '#f5f6f2', '#4bb4ff', '#0b1a4f'],
  ['Kızıl hücum', '#d8102e', '#10131c', '#f5f6f2'],
  ['Altın lig', '#0b1a4f', '#ffc20e', '#f5f6f2'],
  ['Zehir', '#6a2bd9', '#c6f218', '#10131c'],
];
function themed(kind, base, accent, third) {
  const m = { main: base, finger: base, palm: third === base ? '#10131c' : third, wrist: third, cap: third, trim: accent, lace: accent, sole: third, stud: accent, pad: third, mask: third, strap: third, visor: accent, pat: accent, text: third };
  if (kind === 'glove') m.palm = '#10131c';
  if (contrast(m.text, base) < 2.2) m.text = contrast('#f5f6f2', base) > contrast('#10131c', base) ? '#f5f6f2' : '#10131c';
  const out = {};
  for (const z in state[kind].colors) out[z] = m[z] ?? state[kind].colors[z];
  return out;
}
function contrast(a, b) {
  const L = h => { const c = new THREE.Color(h); return .2126 * c.r + .7152 * c.g + .0722 * c.b; };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p);
  return (x + .05) / (y + .05);
}

function button(label, pressed, onClick) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label;
  if (pressed !== null) b.setAttribute('aria-pressed', pressed);
  b.onclick = onClick;
  return b;
}
const modelName = k => PRODUCTS[k].models.find(m => m[0] === state[k].model)[2];
const nameChapters = () => $$('.chapter').forEach(el => el.querySelector('h2').textContent = modelName(el.dataset.k));
let kitTimer;
function update(kinds = [current]) {
  for (const k of kinds) { studio.items[k].apply(state[k]); film.items[KINDS.indexOf(k)].apply(state[k]); }
  persist();
  nameChapters();
  clearTimeout(kitTimer); kitTimer = setTimeout(renderKit, 450);
}
function renderPanel() {
  const P = PRODUCTS[current], s = state[current];
  if (!P.zones.some(z => z[0] === zone)) zone = 'main';
  const focus = document.activeElement, fk = focus?.closest?.('.panel .chips, .panel .sw, #tabs'), fi = fk ? [...fk.children].indexOf(focus) : -1;
  $('#model').textContent = modelName(current);
  $('#models').replaceChildren(...P.models.map(([v, label]) => button(label, s.model === v, () => { s.model = v; update(); renderPanel(); })));
  $('#tabs').replaceChildren(...KINDS.map(k => button(PRODUCTS[k].ad, k === current, () => select(k))));
  $('#zones').replaceChildren(...P.zones.map(([z, label]) => {
    const b = button(label, z === zone, () => { zone = z; hiT = .7; renderPanel(); });
    const i = document.createElement('i'); i.style.background = s.colors[z]; b.prepend(i);
    return b;
  }));
  const sw = SWATCHES.map(([hex, label]) => {
    const b = button('', s.colors[zone].toLowerCase() === hex, () => { s.colors[zone] = hex; update(); renderPanel(); });
    b.style.background = hex; b.title = label; b.setAttribute('aria-label', label);
    return b;
  });
  const custom = document.createElement('label'); custom.title = 'Özel renk';
  const inp = document.createElement('input'); inp.type = 'color'; inp.value = s.colors[zone]; inp.setAttribute('aria-label', 'Özel renk');
  inp.oninput = () => { s.colors[zone] = inp.value; update(); $('#zones [aria-pressed=true] i').style.background = inp.value; };
  inp.onchange = renderPanel;
  custom.append(inp);
  $('#swatches').replaceChildren(...sw, custom);
  const chips = (id, list, key) => $(id).replaceChildren(...list.map(([v, label]) => button(label, s[key] === v, () => { s[key] = v; update(); renderPanel(); })));
  chips('#patterns', PATTERNS, 'pattern');
  chips('#finishes', FINISHES, 'finish');
  chips('#options', P.options.values, 'option');
  $('#optLabel').textContent = P.options.label;
  if (document.activeElement !== $('#name')) $('#name').value = s.name;
  if (document.activeElement !== $('#number')) $('#number').value = s.number;
  $('#logoOff').hidden = !logos[current];
  if (fi >= 0) fk.children[fi]?.focus({ preventScroll: true });
}
function select(k) {
  current = k; zone = 'main';
  studio.select(k);
  renderPanel();
}
function renderKit() {
  $('#cards').replaceChildren(...KINDS.map(k => {
    const b = document.createElement('button'); b.type = 'button';
    const img = document.createElement('img'); img.alt = `${PRODUCTS[k].ad} tasarımın`;
    img.src = studio.snapshot(k, 480, 600, ...HOME[k][0]);
    const t = document.createElement('span'); t.textContent = `${PRODUCTS[k].ad}, ${modelName(k)}`;
    b.append(img, t);
    b.onclick = () => { select(k); $('#studio').scrollIntoView(); };
    return b;
  }));
}
const encode = () => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(state))));
const decode = str => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(str.trim()), c => c.charCodeAt(0))));

function wireUI() {
  $$('[data-go]').forEach(b => b.onclick = () => { select(b.dataset.go); $('#studio').scrollIntoView(); });
  $$('[data-view]').forEach(b => b.onclick = () => {
    studio.controls.autoRotate = false; $('#spin').setAttribute('aria-pressed', 'false');
    studio.look(+b.dataset.view);
  });
  $$('[data-zoom]').forEach(b => b.onclick = () => studio.zoom(+b.dataset.zoom));
  $('#spin').setAttribute('aria-pressed', String(!reduced));
  $('#spin').onclick = () => { const v = studio.controls.autoRotate = !studio.controls.autoRotate; $('#spin').setAttribute('aria-pressed', String(v)); };
  $('#name').oninput = e => { for (const k of KINDS) state[k].name = e.target.value; update(KINDS); };
  $('#number').oninput = e => { e.target.value = e.target.value.replace(/\D/g, ''); for (const k of KINDS) state[k].number = e.target.value; update(KINDS); };
  $('#logo').onchange = e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    const img = new Image(), url = URL.createObjectURL(file), k = current;
    img.onload = () => {
      // boyutu olmayan SVG için kare kabul et
      if (!img.width) { img.width = img.height = 300; }
      logos[k] = img; studio.items[k].setLogo(img); film.items[KINDS.indexOf(k)].setLogo(img);
      URL.revokeObjectURL(url); update(); renderPanel();
    };
    img.onerror = () => { URL.revokeObjectURL(url); alertMsg('Bu dosya açılamadı. PNG veya JPG dene.'); };
    img.src = url;
  };
  $('#logoOff').onclick = () => { delete logos[current]; studio.items[current].setLogo(null); film.items[KINDS.indexOf(current)].setLogo(null); update(); renderPanel(); };
  $('#teams').replaceChildren(...TEAMS.map(([label, a, b, c]) => button(label, null, () => { state[current].colors = themed(current, a, b, c); update(); renderPanel(); })));
  $('#random').onclick = () => {
    const pick = list => list[Math.random() * list.length | 0];
    const base = pick(SWATCHES)[0];
    let acc = pick(SWATCHES)[0]; while (contrast(base, acc) < 2) acc = pick(SWATCHES)[0];
    const third = pick(['#f5f6f2', '#10131c']);
    Object.assign(state[current], { colors: themed(current, base, acc, third), pattern: pick(PATTERNS)[0], finish: pick(FINISHES)[0] });
    update(); renderPanel();
  };
  $('#reset').onclick = () => {
    state[current] = { ...defaultState(current), model: state[current].model };
    delete logos[current]; studio.items[current].setLogo(null); film.items[KINDS.indexOf(current)].setLogo(null);
    update(); renderPanel();
  };
  $('#matchAll').onclick = () => {
    const c = state[current].colors, base = c.main, acc = c.trim, third = c.palm ?? c.cap ?? c.mask ?? '#10131c';
    for (const k of KINDS) if (k !== current) Object.assign(state[k], { colors: themed(k, base, acc, third), finish: state[current].finish, pattern: state[current].pattern });
    update(KINDS);
    $('#matchAll').textContent = 'Uygulandı';
    setTimeout(() => $('#matchAll').textContent = 'Bu renkleri tüm ürünlere uygula', 1600);
  };
  $('#copy').onclick = async () => {
    $('#code').value = encode();
    try { await navigator.clipboard.writeText($('#code').value); alertMsg('Kod kopyalandı.'); }
    catch { $('#code').select(); alertMsg('Kod kutuda seçili. Kopyalamak için Ctrl+C veya Cmd+C.'); }
  };
  $('#load').onclick = () => {
    try {
      const raw = decode($('#code').value);
      if (!raw.glove) throw 0;
      state = sanitize(raw); update(KINDS); renderPanel(); alertMsg('Tasarım yüklendi.');
    } catch { alertMsg('Kod okunamadı. Kodun tamamını yapıştırdığından emin ol.'); }
  };
  // claude.ai dışında (ör. GitHub Pages) tarayıcının kendi indirmesi kullanılır
  const offerPng = save => {
    $('#png').hidden = false;
    $('#png').onclick = async () => {
      const [az, el] = HOME[current][0];
      const url = studio.snapshot(current, 1600, 2000, az, el);
      try { await save(`gridforge-${current}.png`, url); } catch {}
    };
  };
  if (window.claude?.use) {
    window.claude.use('downloads').then(dl => {
      if (dl) offerPng(async (filename, url) => dl.save({ filename, data: await (await fetch(url)).blob() }));
    });
  } else {
    offerPng((filename, url) => Object.assign(document.createElement('a'), { href: url, download: filename }).click());
  }
}
let msgTimer;
function alertMsg(t) { $('#msg').textContent = t; clearTimeout(msgTimer); msgTimer = setTimeout(() => $('#msg').textContent = '', 5000); }

/* ---------- başlat ---------- */
const progress = v => { $('#bar').style.width = v * 100 + '%'; $('#pct').textContent = Math.round(v * 100); };
async function start() {
  progress(.05);
  await Promise.race([document.fonts?.load('italic 900 100px Archivo') ?? 0, new Promise(r => setTimeout(r, 2500))]);
  progress(.15);
  await buildGeometry(p => progress(.15 + p * .6));
  const next = () => new Promise(r => setTimeout(r, 16));
  hero = makeHero(); progress(.85); await next();
  film = makeFilm(); progress(.93); await next();
  studio = makeStudio();
  wireUI(); nameChapters(); select(current); renderKit();
  progress(1);
  const views = [[hero, $('#heroStage')], [film, $('#film')], [studio, $('#view')]];
  let last = performance.now();
  const step = (dt, force) => { for (const [v, el] of views) if (force || visible(el)) v.frame(dt); };
  step(.016, true);
  setTimeout(() => $('#loader').classList.add('done'), 250);
  window.__gf = { step, select, state: () => state, update, renderPanel };
  const loop = now => {
    const dt = Math.min((now - last) / 1000, .05); last = now;
    if (!window.__test) step(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
start().catch(err => {
  console.error(err);
  $('#loadmsg').textContent = '3D sahne açılamadı. Tarayıcında donanım hızlandırmayı (WebGL) açıp sayfayı yenile.';
});
