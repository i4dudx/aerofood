import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/addons/geometries/RoundedBoxGeometry.js';

/* ----------------------------------------------------------- random */
// semente fixa: a cidade sai igual toda vez que a página abre
let seed = 1636;
export function srand(s) { seed = s; }
export function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
export const rnd = (a, b) => a + rand() * (b - a);
export const pick = (arr) => arr[Math.floor(rand() * arr.length)];
// aleatório "de verdade" para a simulação (pedidos variam a cada sessão)
export const mrnd = (a, b) => a + Math.random() * (b - a);
export const mpick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (k) => k * k * (3 - 2 * k);

export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* -------------------------------------------------------- materials */
const matCache = new Map();
// paleta "boneca de brinquedo": cores vivas, superfície acetinada
export function paint(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...opts }));
  }
  return matCache.get(key);
}
export function glow(color, intensity = 1, opts = {}) {
  return paint(color, { emissive: color, emissiveIntensity: intensity, roughness: 0.4, ...opts });
}

/* ------------------------------------------------------- geometries */
const geoCache = new Map();
function cached(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
const r2 = (v) => Math.round(v * 100) / 100;

export function box(w, h, d, mat) {
  const g = cached(`b${r2(w)}|${r2(h)}|${r2(d)}`, () => new THREE.BoxGeometry(w, h, d));
  return new THREE.Mesh(g, mat);
}
// caixas arredondadas: o "jeitão" de brinquedo dos prédios
export function rbox(w, h, d, radius, mat) {
  const rr = Math.min(radius, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01);
  // peças pequenas usam menos segmentos: mesmo visual, bem menos triângulos
  const segs = rr >= 0.12 && Math.max(w, h, d) > 1.2 ? 2 : 1;
  const g = cached(`r${r2(w)}|${r2(h)}|${r2(d)}|${r2(rr)}|${segs}`, () => new RoundedBoxGeometry(w, h, d, segs, rr));
  return new THREE.Mesh(g, mat);
}
export function cyl(rt, rb, h, seg, mat) {
  const g = cached(`c${r2(rt)}|${r2(rb)}|${r2(h)}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
  return new THREE.Mesh(g, mat);
}
export function sphere(r, mat, ws = 14, hs = 10) {
  const g = cached(`s${r2(r)}|${ws}|${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
  return new THREE.Mesh(g, mat);
}
export function ico(r, mat, detail = 1) {
  const g = cached(`i${r2(r)}|${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
  return new THREE.Mesh(g, mat);
}
export function plane(w, h, mat) {
  const g = cached(`p${r2(w)}|${r2(h)}`, () => new THREE.PlaneGeometry(w, h));
  return new THREE.Mesh(g, mat);
}

export function at(obj, x, y, z, parent) {
  obj.position.set(x, y, z);
  if (parent) parent.add(obj);
  return obj;
}
export function shadow(obj, cast = true, receive = true) {
  obj.castShadow = cast;
  obj.receiveShadow = receive;
  return obj;
}

/* --------------------------------------------------------- textures */
export function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  return t;
}

export const UI_FONT = '"Nunito", "Trebuchet MS", "Segoe UI Rounded", "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// placa de loja: fundo colorido, borda clara e texto arredondado
export function signTexture(text, bg, fg = '#ffffff', sub = null) {
  return canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = bg;
    roundRect(g, 6, 6, w - 12, h - 12, 46);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 10;
    roundRect(g, 22, 22, w - 44, h - 44, 34);
    g.stroke();
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = sub ? 86 : 104;
    const font = (s) => `800 ${s}px ${UI_FONT}`;
    g.font = font(size);
    while (g.measureText(text).width > w - 120 && size > 36) { size -= 4; g.font = font(size); }
    g.fillText(text, w / 2, sub ? h / 2 - 22 : h / 2 + 4);
    if (sub) {
      g.font = `700 40px ${UI_FONT}`;
      g.globalAlpha = 0.85;
      g.fillText(sub, w / 2, h / 2 + 58);
    }
  });
}

/* ------------------------------------------------------------- bake */
// Junta toda a geometria estática por material: milhares de peças
// viram poucas centenas de draw calls. Feito "na mão" (sem clonar cada
// peça) porque é a etapa mais pesada da abertura.
export function bakeStatic(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const keep = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.noBake || Array.isArray(o.material)) { keep.push(o); return; }
    const geo = o.geometry;
    const names = Object.keys(geo.attributes).sort();
    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${geo.index ? 'i' : 'n'}|${names.join(',')}`;
    let b = buckets.get(key);
    if (!b) { b = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, names, indexed: !!geo.index, items: [], verts: 0, idx: 0 }; buckets.set(key, b); }
    b.items.push(o);
    b.verts += geo.attributes.position.count;
    if (geo.index) b.idx += geo.index.count;
  });

  const out = new THREE.Group();
  out.name = 'cidade-estatica';
  const nm = new THREE.Matrix3();
  for (const b of buckets.values()) {
    const arrays = {};
    for (const n of b.names) arrays[n] = new Float32Array(b.verts * b.items[0].geometry.attributes[n].itemSize);
    const index = b.indexed ? (b.verts > 65535 ? new Uint32Array(b.idx) : new Uint16Array(b.idx)) : null;
    let vOff = 0, iOff = 0;
    for (const o of b.items) {
      const geo = o.geometry;
      const e = o.matrixWorld.elements;
      nm.getNormalMatrix(o.matrixWorld);
      const ne = nm.elements;
      const count = geo.attributes.position.count;
      for (const n of b.names) {
        const src = geo.attributes[n];
        const dst = arrays[n];
        const sz = src.itemSize;
        const sa = src.array;
        if (n === 'position') {
          for (let i = 0; i < count; i++) {
            const x = sa[i * 3], y = sa[i * 3 + 1], z = sa[i * 3 + 2];
            const k = (vOff + i) * 3;
            dst[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
            dst[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
            dst[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          }
        } else if (n === 'normal') {
          for (let i = 0; i < count; i++) {
            const x = sa[i * 3], y = sa[i * 3 + 1], z = sa[i * 3 + 2];
            let nx = ne[0] * x + ne[3] * y + ne[6] * z;
            let ny = ne[1] * x + ne[4] * y + ne[7] * z;
            let nz = ne[2] * x + ne[5] * y + ne[8] * z;
            const l = Math.hypot(nx, ny, nz) || 1;
            const k = (vOff + i) * 3;
            dst[k] = nx / l; dst[k + 1] = ny / l; dst[k + 2] = nz / l;
          }
        } else if (sa.length === count * sz) {
          dst.set(sa, vOff * sz);
        } else {
          for (let i = 0; i < count; i++) for (let c = 0; c < sz; c++) dst[(vOff + i) * sz + c] = src.getComponent(i, c);
        }
      }
      if (index) {
        const ia = geo.index.array;
        for (let i = 0; i < ia.length; i++) index[iOff + i] = ia[i] + vOff;
        iOff += ia.length;
      }
      // espelhamento (escala negativa) inverte a ordem dos triângulos
      if (o.matrixWorld.determinant() < 0 && index) {
        for (let i = iOff - geo.index.count; i < iOff; i += 3) { const t = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = t; }
      }
      vOff += count;
    }
    const merged = new THREE.BufferGeometry();
    for (const n of b.names) merged.setAttribute(n, new THREE.BufferAttribute(arrays[n], b.items[0].geometry.attributes[n].itemSize));
    if (index) merged.setIndex(new THREE.BufferAttribute(index, 1));
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, b.mat);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    m.matrixAutoUpdate = false;
    out.add(m);
  }
  for (const o of keep) {
    o.updateMatrixWorld(true);
    const clone = o.clone();
    o.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
    out.add(clone);
  }
  return out;
}
