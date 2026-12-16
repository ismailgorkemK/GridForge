import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* ---------- yardımcılar ---------- */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

// Catmull-Rom ile anahtar noktalardan yumuşak profil
function curve(keys) {
  return t => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const p0 = keys[Math.max(i - 1, 0)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(i + 2, keys.length - 1)];
    const h = p2[0] - p1[0], u = clamp((t - p1[0]) / h, 0, 1);
    const m1 = (p2[1] - p0[1]) / ((p2[0] - p0[0]) || 1) * h, m2 = (p3[1] - p1[1]) / ((p3[0] - p1[0]) || 1) * h;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * m2;
  };
}

function gridGeometry(nu, nv, fn, flip) {
  const pos = [], extra = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const r = fn(i / nu, j / nv);
    pos.push(r[0], r[1], r[2]);
    extra.push(r[3] ?? 0, r[4] ?? 0, r[5] ?? 0);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1;
    if (flip) idx.push(a, a + 1, b, b, a + 1, b + 1);
    else idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aP', new THREE.Float32BufferAttribute(extra, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const tube = (pts, r, closed = false, seg = 80) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), seg, r, 10, closed);

/* ---------- eldiven: mesafe alanından yüzey ---------- */
function roundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const t = clamp(((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return Math.hypot(px - ax - dx * t, py - ay - dy * t, pz - az - dz * t) - (r1 + (r2 - r1) * t);
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

const FINGERS = [
  [[-0.35, 0.3, 0], [-0.40, 0.90, 0.01], [-0.45, 1.33, -0.10]],
  [[-0.115, 0.34, 0], [-0.13, 0.98, 0.01], [-0.145, 1.48, -0.11]],
  [[0.12, 0.34, 0], [0.145, 0.93, 0.01], [0.17, 1.40, -0.11]],
  [[0.35, 0.28, 0], [0.42, 0.76, 0.0], [0.49, 1.13, -0.09]],
];
const gloveSDF = ({ grow, bottom, pads }) => (x, y, z) => {
  // avuç
  const qx = Math.abs(x) - 0.33, qy = Math.abs(y - 0.0) - 0.36, qz = Math.abs(z) - 0.035;
  const palm = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.14;
  let f = 9;
  for (const [a, b, c] of FINGERS) {
    f = Math.min(f, roundCone(x, y, z, ...a, ...b, 0.121, 0.108), roundCone(x, y, z, ...b, ...c, 0.108, 0.094));
  }
  let d = smin(palm, f, 0.09);
  const thumb = Math.min(
    roundCone(x, y, z, -0.22, -0.34, -0.03, -0.66, 0.08, -0.13, 0.22, 0.145),
    roundCone(x, y, z, -0.66, 0.08, -0.13, -0.86, 0.56, -0.20, 0.145, 0.102));
  d = smin(d, thumb, 0.11);
  let w = roundCone(x, y, z * 1.75, 0, -0.42, 0, 0, -1.12, 0, 0.36, 0.40) * 0.75;
  if (y > -0.78 && y < -0.55) w -= 0.022;
  d = smin(d, w, 0.12) - grow;
  if (pads && z > 0) {
    const back = clamp(z / .07, 0, 1);
    if (y > .55) { const f = ((y - .55) / .2) % 1; d -= .03 * back * clamp(Math.min(f - .1, .9 - f) / .12, 0, 1); }
    else if (y > .34) d -= .045 * back * clamp(Math.min(y - .34, .55 - y) / .05, 0, 1);
  }
  if (z > -.02 && y > .6) d += .011 * (Math.exp(-(((y - .86) / .028) ** 2)) + Math.exp(-(((y - 1.14) / .028) ** 2)));
  return Math.max(d, bottom - y);
};
const GLOVES = { catch: { grow: 0, bottom: -1.08, pads: false }, line: { grow: .008, bottom: -1.12, pads: true }, qb: { grow: -.011, bottom: -.86, pads: false } };

function surfaceNets(sdf, min, max, cell) {
  const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / cell) + 1);
  const [nx, ny, nz] = n;
  const val = new Float32Array(nx * ny * nz);
  const at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    val[at(i, j, k)] = sdf(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [], nor = [], idx = [];
  const corners = [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
  const edges = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  const e = 0.004;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = corners.map(o => val[at(i + o[0], j + o[1], k + o[2])]);
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (const [a, b] of edges) if ((c[a] < 0) !== (c[b] < 0)) {
      const t = c[a] / (c[a] - c[b]);
      sx += corners[a][0] + t * (corners[b][0] - corners[a][0]);
      sy += corners[a][1] + t * (corners[b][1] - corners[a][1]);
      sz += corners[a][2] + t * (corners[b][2] - corners[a][2]);
      m++;
    }
    if (!m) continue;
    const x = min[0] + (i + sx / m) * cell, y = min[1] + (j + sy / m) * cell, z = min[2] + (k + sz / m) * cell;
    vid[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
    const g = V(sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)).normalize();
    nor.push(g.x, g.y, g.z);
  }
  const step = [[1,0,0],[0,1,0],[0,0,1]];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = val[at(i, j, k)] < 0;
    for (let d = 0; d < 3; d++) {
      const s = step[d];
      if (a === (val[at(i + s[0], j + s[1], k + s[2])] < 0)) continue;
      const u = step[(d + 1) % 3], w = step[(d + 2) % 3];
      const q = [[0,0],[1,0],[1,1],[0,1]].map(([p, r]) => vid[at(i - u[0] * p - w[0] * r, j - u[1] * p - w[1] * r, k - u[2] * p - w[2] * r)]);
      if (a) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aP', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  return g;
}

/* ---------- krampon ---------- */
const cw = curve([[0,.07],[.035,.25],[.1,.34],[.22,.35],[.36,.30],[.5,.33],[.66,.43],[.8,.40],[.9,.31],[.97,.19],[1,.04]]);
const cT = curve([[0,.60],[.035,.86],[.1,.93],[.22,.82],[.34,.93],[.43,.89],[.56,.64],[.7,.44],[.84,.34],[.95,.28],[1,.24]]);
const cB = curve([[0,.15],[.05,.08],[.16,.02],[.5,0],[.7,0],[.85,.05],[.95,.13],[1,.22]]);
const TOPN = 2.25;
const spow = (v, n) => Math.sign(v) * Math.pow(Math.abs(v), 2 / n);
function shoePoint(s, th, grow = 0) {
  const w = cw(s) + grow, B = cB(s), T = cT(s), yc = B + (T - B) * 0.36;
  const c = Math.cos(th), q = Math.sin(th), n = q >= 0 ? TOPN : 5;
  const y = yc + (q >= 0 ? T - yc : yc - B) * spow(q, n);
  return [-1.5 + 3 * s, y, w * spow(c, n)];
}
const topPoint = (s, zn, lift = 0) => {
  const th = Math.acos(Math.sign(zn) * Math.pow(Math.abs(zn), TOPN / 2));
  const p = shoePoint(s, th);
  return V(p[0], p[1] + lift, p[2]);
};
const OPEN = { s: .215, rs: .15, z: .72 };

function cleatGeometries() {
  const upper = gridGeometry(150, 96, (u, v) => {
    const th = v * Math.PI * 2, p = shoePoint(u, th);
    return [...p, u, spow(Math.cos(th), Math.sin(th) >= 0 ? TOPN : 5), Math.sin(th)];
  });
  // burun ve topuk kapakları
  const cap = (s, dir) => gridGeometry(6, 96, (u, v) => {
    const th = v * Math.PI * 2, p = shoePoint(s, th), k = 1 - u;
    const yc = cB(s) + (cT(s) - cB(s)) * .36;
    return [p[0] + dir * .05 * Math.sin(u * Math.PI / 2), yc + (p[1] - yc) * k, p[2] * k, s, 0, -1];
  }, dir < 0);
  // topuk kalıbı
  const counter = gridGeometry(24, 80, (u, v) => {
    const s = .004 + u * .13, side = v < .5 ? v * 2 : 2 - v * 2;
    const hi = .66 - .5 * u, lo = -.12;
    const th = v < .5 ? Math.PI * (lo + (hi - lo) * side) : Math.PI * (1 - (lo + (hi - lo) * side));
    const p = shoePoint(s, th, .022);
    return [p[0] - .018, p[1], p[2]];
  });
  const sole = gridGeometry(120, 64, (u, v) => {
    const th = v * Math.PI * 2, w = cw(u) * 1.045 + .012, B = cB(u);
    const arch = Math.exp(-(((u - .42) / .13) ** 2));
    return [-1.515 + 3.03 * u, B - .02 + (.072 - .03 * arch) * spow(Math.sin(th), 5) + .025 * arch, w * (1 - .1 * arch) * spow(Math.cos(th), 3)];
  });
  const rim = [];
  for (let i = 0; i < 64; i++) {
    const t = i / 64 * Math.PI * 2;
    rim.push(topPoint(OPEN.s + OPEN.rs * Math.cos(t), OPEN.z * Math.sin(t), .004));
  }
  const makeSock = top => gridGeometry(14, 64, (u, v) => {
    const p = rim[Math.round(v * 64) % 64];
    const cx = -1.5 + 3 * .2, k = 1 - .22 * Math.sin(u * Math.PI * .75);
    return [cx + (p.x - cx) * k - .06 * u, p.y * (1 - u) + (top + (p.y - .9) * .25) * u, p.z * k, .1, 0, 0];
  });
  const collar = top => {
    const sock = makeSock(top), edge = [];
    for (let i = 0; i < 64; i++) {
      const p = sock.attributes.position, j = 14 * 65 + i;
      edge.push(V(p.getX(j), p.getY(j), p.getZ(j)));
    }
    return { sock, edge: tube(edge, .03, true, 96) };
  };
  const strap = gridGeometry(6, 40, (u, v) => {
    const p = shoePoint(.45 + u * .085, Math.PI * (.16 + .68 * v), .025);
    return [p[0] - .05 * Math.sin(v * Math.PI), p[1] + .05, p[2]];
  });
  const laces = [];
  for (let i = 0; i < 6; i++) {
    const s = .405 + i * .043;
    for (const d of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        pts.push(topPoint(s + t * .043, d * (-.42 + .84 * t), .018 + Math.sin(t * Math.PI) * .012));
      }
      laces.push(tube(pts, .019, false, 24));
    }
  }
  const layout = list => {
    const out = [];
    for (const [s, z] of list) for (const d of [-1, 1]) out.push([-1.5 + 3 * s, cB(s) - .165, d * cw(s) * z]);
    out.push([-1.5 + 3 * .95, cB(.95) - .14, 0]);
    return out;
  };
  const studs = layout([[.07,.55],[.2,.62],[.6,.66],[.74,.68],[.88,.5]]);
  const studsWide = layout([[.06,.62],[.17,.74],[.29,.68],[.56,.74],[.68,.76],[.79,.72],[.89,.55]]);
  return { counter, upper, capA: cap(0, -1), capB: cap(1, 1), sole, rim: tube(rim, .042, true, 128), mid: collar(1.08), high: collar(1.38), strap, laces, studs, studsWide };
}

/* ---------- kolluk ---------- */
const sr = curve([[0,.175],[.09,.185],[.24,.255],[.40,.335],[.52,.275],[.57,.272],[.68,.31],[.82,.385],[.93,.375],[1,.355]]);
const sleeveCenter = t => .30 - .95 * Math.sqrt((t - .55) ** 2 + .0022);
function sleeveGeometries(pad) {
  const f = (u, v, grow = 0) => {
    const a = v * Math.PI * 2;
    let r = sr(u) + grow;
    const near = Math.max(0, Math.cos(a - .5));
    if (pad) r += .06 * Math.exp(-Math.pow((u - .55) / .07, 4)) * Math.pow(near, .6);
    return [sleeveCenter(u) + Math.cos(a) * r, -1.72 + 3.44 * u, Math.sin(a) * r * .9, u, a, near];
  };
  const body = gridGeometry(160, 96, (u, v) => f(u, v));
  const ring = t => {
    const pts = [];
    for (let i = 0; i < 48; i++) { const p = f(t, i / 48, .004); pts.push(V(p[0], p[1], p[2])); }
    return tube(pts, .022, true, 96);
  };
  return { body, rimA: ring(0), rimB: ring(1) };
}

/* ---------- kask ---------- */
const brow = curve([[0,.30],[.55,.27],[.82,.08],[1.0,-.42],[1.3,-.66],[1.75,-.52],[2.4,-.50],[3.1416,-.46]]);
function shellPoint(az, el, k = 1) {
  const c = Math.cos(el);
  return V(c * Math.cos(az) * 1.08 * k, Math.sin(el) * 1.0 * k, c * Math.sin(az) * .95 * k);
}
function helmetGeometries() {
  const shell = gridGeometry(180, 70, (u, v) => {
    const az = -Math.PI + u * Math.PI * 2, e = brow(Math.abs(az));
    const p = shellPoint(az, e + (Math.PI / 2 - e) * v);
    return [p.x, p.y, p.z];
  }, true);
  const rimPts = [];
  for (let i = 0; i < 120; i++) { const az = -Math.PI + i / 120 * Math.PI * 2; rimPts.push(shellPoint(az, brow(Math.abs(az)), 1.004)); }
  const facePt = (az, y, span) => {
    const k = Math.pow(Math.cos(clamp(az / span, -1, 1) * Math.PI / 2), .65);
    const base = Math.sqrt(Math.max(1 - y * y, .1)) + .03;
    const r = base + (1.27 - base) * k;
    return V(r * Math.cos(az) * 1.06, y, r * Math.sin(az) * .95);
  };
  const bar = (y, span, dip = 0) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) { const az = -span + 2 * span * i / 24; pts.push(facePt(az, y - dip * Math.cos(az / span * Math.PI / 2), span)); }
    return tube(pts, .036, false, 96);
  };
  const vert = (az, y0, y1) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const y = y0 + (y1 - y0) * i / 10; pts.push(facePt(az, y, az > .7 || az < -.7 ? 1.08 : 1.02)); }
    return tube(pts, .033, false, 32);
  };
  const sides = [vert(.80, .06, -.47), vert(-.80, .06, -.47)];
  const masks = {
    mid: [bar(.04, 1.08), bar(-.24, 1.06), bar(-.50, .98, .04), vert(.34, .04, -.53), vert(-.34, .04, -.53), ...sides],
    open: [bar(-.02, 1.08), bar(-.50, .98, .04), ...sides],
    cage: [bar(.20, .95), bar(.03, 1.08), bar(-.15, 1.07), bar(-.33, 1.04), bar(-.52, .98, .04), vert(0, .2, -.56), vert(.34, .2, -.53), vert(-.34, .2, -.53), vert(.80, .2, -.47), vert(-.80, .2, -.47)],
  };
  const strap = [];
  for (const y of [-.50, -.66]) {
    const pts = [shellPoint(-1.25, y, 1.01), V(.55, y - .14, -.62), V(.88, y - .2, 0), V(.55, y - .14, .62), shellPoint(1.25, y, 1.01)];
    strap.push(tube(pts, .028, false, 64));
  }
  const cup = new THREE.SphereGeometry(.17, 32, 20); cup.scale(.7, .55, 1.25); cup.translate(.86, -.80, 0);
  const vp = (u, v) => {
    const az = -.92 + 1.84 * u, edge = Math.pow(Math.abs(2 * u - 1), 4);
    const lo = -.17 + .13 * edge + .035 * Math.exp(-(((u - .5) / .07) ** 2)), hi = .29 - .04 * edge;
    const p = facePt(az, lo + (hi - lo) * v, 1.1);
    return V(p.x * .925, p.y, p.z * .945);
  };
  const visor = gridGeometry(64, 14, (u, v) => { const p = vp(u, v); return [p.x, p.y, p.z]; }, true);
  const edgePts = [];
  for (let i = 0; i <= 32; i++) edgePts.push(vp(i / 32, 0));
  for (let i = 32; i >= 0; i--) edgePts.push(vp(i / 32, 1));
  const visorEdge = tube(edgePts, .012, true, 200);
  const bumpPts = [];
  for (let i = 0; i <= 30; i++) { const az = -.62 + 1.24 * i / 30; bumpPts.push(shellPoint(az, brow(Math.abs(az)) + .045, 1.02)); }
  const bumper = tube(bumpPts, .048, false, 64);
  const ridges = [-.36, .36].map(z => {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const a = .75 + 1.95 * i / 20, rz = z * (1 - .25 * Math.abs(i / 10 - 1));
      const r = Math.sqrt(1 - (rz / .95) ** 2);
      pts.push(V(Math.cos(a) * 1.08 * r, Math.sin(a) * r, rz).multiplyScalar(1.002));
    }
    return tube(pts, .022, false, 64);
  });
  const pads = [-1, 1].map(d => {
    const g = new THREE.SphereGeometry(.2, 24, 16); g.scale(1.25, 1.3, .45);
    g.translate(.48, -.38, d * .68); return g;
  });
  const clips = [];
  for (const d of [-1, 1]) for (const y of [.02, -.48]) { const p = facePt(d * .82, y, 1.08); clips.push([p.x, p.y, p.z, d * .82]); }
  return { shell, rim: tube(rimPts, .045, true, 240), masks, strap, cup, visor, visorEdge, bumper, ridges, pads, clips };
}

/* ---------- ürün verileri ---------- */
export const PRODUCTS = {
  glove: {
    ad: 'Eldiven', models: [['catch','Alıcı','Vise 2'],['line','Hat oyuncusu','Wall'],['qb','Oyun kurucu','Spiral']], zones: [['main','Sırt'],['palm','Avuç'],['finger','Parmaklar'],['wrist','Bilek'],['trim','Detay'],['pat','Desen'],['text','Yazı']],
    colors: { main:'#f4f4ef', palm:'#10131c', finger:'#f4f4ef', wrist:'#10131c', trim:'#ff4a0e', pat:'#ff4a0e', text:'#10131c' },
    options: { key:'grip', label:'Avuç tutuşu', values:[['dots','Nokta grip'],['lines','Şerit grip']] },
  },
  cleat: {
    ad: 'Krampon', models: [['speed','Alçak bilek, hız','Cutback'],['mid','Orta bilek, çok yönlü','Pivot'],['anchor','Yüksek bilek, hat','Anchor']], zones: [['main','Gövde'],['trim','Yan şerit'],['cap','Burun ve topuk'],['lace','Bağcık'],['sole','Taban'],['stud','Çivi'],['pat','Desen'],['text','Yazı']],
    colors: { main:'#2340f5', trim:'#f4f4ef', cap:'#0d1020', lace:'#f4f4ef', sole:'#e9ebf2', stud:'#ff4a0e', pat:'#0b1a8f', text:'#f4f4ef' },
    options: { key:'studs', label:'Çivi tipi', values:[['cone','Konik'],['blade','Bıçak']] },
  },
  sleeve: {
    ad: 'Kolluk', models: [['pad','Pedli dirsek','Armline'],['comp','Kompresyon','Glide']], zones: [['main','Ana renk'],['trim','Manşet'],['pad','Dirsek pedi'],['pat','Desen'],['text','Yazı']],
    colors: { main:'#10131c', trim:'#ff4a0e', pad:'#2b3040', pat:'#ff4a0e', text:'#f4f4ef' },
    options: { key:'cuff', label:'Manşet', values:[['band','Şeritli'],['clean','Sade']] },
  },
  helmet: {
    ad: 'Kask', models: [['mid','Orta kafes','Bulwark'],['open','Açık kafes','Scout'],['cage','Tam korumalı','Rampart']], zones: [['main','Kabuk'],['trim','Orta şerit'],['mask','Kafes'],['strap','Çene bağı'],['visor','Vizör'],['pat','Desen'],['text','Yazı']],
    colors: { main:'#ff4a0e', trim:'#f4f4ef', mask:'#20242f', strap:'#f4f4ef', visor:'#2340f5', pat:'#b32600', text:'#f4f4ef' },
    options: { key:'visor', label:'Vizör', values:[['yes','Vizörlü'],['no','Vizörsüz']] },
  },
};
export const PATTERNS = [['none','Düz'],['stripes','Çizgili'],['camo','Kamuflaj'],['fade','Geçişli'],['bolt','Zikzak'],['carbon','Karbon']];
export const FINISHES = [['matte','Mat'],['gloss','Parlak'],['metal','Metalik'],['chrome','Krom']];

export const defaultState = kind => ({
  colors: { ...PRODUCTS[kind].colors },
  pattern: 'none', finish: kind === 'helmet' ? 'gloss' : 'matte',
  option: PRODUCTS[kind].options.values[0][0],
  model: PRODUCTS[kind].models[0][0],
  name: 'YILMAZ', number: '12',
});

/* ---------- gölgelendirici ---------- */
const DECALS = {
  glove: [[V(0,0,.19), V(0,0,1), V(1,0,0), .66]],
  cleat: [[V(-.88,.41,.38), V(0,0,1), V(1,0,0), .4], [V(-.88,.41,-.38), V(0,0,-1), V(-1,0,0), .4]],
  sleeve: [[V(.02,-.75,.28), V(0,0,1), V(1,0,0), .54]],
  helmet: [[V(-.22,.06,.95), V(0,0,1), V(1,0,0), .92], [V(-.22,.06,-.95), V(0,0,-1), V(-1,0,0), .92]],
};

const ZONES = {
  glove: `
    vec3 c = uMain; float z = 0.; bool back = p.z > -.035;
    bool thumb = p.x < -.54 && p.y > -.1;
    bool fing = p.y > .53 || thumb;
    if (fing) { c = uFinger; z = 2.; }
    if (back && !fing) c = patterned(uMain, p);
    if (back && fing) c = patterned(uFinger, p);
    if (p.y > .53 && abs(n.z) < .34 && uModel < 1.5) { c = uTrim; z = 4.; }
    if (back && p.y > .36 && p.y < .55 && p.x > -.5 && uModel < 1.5) {
      float seg = step(.12, fract((p.x + .48) / .235));
      c = mix(c, uTrim, seg); if (seg > .5) z = 4.;
    }
    if (back && uModel > .5 && uModel < 1.5 && p.y > .55 && !thumb) {
      float f = fract((p.y - .55) / .2);
      if (f < .14 || f > .86) { c = uTrim; z = 4.; }
    }
    if (back && uModel > 1.5 && p.y < .42 && p.y > -.5 && abs(p.y - (-.30 + p.x * .5)) < .045) { c = uTrim; z = 4.; }
    if (back && uModel < .5 && p.y < .34 && p.y > -.46) {
      float v = abs(p.y - (-.34 + abs(p.x) * .34));
      if (v < .035) { c = uTrim; z = 4.; }
    }
    if (!back) {
      c = uPalm; z = 1.;
      float g = uOpt < .5 ? smoothstep(.34, .28, length(fract(p.xy * 17. + vec2(floor(p.y*17.)*.5, 0.)) - .5))
                          : step(.62, fract((p.y + abs(p.x)*.5) * 13.));
      c = mix(c, c * 1.9 + .035, g * .8);
    }
    if (p.y < -.50) { c = uWrist; z = 3.; }
    if (p.y < -.57 && p.y > -.76) { c = uTrim; z = 4.; }
    if (p.y < -1.0) { c = uTrim; z = 4.; }
    zone = z;`,
  cleat: `
    float s = vP.x, zn = vP.y, top = vP.z;
    if (s > OS - ORS && s < OS + ORS && top > 0.) {
      float a = (s - OS) / ORS, b = zn / OZ;
      if (a*a + b*b < 1. && uOpen > .5) discard;
    }
    vec3 c = patterned(uMain, p); float z = 0.;
    if (abs(p.z) > .12 && uModel < .5) {
      vec2 q = p.xy;
      float d = min(min(seg(q, vec2(-.62,.30), vec2(-.34,.30)), seg(q, vec2(-.34,.30), vec2(-.16,.50))),
                    min(min(seg(q, vec2(-.16,.50), vec2(.06,.14)), seg(q, vec2(.06,.14), vec2(.26,.38))),
                        min(seg(q, vec2(.26,.38), vec2(.42,.24)), seg(q, vec2(.42,.24), vec2(.85,.24))))) - .024;
      if (d < 0.) { c = uTrim; z = 1.; }
    }
    if (abs(p.z) > .12 && uModel > .5 && uModel < 1.5 && p.x > -.78 && p.x < .95) {
      float k = fract((p.x + .7) * 3.2);
      float h = .25 * (1. - (p.x + .7) / 2.1) * (1. - abs(k - .5) * 2.);
      if (p.y > .14 && p.y < .15 + h) { c = uTrim; z = 1.; }
    }
    if (abs(p.z) > .12 && uModel > 1.5 && p.x > -.7 && p.x < .7 && p.y > .1 && p.y < .5) {
      vec2 g = p.xy * 11.; g.x += step(1., mod(g.y, 2.)) * .5;
      if (length(fract(g) - .5) < .46 * (1. - (p.x + .7) / 1.5)) { c = uTrim; z = 1.; }
    }
    float toe = .86 - .08 * abs(zn), heel = .12 + .03 * (p.y - .4);
    if (s > toe || s < heel) { c = uCap; z = 2.; }
    if (top > 0. && abs(zn) < .52 && s > .385 && s < .68) { c = uCap; z = 2.; }
    if ((s > toe - .012 && s < toe) || (s > heel && s < heel + .012)) { c = uTrim; z = 1.; }
    if (s < .5 && s > .11 && p.y < .16 + .05 * sin(s*14.)) { c = uCap; z = 2.; }
    zone = z;`,
  sleeve: `
    float t = vP.x;
    vec3 c = patterned(uMain, p); float z = 0.;
    if (uModel < .5) {
      float m = exp(-pow((t - .55) / .075, 4.)) * pow(vP.z, .6);
      if (m > .42) {
        vec2 q = vec2(vP.y * 5.2, t * 30.);
        q.x += step(.5, fract(q.y * .5)) * .5;
        vec2 f = abs(fract(q) - .5);
        float cellv = 1. - step(.4, max(f.x, f.y));
        c = mix(uMain * .6, uPad, cellv); z = 2.;
      }
    }
    if (uOpt < .5) {
      if (t < .085 || t > .915) { c = uTrim; z = 1.; }
      if ((t > .10 && t < .112) || (t < .90 && t > .888)) { c = uTrim; z = 1.; }
    }
    zone = z;`,
  helmet: `
    vec3 c = patterned(uMain, p); float z = 0.;
    float az = abs(p.z);
    if (p.y > -.1 && az < .085) { c = uTrim; z = 1.; }
    if (p.y > -.1 && az > .12 && az < .15) { c = uTrim; z = 1.; }
    vec2 ear = vec2(p.x - .02, p.y + .2);
    float d = length(ear);
    if (az > .7 && d < .15) c = d < .115 ? vec3(.008) : uTrim;
    if (p.y > .55 && p.x > -.45 && p.x < .45) {
      if (uModel < .5) { if (az > .24 && az < .36 && fract(p.x * 4.) < .55) c = vec3(.01); }
      else if (uModel < 1.5) { if ((az > .2 && az < .245) || (az > .34 && az < .385)) c = vec3(.01); }
      else if (az > .19 && az < .48 && length(fract(vec2(p.x, az) * 7.) - .5) < .26) c = vec3(.01);
    }
    zone = z;`,
};
const ZONE_HI = {
  glove: { main:0, palm:1, finger:2, wrist:3, trim:4 }, cleat: { main:0, trim:1, cap:2 },
  sleeve: { main:0, trim:1, pad:2 }, helmet: { main:0, trim:1 },
};
const PAT_SCALE = { glove: 1, cleat: 1, sleeve: .8, helmet: .9 };

const THREAD = 'mix(c, vec3(dot(c, vec3(.3)) > .3 ? .12 : .75), .7)';
const SURFACE = {
  glove: `
    if (back) {
      float f = fade(p, 120.);
      gH += .0022 * sin(p.x * 120.) * sin(p.y * 120.) * f;
      c *= 1. - .045 * f * step(.55, sin(p.x * 120.) * sin(p.y * 120.));
    }
    float st = max(stitch(p.y + .53, p.x), stitch(p.y + .79, p.x));
    if (p.y > .53) st = max(st, stitch(abs(n.z) - .37, p.y));
    st = max(st, stitch(p.z + .035, p.y + p.x) * step(-.5, p.y));
    c = mix(c, ${THREAD}, st); gH += .006 * st;`,
  cleat: `
    if (z < .5) {
      float f = fade(p, 95.);
      float w = sin((p.x + p.y) * 68.) * sin((p.x - p.y) * 68.);
      gH += .003 * w * f; c *= 1. + .045 * w * f;
    }
    float st = max(stitch(s - toe - .018, zn * .6), stitch(s - heel - .02, p.y));
    if (top > 0.) { float a = (s - OS) / (ORS * 1.22), b = zn / (OZ * 1.22); st = max(st, stitch((sqrt(a*a + b*b) - 1.) * .2, atan(b, a) * .25)); }
    c = mix(c, ${THREAD}, st); gH += .006 * st;`,
  sleeve: `
    float f = fade(p, 130.);
    float rib = sin(vP.y * 62.) * .6 + sin(t * 440.) * .4;
    float cuff = 1. - step(.085, t) * step(t, .915);
    gH += (.0018 + .003 * cuff) * mix(rib, sin(vP.y * 90.), cuff) * f;
    c *= 1. + .035 * rib * f;
    float st = max(max(stitch(t - .086, vP.y * .3), stitch(t - .914, vP.y * .3)), stitch((vP.y - 3.6) * .28, t * 3.));
    c = mix(c, ${THREAD}, st); gH += .005 * st;`,
  helmet: `
    float hole = 1. - step(.011, dot(c, vec3(1.)) / 3.);
    gH -= .03 * hole;`,
};
function zoneMaterial(kind, U) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec3 aP; varying vec3 vP, vObj, vObjN;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = aP; vObj = position; vObjN = normal;');
    const head = `
      varying vec3 vP, vObj, vObjN;
      uniform vec3 uMain,uTrim,uPalm,uFinger,uWrist,uCap,uPad,uPat,uText;
      uniform float uPattern,uOpt,uModel,uOpen,uHi,uHiAmt;
      uniform sampler2D uDecal; uniform vec3 uDC[2],uDN[2],uDU[2]; uniform float uDS[2]; uniform int uDCount;
      #define OS ${OPEN.s}
      #define ORS ${OPEN.rs}
      #define OZ ${OPEN.z}
      float hsh(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(hsh(i),hsh(i+vec3(1,0,0)),f.x), mix(hsh(i+vec3(0,1,0)),hsh(i+vec3(1,1,0)),f.x), f.y),
                   mix(mix(hsh(i+vec3(0,0,1)),hsh(i+vec3(1,0,1)),f.x), mix(hsh(i+vec3(0,1,1)),hsh(i+vec3(1,1,1)),f.x), f.y), f.z); }
      float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p-a, ba = b-a; return length(pa - ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)); }
      vec3 patterned(vec3 base, vec3 p){
        vec3 q = p * ${PAT_SCALE[kind].toFixed(2)};
        float k = 0.;
        if (uPattern == 1.) k = smoothstep(.34,.36, fract((q.x*.8+q.y)*2.6)) * (1.-smoothstep(.62,.64, fract((q.x*.8+q.y)*2.6)));
        else if (uPattern == 2.) {
          float a = vn(q*4.2), b = vn(q*5.6+9.);
          vec3 c = base;
          if (a > .54) c = uPat;
          if (b > .62) c = mix(base, uPat, .45) * .55;
          return c;
        }
        else if (uPattern == 3.) k = smoothstep(.55, -.85, ${kind === 'cleat' ? 'p.x * .75' : 'p.y'});
        else if (uPattern == 4.) { float w = q.y*3.2 + abs(fract((q.x+q.z)*2.2)-.5)*1.4; k = step(.72, fract(w)); }
        else if (uPattern == 5.) { vec2 g = vec2(q.x+q.z, q.y+q.z*.5)*16.; k = mod(floor(g.x+g.y)+floor(g.x-g.y), 2.) * .55 + step(.5,fract(g.x))*.12; }
        return mix(base, uPat, k);
      }`;
    sh.fragmentShader = head + "\n" + sh.fragmentShader.replace('#include <color_fragment>', `
      vec3 p = vObj, n = normalize(vObjN); float zone = 0.;
      { ${ZONES[kind]}
        for (int i = 0; i < 2; i++) {
          if (i >= uDCount) break;
          vec3 d = p - uDC[i];
          vec3 up = vec3(0.,1.,0.);
          vec2 uv = vec2(dot(d, uDU[i]), dot(d, up)) / uDS[i] + .5;
          if (uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1. && dot(n, uDN[i]) > .25 && abs(dot(d, uDN[i])) < .45) {
            vec4 t = texture2D(uDecal, uv);
            c = mix(c, t.rgb, t.a);
          }
        }
        if (!gl_FrontFacing && ${kind === 'glove' ? 'false' : 'true'}) c = c * .12;
        diffuseColor.rgb = c;
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (abs(zone - uHi) < .5) totalEmissiveRadiance += (diffuseColor.rgb * .5 + .12) * uHiAmt;`);
  };
  m.customProgramCacheKey = () => 'gf-' + kind;
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = sh => {
    compile(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `float gH = 0.;
      float fade(vec3 p, float f){ return 1. - smoothstep(.5, 1.4, length(fwidth(p)) * f / 6.283); }
      float stitch(float d, float along){ return (1. - smoothstep(.006, .012, abs(d))) * step(.42, fract(along * 26.)); }
      void main() {`)
      .replace('diffuseColor.rgb = c;', `${SURFACE[kind]}
        diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
        float det = dot(dx, r1);
        vec3 g = sign(det) * (dFdx(gH) * r1 + dFdy(gH) * r2);
        normal = normalize(abs(det) * normal - g);
      }`);
  };
  return m;
}

const FIN = {
  matte:  { roughness: .72, metalness: 0,   clearcoat: 0,  env: .75 },
  gloss:  { roughness: .30, metalness: .02, clearcoat: 1,  env: 1.0 },
  metal:  { roughness: .34, metalness: .8,  clearcoat: .4, env: 1.35 },
  chrome: { roughness: .1, metalness: .95, clearcoat: 1,  env: 2.3 },
};
function setFinish(m, f) {
  const v = FIN[f];
  m.roughness = v.roughness; m.metalness = v.metalness; m.envMapIntensity = v.env;
  if ((m.clearcoat > 0) !== (v.clearcoat > 0)) m.needsUpdate = true;
  m.clearcoat = v.clearcoat; m.clearcoatRoughness = .08;
}

let cache;
export function buildGeometry(onStep) {
  const steps = [
    () => ({ gloves: Object.fromEntries(Object.entries(GLOVES).map(([k, o]) => [k, surfaceNets(gloveSDF(o), [-1.16, -1.2, -.58], [.74, 1.74, .46], .022)])) }),
    () => ({ cleat: cleatGeometries() }),
    () => ({ sleevePad: sleeveGeometries(true), sleeveBare: sleeveGeometries(false) }),
    () => ({ helmet: helmetGeometries() }),
  ];
  return (async () => {
    cache = {};
    for (let i = 0; i < steps.length; i++) {
      await new Promise(r => setTimeout(r, 16));
      Object.assign(cache, steps[i]());
      onStep((i + 1) / steps.length);
    }
  })();
}

export function createProduct(kind, state) {
  const root = new THREE.Group(), inner = new THREE.Group();
  root.add(inner);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const U = {};
  for (const k of ['uMain','uTrim','uPalm','uFinger','uWrist','uCap','uPad','uPat','uText']) U[k] = { value: new THREE.Color() };
  const dec = DECALS[kind], pad2 = i => dec[Math.min(i, dec.length - 1)];
  Object.assign(U, {
    uPattern: { value: 0 }, uOpt: { value: 0 }, uModel: { value: 0 }, uOpen: { value: 1 }, uHi: { value: -9 }, uHiAmt: { value: 0 },
    uDecal: { value: tex }, uDCount: { value: dec.length },
    uDC: { value: [0, 1].map(i => pad2(i)[0]) }, uDN: { value: [0, 1].map(i => pad2(i)[1]) },
    uDU: { value: [0, 1].map(i => pad2(i)[2]) }, uDS: { value: [0, 1].map(i => pad2(i)[3]) },
  });
  const body = zoneMaterial(kind, U);
  const mats = {};
  const plain = (name, extra = {}) => mats[name] ||= new THREE.MeshPhysicalMaterial({ roughness: .5, ...extra });
  const add = (g, m, parent = inner) => { const o = new THREE.Mesh(g, m); parent.add(o); return o; };
  let gloveMesh, sock, sockRim, strap, visor, padBody, rimA, rimB;
  const studSets = {}, maskSets = {};
  const group = () => { const g = new THREE.Group(); inner.add(g); return g; };

  if (kind === 'glove') {
    gloveMesh = add(cache.gloves.catch, body);
    const tab = add(new RoundedBoxGeometry(.44, .17, .07, 4, .033), plain('trim', { roughness: .4 }));
    tab.position.set(.08, -.66, .235); tab.rotation.z = -.06;
    add(new RoundedBoxGeometry(.3, .045, .02, 2, .01), plain('wrist'), tab).position.z = .038;
    inner.position.set(.2, -.27, .03);
  } else if (kind === 'cleat') {
    const g = cache.cleat;
    add(g.upper, body); add(g.capA, body); add(g.capB, body);
    add(g.counter, plain('cap', { side: THREE.DoubleSide }));
    for (const [x, y, z] of [...g.studs]) add(new THREE.CylinderGeometry(.1, .11, .03, 20), plain('sole')).position.set(x, y + .1, z);
    add(g.sole, plain('sole', { roughness: .35, clearcoat: .6 }));
    add(g.rim, plain('cap', { roughness: .6 }));
    for (const l of g.laces) add(l, plain('lace', { roughness: .8 }));
    const cone = new THREE.CylinderGeometry(.078, .038, .2, 20);
    const blade = new THREE.CylinderGeometry(.098, .062, .2, 4); blade.rotateY(Math.PI / 4); blade.scale(1.6, 1, .55);
    for (const [size, list] of [['n', g.studs], ['w', g.studsWide]]) for (const [type, geo] of [['cone', cone], ['blade', blade]]) {
      const set = studSets[size + type] = group();
      for (const [x, y, z] of list) add(geo, plain('stud', { roughness: .25, metalness: .5 }), set).position.set(x, y, z);
    }
    sock = add(g.mid.sock, body); sockRim = add(g.mid.edge, plain('cap'));
    strap = add(g.strap, plain('trim', { side: THREE.DoubleSide, roughness: .45 }));
    inner.position.set(0, -.45, 0);
  } else if (kind === 'sleeve') {
    padBody = add(cache.sleevePad.body, body);
    rimA = add(cache.sleevePad.rimA, plain('trim')); rimB = add(cache.sleevePad.rimB, plain('trim'));
  } else {
    const g = cache.helmet;
    add(g.shell, body);
    add(g.rim, plain('rim', { color: 0x0b0d13, roughness: .6 }));
    for (const [name, bars] of Object.entries(g.masks)) {
      maskSets[name] = group();
      for (const b of bars) add(b, plain('mask', { roughness: .28, metalness: .65 }), maskSets[name]);
    }
    for (const b of g.strap) add(b, plain('strap', { roughness: .7 }));
    add(g.cup, plain('strap'));
    add(g.bumper, plain('rim', { color: 0x0b0d13, roughness: .6 }));
    for (const r of g.ridges) add(r, body);
    for (const pd of g.pads) add(pd, plain('pads', { color: 0x151821, roughness: .9 }));
    for (const [x, y, z, a] of g.clips) {
      const clip = add(new RoundedBoxGeometry(.11, .13, .1, 3, .03), plain('rim'));
      clip.position.set(x, y, z); clip.rotation.y = -a;
    }
    visor = add(g.visor, plain('visor', { roughness: .02, metalness: .85, clearcoat: 1, transparent: true, opacity: .72, side: THREE.DoubleSide, envMapIntensity: 2.6, depthWrite: false }));
    add(g.visorEdge, plain('rim'), visor);
    inner.position.set(-.06, .02, 0);
  }

  let logo = null, st = state;
  function paintDecal() {
    const x = canvas.getContext('2d');
    x.clearRect(0, 0, 512, 512);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = st.colors.text;
    const font = s => `italic 900 ${s}px Archivo, "Arial Black", sans-serif`;
    const fit = (t, size, y, max) => {
      x.font = font(size);
      const w = x.measureText(t).width;
      if (w > max) x.font = font(size * max / w);
      x.lineJoin = 'round'; x.lineWidth = 12;
      const c = new THREE.Color(st.colors.text), lum = c.r * .3 + c.g * .6 + c.b * .1;
      x.strokeStyle = lum > .25 ? 'rgba(10,12,20,.75)' : 'rgba(255,255,255,.75)';
      x.strokeText(t, 256, y); x.fillText(t, 256, y);
    };
    if (st.name) fit(st.name.toLocaleUpperCase('tr'), 92, 96, 400);
    if (logo) {
      const k = Math.min(300 / logo.width, 270 / logo.height);
      x.drawImage(logo, 256 - logo.width * k / 2, 310 - logo.height * k / 2, logo.width * k, logo.height * k);
    } else if (st.number) fit(st.number, 300, 320, 420);
    tex.needsUpdate = true;
  }

  function apply(s) {
    st = s;
    const C = s.colors;
    const map = { main:'uMain', trim:'uTrim', palm:'uPalm', finger:'uFinger', wrist:'uWrist', cap:'uCap', pad:'uPad', pat:'uPat', text:'uText' };
    for (const [k, u] of Object.entries(map)) if (C[k]) U[u].value.set(C[k]);
    U.uPattern.value = PATTERNS.findIndex(p => p[0] === s.pattern);
    U.uOpt.value = PRODUCTS[kind].options.values.findIndex(v => v[0] === s.option);
    U.uModel.value = PRODUCTS[kind].models.findIndex(v => v[0] === s.model);
    setFinish(body, s.finish);
    if (kind === 'glove') gloveMesh.geometry = cache.gloves[s.model];
    for (const [k, m] of Object.entries(mats)) if (C[k]) m.color.set(C[k]);
    if (kind === 'helmet') { setFinish(mats.mask, s.finish === 'matte' ? 'gloss' : 'metal'); visor.visible = s.option === 'yes'; }
    if (kind === 'cleat') {
      const g = cache.cleat, c = s.model === 'anchor' ? g.high : g.mid;
      sock.geometry = c.sock; sockRim.geometry = c.edge;
      sock.visible = sockRim.visible = s.model !== 'speed';
      strap.visible = s.model === 'anchor';
      inner.scale.z = s.model === 'anchor' ? 1.13 : 1;
      const key = (s.model === 'anchor' ? 'w' : 'n') + s.option;
      for (const [k, set] of Object.entries(studSets)) set.visible = k === key;
    }
    if (kind === 'helmet') for (const [k, set] of Object.entries(maskSets)) set.visible = k === s.model;
    if (kind === 'sleeve') {
      const g = s.model === 'pad' ? cache.sleevePad : cache.sleeveBare;
      padBody.geometry = g.body; rimA.geometry = g.rimA; rimB.geometry = g.rimB;
      rimA.visible = rimB.visible = s.option === 'band';
    }
    paintDecal();
  }
  apply(state);
  return {
    root, kind, apply,
    setLogo(img) { logo = img; paintDecal(); },
    highlight(zone, amt) { U.uHi.value = ZONE_HI[kind][zone] ?? -9; U.uHiAmt.value = amt; },
  };
}

export function createFootball() {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = -1 + i / 20;
    pts.push(new THREE.Vector2(Math.max(.001, .52 * Math.pow(1 - t * t, .78) + .012), t * .92));
  }
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 48), new THREE.MeshPhysicalMaterial({ color: 0x7a3315, roughness: .55, clearcoat: .25 })));
  const white = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: .6 });
  for (const y of [-.58, .58]) {
    const t = y / .92, r = .52 * Math.pow(1 - t * t, .78) + .013;
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, .022, 8, 64), white);
    m.rotation.x = Math.PI / 2; m.position.y = y; g.add(m);
  }
  const rad = y => .52 * Math.pow(1 - (y / .92) ** 2, .78) + .03;
  g.add(new THREE.Mesh(tube([-.34, -.17, 0, .17, .34].map(y => V(0, y, rad(y))), .018), white));
  for (let i = -3; i <= 3; i++) {
    const y = i * .095;
    g.add(new THREE.Mesh(tube([V(-.085, y, rad(y) - .012), V(0, y, rad(y) + .014), V(.085, y, rad(y) - .012)], .017, false, 12), white));
  }
  return g;
}
