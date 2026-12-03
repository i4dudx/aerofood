import * as THREE from 'three';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from '../vendor/addons/environments/RoomEnvironment.js';
import { clamp, bakeStatic, paint, mrnd, canvasTex } from './lib.js';
import { buildCity } from './city.js';
import { makeHub } from './drones.js';
import { createSim, brasiliaTime } from './sim.js';
import { createSky, sunTimes } from './sky.js';
import { FLEET, RESTAURANTS } from './data.js';

/* ==================================================================
 * AeroFood · simulação 3D do agente de entregas por drones
 * Recife Antigo / Centro do Recife, visual de jogo de simulação.
 * ================================================================== */

const stage = document.querySelector('.stage');
const canvas = document.getElementById('scene');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  const note = document.createElement('div');
  note.className = 'gl-error';
  note.textContent = 'Esta simulação precisa de WebGL. Ative a aceleração de hardware ou use um navegador atualizado.';
  stage.appendChild(note);
}

// tela de carregamento: mostra o progresso enquanto a cidade é montada
const splash = document.querySelector('[data-splash]');
const setStatus = (t, pct) => {
  if (!splash) return;
  splash.querySelector('[data-splash-text]').textContent = t;
  if (pct != null) splash.querySelector('[data-splash-bar]').style.width = `${pct}%`;
};
// dentro de molduras (iframe) o requestAnimationFrame pode ficar pausado: usa um prazo máximo
const nextFrame = () => new Promise((r) => {
  let done = false;
  const go = () => { if (!done) { done = true; r(); } };
  requestAnimationFrame(() => setTimeout(go, 0));
  setTimeout(go, 60);
});
window.AeroFoodStarted = true;

if (renderer) {
  start().catch((err) => {
    console.error(err);
    setStatus(`Não foi possível abrir a simulação (${err?.message ?? err}). Recarregue a página.`, 100);
  });
} else {
  // sem WebGL (aceleração desligada, moldura sem permissão de GPU, navegador antigo)
  setStatus('Este navegador não conseguiu ativar o 3D (WebGL). Ative a aceleração por hardware ou abra em outra aba/navegador.', 100);
}

async function start() {
  // qualidade: 'alta' (padrão), 'leve' (?low ou máquina lenta, detectado sozinho)
  let quality = params.has('low') ? 'leve' : 'alta';
  const maxDpr = () => (quality === 'alta' ? 1.5 : 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr()));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  /* ------------------------------------------------------ scene */
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfeeff, 190, 520);

  // ambiente suave de estúdio: brilho acetinado nas superfícies
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.15, 1600);

  /* ----------------------------------------------------- lights */
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0xc9b99a, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d4, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'alta' ? 2048 : 1024, quality === 'alta' ? 2048 : 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 3;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 420;
  scene.add(sun, sun.target);
  const SUN_OFFSET = new THREE.Vector3(-75, 125, 62); // recalculado a cada quadro pelo céu
  // luz de preenchimento (sem sombra) do outro lado: fachadas nunca ficam "apagadas"
  const fill = new THREE.DirectionalLight(0xdcecff, 1.15);
  fill.position.set(90, 55, 70);
  scene.add(fill);

  // nuvens fofas (bolinhas brancas agrupadas)
  const clouds = [];
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.35, fog: false });
  const cloudGeo = new THREE.IcosahedronGeometry(1, 2);
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Group();
    const n = 5 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      const r = mrnd(5, 10);
      m.scale.set(r * 1.2, r * 0.8, r);
      m.position.set((k - n / 2) * mrnd(5, 8), mrnd(-1, 3), mrnd(-4, 4));
      c.add(m);
    }
    c.position.set(mrnd(-500, 500), mrnd(85, 140), mrnd(-500, 300));
    scene.add(c);
    clouds.push({ c, speed: mrnd(1.5, 4) });
  }

  /* ------------------------------------------------------- city */
  setStatus('Montando o Recife Antigo…', 25);
  await nextFrame();
  const t0 = performance.now();
  const city = buildCity({ renderer });
  setStatus('Organizando ruas e casarões…', 50);
  await nextFrame();
  const baked = bakeStatic(city.root);
  scene.add(baked);
  scene.add(city.live);
  console.info(`[AeroFood] cidade montada em ${Math.round(performance.now() - t0)} ms · ${baked.children.length} malhas`);

  // reflexo do céu só onde brilha: vidro, água, metal
  const shiny = (m) => m && m.isMeshStandardMaterial && (m.metalness > 0.05 || m.roughness < 0.2);
  const shinyMats = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) if (shiny(m)) { m.envMap = envTex; m.userData.envBase = m.envMapIntensity ?? 1; m.needsUpdate = true; shinyMats.add(m); }
  });

  /* ---------------------------------- céu e ciclo de dia/noite (Brasília) */
  const skyCtl = createSky({ scene, sun, fill, hemi, cloudMat, water: city.water.material, shinyMats: [...shinyMats], nightMats: city.NIGHT, renderer });
  // hora em vigor: ao vivo (Brasília) ou prévia escolhida na barra / ?hora=19:30
  const BR_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
  const BR_TIME = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  let preview = null;
  function setPreview(hhmm) {
    if (!hhmm) { preview = null; return; }
    const [h, m] = hhmm.split(':').map(Number);
    const [y, mo, d] = BR_DATE.format(new Date()).split('-').map(Number);
    preview = { base: new Date(Date.UTC(y, mo - 1, d, h + 3, m || 0)), at: performance.now() };
  }
  const worldDate = () => (preview ? new Date(preview.base.getTime() + (performance.now() - preview.at)) : new Date());
  if (params.get('hora')) setPreview(params.get('hora'));

  const hub = makeHub(FLEET);
  hub.group.position.copy(city.HUB_POS);
  scene.add(hub.group);
  hub.group.traverse((o) => { if (o.isMesh && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });

  /* -------------------------------------------------------- HUD */
  const $ = (s) => document.querySelector(s);
  const el = {
    delivered: $('[data-stat="delivered"]'), flying: $('[data-stat="flying"]'), fleetSize: $('[data-fleet-size]'), queue: $('[data-stat="queue"]'),
    avg: $('[data-stat="avg"]'), km: $('[data-stat="km"]'), clock: $('[data-clock]'), clockBox: $('.bar__clock'), period: $('[data-period]'),
    fleet: $('[data-fleet]'), orders: $('[data-orders]'), log: $('[data-log]'), labels: $('[data-labels]'),
    pop: $('[data-order-pop]'), rest: $('[data-rest]'), restAddr: $('[data-rest-addr]'), size: $('[data-size]')
  };
  let showRoutes = true;
  let dirty = true;

  setStatus('Chamando moradores e drones…', 65);
  await nextFrame();
  const sim = createSim({
    scene, city, hub, fleet: FLEET,
    hooks: {
      log: addLog,
      changed: () => { dirty = true; },
      showRoutes: () => showRoutes
    }
  });

  function addLog({ time, text, tone, who }) {
    const empty = el.log.querySelector('.empty');
    if (empty) empty.remove();
    const li = document.createElement('li');
    li.dataset.tone = tone;
    const t = document.createElement('time');
    t.textContent = time;
    li.append(t);
    if (who) {
      const w = document.createElement('b');
      w.className = 'who';
      w.style.background = who.css;
      w.textContent = who.id;
      li.append(w);
    }
    const s = document.createElement('span');
    s.textContent = text;
    li.append(s);
    el.log.prepend(li);
    while (el.log.children.length > 7) el.log.lastElementChild.remove();
  }

  // cartões da frota
  const fleetCards = sim.drones.map((d) => {
    const li = document.createElement('li');
    li.className = 'drone';
    li.tabIndex = 0;
    li.innerHTML = `
      <span class="drone__icon" style="background:${d.spec.css}">${d.heavy ? '4,5' : '2,5'}</span>
      <span class="drone__name">${d.spec.id}<small>${d.heavy ? 'pesado · guincho' : 'leve'} · ${d.spec.capacity.toString().replace('.', ',')} kg</small></span>
      <span class="drone__batt"><span class="batt"><i></i></span><em>100%</em></span>
      <span class="drone__status">Na central</span>`;
    li.addEventListener('click', () => setFollow(cam.follow === d ? null : d));
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFollow(cam.follow === d ? null : d); } });
    el.fleet.append(li);
    return { li, d, bar: li.querySelector('.batt'), fill: li.querySelector('.batt i'), pct: li.querySelector('em'), status: li.querySelector('.drone__status') };
  });

  function updateHud() {
    const s = sim.stats;
    el.delivered.textContent = s.delivered;
    el.flying.textContent = sim.drones.filter((d) => d.state === 'busy').length;
    el.fleetSize.textContent = `/${FLEET.length}`;
    el.queue.textContent = sim.orders.filter((o) => !o.drone && o.status !== 'entregue').length;
    el.avg.textContent = s.delivered ? sim.fmtDuration(s.totalSec / s.delivered) : '–';
    el.km.textContent = s.km.toFixed(1).replace('.', ',');
    el.clock.textContent = BR_TIME.format(worldDate());
    el.clockBox.classList.toggle('is-night', skyCtl.state.night > 0.6);
    el.clockBox.title = `Horário de Brasília · ${skyCtl.state.label}${preview ? ' (prévia)' : ''}`;
    el.period.textContent = preview ? `prévia · ${skyCtl.state.label}` : `Brasília · ${skyCtl.state.label}`;
    for (const c of fleetCards) {
      const b = Math.round(c.d.battery);
      c.fill.style.width = `${b}%`;
      c.pct.textContent = `${b}%`;
      c.bar.classList.toggle('low', b < 30);
      if (c.status.textContent !== c.d.status) c.status.textContent = c.d.status;
      c.li.classList.toggle('following', cam.follow === c.d);
    }
    if (dirty) {
      dirty = false;
      el.orders.textContent = '';
      const list = sim.orders.slice(-7).reverse();
      if (!list.length) el.orders.innerHTML = '<li class="empty">Nenhum pedido ainda…</li>';
      for (const o of list) {
        const li = document.createElement('li');
        li.className = 'order';
        const st = o.status;
        const droneTxt = o.drone ? ` · ${o.drone.spec.id}` : (st !== 'entregue' ? ' · na fila' : '');
        li.innerHTML = `<div class="order__top"><b>${o.code} · ${o.client}</b><span class="chip chip--${st.replace(' ', '-')}">${st}</span></div>
          <div class="order__route">${o.rest.info.name} → ${o.home.label}</div>
          <div class="order__route">${o.size} · ${sim.kgText(o.kg)}${droneTxt}</div>`;
        el.orders.append(li);
      }
    }
  }

  // rótulos flutuantes sobre restaurantes e central
  const tags = [];
  for (const r of sim.restaurants) {
    const t = document.createElement('button');
    t.type = 'button';
    t.className = 'tag';
    t.innerHTML = `<i style="background:${r.info.color}">🍴</i>${r.info.name}`;
    t.title = `${r.info.name} · ${r.info.address}\nClique para ir até lá`;
    t.addEventListener('click', () => goToPlace(places.find((p) => p.lot === r)));
    el.labels.append(t);
    const top = new THREE.Vector3(r.x, r.floors * 3 + 4.6, r.z).add(new THREE.Vector3(r.nx, 0, r.nz).multiplyScalar(-r.depth * 0.3));
    tags.push({ el: t, pos: top });
  }
  {
    const t = document.createElement('button');
    t.type = 'button';
    t.className = 'tag tag--hub';
    t.innerHTML = '<i>H</i>Central AeroFood <small>Praça do Arsenal</small>';
    t.addEventListener('click', () => goToPlace(hubPlace));
    el.labels.append(t);
    tags.push({ el: t, pos: city.HUB_POS.clone().add(new THREE.Vector3(0, 10.5, 0)) });
  }
  const projV = new THREE.Vector3();
  function updateTags() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const tg of tags) {
      projV.copy(tg.pos).project(camera);
      const dist = camera.position.distanceTo(tg.pos);
      const vis = projV.z < 1 && Math.abs(projV.x) < 1.1 && Math.abs(projV.y) < 1.1 && dist < 320;
      tg.el.style.display = vis ? '' : 'none';
      if (!vis) continue;
      const ui = parseFloat(stage.style.getPropertyValue('--ui')) || 1;
      const sc = clamp(110 / dist, 0.62, 1.05) * ui;
      const x = (projV.x * 0.5 + 0.5) * w;
      const y = (-projV.y * 0.5 + 0.5) * h;
      tg.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(${sc.toFixed(3)})`;
      tg.el.style.zIndex = String(1000 - Math.round(dist));
    }
  }

  // novo pedido
  for (const r of RESTAURANTS) {
    const o = document.createElement('option');
    o.value = r.key;
    o.textContent = r.name;
    el.rest.append(o);
  }
  const syncAddr = () => {
    const r = RESTAURANTS.find((x) => x.key === el.rest.value);
    el.restAddr.textContent = r ? `${r.kind} · ${r.address}` : '';
  };
  el.rest.addEventListener('change', syncAddr);
  function openOrder(key) {
    if (key) el.rest.value = key;
    syncAddr();
    el.pop.hidden = false;
    el.rest.focus();
  }
  $('[data-open-order]').addEventListener('click', () => (el.pop.hidden ? openOrder() : (el.pop.hidden = true)));
  $('[data-close-order]').addEventListener('click', () => { el.pop.hidden = true; });
  $('[data-send-order]').addEventListener('click', () => {
    const rest = sim.restaurants.find((r) => r.info.key === el.rest.value);
    const v = el.size.value;
    const kg = v === 'auto' ? undefined : parseFloat(v) + mrnd(-0.2, 0.2);
    const o = sim.placeOrder({ rest, kg });
    el.pop.hidden = true;
    if (o) setFollow(null);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') el.pop.hidden = true; });

  // velocidade, auto, rotas
  const speedBtns = [...document.querySelectorAll('[data-speed]')];
  function setSpeed(v) {
    sim.speed = v;
    speedBtns.forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === v));
  }
  speedBtns.forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));
  const timeSel = $('[data-time]');
  {
    // opções de prévia ajustadas ao nascer/pôr do sol de hoje no Recife
    const [y, mo, d] = BR_DATE.format(new Date()).split('-').map(Number);
    const { rise, set } = sunTimes(Date.UTC(y, mo - 1, d, 3, 0));
    const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
    const opts = [['Amanhecer', rise + 15], ['Manhã', 9 * 60], ['Meio-dia', 12 * 60 + 30], ['Fim de tarde', set - 70], ['Pôr do sol', set - 12], ['Anoitecer', set + 25], ['Noite', 21 * 60]];
    timeSel.querySelectorAll('option:not([value=""])').forEach((o) => o.remove());
    for (const [label, m] of opts) {
      const o = document.createElement('option');
      o.value = hm(m);
      o.textContent = `${label} · ${hm(m)}`;
      timeSel.append(o);
    }
    console.info(`[AeroFood] Recife hoje: nascer ${hm(rise)} · pôr do sol ${hm(set)}`);
  }
  if (params.get('hora')) { const o = document.createElement('option'); o.value = params.get('hora'); o.textContent = `Prévia ${params.get('hora')}`; timeSel.append(o); timeSel.value = o.value; }
  timeSel.addEventListener('change', () => { setPreview(timeSel.value); timeSel.blur(); });
  $('[data-auto]').addEventListener('change', (e) => { sim.auto = e.target.checked; });
  $('[data-routes]').addEventListener('change', (e) => { showRoutes = e.target.checked; });

  /* ------------------------------------- HUD que se adapta à tela */
  const hudEl = $('[data-hud]');
  function fitHud() {
    const w = stage.clientWidth || innerWidth, h = stage.clientHeight || innerHeight;
    // referência: layout pensado para ~1440×900; no celular usa o layout próprio
    const ui = w < 760 ? 1 : clamp(Math.min(w / 1440, h / 860), 0.62, 1);
    stage.style.setProperty('--ui', ui.toFixed(3));
  }
  addEventListener('resize', fitHud);
  fitHud();

  // painéis recolhíveis; lembra a escolha (e recolhe "Pedidos" em telas baixas)
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } } };
  for (const panel of document.querySelectorAll('.orders, .log, .fleet')) {
    panel.dataset.collapsible = '';
    const key = 'aerofood:fechado:' + panel.className.split(' ')[1];
    const saved = store.get(key);
    if (saved === '1') panel.classList.add('collapsed');
    const h = panel.querySelector('h2');
    h.tabIndex = 0;
    h.setAttribute('role', 'button');
    const toggle = () => { panel.classList.toggle('collapsed'); store.set(key, panel.classList.contains('collapsed') ? '1' : '0'); };
    h.addEventListener('click', (e) => { if (e.target.closest('button')) return; toggle(); });
    h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  }
  // esconder todos os painéis (tecla H)
  const hudBtn = $('[data-toggle-hud]');
  function toggleHud() {
    const bare = hudEl.classList.toggle('bare');
    hudBtn.setAttribute('aria-pressed', String(bare));
    el.labels.style.display = bare ? 'none' : '';
  }
  hudBtn.addEventListener('click', toggleHud);
  addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'h' && !e.target.closest('select, input')) toggleHud(); });

  /* ----------------------------------------------------- camera */
  // Navegação estilo jogo de cidade:
  //   arrastar (esquerdo) = "agarra" o chão e move · direito/Ctrl = gira e inclina
  //   roda = zoom em direção ao cursor (chega até o nível da rua)
  //   clique = vai até o local · duplo clique = aproxima · clique no drone = segue
  const MIN_R = 5, MAX_R = 320;
  const cam = {
    target: new THREE.Vector3(-6, 0, -50),
    goal: new THREE.Vector3(-6, 0, -50),
    radius: 118, radiusGoal: 118,
    theta: 0.62, thetaGoal: 0.62,
    phi: 0.98, phiGoal: 0.98,
    follow: null
  };
  const PRESETS = {
    overview: { t: [-14, 0, -20], r: 175, th: 0.62, ph: 0.95 },
    hub: { t: [0, 1, -86], r: 42, th: 0.5, ph: 1.05 },
    street: { t: [0, 1.5, -20], r: 26, th: 0.15, ph: 1.28 }
  };
  const nearAngle = (goal, ref) => {
    while (goal - ref > Math.PI) goal -= Math.PI * 2;
    while (goal - ref < -Math.PI) goal += Math.PI * 2;
    return goal;
  };
  function flyTo(point, opts = {}) {
    cam.follow = null;
    cam.goal.set(point.x, opts.y ?? 0, point.z);
    if (opts.r != null) cam.radiusGoal = clamp(opts.r, MIN_R, MAX_R);
    if (opts.th != null) cam.thetaGoal = nearAngle(opts.th, cam.thetaGoal);
    if (opts.ph != null) cam.phiGoal = opts.ph;
    clampGoal();
  }
  function goCam(name) {
    const p = PRESETS[name];
    flyTo(new THREE.Vector3(p.t[0], 0, p.t[2]), { y: p.t[1], r: p.r, th: p.th, ph: p.ph });
  }
  function setFollow(d) {
    cam.follow = d;
    if (d) { cam.radiusGoal = Math.min(cam.radiusGoal, 34); cam.phiGoal = clamp(cam.phiGoal, 0.8, 1.12); }
  }
  document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => goCam(b.dataset.cam)));

  const B = city.bounds;
  function clampGoal() {
    cam.goal.x = clamp(cam.goal.x, B.minX, B.maxX);
    cam.goal.z = clamp(cam.goal.z, B.minZ, B.maxZ);
  }
  function pan(dx, dz) {
    const s = Math.sin(cam.theta), c = Math.cos(cam.theta);
    cam.goal.x += c * dx + s * dz;
    cam.goal.z += -s * dx + c * dz;
    clampGoal();
    cam.follow = null;
  }

  // posiciona a câmera a partir do alvo (usado no loop e durante o arrasto)
  function placeCamera() {
    const sp = Math.sin(cam.phi);
    camera.position.set(
      cam.target.x + cam.radius * sp * Math.sin(cam.theta),
      cam.target.y + cam.radius * Math.cos(cam.phi),
      cam.target.z + cam.radius * sp * Math.cos(cam.theta)
    );
    if (camera.position.y < 0.8) camera.position.y = 0.8;
    camera.lookAt(cam.target);
    camera.updateMatrixWorld();
  }

  /* --------------------------- picking: chão, prédios, drones */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function rayFrom(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray;
  }
  function groundAt(x, y, out = new THREE.Vector3()) {
    const ray = rayFrom(x, y);
    const hit = ray.intersectPlane(groundPlane, out);
    if (!hit) return null;
    // ponto muito longe (quase horizonte): limita
    if (hit.distanceTo(camera.position) > 900) return null;
    return hit;
  }

  // "lugares" clicáveis: cada lote vira uma caixa + marcos especiais
  const places = [];
  for (const l of city.lots) {
    const H = 3.6 + (l.floors - 1) * 3 + 2.2;
    const cx = l.x - l.nx * l.depth / 2, cz = l.z - l.nz * l.depth / 2;
    const hx = Math.abs(l.nx) > 0.5 ? l.depth / 2 : l.width / 2;
    const hz = Math.abs(l.nx) > 0.5 ? l.width / 2 : l.depth / 2;
    places.push({
      lot: l,
      box: new THREE.Box3(new THREE.Vector3(cx - hx, 0, cz - hz), new THREE.Vector3(cx + hx, H, cz + hz)),
      front: new THREE.Vector3(l.x + l.nx * 2, 0, l.z + l.nz * 2),
      theta: l.angle,
      name: l.kind === 'restaurant' ? l.info.name : l.kind === 'home' ? `${l.street}, ${l.number}` : (l.sign ?? null),
      kind: l.kind
    });
  }
  const LANDMARKS = [
    { name: 'Torre Malakoff', kind: 'landmark', sub: 'Praça do Arsenal · Recife Antigo', box: [[39, 0, -101], [49, 25, -87]], front: [33, -94], theta: -Math.PI / 2 },
    { name: 'Paço do Frevo', kind: 'landmark', sub: 'Praça do Arsenal · Recife Antigo', box: [[-49, 0, -100], [-37, 14, -78]], front: [-31, -89], theta: Math.PI / 2 },
    { name: 'Pátio de São Pedro', kind: 'landmark', sub: 'São José · igreja de São Pedro dos Clérigos', box: [[-118, 0, 46], [-102, 23, 62]], front: [-95, 54], theta: Math.PI / 2 }
  ];
  for (const m of LANDMARKS) {
    places.push({
      box: new THREE.Box3(new THREE.Vector3(...m.box[0]), new THREE.Vector3(...m.box[1])),
      front: new THREE.Vector3(m.front[0], 0, m.front[1]), theta: m.theta, name: m.name, sub: m.sub, kind: m.kind
    });
  }
  const hubPlace = {
    box: new THREE.Box3(new THREE.Vector3(-9.5, 0, -95.5), new THREE.Vector3(9.5, 6, -76.5)),
    front: city.HUB_POS.clone(), theta: 0.5, name: 'Central AeroFood', sub: `Praça do Arsenal · base dos ${FLEET.length} drones`, kind: 'hub'
  };
  places.push(hubPlace);

  const tmpV = new THREE.Vector3();
  function pickAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    // 1) drones (tolerância em pixels: são pequenos)
    let best = null, bestD = 34;
    for (const d of sim.drones) {
      tmpV.copy(d.group.position).project(camera);
      if (tmpV.z > 1) continue;
      const px = (tmpV.x * 0.5 + 0.5) * rect.width + rect.left;
      const py = (-tmpV.y * 0.5 + 0.5) * rect.height + rect.top;
      const dd = Math.hypot(px - x, py - y);
      if (dd < bestD) { bestD = dd; best = d; }
    }
    if (best) return { drone: best };
    // 2) prédios / marcos (o mais perto ao longo do raio)
    const ray = rayFrom(x, y).clone();
    let hitPlace = null, hitDist = Infinity;
    for (const p of places) {
      const h = ray.intersectBox(p.box, tmpV);
      if (h) { const dd = h.distanceTo(ray.origin); if (dd < hitDist) { hitDist = dd; hitPlace = p; } }
    }
    const g = groundAt(x, y);
    const gDist = g ? g.distanceTo(ray.origin) : Infinity;
    if (hitPlace && hitDist < gDist + 0.5) return { place: hitPlace, point: ray.at(hitDist, new THREE.Vector3()) };
    if (g) return { ground: g };
    return null;
  }

  function goToPlace(p, closer = false) {
    // ruas estreitas: câmera mais alta para enxergar por cima do casario da frente
    if (p.kind === 'hub') flyTo(p.front, { r: closer ? 24 : 40, th: p.theta, ph: 1.05 });
    else if (p.kind === 'landmark' && !p.lot) flyTo(p.front, { r: closer ? 22 : 34, th: p.theta + 0.35, ph: 1.12, y: 1 });
    else flyTo(p.front, { r: closer ? 17 : 25, th: p.theta + 0.3, ph: closer ? 0.95 : 0.86, y: 1 });
    showCard(p);
  }

  /* ------------------------------------------------- pointer input */
  const pointers = new Map();
  let drag = null;
  let lastClick = { t: 0, x: 0, y: 0 };
  const wantsRotate = (e) => e.button === 2 || e.button === 1 || e.ctrlKey || e.altKey || e.metaKey;

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.pop.hidden = true;
    if (pointers.size === 1) {
      const rotate = e.pointerType === 'mouse' && wantsRotate(e);
      drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), rotate, moved: 0, grab: null };
      if (!rotate) {
        placeCamera();
        // ponto do chão "agarrado" (na altura do alvo da câmera)
        groundPlane.constant = -cam.target.y;
        drag.grab = groundAt(e.clientX, e.clientY);
        groundPlane.constant = 0;
      }
    } else {
      drag = null;
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    }
  });
  let pinch = null;

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) {
      canvas.style.cursor = pickHover(e.clientX, e.clientY);
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size >= 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      zoomAt(mx, my, pinch.d / d);
      cam.thetaGoal -= (ang - pinch.ang);
      cam.phiGoal = clamp(cam.phiGoal - (my - pinch.my) * 0.004, 0.2, 1.6);
      pinch = { d, ang, mx, my };
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved < 4) return;

    if (drag.rotate || e.ctrlKey || e.altKey) {
      cam.thetaGoal -= dx * 0.006;
      cam.phiGoal = clamp(cam.phiGoal - dy * 0.005, 0.2, 1.6);
      canvas.style.cursor = 'move';
      return;
    }
    canvas.style.cursor = 'grabbing';
    if (drag.grab) {
      // mantém o ponto agarrado embaixo do cursor (sensação de mapa)
      cam.follow = null;
      placeCamera();
      groundPlane.constant = -cam.target.y;
      const now = groundAt(e.clientX, e.clientY);
      groundPlane.constant = 0;
      if (now) {
        const delta = drag.grab.clone().sub(now);
        delta.y = 0;
        if (delta.length() > cam.radius * 2) delta.setLength(cam.radius * 2);
        cam.goal.add(delta); cam.target.add(delta);
        const before = cam.goal.clone();
        clampGoal();
        cam.target.add(cam.goal.clone().sub(before));
        placeCamera();
      }
    } else {
      const k = cam.radius * 0.0018;
      pan(-dx * k, -dy * k);
    }
  });

  const up = (e) => {
    const wasDrag = drag;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size) return;
    drag = null;
    canvas.style.cursor = '';
    if (!wasDrag || wasDrag.moved > 6 || performance.now() - wasDrag.t0 > 450) return;
    if (wasDrag.rotate) return;
    // clique simples / duplo
    const now = performance.now();
    const dbl = now - lastClick.t < 350 && Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 12;
    lastClick = { t: dbl ? 0 : now, x: e.clientX, y: e.clientY };
    const hit = pickAt(e.clientX, e.clientY);
    if (!hit) return;
    if (hit.drone) { setFollow(hit.drone); hideCard(); return; }
    if (hit.place) { goToPlace(hit.place, dbl); return; }
    hideCard();
    const r = dbl ? Math.max(MIN_R + 3, cam.radiusGoal * 0.4) : Math.min(cam.radiusGoal, 60);
    flyTo(hit.ground, { r, ph: dbl ? Math.max(cam.phiGoal, 1.15) : cam.phiGoal });
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); drag = null; pinch = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function pickHover(x, y) {
    const hit = pickAt(x, y);
    if (hit?.drone) return 'pointer';
    if (hit?.place && hit.place.name) return 'pointer';
    return 'grab';
  }
  let hoverT = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (pointers.size) return;
    const now = performance.now();
    if (now - hoverT < 80) return;
    hoverT = now;
    canvas.style.cursor = pickHover(e.clientX, e.clientY);
  });

  // zoom em direção ao ponto sob o cursor
  function zoomAt(x, y, factor) {
    const newR = clamp(cam.radiusGoal * factor, MIN_R, MAX_R);
    const real = newR / cam.radiusGoal;
    if (Math.abs(real - 1) < 1e-4) return;
    placeCamera();
    const p = groundAt(x, y);
    if (p && !cam.follow) {
      const k = 1 - real;
      cam.goal.x += (p.x - cam.goal.x) * k;
      cam.goal.z += (p.z - cam.goal.z) * k;
      clampGoal();
    }
    cam.radiusGoal = newR;
    // perto do chão a câmera deita, como no jogo; longe ela volta a olhar de cima
    if (factor < 1 && newR < 45) cam.phiGoal += (1.34 - cam.phiGoal) * 0.12;
    if (factor > 1 && newR > 60) cam.phiGoal += (0.95 - cam.phiGoal) * 0.1;
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    zoomAt(e.clientX, e.clientY, Math.exp(clamp(dy, -120, 120) * 0.0018));
  }, { passive: false });

  // teclado: WASD/setas movem, Q/E giram, R/F inclinam, Z/X ou +/- zoom
  const keys = new Set();
  addEventListener('keydown', (e) => {
    if (e.target.closest('select, input')) return;
    keys.add(e.key.toLowerCase());
    if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); setSpeed(sim.speed ? 0 : 1); }
    if (['1', '2', '3'].includes(e.key)) setSpeed(Number(e.key));
    if (e.key === 'Home') goCam('overview');
    if (e.key === 'Escape') { setFollow(null); hideCard(); }
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  function keyboard(dt) {
    if (!keys.size) return;
    const sp = Math.max(cam.radius, 12) * 0.9 * dt * (keys.has('shift') ? 2.2 : 1);
    if (keys.has('w') || keys.has('arrowup')) pan(0, -sp);
    if (keys.has('s') || keys.has('arrowdown')) pan(0, sp);
    if (keys.has('a') || keys.has('arrowleft')) pan(-sp, 0);
    if (keys.has('d') || keys.has('arrowright')) pan(sp, 0);
    if (keys.has('q')) cam.thetaGoal += dt * 1.5;
    if (keys.has('e')) cam.thetaGoal -= dt * 1.5;
    if (keys.has('r')) cam.phiGoal = clamp(cam.phiGoal - dt * 0.8, 0.2, 1.6);
    if (keys.has('f')) cam.phiGoal = clamp(cam.phiGoal + dt * 0.8, 0.2, 1.6);
    if (keys.has('z') || keys.has('+') || keys.has('=')) cam.radiusGoal = clamp(cam.radiusGoal * (1 - dt * 1.4), MIN_R, MAX_R);
    if (keys.has('x') || keys.has('-')) cam.radiusGoal = clamp(cam.radiusGoal * (1 + dt * 1.4), MIN_R, MAX_R);
  }

  /* ------------------------------------------- cartão do lugar */
  const card = document.createElement('section');
  card.className = 'panel place';
  card.hidden = true;
  card.innerHTML = '<h2><span data-card-title></span><button type="button" class="x" data-card-close aria-label="Fechar">×</button></h2><p data-card-sub></p><div class="place__row" data-card-actions></div>';
  $('[data-hud]').append(card);
  card.querySelector('[data-card-close]').addEventListener('click', hideCard);
  function hideCard() { card.hidden = true; }
  function showCard(p) {
    if (!p.name) { hideCard(); return; }
    card.hidden = false;
    card.querySelector('[data-card-title]').textContent = p.name;
    const sub = card.querySelector('[data-card-sub]');
    const actions = card.querySelector('[data-card-actions]');
    actions.textContent = '';
    const l = p.lot;
    if (p.kind === 'restaurant') {
      sub.textContent = `${l.info.kind} · ${l.info.address}`;
      const b = document.createElement('button');
      b.className = 'btn btn--go'; b.type = 'button'; b.textContent = 'Pedir aqui';
      b.addEventListener('click', () => { hideCard(); openOrder(l.info.key); });
      actions.append(b);
    } else if (p.kind === 'home') {
      const o = sim.orders.find((x) => x.home === l);
      sub.textContent = o ? `Cliente ${o.client} · pedido ${o.code} (${o.status}) do ${o.rest.info.name}` : 'Ponto de entrega (cliente simulado)';
      if (o?.drone) {
        const b = document.createElement('button');
        b.className = 'btn'; b.type = 'button'; b.textContent = `Seguir ${o.drone.spec.id}`;
        b.addEventListener('click', () => { hideCard(); setFollow(o.drone); });
        actions.append(b);
      }
    } else {
      sub.textContent = p.sub ?? (l ? 'Rua do Bom Jesus · Recife Antigo' : '');
    }
    const z = document.createElement('button');
    z.className = 'btn'; z.type = 'button'; z.textContent = 'Aproximar';
    z.addEventListener('click', () => goToPlace(p, true));
    actions.append(z);
  }

  /* --------------------------------------------- menu "Ir para…" */
  const gotoSel = $('[data-goto]');
  const GOTO = [
    ['Central AeroFood (Praça do Arsenal)', () => goToPlace(hubPlace)],
    ...sim.restaurants.map((r) => [`🍴 ${r.info.name}`, () => goToPlace(places.find((p) => p.lot === r))]),
    ...places.filter((p) => p.kind === 'landmark').map((p) => [`★ ${p.name}`, () => goToPlace(p)]),
    ['Rua do Bom Jesus', () => goCam('street')],
    ['Av. Rio Branco e ponte', () => flyTo(new THREE.Vector3(-62, 0, 74), { r: 55, th: 0.9, ph: 1.05 })],
    ['Cais e mar', () => flyTo(new THREE.Vector3(46, 0, -30), { r: 60, th: 1.3, ph: 1.0 })],
    ['Visão geral da cidade', () => goCam('overview')]
  ];
  GOTO.forEach(([label], i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = label;
    gotoSel.append(o);
  });
  gotoSel.addEventListener('change', () => {
    const f = GOTO[Number(gotoSel.value)];
    if (f) f[1]();
    gotoSel.value = '';
    gotoSel.blur();
  });

  function updateCamera(dt) {
    if (cam.follow) {
      const d = cam.follow;
      cam.goal.copy(d.group.position).setY(Math.max(1, d.group.position.y - 2));
      const lot = d.focusLot;
      if (lot && Math.hypot(lot.pad.x - d.group.position.x, lot.pad.z - d.group.position.z) < 22) {
        const goal = nearAngle(lot.angle + 0.45, cam.thetaGoal);
        cam.thetaGoal += (goal - cam.thetaGoal) * Math.min(1, dt * 1.5);
      }
    } else {
      // perto do chão, o olhar sobe para a altura de uma pessoa
      const eye = cam.radiusGoal < 30 ? 1.7 * (1 - cam.radiusGoal / 30) : 0;
      cam.goal.y += (eye - cam.goal.y) * Math.min(1, dt * 3);
    }
    const k = 1 - Math.exp(-dt * (cam.follow ? 5 : 6));
    cam.target.lerp(cam.goal, k);
    cam.theta += (cam.thetaGoal - cam.theta) * k;
    cam.phi += (cam.phiGoal - cam.phi) * k;
    cam.radius += (cam.radiusGoal - cam.radius) * k;
    placeCamera();

    // não deixa a câmera entrar nos prédios: encolhe a distância
    for (const p of places) {
      if (p.box.containsPoint(camera.position)) {
        cam.radius *= 0.9;
        cam.radiusGoal = Math.min(cam.radiusGoal, cam.radius);
        placeCamera();
        break;
      }
    }

    // a sombra acompanha o pedaço da cidade que está na tela
    const ext = clamp(cam.radius * 0.95, 22, 190);
    const sc = sun.shadow.camera;
    if (Math.abs(sc.right - ext) > 1) {
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
      sc.updateProjectionMatrix();
    }
    const texel = (ext * 2) / sun.shadow.mapSize.x;
    const fx = Math.round(cam.target.x / texel) * texel;
    const fz = Math.round(cam.target.z / texel) * texel;
    sun.target.position.set(fx, 0, fz);
    sun.position.set(fx + SUN_OFFSET.x, SUN_OFFSET.y, fz + SUN_OFFSET.z);
  }

  /* -------------------------------------------------- post (bloom) */
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: params.has('low') ? 0 : 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.18, 0.4, 1.15);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  let usePost = quality === 'alta';

  function resize() {
    const w = stage.clientWidth || innerWidth;
    const h = stage.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  /* -------------------------------------------------------- loop */
  const clock = new THREE.Clock();
  let hudT = 0;
  let wt = 0;
  function tick() {
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.1);
    watchFps(raw);
    keyboard(dt);
    sim.update(dt);
    const sky = skyCtl.update(worldDate(), camera);
    SUN_OFFSET.copy(sky.lightDir).multiplyScalar(160);
    updateCamera(dt);

    wt += dt * Math.max(sim.speed, 0.15);
    city.waterTex.offset.set(wt * 0.01, wt * 0.006);
    for (const b of city.boats) {
      b.t += dt * b.speed * sim.speed;
      const s = Math.sin(b.t);
      b.group.position.z = b.base.z + s * b.span * 0.5;
      b.group.rotation.y = Math.cos(b.t) > 0 ? 0 : Math.PI;
      b.group.position.y = b.base.y + Math.sin(wt * 2 + b.base.x) * 0.06;
      b.group.rotation.y += Math.PI / 2;
    }
    for (const c of clouds) {
      c.c.position.x += c.speed * dt;
      if (c.c.position.x > 560) c.c.position.x = -560;
    }
    hub.beacon.material.emissiveIntensity = Math.sin(clock.elapsedTime * 5) > 0 ? 2.5 : 0.3;
    hub.beam.material.opacity = 0.04 + skyCtl.state.night * 0.035 + Math.sin(clock.elapsedTime * 1.4) * 0.015;
    hub.ring.material.emissiveIntensity = 0.9 + Math.sin(clock.elapsedTime * 2.2) * 0.4;

    hudT -= dt;
    if (hudT <= 0) { hudT = 0.2; updateHud(); }
    updateTags();

    if (usePost) composer.render(); else renderer.render(scene, camera);
  }
  updateHud();

  // compila os shaders antes de mostrar (evita o "engasgo" do 1º quadro)
  setStatus('Acendendo as luzes…', 85);
  await nextFrame();
  placeCamera();
  skyCtl.update(worldDate(), camera);
  try { await renderer.compileAsync(scene, camera); } catch { /* navegador sem suporte: compila no 1º quadro */ }
  console.info(`[AeroFood] pronto em ${Math.round(performance.now() - t0)} ms`);

  // qualidade automática: se os primeiros segundos ficarem lentos, alivia
  let fpsFrames = 0, fpsTime = 0, fpsChecked = false, warm = 0;
  function watchFps(dt) {
    if (fpsChecked) return;
    warm += dt;
    if (warm < 1.5) return; // ignora o aquecimento inicial
    fpsFrames++; fpsTime += dt;
    if (fpsTime < 4) return;
    fpsChecked = true;
    const fps = fpsFrames / fpsTime;
    if (fps < 38 && quality === 'alta') {
      quality = 'leve';
      usePost = false;
      renderer.setPixelRatio(1);
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      resize();
      console.info(`[AeroFood] ${fps.toFixed(0)} fps: modo leve ligado automaticamente`);
    }
  }

  renderer.setAnimationLoop(tick);
  splash?.classList.add('done');
  setTimeout(() => splash?.remove(), 650);

  // a simulação já abre em movimento: 3 pedidos na hora, com preparo curto
  // (dois leves e um "família" para um drone pesado)
  const byKey = (k) => sim.restaurants.find((r) => r.info.key === k);
  // clientes a uma distância curta do restaurante: a 1ª entrega sai rápido
  const nearHome = (r, taken) => sim.homes
    .filter((h) => !taken.includes(h))
    .map((h) => ({ h, d: Math.hypot(h.pad.x - r.pad.x, h.pad.z - r.pad.z) }))
    .filter((x) => x.d > 22)
    .sort((a, b) => a.d - b.d)[0]?.h;
  const taken = [];
  for (const [key, kg, prep] of [['venda', 1.2, 2.5], ['bodega', 3.6, 4], ['mamulengo', 1.8, 3.5]]) {
    const rest = byKey(key);
    const home = nearHome(rest, taken);
    taken.push(home);
    sim.placeOrder({ kg, rest, prep, home });
  }

  window.AeroFood = { sim, camera, scene, goCam, setFollow, renderer, sun, flyTo, cam };
}
