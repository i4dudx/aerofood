import * as THREE from 'three';
import { canvasTex, clamp } from './lib.js';

/* ==================================================================
 * Ciclo de dia e noite em tempo real, no horário de Brasília.
 * A posição do sol e da lua é calculada de verdade para o Recife
 * (lat -8,05°, lon -34,88°) a partir do relógio, então o nascer e o
 * pôr do sol acompanham as estações do ano.
 *   dia → sol forte · fim de tarde → pôr do sol laranja
 *   anoitecer → céu roxo · noite → lua, estrelas, janelas e postes acesos
 * ================================================================== */

const LAT = -8.05, LON = -34.88;
const RAD = Math.PI / 180;

// posição aproximada do sol (algoritmo do Almanaque, precisão ~0,5°)
export function sunPosition(date) {
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  return { ...horizontal(n, ra, dec), lambda };
}

// posição aproximada da lua (termos principais) e fase
export function moonPosition(date, sunLambda) {
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const Lm = (218.316 + 13.176396 * n) * RAD;
  const M = (134.963 + 13.064993 * n) * RAD;
  const F = (93.272 + 13.22935 * n) * RAD;
  const lon = Lm + 6.289 * RAD * Math.sin(M);
  const lat = 5.128 * RAD * Math.sin(F);
  const eps = 23.439 * RAD;
  const ra = Math.atan2(Math.sin(lon) * Math.cos(eps) - Math.tan(lat) * Math.sin(eps), Math.cos(lon));
  const dec = Math.asin(Math.sin(lat) * Math.cos(eps) + Math.cos(lat) * Math.sin(eps) * Math.sin(lon));
  // fase: 0 = nova, 0,5 = cheia
  const elong = ((lon - sunLambda) / (2 * Math.PI)) % 1;
  return { ...horizontal(n, ra, dec), phase: (elong + 1) % 1 };
}

function horizontal(n, ra, dec) {
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = (gmst * 15 + LON) * RAD - ra;
  const la = LAT * RAD;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return { el, az: (az + Math.PI * 2) % (Math.PI * 2) };
}

// na cena: norte = -z, leste = +x (o mar fica a leste, como no Recife)
export function dirFrom(az, el, out = new THREE.Vector3()) {
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

/* ------------------------------------------------ paleta por altura do sol */
const C = (h) => new THREE.Color(h);
// chave = elevação do sol em graus
const KEYS = [
  { e: -18, top: C(0x070d22), mid: C(0x0f1a3a), hor: C(0x1b2a52), fog: C(0x16223f), hemiS: C(0x4a5f96), hemiG: C(0x1a1f30), hemi: 0.55, key: C(0xa9c4ff), keyI: 0.55, fill: 0.12, sunCol: C(0xffffff), water: C(0x123e5c), cloud: C(0x2b3656), exp: 1.0 },
  { e: -7, top: C(0x13204a), mid: C(0x3a3f7a), hor: C(0xb06a86), fog: C(0x4b4a78), hemiS: C(0x6f74b0), hemiG: C(0x2a2433), hemi: 0.5, key: C(0xb6b8ff), keyI: 0.45, fill: 0.2, sunCol: C(0xff8a5c), water: C(0x29507a), cloud: C(0x8c6f9a), exp: 1.0 },
  { e: -1, top: C(0x2c4f96), mid: C(0xc47a8a), hor: C(0xff8c55), fog: C(0xd98a78), hemiS: C(0xc7a6c4), hemiG: C(0x5a4636), hemi: 0.6, key: C(0xff9a5c), keyI: 1.4, fill: 0.35, sunCol: C(0xff7a3a), water: C(0x3f7fa0), cloud: C(0xffa98a), exp: 1.0 },
  { e: 6, top: C(0x3c74c4), mid: C(0xf0b07a), hor: C(0xffb36b), fog: C(0xf3c9a0), hemiS: C(0xe6cdb8), hemiG: C(0x9c8466), hemi: 0.72, key: C(0xffb877), keyI: 2.5, fill: 0.7, sunCol: C(0xffb066), water: C(0x2fa3bd), cloud: C(0xffd6b5), exp: 1.0 },
  { e: 18, top: C(0x3088e2), mid: C(0x8ccbff), hor: C(0xffe9c8), fog: C(0xe2efff), hemiS: C(0xd3e8ff), hemiG: C(0xc4b496), hemi: 0.85, key: C(0xffe6c2), keyI: 3.2, fill: 1.0, sunCol: C(0xffe0b0), water: C(0x2bb3c9), cloud: C(0xfff6ec), exp: 1.0 },
  { e: 35, top: C(0x2f8ee8), mid: C(0x8fd0ff), hor: C(0xe9f7ff), fog: C(0xcfeeff), hemiS: C(0xcfe6ff), hemiG: C(0xc9b99a), hemi: 0.9, key: C(0xfff0d4), keyI: 3.4, fill: 1.15, sunCol: C(0xfff3dc), water: C(0x2bb3c9), cloud: C(0xffffff), exp: 1.0 }
];
function sample(e) {
  if (e <= KEYS[0].e) return KEYS[0];
  if (e >= KEYS[KEYS.length - 1].e) return KEYS[KEYS.length - 1];
  let i = 0;
  while (KEYS[i + 1].e < e) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = (e - a.e) / (b.e - a.e);
  const out = {};
  for (const k of Object.keys(a)) {
    out[k] = a[k].isColor ? a[k].clone().lerp(b[k], t) : a[k] + (b[k] - a[k]) * t;
  }
  return out;
}

/* ------------------------------------------------------------ céu */
const skyVert = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const skyFrag = `
uniform vec3 top; uniform vec3 mid; uniform vec3 hor;
uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunUp;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, top, smoothstep(0.22, 0.85, h));
  col = mix(col, hor * 0.75, smoothstep(0.0, -0.15, h));
  float s = max(dot(d, sunDir), 0.0);
  col += sunCol * (pow(s, 6.0) * 0.35 + pow(s, 64.0) * 0.6) * sunUp;
  col += sunCol * smoothstep(0.9993, 0.9997, s) * 6.0 * step(0.0, sunDir.y + 0.02);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function moonTexture(phase) {
  return canvasTex(256, 256, (g) => {
    const cx = 128, cy = 128, r = 100;
    const glow = g.createRadialGradient(cx, cy, r * 0.8, cx, cy, 128);
    glow.addColorStop(0, 'rgba(220,230,255,0.35)');
    glow.addColorStop(1, 'rgba(220,230,255,0)');
    g.fillStyle = glow; g.fillRect(0, 0, 256, 256);
    // disco claro + "sombra" deslocada conforme a fase
    const f = (1 - Math.cos(phase * Math.PI * 2)) / 2; // fração iluminada
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#f4f1e6';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(16,24,52,0.9)';
    const side = phase < 0.5 ? 1 : -1; // hemisfério sul: crescente ilumina pela esquerda
    g.beginPath(); g.arc(cx + side * f * 2 * r, cy, r * 1.02, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(170,165,150,0.35)';
    for (const [x, y, rr] of [[100, 95, 16], [150, 140, 12], [118, 160, 9], [160, 92, 8]]) { g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill(); }
    g.restore();
  });
}

export function createSky({ scene, sun, fill, hemi, cloudMat, water, shinyMats, nightMats, renderer }) {
  const uniforms = {
    top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, sunUp: { value: 1 }
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 24),
    new THREE.ShaderMaterial({ uniforms, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false })
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // estrelas
  const starGeo = new THREE.BufferGeometry();
  const pts = [];
  for (let i = 0; i < 1400; i++) {
    const u = Math.random(), v = Math.random() * 0.95 + 0.05;
    const th = u * Math.PI * 2, y = v;
    const r = Math.sqrt(1 - y * y);
    pts.push(Math.cos(th) * r * 820, y * 820, Math.sin(th) * r * 820);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  // lua
  let moonPhaseDrawn = -1;
  const moonMat = new THREE.SpriteMaterial({ transparent: true, fog: false, depthWrite: false });
  const moon = new THREE.Sprite(moonMat);
  moon.scale.set(95, 95, 1);
  scene.add(moon);

  const state = { el: 0, night: 0, sunDir: new THREE.Vector3(), lightDir: new THREE.Vector3(), label: '' };
  const tmp = new THREE.Vector3();

  function update(date, camera) {
    const s = sunPosition(date);
    // fase da lua é a real do dia; o caminho no céu é o de uma lua "cheia"
    // (nasce no leste quando o sol se põe e se põe no oeste ao amanhecer),
    // para a cidade sempre ter lua à noite
    const real = moonPosition(date, s.lambda);
    const m = { az: (s.az + Math.PI) % (Math.PI * 2), el: Math.min(-s.el, 20 * RAD), phase: real.phase };
    const e = s.el / RAD;
    const p = sample(e);
    state.el = e;
    state.night = clamp((3 - e) / 11, 0, 1);       // 0 de dia → 1 à noite
    dirFrom(s.az, s.el, state.sunDir);

    uniforms.top.value.copy(p.top); uniforms.mid.value.copy(p.mid); uniforms.hor.value.copy(p.hor);
    uniforms.sunDir.value.copy(state.sunDir);
    uniforms.sunCol.value.copy(p.sunCol);
    uniforms.sunUp.value = clamp((e + 6) / 8, 0, 1);
    if (scene.fog) scene.fog.color.copy(p.fog);
    hemi.color.copy(p.hemiS); hemi.groundColor.copy(p.hemiG); hemi.intensity = p.hemi;
    fill.intensity = p.fill;

    // luz principal: sol de dia; lua (ou luz noturna) à noite
    const moonUp = m.el > 4 * RAD;
    if (e > -2) {
      dirFrom(s.az, Math.max(s.el, 9 * RAD), state.lightDir); // sol muito baixo: sombras longas, mas não infinitas
    } else if (moonUp) {
      dirFrom(m.az, Math.max(m.el, 15 * RAD), state.lightDir);
    } else {
      dirFrom(200 * RAD, 55 * RAD, state.lightDir);
    }
    sun.color.copy(p.key);
    let keyI = p.keyI;
    if (e <= -2) keyI *= moonUp ? 0.6 + 0.8 * (1 - Math.abs(m.phase - 0.5) * 2) : 0.55;
    sun.intensity = keyI;

    // lua no céu
    dirFrom(m.az, m.el, tmp);
    moon.visible = m.el > -3 * RAD;
    moon.position.copy(camera.position).addScaledVector(tmp, 780);
    moonMat.opacity = clamp(0.35 + state.night * 0.75, 0, 1);
    const ph = Math.round(m.phase * 40) / 40;
    if (ph !== moonPhaseDrawn) { moonMat.map?.dispose(); moonMat.map = moonTexture(ph); moonMat.needsUpdate = true; moonPhaseDrawn = ph; }
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    starMat.opacity = clamp((state.night - 0.45) * 1.8, 0, 0.95);

    // nuvens, água, reflexos
    cloudMat.color.copy(p.cloud);
    cloudMat.emissive.copy(p.cloud);
    cloudMat.emissiveIntensity = 0.35 - state.night * 0.2;
    water.color.copy(p.water);
    water.emissive.copy(p.water).multiplyScalar(0.35);
    for (const mat of shinyMats) mat.envMapIntensity = (mat.userData.envBase ?? 1) * (1 - state.night * 0.85);

    // luzes da cidade acendem no fim da tarde
    const lamps = clamp((4 - e) / 8, 0, 1);
    nightMats.glassLit.emissiveIntensity = lamps * 1.7;
    for (const l of nightMats.lamps) l.emissiveIntensity = 0.35 + lamps * 2.8;
    for (const t of nightMats.towers) t.emissiveIntensity = lamps * 1.3;
    nightMats.pools.opacity = lamps * 0.55;
    renderer.toneMappingExposure = p.exp;

    state.label = e > 12 ? 'dia' : e > -1 ? 'pôr do sol' : e > -8 ? 'anoitecer' : 'noite';
    if (e > -1 && s.az < Math.PI) state.label = e > 12 ? 'dia' : 'amanhecer';
    return state;
  }

  return { update, state };
}

// nascer e pôr do sol do dia (em Brasília), achados por varredura de minuto em minuto
export function sunTimes(dayStartUtcMs) {
  let rise = null, set = null, prev = null;
  for (let m = 0; m <= 24 * 60; m += 2) {
    const d = new Date(dayStartUtcMs + m * 60000);
    const up = sunPosition(d).el > -0.833 * RAD;
    if (prev !== null && up && !prev && rise === null) rise = m;
    if (prev !== null && !up && prev) set = m;
    prev = up;
  }
  return { rise, set }; // minutos desde 00:00 de Brasília
}
