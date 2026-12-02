import * as THREE from 'three';
import {
  rnd, pick, rand, clamp, paint, glow, box, rbox, cyl, sphere, ico, plane, at, shadow,
  canvasTex, signTexture, roundRect, UI_FONT
} from './lib.js';
import { RESTAURANTS, CLIENT_STREETS } from './data.js';

/* ==================================================================
 * Cidade estilizada do Recife Antigo, no espírito "casinha de brinquedo"
 *
 *   N (-z)   Praça do Arsenal  ·  Torre Malakoff  ·  Paço do Frevo
 *            ┌ Rua da Guia ┐ Rua do Bom Jesus ┌ Rua da Moeda ┐
 *            │             │  (pedestres)     │              │   mar
 *   rio      └─────────── Av. Rio Branco ─────┴ R. Mariz e Barros
 *   Capibaribe ── ponte ── margem oeste (Santo Antônio / São José)
 *   S (+z)
 * ================================================================== */

// paleta de casarões do Recife Antigo, "saturada de brinquedo"
const FACADES = [
  0xffd36e, 0xff9f7a, 0x8fd18a, 0x7cc6f2, 0xf2a7c3, 0xffe8a3, 0xb8a6f0,
  0x9fe3d0, 0xffb85c, 0xf7e7c6, 0xa8d8ff, 0xffc4a8, 0xd6ee8c, 0xffa3a3
];
const SHUTTERS = [0x2f8f5b, 0x2b6cb0, 0x1f7a7a, 0xb0413e, 0x6b4fa0, 0xd98a00];
const DOORS = [0x7a4a2a, 0x2f6f5b, 0x2b5a91, 0x9c3b34, 0x5b3f8f];
const AWNINGS = ['#ff6b5a', '#2fb67a', '#3d8bfd', '#ffb020', '#b05cd6', '#16a6b6'];
const FLOWERS = [0xff5d73, 0xffd23f, 0xff8c42, 0xc77dff, 0xffffff, 0xff70a6];
const SHOP_SIGNS = ['Artesanato', 'Souvenirs', 'Ateliê', 'Galeria de Arte', 'Livraria', 'Farmácia', 'Moda', 'Discos', 'Cerâmica', 'Brinquedos'];

const TRIM = paint(0xfffaf0, { roughness: 0.6 });
const TRIM_WARM = paint(0xf5ead2, { roughness: 0.7 });
const GLASS = paint(0x9fd8ff, { roughness: 0.08, metalness: 0.15, envMapIntensity: 1.6 });
// janelas que acendem à noite (de dia parecem vidro normal)
const GLASS_LIT = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.09, metalness: 0.15, emissive: 0xffc46b, emissiveIntensity: 0 });
const lampSpots = [];
const ROOF = paint(0xd9653b, { roughness: 0.7 });
const ROOF_DARK = paint(0xb84f2c, { roughness: 0.75 });
const IRON = paint(0x2c3e50, { roughness: 0.45, metalness: 0.5 });
const WOOD = paint(0x9b6a43, { roughness: 0.7 });
const STONE = paint(0xe8dcc4, { roughness: 0.85 });
const POT = paint(0xc8643c, { roughness: 0.8 });
const LEAF = [paint(0x4cb944, { roughness: 0.85 }), paint(0x3fa34d, { roughness: 0.85 }), paint(0x6acc4f, { roughness: 0.85 })];
const TRUNK = paint(0x8a5a3b, { roughness: 0.9 });
const PALM_TRUNK = paint(0xb7a58a, { roughness: 0.9 });
const PALM_LEAF = paint(0x3fae49, { roughness: 0.8, side: THREE.DoubleSide });

/* ------------------------------------------------------- textures */
function cobbleTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#9b8f7f';
    g.fillRect(0, 0, w, h);
    const rows = 14, cols = 12, cw = w / cols, ch = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = -1; x < cols; x++) {
        const off = (y % 2) * cw * 0.5;
        const t = Math.round(176 + Math.random() * 40);
        g.fillStyle = `rgb(${t},${t - 10},${t - 26})`;
        roundRect(g, x * cw + off + 2.5, y * ch + 2.5, cw - 5, ch - 5, 7);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.12)';
        roundRect(g, x * cw + off + 5, y * ch + 4, cw - 10, ch * 0.32, 5);
        g.fill();
      }
    }
  }, { repeat: true });
}
function slabTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8cdb8';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const t = Math.round(232 + Math.random() * 16);
      g.fillStyle = `rgb(${t},${t - 6},${t - 18})`;
      g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
  }, { repeat: true });
}
// calçadão de pedra portuguesa em ondas, como nas praças do Recife
function mosaicTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#f6f1e6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#4b5059';
    for (let band = 0; band < 4; band++) {
      g.beginPath();
      const y0 = band * 128 + 50;
      g.moveTo(0, y0);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + Math.sin((x / w) * Math.PI * 2) * 30);
      for (let x = w; x >= 0; x -= 8) g.lineTo(x, y0 + 26 + Math.sin((x / w) * Math.PI * 2) * 30);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 0.14;
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#000000';
      g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
  }, { repeat: true });
}
function grassTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#5cc24a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const t = Math.random();
      g.fillStyle = t < 0.5 ? 'rgba(120,220,90,0.55)' : 'rgba(60,160,55,0.45)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 4);
    }
  }, { repeat: true });
}
function asphaltTex() {
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#5b6270';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = '#fff3c4';
    for (let y = 0; y < h; y += 128) g.fillRect(w / 2 - 5, y + 20, 10, 70);
  }, { repeat: true });
}
function stripesTex(color) {
  return canvasTex(256, 64, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#ffffff' : color;
      g.fillRect(i * 32, 0, 32, h);
    }
    g.fillStyle = 'rgba(0,0,0,0.08)';
    g.fillRect(0, h - 10, w, 10);
  }, { repeat: true });
}
// fachada dos prédios altos + máscara das janelas que acendem à noite
function towerWindowsTex(base) {
  const lit = [];
  const map = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let y = 12; y < h; y += 32) for (let x = 12; x < w; x += 30) {
      g.fillStyle = '#8fc9ec';
      g.fillRect(x, y, 18, 20);
      if (Math.random() < 0.45) lit.push([x, y]);
    }
  }, { repeat: true });
  const emis = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    for (const [x, y] of lit) { g.fillStyle = Math.random() < 0.7 ? '#ffd68a' : '#fff1c9'; g.fillRect(x, y, 18, 20); }
  }, { repeat: true });
  return { map, emis };
}
export function padTexture(kind) {
  const col = kind === 'restaurant' ? '#ff7a1a' : kind === 'hub' ? '#1f9bf0' : '#19b7a5';
  return canvasTex(256, 256, (g, w) => {
    g.fillStyle = col;
    g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(128, 128, 98, 0, Math.PI * 2); g.fill();
    g.fillStyle = col;
    g.beginPath(); g.arc(128, 128, 88, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff';
    g.font = `900 104px ${UI_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(kind === 'restaurant' ? 'R' : kind === 'hub' ? 'H' : '★', w / 2, 134);
  });
}

/* ------------------------------------------------- decorative bits */
function flowerBox(parent, x, y, z, w) {
  const b = shadow(rbox(w, 0.28, 0.36, 0.06, POT), true, false);
  at(b, x, y, z, parent);
  const n = Math.max(3, Math.round(w / 0.26));
  for (let i = 0; i < n; i++) {
    const leaf = sphere(0.13, pick(LEAF), 8, 6);
    at(leaf, x - w / 2 + 0.13 + (i * (w - 0.26)) / (n - 1), y + 0.2, z, parent);
    if (rand() < 0.75) {
      const f = sphere(0.075, paint(pick(FLOWERS), { roughness: 0.6 }), 8, 6);
      at(f, leaf.position.x + rnd(-0.05, 0.05), y + 0.32, z + 0.08, parent);
    }
  }
}

function addWindow(g, x, y, opts) {
  const w = opts.w ?? 1.1;
  const h = opts.h ?? 1.7;
  const z = opts.z ?? 0;
  const back = opts.back ? -1 : 1;
  at(rbox(w + 0.3, h + 0.3, 0.2, 0.06, TRIM), x, y, z + 0.04 * back, g);
  at(box(w, h, 0.1, rand() < 0.38 ? GLASS_LIT : GLASS), x, y, z + 0.1 * back, g);
  if (opts.detail) {
    at(box(0.06, h, 0.06, TRIM), x, y, z + 0.16 * back, g);
    // verga arredondada sobre a janela (detalhe colonial)
    const arch = shadow(rbox(w + 0.5, 0.26, 0.28, 0.1, TRIM), true, false);
    at(arch, x, y + h / 2 + 0.24, z + 0.1 * back, g);
    if (opts.shutters != null) {
      const sm = paint(opts.shutters, { roughness: 0.6 });
      for (const s of [-1, 1]) {
        const sh = rbox(w * 0.5, h + 0.05, 0.08, 0.03, sm);
        at(sh, x + s * (w * 0.78), y, z + 0.12 * back, g);
        for (let k = -2; k <= 2; k++) at(box(w * 0.44, 0.03, 0.04, TRIM_WARM), x + s * (w * 0.78), y + k * (h / 6), z + 0.17 * back, g);
      }
    }
    if (opts.flowers) flowerBox(g, x, y - h / 2 - 0.2, z + 0.22 * back, w + 0.2);
    else at(box(w + 0.45, 0.12, 0.34, STONE), x, y - h / 2 - 0.18, z + 0.14 * back, g);
  }
}

function addDoor(g, x, w, h, color, arch = true) {
  at(rbox(w + 0.4, h + 0.25, 0.22, 0.08, TRIM), x, h / 2 + 0.12, 0.05, g);
  at(box(w, h, 0.14, paint(color, { roughness: 0.55 })), x, h / 2 + 0.05, 0.12, g);
  if (arch) at(shadow(rbox(w + 0.6, 0.34, 0.32, 0.12, TRIM), true, false), x, h + 0.34, 0.12, g);
  at(box(0.05, h - 0.3, 0.05, paint(0x3b2a1f)), x, h / 2 + 0.05, 0.21, g);
  for (const s of [-1, 1]) at(sphere(0.06, paint(0xf2c14e, { metalness: 0.8, roughness: 0.3 }), 8, 6), x + s * 0.14, h * 0.48, 0.24, g);
  at(shadow(box(w + 0.8, 0.14, 0.55, STONE), false, true), x, 0.07, 0.3, g);
}

function addAwning(g, x, y, width, color) {
  const tex = stripesTex(color);
  tex.repeat.set(width / 2.2, 1);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
  const a = shadow(box(width, 0.1, 1.5, mat), true, false);
  a.rotation.x = 0.32;
  at(a, x, y, 0.72, g);
  // franja recortada
  for (let i = 0; i < Math.floor(width / 0.42); i++) {
    const flap = box(0.36, 0.22, 0.04, paint(i % 2 ? 0xffffff : new THREE.Color(color).getHex()));
    at(flap, x - width / 2 + 0.24 + i * 0.42, y - 0.36, 1.43, g);
  }
}

function addSign(g, text, bg, y, maxW, sub) {
  const sw = Math.min(maxW, 4.6);
  const sh = sw * 0.25;
  const tex = signTexture(text, bg, '#ffffff', sub);
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.12 });
  const face = plane(sw, sh, m);
  at(face, 0, y, 0.27, g);
  at(rbox(sw + 0.16, sh + 0.16, 0.12, 0.05, TRIM), 0, y, 0.19, g);
}

/* ---------------------------------------------------- the casarão */
// Frente do prédio em z = 0 local, olhando para +z; corpo vai para -z.
function makeBuilding(cfg) {
  const g = new THREE.Group();
  const { width: W, depth: D, floors } = cfg;
  const GH = 3.6, FH = 3.0;
  const H = GH + (floors - 1) * FH;
  const wall = paint(cfg.color, { roughness: 0.82 });
  const hi = cfg.detail === 'high';

  at(shadow(rbox(W - 0.06, H, D, 0.14, wall)), 0, H / 2, -D / 2, g);
  // embasamento e pilastras brancas: o "contorno" típico do jogo
  at(shadow(rbox(W + 0.1, 0.7, D + 0.1, 0.1, paint(cfg.baseColor ?? 0xe9dcc3))), 0, 0.35, -D / 2, g);
  for (const s of [-1, 1]) at(shadow(rbox(0.42, H, 0.3, 0.08, TRIM), true, false), s * (W / 2 - 0.2), H / 2, 0.08, g);
  for (let f = 1; f < floors; f++) at(rbox(W + 0.08, 0.24, 0.32, 0.08, TRIM), 0, GH + (f - 1) * FH, 0.08, g);
  at(shadow(rbox(W + 0.3, 0.38, 0.6, 0.12, TRIM), true, false), 0, H - 0.1, 0.12, g);

  // telhado: platibanda recifense ou telhado de quatro águas
  if (cfg.roof === 'parapet') {
    at(rbox(W - 0.1, 0.9, 0.35, 0.1, wall), 0, H + 0.45, 0.02, g);
    at(rbox(W + 0.1, 0.18, 0.45, 0.07, TRIM), 0, H + 0.95, 0.02, g);
    const ped = shadow(rbox(Math.min(W * 0.45, 3.6), 1.1, 0.35, 0.3, wall), true, false);
    at(ped, 0, H + 1.3, 0.02, g);
    at(rbox(Math.min(W * 0.45, 3.6) + 0.2, 0.16, 0.42, 0.07, TRIM), 0, H + 1.86, 0.02, g);
    for (const s of [-1, 1]) {
      at(cyl(0.16, 0.2, 0.3, 10, TRIM), s * (W / 2 - 0.3), H + 1.15, 0.02, g);
      at(sphere(0.2, TRIM, 10, 8), s * (W / 2 - 0.3), H + 1.45, 0.02, g);
    }
    at(shadow(box(W - 0.6, 0.6, D - 1.2, ROOF_DARK), true, false), 0, H + 0.2, -D / 2 - 0.2, g);
  } else {
    const rh = cfg.roofH ?? 2.0;
    const roof = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0, 1, 1, 4, 1), cfg.roofMat ?? ROOF));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set((W + 0.6) / 1.414, rh, (D + 0.6) / 1.414);
    at(roof, 0, H + rh / 2 + 0.1, -D / 2, g);
    at(rbox(W + 0.7, 0.2, D + 0.7, 0.08, TRIM), 0, H + 0.12, -D / 2, g);
  }

  // janelas dos andares de cima
  const cols = Math.max(1, Math.round((W - 1.2) / 2.3));
  const step = (W - 1.4) / cols;
  for (let f = 1; f < floors; f++) {
    const y = GH + (f - 0.5) * FH + 0.05;
    for (let c = 0; c < cols; c++) {
      const x = -W / 2 + 0.7 + step * (c + 0.5);
      addWindow(g, x, y, { w: 1.05, h: 1.75, detail: hi, shutters: cfg.shutters, flowers: cfg.flowers && !cfg.balcony });
      if (cfg.back) addWindow(g, x, y, { w: 1.0, h: 1.6, z: -D, back: true });
    }
  }

  // sacada de ferro com vasos
  if (cfg.balcony && floors > 1 && hi) {
    const bw = W - 1.2, yb = GH + 0.12;
    at(shadow(rbox(bw, 0.18, 1.1, 0.06, STONE)), 0, yb, 0.55, g);
    at(box(bw, 0.08, 0.08, IRON), 0, yb + 0.95, 1.06, g);
    for (let i = 0; i <= Math.round(bw / 0.22); i++) at(box(0.04, 0.88, 0.04, IRON), -bw / 2 + i * 0.22, yb + 0.5, 1.06, g);
    for (let i = 0; i < 3; i++) {
      const px = -bw / 2 + 0.5 + i * ((bw - 1) / 2);
      at(cyl(0.18, 0.14, 0.3, 10, POT), px, yb + 0.24, 0.72, g);
      at(sphere(0.26, pick(LEAF), 9, 7), px, yb + 0.55, 0.72, g);
      at(sphere(0.09, paint(pick(FLOWERS)), 8, 6), px + 0.1, yb + 0.72, 0.85, g);
    }
  }

  // térreo
  if (cfg.kind === 'restaurant') {
    // fachada aberta, toldo listrado e mesinhas
    const ow = Math.min(W - 1.6, 4.2);
    at(box(ow, 2.6, 0.1, GLASS_LIT), 0, 1.6, 0.06, g);
    at(rbox(ow + 0.4, 0.3, 0.3, 0.1, TRIM), 0, 3.0, 0.1, g);
    for (const s of [-1, 1]) at(rbox(0.3, 2.7, 0.3, 0.08, TRIM), s * (ow / 2 + 0.05), 1.55, 0.1, g);
    addAwning(g, 0, 3.05, ow + 1.0, cfg.brand);
  } else {
    addDoor(g, cfg.doorX ?? 0, 1.35, 2.55, cfg.door ?? pick(DOORS), true);
    const side = W / 2 - 1.2;
    if (side > 1.2) {
      for (const s of [-1, 1]) addWindow(g, s * (0.67 + side / 2 + 0.05), 1.9, { w: 1.0, h: 1.6, detail: hi, shutters: hi ? cfg.shutters : null, flowers: hi && cfg.flowers });
    }
    if (cfg.awning && hi) addAwning(g, 0, 3.15, 2.6, cfg.awning);
  }
  if (cfg.sign) addSign(g, cfg.sign, cfg.signBg, cfg.kind === 'restaurant' ? 3.95 : 3.35, W - 1.0, cfg.signSub);

  // número da casa dos clientes
  if (cfg.kind === 'home' && cfg.number) {
    const tex = canvasTex(128, 96, (c, w, h) => {
      c.fillStyle = '#1e5aa8';
      roundRect(c, 4, 4, w - 8, h - 8, 18); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 6; roundRect(c, 12, 12, w - 24, h - 24, 12); c.stroke();
      c.fillStyle = '#fff'; c.font = `900 50px ${UI_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(cfg.number), w / 2, h / 2 + 3);
    });
    at(plane(0.6, 0.45, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 })), (cfg.doorX ?? 0) + 1.15, 2.6, 0.2, g);
  }

  // luminária de parede
  at(box(0.08, 0.08, 0.45, IRON), -W / 2 + 0.75, GH - 0.45, 0.25, g);
  const lamp = sphere(0.15, glow(0xffe0a0, 0.9), 10, 8);
  at(lamp, -W / 2 + 0.75, GH - 0.55, 0.5, g);
  return g;
}

/* ----------------------------------------------------- vegetation */
export function makeTree(scale = 1) {
  const g = new THREE.Group();
  at(shadow(cyl(0.16, 0.26, 2.6, 8, TRUNK)), 0, 1.3, 0, g);
  const mat = pick(LEAF);
  const blobs = [[0, 3.3, 0, 1.45], [0.8, 2.9, 0.3, 1.0], [-0.75, 3.0, -0.2, 1.05], [0.1, 4.1, -0.1, 1.0], [-0.2, 3.1, 0.8, 0.9]];
  for (const [x, y, z, r] of blobs) at(shadow(ico(r * rnd(0.9, 1.1), mat, 1), true, false), x, y, z, g);
  g.scale.setScalar(scale);
  return g;
}

export function makePalm(h = 7) {
  const g = new THREE.Group();
  const segs = 6;
  let x = 0, z = 0;
  const lean = rnd(-0.06, 0.06);
  for (let i = 0; i < segs; i++) {
    const s = shadow(cyl(0.2 - i * 0.012, 0.24 - i * 0.012, h / segs + 0.05, 8, PALM_TRUNK), true, false);
    x += lean * (h / segs);
    at(s, x, (i + 0.5) * (h / segs), z, g);
    at(cyl(0.25 - i * 0.012, 0.25 - i * 0.012, 0.08, 8, paint(0x9c8a70)), x, (i + 1) * (h / segs), z, g);
  }
  const top = new THREE.Vector3(x, h, z);
  at(sphere(0.34, paint(0x5f9e3a), 10, 8), top.x, top.y, top.z, g);
  const leafGeo = new THREE.PlaneGeometry(0.7, 3.2, 1, 4);
  // curva as folhas para baixo
  const p = leafGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const yy = p.getY(i) + 1.6;
    p.setZ(i, -0.12 * yy * yy);
    p.setX(i, p.getX(i) * (1 - (yy / 3.2) * 0.7));
  }
  leafGeo.translate(0, 1.6, 0);
  leafGeo.computeVertexNormals();
  for (let i = 0; i < 9; i++) {
    const leaf = shadow(new THREE.Mesh(leafGeo, PALM_LEAF), true, false);
    leaf.position.copy(top);
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = (i / 9) * Math.PI * 2 + rnd(-0.15, 0.15);
    leaf.rotation.x = -1.15 + rnd(-0.2, 0.15);
    g.add(leaf);
  }
  return g;
}

function makeBush(parent, x, z, r = 0.7, y0 = 0) {
  const m = pick(LEAF);
  at(shadow(ico(r, m, 1), true, false), x, y0 + r * 0.6, z, parent);
  at(shadow(ico(r * 0.7, m, 1), true, false), x + r * 0.6, y0 + r * 0.45, z + 0.2, parent);
  if (rand() < 0.8) for (let i = 0; i < 4; i++) {
    at(sphere(0.12, paint(pick(FLOWERS)), 8, 6), x + rnd(-r, r) * 0.8, y0 + r * rnd(0.7, 1.05), z + rnd(-r, r) * 0.8, parent);
  }
}

function makeLamp(parent, x, z) {
  const g = new THREE.Group();
  at(shadow(cyl(0.2, 0.28, 0.5, 10, IRON)), 0, 0.25, 0, g);
  at(shadow(cyl(0.07, 0.1, 4.0, 8, paint(0x1f5f4a, { metalness: 0.4, roughness: 0.4 })), true, false), 0, 2.4, 0, g);
  at(box(0.9, 0.07, 0.07, paint(0x1f5f4a, { metalness: 0.4 })), 0.3, 4.3, 0, g);
  const lantern = rbox(0.4, 0.5, 0.4, 0.08, glow(0xfff1c7, 0.7));
  at(lantern, 0.7, 4.0, 0, g);
  at(new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.3, 4), IRON), 0.7, 4.38, 0, g).rotation.y = Math.PI / 4;
  g.position.set(x, 0.2, z);
  parent.add(g);
  lampSpots.push([x + 0.7, z]);
  return g;
}

function makeBench(parent, x, z, rotY) {
  const g = new THREE.Group();
  at(shadow(rbox(2.0, 0.12, 0.6, 0.04, WOOD)), 0, 0.5, 0, g);
  const back = shadow(rbox(2.0, 0.5, 0.1, 0.04, WOOD));
  back.rotation.x = -0.15;
  at(back, 0, 0.85, -0.27, g);
  for (const s of [-1, 1]) at(box(0.1, 0.5, 0.55, IRON), s * 0.85, 0.25, 0, g);
  g.position.set(x, 0.2, z);
  g.rotation.y = rotY;
  parent.add(g);
}

function makeKiosk(parent, x, z, rotY, color, label) {
  const g = new THREE.Group();
  at(shadow(rbox(2.6, 1.1, 1.6, 0.12, paint(0xfff4e0))), 0, 0.75, 0, g);
  at(rbox(2.7, 0.12, 1.7, 0.05, paint(color)), 0, 1.35, 0, g);
  for (const sx of [-1.2, 1.2]) for (const sz of [-0.7, 0.7]) at(cyl(0.05, 0.05, 1.5, 6, IRON), sx, 2.05, sz, g);
  const tex = stripesTex(new THREE.Color(color).getStyle());
  tex.repeat.set(1.5, 1);
  const roof = shadow(new THREE.Mesh(new THREE.ConeGeometry(2.1, 0.9, 4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })), true, false);
  roof.rotation.y = Math.PI / 4;
  at(roof, 0, 3.2, 0, g);
  if (label) addSign(g, label, new THREE.Color(color).getStyle(), 1.75, 2.2);
  g.position.set(x, 0.2, z);
  g.rotation.y = rotY;
  parent.add(g);
}

/* ============================================================ city */
export function buildCity({ renderer }) {
  const root = new THREE.Group(); // estático: vai ser "assado"
  const live = new THREE.Group(); // animado (água, nuvens, barcos)
  const aniso = renderer.capabilities.getMaxAnisotropy();

  const lots = [];
  const walkLanes = [];

  /* ---------------------------------------------------- ground */
  const islandMat = paint(0xe6d9c1, { roughness: 0.95 });
  // ilha do Bairro do Recife
  at(shadow(box(100, 3, 220, islandMat), false, true), 0, -1.5, -11, root);
  // margem oeste (Santo Antônio / São José)
  at(shadow(box(240, 3, 420, islandMat), false, true), -206, -1.5, 0, root);
  // borda do cais (pedra clara)
  const quay = paint(0xd2c3a5, { roughness: 0.9 });
  for (const [x, z, w, d] of [[50.2, -11, 0.6, 220], [-50.2, -11, 0.6, 220], [0, 99.2, 101, 0.6], [0, -121.2, 101, 0.6], [-86.2, 0, 0.6, 420]]) {
    at(box(w, 3.1, d, quay), x, -1.45, z, root);
  }

  const cobble = cobbleTex();
  cobble.anisotropy = aniso;
  const slab = slabTex();
  const grass = grassTex();
  const mosaic = mosaicTex();
  const asphalt = asphaltTex();

  function surface(x0, x1, z0, z1, tex, rx, rz, y = 0.02, color = 0xffffff) {
    const t = tex.clone();
    t.needsUpdate = true;
    t.repeat.set(rx, rz);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ map: t, color, roughness: 0.92 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true;
    root.add(m);
    return m;
  }
  function sidewalk(x0, x1, z0, z1) {
    const w = x1 - x0, d = z1 - z0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), new THREE.MeshStandardMaterial({ map: (() => { const t = slab.clone(); t.needsUpdate = true; t.repeat.set(w / 2.2, d / 2.2); return t; })(), roughness: 0.9 }));
    m.position.set((x0 + x1) / 2, 0.1, (z0 + z1) / 2);
    m.receiveShadow = true;
    root.add(m);
  }

  // Rua do Bom Jesus (só pedestres, paralelepípedo)
  surface(-5.7, 5.7, -66, 70, cobble, 3, 34);
  sidewalk(5.7, 8.8, -64, 66); sidewalk(-8.8, -5.7, -64, 66);
  // Rua da Guia e Rua da Moeda
  surface(-30, -22, -66, 70, cobble, 2, 34);
  surface(22, 30, -66, 99, cobble, 2, 41);
  for (const x of [-32.5, -22, 19.5, 30]) sidewalk(x, x + 2.5, -64, x === 30 || x === 19.5 ? 67.5 : 67.5);
  // faixas verdes atrás dos casarões
  surface(-19.5, -18.2, -64, 66, grass, 1, 30, 0.03);
  surface(18.2, 19.5, -64, 66, grass, 1, 30, 0.03);
  // Av. Rio Branco (asfalto) + continuação na margem oeste
  function road(cx, cz, width, length, alongX) {
    const t = asphalt.clone();
    t.needsUpdate = true;
    t.repeat.set(1, length / 16);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
    m.rotation.set(-Math.PI / 2, 0, alongX ? Math.PI / 2 : 0);
    m.position.set(cx, 0.025, cz);
    m.receiveShadow = true;
    root.add(m);
    return m;
  }
  road(0, 74, 8, 100, true);
  road(-143, 74, 8, 114, true);
  for (const [x0, x1] of [[-50, -30], [-22, -5.7], [5.7, 22], [30, 50]]) sidewalk(x0, x1, 67.5, 70);
  for (const [x0, x1] of [[-50, 22], [30, 50]]) sidewalk(x0, x1, 78, 80.5);
  sidewalk(19.5, 22, 80.5, 96); sidewalk(30, 32.5, 80.5, 96);
  // cais (passeio à beira d'água)
  sidewalk(42, 49.9, -120, 98.8); sidewalk(-49.9, -42, -120, 67.5); sidewalk(-49.9, -42, 80.5, 98.8);
  sidewalk(-49.9, 49.9, 92, 98.8);
  sidewalk(-49.9, 49.9, -120.9, -117.5);
  sidewalk(-92, -86.1, -200, 67.5); sidewalk(-92, -86.1, 80.5, 200);
  sidewalk(-200, -92, 67.5, 70); sidewalk(-200, -92, 78, 80.5);

  // Praça do Arsenal: calçadão de pedra portuguesa
  surface(-42, 42, -108, -64, mosaic, 6, 3.2, 0.03);

  // parapeito do cais
  const rail = paint(0xffffff, { roughness: 0.5 });
  function railing(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const r = box(len, 0.1, 0.1, rail);
    r.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    at(r, (x0 + x1) / 2, 1.1, (z0 + z1) / 2, root);
    const n = Math.floor(len / 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      at(box(0.12, 0.9, 0.12, rail), x0 + (x1 - x0) * t, 0.65, z0 + (z1 - z0) * t, root);
    }
  }
  railing(49.7, -120, 49.7, 98.6);
  railing(-49.7, -120, -49.7, 69.4); railing(-49.7, 78.6, -49.7, 98.6);
  railing(-49.7, 98.6, 49.7, 98.6); railing(-49.7, -120.7, 49.7, -120.7);
  railing(-86.4, -200, -86.4, 69.4); railing(-86.4, 78.6, -86.4, 200);

  /* ------------------------------------------------------ bridge */
  {
    // Ponte Maurício de Nassau (estilizada)
    const deckMat = paint(0xe9e1d0, { roughness: 0.8 });
    at(shadow(box(36.6, 0.9, 9.6, deckMat)), -68.1, -0.35, 74, root);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(36.6, 8), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.9 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(-68.1, 0.12, 74);
    road.receiveShadow = true;
    const at2 = asphalt.clone(); at2.needsUpdate = true; at2.repeat.set(1, 5); at2.rotation = Math.PI / 2;
    road.material.map = at2;
    root.add(road);
    for (const s of [-1, 1]) {
      railing(-86.4, 74 + s * 4.6, -49.8, 74 + s * 4.6);
      for (let i = 0; i < 3; i++) {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(5, 0.45, 8, 20, Math.PI), deckMat);
        arch.position.set(-80 + i * 12, -0.8, 74 + s * 4.4);
        root.add(arch);
      }
    }
    for (let i = 0; i < 4; i++) at(shadow(box(1.2, 3, 9.4, deckMat)), -86 + i * 12, -1.8, 74, root);
  }

  /* ------------------------------------------------- lot layout */
  function row(name, p0, p1, normal, opts) {
    const u = new THREE.Vector2(p1[0] - p0[0], p1[1] - p0[1]);
    const len = u.length();
    u.normalize();
    let s = 0;
    while (s < len - 3.5) {
      let w = rnd(opts.w[0], opts.w[1]);
      if (len - s - w < 4.5) w = len - s;
      const cs = s + w / 2;
      lots.push({
        row: name,
        x: p0[0] + u.x * cs,
        z: p0[1] + u.y * cs,
        along: Math.abs(u.x) > 0.5 ? p0[0] + u.x * cs : p0[1] + u.y * cs,
        nx: normal[0], nz: normal[1],
        ux: u.x, uz: u.y,
        width: w - 0.12,
        depth: rnd(opts.d[0], opts.d[1]),
        floors: opts.floors ? pick(opts.floors) : 3,
        detail: opts.detail ?? 'high',
        back: opts.back ?? false,
        walk: opts.walk ?? 1.4,
        kind: 'plain'
      });
      s += w;
    }
  }
  row('bomJesusW', [-8.8, -64], [-8.8, 64], [1, 0], { w: [6.6, 9.4], d: [8.6, 9.2], floors: [2, 3, 3], back: true, walk: 1.55 });
  row('bomJesusE', [8.8, -64], [8.8, 64], [-1, 0], { w: [6.6, 9.4], d: [8.6, 9.2], floors: [2, 3, 3], back: true, walk: 1.55 });
  row('guiaW', [-32.5, -64], [-32.5, 64], [1, 0], { w: [7, 10], d: [8.5, 9.3], floors: [2, 3, 4], detail: 'mid', walk: 1.25 });
  row('moedaE', [32.5, -64], [32.5, 64], [-1, 0], { w: [7, 10], d: [8.5, 9.3], floors: [2, 3, 4], detail: 'mid', walk: 1.25 });
  row('rioBrancoS', [-46, 80.5], [19.5, 80.5], [0, -1], { w: [7.5, 10.5], d: [9, 10.5], floors: [3, 4], detail: 'mid', walk: 1.25 });
  row('rioBrancoS', [32.5, 80.5], [46, 80.5], [0, -1], { w: [6.5, 7.5], d: [9, 10.5], floors: [3], detail: 'mid', walk: 1.25 });
  row('arsenalN', [-42, -108], [22, -108], [0, 1], { w: [8, 11], d: [9, 9.5], floors: [3, 3, 4], walk: 1.7 });
  row('arsenalE', [36, -82], [36, -65], [-1, 0], { w: [7.5, 9], d: [6, 6.5], floors: [2, 3], walk: 1.7 });
  row('arsenalW', [-36, -74], [-36, -65], [1, 0], { w: [8.5, 9.5], d: [6, 6.5], floors: [3], walk: 1.7 });
  row('margemOeste', [-92, -70], [-92, 38], [1, 0], { w: [8, 11], d: [9.5, 11], floors: [3, 4], detail: 'mid', walk: 2.2 });
  row('margemOeste', [-92, 82], [-92, 120], [1, 0], { w: [8, 11], d: [9.5, 11], floors: [3, 4], detail: 'mid', walk: 2.2 });

  /* ------------------------------------------- roles of the lots */
  const used = new Set();
  function claim(rowName, along) {
    let best = null;
    for (const l of lots) {
      if (l.row !== rowName || used.has(l) || l.width < 6) continue;
      if (!best || Math.abs(l.along - along) < Math.abs(best.along - along)) best = l;
    }
    if (best) used.add(best);
    return best;
  }

  const restaurantLots = [];
  for (const r of RESTAURANTS) {
    const l = claim(r.anchor.row, r.anchor.near);
    if (!l) continue;
    Object.assign(l, {
      kind: 'restaurant', info: r, sign: r.name, signBg: r.color, brand: r.color, color: r.facade,
      floors: Math.max(2, l.floors), roof: 'parapet', detail: 'high', balcony: false
    });
    restaurantLots.push(l);
  }
  // marcos reais da rua
  const sinagoga = claim('bomJesusE', 14);
  if (sinagoga) Object.assign(sinagoga, { kind: 'landmark', sign: 'Sinagoga Kahal Zur Israel', signBg: '#24557a', signSub: 'primeira sinagoga das Américas', color: 0xf7e7c6, roof: 'parapet', balcony: false, floors: 2 });
  const bonecos = claim('bomJesusW', 22);
  if (bonecos) Object.assign(bonecos, { kind: 'landmark', sign: 'Embaixada dos Bonecos Gigantes', signBg: '#c0392b', color: 0xffd36e, floors: 3 });

  // clientes: casas espalhadas pelos bairros
  const homeLots = [];
  const homeRows = { bomJesusW: 4, bomJesusE: 4, guiaW: 4, moedaE: 4, rioBrancoS: 3, arsenalN: 2, margemOeste: 4 };
  for (const [rn, count] of Object.entries(homeRows)) {
    const candidates = lots.filter((l) => l.row === rn && !used.has(l) && l.width >= 6);
    for (let i = 0; i < count && candidates.length; i++) {
      const idx = Math.floor(((i + 0.5) / count) * candidates.length);
      const l = candidates.splice(Math.min(idx, candidates.length - 1), 1)[0];
      used.add(l);
      l.kind = 'home';
      l.number = Math.round(rnd(1, 48)) * 10 + Math.round(rnd(1, 9));
      l.street = CLIENT_STREETS[rn];
      homeLots.push(l);
    }
  }

  /* ---------------------------------------------- build the lots */
  const pads = [];
  const padGeo = new THREE.CylinderGeometry(0.85, 0.9, 0.08, 32);
  const padMats = {
    restaurant: new THREE.MeshStandardMaterial({ map: padTexture('restaurant'), roughness: 0.5 }),
    home: new THREE.MeshStandardMaterial({ map: padTexture('home'), roughness: 0.5 })
  };
  for (const m of Object.values(padMats)) m.map.anisotropy = aniso;
  const padSide = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });

  for (const l of lots) {
    const cfg = {
      width: l.width,
      depth: l.depth,
      floors: l.floors,
      color: l.color ?? pick(FACADES),
      roof: l.roof ?? (rand() < 0.55 ? 'parapet' : 'hip'),
      balcony: l.balcony ?? rand() < 0.45,
      shutters: pick(SHUTTERS),
      flowers: rand() < 0.65,
      awning: l.kind === 'plain' && rand() < 0.35 ? pick(AWNINGS) : null,
      detail: l.detail === 'mid' ? (rand() < 0.5 ? 'high' : 'mid') : l.detail,
      kind: l.kind,
      sign: l.sign ?? (l.kind === 'plain' && rand() < 0.4 && l.row.startsWith('bomJesus') ? pick(SHOP_SIGNS) : null),
      signBg: l.signBg ?? pick(AWNINGS),
      signSub: l.signSub,
      brand: l.brand,
      number: l.number,
      back: l.back,
      doorX: l.kind === 'home' ? -l.width * 0.18 : 0
    };
    if (l.kind === 'home') cfg.sign = null;
    l.colorHex = cfg.color;
    const b = makeBuilding(cfg);
    b.rotation.y = Math.atan2(l.nx, l.nz);
    b.position.set(l.x, 0, l.z);
    root.add(b);
    l.group = b;
    b.updateMatrixWorld(true);

    const toWorld = (lx, lz) => b.localToWorld(new THREE.Vector3(lx, 0, lz));
    l.angle = b.rotation.y;
    if (l.kind === 'restaurant' || l.kind === 'home') {
      // área de pouso na calçada, à frente da porta
      const padLocalX = l.kind === 'home' ? l.width * 0.18 : -l.width * 0.3;
      const p = toWorld(padLocalX, l.walk);
      const pad = new THREE.Mesh(padGeo, [padSide, padMats[l.kind], padSide]);
      pad.position.set(p.x, 0.24, p.z);
      pad.rotation.y = l.angle;
      pad.receiveShadow = true;
      pad.userData.noBake = true;
      root.add(pad);
      l.pad = new THREE.Vector3(p.x, 0.28, p.z);
      l.door = toWorld(l.kind === 'home' ? cfg.doorX : l.width * 0.12, 0.45);
      l.label = l.kind === 'restaurant' ? l.info.name : `${l.street}, ${l.number}`;
      pads.push(l.pad);
      if (l.kind === 'restaurant') {
        // mesinhas com guarda-sol
        const tp = toWorld(l.width * 0.22, l.walk);
        const umb = new THREE.Group();
        at(cyl(0.45, 0.45, 0.06, 16, paint(0xffffff)), 0, 0.75, 0, umb);
        at(cyl(0.05, 0.05, 0.75, 6, IRON), 0, 0.38, 0, umb);
        at(cyl(0.04, 0.04, 2.0, 6, IRON), 0, 1.4, 0, umb);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.5, 8), paint(new THREE.Color(l.brand).getHex(), { roughness: 0.6 }));
        at(shadow(cone, true, false), 0, 2.35, 0, umb);
        for (const s of [-1, 1]) at(rbox(0.4, 0.45, 0.4, 0.08, paint(0xffffff)), s * 0.75, 0.42, 0, umb);
        umb.position.set(tp.x, 0.2, tp.z);
        root.add(umb);
      }
    }
  }

  /* ------------------------------------------------- landmarks */
  // Torre Malakoff (estilizada): portal + torre do observatório
  const malakoff = new THREE.Group();
  {
    const ochre = paint(0xf0c27b, { roughness: 0.8 });
    at(shadow(rbox(14, 8, 10, 0.2, ochre)), 0, 4, -5, malakoff);
    for (const s of [-1, 1]) at(shadow(rbox(0.6, 8, 0.4, 0.1, TRIM), true, false), s * 6.8, 4, 0.1, malakoff);
    at(rbox(14.4, 0.5, 10.4, 0.15, TRIM), 0, 8.1, -5, malakoff);
    // portal em arco
    at(box(3.2, 4.2, 0.3, paint(0x6b4a33)), 0, 2.1, 0.02, malakoff);
    at(new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.3, 8, 20, Math.PI), TRIM), 0, 4.2, 0.12, malakoff);
    for (const s of [-1, 1]) for (const y of [2.2, 5.8]) addWindow(malakoff, s * 4.2, y, { w: 1.2, h: 1.8, detail: true, shutters: 0x2b6cb0 });
    // torre
    at(shadow(rbox(5.2, 12, 5.2, 0.2, ochre)), 0, 14, -5, malakoff);
    at(rbox(5.8, 0.5, 5.8, 0.15, TRIM), 0, 20.2, -5, malakoff);
    for (let y = 10; y < 20; y += 3.5) addWindow(malakoff, 0, y, { w: 1.0, h: 1.8, z: -2.38, detail: true });
    at(shadow(cyl(2.0, 2.2, 1.8, 20, TRIM)), 0, 21.3, -5, malakoff);
    const dome = shadow(new THREE.Mesh(new THREE.SphereGeometry(2.0, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), paint(0x9fb7c9, { metalness: 0.5, roughness: 0.3 })));
    at(dome, 0, 22.2, -5, malakoff);
    at(cyl(0.08, 0.08, 1.6, 6, IRON), 0, 24.8, -5, malakoff);
    addSign(malakoff, 'Torre Malakoff', '#a0522d', 6.6, 6);
    malakoff.position.set(39, 0, -94);
    malakoff.rotation.y = -Math.PI / 2;
    root.add(malakoff);
  }
  // Paço do Frevo (estilizado)
  {
    const paco = makeBuilding({
      width: 22, depth: 12, floors: 4, color: 0xff8a7a, roof: 'parapet', balcony: true,
      shutters: 0xffffff, flowers: true, detail: 'high', kind: 'landmark',
      sign: 'Paço do Frevo', signBg: '#e63946', signSub: 'Praça do Arsenal'
    });
    paco.position.set(-37, 0, -89);
    paco.rotation.y = Math.PI / 2;
    root.add(paco);
  }
  // Pátio de São Pedro: igreja (Concatedral de São Pedro dos Clérigos, estilizada)
  {
    const ch = new THREE.Group();
    const white = paint(0xfff8ea, { roughness: 0.75 });
    at(shadow(rbox(10, 13, 16, 0.2, white)), 0, 6.5, -8, ch);
    const front = shadow(rbox(10.6, 4, 0.8, 0.3, white));
    at(front, 0, 15, 0, ch);
    at(sphere(0.6, white), 0, 17.4, 0, ch);
    at(box(0.2, 1.6, 0.2, IRON), 0, 18.6, 0, ch);
    at(box(0.9, 0.2, 0.2, IRON), 0, 18.9, 0, ch);
    at(box(3, 5, 0.3, paint(0x5a3a26)), 0, 2.5, 0.05, ch);
    at(new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.3, 8, 20, Math.PI), TRIM_WARM), 0, 5, 0.2, ch);
    for (const s of [-1, 1]) {
      at(shadow(rbox(3, 20, 3, 0.15, white)), s * 6, 10, -1.5, ch);
      const cap = shadow(new THREE.Mesh(new THREE.ConeGeometry(1.9, 3.4, 4), ROOF));
      cap.rotation.y = Math.PI / 4;
      at(cap, s * 6, 21.7, -1.5, ch);
      addWindow(ch, s * 6, 15, { w: 1, h: 1.8, z: 0.02, detail: true });
    }
    addWindow(ch, 0, 10, { w: 1.6, h: 2.4, z: 0.02, detail: true });
    const roof = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0, 1, 1, 4), ROOF));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(7.6, 3, 11.6);
    at(roof, 0, 14.5, -8.5, ch);
    ch.position.set(-102, 0, 54);
    ch.rotation.y = Math.PI / 2;
    root.add(ch);
    // pátio
    surface(-101, -92, 44, 64, mosaic, 1.2, 2.4, 0.03);
  }

  /* ---------------------------------------- distant skyline (west) */
  const towerMats = ['#f3efe6', '#e7f1f7', '#f6e7d7', '#e3e9f2'].map((c) => {
    const t = towerWindowsTex(c);
    return new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emis, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 });
  });
  const towerList = [];
  for (let i = 0; i < 70; i++) {
    const x = rnd(-128, -112) - (i % 5) * 24 - rnd(0, 10);
    const z = rnd(-190, 190);
    if (Math.abs(z - 74) < 9) continue;
    const h = i % 5 >= 3 ? rnd(22, 64) : rnd(9, 18);
    const w = rnd(9, 15), d = rnd(9, 15);
    const mat = towerMats[i % towerMats.length].clone();
    mat.map = mat.map.clone();
    mat.map.needsUpdate = true;
    mat.map.repeat.set(Math.max(1, Math.round(w / 8)), Math.max(1, Math.round(h / 16)));
    mat.emissiveMap = mat.emissiveMap.clone();
    mat.emissiveMap.needsUpdate = true;
    mat.emissiveMap.repeat.copy(mat.map.repeat);
    towerList.push(mat);
    const t = shadow(rbox(w, h, d, 0.4, mat), true, true);
    at(t, x, h / 2, z, root);
    at(rbox(w + 0.4, 0.5, d + 0.4, 0.2, TRIM), x, h + 0.2, z, root);
  }
  // fundo da margem oeste: casario baixo e árvores
  for (let z = -190; z < 190; z += 12) {
    if (Math.abs(z - 74) < 10 || (z > 38 && z < 66)) continue;
    const h = rnd(6, 10);
    at(shadow(rbox(9, h, 10, 0.3, paint(pick(FACADES)))), -108, h / 2, z + 5, root);
    const r = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0, 1, 1, 4), ROOF));
    r.rotation.y = Math.PI / 4;
    r.scale.set(6.8, 2, 7.4);
    at(r, -108, h + 1, z + 5, root);
  }
  /* --------------------------------------------- Praça do Arsenal */
  const HUB_POS = new THREE.Vector3(0, 0, -86);
  {
    // canteiros gramados com flores e palmeiras imperiais
    const beds = [[-26, -96], [26, -78], [-26, -76], [22, -98]];
    for (const [x, z] of beds) {
      const bed = shadow(rbox(12, 0.5, 8, 0.25, paint(0xd8c9a8)), false, true);
      at(bed, x, 0.25, z, root);
      const g2 = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 7.2), new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 }));
      g2.rotation.x = -Math.PI / 2;
      at(g2, x, 0.51, z, root).receiveShadow = true;
      for (let i = 0; i < 4; i++) makeBush(root, x + rnd(-4.5, 4.5), z + rnd(-2.6, 2.6), rnd(0.5, 0.8));
      const p = makePalm(rnd(9, 12));
      p.position.set(x + rnd(-2, 2), 0.5, z + rnd(-1, 1));
      root.add(p);
    }
    // bancos e postes em volta da central
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      makeBench(root, HUB_POS.x + Math.cos(a) * 13.5, HUB_POS.z + Math.sin(a) * 13.5, -a - Math.PI / 2);
      if (i % 2 === 0) makeLamp(root, HUB_POS.x + Math.cos(a + 0.3) * 15, HUB_POS.z + Math.sin(a + 0.3) * 15);
    }
    // barraquinhas de comida de rua da praça
    makeKiosk(root, -14, -72, 0.3, 0xff6b5a, 'Tapioca');
    makeKiosk(root, 14, -101, Math.PI + 0.2, 0x2fb67a, 'Água de coco');
    makeKiosk(root, 30, -70, -0.4, 0xffb020, 'Sorvete');
  }

  /* ------------------------------------------ street furniture */
  // árvores e postes só onde não há área de pouso
  const padNear = (x, z, r) => lots.some((l) => l.pad && Math.hypot(l.pad.x - x, l.pad.z - z) < r);
  for (let z = -58; z <= 60; z += 14) {
    if (!padNear(-8.2, z + 2, 2.5)) makeLamp(root, -8.2, z + 2);
    if (!padNear(8.2, z + 9, 2.5)) makeLamp(root, 8.2, z + 9);
  }
  for (let z = -60; z <= 60; z += 9) {
    for (const x of [-7.6, 7.6]) {
      if (padNear(x, z, 4.5) || rand() < 0.4) continue;
      const pot = shadow(rbox(1.3, 0.6, 1.3, 0.15, STONE));
      at(pot, x, 0.5, z, root);
      makeBush(root, x, z, 0.55, 0.75);
    }
  }
  for (const x of [-31.3, -20.7, 20.7, 31.3]) {
    for (let z = -58; z <= 62; z += 11) {
      if (padNear(x, z, 4) || rand() < 0.3) continue;
      const t = makeTree(rnd(0.75, 0.95));
      t.position.set(x, 0.2, z);
      root.add(t);
    }
  }
  for (const x of [-46, 46]) {
    for (let z = -114; z <= 92; z += 10) {
      if (Math.abs(z - 74) < 7) continue;
      const p = makePalm(rnd(7, 10));
      p.position.set(x + rnd(-1, 1), 0.2, z);
      root.add(p);
      if (rand() < 0.4) makeBench(root, x + (x > 0 ? 1.8 : -1.8), z + 4, x > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
  }
  for (let x = -40; x <= 40; x += 10) {
    const p = makePalm(rnd(7, 9));
    p.position.set(x, 0.2, 95.5);
    root.add(p);
  }
  for (let z = -66; z <= 120; z += 7) {
    if (Math.abs(z - 74) < 8) continue;
    const lampHere = Math.round((z + 66) / 7) % 2 === 0;
    if (padNear(-88, z, 3.5)) continue;
    if (lampHere) makeLamp(root, -87.4, z);
    else {
      const t = makeTree(rnd(0.8, 1));
      t.position.set(-88, 0.2, z);
      root.add(t);
    }
  }

  /* ------------------------------------------------ live: water */
  const waterTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.25})`;
      g.lineWidth = 2 + Math.random() * 3;
      const x = Math.random() * w, y = Math.random() * h, l = 10 + Math.random() * 26;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 4, x + l, y); g.stroke();
    }
  }, { repeat: true });
  waterTex.colorSpace = THREE.NoColorSpace;
  waterTex.repeat.set(60, 60);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshStandardMaterial({
      color: 0x2bb3c9, roughness: 0.12, metalness: 0.1, bumpMap: waterTex, bumpScale: 0.6,
      emissive: 0x0a5f72, emissiveIntensity: 0.25, envMapIntensity: 1.3
    })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.9;
  water.receiveShadow = true;
  live.add(water);

  // barcos no mar e no rio
  const boats = [];
  function makeBoat(color) {
    const g = new THREE.Group();
    at(shadow(rbox(5, 1.1, 2, 0.45, paint(0xffffff))), 0, 0.2, 0, g);
    at(rbox(5.05, 0.35, 2.05, 0.15, paint(color)), 0, -0.15, 0, g);
    at(shadow(rbox(2, 1, 1.5, 0.25, paint(0xfaf3e0))), -0.4, 1.1, 0, g);
    at(rbox(2.2, 0.15, 1.7, 0.07, paint(color)), -0.4, 1.65, 0, g);
    return g;
  }
  for (const [x, z, axis, span, color] of [[68, -40, 'z', 60, 0xe63946], [80, 20, 'z', 70, 0x1d70b8], [-68, -20, 'z', 50, 0xffb020], [-70, 30, 'z', 30, 0x2fb67a]]) {
    const b = makeBoat(color);
    b.position.set(x, -0.6, z);
    live.add(b);
    boats.push({ group: b, base: new THREE.Vector3(x, -0.6, z), axis, span, t: rnd(0, 10), speed: rnd(0.04, 0.07) });
  }

  /* --------------------------- halos de luz dos postes (só à noite) */
  const poolTex = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,214,140,1)');
    gr.addColorStop(0.5, 'rgba(255,190,110,0.45)');
    gr.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9), poolMat, lampSpots.length);
  const pm = new THREE.Object3D();
  lampSpots.forEach(([x, z], i) => {
    pm.position.set(x, 0.26, z);
    pm.rotation.set(-Math.PI / 2, 0, 0);
    pm.updateMatrix();
    pools.setMatrixAt(i, pm.matrix);
  });
  pools.renderOrder = 2;
  live.add(pools);

  const NIGHT = {
    glassLit: GLASS_LIT,
    lamps: [glow(0xfff1c7, 0.7), glow(0xffe0a0, 0.9)],
    towers: towerList,
    pools: poolMat
  };

  return {
    NIGHT,
    root, live, water, waterTex, boats, lots, restaurantLots, homeLots, HUB_POS,
    bounds: { minX: -135, maxX: 62, minZ: -128, maxZ: 112 }
  };
}
