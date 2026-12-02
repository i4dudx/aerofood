import * as THREE from 'three';
import { mrnd, mpick, clamp, lerpAngle, paint, rbox, cyl, box, at, shadow, glow } from './lib.js';
import { makePerson, poseWalk, poseIdle, poseWave, posePhone, poseLookUp, makeBubble, makePin, bubbleTexture } from './people.js';
import { makeDrone, makeFoodBag } from './drones.js';
import { FIRST_NAMES } from './data.js';

/* ==================================================================
 * Simulação de entregas
 *   pedido → restaurante prepara → chef deixa a bolsa na área de pouso
 *   → drone sai da central → coleta → leva ao cliente → volta e recarrega
 * Regras do despacho:
 *   · pedido acima de 2,5 kg só vai nos drones pesados (4,5 kg)
 *   · escolhe o menor drone que aguenta o peso, com bateria suficiente
 * ================================================================== */

// Relógio sincronizado com o horário de Brasília (America/Sao_Paulo),
// independente do fuso do computador que abrir a simulação.
const BRASILIA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
export function brasiliaTime(withSeconds = false) {
  const t = BRASILIA.format(new Date());
  return withSeconds ? t : t.slice(0, 5);
}
// duração em tempo de simulação (segundos) → "1 min 25 s"
export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return m ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
}
const UP = new THREE.Vector3(0, 1, 0);

export function createSim({ scene, city, hub, fleet, hooks }) {
  const hubPos = city.HUB_POS;
  const restaurants = city.restaurantLots;
  const homes = city.homeLots;
  const S = { time: 0, speed: 1, auto: true, nextAuto: 3, orderSeq: 0 };
  const stats = { delivered: 0, totalSec: 0, km: 0, light: 0, heavy: 0 };
  const orders = [];
  const people = [];   // pedestres
  const actors = [];   // chefs e clientes com roteiro
  const bags = [];
  const cars = [];

  const fmtClock = () => brasiliaTime();

  /* ---------------------------------------------------- drones */
  const drones = fleet.map((spec, i) => {
    const group = makeDrone(spec);
    const scale = group.scale.x;
    const slot = hub.pads[i];
    const padWorld = slot.local.clone().add(hubPos);
    const landY = padWorld.y + group.userData.legs * scale;
    group.position.set(padWorld.x, landY, padWorld.z);
    group.rotation.y = Math.PI;
    scene.add(group);

    // linha da rota e anel no destino
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(lineGeo, new THREE.LineDashedMaterial({ color: spec.color, dashSize: 1.2, gapSize: 0.8, transparent: true, opacity: 0.9 }));
    line.frustumCulled = false;
    line.visible = false;
    scene.add(line);
    const marker = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 40), new THREE.MeshBasicMaterial({ color: spec.color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    marker.rotation.x = -Math.PI / 2;
    marker.visible = false;
    scene.add(marker);

    return {
      spec, group, scale, slot, padWorld, landY,
      heavy: spec.model === 'pesado',
      cruise: 15 + i * 1.6,
      state: 'idle',
      status: 'Na central',
      battery: 100,
      plan: [],
      step: null,
      speedNow: 0,
      vel: new THREE.Vector3(),
      order: null,
      bag: null,
      tilt: new THREE.Vector2(),
      target: null,
      line, marker,
      trips: 0,
      km: 0
    };
  });

  /* ---------------------------------------------------- helpers */
  function log(text, tone = 'info', who = null) {
    hooks.log?.({ time: brasiliaTime(), text, tone, who });
  }
  const changed = () => hooks.changed?.();

  function addPerson(opts = {}) {
    const p = makePerson(opts);
    p.userData.baseY = opts.baseY ?? 0.2;
    scene.add(p);
    return p;
  }
  function removeObj(o) {
    scene.remove(o);
  }
  function faceTo(obj, x, z, k = 1) {
    const yaw = Math.atan2(x - obj.position.x, z - obj.position.z);
    obj.rotation.y = lerpAngle(obj.rotation.y, yaw, k);
  }
  // anda até um ponto; devolve true quando chegou
  function walkTo(p, target, speed, dt) {
    const dx = target.x - p.position.x;
    const dz = target.z - p.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.06) { poseIdle(p, S.time); return true; }
    const step = Math.min(d, speed * dt);
    p.position.x += (dx / d) * step;
    p.position.z += (dz / d) * step;
    faceTo(p, target.x, target.z, 1 - Math.exp(-dt * 12));
    poseWalk(p, dt, speed);
    return false;
  }

  /* ----------------------------------------------------- bags */
  // as bolsas seguem quem as carrega (drone, cabo do guincho ou pessoa)
  function newBag(heavy) {
    const b = makeFoodBag(heavy ? 0.52 : 0.4);
    b.userData.carrier = null;
    scene.add(b);
    bags.push(b);
    return b;
  }
  function bagOffsetForDrone(d) {
    const half = d.bag.userData.half;
    if (d.heavy) {
      const rig = d.group.userData.rig;
      return -((0.2 + rig.len + 0.04) * d.scale) - 0.06 - half;
    }
    return -0.14 - half - 0.02;
  }
  function updateBags() {
    for (const b of bags) {
      const c = b.userData.carrier;
      if (!c) continue;
      if (c.kind === 'drone') {
        const d = c.drone;
        b.position.copy(d.group.position);
        b.position.y += bagOffsetForDrone(d);
        b.rotation.y = d.group.rotation.y;
      } else if (c.kind === 'person') {
        const p = c.person;
        const f = new THREE.Vector3(0, 0, 0.36).applyAxisAngle(UP, p.rotation.y);
        b.position.set(p.position.x + f.x, p.position.y + 1.0, p.position.z + f.z);
        b.rotation.y = p.rotation.y;
      }
    }
  }
  function dropBag(b, pos) {
    b.userData.carrier = null;
    b.position.copy(pos);
    b.position.y += b.userData.half;
  }
  function destroyBag(b) {
    removeObj(b);
    const i = bags.indexOf(b);
    if (i >= 0) bags.splice(i, 1);
  }

  /* --------------------------------------------------- orders */
  function sizeLabel(kg) {
    if (kg <= 1.4) return 'individual';
    if (kg <= 2.5) return 'para dois';
    return 'família';
  }
  function freeHome(preferred) {
    const busy = new Set(orders.map((o) => o.home));
    if (preferred && !busy.has(preferred)) return preferred;
    const free = homes.filter((h) => !busy.has(h));
    return free.length ? mpick(free) : null;
  }

  function placeOrder(opts = {}) {
    const active = orders.length;
    if (active >= 10) { log('Fila cheia: aguarde algumas entregas', 'warn'); return null; }
    const rest = opts.rest ?? mpick(restaurants);
    const home = freeHome(opts.home);
    if (!home) return null;
    // ~2/3 dos pedidos cabem nos drones leves; o resto é pedido "família"
    const [a, b] = rest.info.kg;
    const heavyPick = b > 2.6 && Math.random() < 0.35;
    const auto = heavyPick ? mrnd(Math.max(a, 2.7), b) : mrnd(a, Math.min(b, 2.4));
    const kg = Math.round((opts.kg ?? auto) * 10) / 10;
    const order = {
      id: ++S.orderSeq,
      code: `#${String(100 + S.orderSeq)}`,
      rest, home, kg,
      size: sizeLabel(kg),
      client: mpick(FIRST_NAMES),
      created: S.time,
      createdAt: brasiliaTime(),
      prepLeft: mrnd(10, 16),
      status: 'preparando',
      bag: null,
      bagOnPad: false,
      drone: null,
      chef: null,
      customer: null
    };
    orders.push(order);
    spawnCustomer(order);
    log(`${order.code} ${order.client} pediu ${order.size} (${kgText(kg)}) no ${rest.info.name}`, 'new', null);
    dispatch();
    changed();
    return order;
  }
  const kgText = (kg) => `${kg.toFixed(1).replace('.', ',')} kg`;

  /* ------------------------------------------------- dispatcher */
  function tripLength(d, order) {
    const a = d.padWorld, r = order.rest.pad, h = order.home.pad;
    return Math.hypot(r.x - a.x, r.z - a.z) + Math.hypot(h.x - r.x, h.z - r.z) + Math.hypot(a.x - h.x, a.z - h.z) + d.cruise * 4;
  }
  const drainPerM = (d) => (d.heavy ? 0.075 : 0.085);

  function dispatch() {
    // fila por ordem de chegada; pedido leve só "rouba" um drone pesado
    // se não houver pedido pesado esperando
    const waiting = orders.filter((o) => !o.drone && o.status !== 'entregue').sort((x, y) => x.id - y.id);
    const heavyWaiting = waiting.some((o) => o.kg > 2.5);
    for (const o of waiting) {
      let best = null;
      for (const d of drones) {
        if (d.order || (d.state !== 'idle' && d.state !== 'charging')) continue;
        if (d.spec.capacity + 1e-6 < o.kg) continue;
        if (o.kg <= 2.5 && d.heavy && heavyWaiting) continue;
        const need = tripLength(d, o) * drainPerM(d) + 12;
        if (d.battery < need) continue;
        if (!best || d.spec.capacity < best.spec.capacity || (d.spec.capacity === best.spec.capacity && d.battery > best.battery)) best = d;
      }
      if (best) assign(best, o);
      else if (!o.queuedLogged) {
        o.queuedLogged = true;
        log(`${o.code} na fila: ${o.kg > 2.5 ? 'aguardando drone pesado (4,5 kg)' : 'aguardando drone livre'}`, 'queue');
      }
    }
  }

  function assign(d, o) {
    d.order = o;
    o.drone = d;
    d.state = 'busy';
    if (d.heavy) stats.heavy++; else stats.light++;
    const r = o.rest, h = o.home;
    const cr = d.cruise;
    const P = d.plan = [];
    const fly = (x, y, z, sp, status) => P.push({ t: 'fly', to: new THREE.Vector3(x, y, z), speed: sp, status });
    const doo = (fn) => P.push({ t: 'do', fn });
    const wait = (until, status) => P.push({ t: 'wait', until, status });
    const winch = (len) => P.push({ t: 'winch', len });
    const pause = (dur) => P.push({ t: 'pause', dur });
    const half = (o.kg > 2.5 ? 0.52 : 0.4) * 0.4;

    doo(() => { d.status = 'Decolando'; log(`${d.spec.id} decolou → ${r.info.name}`, 'go', d.spec); });
    fly(d.padWorld.x, cr, d.padWorld.z, 4.5);
    doo(() => { d.status = `Indo ao ${r.info.name}`; d.target = r.pad; d.focusLot = r; });
    fly(r.pad.x, cr, r.pad.z, d.spec.speed);
    // espera a comida (e a área de pouso livre) sobrevoando mais baixo
    fly(r.pad.x, 9, r.pad.z, 4, 'Aguardando o pedido');
    wait(() => o.bagOnPad && (!r.padBy || r.padBy === d), 'Aguardando o pedido');
    doo(() => { r.padBy = d; d.status = 'Coletando'; });
    if (d.heavy) {
      fly(r.pad.x, 5.2, r.pad.z, 3);
      winch(() => winchLenTo(d, r.pad.y + half));
      doo(() => attachBag(d, o));
      winch(0.15);
    } else {
      fly(r.pad.x, r.pad.y + half * 2 + 0.16, r.pad.z, 2.6);
      pause(0.35);
      doo(() => attachBag(d, o));
    }
    fly(r.pad.x, 8, r.pad.z, 3.5);
    doo(() => { r.padBy = null; d.status = `Entregando para ${o.client}`; d.target = h.pad; d.focusLot = h; log(`${d.spec.id} coletou ${o.code} no ${r.info.name}`, 'go', d.spec); });
    fly(r.pad.x, cr, r.pad.z, 4);
    fly(h.pad.x, cr, h.pad.z, d.spec.speed);
    doo(() => { d.status = 'Entregando'; });
    if (d.heavy) {
      fly(h.pad.x, 5.2, h.pad.z, 4);
      winch(() => winchLenTo(d, h.pad.y + half));
      doo(() => releaseBag(d, o));
      winch(0.15);
    } else {
      fly(h.pad.x, h.pad.y + half * 2 + 0.16, h.pad.z, 3);
      pause(0.3);
      doo(() => releaseBag(d, o));
      fly(h.pad.x, 4, h.pad.z, 3);
    }
    doo(() => { d.status = 'Voltando à central'; d.target = d.padWorld; d.focusLot = null; });
    fly(h.pad.x, cr, h.pad.z, 4.5);
    fly(d.padWorld.x, cr, d.padWorld.z, d.spec.speed);
    fly(d.padWorld.x, d.landY, d.padWorld.z, 3.2, 'Pousando');
    doo(() => {
      d.state = 'charging';
      d.status = 'Recarregando';
      d.order = null;
      d.target = null;
      d.trips++;
      dispatch();
      changed();
    });
    changed();
  }

  // comprimento do cabo para a bolsa encostar em `bagCenterY`
  function winchLenTo(d, bagCenterY) {
    const half = d.order.bag.userData.half;
    return Math.max(0.15, (d.group.position.y - bagCenterY - 0.06 - half) / d.scale - 0.24);
  }

  function attachBag(d, o) {
    d.bag = o.bag;
    o.bag.userData.carrier = { kind: 'drone', drone: d };
    o.bagOnPad = false;
    o.status = 'a caminho';
    changed();
  }

  function releaseBag(d, o) {
    dropBag(o.bag, o.home.pad);
    d.bag = null;
    o.status = 'entregue';
    o.delivered = S.time;
    o.deliveredAt = brasiliaTime();
    const secs = o.delivered - o.created;
    stats.delivered++;
    stats.totalSec += secs;
    log(`${d.spec.id} entregou ${o.code} para ${o.client} · ${o.home.label} (${fmtDuration(secs)})`, 'done', d.spec);
    if (o.customer) o.customer.phase = 'fetch';
    changed();
  }

  /* -------------------------------------------- chefs & customers */
  function spawnChef(o) {
    const r = o.rest;
    const p = addPerson({ top: 0xffffff, bottom: 0x2c3e50, hat: true, apron: true });
    p.position.set(r.door.x, 0.2, r.door.z);
    p.rotation.y = r.angle;
    o.bag = newBag(o.kg > 2.5);
    o.bag.userData.carrier = { kind: 'person', person: p };
    p.userData.holding = o.bag;
    const off = new THREE.Vector3(mrnd(-0.15, 0.15), 0, mrnd(-0.15, 0.15));
    actors.push({ kind: 'chef', p, o, phase: 'out', t: 0, padSpot: r.pad.clone().add(off) });
  }

  function spawnCustomer(o) {
    const h = o.home;
    const p = addPerson();
    p.position.set(h.door.x, 0.2, h.door.z);
    p.rotation.y = h.angle;
    const pin = makePin();
    p.add(pin);
    const bubble = makeBubble('food');
    p.add(bubble);
    const a = { kind: 'customer', p, o, phase: 'wait', t: 0, pin, bubble };
    o.customer = a;
    actors.push(a);
  }

  function updateActors(dt) {
    for (let i = actors.length - 1; i >= 0; i--) {
      const a = actors[i];
      const p = a.p;
      a.t += dt;
      if (a.kind === 'chef') {
        const r = a.o.rest;
        if (a.phase === 'out') {
          // olha a área de pouso antes de deixar a bolsa
          const stand = a.padSpot.clone().add(new THREE.Vector3(Math.sin(r.angle) * 0.75, 0, Math.cos(r.angle) * 0.75).negate());
          if (walkTo(p, stand, 1.6, dt)) { a.phase = 'place'; a.t = 0; }
        } else if (a.phase === 'place') {
          faceTo(p, a.padSpot.x, a.padSpot.z, 1);
          poseIdle(p, S.time);
          p.userData.armL.rotation.x = p.userData.armR.rotation.x = -0.6 - Math.min(a.t, 0.6);
          if (a.t > 0.6) {
            dropBag(a.o.bag, a.padSpot);
            p.userData.holding = null;
            a.o.bagOnPad = true;
            a.o.status = 'pronto';
            log(`${a.o.code} pronto no ${r.info.name}`, 'ready');
            a.phase = 'wave'; a.t = 0;
            changed();
          }
        } else if (a.phase === 'wave') {
          poseWave(p, S.time);
          if (a.t > 1.6) { a.phase = 'back'; a.t = 0; }
        } else if (a.phase === 'back') {
          if (walkTo(p, r.door, 1.5, dt)) { a.phase = 'gone'; a.t = 0; }
        } else {
          p.scale.multiplyScalar(Math.max(0, 1 - dt * 5));
          if (p.scale.x < 0.05) { removeObj(p); actors.splice(i, 1); }
        }
        continue;
      }

      // cliente
      const o = a.o;
      const h = o.home;
      a.pin.position.y = 3.0 + Math.sin(S.time * 3) * 0.12;
      a.pin.material.rotation = 0;
      if (a.phase === 'wait') {
        // alterna entre mexer no celular e olhar o céu
        const cyc = (a.t + p.userData.phase) % 9;
        if (o.drone && o.status === 'a caminho') poseLookUp(p, S.time);
        else if (cyc < 4) posePhone(p, S.time);
        else poseIdle(p, S.time);
        if (a.bubble) {
          const kind = o.status === 'a caminho' ? 'bag' : (o.drone ? 'food' : 'clock');
          if (a.bubbleKind !== kind) { a.bubble.material.map = bubbleTexture(kind); a.bubbleKind = kind; }
          a.bubble.visible = o.status === 'a caminho' || (cyc > 5 && cyc < 8.2);
        }
      } else if (a.phase === 'fetch') {
        // espera o drone subir antes de ir buscar
        poseLookUp(p, S.time);
        if (a.t > 1.2) { a.phase = 'go'; a.t = 0; if (a.bubble) a.bubble.visible = false; }
      } else if (a.phase === 'go') {
        const stand = h.pad.clone().add(new THREE.Vector3(Math.sin(h.angle) * 0.75, 0, Math.cos(h.angle) * 0.75).negate());
        if (walkTo(p, stand, 1.5, dt)) { a.phase = 'pick'; a.t = 0; }
      } else if (a.phase === 'pick') {
        faceTo(p, h.pad.x, h.pad.z, 1);
        poseIdle(p, S.time);
        if (a.t > 0.5) {
          o.bag.userData.carrier = { kind: 'person', person: p };
          p.userData.holding = o.bag;
          p.remove(a.pin);
          if (a.bubble) p.remove(a.bubble);
          a.bubble = makeBubble('heart');
          p.add(a.bubble);
          a.phase = 'happy'; a.t = 0;
        }
      } else if (a.phase === 'happy') {
        poseIdle(p, S.time);
        p.position.y = 0.2 + Math.abs(Math.sin(a.t * 9)) * 0.18 * Math.max(0, 1 - a.t / 1.2);
        if (a.t > 1.4) { a.phase = 'home'; a.t = 0; }
      } else if (a.phase === 'home') {
        if (walkTo(p, h.door, 1.4, dt)) { a.phase = 'gone'; a.t = 0; }
      } else {
        p.scale.multiplyScalar(Math.max(0, 1 - dt * 5));
        if (p.scale.x < 0.05) {
          destroyBag(o.bag);
          removeObj(p);
          actors.splice(i, 1);
          const k = orders.indexOf(o);
          if (k >= 0) orders.splice(k, 1);
          changed();
        }
      }
    }
  }

  /* ------------------------------------------------ restaurants */
  function updateKitchens(dt) {
    for (const o of orders) {
      if (o.status !== 'preparando') continue;
      o.prepLeft -= dt;
      if (o.prepLeft <= 0 && !o.chef) {
        o.chef = true;
        spawnChef(o);
      }
    }
  }

  /* ---------------------------------------------- drone motion */
  function updateDrone(d, dt) {
    const g = d.group;
    const ud = g.userData;
    let moving = false;

    if (!d.step && d.plan.length) {
      d.step = d.plan.shift();
      d.stepT = 0;
      if (d.step.status) d.status = d.step.status;
    }
    const st = d.step;
    if (st) {
      d.stepT += dt;
      if (st.t === 'do') { d.step = null; st.fn(); }
      else if (st.t === 'pause') { if (d.stepT >= st.dur) d.step = null; }
      else if (st.t === 'wait') { if (st.until()) d.step = null; d.battery -= dt * 0.12; }
      else if (st.t === 'winch') {
        const rig = ud.rig;
        if (st.goal == null) st.goal = typeof st.len === 'function' ? st.len() : st.len;
        const k = 1.3 * dt;
        rig.len += clamp(st.goal - rig.len, -k, k);
        if (Math.abs(st.goal - rig.len) < 0.01) { rig.len = st.goal; d.step = null; }
      } else if (st.t === 'fly') {
        const to = st.to;
        const delta = to.clone().sub(g.position);
        const dist = delta.length();
        const accel = d.heavy ? 4 : 5.5;
        const target = Math.min(st.speed, Math.sqrt(2 * accel * dist) + 0.3);
        d.speedNow = Math.min(target, d.speedNow + accel * dt);
        const step = Math.min(dist, d.speedNow * dt);
        if (dist > 1e-4) {
          delta.multiplyScalar(1 / dist);
          g.position.addScaledVector(delta, step);
          d.vel.copy(delta).multiplyScalar(d.speedNow);
          const m = step;
          d.battery -= m * drainPerM(d);
          d.km += m / 1000;
          stats.km += m / 1000;
          moving = true;
          if (Math.hypot(delta.x, delta.z) > 0.3) {
            const yaw = Math.atan2(delta.x, delta.z);
            g.rotation.y = lerpAngle(g.rotation.y, yaw, 1 - Math.exp(-dt * 4));
          }
        }
        if (dist - step < 0.02) { g.position.copy(to); d.step = null; d.speedNow *= 0.3; }
      }
    }

    if (!moving) d.vel.multiplyScalar(Math.max(0, 1 - dt * 6));
    // inclina o corpo na direção do voo (fica vivo, como no jogo)
    const fwd = d.vel.clone().applyAxisAngle(UP, -g.rotation.y);
    const tx = clamp(fwd.z * 0.022, -0.3, 0.3);
    const tz = clamp(-fwd.x * 0.022, -0.3, 0.3);
    ud.body.rotation.x += (tx - ud.body.rotation.x) * (1 - Math.exp(-dt * 5));
    ud.body.rotation.z += (tz - ud.body.rotation.z) * (1 - Math.exp(-dt * 5));

    const onPad = d.state === 'idle' || d.state === 'charging';
    for (const s of ud.spins) s.rotation.y += dt * (onPad ? (d.state === 'charging' ? 0 : 6) : 55);
    if (onPad) {
      ud.body.position.y = 0;
      if (d.state === 'charging') {
        d.battery = Math.min(100, d.battery + dt * 5);
        if (d.battery >= 99.5) { d.state = 'idle'; d.status = 'Pronto na central'; dispatch(); changed(); }
      }
    } else {
      ud.body.position.y = Math.sin(S.time * 3 + d.spec.capacity) * 0.03;
    }
    if (ud.rig) {
      ud.rig.cable.scale.y = ud.rig.len;
      ud.rig.hook.position.y = -0.2 - ud.rig.len - 0.04;
    }
    d.battery = clamp(d.battery, 0, 100);

    // linha da rota
    const show = d.state === 'busy' && d.target;
    d.line.visible = !!show && hooks.showRoutes?.() !== false;
    d.marker.visible = !!show;
    if (show) {
      const pos = d.line.geometry.attributes.position;
      const p = g.position, t = d.target;
      pos.setXYZ(0, p.x, p.y, p.z);
      pos.setXYZ(1, t.x, Math.max(p.y, 6), t.z);
      pos.setXYZ(2, t.x, t.y + 0.1, t.z);
      pos.needsUpdate = true;
      d.line.computeLineDistances();
      d.marker.position.set(t.x, t.y + 0.12, t.z);
      const k = (S.time * 1.2) % 1;
      d.marker.scale.setScalar(0.8 + k * 0.9);
      d.marker.material.opacity = 0.85 * (1 - k);
    }
  }

  /* ---------------------------------------------- ambient life */
  const lanes = [
    { axis: 'z', c: [-4.2, 4.2], a: -62, b: 66, n: 10 },
    { axis: 'z', c: [6.4, 6.9], a: -62, b: 64, n: 4 },
    { axis: 'z', c: [-6.9, -6.4], a: -62, b: 64, n: 4 },
    { axis: 'z', c: [-31.4, -31.2], a: -62, b: 66, n: 3 },
    { axis: 'z', c: [-20.9, -20.6], a: -62, b: 66, n: 2 },
    { axis: 'z', c: [20.6, 20.9], a: -62, b: 66, n: 2 },
    { axis: 'z', c: [31.2, 31.4], a: -62, b: 66, n: 3 },
    { axis: 'x', c: [68.6, 69.2], a: -48, b: 48, n: 4 },
    { axis: 'x', c: [79.0, 79.5], a: -48, b: 48, n: 3 },
    { axis: 'z', c: [44, 47.5], a: -115, b: 92, n: 4 },
    { axis: 'z', c: [-47.5, -44], a: -115, b: 66, n: 4 },
    { axis: 'z', c: [-90, -88], a: -60, b: 120, n: 4 }
  ];
  for (const L of lanes) {
    for (let i = 0; i < L.n; i++) {
      const p = addPerson();
      const c = mrnd(L.c[0], L.c[1]);
      const pos = mrnd(L.a, L.b);
      if (L.axis === 'z') p.position.set(c, 0.2, pos); else p.position.set(pos, 0.2, c);
      people.push({ p, kind: 'lane', L, c, pos, dir: Math.random() < 0.5 ? 1 : -1, speed: mrnd(1.0, 1.6), pauseT: 0 });
    }
  }
  // praça: gente passeando e gente olhando os drones
  const plazaPoint = () => {
    for (;;) {
      const x = mrnd(-36, 34), z = mrnd(-104, -67);
      if (Math.hypot(x - hubPos.x, z - hubPos.z) < 11) continue;
      if ([[-26, -96], [26, -78], [-26, -76], [22, -98]].some(([bx, bz]) => Math.abs(x - bx) < 6.8 && Math.abs(z - bz) < 4.8)) continue;
      return new THREE.Vector3(x, 0.2, z);
    }
  };
  for (let i = 0; i < 13; i++) {
    const p = addPerson();
    p.position.copy(plazaPoint());
    people.push({ p, kind: 'plaza', goal: plazaPoint(), speed: mrnd(0.9, 1.4), pauseT: mrnd(0, 3) });
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    const r = mrnd(11, 12.2);
    const p = addPerson();
    p.position.set(hubPos.x + Math.cos(a) * r, 0.2, hubPos.z + Math.sin(a) * r);
    p.rotation.y = Math.atan2(hubPos.x - p.position.x, hubPos.z - p.position.z);
    people.push({ p, kind: 'watch' });
  }

  function updatePeople(dt) {
    for (const w of people) {
      const p = w.p;
      if (w.kind === 'lane') {
        if (w.pauseT > 0) { w.pauseT -= dt; poseIdle(p, S.time); continue; }
        w.pos += w.dir * w.speed * dt;
        if (w.pos > w.L.b) { w.pos = w.L.b; w.dir = -1; }
        if (w.pos < w.L.a) { w.pos = w.L.a; w.dir = 1; }
        if (w.L.axis === 'z') { p.position.set(w.c, p.position.y, w.pos); p.rotation.y = w.dir > 0 ? 0 : Math.PI; }
        else { p.position.set(w.pos, p.position.y, w.c); p.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
        poseWalk(p, dt, w.speed);
        if (Math.random() < dt * 0.025) w.pauseT = mrnd(1.5, 4);
      } else if (w.kind === 'plaza') {
        if (w.pauseT > 0) { w.pauseT -= dt; poseLookUp(p, S.time); continue; }
        if (walkTo(p, w.goal, w.speed, dt)) { w.goal = plazaPoint(); w.pauseT = mrnd(1, 5); }
      } else {
        poseLookUp(p, S.time);
      }
    }
  }

  /* ------------------------------------------------------ cars */
  const CAR_COLORS = [0xff5d73, 0x3d8bfd, 0xffd23f, 0x2fb67a, 0xffffff, 0xff8c42, 0xb05cd6];
  function makeCar() {
    const g = new THREE.Group();
    const col = paint(mpick(CAR_COLORS), { roughness: 0.3, metalness: 0.2 });
    at(shadow(rbox(1.8, 0.7, 3.8, 0.3, col)), 0, 0.65, 0, g);
    at(shadow(rbox(1.6, 0.65, 2.0, 0.28, col)), 0, 1.25, -0.2, g);
    at(rbox(1.62, 0.45, 1.6, 0.2, paint(0x9fd8ff, { roughness: 0.1, metalness: 0.3 })), 0, 1.27, -0.2, g);
    for (const sx of [-0.85, 0.85]) for (const sz of [-1.2, 1.2]) {
      const wh = cyl(0.36, 0.36, 0.26, 14, paint(0x222831));
      wh.rotation.z = Math.PI / 2;
      at(wh, sx, 0.36, sz, g);
    }
    for (const sx of [-0.55, 0.55]) at(rbox(0.36, 0.18, 0.06, 0.05, glow(0xfff4cc, 1.2)), sx, 0.75, 1.9, g);
    return g;
  }
  for (let i = 0; i < 7; i++) {
    const dir = i % 2 ? 1 : -1;
    const g = makeCar();
    scene.add(g);
    cars.push({ g, dir, x: mrnd(-190, 44), z: dir > 0 ? 76 : 72, speed: mrnd(6, 9), stop: 0 });
  }
  function updateCars(dt) {
    for (const c of cars) {
      c.x += c.dir * c.speed * dt;
      if (c.dir > 0 && c.x > 44) c.x = -192;
      if (c.dir < 0 && c.x < -192) c.x = 44;
      const fade = Math.min(1, (c.dir > 0 ? 44 - c.x : c.x + 192) / 4, (c.dir > 0 ? c.x + 192 : 44 - c.x) / 4);
      c.g.scale.setScalar(Math.max(0.01, fade));
      c.g.position.set(c.x, 0.02, c.z);
      c.g.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
  }

  /* ---------------------------------------------------- update */
  function update(realDt) {
    const dt = realDt * S.speed;
    if (dt <= 0) { updateBags(); return; }
    S.time += dt;
    if (S.auto) {
      S.nextAuto -= dt;
      if (S.nextAuto <= 0) {
        S.nextAuto = mrnd(14, 22);
        if (orders.length < 6) placeOrder();
      }
    }
    updateKitchens(dt);
    S.dispatchT = (S.dispatchT ?? 0) - dt;
    if (S.dispatchT <= 0) { S.dispatchT = 1; dispatch(); }
    for (const d of drones) updateDrone(d, dt);
    updateActors(dt);
    updatePeople(dt);
    updateCars(dt);
    updateBags();
    // anéis de carga da central
    drones.forEach((d) => {
      const m = d.slot.charge.material;
      m.emissiveIntensity = d.state === 'charging' ? 0.8 + Math.sin(S.time * 5) * 0.6 : d.state === 'idle' ? 1.1 : 0.2;
    });
  }

  return {
    drones, orders, stats, restaurants, homes,
    update, placeOrder, dispatch,
    get time() { return S.time; },
    get speed() { return S.speed; },
    set speed(v) { S.speed = v; },
    get auto() { return S.auto; },
    set auto(v) { S.auto = v; },
    clockText: () => brasiliaTime(true),
    fmtDuration,
    kgText
  };
}
