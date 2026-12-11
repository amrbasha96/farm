// Sound for the farm: one quiet loop plus the one-shots.
// Nothing starts before a tap (browsers block audio until then), and any file that is
// missing or fails to decode is simply never played - it must never break the game.

const KEY = 'mazraa.muted';
const FILES = {
  music1: ['./music1.mp3', 0.11],
  music2: ['./music2.mp3', 0.11],
  music3: ['./music3.mp3', 0.11],
  rooster: ['./sfx-rooster.ogg', 0.72],
  cow: ['./sfx-cow.ogg', 0.68],
  harvest: ['./sfx-harvest.ogg', 0.74],
  egg: ['./sfx-egg.ogg', 0.70],
  fill: ['./sfx-water-fill.ogg', 0.70],
  pour: ['./sfx-water-pour.ogg', 0.74],
  milk: ['./sfx-milk.ogg', 0.78],
  hen: ['./sfx-hen.ogg', 0.62],
};

const MKEY = 'mazraa.music';
let stored = false, musicStored = false;
try {
  stored = localStorage.getItem(KEY) === '1';
  musicStored = localStorage.getItem(MKEY) !== '0'; // on unless he turned it off
} catch (e) {}

export const Audio = {
  ctx: null,
  master: null,
  musicGain: null,
  musicSrc: null,
  musicLast: '',
  buf: {},
  muted: stored,
  musicOn: musicStored,
  started: false,
  failed: {},
  retried: {},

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
      this.musicGain.gain.value = 0.55;
      this.musicGain.connect(this.master);
    } catch (e) {
      this.ctx = null;
      return;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    // the music tracks are only fetched if he turns music on; the effects always are
    for (const name of Object.keys(FILES)) if (name.indexOf('music') !== 0 || this.musicOn) this.load(name);
  },

  load(name) {
    const [url] = FILES[name];
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing'))))
      .then((b) => new Promise((res, rej) => this.ctx.decodeAudioData(b, res, rej)))
      .then((audio) => {
        this.buf[name] = audio;
        delete this.failed[name];
        if (name.indexOf('music') === 0) this.startMusic();
      })
      .catch(() => { this.failed[name] = true; });
  },

  startMusic() {
    if (!this.musicOn || !this.ctx || this.musicSrc) return;
    const keys = ['music1', 'music2', 'music3'].filter((k) => this.buf[k]);
    if (!keys.length) return;
    let k = keys[Math.floor(Math.random() * keys.length)];
    if (keys.length > 1) { let g = 0; while (k === this.musicLast && g++ < 12) k = keys[Math.floor(Math.random() * keys.length)]; }
    this.musicLast = k;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buf[k];
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(g);
    g.connect(this.musicGain);
    const t0 = this.ctx.currentTime, dur = src.buffer.duration;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(1, t0 + 1.5);
    g.gain.setValueAtTime(1, t0 + Math.max(1.6, dur - 2.0));
    g.gain.linearRampToValueAtTime(0, t0 + dur - 0.05);
    src.onended = () => {
      if (this.musicSrc !== src) return;
      this.musicSrc = null;
      if (this.musicOn && !this.muted) this.startMusic();
    };
    try { src.start(t0); this.musicSrc = src; } catch (e) { this.musicSrc = null; }
  },

  // the context can fall asleep (phone call, locked screen, a start tap the browser
  // did not trust). Every tap and every return to the page calls this.
  unlock() {
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  },

  play(name, opts = {}) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (!this.buf[name]) {
      // a file that failed to load gets one more try instead of staying silent forever
      if (!this.retried[name]) { this.retried[name] = true; this.load(name); }
      return;
    }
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

  setMusic(on) {
    this.musicOn = !!on;
    try { localStorage.setItem(MKEY, this.musicOn ? '1' : '0'); } catch (e) {}
    if (!this.musicOn) {
      if (this.musicSrc) { try { this.musicSrc.stop(); } catch (e) {} this.musicSrc = null; }
    } else {
      if (this.ctx && !this.buf.music) this.load('music'); else this.startMusic();
    }
  },

  toggleMusic() {
    this.setMusic(!this.musicOn);
    return this.musicOn;
  },
};
