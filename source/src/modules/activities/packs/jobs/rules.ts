
export const MAX_LEVEL = 10;
export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const hardness = (level: number) => clamp((level - 1) / (MAX_LEVEL - 1));
const five = (v: number) => Math.round(v / 5) * 5;

export interface Store { num(k: string): number; set(k: string, v: number): void }

const RANKS = ['Rookie', 'Rookie', 'Trainee', 'Trainee', 'Regular', 'Regular', 'Veteran', 'Veteran', 'Ace', 'Chief'];
export const rankOf = (level: number) => RANKS[clamp(level, 1, MAX_LEVEL) - 1];

export class Career {
  store: Store; id: string;
  constructor(store: Store, id: string) { this.store = store; this.id = id; }
  private get(k: string) { return Math.max(0, Math.floor(this.store.num(`jobs.${this.id}.${k}`))); }
  private put(k: string, v: number) { if (this.get(k) !== v) this.store.set(`jobs.${this.id}.${k}`, v); }
  get cleared() { return Math.min(MAX_LEVEL, this.get('cleared')); }
  get mastered() { return this.cleared >= MAX_LEVEL; }
  get level() { return Math.min(MAX_LEVEL, this.cleared + 1); }
  get streak() { return this.get('streak'); }
  get best() { return this.get('best'); }

  clear(level: number, pay: number) {
    const streak = this.streak + 1, promoted = level > this.cleared;
    this.put('streak', streak);
    if (streak > this.best) this.put('best', streak);
    if (promoted) this.put('cleared', Math.min(MAX_LEVEL, level));
    const milestone = promoted && level % 5 === 0 ? level === MAX_LEVEL ? 300 : 150 : 0;
    return { streak, promoted, streakPay: five(pay * streakRate(streak)), milestone, mastered: promoted && level >= MAX_LEVEL };
  }
  lose() { const was = this.streak; this.put('streak', 0); return was; }
}

export const streakRate = (streak: number) => Math.min(0.5, Math.max(0, streak - 1) * 0.1);
export const levelRate = (level: number) => mix(1, 1.6, hardness(level));

export class Combo {
  n = 0; top = 0;
  hit(clean: boolean) { this.n = clean ? this.n + 1 : 0; this.top = Math.max(this.top, this.n); return this.n >= 2 ? this.n : 0; }
}

export const driveTime = (d: number, level: number, slow = 7.5, fast = 10, slack = 20) => {
  const k = hardness(level);
  return Math.ceil(d / mix(slow, fast, k) + slack * mix(1.2, 0.7, k));
};


export const ease = (k: number) => { const u = clamp(k); return u * u * (3 - 2 * u); };
export const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export class Trigger {
  private early = 0;
  tick(dt: number, pressed: boolean, ready: boolean, soon: boolean, refusal: string, buffer = 0.45): 'run' | 'refuse' | '' {
    if (ready) {
      if (!pressed && this.early <= 0) return '';
      this.early = 0; return 'run';
    }
    if (pressed) {
      if (soon) { this.early = buffer; return ''; }
      this.early = 0;
      return refusal ? 'refuse' : '';
    }
    if (this.early > 0 && (this.early -= dt) <= 0) return refusal ? 'refuse' : '';
    return '';
  }
}

export class Deck<T> {
  private left: T[] = []; private last?: T; private items: readonly T[]; private rng: () => number;
  constructor(items: readonly T[], rng: () => number) { this.items = items; this.rng = rng; }
  next(): T {
    if (!this.left.length) {
      this.left = [...this.items];
      for (let i = this.left.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [this.left[i], this.left[j]] = [this.left[j], this.left[i]]; }
      const n = this.left.length - 1;
      if (n > 0 && this.left[n] === this.last) [this.left[0], this.left[n]] = [this.left[n], this.left[0]];
    }
    return (this.last = this.left.pop()!);
  }
}

export const lineSeconds = (text: string) => Math.min(7, 2.8 + text.length / 18);

export class Shortcut {
  private run = 0;
  feed(offRoad: boolean, speed: number, gain: number, left: number) {
    if (!offRoad || left < 50 || speed < 7) { this.run = 0; return false; }
    if (this.run < 0) return false;
    this.run = Math.max(0, this.run + gain);
    if (this.run < 18) return false;
    this.run = -1;
    return true;
  }
}


export interface MedicLevel { patients: number; seats: number; kits: number;   drain: number; spread: number; fragile: number }
export function medicLevel(level: number): MedicLevel {
  const k = hardness(level);
  return { patients: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5][clamp(level, 1, MAX_LEVEL) - 1], seats: 3, kits: level >= 6 ? 3 : 2, drain: 0.005, spread: mix(280, 360, k), fragile: mix(0.008, 0.012, k) };
}
export const medicBudget = (d: number, level: number) => driveTime(d, level, 8, 10.5, 16);
export function topUp(left: number, before: number, after: number, level: number) {
  const earned = clamp(left - medicBudget(before, level), 0, 40);
  return Math.max(5, Math.round(medicBudget(after, level) + earned * 0.5 - left));
}

export const medicSeconds = (d: number) => d / 8.5 + 8;
export const MEDIC_ABOARD = 0.35;

export const medicScore = (fit: number, wear: number) => clamp(0.3 + 0.35 * clamp(fit) + 0.4 * (1 - clamp(wear / 0.3)));

export class Patient {
  condition: number; aboard = false; saved = false;
  constructor(condition = 1) { this.condition = condition; }
  tick(dt: number, l: MedicLevel) { if (!this.saved) this.condition = clamp(this.condition - l.drain * (this.aboard ? MEDIC_ABOARD : 1) * dt); }
  jolt(force: number, l: MedicLevel) { if (this.aboard && !this.saved) this.condition = clamp(this.condition - Math.min(9, Math.max(0, force - 3)) * l.fragile); }
  treat() { this.condition = clamp(this.condition + 0.35); }
}


export interface PursuitLevel { targets: number; speed: number;   nerve: number; range: number;   leash: number;   escape: number; twisters: number;   burst: number; cars: string[] }
export function pursuitLevel(level: number): PursuitLevel {
  const k = hardness(level);
  return {
    targets: level <= 2 ? 1 : level <= 6 ? 2 : 3, speed: mix(16, 21, k), nerve: mix(20, 22, k), range: mix(36, 30, k), leash: mix(190, 160, k), escape: mix(15, 12, k),
    twisters: mix(0.1, 0.5, k), burst: level < 4 ? 0 : mix(0.12, 0.2, k), cars: level <= 3 ? ['van', 'hatchback'] : level <= 6 ? ['sedan', 'suv', 'pickup'] : ['sedan', 'sports'],
  };
}
export const chaseTime = (level: number) => Math.round(mix(85, 75, hardness(level)));
export function fleeSpeed(l: PursuitLevel, level: number, gap: number, pressure: number, pace = l.speed) {
  const k = hardness(level);
  const far = ease((gap - 10 - (l.range - 30) * 0.5) / 30), close = clamp((16 - gap) / 10);
  const free = l.speed * (1 + close * 0.1 - pressure * 0.15);
  const kept = Math.max(Math.min(pace, l.speed) - mix(6, 4, k), mix(7, 9, k));
  return mix(free, Math.min(free, kept), far);
}
export function pressureRate(l: PursuitLevel, gap: number, alongside: boolean, fugitiveSpeed: number) {
  if (gap > l.range) return -0.015 * clamp((gap - l.range - 20) / 30);
  const near = clamp(1 - (gap - 10) / (l.range + 10 - 10), 0.4, 1);
  const boxed = fugitiveSpeed < 3 && gap < 16 ? 1.6 : 1;
  return (near * Math.max(alongside ? 1.6 : 1, boxed)) / l.nerve;
}
export const bumpPressure = (force: number, level: number) => clamp(force * 0.02, 0.08, 0.16) * mix(1, 0.7, hardness(level));
export const chaseScore = (seconds: number, l: PursuitLevel) => clamp(1 - (seconds - l.nerve * 0.7) / 60, 0.2, 1);


export interface ParadeLevel {
  length: number; floats: number; crowds: number; stars: number;
    fast: number; slow: number;
    far: number;
    window: number;
    drain: number;
    halts: number;
}
export function paradeLevel(level: number): ParadeLevel {
  const k = hardness(level);
  return { length: mix(600, 1000, k), floats: Math.min(4, 2 + Math.floor(level / 3)), crowds: [4, 4, 5, 5, 6, 6, 7, 7, 8, 8][clamp(level, 1, MAX_LEVEL) - 1], stars: 8 + level,
    fast: mix(10.5, 13.5, k), slow: mix(6.5, 5.5, k), far: mix(32, 24, k), window: mix(20, 11, k), drain: mix(0.03, 0.05, k), halts: level < 3 ? 0 : level < 7 ? 1 : 2 };
}

export function strayed(l: ParadeLevel, gap: number, side: number, width: number) {
  return Math.max(0, gap - l.far, (2 - gap) * 3, side - Math.max(7, width / 2 + 3));
}

export class Spirit {
  value = 0.6; held = 0; total = 0;
  l: ParadeLevel;
  constructor(l: ParadeLevel) { this.l = l; }
  tick(dt: number, off: number) {
    this.total += dt;
    if (off <= 0) { this.held += dt; if (this.value < 0.8) this.value = Math.min(0.8, this.value + 0.012 * dt); }
    else this.add(-this.l.drain * clamp(0.6 + off / 30, 0.6, 1.5) * dt);
  }
  add(v: number) { this.value = clamp(this.value + v); }
  crash(force: number) { const loss = Math.min(12, Math.max(0, force - 3)) * 0.012; this.add(-loss); return loss; }
  get kept() { return this.total ? this.held / this.total : 1; }
}
export const paradeScore = (kept: number, cheered: number, stars: number) => clamp((kept * 0.4 + cheered * 0.4 + stars * 0.3) - 0.05);
export const paradePay = (score: number) => 0.65 + 0.45 * clamp(score);


export interface FireLevel { calls: number; blazes: number;   toughness: number; spreadEvery: number; extra: number; tank: number; runner: boolean; far: number }
export function fireLevel(level: number): FireLevel {
  const k = hardness(level);
  return { calls: level <= 2 ? 1 : level <= 8 ? 2 : 3, blazes: level <= 2 ? 2 : level <= 5 ? 3 : 4, toughness: mix(3, 3.8, k), spreadEvery: level <= 1 ? Infinity : mix(26, 14, k), extra: level <= 1 ? 0 : Math.round(mix(1, 4, k)),
    tank: mix(24, 20, k), runner: level >= 4, far: mix(400, 600, k) };
}
export const HOSE_RANGE = 34;

export class Blaze {
  heat: number;
  constructor(heat = 0.8) { this.heat = heat; }
  get lit() { return this.heat > 0; }
  douse(dt: number, flow: number, toughness: number) {
    if (!this.lit) return false;
    this.heat = clamp(this.heat - (dt * flow) / toughness);
    if (this.heat < 0.06) { this.heat = 0; return true; }
    return false;
  }
  grow(dt: number) { if (this.lit) this.heat = clamp(this.heat + dt * 0.03); }
}

export class Tank {
  water: number; size: number;
  constructor(size: number) { this.size = size; this.water = size; }
  get share() { return this.water / this.size; }
  spray(dt: number) { const flow = this.water > 0 ? (this.share < 0.1 ? 0.6 : 1) : 0; this.water = Math.max(0, this.water - dt); return flow; }
  fill(dt: number) { this.water = Math.min(this.size, this.water + dt * (this.size / 3)); return this.water >= this.size; }
}

export function pickBlaze<T extends { angle: number; dist: number }>(list: T[], cone: number, keep?: T | null): T | null {
  let best: T | null = null, low = Infinity;
  for (const b of list) {
    if (b.dist > HOSE_RANGE || Math.abs(b.angle) > cone) continue;
    const score = Math.abs(b.angle) + b.dist / 120 - (b === keep ? 0.2 : 0);
    if (score < low) { low = score; best = b; }
  }
  return best;
}


export type Weakness = 'turns' | 'brakes' | 'bumps';
export interface CargoKind { id: string; name: string; weak: Weakness; ask: string; line: string; ouch: string[]; chat: string[]; happy: string; glum: string }
export const CARGO: CargoKind[] = [
  { id: 'dresser', name: 'wobbly dresser', weak: 'turns', ask: 'I built a dresser. Instructions are for cowards.', line: 'There were leftover screws. Take corners gently.', ouch: ['It’s doing the limbo!', 'Those screws mattered!', 'Easy! It’s mostly hope in there!'],
    chat: ['I named it Sir Leans-a-Lot.', 'My new place has stairs. Three flights. Don’t remind me.'], happy: 'Sir Leans-a-Lot survived! A triumph of guesswork.', glum: 'It’s a leaning dresser now. Very European.' },
  { id: 'bookshelf', name: 'loaded bookshelf', weak: 'turns', ask: 'I refuse to unpack my bookshelf. Help?', line: 'Books up top for balance. Go slow around bends.', ouch: ['My first editions!', 'The encyclopedias are airborne!', 'Less lean, more love!'],
    chat: ['I’ve read all of them. The covers, mostly.', 'They’re alphabetical by how heavy they feel.'], happy: 'Not one bookmark moved. Five stars.', glum: 'Well, now it’s sorted by chaos.' },
  { id: 'fishtank', name: 'fish tank', weak: 'brakes', ask: 'Gerald the goldfish needs a bigger pond. Got a truck?', line: 'Gerald gets seasick. Ease onto the brakes.', ouch: ['Gerald is sloshing!', 'Gerald looks green!', 'Stop like a cloud, please!'],
    chat: ['Gerald has forgotten why we’re in a truck.', 'Wave at Gerald. He’ll forget, but wave anyway.'], happy: 'Gerald gives your driving two fins up.', glum: 'Gerald will need a moment. And a therapist.' },
  { id: 'cake', name: 'three-tier cake', weak: 'brakes', ask: 'I have a giant birthday cake and no car. Help!', line: 'My mom baked it. No sudden stops, I beg.', ouch: ['The frosting!', 'Not the roses!', 'Pump the brakes! Pump them!'],
    chat: ['Do you think one slice would be noticed?', 'That’s buttercream you smell. Stay strong.'], happy: 'Every tier intact! You get a slice. A small one.', glum: 'I’ll tell Mom it’s a deconstructed cake.' },
  { id: 'dishes', name: 'heirloom china', weak: 'bumps', ask: 'Grandma trusts you with her china. No pressure.', line: 'Smooth road only. Grandma will know.', ouch: ['I heard clinking!', 'That was the good gravy boat!', 'Pavement! Pavement!'],
    chat: ['These plates are older than my parents’ car.', 'I’m using them for cereal. Don’t tell Grandma.'], happy: 'Grandma will put you in the will.', glum: 'I’ll tell Grandma this is modern art.' },
  { id: 'tv', name: 'oversized TV', weak: 'bumps', ask: 'The whole floor bought a TV bigger than our doorway.', line: 'Twelve roommates paid for this. Smooth roads only.', ouch: ['That’s our movie night!', 'Mind the pixels!', 'I only own one-twelfth of that!'],
    chat: ['We measured the doorway afterward. Rookie order.', 'I own the bottom-left corner of the screen.'], happy: 'You’re coming to movie night. You’re bringing popcorn.', glum: 'It’s fine. Who needs the top-right corner?' },
];

export interface MoveLevel { drops: number; far: number;   limit: number; hurt: number }
export function moveLevel(level: number): MoveLevel {
  const k = hardness(level);
  return { drops: level <= 3 ? 1 : level <= 7 ? 2 : 3, far: mix(500, 700, k), limit: mix(8.5, 6.8, k), hurt: mix(0.08, 0.13, k) };
}

export class Load {
  condition = 1;
  x = 0; z = 0;
  private vx = 0; private vz = 0;
  straps = 0; cooldown = 0;
  weak: Weakness; l: MoveLevel;
  constructor(weak: Weakness, l: MoveLevel) { this.weak = weak; this.l = l; }
  get lean() { return Math.hypot(this.x, this.z); }
  brace() { if (this.cooldown > 0) return false; this.straps = 2.5; this.cooldown = 9; return true; }
  get braced() { return this.straps > 0; }

  tick(dt: number, accel: number, lateral: number, rough: number) {
    this.straps = Math.max(0, this.straps - dt); this.cooldown = Math.max(0, this.cooldown - dt);
    const hold = this.braced ? 0.45 : 1;
    const side = (this.weak === 'turns' ? 1.25 : 0.85) * hold, fore = (this.weak === 'brakes' ? 1.15 : 0.8) * hold;
    const tz = clamp(((accel < 0 ? -accel : -accel * 0.45) / this.l.limit) * fore, -2, 2), tx = clamp((lateral / this.l.limit) * side, -2, 2);
    const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vx += ((tx - this.x) * 30 - this.vx * 7) * h; this.vz += ((tz - this.z) * 30 - this.vz * 7) * h;
      this.x += this.vx * h; this.z += this.vz * h;
    }
    let loss = Math.max(0, this.lean - 1) * this.l.hurt * 1.6 + Math.max(0, rough - 5) * this.l.hurt * 0.05 * (this.weak === 'bumps' ? 1.8 : 0.6) * hold;
    loss *= dt;
    this.condition = clamp(this.condition - loss);
    return loss;
  }
  crash(force: number) {
    const loss = Math.min(14, Math.max(0, force - 2.5)) * this.l.hurt * 0.16 * (this.weak === 'bumps' ? 1.4 : 1) * (this.braced ? 0.5 : 1);
    this.vz += 2.5;
    this.condition = clamp(this.condition - loss);
    return loss;
  }
}
export const cargoPay = (condition: number) => 0.35 + 0.65 * clamp(condition / 0.9);
