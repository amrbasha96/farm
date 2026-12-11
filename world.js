import * as THREE from './three.module.min.js?v=23';
import { tex, normalFrom, blobShadow, maskCanvas, canvasTex, mulberry32 } from './util.js?v=23';

const A = './';
const R = mulberry32(20261210);

export const PLOTS = [
  { x: -1.35, z: -0.5 }, { x: 1.35, z: -0.5 },
  { x: -1.35, z: 2.5 },  { x: 1.35, z: 2.5 },
  { x: -1.35, z: 5.4 },  { x: 1.35, z: 5.4 },
];

const CROP_IMG = { wheat: A + 'wheat.webp', corn: A + 'corn.webp', tomato: A + 'tomato.webp' };
const CROP_ASPECT = { wheat: 540 / 360, corn: 540 / 360, tomato: 1 };

function std(o) { return new THREE.MeshStandardMaterial(o); }

export function buildWorld(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const api = { root, plots: [], animals: [], props: [], sky: null };

  // ---------------- materials ----------------
  const grassMap = tex(A + 'grass.webp', { rx: 9, ry: 9 });
  const grass = std({ map: grassMap, normalMap: normalFrom(A + 'grass.webp', 1.1), normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.97, color: 0xf2f0e6 });
  const dirt = std({ map: tex(A + 'dirt.webp', { rx: 6, ry: 6 }), normalMap: normalFrom(A + 'dirt.webp', 1.4), normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.98 });
  // the plots are fellahi clay: red Nile silt, clodded, not flat brown dirt
  const soil = std({ map: tex(A + 'clay.webp', { rx: 2.2, ry: 2.2 }), normalMap: normalFrom(A + 'clay.webp', 1.5), normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.94, metalness: 0.02, color: 0xffffff });
  const wood = std({ map: tex(A + 'wood.webp', { rx: 2, ry: 1 }), normalMap: normalFrom(A + 'wood.webp', 1.2), roughness: 0.88 });
  const woodDark = std({ map: tex(A + 'wood.webp', { rx: 1, ry: 1 }), normalMap: normalFrom(A + 'wood.webp', 1.2), roughness: 0.9, color: 0x9a7550 });
  const tiles = std({ map: tex(A + 'tiles.webp', { rx: 3, ry: 2 }), normalMap: normalFrom(A + 'tiles.webp', 1.5), roughness: 0.82 });
  const stone = std({ map: tex(A + 'stone.webp', { rx: 2, ry: 1 }), normalMap: normalFrom(A + 'stone.webp', 1.4), roughness: 0.93 });
  const straw = std({ color: 0xd9b972, roughness: 1 });
  const iron = std({ color: 0x4a4640, roughness: 0.62, metalness: 0.55 });
  const glassMat = std({ color: 0x2b2a24, roughness: 0.28, metalness: 0.2 });

  function box(w, h, d, mat, x, y, z, ry = 0, parent = root) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }
  function cyl(rt, rb, h, mat, x, y, z, seg = 14, parent = root) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }

  // ---------------- ground ----------------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90, 1, 1), grass);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // painted dirt paths + stone yard, feathered into the grass
  const MASK = 1024, SPAN = 26, CX = 0, CZ = 2.2;
  const toPx = (v) => ((v + SPAN / 2) / SPAN) * MASK;
  const W = (v) => (v / SPAN) * MASK;
  const pathMask = maskCanvas(MASK, (ctx) => {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = W(1.55);
    ctx.beginPath();
    ctx.moveTo(toPx(-3.2 - CX), toPx(-2.9 - CZ));
    ctx.lineTo(toPx(-2.4 - CX), toPx(0.6 - CZ));
    ctx.lineTo(toPx(-2.6 - CX), toPx(7.6 - CZ));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(toPx(-2.6 - CX), toPx(0.9 - CZ));
    ctx.lineTo(toPx(2.7 - CX), toPx(0.9 - CZ));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(toPx(2.4 - CX), toPx(0.9 - CZ));
    ctx.lineTo(toPx(3.4 - CX), toPx(-2.2 - CZ));
    ctx.stroke();
    ctx.beginPath(); // yard in front of the barn
    ctx.ellipse(toPx(-3.2 - CX), toPx(-1.6 - CZ), W(2.1), W(1.5), 0.1, 0, 7);
    ctx.fill();
  }, 14);

  const decal = new THREE.Mesh(
    new THREE.PlaneGeometry(SPAN, SPAN),
    std({ map: tex(A + 'dirt.webp', { rx: 13, ry: 13 }), alphaMap: canvasTex(pathMask, { srgb: false }), transparent: true, roughness: 0.97, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  decal.rotation.x = -Math.PI / 2;
  decal.position.set(CX, 0.012, CZ);
  decal.receiveShadow = true;
  root.add(decal);

  // large soft colour variation so the lawn is not one flat green
  const gvC = document.createElement('canvas');
  gvC.width = gvC.height = 512;
  const gvx = gvC.getContext('2d');
  const gcols = ['rgba(124,152,62,', 'rgba(88,118,44,', 'rgba(158,168,86,', 'rgba(72,102,40,', 'rgba(140,150,70,'];
  for (let i = 0; i < 34; i++) {
    const x = R() * 512, y = R() * 512, r = 55 + R() * 165;
    const g = gvx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, gcols[i % 5] + '0.5)');
    g.addColorStop(1, gcols[i % 5] + '0)');
    gvx.fillStyle = g; gvx.beginPath(); gvx.arc(x, y, r, 0, 7); gvx.fill();
  }
  const gv = new THREE.Mesh(new THREE.PlaneGeometry(30, 30),
    new THREE.MeshBasicMaterial({ map: canvasTex(gvC), transparent: true, depthWrite: false, opacity: 0.85 }));
  gv.rotation.x = -Math.PI / 2; gv.position.set(CX, 0.006, CZ);
  root.add(gv);

  // baked ambient occlusion where things meet the ground
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = aoCanvas.height = MASK;
  const actx = aoCanvas.getContext('2d');
  actx.clearRect(0, 0, MASK, MASK);
  const aoSpots = [
    [-3.05, -4.6, 3.2], [3.95, -1.9, 2.0], [-3.7, 2.7, 1.6], [5.5, -4.2, 2.2], [-5.5, -3.4, 2.0],
    [0, 2.6, 5.6],
  ];
  for (const [x, z, r] of aoSpots) {
    const g = actx.createRadialGradient(toPx(x - CX), toPx(z - CZ), 1, toPx(x - CX), toPx(z - CZ), (r / SPAN) * MASK);
    g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(0.55, 'rgba(0,0,0,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = g; actx.beginPath();
    actx.arc(toPx(x - CX), toPx(z - CZ), (r / SPAN) * MASK, 0, 7); actx.fill();
  }
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN),
    new THREE.MeshBasicMaterial({ map: canvasTex(aoCanvas), transparent: true, depthWrite: false, opacity: 0.85 }));
  ao.rotation.x = -Math.PI / 2; ao.position.set(CX, 0.02, CZ);
  root.add(ao);

  // ---------------- barn ----------------
  const barn = new THREE.Group();
  barn.position.set(-2.75, 0, -4.7); barn.rotation.y = 0.09; root.add(barn);
  const BW = 4.2, BD = 3.0, WH = 2.45, RH = 1.05;
  box(BW + 0.3, 0.42, BD + 0.3, stone, 0, 0.21, 0, 0, barn);
  box(BW, WH, BD, wood, 0, 0.42 + WH / 2, 0, 0, barn);
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.22, WH, 0.22, woodDark, sx * (BW / 2 - 0.02), 0.42 + WH / 2, sz * (BD / 2 - 0.02), 0, barn);
  // gable ends
  for (const sz of [-1, 1]) {
    const s = new THREE.Shape();
    s.moveTo(-BW / 2, 0); s.lineTo(BW / 2, 0); s.lineTo(0, RH); s.closePath();
    const g = new THREE.Mesh(new THREE.ShapeGeometry(s), wood);
    g.position.set(0, 0.42 + WH, sz * (BD / 2 - 0.01));
    if (sz < 0) g.rotation.y = Math.PI;
    g.castShadow = true; g.receiveShadow = true; barn.add(g);
  }
  // roof slabs
  const slope = Math.hypot(BW / 2 + 0.35, RH);
  const ang = Math.atan2(RH, BW / 2 + 0.35);
  for (const sx of [-1, 1]) {
    const m = box(slope, 0.14, BD + 0.75, tiles, sx * (BW / 4 + 0.09), 0.42 + WH + RH / 2 + 0.02, 0, 0, barn);
    m.rotation.z = -sx * ang;
  }
  box(0.22, 0.13, BD + 0.8, woodDark, 0, 0.42 + WH + RH + 0.02, 0, 0, barn);
  // door
  box(1.25, 1.95, 0.08, woodDark, 0, 0.42 + 0.975, BD / 2 + 0.03, 0, barn);
  box(1.45, 0.1, 0.12, woodDark, 0, 0.42 + 1.98, BD / 2 + 0.05, 0, barn);
  box(0.1, 2.0, 0.12, woodDark, 0.66, 0.42 + 1.0, BD / 2 + 0.05, 0, barn);
  box(0.1, 2.0, 0.12, woodDark, -0.66, 0.42 + 1.0, BD / 2 + 0.05, 0, barn);
  // windows
  for (const sx of [-1, 1]) {
    box(0.62, 0.62, 0.07, glassMat, sx * 1.35, 0.42 + 1.65, BD / 2 + 0.03, 0, barn);
    box(0.76, 0.09, 0.1, woodDark, sx * 1.35, 0.42 + 1.98, BD / 2 + 0.06, 0, barn);
    box(0.76, 0.09, 0.1, woodDark, sx * 1.35, 0.42 + 1.32, BD / 2 + 0.06, 0, barn);
    box(0.09, 0.76, 0.1, woodDark, sx * 1.35 - 0.35, 0.42 + 1.65, BD / 2 + 0.06, 0, barn);
    box(0.09, 0.76, 0.1, woodDark, sx * 1.35 + 0.35, 0.42 + 1.65, BD / 2 + 0.06, 0, barn);
  }
  // hay bales and crates by the barn
  cyl(0.5, 0.5, 0.9, straw, -2.3, 0.45, -2.5, 14).rotation.z = Math.PI / 2;
  cyl(0.5, 0.5, 0.9, straw, -2.3, 1.35, -2.5, 14).rotation.z = Math.PI / 2;
  box(0.8, 0.7, 0.8, woodDark, -1.1, 0.35, -2.7, 0.2);
  box(0.66, 0.55, 0.66, woodDark, -1.15, 1.0, -2.75, -0.15);
  cyl(0.34, 0.34, 0.85, woodDark, -0.2, 0.42, -2.9, 12);
  cyl(0.36, 0.36, 0.06, iron, -0.2, 0.86, -2.9, 12);

  // ---------------- chicken coop ----------------
  const coop = new THREE.Group();
  coop.position.set(-3.95, 0, -1.25); coop.rotation.y = 0.22; root.add(coop);
  box(2.5, 0.24, 2.0, stone, 0, 0.12, 0, 0, coop);
  box(2.2, 1.15, 1.7, wood, 0, 0.24 + 0.575, 0, 0, coop);
  const cr = box(2.7, 0.12, 2.2, tiles, 0, 0.24 + 1.35, 0.06, 0, coop);
  cr.rotation.x = 0.16;
  box(0.62, 0.62, 0.06, glassMat, 0, 0.24 + 0.5, 0.86, 0, coop);
  box(0.5, 0.1, 0.3, woodDark, 0, 0.3, 0.95, 0, coop).rotation.x = 0.2;
  // wire run
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    box(0.07, 0.85, 0.07, woodDark, Math.cos(a) * 1.7, 0.42, Math.sin(a) * 1.5, 0, coop);
  }

  // ---------------- well ----------------
  const well = new THREE.Group();
  well.position.set(-3.35, 0, 2.5); root.add(well);
  const wb = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.92, 1.0, 20, 1, true), stone);
  wb.position.y = 0.5; wb.castShadow = wb.receiveShadow = true; well.add(wb);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.09, 8, 22), stone);
  rim.rotation.x = Math.PI / 2; rim.position.y = 1.0; rim.castShadow = true; well.add(rim);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.82, 24), std({ color: 0x2f9fdd, roughness: 0.06, metalness: 0.28, emissive: 0x0d3550, emissiveIntensity: 0.5 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.72; well.add(water);
  for (const sx of [-1, 1]) box(0.12, 1.5, 0.12, woodDark, sx * 0.72, 1.75, 0, 0, well);
  const wr = box(1.7, 0.1, 1.3, tiles, 0, 2.5, 0, 0, well); wr.rotation.x = 0;
  box(1.55, 0.09, 0.09, woodDark, 0, 2.2, 0, 0, well);
  const bucket = cyl(0.17, 0.13, 0.28, woodDark, 0, 1.62, 0.02, 12, well);
  const bucketWater = new THREE.Mesh(new THREE.CircleGeometry(0.145, 16),
    std({ color: 0x3aa8e6, roughness: 0.05, metalness: 0.3, emissive: 0x14507a, emissiveIntensity: 0.7 }));
  bucketWater.rotation.x = -Math.PI / 2; bucketWater.position.y = 0.115; bucketWater.visible = false;
  bucket.add(bucketWater);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), std({ color: 0x8a7346, roughness: 1 }));
  rope.position.set(0, 2.05, 0.02); well.add(rope);
  const ropeTop = 2.2;
  api.well = { group: well, bucket, bucketWater, rope, ropeTop, top: 1.62, low: 0.30, tilt: 0 };

  // ---------------- fences ----------------
  const fenceMat = woodDark;
  function fenceRun(x1, z1, x2, z2, group = root) {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
    const n = Math.max(1, Math.round(len / 1.7));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      box(0.13, 1.0, 0.13, fenceMat, x1 + dx * t, 0.5, z1 + dz * t, 0, group);
    }
    for (const y of [0.42, 0.78]) {
      const m = box(len, 0.09, 0.06, fenceMat, x1 + dx / 2, y, z1 + dz / 2, 0, group);
      m.rotation.y = Math.atan2(dx, dz) + Math.PI / 2;
    }
  }
  fenceRun(-6.6, 6.9, 6.6, 6.9);
  fenceRun(-6.6, -5.6, -6.6, 6.9);
  fenceRun(6.6, -5.6, 6.6, 6.9);
  fenceRun(2.9, -3.2, 6.2, -3.2);
  fenceRun(2.9, -3.2, 2.9, -1.4);

  // ---------------- trees ----------------
  function billboard(url, h, x, z, opts = {}) {
    const g = new THREE.Group();
    const img = new Image(); img.src = url;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      std({ map: tex(url), transparent: true, alphaTest: 0.42, roughness: 0.95, side: THREE.DoubleSide, color: opts.tint || 0xffffff })
    );
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    const setSize = () => {
      const ar = (img.naturalWidth || 1) / (img.naturalHeight || 1);
      m.scale.set(h * ar, h, 1);
      m.position.y = h / 2;
    };
    if (img.complete) setSize(); else img.onload = setSize;
    g.position.set(x, 0, z);
    g.userData.sway = R() * 6.28;
    root.add(g);
    api.props.push(g);
    return g;
  }
  billboard(A + 'palm.webp', 7.0, 5.5, -4.2);
  billboard(A + 'palm.webp', 6.2, -5.5, -3.4);
  billboard(A + 'tree.webp', 5.2, -4.9, 5.2);
  billboard(A + 'tree.webp', 4.6, 5.1, 5.6);
  billboard(A + 'tree.webp', 4.6, 5.3, 2.3);

  // distant tree line so the top of the frame is not bare lawn
  billboard(A + 'tree.webp', 6.4, -3.0, -10.5);
  billboard(A + 'tree.webp', 5.6, 1.6, -11.2);
  billboard(A + 'palm.webp', 8.0, 4.6, -10.0);
  billboard(A + 'tree.webp', 5.0, -6.4, -9.4);

  // ---------------- crop plots ----------------
  const cropMats = {};
  for (const k of Object.keys(CROP_IMG)) {
    cropMats[k] = std({ map: tex(CROP_IMG[k]), transparent: true, alphaTest: 0.4, roughness: 0.92, side: THREE.DoubleSide, color: 0xffffff });
  }
  function cropGeometry(aspect) {
    const pos = [], uv = [], idx = [], nrm = [];
    const w = 0.86, h = 0.86 * aspect;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const cx = (c - 1) * 0.82, cz = (r - 1) * 0.82;
      const yaw = (R() - 0.5) * 0.5;
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      const base = pos.length / 3;
      const quad = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
      const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (let i = 0; i < 4; i++) {
        const [qx, qy] = quad[i];
        pos.push(cx + qx * ca, qy, cz + qx * sa);
        nrm.push(0, 0, 1);
        uv.push(uvs[i][0], uvs[i][1]);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  const geos = {};
  for (const k of Object.keys(CROP_ASPECT)) geos[k] = cropGeometry(CROP_ASPECT[k]);

  PLOTS.forEach((p, i) => {
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    root.add(g);
    // tilled bed
    const bed = box(2.35, 0.045, 2.35, soil, 0, 0.0225, 0, 0, g);
    bed.receiveShadow = true; bed.castShadow = false;
    const holder = new THREE.Group();
    holder.position.y = 0.045;
    g.add(holder);
    const wet = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x3d1f12, transparent: true, opacity: 0, roughness: 0.2, metalness: 0.16, depthWrite: false }));
    wet.rotation.x = -Math.PI / 2; wet.position.y = 0.05; g.add(wet);
    api.plots.push({ group: g, holder, index: i, id: 'plot-' + (i + 1), mesh: null, crop: null, wet });
  });

  // ---------------- animals ----------------
  function animal(url, len, x, z, kind, poseUrl, id) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const img = new Image(); img.src = url;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), std({
      map: tex(url), transparent: true, alphaTest: 0.42, roughness: 0.92, side: THREE.DoubleSide,
      color: 0xfff3e2, emissive: 0x2a1f14, emissiveMap: tex(url), emissiveIntensity: 0.35,
    }));
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    const setSize = () => {
      const ar = (img.naturalWidth || 1) / (img.naturalHeight || 1);
      m.scale.set(len, len / ar, 1);
      m.position.y = len / ar / 2;
      m.userData.bx = len;
      g.userData.h = len / ar;
    };
    if (img.complete) setSize(); else img.onload = setSize;
    let poseMesh = null;
    if (poseUrl) {
      const pim = new Image();
      pim.onload = () => {
        poseMesh = new THREE.Mesh(m.geometry, std({ map: tex(poseUrl), transparent: true, alphaTest: 0.42, roughness: 0.92, side: THREE.DoubleSide, color: 0xfff3e2, emissive: 0x2a1f14, emissiveMap: tex(poseUrl), emissiveIntensity: 0.35 }));
        poseMesh.castShadow = true; poseMesh.receiveShadow = true;
        poseMesh.scale.copy(m.scale); poseMesh.position.copy(m.position);
        poseMesh.visible = false;
        g.add(poseMesh);
      };
      pim.src = poseUrl;
    }
    // contact shadow
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(len * 1.15, len * 0.8),
      new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.5 }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; g.add(sh);
    root.add(g);
    const a = { group: g, mesh: m, kind, id, phase: R() * 6.28, home: new THREE.Vector3(x, 0, z), t: R() * 10, target: new THREE.Vector3(x, 0, z),
      get pose() { return poseMesh; } };
    api.animals.push(a);
    return a;
  }
  // one-piece cow: a single sprite, so no seam can open at the neck at any size
  function cowWhole(url, len, x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const t = tex(url);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      std({ map: t, transparent: true, alphaTest: 0.35, roughness: 0.92, side: THREE.DoubleSide, color: 0xfff3e2, emissive: 0x2a1f14, emissiveMap: t, emissiveIntensity: 0.35 }));
    m.castShadow = true; m.receiveShadow = true; g.add(m);
    const img = new Image();
    const setSize = () => {
      const ar = (img.naturalWidth || 560) / (img.naturalHeight || 425);
      const L = len, Hh = len / ar;
      m.scale.set(L, Hh, 1); m.position.set(0, Hh / 2, 0);
      m.userData.bx = L;
      g.userData.h = Hh;
    };
    img.onload = setSize; img.src = url;
    if (img.complete) setSize();
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(len * 1.15, len * 0.8),
      new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.5 }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; g.add(sh);
    // the milk jar: a clay jar that sits on the ground under her while she is milked.
    // milk runs from the udder into it on each tap and the level rises in three steps.
    const jar = new THREE.Group();
    const jarMat = std({ color: 0xb9793f, roughness: 0.72, metalness: 0.02 });
    const jarDark = std({ color: 0x9c5f2c, roughness: 0.8 });
    const prof = [[0.035, 0.0], [0.115, 0.012], [0.155, 0.05], [0.178, 0.11], [0.183, 0.17],
                  [0.168, 0.235], [0.128, 0.285], [0.098, 0.318], [0.092, 0.35], [0.104, 0.372], [0.112, 0.382]];
    const jarPts = prof.map(([r, y]) => new THREE.Vector2(r, y));
    const jarBody = new THREE.Mesh(new THREE.LatheGeometry(jarPts, 22), jarMat);
    jarBody.castShadow = true; jarBody.receiveShadow = true; jar.add(jarBody);
    const jarInner = new THREE.Mesh(new THREE.LatheGeometry(jarPts.map(([r, y]) => new THREE.Vector2(r * 0.93, y)), 22), jarDark);
    jarInner.position.y = 0.004; jar.add(jarInner);
    // handle
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.017, 8, 14, Math.PI * 1.25), jarMat);
    handle.rotation.y = Math.PI / 2; handle.rotation.z = -0.5;
    handle.position.set(0.17, 0.29, 0); handle.castShadow = true; jar.add(handle);
    // the milk inside: a column that grows out of the bottom, with a lit surface on top
    const milkMat = new THREE.MeshStandardMaterial({ color: 0xfdfaf0, roughness: 0.35, metalness: 0 });
    const milkTopMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0 });
    const milkMax = 0.255;
    const jarMilk = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.135, milkMax, 20), milkMat);
    jarMilk.position.y = 0.03 + milkMax / 2; jarMilk.scale.y = 0.001; jar.add(jarMilk);
    const milkTop = new THREE.Mesh(new THREE.CircleGeometry(0.152, 20), milkTopMat);
    milkTop.rotation.x = -Math.PI / 2; milkTop.position.y = 0.03; milkTop.visible = false; jar.add(milkTop);
    // the pour: a thin stream from the udder, plus a splash where it lands
    const streamMat = new THREE.MeshBasicMaterial({ color: 0xfffdf5, transparent: true, opacity: 0.85, depthWrite: false });
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.018, 1, 8), streamMat);
    stream.visible = false; jar.add(stream);
    const splash = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.075, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
    splash.rotation.x = -Math.PI / 2; splash.visible = false; jar.add(splash);
    jar.position.set(0.30, 0.0, 0.30);
    jar.visible = false;
    g.add(jar);
    root.add(g);
    const a = { group: g, mesh: m, kind: 'cow', id: 'cow-1', phase: R() * 6.28, home: new THREE.Vector3(x, 0, z),
      t: R() * 10, target: new THREE.Vector3(x, 0, z), graze: 0, pose: null,
      jar: { group: jar, milk: jarMilk, milkTop, stream, splash, level: 0, target: 0, pourT: 9, milkMax } };
    api.animals.push(a);
    return a;
  }
  cowWhole(A + 'cow-full.webp', 1.95, 2.62, 1.05);
  animal(A + 'hen.webp', 0.68, 2.35, 3.35, 'hen', null, 'hen-1');
  animal(A + 'hen.webp', 0.64, 2.7, 4.15, 'hen', null, 'hen-2');
  animal(A + 'hen.webp', 0.62, 2.2, 4.6, 'hen', null, 'hen-3');

  // ---------------- eggs and the wicker basket ----------------
  const eggMat = std({ color: 0xf7f0e2, roughness: 0.62, metalness: 0 });
  const eggLit = std({ map: tex(A + 'egg.webp', { rx: 1, ry: 1 }), color: 0xfffaf0, roughness: 0.52, metalness: 0, emissive: 0x3a3020, emissiveIntensity: 0.10 });
  const eggGeo = new THREE.SphereGeometry(0.17, 16, 14);
  const eggHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  function makeEgg() {
    const g = new THREE.Group();
    const m = new THREE.Mesh(eggGeo, eggMat);
    m.scale.set(1, 1.3, 1); m.position.y = 0.17 * 1.3;
    m.castShadow = true; m.receiveShadow = true; g.add(m);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), eggHitMat);
    hit.position.y = 0.22; g.add(hit);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.26),
      new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.45 }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; g.add(sh);
    return g;
  }
  // the big egg coop: a proper caged crate you can see the eggs inside, big
  // enough to be a feature of the yard. Collected eggs fly to it.
  const basketG = new THREE.Group();
  basketG.position.set(-0.15, 0, -2.45);
  const CW = 2.45, CD = 1.75, CH = 2.0;    // wide, deep, tall enough for three egg tiers
  // stone plinth and a wooden tray floor
  box(CW + 0.24, 0.14, CD + 0.24, stone, 0, 0.07, 0, 0, basketG);
  box(CW, 0.1, CD, woodDark, 0, 0.19, 0, 0, basketG);
  const strawLit = std({ color: 0xe9cf92, roughness: 1 });
  box(CW - 0.2, 0.07, CD - 0.2, strawLit, 0, 0.26, 0, 0, basketG);
  // corner posts and top rails
  const PX = CW / 2 - 0.08, PZ = CD / 2 - 0.08, PY = 0.24 + CH;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.15, CH, 0.15, woodDark, sx * PX, 0.24 + CH / 2, sz * PZ, 0, basketG);
  box(CW, 0.14, 0.14, woodDark, 0, PY, PZ, 0, basketG).castShadow = false;
  box(CW, 0.14, 0.14, woodDark, 0, PY, -PZ, 0, basketG).castShadow = false;
  box(0.14, 0.14, CD, woodDark, PX, PY, 0, 0, basketG).castShadow = false;
  box(0.14, 0.14, CD, woodDark, -PX, PY, 0, 0, basketG).castShadow = false;
  box(CW, 0.1, 0.1, wood, 0, 0.62, PZ, 0, basketG);
  box(CW, 0.1, 0.1, wood, 0, 0.62, -PZ, 0, basketG);
  // the wire bars, all the way round: thin and bright so the inside stays open
  const wire = std({ color: 0xbdae94, roughness: 0.42, metalness: 0.55 });
  const barGeo = new THREE.CylinderGeometry(0.026, 0.026, CH - 0.42, 6);
  const barY = 0.24 + 0.2 + (CH - 0.42) / 2;
  const nx = 9, nz = 6;
  for (let i = 1; i < nx; i++) {
    const x = -PX + (2 * PX * i) / nx;
    for (const sz of [-1, 1]) { const b = new THREE.Mesh(barGeo, wire); b.position.set(x, barY, sz * PZ); basketG.add(b); }
  }
  for (let i = 1; i < nz; i++) {
    const z = -PZ + (2 * PZ * i) / nz;
    for (const sx of [-1, 1]) { const b = new THREE.Mesh(barGeo, wire); b.position.set(sx * PX, barY, z); basketG.add(b); }
  }
  // open top: a few thin bars over the opening instead of a solid roof, so the
  // top row of eggs stays visible from the game camera above
  const topBar = new THREE.CylinderGeometry(0.026, 0.026, CD - 0.1, 6);
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Mesh(topBar, wire);
    b.rotation.x = Math.PI / 2;
    b.position.set(-CW / 2 + 0.16 + i * ((CW - 0.32) / 4), PY, 0);
    b.castShadow = false;
    basketG.add(b);
  }
  // a small gate with a latch on the near side
  box(0.62, 0.86, 0.06, wood, -0.74, 0.72, PZ + 0.06, 0, basketG);
  box(0.05, 0.24, 0.05, iron, -0.5, 0.78, PZ + 0.1, 0, basketG);
  // the eggs inside the cage are the eggs he has collected: rows on the straw,
  // then a wooden tray and another row above, up to three layers. Past the cap
  // the drawing stops and the number beside the bar keeps counting.
  // the eggs he has collected sit inside the cage itself: straight horizontal
  // rows side by side, tiers stacked evenly one above the other, the whole
  // block centred in the cage and inside the rim. Big eggs, so the tiers are
  // three across and two deep; past the cap the drawing stops and the number
  // beside the bar keeps counting.
  const COLS = 3, ROWS = 2, TIERS = 3, PER = COLS * ROWS, MAX_DRAW = TIERS * PER;
  const EGG_W = 0.42, EGG_H = 0.571;
  const GAP_X = 0.14, GAP_Z = 0.14;
  const TIER_Y0 = 0.5755, TIER_STEP = 0.646;
  const eggGeo2 = new THREE.SphereGeometry(EGG_W / 2, 14, 12);
  const eggPool = [];
  const eggX = [], eggZ = [];
  for (let c = 0; c < COLS; c++) eggX.push((c - (COLS - 1) / 2) * (EGG_W + GAP_X));
  for (let r = 0; r < ROWS; r++) eggZ.push(((ROWS - 1) / 2 - r) * (EGG_W + GAP_Z));
  // slatted trays between the tiers, so the rows underneath stay visible
  const slatGeo = new THREE.BoxGeometry(CW - 0.26, 0.045, 0.09);
  const shelves = [];
  for (let T = 1; T < TIERS; T++) {
    const tray = new THREE.Group();
    tray.position.set(0, TIER_Y0 + T * TIER_STEP - EGG_H / 2 - 0.045, 0);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(slatGeo, wood);
      s.position.set(0, 0, -0.6 + i * 0.3);
      s.receiveShadow = true;
      tray.add(s);
    }
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, CD - 0.26), woodDark);
    railL.position.set(-(CW / 2 - 0.16), 0, 0); tray.add(railL);
    const railR = railL.clone(); railR.position.x = CW / 2 - 0.16; tray.add(railR);
    tray.visible = false;
    basketG.add(tray); shelves.push(tray);
  }
  for (let i = 0; i < MAX_DRAW; i++) {
    const T = Math.floor(i / PER), k = i % PER;
    const r = Math.floor(k / COLS), c = k % COLS;
    const e = new THREE.Mesh(eggGeo2, eggLit);
    e.scale.set(1, EGG_H / EGG_W, 1);
    e.position.set(eggX[c], TIER_Y0 + T * TIER_STEP, eggZ[r]);
    e.rotation.y = 0;
    e.castShadow = true; e.receiveShadow = true; e.visible = false;
    basketG.add(e); eggPool.push(e);
  }
  basketG.setEggs = (n) => {
    const draw = Math.max(0, Math.min(MAX_DRAW, n | 0));
    eggPool.forEach((e, i) => { e.visible = i < draw; });
    const tiersUsed = Math.ceil(draw / PER);
    shelves.forEach((s, i) => { s.visible = i + 1 < tiersUsed; });
  };
  basketG.setEggs(0);
  const coopLight = new THREE.PointLight(0xfff0d2, 1.5, 3.2, 2);
  coopLight.position.set(0, 1.25, 0.15);
  basketG.add(coopLight);
  const bSh = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.25, CD * 1.35),
    new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.42 }));
  bSh.rotation.x = -Math.PI / 2; bSh.position.y = 0.03; basketG.add(bSh);
  root.add(basketG);
  // ---------------- the factory: clay-walled fellahi workshop ----------------
  const mudbrick = std({ map: tex(A + 'dirt.webp', { rx: 3, ry: 2 }), normalMap: normalFrom(A + 'dirt.webp', 1.2), color: 0xd8ac77, roughness: 0.97 });
  const mudDark = std({ map: tex(A + 'dirt.webp', { rx: 2, ry: 2 }), color: 0xb98a58, roughness: 0.97 });
  const FACT = { x: 2.45, z: -5.05, ry: Math.PI - 0.26 };
  const fac = new THREE.Group();
  fac.position.set(FACT.x, 0, FACT.z); fac.rotation.y = FACT.ry; root.add(fac);
  const FW = 3.1, FD = 2.5, FH = 2.05;
  box(FW + 0.34, 0.3, FD + 0.34, stone, 0, 0.15, 0, 0, fac);
  box(FW, FH, FD, mudbrick, 0, 0.3 + FH / 2, 0, 0, fac);
  // mud plaster bands and corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.24, FH, 0.24, mudDark, sx * (FW / 2 - 0.02), 0.3 + FH / 2, sz * (FD / 2 - 0.02), 0, fac);
  box(FW + 0.06, 0.1, FD + 0.06, mudDark, 0, 0.3 + FH - 0.05, 0, 0, fac);
  // terracotta roof, shallow gable with a beam under it
  const RH2 = 0.72;
  for (const sx of [-1, 1]) {
    const slope = Math.hypot(FW / 2 + 0.3, RH2);
    const m = box(slope, 0.13, FD + 0.7, tiles, sx * (FW / 4 + 0.08), 0.3 + FH + RH2 / 2 + 0.02, 0, 0, fac);
    m.rotation.z = sx * Math.atan2(RH2, FW / 2 + 0.3);
  }
  box(0.2, 0.12, FD + 0.74, woodDark, 0, 0.3 + FH + RH2 + 0.02, 0, 0, fac);
  // door with a stone step, and a small window
  box(1.05, 1.5, 0.08, woodDark, 0, 0.3 + 0.75, -FD / 2 - 0.03, 0, fac);
  box(1.22, 0.1, 0.14, wood, 0, 0.3 + 1.53, -FD / 2 - 0.05, 0, fac);
  box(0.09, 1.56, 0.12, wood, 0, 0.3 + 0.78, -FD / 2 - 0.06, 0, fac);
  box(1.5, 0.12, 0.6, stone, 0, 0.06, -FD / 2 - 0.3, 0, fac);
  box(0.6, 0.55, 0.08, glassMat, -1.0, 0.3 + 1.45, -FD / 2 - 0.03, 0, fac);
  box(0.6, 0.55, 0.08, glassMat, 1.0, 0.3 + 1.45, -FD / 2 - 0.03, 0, fac);
  // brick chimney with a smoke plume that puffs while the works are running
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 2.2, 12), stone);
  chimney.position.set(FW / 2 - 0.45, 0.3 + FH + 0.85, FD / 2 - 0.5);
  chimney.castShadow = true; chimney.receiveShadow = true; fac.add(chimney);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 12), mudDark);
  cap.position.set(FW / 2 - 0.45, 0.3 + FH + 1.98, FD / 2 - 0.5); cap.castShadow = true; fac.add(cap);
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0xe8e2d6, transparent: true, opacity: 0.34, depthWrite: false });
  const smoke = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.2 + i * 0.06, 10, 8), smokeMat);
    p.position.set(FW / 2 - 0.45, 0.3 + FH + 2.2 + i * 0.42, FD / 2 - 0.5);
    p.visible = false; fac.add(p); smoke.push(p);
  }
  // a wooden sign over the door and sacks of produce waiting at the step
  box(1.5, 0.34, 0.07, wood, 0, 0.3 + FH - 0.32, -FD / 2 - 0.08, 0, fac);
  for (let i = 0; i < 3; i++) {
    const sack = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.42, 10), straw);
    sack.position.set(-FW / 2 - 0.35 + i * 0.42, 0.21, -FD / 2 + 0.2 + (i % 2) * 0.2);
    sack.rotation.y = i * 0.7; sack.castShadow = true; sack.receiveShadow = true; fac.add(sack);
  }
  const facSh = new THREE.Mesh(new THREE.PlaneGeometry(FW * 1.5, FD * 1.4),
    new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.42 }));
  facSh.rotation.x = -Math.PI / 2; facSh.position.y = 0.02; fac.add(facSh);
  api.factory = { group: fac, smoke, door: new THREE.Vector3(FACT.x + 0.9, 0, FACT.z + 1.6), x: FACT.x, z: FACT.z };

  // ---------------- the goods cart ----------------
  const cartG = new THREE.Group();
  cartG.visible = false;
  box(1.9, 0.16, 1.1, wood, 0, 0.62, 0, 0, cartG);
  box(1.9, 0.44, 0.09, woodDark, 0, 0.9, 0.5, 0, cartG);
  box(1.9, 0.44, 0.09, woodDark, 0, 0.9, -0.5, 0, cartG);
  box(0.09, 0.44, 1.1, woodDark, 0.95, 0.9, 0, 0, cartG);
  box(1.0, 0.09, 0.09, woodDark, 1.5, 0.56, 0.3, 0, cartG);
  box(1.0, 0.09, 0.09, woodDark, 1.5, 0.56, -0.3, 0, cartG);
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.15, 16);
  const wheelMat = std({ color: 0x3a2a1b, roughness: 0.88 });
  const wheels = [];
  [[-0.62, 0.52], [-0.62, -0.52], [0.62, 0.52], [0.62, -0.52]].forEach(([wx, wz]) => {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.42, wz);
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.x = Math.PI / 2;
    w.castShadow = true; w.receiveShadow = true;
    pivot.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.17, 10), iron);
    hub.rotation.x = Math.PI / 2; pivot.add(hub);
    cartG.add(pivot); wheels.push(pivot);
  });
  const cartSh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7),
    new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.5 }));
  cartSh.rotation.x = -Math.PI / 2; cartSh.position.y = 0.03; cartG.add(cartSh);
  root.add(cartG);
  const crate = new THREE.Group();
  box(0.62, 0.5, 0.62, wood, 0, 0.25, 0, 0, crate);
  box(0.66, 0.06, 0.66, woodDark, 0, 0.52, 0, 0, crate);
  box(0.06, 0.3, 0.06, straw, 0, 0.66, 0, 0, crate).rotation.z = 0.4;
  crate.position.set(0.1, 0.7, 0);
  crate.visible = false;
  cartG.add(crate);
  api.cart = { group: cartG, wheels, crate };

  api.makeEgg = makeEgg;
  api.basket = basketG;

  // a scatter of stones and grass tufts to break up the lawn
  for (let i = 0; i < 110; i++) {
    const x = (R() - 0.5) * 24, z = (R() - 0.5) * 22 + 2.5;
    if (Math.abs(x) < 3.1 && z > -2.4 && z < 7.4) continue;
    if (Math.abs(x) > 2.4 && x > 0 && z > -3 && z < 5.2) continue;
    const b = billboard(A + 'tuft.webp', 0.3 + R() * 0.32, x, z);
    b.userData.sway = R() * 6.28;
  }
  // the near lawn in front of the fence, so the bottom of the frame is not bare
  for (let i = 0; i < 90; i++) {
    const x = (R() - 0.5) * 30, z = 7.6 + R() * 7.5;
    const b = billboard(A + 'tuft.webp', 0.55 + R() * 0.5, x, z);
    b.userData.sway = R() * 6.28;
  }


  api.stations = {};
  api.plots.forEach((pl) => { api.stations[pl.id] = pl; });
  api.animals.forEach((an) => { api.stations[an.id] = an; });
  api.geos = geos;
  api.cropMats = cropMats;
  return api;
}
