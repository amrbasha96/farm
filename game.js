// Game state, economy and persistence. No rendering here.

export const CAP_DEFAULT = 240;
export const CROPS = {
  wheat:  { ar: 'قمح',   cost: 12, sell: 26, ms: 90_000,  yield: 3, xp: 8 },
  corn:   { ar: 'ذرة',   cost: 22, sell: 46, ms: 180_000, yield: 3, xp: 12 },
  tomato: { ar: 'طماطم', cost: 34, sell: 74, ms: 300_000, yield: 3, xp: 18 },
};

export const GOODS = {
  wheat:  { ar: 'قمح',    sell: 26,  icon: 'wheat' },
  corn:   { ar: 'ذرة',    sell: 46,  icon: 'corn' },
  tomato: { ar: 'طماطم',  sell: 74,  icon: 'tomato' },
  egg:    { ar: 'بيض',    sell: 19,  icon: 'egg' },
  milk:   { ar: 'لبن',    sell: 62,  icon: 'milk' },
};

// what the factory turns farm goods into: the same thing, worth more
export const PRODUCTS = {
  flour:  { ar: 'طحين',    sell: 128, ms: 45_000, xp: 22, in: { wheat: 3 },  icon: 'wheat' },
  oil:    { ar: 'زيت ذرة', sell: 224, ms: 60_000, xp: 30, in: { corn: 3 },   icon: 'corn' },
  paste:  { ar: 'صلصة',    sell: 360, ms: 75_000, xp: 40, in: { tomato: 3 }, icon: 'tomato' },
  cheese: { ar: 'جبنة',    sell: 300, ms: 60_000, xp: 34, in: { milk: 3 },   icon: 'milk' },
};
for (const k of Object.keys(PRODUCTS)) GOODS[k] = { ar: PRODUCTS[k].ar, sell: PRODUCTS[k].sell, icon: PRODUCTS[k].icon };

const HEN_MS = 55_000;
const COW_MS = 120_000;
const SAVE_KEY = 'mazraa_saeeda_v1';

const CAP = 240;

function fresh() {
  const now = Date.now();
  const stations = [];
  for (let i = 1; i <= 6; i++) stations.push({ id: 'plot-' + i, kind: 'plot', crop: null, t0: 0, dur: 0, watered: false });
  [15, 32, 46].forEach((d, i) => stations.push({ id: 'hen-' + (i + 1), kind: 'hen', t0: now + d * 1000 - HEN_MS, dur: HEN_MS }));
  stations.push({ id: 'cow-1', kind: 'cow', t0: now + 25_000 - COW_MS, dur: COW_MS });
  return {
    v: 2,
    coins: 340,
    xp: 0,
    level: 1,
    stations,
    inv: { wheat: 0, corn: 0, tomato: 0, egg: 0, milk: 0, flour: 0, oil: 0, paste: 0, cheese: 0 },
    factory: null,
    cap: CAP,
    stats: { harvested: 0, collected: 0, sold: 0, planted: 0, made: 0 },
    quests: [
      { id: 'harvest', ar: 'احصد 6 محصول', goal: 6, get: (s) => s.stats.harvested, reward: 70, claimed: false },
      { id: 'collect', ar: 'اجمع 5 من الحيوانات', goal: 5, get: (s) => s.stats.collected, reward: 90, claimed: false },
      { id: 'sell',    ar: 'بيع 10 حاجات في السوق', goal: 10, get: (s) => s.stats.sold, reward: 120, claimed: false },
      { id: 'make',    ar: 'صنّع 3 حاجات في المصنع', goal: 3, get: (s) => s.stats.made || 0, reward: 150, claimed: false },
    ],
    lastSeen: now,
  };
}

export class Game {
  constructor() {
    this.s = this.load() || fresh();
    this.dirty = false;
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return null;
      const base = fresh();
      const baseQuests = base.quests;
      const out = Object.assign(base, s, {
        inv: Object.assign({}, base.inv, s.inv || {}),
        stats: Object.assign({}, base.stats, s.stats || {}),
        cap: s.cap || CAP,
      });
      // quests keep their live getters; only the claimed flag comes from the save
      out.quests = baseQuests.map((bq) => {
        const sq = Array.isArray(s.quests) ? s.quests.find((x) => x && x.id === bq.id) : null;
        return sq ? Object.assign({}, bq, { claimed: !!sq.claimed }) : bq;
      });
      if (!Array.isArray(s.stations)) {
        // migrate a v1 save: plots[], hens[], cow
        const st = [];
        const plots = Array.isArray(s.plots) ? s.plots.slice(0, 6) : [];
        for (let i = 0; i < 6; i++) {
          const p = plots[i] || {};
          st.push({ id: 'plot-' + (i + 1), kind: 'plot', crop: p.crop || null, t0: p.t0 || 0, dur: p.dur || 0, watered: !!p.watered });
        }
        (Array.isArray(s.hens) ? s.hens : []).forEach((h, i) => st.push({ id: 'hen-' + (i + 1), kind: 'hen', t0: (h && h.readyAt ? h.readyAt : Date.now()) - HEN_MS, dur: HEN_MS }));
        if (s.cow) st.push({ id: 'cow-1', kind: 'cow', t0: (s.cow.readyAt || Date.now()) - COW_MS, dur: COW_MS });
        out.stations = st;
      }
      delete out.plots; delete out.hens; delete out.cow;
      out.v = 2;
      return out;
    } catch (e) { return null; }
  }

  save() {
    try { this.s.lastSeen = Date.now(); localStorage.setItem(SAVE_KEY, JSON.stringify(this.s)); } catch (e) {}
    this.dirty = false;
  }

  get now() { return Date.now(); }

  // ---- stations (plots and animals share one list) ----
  station(id) { return this.s.stations.find((x) => x.id === id) || null; }
  stationsOf(kind) { return this.s.stations.filter((x) => x.kind === kind); }
  plotIds() { return this.stationsOf('plot').map((x) => x.id); }
  animalIds() { return this.s.stations.filter((x) => x.kind === 'hen' || x.kind === 'cow').map((x) => x.id); }

  // ---- plots ----
  plotStatus(id) {
    const p = this.station(id);
    if (!p || p.kind !== 'plot') return { kind: 'none' };
    if (!p.crop) return { kind: 'empty' };
    const end = p.t0 + p.dur;
    const left = end - this.now;
    if (left <= 0) return { kind: 'ripe', crop: p.crop };
    return { kind: 'growing', crop: p.crop, left, needsWater: !p.watered, prog: Math.min(1, (this.now - p.t0) / p.dur) };
  }

  growth(id) {
    const p = this.station(id);
    if (!p || !p.crop) return 0;
    const t = (this.now - p.t0) / p.dur;
    return Math.max(0.28, Math.min(1, t));
  }

  plant(id, key) {
    const p = this.station(id);
    const c = CROPS[key];
    if (!p || p.kind !== 'plot' || p.crop || !c || this.s.coins < c.cost) return false;
    this.s.coins -= c.cost;
    p.crop = key; p.t0 = this.now; p.dur = c.ms; p.watered = false;
    this.s.stats.planted++;
    this.addXp(3);
    this.save();
    return true;
  }

  water(id) {
    const p = this.station(id);
    if (!p || p.kind !== 'plot' || !p.crop || p.watered) return false;
    const left = (p.t0 + p.dur) - this.now;
    if (left <= 0) return false;
    p.dur = (this.now - p.t0) + left * 0.55;
    p.watered = true;
    this.save();
    return true;
  }

  harvest(id) {
    const st = this.plotStatus(id);
    if (st.kind !== 'ripe') return null;
    const c = CROPS[st.crop];
    const put = this.addItem(st.crop, c.yield);
    if (put <= 0) return null; // barn is full
    const p = this.station(id);
    p.crop = null; p.t0 = 0; p.dur = 0; p.watered = false;
    this.s.stats.harvested++;
    this.addXp(c.xp);
    this.save();
    return { crop: st.crop, qty: put, lost: c.yield - put };
  }

  // ---- animals ----
  animalReady(id) {
    const a = this.station(id);
    return !!a && this.now >= a.t0 + a.dur;
  }

  collectAnimal(id) {
    const a = this.station(id);
    if (!a || !this.animalReady(id)) return null;
    const cow = a.kind === 'cow';
    const item = cow ? 'milk' : 'egg';
    const qty = cow ? 2 : 1;
    const put = this.addItem(item, qty);
    if (put <= 0) return null; // barn is full
    a.t0 = this.now; a.dur = cow ? COW_MS : HEN_MS;
    this.s.stats.collected++;
    this.addXp(cow ? 9 : 5);
    this.save();
    return { item, qty: put };
  }

  // ---- the factory ----
  factoryBusy() { return !!this.s.factory; }
  canMake(key) {
    const r = PRODUCTS[key];
    if (!r || this.s.factory) return false;
    return Object.keys(r.in).every((k) => (this.s.inv[k] || 0) >= r.in[k]);
  }
  startFactory(key) {
    if (!this.canMake(key)) return false;
    const r = PRODUCTS[key];
    for (const k of Object.keys(r.in)) this.s.inv[k] -= r.in[k];
    this.s.factory = { key, t0: this.now, dur: r.ms };
    this.save();
    return true;
  }
  factoryStatus() {
    const f = this.s.factory;
    if (!f) return null;
    const left = f.t0 + f.dur - this.now;
    return { key: f.key, left: Math.max(0, left), prog: Math.min(1, (this.now - f.t0) / f.dur), ready: left <= 0 };
  }
  collectFactory() {
    const st = this.factoryStatus();
    if (!st || !st.ready) return null;
    const put = this.addItem(st.key, 1);
    if (put <= 0) return null; // barn is full, the goods wait in the factory
    this.s.factory = null;
    this.s.stats.made = (this.s.stats.made || 0) + 1;
    this.addXp(PRODUCTS[st.key].xp);
    this.save();
    return { item: st.key, qty: put };
  }

  // ---- barn ----
  used() { return Object.keys(this.s.inv).reduce((n, k) => n + (this.s.inv[k] || 0), 0); }
  free() { return Math.max(0, (this.s.cap || CAP) - this.used()); }
  addItem(key, n) {
    const put = Math.min(n, this.free());
    if (put > 0) this.s.inv[key] = (this.s.inv[key] || 0) + put;
    return put;
  }

  // ---- economy ----
  sellAll() {
    let coins = 0, n = 0;
    for (const k of Object.keys(GOODS)) {
      const q = this.s.inv[k] || 0;
      if (q > 0) { coins += q * GOODS[k].sell; n += q; this.s.inv[k] = 0; }
    }
    if (!n) return 0;
    this.s.coins += coins;
    this.s.stats.sold += n;
    this.addXp(Math.round(n * 1.5));
    this.save();
    return coins;
  }

  sell(key, qty = 1) {
    const q = Math.min(qty, this.s.inv[key] || 0);
    if (q <= 0) return 0;
    this.s.inv[key] -= q;
    const coins = q * GOODS[key].sell;
    this.s.coins += coins;
    this.s.stats.sold += q;
    this.addXp(Math.round(q * 1.5));
    this.save();
    return coins;
  }

  buy(key) {
    const c = CROPS[key];
    if (!c || this.s.coins < c.cost) return false;
    this.s.coins -= c.cost;
    this.save();
    return true;
  }

  xpFor(level) { return 90 + (level - 1) * 60; }

  addXp(n) {
    this.s.xp += n;
    let up = false;
    while (this.s.xp >= this.xpFor(this.s.level)) {
      this.s.xp -= this.xpFor(this.s.level);
      this.s.level++;
      this.s.coins += 60;
      up = true;
    }
    if (up) this.onLevelUp && this.onLevelUp(this.s.level);
    this.dirty = true;
  }

  claimQuest(id) {
    const q = this.s.quests.find((x) => x.id === id);
    if (!q || q.claimed) return 0;
    if (q.get(this.s) < q.goal) return 0;
    q.claimed = true;
    this.s.coins += q.reward;
    this.save();
    return q.reward;
  }

  reset() { this.s = fresh(); this.save(); }
}
