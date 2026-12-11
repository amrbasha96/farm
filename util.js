import * as THREE from './three.module.min.js?v=23';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const loader = new THREE.TextureLoader();
const cache = new Map();

export function tex(url, { rx = 1, ry = 1, srgb = true, wrap = THREE.MirroredRepeatWrapping } = {}) {
  const key = url + '|' + rx + '|' + ry + '|' + srgb;
  if (cache.has(key)) return cache.get(key);
  const t = loader.load(url);
  t.wrapS = t.wrapT = wrap;
  t.repeat.set(rx, ry);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

export function texAsync(url, opts = {}) {
  return new Promise((res) => {
    const t = tex(url, opts);
    if (t.image && t.image.complete) return res(t);
    const img = t.image;
    if (!img) { res(t); return; }
    img.addEventListener('load', () => res(t), { once: true });
    img.addEventListener('error', () => res(t), { once: true });
  });
}

// Height/normal map derived from a photo texture's luminance. Keeps tiled surfaces from
// looking like flat wallpaper.
export function normalFrom(url, strength = 1.6, size = 256) {
  const key = 'n|' + url + '|' + strength;
  if (cache.has(key)) return cache.get(key);
  const img = new Image();
  img.src = url;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  const out = new THREE.CanvasTexture(c);
  out.wrapS = out.wrapT = THREE.MirroredRepeatWrapping;
  out.colorSpace = THREE.NoColorSpace;
  img.onload = () => {
    ctx.drawImage(img, 0, 0, size, size);
    const src = ctx.getImageData(0, 0, size, size);
    const d = src.data;
    const h = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      h[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
    }
    const res = ctx.createImageData(size, size);
    const o = res.data;
    const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
        let nx = -dx, ny = dy, nz = 1;
        const l = Math.hypot(nx, ny, nz);
        const i = (y * size + x) * 4;
        o[i] = (nx / l * 0.5 + 0.5) * 255;
        o[i + 1] = (ny / l * 0.5 + 0.5) * 255;
        o[i + 2] = (nz / l * 0.5 + 0.5) * 255;
        o[i + 3] = 255;
      }
    }
    ctx.putImageData(res, 0, 0);
    out.needsUpdate = true;
  };
  cache.set(key, out);
  return out;
}

// Soft round contact shadow, drawn under animals and props.
export function blobShadow(size = 128, inner = 0.55) {
  const key = 'blob' + size + inner;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, 'rgba(0,0,0,' + inner + ')');
  g.addColorStop(0.55, 'rgba(0,0,0,' + inner * 0.55 + ')');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

export function canvasTex(canvas, { srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Feather-edged white shape mask used as an alphaMap for ground decals.
export function maskCanvas(size, draw, blur = 10) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.filter = 'blur(' + blur + 'px)';
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  draw(ctx, size);
  ctx.restore();
  return c;
}
