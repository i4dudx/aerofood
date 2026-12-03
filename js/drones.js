import * as THREE from 'three';
import { paint, glow, rbox, cyl, sphere, box, at, shadow, canvasTex, roundRect, UI_FONT, signTexture } from './lib.js';
import { padTexture } from './city.js';

/* ------------------------------------------------ bolsa térmica */
let bagLogo = null;
function logoTex() {
  if (!bagLogo) {
    bagLogo = canvasTex(128, 128, (g) => {
      g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(64, 64, 40, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff7a1a'; g.font = `900 56px ${UI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('A', 64, 67);
    });
  }
  return bagLogo;
}
export function makeFoodBag(size = 0.42) {
  const g = new THREE.Group();
  const orange = paint(0xff7a1a, { roughness: 0.55 });
  const logo = new THREE.MeshStandardMaterial({ map: logoTex(), roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.8, size), [orange, orange, orange, orange, logo, logo]);
  body.castShadow = true;
  g.add(body);
  at(rbox(size + 0.02, size * 0.12, size + 0.02, 0.03, paint(0xffffff)), 0, size * 0.4, 0, g);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(size * 0.18, 0.018, 6, 14, Math.PI), paint(0x2c3e50));
  at(handle, 0, size * 0.46, 0, g);
  g.userData.half = size * 0.4;
  return g;
}

/* --------------------------------------------------- label sprite */
export function makeTag(text, css) {
  const tex = canvasTex(256, 96, (g, w, h) => {
    g.fillStyle = css;
    roundRect(g, 6, 6, w - 12, h - 12, 40); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 8;
    roundRect(g, 10, 10, w - 20, h - 20, 36); g.stroke();
    g.fillStyle = '#ffffff'; g.font = `900 54px ${UI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 3);
  });
  // tamanho fixo na tela (como os ícones do jogo): sempre legível
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, sizeAttenuation: false }));
  s.scale.set(0.034, 0.0128, 1);
  s.renderOrder = 10;
  return s;
}

/* ------------------------------------------------------- drones */
const WHITE = paint(0xf8fbff, { roughness: 0.35, metalness: 0.05 });
const DARK = paint(0x2c3540, { roughness: 0.45, metalness: 0.4 });
const BLADE = new THREE.MeshStandardMaterial({ color: 0x1f2630, roughness: 0.4, transparent: true, opacity: 0.85 });
const BLUR = new THREE.MeshBasicMaterial({ color: 0xdde8f2, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });

function rotorUnit(parent, x, y, z, r, accent) {
  const u = new THREE.Group();
  u.position.set(x, y, z);
  parent.add(u);
  at(cyl(0.07, 0.08, 0.12, 12, DARK), 0, 0, 0, u);
  const guard = new THREE.Mesh(new THREE.TorusGeometry(r + 0.04, 0.025, 6, 28), WHITE);
  guard.rotation.x = Math.PI / 2;
  at(guard, 0, 0.06, 0, u);
  at(sphere(0.035, glow(accent, 1.4), 8, 6), r * 0.7, 0.06, 0, u);
  const spin = new THREE.Group();
  spin.position.y = 0.08;
  u.add(spin);
  for (let i = 0; i < 2; i++) {
    const b = box(r * 2, 0.012, 0.07, BLADE);
    b.rotation.y = i * Math.PI / 2 + 0.3;
    spin.add(b);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 24), BLUR);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.085;
  u.add(disc);
  return spin;
}

export function makeDrone(spec) {
  const heavy = spec.model === 'pesado';
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const accent = paint(spec.color, { roughness: 0.4 });
  const L = heavy ? 0.66 : 0.48;

  at(shadow(rbox(heavy ? 0.7 : 0.5, heavy ? 0.26 : 0.2, heavy ? 0.82 : 0.6, 0.1, WHITE)), 0, 0, 0, body);
  at(rbox(heavy ? 0.72 : 0.52, 0.06, heavy ? 0.84 : 0.62, 0.03, accent), 0, -0.02, 0, body);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(heavy ? 0.26 : 0.19, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), accent);
  dome.scale.set(1, 0.6, 1.15);
  at(dome, 0, heavy ? 0.12 : 0.09, 0, body);
  // "olhos" de LED (frente = +z)
  for (const s of [-1, 1]) at(sphere(0.04, glow(0x8ff7ff, 2.2), 8, 6), s * 0.09, 0.02, (heavy ? 0.41 : 0.3), body);

  const spins = [];
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const [sx, sz] of corners) {
    const ax = sx * L, az = sz * L;
    const arm = box(Math.hypot(ax, az), 0.05, 0.08, DARK);
    arm.rotation.y = -Math.atan2(az, ax);
    at(arm, ax / 2, 0.04, az / 2, body);
    spins.push(rotorUnit(body, ax, 0.08, az, heavy ? 0.3 : 0.24, spec.color));
    if (heavy) spins.push(rotorUnit(body, ax, -0.12, az, 0.27, spec.color)); // coaxial: 8 hélices
  }
  // trem de pouso
  for (const s of [-1, 1]) {
    at(box(0.04, 0.22, 0.04, DARK), s * 0.18, -0.2, 0.15, body);
    at(box(0.04, 0.22, 0.04, DARK), s * 0.18, -0.2, -0.15, body);
    at(rbox(0.06, 0.05, heavy ? 0.7 : 0.5, 0.02, accent), s * 0.18, -0.32, 0, body);
  }

  let rig = null;
  if (heavy) {
    const drum = cyl(0.09, 0.09, 0.3, 12, DARK);
    drum.rotation.z = Math.PI / 2;
    at(drum, 0, -0.18, 0, body);
    const cableGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
    cableGeo.translate(0, -0.5, 0);
    const cable = new THREE.Mesh(cableGeo, DARK);
    cable.position.y = -0.2;
    cable.scale.y = 0.15;
    body.add(cable);
    const hook = new THREE.Group();
    at(rbox(0.16, 0.08, 0.16, 0.03, accent), 0, 0, 0, hook);
    hook.position.y = -0.38;
    body.add(hook);
    rig = { cable, hook, len: 0.15 };
  }

  const tag = makeTag(spec.id, spec.css);
  tag.position.set(0, heavy ? 1.0 : 0.8, 0);
  g.add(tag);

  g.scale.setScalar(heavy ? 1.55 : 1.4);
  g.userData = { body, spins, rig, tag, legs: 0.345 };
  return g;
}

/* ---------------------------------------------------------- hub */
export function makeHub(fleet) {
  const g = new THREE.Group();
  const blue = paint(0x1f9bf0, { roughness: 0.45 });
  const white = paint(0xffffff, { roughness: 0.45 });
  const top = 0.6;
  // plataforma circular com degraus
  at(shadow(cyl(9.5, 9.8, 0.3, 48, paint(0xe8eef5, { roughness: 0.6 }))), 0, 0.15, 0, g);
  at(shadow(cyl(9.0, 9.2, 0.3, 48, white)), 0, 0.45, 0, g);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(8.9, 0.09, 8, 72), glow(0x1f9bf0, 1.2));
  ring.rotation.x = -Math.PI / 2;
  at(ring, 0, top + 0.02, 0, g);

  // 4 vagas com carregador, uma por drone
  const pads = [];
  const padMat = new THREE.MeshStandardMaterial({ map: padTexture('hub'), roughness: 0.45 });
  // vagas em volta da casinha de controle (a 5ª fica na frente, no centro)
  const slots = [[-4.6, 3.4], [0, 6.5], [4.6, 3.4], [-4.6, -3.0], [4.6, -3.0], [0, -6.2]];
  fleet.forEach((spec, i) => {
    const [x, z] = slots[i];
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.75, 0.1, 36), [white, padMat, white]);
    at(pad, x, top + 0.05, z, g).receiveShadow = true;
    const charge = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.07, 8, 48), new THREE.MeshStandardMaterial({
      color: spec.color, emissive: spec.color, emissiveIntensity: 1, roughness: 0.4
    }));
    charge.rotation.x = -Math.PI / 2;
    at(charge, x, top + 0.1, z, g);
    // totem do carregador com o nome do drone
    const post = new THREE.Group();
    at(shadow(rbox(0.5, 1.4, 0.35, 0.1, white)), 0, 0.7, 0, post);
    at(rbox(0.36, 0.5, 0.05, 0.05, glow(spec.color, 0.8)), 0, 1.0, 0.18, post);
    post.position.set(x + (x > 0 ? 2.25 : -2.25), top, z);
    post.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(post);
    pads.push({ local: new THREE.Vector3(x, top + 0.1, z), charge });
  });

  // casinha de controle no centro
  const ctrl = new THREE.Group();
  at(shadow(rbox(3.6, 2.8, 2.6, 0.4, white)), 0, 1.4, 0, ctrl);
  at(rbox(3.0, 1.1, 0.1, 0.1, paint(0x9fd8ff, { roughness: 0.1, metalness: 0.2 })), 0, 1.7, 1.3, ctrl);
  at(rbox(3.0, 1.1, 0.1, 0.1, paint(0x9fd8ff, { roughness: 0.1, metalness: 0.2 })), 0, 1.7, -1.3, ctrl);
  at(rbox(3.9, 0.3, 2.9, 0.12, blue), 0, 2.95, 0, ctrl);
  at(cyl(0.05, 0.05, 2.6, 6, DARK), 1.2, 4.3, -0.6, ctrl);
  const beacon = sphere(0.16, glow(0xff4d4d, 2), 10, 8);
  at(beacon, 1.2, 5.65, -0.6, ctrl);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), white);
  dish.rotation.x = 0.9;
  at(dish, -0.9, 3.4, 0, ctrl);
  // placa da central (dos dois lados)
  for (const s of [1, -1]) {
    const tex = signTexture('Central AeroFood', '#1f9bf0', '#ffffff', 'Praça do Arsenal');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15 }));
    sign.position.set(0, 3.75, s * 0.05);
    sign.rotation.y = s > 0 ? 0 : Math.PI;
    ctrl.add(sign);
  }
  at(box(4.2, 1.05, 0.08, white), 0, 3.75, 0, ctrl);
  ctrl.position.set(0, top, 0.2);
  g.add(ctrl);

  // faixa de luz sobre a plataforma
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 14, 40, 1, true), new THREE.MeshBasicMaterial({
    color: 0x9fd8ff, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false
  }));
  beam.position.y = 7.5;
  g.add(beam);

  return { group: g, pads, beacon, ring, beam, top };
}
