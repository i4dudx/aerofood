import * as THREE from 'three';
import { paint, mpick, mrnd, canvasTex, roundRect, UI_FONT } from './lib.js';

/* ------------------------------------------------------------------
 * Moradores em estilo "boneco de jogo de simulação": cabeça grande,
 * corpo arredondado, roupas coloridas, animações de andar/acenar.
 * ------------------------------------------------------------------ */

const SKINS = [0x6b4226, 0x8a5a3c, 0xa8704a, 0xc68e62, 0xe0b48a, 0xf3cfa8];
const HAIRS = [0x2b1a10, 0x3d2614, 0x6b3f1f, 0x111111, 0xc98a3a, 0x8c2f1a, 0xe8c27a];
const TOPS = [0xff5d73, 0x3d8bfd, 0x2fb67a, 0xffb020, 0xb05cd6, 0x16a6b6, 0xff8c42, 0xffffff, 0xf25f9a, 0x4f6bed, 0xe8e15b];
const BOTTOMS = [0x2f3e5c, 0x3b4a6b, 0x5a4636, 0x2b3d3a, 0xd9cfb5, 0x1f2b44, 0x6c757d];
const SHOES = [0xffffff, 0x2c2c2c, 0xff5d73, 0x3d8bfd, 0x7a4a2a];

const capsule = new Map();
function capGeo(r, len) {
  const k = `${r}|${len}`;
  if (!capsule.has(k)) {
    const g = new THREE.CapsuleGeometry(r, len, 4, 12);
    g.translate(0, -len / 2 - r * 0.4, 0);
    capsule.set(k, g);
  }
  return capsule.get(k);
}
const sphereGeos = new Map();
function sph(r, ws = 16, hs = 12) {
  const k = `${r}|${ws}|${hs}`;
  if (!sphereGeos.has(k)) sphereGeos.set(k, new THREE.SphereGeometry(r, ws, hs));
  return sphereGeos.get(k);
}

export function makePerson(opts = {}) {
  const g = new THREE.Group();
  const skin = paint(opts.skin ?? mpick(SKINS), { roughness: 0.65 });
  const top = paint(opts.top ?? mpick(TOPS), { roughness: 0.75 });
  const bottom = paint(opts.bottom ?? mpick(BOTTOMS), { roughness: 0.8 });
  const shoe = paint(mpick(SHOES), { roughness: 0.6 });
  const hairM = paint(opts.hair ?? mpick(HAIRS), { roughness: 0.7 });
  const add = (geo, mat, x, y, z, parent = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    // só as peças grandes projetam sombra (economiza desenho)
    const r = geo.boundingSphere ?? (geo.computeBoundingSphere(), geo.boundingSphere);
    m.castShadow = r.radius > 0.15;
    parent.add(m);
    return m;
  };

  // pernas (pivô no quadril)
  const legL = new THREE.Group(); legL.position.set(-0.11, 0.86, 0); g.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.11, 0.86, 0); g.add(legR);
  for (const leg of [legL, legR]) {
    add(capGeo(0.085, 0.62), bottom, 0, 0, 0, leg);
    add(new THREE.BoxGeometry(0.16, 0.1, 0.27), shoe, 0, -0.8, 0.04, leg);
  }
  // quadril + tronco arredondado
  add(sph(0.2, 14, 10), bottom, 0, 0.9, 0).scale.set(1.05, 0.55, 0.8);
  const torso = add(new THREE.CapsuleGeometry(0.19, 0.32, 4, 14), top, 0, 1.17, 0);
  torso.scale.set(1.05, 1, 0.8);
  if (opts.apron) {
    const apron = add(new THREE.BoxGeometry(0.34, 0.6, 0.04), paint(0xffffff), 0, 1.03, 0.16);
    apron.castShadow = false;
  }

  // braços (pivô no ombro)
  const armL = new THREE.Group(); armL.position.set(-0.26, 1.38, 0); g.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.26, 1.38, 0); g.add(armR);
  for (const arm of [armL, armR]) {
    add(capGeo(0.065, 0.36), top, 0, 0, 0, arm);
    add(sph(0.07, 10, 8), skin, 0, -0.5, 0, arm);
  }

  // cabeça grandinha
  const head = new THREE.Group(); head.position.set(0, 1.66, 0); g.add(head);
  add(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10), skin, 0, -0.08, 0, head);
  add(sph(0.2, 18, 14), skin, 0, 0.12, 0, head).scale.set(1, 1.06, 0.98);
  const eyeB = paint(0x1d2433, { roughness: 0.2 });
  for (const sx of [-1, 1]) add(sph(0.032, 8, 6), eyeB, sx * 0.07, 0.15, 0.175, head).scale.set(1, 1.25, 0.7);
  add(new THREE.BoxGeometry(0.07, 0.016, 0.02), paint(0xb5534a), 0, 0.05, 0.185, head);

  // cabelos
  const style = opts.hat ? 'chef' : mpick(['short', 'long', 'bun', 'cap', 'curly', 'short']);
  if (style === 'chef') {
    add(new THREE.CylinderGeometry(0.2, 0.18, 0.12, 14), paint(0xffffff), 0, 0.3, 0, head);
    add(sph(0.2, 12, 10), paint(0xffffff), 0, 0.44, 0, head).scale.set(1.15, 0.8, 1.15);
  } else if (style === 'cap') {
    add(new THREE.SphereGeometry(0.21, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), paint(mpick(TOPS)), 0, 0.15, 0, head);
    add(new THREE.BoxGeometry(0.24, 0.025, 0.16), paint(mpick(TOPS)), 0, 0.16, 0.2, head);
  } else {
    add(new THREE.SphereGeometry(0.215, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM, 0, 0.13, -0.01, head);
    if (style === 'long') add(new THREE.BoxGeometry(0.4, 0.42, 0.14), hairM, 0, -0.02, -0.12, head);
    if (style === 'bun') add(sph(0.1, 10, 8), hairM, 0, 0.32, -0.1, head);
    if (style === 'curly') for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      add(sph(0.08, 8, 6), hairM, Math.cos(a) * 0.17, 0.26 + Math.sin(i) * 0.03, Math.sin(a) * 0.15 - 0.03, head);
    }
  }

  const scale = opts.scale ?? mrnd(0.94, 1.06);
  g.scale.setScalar(scale);
  g.userData = { legL, legR, armL, armR, head, phase: Math.random() * 6.28, holding: null };
  return g;
}

/* ------------------------------------------------- poses */
export function poseWalk(p, dt, speed) {
  const u = p.userData;
  u.phase += dt * speed * 5.6;
  const s = Math.sin(u.phase);
  u.legL.rotation.x = s * 0.55;
  u.legR.rotation.x = -s * 0.55;
  if (u.holding) {
    u.armL.rotation.set(-1.1, 0, 0.15);
    u.armR.rotation.set(-1.1, 0, -0.15);
  } else {
    u.armL.rotation.set(-s * 0.5, 0, 0.08);
    u.armR.rotation.set(s * 0.5, 0, -0.08);
  }
  u.head.rotation.y = 0;
  p.position.y = p.userData.baseY + Math.abs(Math.cos(u.phase)) * 0.04;
}

export function poseIdle(p, t) {
  const u = p.userData;
  u.legL.rotation.x = 0;
  u.legR.rotation.x = 0;
  if (u.holding) {
    u.armL.rotation.set(-1.1, 0, 0.15);
    u.armR.rotation.set(-1.1, 0, -0.15);
  } else {
    u.armL.rotation.set(Math.sin(t * 1.3 + u.phase) * 0.05, 0, 0.1);
    u.armR.rotation.set(-Math.sin(t * 1.3 + u.phase) * 0.05, 0, -0.1);
  }
  u.head.rotation.y = Math.sin(t * 0.6 + u.phase) * 0.35;
  p.position.y = p.userData.baseY + Math.sin(t * 2 + u.phase) * 0.006;
}

export function poseWave(p, t) {
  const u = p.userData;
  poseIdle(p, t);
  u.armR.rotation.set(0, 0, -2.6 + Math.sin(t * 9) * 0.35);
  u.head.rotation.y = 0;
}

export function posePhone(p, t) {
  const u = p.userData;
  poseIdle(p, t);
  u.armR.rotation.set(-1.4, 0.4, -0.2);
  u.head.rotation.x = 0.25;
}

export function poseLookUp(p, t) {
  const u = p.userData;
  poseIdle(p, t);
  u.head.rotation.x = -0.45;
  u.head.rotation.y = Math.sin(t * 0.7 + u.phase) * 0.5;
}

/* ------------------------------------------------- bubbles */
// balão de pensamento: aparece sobre a cabeça (comida, coração, relógio)
const bubbleCache = new Map();
export function bubbleTexture(kind) {
  if (bubbleCache.has(kind)) return bubbleCache.get(kind);
  const tex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(40,70,110,0.35)';
    g.lineWidth = 6;
    g.beginPath(); g.ellipse(128, 104, 104, 86, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(92, 206, 18, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(70, 238, 10, 0, Math.PI * 2); g.fill(); g.stroke();
    if (kind === 'heart') {
      g.fillStyle = '#ff4d6d';
      g.beginPath();
      g.moveTo(128, 150);
      g.bezierCurveTo(60, 104, 76, 44, 128, 74);
      g.bezierCurveTo(180, 44, 196, 104, 128, 150);
      g.fill();
    } else if (kind === 'food') {
      // tigela fumegante
      g.fillStyle = '#ff7a1a';
      g.beginPath(); g.arc(128, 104, 54, 0, Math.PI); g.fill();
      g.fillStyle = '#ffb35c'; g.fillRect(70, 96, 116, 12);
      g.strokeStyle = '#9aa7b8'; g.lineWidth = 7; g.lineCap = 'round';
      for (const x of [106, 128, 150]) {
        g.beginPath(); g.moveTo(x, 84); g.bezierCurveTo(x - 10, 70, x + 10, 60, x, 44); g.stroke();
      }
    } else if (kind === 'clock') {
      g.fillStyle = '#3d8bfd';
      g.beginPath(); g.arc(128, 104, 52, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(128, 104, 40, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#1d2433'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(128, 104); g.lineTo(128, 76); g.moveTo(128, 104); g.lineTo(150, 112); g.stroke();
    } else if (kind === 'bag') {
      g.fillStyle = '#ff7a1a';
      roundRect(g, 82, 70, 92, 80, 14); g.fill();
      g.strokeStyle = '#ff7a1a'; g.lineWidth = 9;
      g.beginPath(); g.arc(128, 70, 22, Math.PI, 0); g.stroke();
      g.fillStyle = '#fff'; g.font = `900 44px ${UI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('A', 128, 112);
    }
  });
  bubbleCache.set(kind, tex);
  return tex;
}

export function makeBubble(kind) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTexture(kind), depthTest: true, transparent: true }));
  s.scale.set(0.95, 0.95, 1);
  s.position.set(0.45, 2.55, 0);
  s.renderOrder = 5;
  return s;
}

// marcador de entrega flutuando sobre o cliente
let pinTex = null;
export function makePin() {
  if (!pinTex) {
    pinTex = canvasTex(128, 192, (g) => {
      g.fillStyle = 'rgba(0,0,0,0)';
      g.fillRect(0, 0, 128, 192);
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(64, 62, 56, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(64, 186); g.closePath(); g.fill();
      g.fillStyle = '#19b7a5';
      g.beginPath(); g.arc(64, 62, 46, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(64, 170); g.closePath(); g.fill();
      g.fillStyle = '#ffffff';
      // garfo e faca
      g.fillRect(46, 34, 7, 52); g.fillRect(38, 34, 5, 20); g.fillRect(56, 34, 5, 20); g.fillRect(38, 50, 23, 6);
      g.beginPath(); g.moveTo(74, 34); g.quadraticCurveTo(94, 50, 82, 64); g.lineTo(82, 86); g.lineTo(75, 86); g.closePath(); g.fill();
    });
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTex, transparent: true }));
  s.scale.set(0.9, 1.35, 1);
  s.position.set(0, 3.0, 0);
  s.renderOrder = 6;
  return s;
}
