import * as THREE from './three.module.min.js';
import { Game, CROPS, GOODS } from './game.js';
import { buildWorld, PLOTS } from './world.js';
import { clamp, lerp } from './util.js';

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
const cam = { az: 0, el: 0.85, dist: 16.9 };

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
const coinsEl = $('coins'), lvlEl = $('lvl'), xpEl = $('xpbar'), xpTxt = $('xptxt');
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
PLOTS.forEach((p, i) => {
  const el = makePill();
  el.addEventListener('click', (e) => { e.stopPropagation(); onPlotTap(i); });
  pills.push({ el, world: new THREE.Vector3(p.x, 1.35, p.z), kind: 'plot', i, last: '' });
});
world.animals.forEach((a, i) => {
  const el = makePill('ripe');
  pills.push({ el, world: new THREE.Vector3(a.home.x, 1.15, a.home.z), kind: 'animal', i, last: '' });
});

function onPlotTap(i) {
  const st = game.plotStatus(i);
  if (st.kind === 'empty') return openSheet('seeds', i);
  if (st.kind === 'growing' && st.needsWater) {
    if (game.water(i)) toast('اتسقت، هتنضج أسرع');
    return;
  }
  if (st.kind === 'ripe') {
    const r = game.harvest(i);
    if (r) { toast('+' + r.qty + ' ' + CROPS[r.crop].ar); refreshHud(); }
  }
}


// cow pill is animal 0
pills.filter((p) => p.kind === 'animal').forEach((p) => {
  p.el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (p.i === 0) { if (game.collectCow()) { toast('+2 لبن'); refreshHud(); } }
    else if (game.collectHen(p.i - 1)) { toast('+1 بيضة'); refreshHud(); }
  }, true);
});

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
    let total = 0, any = false;
    for (const k of Object.keys(GOODS)) {
      const q = game.s.inv[k] || 0;
      total += q * GOODS[k].sell; if (q) any = true;
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = '<div class="nm">' + GOODS[k].ar + '<div class="sub">' + q + ' في المخزن</div></div>' +
        '<div class="price">' + GOODS[k].sell + ' للواحدة</div>';
      const btn = document.createElement('button');
      btn.className = 'btn ghost'; btn.textContent = 'بيع'; btn.disabled = !q;
      btn.addEventListener('click', () => {
        const got = game.sell(k, q);
        if (got) { toast('+' + got + ' جنيه'); refreshHud(); openSheet('market'); }
      });
      row.appendChild(btn);
      shBody.appendChild(row);
    }
    const all = document.createElement('button');
    all.className = 'btn'; all.style.cssText = 'width:100%;margin:14px 0 4px';
    all.textContent = any ? 'بيع الكل (+' + total + ')' : 'مفيش حاجة تتباع';
    all.disabled = !any;
    all.addEventListener('click', () => {
      const got = game.sellAll();
      if (got) { toast('+' + got + ' جنيه'); refreshHud(); openSheet('market'); }
    });
    shBody.appendChild(all);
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
  drag = { x: e.clientX, y: e.clientY, az: cam.az, el: cam.el, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
  cam.az = clamp(drag.az - dx * 0.004, -0.55, 0.55);
  cam.el = clamp(drag.el + dy * 0.003, 0.62, 1.12);
});
canvas.addEventListener('pointerup', () => { drag = null; });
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

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let frameMs = 16.7, frames = 0, acc = 0;
let started = false;

function updatePills(now) {
  const w = window.innerWidth, h = window.innerHeight;
  const v = new THREE.Vector3();
  for (const p of pills) {
    let text = '', cls = 'pill';
    if (p.kind === 'plot') {
      const st = game.plotStatus(p.i);
      if (st.kind === 'empty') { text = 'ازرع'; cls += ' plant tap'; }
      else if (st.kind === 'growing' && st.needsWater) { text = 'اسقي'; cls += ' water tap'; }
      else if (st.kind === 'growing') { text = fmt(st.left); cls += ' wait'; }
      else { text = 'احصد'; cls += ' ripe tap'; }
      p.world.y = st.kind === 'empty' ? 0.75 : 1.45;
    } else {
      const a = world.animals[p.i];
      const ready = p.i === 0 ? game.cowReady() : game.henReady(p.i - 1);
      if (!ready) { p.el.style.display = 'none'; continue; }
      text = p.i === 0 ? 'احلب' : 'اجمع';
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
    const st = game.plotStatus(pl.index);
    if (st.kind === 'empty') { if (pl.mesh) { pl.holder.remove(pl.mesh); pl.mesh = null; pl.crop = null; } return; }
    if (pl.crop !== st.crop) {
      if (pl.mesh) pl.holder.remove(pl.mesh);
      pl.mesh = new THREE.Mesh(world.geos[st.crop], world.cropMats[st.crop]);
      pl.mesh.castShadow = true; pl.mesh.receiveShadow = true;
      pl.holder.add(pl.mesh);
      pl.crop = st.crop;
    }
    const g = game.growth(pl.index);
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
  world.animals.forEach((a, i) => {
    a.t += dt;
    if (a.kind === 'hen') {
      // wander a little inside the run, peck now and then
      if (a.t > 3 + a.phase) {
        a.t = 0;
        a.target.set(a.home.x + (Math.random() - 0.5) * 1.5, 0, a.home.z + (Math.random() - 0.5) * 1.3);
      }
      a.group.position.lerp(a.target, 1 - Math.pow(0.001, dt));
      const cyc = (t * 0.32 + a.phase) % 1;
      const down = cyc > 0.72;
      if (a.pose) { a.pose.visible = down; a.mesh.visible = !down; }
      const peck = down ? 1 : 0;
      a.mesh.rotation.x = peck * 0.1;
      a.mesh.position.y = (a.group.userData.h || 0.5) / 2 + Math.abs(Math.sin(t * 1.6 + a.phase)) * 0.012;
    } else {
      const cyc = (t * 0.11 + a.phase) % 1;
      const down = cyc > 0.78;
      if (a.pose) { a.pose.visible = down; a.mesh.visible = !down; }
      const breathe = 1 + Math.sin(t * 1.15 + a.phase) * 0.012;
      a.mesh.scale.y = (a.mesh.scale.y / (a.mesh.userData.by || a.mesh.scale.y)) * (a.mesh.userData.by || a.mesh.scale.y) * breathe;
      a.mesh.userData.by = a.mesh.userData.by || a.mesh.scale.y;
      a.mesh.scale.y = a.mesh.userData.by * breathe;
      a.mesh.rotation.z = Math.sin(t * 0.7 + a.phase) * 0.008;
    }
    a.group.rotation.y = cam.az + Math.atan2(camera.position.x - a.group.position.x, camera.position.z - a.group.position.z) * 0.35;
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
window.__world = world;
window.__cam = cam;
window.__demo = (mode) => {
  // put the farm in a lived-in state for screenshots
  game.s.coins = 1240; game.s.xp = 74; game.s.level = 4;
  const plan = ['wheat', 'tomato', 'corn', 'wheat', 'corn', 'tomato'];
  plan.forEach((k, i) => {
    const p = game.s.plots[i];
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
document.getElementById('go').addEventListener('click', () => document.getElementById('start').classList.add('hidden'));
window.__renderer = renderer;
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
window.__ready = true;
requestAnimationFrame(animate);
