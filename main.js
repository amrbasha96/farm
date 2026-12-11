import * as THREE from './three.module.min.js?v=23';
import { Game, CROPS, GOODS, PRODUCTS } from './game.js?v=23';
import { buildWorld, PLOTS } from './world.js?v=23';
import { clamp, lerp } from './util.js?v=23';
import { Audio } from './audio.js?v=23';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbcd2e6);
scene.fog = new THREE.Fog(0xc9d9e4, 34, 76);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
const target = new THREE.Vector3(-0.35, 0.9, 2.55);
const cam = { az: 0, el: 0.92, dist: 19.4 };

// ---- light ----
const hemi = new THREE.HemisphereLight(0xd6e6f7, 0x7a6440, 0.72);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2b8, 2.5);
sun.position.set(-9, 13, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -13; sun.shadow.camera.right = 13;
sun.shadow.camera.top = 15; sun.shadow.camera.bottom = -9;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 46;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.022;
sun.shadow.radius = 2.4;
scene.add(sun);
scene.add(new THREE.AmbientLight(0xfff0d8, 0.18));

const game = new Game();
const world = buildWorld(scene);

// ---------------------------------------------------------------- HUD refs
const $ = (id) => document.getElementById(id);
const coinsEl = $('coins'), lvlEl = $('lvl'), xpEl = $('xpbar'), xpTxt = $('xptxt'), eggsEl = $('eggs');
const labelsEl = $('labels'), sheetEl = $('sheet'), shTitle = $('sh-title'), shBody = $('sh-body');
const toastsEl = $('toasts');

function toast(msg) {
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = msg;
  toastsEl.appendChild(d);
  setTimeout(() => d.remove(), 1900);
}

function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return m + ':' + String(s % 60).padStart(2, '0');
}

function refreshHud() {
  coinsEl.textContent = game.s.coins.toLocaleString('en-US');
  if (eggsEl) eggsEl.textContent = game.s.inv.egg;
  if (world.basket && world.basket.setEggs) world.basket.setEggs(game.s.inv.egg);
  if (waterEl) {
    waterEl.textContent = WATER.carrying ? '1' : '0';
    waterEl.parentElement.classList.toggle('dry', !WATER.carrying);
  }
  lvlEl.textContent = game.s.level;
  const need = game.xpFor(game.s.level);
  xpEl.style.width = Math.min(100, (game.s.xp / need) * 100) + '%';
  xpTxt.textContent = game.s.xp + '/' + need;
}

game.onLevelUp = (lvl) => { toast('مستوى جديد: ' + lvl); refreshHud(); };

// ---------------------------------------------------------------- pills
const pills = [];
function makePill(cls) {
  const d = document.createElement('div');
  d.className = 'pill ' + (cls || '');
  labelsEl.appendChild(d);
  return d;
}
world.plots.forEach((pl) => {
  const el = makePill();
  el.addEventListener('click', (e) => { e.stopPropagation(); onPlotTap(pl.id); });
  pills.push({ el, world: new THREE.Vector3(pl.group.position.x, 1.35, pl.group.position.z), kind: 'plot', id: pl.id, last: '' });
});
world.animals.forEach((a) => {
  const el = makePill('ripe');
  pills.push({ el, world: new THREE.Vector3(a.home.x, 1.15, a.home.z), kind: 'animal', id: a.id, last: '' });
});
const wellPill = makePill('water');
wellPill.addEventListener('click', (e) => { e.stopPropagation(); drawWater(); });
pills.push({ el: wellPill, world: new THREE.Vector3(-3.35, 3.05, 2.5), kind: 'well', last: '' });

const facPill = makePill('water');
facPill.addEventListener('click', (e) => { e.stopPropagation(); openSheet('factory'); });
pills.push({ el: facPill, world: new THREE.Vector3(world.factory.x, 3.15, world.factory.z), kind: 'factory', last: '' });

const cartPill = makePill('ripe');
cartPill.addEventListener('click', (e) => { e.stopPropagation(); openSheet('market'); });
pills.push({ el: cartPill, world: new THREE.Vector3(), kind: 'cart', last: '' });

function onPlotTap(id) {
  const st = game.plotStatus(id);
  if (st.kind === 'empty') return openSheet('seeds', id);
  if (st.kind === 'growing' && st.needsWater) {
    if (WATER.carrying) pourOn(id);
    else if (WATER.busy) toast('استنى الجردل يطلع');
    else toast('خد جردل ماية من البير');
    return;
  }
  if (st.kind === 'ripe') {
    const r = game.harvest(id);
    if (r) { Audio.play('harvest'); toast('+' + r.qty + ' ' + CROPS[r.crop].ar); refreshHud(); }
    else toast('المخزن مليان');
  }
}


// milking takes three taps in a row: each one squirts, and the jar fills a third
const MILK = { taps: 0, t: 0, last: 0 };
const TAP_MS = 2800;
function cowJar() {
  const c = world.animals.find((a) => a.id === 'cow-1');
  return c && c.jar ? c.jar : null;
}
function setJar(part) {
  const j = cowJar();
  if (!j) return;
  if (part <= 0) {
    j.group.visible = false; j.level = 0; j.target = 0;
    j.milk.scale.y = 0.001; j.milkTop.visible = false;
    j.stream.visible = false; j.splash.visible = false;
    return;
  }
  j.group.visible = true;
  j.target = Math.min(1, part / 3);
  j.pourT = 0;
  j.stream.visible = true;
  j.splash.visible = true;
}

// the jar fills toward its target and the pour runs for a moment on every tap
function updateJar(dt) {
  const j = cowJar();
  if (!j || !j.group.visible) return;
  j.level += (j.target - j.level) * Math.min(1, dt * 7);
  const h = Math.max(0.001, j.level);
  j.milk.scale.y = h;
  j.milk.position.y = 0.03 + (j.milkMax * h) / 2;
  j.milkTop.visible = h > 0.03;
  j.milkTop.position.y = 0.032 + j.milkMax * h;
  j.pourT += dt;
  const p = j.pourT;
  if (p < 0.55) {
    const top = 0.52, bottom = j.milkTop.position.y + 0.008;
    const len = Math.max(0.06, top - bottom);
    j.stream.visible = true;
    j.stream.scale.y = len;
    j.stream.position.y = bottom + len / 2;
    j.stream.material.opacity = 0.9 * Math.min(1, (0.55 - p) * 6);
    j.splash.visible = true;
    j.splash.position.y = bottom + 0.005;
    const k = (p / 0.55) % 1;
    j.splash.scale.setScalar(0.55 + k * 1.7);
    j.splash.material.opacity = 0.6 * (1 - k);
  } else {
    j.stream.visible = false;
    j.splash.visible = false;
  }
}

// he asked for the animals to speak at random and only when he collects something:
// never on a plain tap, and not on every single collection
const VOICE = { cow: 0, hen: 0 };
function animalVoice(name, chance, rate) {
  if (Math.random() > chance) return false;
  VOICE[name] = performance.now();
  Audio.play(name, { rate: rate || 0.94 + Math.random() * 0.12 });
  return true;
}

pills.filter((p) => p.kind === 'animal').forEach((p) => {
  p.el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (p.id === 'cow-1') {
      const now = performance.now();
      if (now - MILK.last < 260) return; // one tap per press, however many handlers fire
      MILK.last = now;
      if (now - MILK.t > TAP_MS) MILK.taps = 0;
      MILK.t = now;
      if (!game.animalReady(p.id)) { toast('لسه مش وقت الحلب'); return; }
      MILK.taps += 1;
      setJar(MILK.taps);
      Audio.play('milk', { rate: 0.96 + Math.random() * 0.08 });
      if (MILK.taps < 3) { toast('كمّل الحلب ' + MILK.taps + '/3'); return; }
      const got = game.collectAnimal(p.id);
      MILK.taps = 0;
      if (got) { animalVoice('cow', 0.7, 1.03); toast('+2 لبن'); refreshHud(); }
      setTimeout(() => setJar(0), 1500);
      return;
    }
    const got = game.collectAnimal(p.id);
    const spoke = got ? animalVoice('hen', 0.65) : false;
    if (got) { setTimeout(() => Audio.play('egg'), spoke ? 150 : 0); toast('+1 بيضة'); refreshHud(); }
  }, true);
});

// ---------------------------------------------------------------- water: the well fills the bucket
const WATER = { carrying: false, busy: false, phase: '', t: 0 };
const waterEl = document.getElementById('water');

function drawWater() {
  if (WATER.busy || WATER.carrying) return;
  WATER.busy = true; WATER.phase = 'down'; WATER.t = 0;
  world.well.bucketWater.visible = false;
  world.well.bucketWater.scale.setScalar(0.2);
}

const splashes = [];
function splash(x, z) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.3, 26),
    new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.09, z);
  scene.add(m);
  splashes.push({ m, t: 0 });
}

function pourOn(id) {
  const pl = world.plots.find((q) => q.id === id);
  if (!pl) return;
  WATER.carrying = false;
  Audio.play('pour');
  pl.wet.material.opacity = 0.55;
  splash(pl.group.position.x, pl.group.position.z);
  const ok = game.water(id);
  if (ok) toast('اتسقت');
  refreshHud();
}

// ---------------------------------------------------------------- the goods cart
const cart = world.cart;
const CART = { state: 'away', t: 0, load: {}, PARK: { x: 0.7, z: 8.9 }, AWAY: { x: 17.5, z: 10.4 },
  FACT: { x: 2.35, z: -3.05 }, FACTORY: { x: 2.45, z: -5.05 },
  ROUTE: [{ x: 0.7, z: 8.9 }, { x: -2.6, z: 7.6 }, { x: -2.6, z: -2.6 }, { x: 2.35, z: -3.05 }] };
cart.group.position.set(CART.AWAY.x, 0, CART.AWAY.z);
cart.group.rotation.y = Math.PI;

function cartTotal() { return Object.keys(CART.load).reduce((n, k) => n + CART.load[k] * GOODS[k].sell, 0); }
function cartCount() { return Object.keys(CART.load).reduce((n, k) => n + CART.load[k], 0); }

function callCart() {
  if (CART.state !== 'away') return false;
  CART.state = 'arriving'; CART.t = 0;
  cart.group.visible = true;
  cart.group.position.set(CART.AWAY.x, 0, CART.AWAY.z);
  toast('العربة جاية');
  return true;
}

function loadIntoCart(key) {
  const q = game.s.inv[key] || 0;
  if (!q) return false;
  game.s.inv[key] = 0;
  CART.load[key] = (CART.load[key] || 0) + q;
  game.save();
  refreshHud();
  return true;
}

function sendCart() {
  if (CART.state !== 'loading' || !cartCount()) return false;
  CART.state = 'leaving'; CART.t = 0;
  closeSheet();
  return true;
}

// ---------------------------------------------------------------- the factory
function setCrate(on) { if (cart.crate) cart.crate.visible = !!on; }

function startFactoryTrip(key) {
  if (!game.canMake(key)) return false;
  const r = PRODUCTS[key];
  for (const k of Object.keys(r.in)) game.s.inv[k] -= r.in[k];
  game.s.factory = { key, t0: 0, dur: r.ms, waiting: true };
  game.save();
  refreshHud();
  CART.state = 'toFactory'; CART.t = 0; CART.path = null;
  cart.group.visible = true;
  cart.group.position.set(CART.PARK.x, 0, CART.PARK.z);
  setCrate(true);
  closeSheet();
  toast('العربة رايحة المصنع');
  return true;
}

function factoryBackTrip() {
  CART.state = 'fromFactory'; CART.t = 0; CART.path = null;
  cart.group.visible = true;
  cart.group.position.set(CART.FACT.x, 0, CART.FACT.z);
  setCrate(true);
}

// ---------------------------------------------------------------- sheets
function openSheet(kind, arg) {
  sheetEl.classList.remove('hidden');
  if (kind === 'seeds') {
    shTitle.textContent = 'اختار بذرة';
    shBody.innerHTML = '<div class="grid"></div>';
    const grid = shBody.firstChild;
    for (const k of Object.keys(CROPS)) {
      const c = CROPS[k];
      const b = document.createElement('button');
      b.className = 'seed';
      b.disabled = game.s.coins < c.cost;
      b.innerHTML = '<div class="t"><span>' + c.ar + '</span><span>' + c.cost + '</span></div>' +
        '<div class="m">بينضج في ' + Math.round(c.ms / 60000 * 10) / 10 + ' دقيقة</div>' +
        '<div class="s"><span>بيتباع ب ' + c.sell + '</span><b>+' + c.xp + ' خبرة</b></div>';
      b.addEventListener('click', () => {
        if (game.plant(arg, k)) {
          toast('زرعت ' + c.ar); closeSheet(); refreshHud();
        } else toast('مش معاك فلوس كفاية');
      });
      grid.appendChild(b);
    }
  } else if (kind === 'market') {
    shTitle.textContent = 'السوق';
    shBody.innerHTML = '';
    const here = CART.state === 'loading';
    let any = false;
    for (const k of Object.keys(GOODS)) {
      const q = game.s.inv[k] || 0;
      if (q) any = true;
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = '<div class="nm">' + GOODS[k].ar + '<div class="sub">' + q + ' في المخزن</div></div>' +
        '<div class="price">' + GOODS[k].sell + ' للواحدة</div>';
      const btn = document.createElement('button');
      btn.className = 'btn ghost';
      btn.disabled = !q || !here;
      btn.textContent = here ? 'حمّل' : 'استنى العربة';
      btn.addEventListener('click', () => { if (here && loadIntoCart(k)) openSheet('market'); });
      row.appendChild(btn);
      shBody.appendChild(row);
    }
    const all = document.createElement('button');
    all.className = 'btn'; all.style.cssText = 'width:100%;margin:14px 0 4px';
    if (here) {
      all.textContent = cartCount() ? 'سافر بالعربة (+' + cartTotal() + ')' : 'حمّل حاجة الأول';
      all.disabled = !cartCount();
      all.addEventListener('click', () => { sendCart(); });
    } else {
      all.textContent = CART.state === 'away' ? 'نادي العربة' : 'العربة في السكة';
      all.disabled = CART.state !== 'away';
      all.addEventListener('click', () => { if (callCart()) closeSheet(); });
    }
    shBody.appendChild(all);
    const note = document.createElement('div');
    note.style.cssText = 'text-align:center;margin-top:8px;opacity:.8;font-size:13px';
    note.textContent = cartCount() ? 'في العربة ' + cartCount() + ' حاجة بـ ' + cartTotal() + ' جنيه' : (any ? 'العربة بتنادي على البضاعة' : 'المخزن فاضي');
    shBody.appendChild(note);
  } else if (kind === 'factory') {
    shTitle.textContent = 'المصنع';
    shBody.innerHTML = '';
    const st = game.factoryStatus();
    if (st) {
      const p = PRODUCTS[st.key];
      const box2 = document.createElement('div');
      box2.className = 'q';
      box2.innerHTML = '<div style="flex:1"><div style="font-size:13.5px;font-weight:700">بينعمل: ' + p.ar + '</div>' +
        '<div class="bar"><i style="width:' + (st.prog * 100) + '%"></i></div></div>' +
        '<div style="text-align:center;font-size:12px">' + (st.ready ? 'خلص' : fmt(st.left)) + '</div>';
      shBody.appendChild(box2);
    }
    for (const k of Object.keys(PRODUCTS)) {
      const p = PRODUCTS[k];
      const ins = Object.keys(p.in).map((g2) => p.in[g2] + ' ' + GOODS[g2].ar).join(' + ');
      const raw = Object.keys(p.in).reduce((n, g2) => n + p.in[g2] * GOODS[g2].sell, 0);
      const have = Object.keys(p.in).every((g2) => (game.s.inv[g2] || 0) >= p.in[g2]);
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = '<div class="nm">' + p.ar + '<div class="sub">' + ins + ' ← بيتباع ب ' + p.sell + '</div></div>' +
        '<div class="price">+' + (p.sell - raw) + '</div>';
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.textContent = st ? 'مشغول' : (have ? 'شغّل' : 'ناقص');
      btn.disabled = !!st || !have;
      btn.addEventListener('click', () => { if (startFactoryTrip(k)) { /* trip runs */ } });
      row.appendChild(btn);
      shBody.appendChild(row);
    }
    const note = document.createElement('div');
    note.style.cssText = 'text-align:center;margin-top:10px;opacity:.8;font-size:12.5px';
    note.textContent = 'العربة بتاخد البضاعة للمصنع وترجع بالحاجة المصنّعة';
    shBody.appendChild(note);
  } else if (kind === 'store') {
    shTitle.textContent = 'المخزن';
    shBody.innerHTML = '';
    let any = false;
    for (const k of Object.keys(GOODS)) {
      const q = game.s.inv[k] || 0; if (!q) continue; any = true;
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = '<div class="nm">' + GOODS[k].ar + '<div class="sub">يتسوّى بـ ' + q * GOODS[k].sell + ' جنيه</div></div><div class="price">' + q + '</div>';
      shBody.appendChild(row);
    }
    if (!any) shBody.innerHTML = '<div class="empty">المخزن فاضي. احصد واجمع الأول.</div>';
  } else if (kind === 'quests') {
    shTitle.textContent = 'المهام';
    shBody.innerHTML = '';
    for (const q of game.s.quests) {
      const have = Math.min(q.goal, q.get(game.s));
      const done = have >= q.goal;
      const row = document.createElement('div');
      row.className = 'q';
      row.innerHTML = '<div style="flex:1"><div style="font-size:13.5px;font-weight:700">' + q.ar + '</div>' +
        '<div class="bar"><i style="width:' + (have / q.goal) * 100 + '%"></i></div></div>' +
        '<div style="text-align:center;font-size:11px;opacity:.7">' + have + '/' + q.goal + '</div>';
      const b = document.createElement('button');
      b.className = 'btn'; b.textContent = q.claimed ? 'اتاخدت' : '+' + q.reward;
      b.disabled = q.claimed || !done;
      b.addEventListener('click', () => {
        const got = game.claimQuest(q.id);
        if (got) { toast('+' + got + ' جنيه'); refreshHud(); openSheet('quests'); }
      });
      row.appendChild(b);
      shBody.appendChild(row);
    }
  }
}
function closeSheet() { sheetEl.classList.add('hidden'); }
$('sh-close').addEventListener('click', closeSheet);
sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });
document.querySelectorAll('#dock button').forEach((b) => {
  b.addEventListener('click', () => openSheet(b.dataset.sheet));
});

// ---------------------------------------------------------------- camera control
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, downX: e.clientX, downY: e.clientY, az: cam.az, el: cam.el, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
  cam.az = clamp(drag.az - dx * 0.004, -0.55, 0.55);
  cam.el = clamp(drag.el + dy * 0.003, 0.62, 1.12);
});
canvas.addEventListener('pointerup', () => {
  const d = drag; drag = null;
  if (d && d.moved < 8 && d.y && window.__tapEgg) window.__tapEgg(d.x, d.y);
});
canvas.addEventListener('pointercancel', () => { drag = null; });
let pinch = null;
canvas.addEventListener('touchstart', (e) => {
  if (e.touches.length === 2) pinch = { d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), dist: cam.dist };
}, { passive: true });
canvas.addEventListener('touchmove', (e) => {
  if (e.touches.length === 2 && pinch) {
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    cam.dist = clamp(pinch.dist * (pinch.d / d), 9, 20);
  }
}, { passive: true });
canvas.addEventListener('touchend', () => { pinch = null; });

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function placeCamera() {
  const ce = Math.cos(cam.el), se = Math.sin(cam.el);
  camera.position.set(
    target.x + Math.sin(cam.az) * cam.dist * ce,
    target.y + se * cam.dist,
    target.z + Math.cos(cam.az) * cam.dist * ce
  );
  camera.lookAt(target);
}

// where a hen may stand: the open yard, away from the plots and the buildings
const YARD = { x0: -5.6, x1: 5.6, z0: -1.2, z1: 7.8 };
const BLOCKED = [{ x: -2.75, z: -4.7, r: 3.3 }, { x: -3.95, z: -1.25, r: 2.3 }, { x: -3.35, z: 2.5, r: 1.6 }, { x: 5.15, z: 6.45, r: 2.6 }];
function henSpot(home) {
  for (let i = 0; i < 14; i++) {
    const x = YARD.x0 + Math.random() * (YARD.x1 - YARD.x0);
    const z = YARD.z0 + Math.random() * (YARD.z1 - YARD.z0);
    let ok = true;
    for (const b of BLOCKED) if (Math.hypot(x - b.x, z - b.z) < b.r) { ok = false; break; }
    if (ok) for (const pl of world.plots) if (Math.hypot(x - pl.group.position.x, z - pl.group.position.z) < 1.9) { ok = false; break; }
    if (ok) return new THREE.Vector3(x, 0, z);
  }
  return new THREE.Vector3(home.x, 0, home.z);
}

// the sprite art looks to the left, so when she walks to the right on screen we
// mirror her: that way she always goes head first instead of tail first
const _camRight = new THREE.Vector3();
function facingSign(dx, dz, prev) {
  _camRight.setFromMatrixColumn(camera.matrixWorld, 0);
  const along = dx * _camRight.x + dz * _camRight.z;
  if (Math.abs(along) < 0.15) return prev || 1;
  return along > 0 ? -1 : 1;
}

// where an egg is laid: somewhere open in the farm, well away from the hen, and
// on ground he can see and tap. It stays there until he picks it up.
function eggSpot(from) {
  for (let i = 0; i < 24; i++) {
    const p = henSpot(from);
    if (Math.hypot(p.x - from.x, p.z - from.z) > 1.4) return p;
  }
  return henSpot(from);
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
const ambient = { t: 0, next: 9 + Math.random() * 10 };
let frameMs = 16.7, frames = 0, acc = 0;
let started = false;

function updatePills(now) {
  const w = window.innerWidth, h = window.innerHeight;
  const v = new THREE.Vector3();
  for (const p of pills) {
    let text = '', cls = 'pill';
    if (p.kind === 'plot') {
      const st = game.plotStatus(p.id);
      if (st.kind === 'empty') { text = 'ازرع'; cls += ' plant tap'; }
      else if (st.kind === 'growing' && st.needsWater) { text = 'اسقي'; cls += ' water tap'; }
      else if (st.kind === 'growing') { text = fmt(st.left); cls += ' wait'; }
      else { text = 'احصد'; cls += ' ripe tap'; }
      p.world.y = st.kind === 'empty' ? 0.75 : 1.45;
    } else if (p.kind === 'well') {
      text = WATER.carrying ? 'الجردل معاك' : (WATER.busy ? 'بيتعبى...' : 'املأ جردل');
      cls = WATER.carrying ? 'pill water wait' : 'pill water tap';
    } else if (p.kind === 'factory') {
      const st = game.factoryStatus();
      if (!st) { text = 'المصنع'; cls = 'pill water tap'; }
      else if (st.ready) { text = 'استلم'; cls = 'pill ripe tap'; }
      else { text = fmt(st.left); cls = 'pill wait'; }
    } else if (p.kind === 'cart') {
      if (CART.state !== 'loading') { p.el.style.display = 'none'; continue; }
      text = cartCount() ? 'حمّل (' + cartCount() + ')' : 'حمّل';
      cls = 'pill ripe tap';
      p.world.set(cart.group.position.x, 2.1, cart.group.position.z);
    } else {
      const a = world.stations[p.id];
      const ready = game.animalReady(p.id);
      if (!ready) { p.el.style.display = 'none'; continue; }
      text = p.id === 'cow-1' ? (MILK.taps ? 'احلب ' + MILK.taps + '/3' : 'احلب') : 'اجمع';
      cls = 'pill ripe tap';
      p.world.set(a.group.position.x, (a.group.userData.h || 1) + 0.35, a.group.position.z);
    }
    p.el.style.display = '';
    if (text !== p.last) { p.el.textContent = text; p.last = text; }
    if (p.el.className !== cls) p.el.className = cls;
    v.copy(p.world).project(camera);
    if (v.z > 1) { p.el.style.display = 'none'; continue; }
    p.el.style.left = ((v.x * 0.5 + 0.5) * w) + 'px';
    p.el.style.top = ((-v.y * 0.5 + 0.5) * h) + 'px';
  }
}

function animate() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  const now = Date.now();

  placeCamera();

  // crops
  world.plots.forEach((pl) => {
    const st = game.plotStatus(pl.id);
    if (st.kind === 'empty') { if (pl.mesh) { pl.holder.remove(pl.mesh); pl.mesh = null; pl.crop = null; } return; }
    if (pl.crop !== st.crop) {
      if (pl.mesh) pl.holder.remove(pl.mesh);
      pl.mesh = new THREE.Mesh(world.geos[st.crop], world.cropMats[st.crop]);
      pl.mesh.castShadow = true; pl.mesh.receiveShadow = true;
      pl.holder.add(pl.mesh);
      pl.crop = st.crop;
    }
    const g = game.growth(pl.id);
    const s = 0.34 + 0.66 * g;
    pl.holder.scale.set(0.7 + 0.3 * g, s, 0.7 + 0.3 * g);
    pl.holder.rotation.y = cam.az * 0.9;
    if (pl.mesh) pl.mesh.material.opacity = 1;
  });

  // billboards face the camera, and idle
  world.props.forEach((g, i) => {
    g.rotation.y = cam.az + Math.sin(t * 0.5 + g.userData.sway) * 0.02;
    const m = g.children[0];
    if (m) m.rotation.z = Math.sin(t * 0.8 + g.userData.sway) * 0.006;
  });
  // tapping an egg collects it: it lifts and hops toward the basket
  const _ray = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  function tapEgg(cx, cy) {
    // screen-space hit test: a thumb-sized radius around each egg on the ground
    const r = canvas.getBoundingClientRect();
    const R = 52;
    let best = null, bestD = R;
    world.animals.forEach((a) => {
      if (a.kind !== 'hen' || !a.eggMesh || a.eggMesh.userData.hop !== undefined) return;
      const v = a.eggMesh.position.clone(); v.y += 0.2; v.project(camera);
      const sx = r.left + (v.x * 0.5 + 0.5) * r.width;
      const sy = r.top + (-v.y * 0.5 + 0.5) * r.height;
      const d = Math.hypot(sx - cx, sy - cy);
      if (d < bestD) { bestD = d; best = a; }
    });
    if (best) { best.eggMesh.userData.hop = 0; return true; }
    return false;
  }
  window.__tapEgg = tapEgg;
  window.__eggScreen = () => world.animals.filter((a) => a.kind === 'hen' && a.eggMesh).map((a) => {
    const v = a.eggMesh.position.clone(); v.y += 0.22; v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, hop: a.eggMesh.userData.hop };
  });

  // the cart drives in, waits while he loads it, then drives off and the coins land
  if (CART.state === 'arriving' || CART.state === 'leaving') {
    CART.t += dt;
    const k = Math.min(1, CART.t / 2.4);
    const e = k * k * (3 - 2 * k);
    const from = CART.state === 'arriving' ? CART.AWAY : CART.PARK;
    const to = CART.state === 'arriving' ? CART.PARK : CART.AWAY;
    cart.group.position.x = from.x + (to.x - from.x) * e;
    cart.group.position.z = from.z + (to.z - from.z) * e;
    const dir = to.x > from.x ? 1 : -1;
    cart.group.rotation.y = dir > 0 ? Math.PI : 0;
    cart.wheels.forEach((w) => { w.rotation.z -= dt * 5.5 * dir; });
    if (k >= 1) {
      if (CART.state === 'arriving') {
        CART.state = 'loading';
        toast('العربة وصلت، حمّل البضاعة');
      } else {
        const got = cartTotal();
        const n = cartCount();
        CART.state = 'away';
        cart.group.visible = false;
        CART.load = {};
        if (got) {
          game.s.coins += got;
          game.s.stats.sold += n;
          game.addXp(Math.round(n * 1.5));
          game.save();
          refreshHud();
          toast('+' + got + ' جنيه');
        }
      }
    }
  }

  // the factory: the cart carries goods in, the works run, the cart brings it back
  if (CART.state === 'toFactory' || CART.state === 'fromFactory') {
    // the cart drives the farm path out to the factory and back again
    if (!CART.path) {
      CART.path = CART.state === 'toFactory' ? CART.ROUTE.slice() : CART.ROUTE.slice().reverse();
      CART.idx = 0;
      cart.group.position.set(CART.path[0].x, 0, CART.path[0].z);
    }
    const goal = CART.path[CART.idx + 1];
    if (goal) {
      const dx = goal.x - cart.group.position.x, dz = goal.z - cart.group.position.z;
      const d = Math.hypot(dx, dz);
      const step = Math.min(d, 3.4 * dt);
      if (d > 0.02) {
        cart.group.position.x += (dx / d) * step;
        cart.group.position.z += (dz / d) * step;
        const dir = dx >= 0 ? 1 : -1;
        cart.group.rotation.y = dir > 0 ? Math.PI : 0;
        cart.wheels.forEach((w) => { w.rotation.z -= dt * 5.5 * dir; });
      }
      if (d <= 0.06) CART.idx++;
    } else {
      CART.path = null;
      if (CART.state === 'toFactory') {
        const f = game.s.factory;
        if (f && f.waiting) { f.t0 = game.now; f.waiting = false; game.save(); }
        CART.state = 'away'; cart.group.visible = false; setCrate(false);
        toast('المصنع بدأ يشتغل');
      } else {
        CART.state = 'away'; cart.group.visible = false; setCrate(false);
        const got = game.collectFactory();
        if (got) {
          Audio.play('harvest');
          toast('+' + got.qty + ' ' + PRODUCTS[got.item].ar);
          refreshHud();
        } else toast('المخزن مليان');
      }
    }
  }
  if (world.factory) {
    const st = game.factoryStatus();
    const puffing = !!st && !st.ready;
    world.factory.smoke.forEach((s, i) => {
      s.visible = puffing;
      if (!puffing) return;
      const ph = ((t * 0.45 + i / 3) % 1);
      s.position.y = 0.3 + 2.15 + ph * 1.5;
      s.position.x = (i - 1) * 0.12 + Math.sin(t * 1.4 + i) * 0.06;
      s.scale.setScalar(0.55 + ph * 0.9);
      s.material.opacity = 0.3 * (1 - ph);
    });
  }
  // the batch is ready: send the cart to fetch it
  if (CART.state === 'away') {
    const st = game.factoryStatus();
    if (st && st.ready) factoryBackTrip();
  }

  // a rooster now and then, and nothing before the first tap
  if (!Audio.muted) {
    ambient.t += dt;
    if (ambient.t > ambient.next) { ambient.t = 0; ambient.next = 24 + Math.random() * 22; Audio.play('rooster'); }
  }

  // the bucket on the rope
  if (WATER.busy) {
    const W = world.well;
    WATER.t += dt;
    if (WATER.phase === 'down') {
      const k = Math.min(1, WATER.t / 1.1);
      W.bucket.position.y = W.top + (W.low - W.top) * k;
      if (k >= 1) { WATER.phase = 'fill'; WATER.t = 0; Audio.play('fill'); }
    } else if (WATER.phase === 'fill') {
      W.bucketWater.visible = true;
      W.bucketWater.scale.setScalar(0.25 + 0.75 * Math.min(1, WATER.t / 1.1));
      if (WATER.t > 1.6) { WATER.phase = 'up'; WATER.t = 0; }
    } else if (WATER.phase === 'up') {
      const k = Math.min(1, WATER.t / 1.1);
      W.bucket.position.y = W.low + (W.top - W.low) * k;
      if (k >= 1) {
        WATER.busy = false; WATER.phase = ''; WATER.carrying = true;
        refreshHud(); toast('الجردل مليان، دوس على الأرض العطشانة');
      }
    }
    W.rope.scale.y = Math.max(0.03, W.ropeTop - W.bucket.position.y);
    W.rope.position.y = (W.ropeTop + W.bucket.position.y) / 2;
  }
  for (let i = splashes.length - 1; i >= 0; i--) {
    const sp = splashes[i];
    sp.t += dt;
    const k = sp.t / 0.65;
    sp.m.scale.setScalar(1 + k * 3.2);
    sp.m.material.opacity = Math.max(0, 0.9 * (1 - k));
    if (k >= 1) { scene.remove(sp.m); sp.m.geometry.dispose(); sp.m.material.dispose(); splashes.splice(i, 1); }
  }
  world.plots.forEach((pl) => {
    if (pl.wet && pl.wet.material.opacity > 0) pl.wet.material.opacity = Math.max(0, pl.wet.material.opacity - dt * 0.022);
  });

  updateJar(dt);

  // eggs the hens leave on the ground until he taps them
  if (world.makeEgg) {
    world.animals.forEach((a, i) => {
      if (a.kind !== 'hen') return;
      const sid = a.id;
      const ready = game.animalReady(sid);
      if (ready && !a.eggMesh) {
        a.eggMesh = world.makeEgg();
        const spot = eggSpot(a.group.position);
        a.eggMesh.position.set(spot.x, 0, spot.z);
        scene.add(a.eggMesh);
      } else if (!ready && a.eggMesh) {
        scene.remove(a.eggMesh); a.eggMesh = null;
      } else if (ready && a.eggMesh) {
        const eg = a.eggMesh;
        if (eg.userData.hop !== undefined) {
          eg.userData.hop += dt;
          const k = Math.min(1, eg.userData.hop / 0.5);
          const bx = world.basket ? world.basket.position.x : a.group.position.x;
          const bz = world.basket ? world.basket.position.z : a.group.position.z;
          eg.position.x += (bx - eg.position.x) * Math.min(1, dt * 4);
          eg.position.z += (bz - eg.position.z) * Math.min(1, dt * 4);
          eg.position.y = Math.sin(k * Math.PI) * 0.75;
          const sc = 1 - k * 0.35;
          eg.scale.set(sc, sc, sc);
          if (k >= 1) {
            game.collectAnimal(sid);
            const spoke = animalVoice('hen', 0.65, 1.03);
            setTimeout(() => Audio.play('egg'), spoke ? 150 : 0);
            scene.remove(eg); a.eggMesh = null;
            refreshHud();
            toast('+1 بيضة');
          }
        }
        // once it is on the ground the egg stays exactly where she laid it
      }
    });
  }
  world.animals.forEach((a, i) => {
    a.t += dt;
    if (a.kind === 'hen') {
      // a hen walks a little, stops, pecks at the ground, then walks on
      if (!a.ai) a.ai = { mode: 'walk', timer: 2.4 + Math.random() * 3, speed: 0.34 + Math.random() * 0.12 };
      const ai = a.ai;
      ai.timer -= dt;
      if (ai.timer <= 0) {
        if (ai.mode === 'walk') {
          ai.mode = Math.random() < 0.62 ? 'peck' : 'idle';
          ai.timer = 1.6 + Math.random() * 2.6;
        } else {
          ai.mode = 'walk';
          ai.timer = 3.5 + Math.random() * 4.5;
          a.target.copy(henSpot(a.home));
        }
      }
      const dx = a.target.x - a.group.position.x, dz = a.target.z - a.group.position.z;
      const dist = Math.hypot(dx, dz);
      const moving = ai.mode === 'walk' && dist > 0.10;
      if (moving) {
        const stepLen = Math.min(dist, ai.speed * dt);
        a.group.position.x += (dx / dist) * stepLen;
        a.group.position.z += (dz / dist) * stepLen;
        a.faceSign = facingSign(dx / dist, dz / dist, a.faceSign);
      }
      const pecking = ai.mode === 'peck';
      const peckAmt = pecking ? 0.5 + 0.5 * Math.sin(t * 3.1 + a.phase * 3) : 0;
      const gait = moving ? Math.abs(Math.sin(t * 4.4 + a.phase)) : 0;
      const baseY = (a.group.userData.h || 0.5) / 2;
      a.mesh.rotation.x = peckAmt * 0.30;
      a.mesh.rotation.z = moving ? Math.sin(t * 4.4 + a.phase) * 0.026 : Math.sin(t * 0.9 + a.phase) * 0.006;
      a.mesh.position.y = baseY + gait * 0.020 - peckAmt * 0.015;
      a.mesh.position.z = peckAmt * 0.045;
    } else if (a.kind === 'cow') {
      // cow: wander slowly, then stop and put her head down to graze
      if (a.t > 7 + a.phase) {
        a.t = 0;
        a.target.set(a.home.x + (Math.random() - 0.5) * 2.4, 0, a.home.z + (Math.random() - 0.5) * 1.9);
      }
      const moving = a.group.position.distanceTo(a.target) > 0.07;
      if (moving) {
        const cdx = a.target.x - a.group.position.x, cdz = a.target.z - a.group.position.z;
        const cl = Math.hypot(cdx, cdz) || 1;
        a.faceSign = facingSign(cdx / cl, cdz / cl, a.faceSign);
      }
      a.group.position.lerp(a.target, 1 - Math.pow(0.0014, dt));
      if (!a.gs) a.gs = { t: 0, on: false };
      if (moving) { a.gs.on = false; a.gs.t = 0; }
      else {
        a.gs.t += dt;
        if (!a.gs.on && a.gs.t > 2.5) { a.gs.on = true; a.gs.t = 0; }
        else if (a.gs.on && a.gs.t > 8) { a.gs.on = false; a.gs.t = 0; }
      }
      a.graze += ((a.gs.on ? 1 : 0) - a.graze) * Math.min(1, dt * 2.6);
      const step = Math.abs(Math.sin(t * 2.7 + a.phase));
      a.group.position.y = moving ? step * 0.03 : 0;
      a.group.rotation.z = moving ? Math.sin(t * 2.7 + a.phase) * 0.012 : 0;
      // grazing: she dips her head and shifts her weight, no separate head piece
      a.mesh.rotation.z = a.graze * 0.055;
      a.mesh.position.y = (a.group.userData.h || 1.4) / 2 - a.graze * 0.06 + (moving ? step * 0.02 : 0);
      a.mesh.rotation.x = a.graze * 0.10;
    } else {
      const breathe = 1 + Math.sin(t * 1.15 + a.phase) * 0.012;
      a.mesh.scale.y = (a.mesh.userData.by || a.mesh.scale.y) * breathe;
      a.mesh.userData.by = a.mesh.userData.by || a.mesh.scale.y;
      a.mesh.rotation.z = Math.sin(t * 0.7 + a.phase) * 0.008;
    }
    a.group.rotation.y = cam.az + Math.atan2(camera.position.x - a.group.position.x, camera.position.z - a.group.position.z) * 0.35;
    if (a.mesh && a.mesh.userData.bx) a.mesh.scale.x = a.mesh.userData.bx * (a.faceSign || 1);
  });

  updatePills(now);

  // frame time
  acc += dt; frames++;
  if (acc > 0.5) { frameMs = (acc / frames) * 1000; frames = 0; acc = 0; window.__frameMs = frameMs; }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

refreshHud();
window.__game = game;
window.__cart = CART;
window.__startFactory = startFactoryTrip;
window.__setCrate = setCrate;
window.__water = WATER;
window.__Game = Game;
window.__drawWater = drawWater;
window.__pourOn = pourOn;
window.__callCart = callCart;
window.__sendCart = sendCart;
window.__world = world;
window.__cam = cam;
window.__target = target;
window.__refreshHud = refreshHud;
window.__voice = VOICE;
window.__audio = Audio;
window.__animalVoice = animalVoice;
window.__animals = world.animals;
window.__demo = (mode) => {
  // put the farm in a lived-in state for screenshots
  game.s.coins = 1240; game.s.xp = 74; game.s.level = 4;
  const plan = ['wheat', 'tomato', 'corn', 'wheat', 'corn', 'tomato'];
  plan.forEach((k, i) => {
    const p = game.station('plot-' + (i + 1));
    const c = CROPS[k];
    p.crop = k; p.dur = c.ms;
    const age = [0.99, 0.62, 0.3, 0.8, 0.15, 0.95][i];
    p.t0 = Date.now() - c.ms * age;
    p.watered = i % 2 === 0;
  });
  game.s.inv = { wheat: 9, corn: 4, tomato: 6, egg: 3, milk: 2 };
  game.s.stats = { harvested: 4, collected: 2, sold: 5, planted: 6 };
  refreshHud();
};
const params = new URLSearchParams(location.search);
if (params.get('shot')) { document.getElementById('start').classList.add('hidden'); setTimeout(() => window.__demo(), 200); }
const muteBtn = document.getElementById('mute');
if (Audio.muted) muteBtn.classList.add('off-state');
muteBtn.addEventListener('click', () => {
  const muted = Audio.toggle();
  muteBtn.classList.toggle('off-state', muted);
});
const musicBtn = document.getElementById('music');
musicBtn.classList.toggle('off-state', !Audio.musicOn);
musicBtn.addEventListener('click', () => {
  const on = Audio.toggleMusic();
  musicBtn.classList.toggle('off-state', !on);
  toast(on ? 'الموسيقى شغالة' : 'الموسيقى مقفولة');
});

document.getElementById('go').addEventListener('click', () => {
  document.getElementById('start').classList.add('hidden');
  Audio.init();
});

// a phone call, a locked screen or a blocked start can leave the sound asleep:
// any touch and any return to the page tries to wake it again
['pointerdown', 'touchstart', 'keydown'].forEach((ev) => {
  window.addEventListener(ev, () => Audio.unlock(), { passive: true });
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) Audio.unlock(); });
window.__renderer = renderer;
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // when a new build takes over, reload once so this page runs the new code and not the copy it opened with
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
window.__ready = true;
requestAnimationFrame(animate);
