// Sound for the farm: one quiet loop plus the one-shots.
// Nothing starts before a tap (browsers block audio until then), and any file that is
// missing or fails to decode is simply never played - it must never break the game.

const KEY = 'mazraa.muted';
const FILES = {
  music: ['28-music.ogg', 0.34],
  rooster: ['29-sfx-rooster.ogg', 0.40],
  cow: ['30-sfx-cow.ogg', 0.38],
  harvest: ['31-sfx-harvest.ogg', 0.46],
  egg: ['32-sfx-egg.ogg', 0.42],
  fill: ['33-sfx-water-fill.ogg', 0.42],
  pour: ['34-sfx-water-pour.ogg', 0.46],
};

let stored = false;
try { stored = localStorage.getItem(KEY) === '1'; } catch (e) {}

export const Audio = {
  ctx: null,
  master: null,
  musicGain: null,
  musicSrc: null,
  buf: {},
  muted: stored,
  started: false,
  failed: {},

  init() {
    if (this.started) return;
    this.started = true;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 1;
      this.musicGain.connect(this.master);
    } catch (e) {
      this.ctx = null;
      return;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    for (const name of Object.keys(FILES)) this.load(name);
  },

  load(name) {
    const [url] = FILES[name];
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing'))))
      .then((b) => new Promise((res, rej) => this.ctx.decodeAudioData(b, res, rej)))
      .then((audio) => {
        this.buf[name] = audio;
        if (name === 'music') this.startMusic();
      })
      .catch(() => { this.failed[name] = true; });
  },

  startMusic() {
    if (!this.ctx || !this.buf.music || this.musicSrc) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buf.music;
    src.loop = true;
    src.connect(this.musicGain);
    try { src.start(0); this.musicSrc = src; } catch (e) {}
  },

  play(name, opts = {}) {
    if (!this.ctx || this.muted || !this.buf[name]) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buf[name];
      src.playbackRate.value = opts.rate || 1;
      const g = this.ctx.createGain();
      g.gain.value = (FILES[name] && FILES[name][1]) || 0.4;
      src.connect(g);
      g.connect(this.master);
      src.start(0);
    } catch (e) {}
  },

  setMuted(v) {
    this.muted = !!v;
    try { localStorage.setItem(KEY, this.muted ? '1' : '0'); } catch (e) {}
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
    if (!this.muted) { this.startMusic(); if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }
  },

  toggle() {
    this.setMuted(!this.muted);
    return this.muted;
  },
};
