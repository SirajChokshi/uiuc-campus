import { keepVariant } from '../../peaceful-friendly/variants.ts';
import { FAIR } from '../../packs/quadlife/recruit.ts';
import { clamp } from '../../packs/quadlife/score.ts';
import { CROWD_IDS, CROWDS, KINDS, NEW_KINDS, PERK_IDS, PERKS, RIVALS, type CrowdId, type KindId, type NewKind, type PerkId } from './kinds.ts';

export const ROUND = { seconds: 70, half: 4, edge: 9, lane: 3.7, reach: 2.2, call: 6, cool: 4, heard: 5, run: 4.8, buzz: 6, won: 300, court: 1.5, choose: 10, dwell: 0.7 };
export const BOOTH = { x: -3, z: -2.5, r: 1.8 };
export const STAR = 160;
const BOOST: Record<CrowdId, PerkId> = { fresh: 'banner', sport: 'sneakers', study: 'megaphone' };

export type Mood = 'keen' | 'nope' | 'star';
export type State = 'away' | 'walk' | 'stop' | 'signed' | 'follow' | 'huddle';

export interface Visitor {
  i: number; crowd: CrowdId; x: number; z: number; mood: Mood; state: State;
  deaf: boolean; woken: boolean; dir: number; lane: number; speed: number; wait: number; life: number; full: number;
  tx: number; tz: number;
  v: number;
}

export interface Option { id: string; title: string; gain: string; cost: string; color: string; tint: number; x: number; z: number; crowd?: CrowdId }
export interface Choice { kind: 'court' | 'perk'; title: string; options: Option[]; left: number; at: number; dwell: number; fallback: number }

export interface Flyer { x: number; z: number; fx: number; fz: number; t: number; life: number; got: number }
export interface Order { need: Partial<Record<CrowdId, number>>; got: Record<CrowdId, number>; text: string; prize: number; left: number }
export interface Rival { x: number; z: number; v: number; name: string; club: string; short: string; color: number; prey: Visitor | null; rest: number; pitch: number; signed: number; crowd: CrowdId; dazed: number; desk: number }
export interface Judge { x: number; z: number; v: number; on: boolean; seen: number; dir: number; visits: number }

export type Event =
  | { k: 'sign'; v: Visitor; points: number; note: string }
  | { k: 'join'; v: Visitor }
  | { k: 'drop'; v: Visitor }
  | { k: 'deliver'; n: number; points: number }
  | { k: 'nope'; v: Visitor; lost: number }
  | { k: 'deaf'; v: Visitor }
  | { k: 'ring'; n: number; x: number; z: number; r: number }
  | { k: 'star'; v: Visitor }
  | { k: 'won'; crowd: CrowdId; points: number }
  | { k: 'choose'; c: Choice }
  | { k: 'chose'; c: Choice; o: Option }
  | { k: 'half' }
  | { k: 'poach'; v: Visitor }
  | { k: 'daze' }
  | { k: 'gust' }
  | { k: 'flyer'; f: Flyer; points: number }
  | { k: 'swept'; points: number }
  | { k: 'order'; o: Order }
  | { k: 'filled'; o: Order }
  | { k: 'lapsed'; o: Order }
  | { k: 'judge' }
  | { k: 'judged'; points: number; seen: number }
  | { k: 'verdict'; won: boolean; points: number };


export function switches(): Record<string, string> {
  const out: Record<string, string> = {};
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('fair');
  for (const pair of q?.split(',') ?? []) { const [k, v] = pair.split(':'); if (k && v) out[k] = v; else if (k) out.kind = k; }
  const w = (globalThis as { clubFair?: Record<string, unknown> | string }).clubFair;
  if (typeof w === 'string') out.kind = w;
  else if (w && typeof w === 'object') for (const [k, v] of Object.entries(w)) out[k] = String(v);
  return out;
}

export function shuffled<T>(a: readonly T[], rng: () => number): T[] {
  const o = [...a];
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}

export function kindFor(attempt: number, forced?: string, first: KindId = 'classic'): KindId {
  return keepVariant('quadlife-fair', turnKind(attempt, forced, first), ['classic', ...NEW_KINDS]);
}
function turnKind(attempt: number, forced: string | undefined, first: KindId): KindId {
  if (forced === 'classic' || (forced && (NEW_KINDS as string[]).includes(forced))) return forced as KindId;
  const all: KindId[] = [first, ...shuffled((['classic', ...NEW_KINDS] as KindId[]).filter((k) => k !== first), seeded(7))];
  const n = Math.max(0, Math.floor(attempt));
  let o = all;
  for (let l = 1; l <= Math.floor(n / all.length); l++) {
    const next = shuffled(all, seeded(l * 977));
    if (next[0] === o[o.length - 1]) [next[0], next[1]] = [next[1], next[0]];
    o = next;
  }
  return o[n % all.length];
}
export function turnOf(store: { num(k: string): number; set(k: string, v: number): void }, played: number, retried: boolean) {
  const key = 'quadlife.fair.turn', had = store.num(key);
  if (retried && had > 0) return had - 1;
  const n = had > 0 ? had : played;
  store.set(key, n + 1);
  return n;
}
export function seeded(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const gap = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

function step(o: { x: number; z: number; v: number }, x: number, z: number, speed: number, dt: number) {
  const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz);
  if (d < 0.05) { o.v = 0; return true; }
  const m = Math.min(d, speed * dt);
  o.x += (dx / d) * m; o.z += (dz / d) * m; o.v = speed;
  return d - m < 0.05;
}

export class Round {
  kind: NewKind; rng: () => number; force: Record<string, string>;
  crowd: Visitor[] = [];
  events: Event[] = [];
  t = 0; left = ROUND.seconds; over = false;
  score = 0; signed = 0; streak = 0; best = 0; cool = 0; stun = 0; pause = 0;
  px = 0; pz = 6.5;
  target: Visitor | null = null;
  choice: Choice | null = null;
  courted: CrowdId | null = null;
  perks = new Set<PerkId>();
  picks: string[] = [];
  buzz: Record<CrowdId, number> = { fresh: 0, sport: 0, study: 0 };
  won = new Set<CrowdId>();
  train: Visitor[] = [];
  delivered = 0; biggest = 0;
  rival: Rival | null = null;
  snatched = 0;
  flyers: Flyer[] = [];
  caught = 0; gusts = 0; gustT = 9;
  order: Order | null = null; filled = 0;
  judge: Judge | null = null;
  private next = 0; private dealt = 0; private sinceStar = 0; private halved = false; private stage = 0; private gustAt = 8; private orderAt = 1; private orders = 0;

  constructor(kind: NewKind, rng: () => number, size = 12, force: Record<string, string> = {}) {
    this.kind = kind; this.rng = rng; this.force = force;
    for (let i = 0; i < size; i++) {
      const crowd: CrowdId = (['fresh', 'sport', 'fresh', 'study', 'fresh', 'sport', 'study'] as CrowdId[])[i % 7];
      const lane = -ROUND.lane + (2 * ROUND.lane * (((i * 5) % size) + 0.5)) / size, z = -ROUND.edge + 1 + ((2 * ROUND.edge - 2) * i) / (size - 1);
      this.crowd.push({ i, crowd, x: lane, z, mood: 'keen', state: 'away', deaf: false, woken: false, dir: i % 2 ? -1 : 1, lane, speed: 1.2, wait: 0, life: 0, full: 1, tx: 0, tz: 0, v: 0 });
    }
    if (kind === 'rival') {
      const r = RIVALS[Math.floor(rng() * RIVALS.length)];
      this.rival = { ...r, x: 3.6, z: 2.5, v: 0, prey: null, rest: 3, pitch: 0, signed: 0, crowd: CROWD_IDS[Math.floor(rng() * 3)], dazed: -9, desk: 4 };
    }
    if (kind === 'judges') this.judge = { x: 0.5, z: -ROUND.edge - 1, v: 0, on: false, seen: 0, dir: 1, visits: 0 };
  }

  get info() { return KINDS[this.kind]; }
  get progress() { return 1 - this.left / ROUND.seconds; }
  has(p: PerkId) { return this.perks.has(p); }
  get reach() { return ROUND.reach + (this.has('banner') ? 1.5 : 0) - (this.has('sneakers') ? 0.5 : 0); }
  get call() { return this.has('megaphone') ? 11 : ROUND.call; }
  get cooldown() { return ROUND.cool * (this.has('megaphone') ? 0.5 : 1) * (this.won.has('study') ? 0.6 : 1); }
  get run() {
    const load = this.kind === 'herd' ? Math.max(0.78, 1 - this.train.length * 0.04) : 1;
    const slow = this.stun > 0 ? 0.3 : this.pause > 0.25 ? 0.35 : 1;
    return ROUND.run * slow * load * (this.has('sneakers') ? 1.25 : 1) * (this.has('banner') ? 0.88 : 1) * (this.won.has('sport') ? 1.12 : 1);
  }
  get mult() { return Math.min(2, 1 + Math.floor(this.streak / 5) * 0.5); }
  get loose() { return this.flyers.filter((f) => f.got < 0).length; }

  open(v: Visitor) { return !this.choice && !this.over && (v.state === 'walk' || v.state === 'stop'); }
  wanted(v: Visitor) { return this.open(v) && v.mood !== 'nope' && !v.deaf; }

  worth(v: Visitor) {
    if (v.mood === 'nope') return 0;
    if (v.mood === 'star') return Math.round(STAR * this.mult * (this.has('wheel') ? 1.3 : 1));
    let p = CROWDS[v.crowd].base * this.info.rate * this.mult * (v.crowd === this.courted ? ROUND.court : 1) * (this.has(BOOST[v.crowd]) ? 1.4 : 1) * (this.has('pizza') ? 1.15 : 1);
    if (this.kind === 'wind' && this.loose) p *= 0.7;
    if (this.rival?.prey === v) p += 80;
    return Math.round(p);
  }
  get haul() { return Math.round(this.train.reduce((s, v) => s + this.worth(v), 0) * this.haulMult); }
  get atBooth() { return this.train.length > 0 && !this.choice && !this.over && gap(BOOTH, this.px, this.pz) < BOOTH.r; }
  get haulMult() { return 1.15 + 0.15 * Math.max(0, this.train.length - 1); }


  start(x: number, z: number) {
    this.px = x; this.pz = z;
    this.askCourt();
  }

  private emit(e: Event) { this.events.push(e); }
  private add(n: number) { this.score += n; return n; }

  private offer(kind: Choice['kind'], title: string, options: Omit<Option, 'x' | 'z'>[], fallback: number) {
    const ahead = this.pz > -5.5 ? -1 : 1, n = options.length;
    const z = clamp(this.pz + ahead * (ahead < 0 ? 4 : 3.2), -ROUND.edge + 0.5, ROUND.edge - 1);
    const placed = options.map((o, i) => ({ ...o, x: n === 2 ? (i ? 2.6 : -2.6) : (i - 1) * 3, z }));
    this.choice = { kind, title, options: placed, left: ROUND.choose, at: -1, dwell: 0, fallback };
    this.target = null;
    this.emit({ k: 'choose', c: this.choice });
  }

  private askCourt() {
    const forced = CROWD_IDS.find((c) => c === this.force.court);
    let pair: CrowdId[];
    if (this.rival && !this.stage) pair = [this.rival.crowd, shuffled(CROWD_IDS.filter((c) => c !== this.rival!.crowd), this.rng)[0]];
    else if (this.courted) pair = [this.courted, shuffled(CROWD_IDS.filter((c) => c !== this.courted), this.rng)[0]];
    else pair = shuffled(CROWD_IDS, this.rng).slice(0, 2);
    if (forced && !pair.includes(forced)) pair[this.rival && !this.stage ? 1 : 0] = forced;
    if (this.rng() < 0.5) pair.reverse();
    this.offer('court', this.stage ? 'Who’s next?' : 'Pick a crowd to court', pair.map((id) => {
      const c = CROWDS[id], fought = this.rival?.crowd === id;
      return { id, crowd: id, title: c.name, gain: `${c.blurb} · ${Math.round(c.base * this.info.rate * ROUND.court)} each`, cost: fought ? `${this.rival!.name} wants them too` : id === this.courted ? 'Stay loyal' : `Win ${ROUND.buzz}: ${c.perk.toLowerCase()}`, color: c.color, tint: c.tint };
    }), 0);
    for (const o of this.choice!.options) {
      this.crowd.filter((v) => v.crowd === o.crowd && v.state === 'away').sort((a, b) => gap(a, o.x, o.z) - gap(b, o.x, o.z)).slice(0, 2)
        .forEach((v, i) => { v.state = 'huddle'; v.tx = clamp(o.x - Math.sign(o.x) * (i ? 1.5 : 1.2), -ROUND.lane, ROUND.lane); v.tz = o.z + (i ? -0.3 : 1); });
    }
  }

  private askPerk() {
    const forced = PERK_IDS.find((p) => p === this.force.perk);
    const pool = shuffled(PERK_IDS.filter((p) => p !== forced), this.rng);
    const two = (forced ? [forced, ...pool] : pool).slice(0, 2);
    const opts: Omit<Option, 'x' | 'z'>[] = two.map((id) => { const p = PERKS[id]; return { id, title: p.name, gain: p.gain, cost: `${p.cost} · −${p.price}`, color: '#c98a1c', tint: 0xf7bb45 }; });
    opts.splice(1, 0, { id: 'keep', title: 'Save the budget', gain: 'Keep your points', cost: 'No upgrade', color: '#5d6878', tint: 0xc9d3df });
    this.offer('perk', 'Upgrade the booth?', opts, 1);
  }

  pick(i: number) {
    const c = this.choice;
    if (!c) return;
    const o = c.options[i] ?? c.options[c.fallback];
    this.choice = null; this.picks.push(o.id);
    if (c.kind === 'court') {
      this.courted = o.crowd!;
      for (const v of this.crowd) if (v.state === 'huddle') {
        if (v.crowd === o.crowd) { this.deal(v, 'keen'); v.state = 'stop'; v.wait = 4; if (v.deaf) { v.state = 'walk'; } }
        else { v.state = 'away'; v.wait = 1; }
      }
      if (!this.stage) for (let k = 0; k < 2; k++) this.spawn();
    } else if (o.id !== 'keep') {
      const p = PERKS[o.id as PerkId];
      this.perks.add(p.id); this.score = Math.max(0, this.score - p.price);
    }
    this.stage++;
    this.emit({ k: 'chose', c, o });
  }


  private share(c: CrowdId) {
    let s = CROWDS[c].share * (c === this.courted ? 1.9 : 1);
    if (this.has('megaphone') && c === 'fresh') s *= 0.6;
    if (this.has('pizza') && c === 'sport') s *= 0.5;
    if (this.rival?.crowd === c) s *= 1.3;
    if (this.order && (this.order.need[c] ?? 0) > this.order.got[c]) s *= 1.8;
    return s;
  }

  private spawn() {
    const idle = this.crowd.filter((v) => v.state === 'away' && v.wait <= 0);
    if (!idle.length) return false;
    const kinds = CROWD_IDS.filter((c) => idle.some((v) => v.crowd === c));
    let r = this.rng() * kinds.reduce((s, c) => s + this.share(c), 0), c = kinds[0];
    for (const k of kinds) { c = k; if ((r -= this.share(k)) <= 0) break; }
    const v = idle.filter((q) => q.crowd === c).map((q) => { const d = gap(q, this.px, this.pz); return { q, k: Math.abs(d - 8) + (d < 4.5 ? 10 : 0) + (q.z > this.pz + 4 || q.z < this.pz - 12 ? 8 : 0) + this.rng() * 3 }; }).sort((a, b) => a.k - b.k)[0].q;
    const every = this.has('wheel') ? 6 : 13;
    const nopes = this.crowd.filter((q) => this.open(q) && q.mood === 'nope').length;
    let mood: Mood = 'keen';
    if (this.sinceStar >= every) mood = 'star';
    else if (this.dealt > 4 && nopes < 2 && this.rng() < 0.2 + 0.1 * this.progress) mood = 'nope';
    this.deal(v, mood);
    return true;
  }

  private deal(v: Visitor, mood: Mood) {
    const c = CROWDS[v.crowd];
    this.dealt++; this.sinceStar = mood === 'star' ? 0 : this.sinceStar + 1;
    v.mood = mood; v.state = 'walk'; v.wait = 0; v.woken = false;
    v.deaf = mood === 'keen' && c.deaf;
    v.speed = (mood === 'star' ? 3.1 : mood === 'nope' ? 1.5 : c.pace) * (0.9 + this.rng() * 0.2) * (1 + 0.15 * this.progress) * (this.kind === 'wind' ? 1.15 : 1);
    v.life = v.full = (mood === 'star' ? 9 : mood === 'nope' ? 8 : c.life) * (this.has('pizza') && mood !== 'nope' ? 1.6 : 1) * (this.kind === 'herd' && this.halved ? 0.85 : 1);
    if (mood === 'star') this.emit({ k: 'star', v });
  }


  mill(dt: number) { for (const v of this.crowd) this.move(v, dt); }

  tick(dt: number, x: number, z: number) {
    if (this.over) return;
    this.px = x; this.pz = z;
    for (const v of this.crowd) this.move(v, dt);
    if (this.choice) { this.choosing(this.choice, dt); return; }
    this.t += dt; this.left -= dt;
    this.cool = Math.max(0, this.cool - dt); this.stun = Math.max(0, this.stun - dt); this.pause = Math.max(0, this.pause - dt);

    if (this.stage === 1 && this.t >= 24) { this.bank(); this.askPerk(); return; }
    if (this.stage === 2 && this.t >= 46) { this.bank(); this.askCourt(); return; }
    if (!this.halved && this.t >= ROUND.seconds / 2) { this.halved = true; this.emit({ k: 'half' }); }

    const live = this.crowd.filter((v) => this.open(v) && v.mood !== 'nope').length;
    const cap = (this.kind === 'rival' ? 5 : this.kind === 'herd' ? 4 : 3) + (this.has('pizza') ? 1 : 0) + (this.halved ? 1 : 0);
    if ((this.next -= dt) <= 0) {
      if (live < cap && this.spawn()) this.next = live < 1 ? 0.4 : (2 - 0.4 * this.progress) * (this.kind === 'herd' ? 0.7 : 1) * (this.has('wheel') ? 1.2 : 1) * (0.8 + this.rng() * 0.4);
      else this.next = 0.25;
    }
    if (this.rival) this.compete(this.rival, dt);
    if (this.kind === 'wind') this.blow(dt);
    if (this.judge) this.inspect(this.judge, dt);
    this.target = this.atBooth ? null : this.nearest();
    if (this.left <= 0) this.end();
  }

  private choosing(c: Choice, dt: number) {
    c.left -= dt;
    const at = c.options.findIndex((o) => gap(o, this.px, this.pz) < 1.15);
    if (at !== c.at) { c.at = at; c.dwell = 0; }
    if (at >= 0 && (c.dwell += dt) >= ROUND.dwell) this.pick(at);
    else if (c.left <= 0) this.pick(at >= 0 ? at : c.fallback);
  }

  private nearest(): Visitor | null {
    let best: Visitor | null = null, low = Infinity;
    for (const v of this.crowd) {
      if (!this.open(v)) continue;
      const d = gap(v, this.px, this.pz), good = this.wanted(v);
      if (d > (good ? this.reach : v.mood === 'nope' ? 1.6 : 2) + (v === this.target ? 0.3 : 0)) continue;
      const cost = d + (v.mood === 'nope' ? 2.5 : good ? 0 : 1.5) - (v === this.target ? 0.35 : 0);
      if (cost < low) { low = cost; best = v; }
    }
    return best;
  }

  private move(v: Visitor, dt: number) {
    const frozen = !!this.choice;
    switch (v.state) {
      case 'huddle': step(v, v.tx, v.tz, 4, dt); return;
      case 'stop':
        v.v = 0;
        if (!frozen && (v.wait -= dt) <= 0) { v.state = 'walk'; v.life = Math.max(v.life, 3); if (v.woken) { v.woken = false; v.deaf = true; } }
        return;
      case 'signed':
        v.v = 0;
        if ((v.wait -= dt) <= 0) { v.state = 'away'; v.wait = 2; }
        return;
      case 'follow': {
        const i = this.train.indexOf(v), lead = i > 0 ? this.train[i - 1] : { x: this.px, z: this.pz }, d = gap(v, lead.x, lead.z);
        if (d > 1.1) step(v, lead.x, lead.z, Math.min(7, 2 + (d - 1.1) * 3), dt); else v.v = 0;
        if (!frozen && (v.life -= dt) <= 0) { this.train.splice(i, 1); v.state = 'away'; v.wait = 2; this.emit({ k: 'drop', v }); }
        return;
      }
      case 'away': v.wait -= dt; break;
      case 'walk':
        if (!frozen && (v.life -= dt) <= 0) { v.state = 'away'; v.wait = 1.2; }
        break;
      default: { const never: never = v.state; return never; }
    }
    if (v.state === 'walk' && v.mood === 'keen' && !frozen && !v.deaf && ((this.has('pizza') && v.crowd !== 'sport') || (v.crowd === 'fresh' && this.won.has('fresh')))) {
      const d = gap(v, this.px, this.pz);
      if (d < 7) { if (d > 1.5) step(v, this.px, this.pz, 1.6, dt); else v.v = 0; return; }
    }
    if (v.z * v.dir > ROUND.edge - 0.3) v.dir = -v.dir;
    let tx = v.lane;
    const around = (ox: number, oz: number, w: number, flip: number) => {
      const ahead = (oz - v.z) * v.dir;
      if (ahead < -0.5 || ahead > 2.5 || Math.abs(ox - tx) > w) return;
      const side = Math.abs(v.x - ox) < 0.1 ? flip : Math.sign(v.x - ox);
      tx = ox + w * (Math.abs(ox + w * side) > ROUND.lane + 0.2 ? -side : side);
    };
    around(this.px, this.pz, 1.2, 1);
    for (const o of this.crowd) if (o !== v) {
      around(o.x, o.z, 0.9, v.lane < o.x ? -1 : 1);
      const ox = v.x - o.x, oz = v.z - o.z, d = Math.hypot(ox, oz);
      if (d < 0.6 && d > 0.01) { const push = ((0.6 - d) * Math.min(1, 8 * dt)) / d; v.x += ox * push; v.z += oz * push; }
    }
    const d = gap(v, this.px, this.pz);
    if (d < 0.7 && d > 0.01) { const push = ((0.7 - d) * Math.min(1, 12 * dt)) / d; v.x += ((v.x - this.px) * push) / d; v.z += ((v.z - this.pz) * push) / d; }
    v.x = clamp(v.x, -ROUND.lane - 0.3, ROUND.lane + 0.3);
    const sp = v.state === 'walk' ? v.speed : 1.2;
    step(v, v.x + clamp(clamp(tx, -ROUND.lane, ROUND.lane) - v.x, -2, 2), v.z + v.dir * 3, sp, dt);
  }


  act(): boolean {
    if (this.over) return false;
    if (this.choice) { if (this.choice.at >= 0) { this.pick(this.choice.at); return true; } return false; }
    if (this.atBooth) { this.deliver(); return true; }
    const v = this.target;
    if (!v || this.pause > 0) return false;
    if (v.mood === 'nope') {
      const lost = this.streak;
      this.streak = 0; this.stun = this.pause = 0.8; v.state = 'away'; v.wait = 4; v.dir = v.z > this.pz ? 1 : -1;
      this.target = null; this.emit({ k: 'nope', v, lost });
      return true;
    }
    if (v.deaf) { this.emit({ k: 'deaf', v }); return true; }
    this.target = null;
    if (this.kind === 'herd') {
      for (const q of this.train) q.life = Math.min(q.full, q.life + 4);
      v.state = 'follow'; v.life = v.full = 16; v.woken = false; this.train.push(v); this.pause = 0.35;
      this.emit({ k: 'join', v });
      return true;
    }
    const fought = this.rival?.prey === v;
    const points = this.add(this.worth(v));
    if (fought) { this.snatched++; this.rival!.prey = null; this.rival!.rest = 1.2; this.rival!.pitch = 0; }
    this.pause = 0.8;
    this.enrol(v);
    let note = fought ? 'Snatched!' : '';
    if (this.judge?.on && gap(this.judge, v.x, v.z) < 6) { this.judge.seen++; note = 'The judge saw that'; }
    this.emit({ k: 'sign', v, points, note });
    this.after(v);
    return true;
  }

  private enrol(v: Visitor) {
    v.state = 'signed'; v.wait = v.mood === 'star' ? 1 : 0.7; v.woken = false;
    this.streak++; this.best = Math.max(this.best, this.streak);
    this.signed += v.mood === 'star' ? 3 : 1;
  }

  private after(v: Visitor) {
    if (v.mood !== 'star' && v.crowd === this.courted) {
      const c = v.crowd;
      this.buzz[c]++;
      if (this.buzz[c] === ROUND.buzz) { this.won.add(c); this.emit({ k: 'won', crowd: c, points: this.add(ROUND.won) }); }
    }
    const o = this.order;
    if (o) {
      const c = v.mood === 'star' ? CROWD_IDS.find((k) => (o.need[k] ?? 0) > o.got[k]) : v.crowd;
      if (c && (o.need[c] ?? 0) > o.got[c]) o.got[c]++;
      if (CROWD_IDS.every((k) => o.got[k] >= (o.need[k] ?? 0))) { this.filled++; this.add(o.prize); this.order = null; this.orderAt = 4; this.emit({ k: 'filled', o }); }
    }
  }

  ring(): boolean {
    if (this.over || this.choice || this.cool > 0) return false;
    const r = this.call;
    let n = 0;
    for (const v of this.crowd) {
      if (v.state !== 'walk' || v.mood === 'nope' || gap(v, this.px, this.pz) > r) continue;
      if (!v.deaf && v.mood !== 'star' && v.crowd !== 'sport') continue;
      if (v.deaf) { v.deaf = false; v.woken = true; }
      n++; v.state = 'stop'; v.wait = v.crowd === 'sport' && !v.woken && v.mood !== 'star' ? 3 : ROUND.heard;
    }
    const R = this.rival;
    if (R && R.dazed <= -6 && gap(R, this.px, this.pz) < r * 0.7) { R.dazed = 2; R.prey = null; R.pitch = 0; n++; this.emit({ k: 'daze' }); }
    this.cool = n ? this.cooldown : 0.8;
    this.emit({ k: 'ring', n, x: this.px, z: this.pz, r });
    return true;
  }

  private deliver() {
    const n = this.train.length, points = this.add(this.haul), list = this.train;
    this.train = []; this.delivered++; this.biggest = Math.max(this.biggest, n);
    for (const v of list) this.enrol(v);
    this.emit({ k: 'deliver', n, points });
    for (const v of list) this.after(v);
  }
  private bank() { if (this.train.length) this.deliver(); }


  private compete(R: Rival, dt: number) {
    R.dazed -= dt;
    if ((R.desk -= dt) <= 0) { R.signed++; R.desk = clamp(6 - (this.signed - R.signed) * 0.6, 2.4, 12); }
    if (R.dazed > 0) { R.v = 0; return; }
    if (R.prey && !this.open(R.prey)) { R.prey = null; R.pitch = 0; }
    if (!R.prey) {
      R.v = 0;
      if ((R.rest -= dt) > 0) return;
      const list = this.crowd.filter((v) => this.open(v) && v.mood === 'keen' && gap(v, this.px, this.pz) > 2.5);
      list.sort((a, b) => gap(a, R.x, R.z) - (a.crowd === R.crowd ? 8 : 0) - (gap(b, R.x, R.z) - (b.crowd === R.crowd ? 8 : 0)));
      R.prey = list[0] ?? null; R.pitch = 0;
      return;
    }
    const v = R.prey;
    v.life = Math.max(v.life, 2);
    const edge = clamp((this.signed - R.signed) * 0.25, -1, 1.2);
    if (gap(R, v.x, v.z) > 1.3) { step(R, v.x, v.z, 4.8 + edge + (this.halved ? 0.5 : 0), dt); return; }
    R.v = 0; v.state = 'stop'; v.wait = Math.max(v.wait, 0.5);
    if ((R.pitch += dt) < 1.1) return;
    R.signed++; R.prey = null; R.pitch = 0; R.rest = Math.max(0.2, 0.8 - edge * 0.4 - (this.halved ? 0.3 : 0));
    v.state = 'signed'; v.wait = 0.8; v.deaf = v.woken = false;
    this.emit({ k: 'poach', v });
  }

  private blow(dt: number) {
    this.gustT += dt;
    if ((this.gustAt -= dt) <= 0 && this.left > 8) {
      this.gustAt = this.halved ? 13 : 16; this.gusts++; this.gustT = 0;
      this.flyers = [];
      const n = this.halved ? 5 : 4, dir = this.pz > 0 ? -1 : 1;
      const lo = clamp(this.pz - 10, -ROUND.edge + 0.5, ROUND.edge - 12.5), hi = lo + 12;
      for (let i = 0; i < n; i++) {
        let z = lo + ((i + 0.2 + this.rng() * 0.6) * (hi - lo)) / n;
        if (Math.abs(z - this.pz) < 2.5) z = clamp(this.pz + (z < this.pz ? -2.5 : 2.5), -ROUND.edge + 0.5, ROUND.edge - 0.5);
        this.flyers.push({ x: (i % 2 ? 1 : -1) * (0.8 + this.rng() * 2.4), z, fx: BOOTH.x - 1, fz: BOOTH.z, t: -i * 0.12, life: 11, got: -1 });
      }
      for (const v of this.crowd) if (v.state === 'walk') v.dir = dir;
      this.emit({ k: 'gust' });
    }
    if (!this.flyers.length) return;
    let all = true;
    for (const f of this.flyers) {
      f.t += dt;
      if (f.got >= 0) { f.got += dt; continue; }
      f.life -= dt;
      if (f.t > 0.6 && gap(f, this.px, this.pz) < 1.3) { f.got = 0; this.caught++; this.emit({ k: 'flyer', f, points: this.add(40) }); }
      else all = false;
    }
    if (all && this.flyers.some((f) => f.got === 0)) this.emit({ k: 'swept', points: this.add(160) });
    if (this.flyers.every((f) => f.got > 0.4 || (f.got < 0 && f.life <= 0))) this.flyers = [];
  }

  private inspect(J: Judge, dt: number) {
    if (this.order) {
      if ((this.order.left -= dt) <= 0) { this.emit({ k: 'lapsed', o: this.order }); this.order = null; this.orderAt = 2; }
    } else if ((this.orderAt -= dt) <= 0 && this.left > 10) {
      const c = this.orders === 0 && this.courted ? this.courted : CROWD_IDS[Math.floor(this.rng() * 3)];
      const mix = this.orders % 3 === 1;
      const n = c === 'fresh' ? 5 : c === 'sport' ? 4 : 3;
      this.order = { need: mix ? { fresh: 1, sport: 1, study: 1 } : { [c]: n }, got: { fresh: 0, sport: 0, study: 0 }, text: mix ? 'One of each crowd' : `${n} ${CROWDS[c].name.toLowerCase()}`, prize: mix ? 450 : 360, left: 15 };
      this.orders++;
      this.emit({ k: 'order', o: this.order });
    }
    if (!J.on && ((J.visits === 0 && this.t > 8) || (J.visits === 1 && this.t > 48))) {
      J.on = true; J.seen = 0; J.visits++; J.dir = J.z < 0 ? 1 : -1;
      this.emit({ k: 'judge' });
    }
    if (J.on && step(J, 0.5 + Math.sin(J.z * 0.4) * 1.2 * clamp((ROUND.edge + 1 - Math.abs(J.z)) / 3, 0, 1), J.dir * (ROUND.edge + 1), 1.25, dt)) {
      J.on = false;
      this.emit({ k: 'judged', seen: J.seen, points: this.add(Math.max(0, Math.min(6, J.seen) - 1) * 60) });
    }
  }

  private end() {
    this.bank();
    if (this.judge?.on) { const J = this.judge; J.on = false; this.emit({ k: 'judged', seen: J.seen, points: this.add(Math.max(0, Math.min(6, J.seen) - 1) * 60) }); }
    if (this.rival) {
      const won = this.signed > this.rival.signed;
      if (!won) this.score = Math.min(this.score, FAIR.gold - 50);
      this.emit({ k: 'verdict', won, points: won ? this.add(450) : 0 });
    }
    this.over = true; this.target = null; this.left = 0;
    for (const v of this.crowd) { v.state = 'away'; v.v = 0; }
    this.flyers = [];
  }
}


export interface Move { x: number; z: number; act?: boolean; ring?: boolean }

export function advise(r: Round, c: Choice) {
  const forced = c.options.findIndex((o) => o.id === (c.kind === 'court' ? r.force.court : r.force.perk));
  if (forced >= 0) return forced;
  if (c.kind === 'court') {
    const loyal = c.options.findIndex((o) => o.crowd === r.courted && !r.won.has(o.crowd!));
    if (loyal >= 0) return loyal;
    const val = (o: Option) => { const k = o.crowd!; return (r.won.has(k) ? 0 : r.buzz[k]) + (k === 'fresh' ? 1.5 : k === 'sport' ? 1 : 0.5) - (r.rival?.crowd === k ? 0.8 : 0); };
    return c.options.indexOf([...c.options].sort((a, b) => val(b) - val(a))[0]);
  }
  if (r.score < 350) return c.fallback;
  const fav: PerkId[] = r.courted === 'study' ? ['megaphone', 'banner', 'pizza', 'wheel', 'sneakers'] : r.courted === 'sport' ? ['sneakers', 'banner', 'megaphone', 'wheel', 'pizza'] : ['pizza', 'banner', 'wheel', 'sneakers', 'megaphone'];
  return c.options.findIndex((o) => o.id === fav.find((p) => c.options.some((q) => q.id === p)));
}

export function pilot(r: Round): Move {
  const to = (x: number, z: number): Move => ({ x, z });
  if (r.choice) {
    const o = r.choice.options[advise(r, r.choice)];
    for (const q of r.choice.options) {
      if (q === o) continue;
      const dx = o.x - r.px, dz = o.z - r.pz, l = dx * dx + dz * dz || 1, u = clamp(((q.x - r.px) * dx + (q.z - r.pz) * dz) / l, 0, 1);
      if (gap(q, r.px + dx * u, r.pz + dz * u) < 1.6) return Math.abs(r.pz - q.z) > 1.8 ? to(o.x, r.pz) : to(r.px, q.z + (q.z > 0 ? -2.4 : 2.4));
    }
    return to(o.x, o.z);
  }
  const d = (o: { x: number; z: number }) => gap(o, r.px, r.pz);
  const home = (): Move => (r.atBooth && d(BOOTH) < BOOTH.r - 0.3 ? { x: r.px, z: r.pz, act: true } : to(BOOTH.x, BOOTH.z));
  if (r.train.length >= 4 || (r.train.length >= 3 && d(BOOTH) < 4) || (r.train.length && r.train.some((v) => v.life < d(BOOTH) / 4 + 2.5))) return home();
  const f = r.flyers.filter((q) => q.got < 0 && q.t > 0.3).sort((a, b) => d(a) - d(b))[0];
  if (f && (d(f) < 9 || !r.target)) return to(f.x, f.z);
  const ready = r.cool <= 0;
  if (ready && r.crowd.some((v) => r.open(v) && v.state === 'walk' && ((v.deaf && d(v) < r.call - 0.8) || (v.mood === 'star' && d(v) < r.call - 1 && d(v) > 2.5)))) return { x: r.px, z: r.pz, ring: true };
  if (r.target && r.wanted(r.target)) return { x: r.px, z: r.pz, act: true };
  let best: Visitor | null = null, top = 0;
  for (const v of r.crowd) {
    if (!r.open(v) || v.mood === 'nope' || (v.deaf && r.cool > 1.5) || (r.train.length && gap(v, BOOTH.x, BOOTH.z) < BOOTH.r + 1)) continue;
    const o = r.order, need = o && (v.mood === 'star' || (o.need[v.crowd] ?? 0) > o.got[v.crowd]) ? 300 : 0;
    const seen = r.judge?.on && gap(r.judge, v.x, v.z) < 6 ? 80 : 0;
    const val = (r.worth(v) + need + seen) / (d(v) / 4.5 + 1.2);
    if (val > top) { top = val; best = v; }
  }
  if (best) return to(best.x, best.z);
  return r.train.length >= 3 || r.train.some((v) => v.life < 9) ? home() : to(r.px, r.pz);
}
