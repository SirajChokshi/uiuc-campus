import type { SkateSession, TrickKind } from './api.ts';

export interface Flip {
  name: string;
  points: number;
  roll: number;
  spin: number;
  pitch: number;
  grab?: 'front' | 'back';
  seconds: number;
}

const f = (name: string, points: number, roll: number, spin: number, pitch = 0, seconds = 0.4): Flip => ({ name, points, roll, spin, pitch, seconds });
const TAU = Math.PI * 2;

const FLIPS: Flip[][] = [
  [f('Kickflip', 200, TAU, 0, 0, 0.38), f('Kickflip', 200, TAU, 0, 0, 0.38), f('Heelflip', 200, -TAU, 0, 0, 0.38)],
  [f('Tre Flip', 450, TAU, TAU, 0, 0.45), f('Pop Shove-It', 150, 0, TAU / 2, 0, 0.36), f('Varial Heelflip', 350, -TAU, -TAU / 2, 0, 0.45)],
];
const MORE: Flip[] = [
  f('Impossible', 350, 0, 0, TAU, 0.46), f('Hardflip', 400, TAU, -TAU / 2, 0, 0.46),
  f('Inward Heelflip', 400, -TAU, TAU / 2, 0, 0.46),
];
const GRABS: Flip[] = [
  { name: 'Melon Grab', points: 300, roll: 0, spin: 0, pitch: 0, grab: 'front', seconds: 0.46 },
  { name: 'Indy Grab', points: 300, roll: 0, spin: 0, pitch: 0, grab: 'back', seconds: 0.46 },
];

const FAMILIES = [[FLIPS[0][0], MORE[1], FLIPS[1][0]], [FLIPS[1][1], MORE[0]], [FLIPS[0][2], MORE[2], FLIPS[1][2]]];
const CYCLE = [FLIPS[0][0], FLIPS[0][2], FLIPS[1][1], FLIPS[0][0], FLIPS[1][0], FLIPS[0][2], MORE[0], FLIPS[1][2]];

export function flipFor(back: boolean, right: number, nth = 0, grab = false): Flip {
  const c = right < -0.4 ? 0 : right > 0.4 ? 2 : 1;
  if (grab) return GRABS[c === 1 ? nth % 2 : c ? 1 : 0];
  if (!back && c === 1) return CYCLE[nth % CYCLE.length];
  if (back && c !== 1) return FLIPS[1][c];
  const fam = FAMILIES[c];
  return fam[nth % fam.length];
}

export function classify(name: string): { base: string; kind: TrickKind; spin: number } {
  const m = /^(\d+)(?: (.*))?$/.exec(name), spin = m ? Number(m[1]) / 180 : 0, base = m ? m[2] ?? 'Spin' : name;
  const kind: TrickKind = m && !m[2] ? 'spin' : base === 'Ollie' ? 'ollie' : /Grab$/.test(base) ? 'grab' : /Manual$/.test(base) ? 'manual'
    : /Gap$/.test(base) ? 'gap' : /^(50-50|5-0|Nosegrind|Boardslide|Tailslide)$/.test(base) ? 'grind' : 'flip';
  return { base, kind, spin };
}

export interface Grind { name: string; points: number;   across: number;   tilt: number }

export function grindFor(angle: number, thin: boolean, nth = 0): Grind {
  if (Math.abs(angle) > 0.6) return { name: 'Boardslide', points: 250, across: 1.35, tilt: 0 };
  if (!thin && nth % 3 === 2) return { name: 'Tailslide', points: 250, across: 1.2, tilt: -0.12 };
  return [
    { name: '50-50', points: 150, across: 0, tilt: 0 },
    { name: '5-0', points: 200, across: 0, tilt: 0.24 },
    { name: 'Nosegrind', points: 200, across: 0, tilt: -0.24 },
  ][nth % 3];
}

export const WINDOW = 1.6;
const MAX_MULT = 10;

export interface Done { name: string; points: number }

export const halfTurns = (angle: number) => Math.floor((Math.abs(angle) + 0.9) / Math.PI);

export class Combo {
  base = 0;
  count = 0;
  left = 0;
  readonly names: string[] = [];
  private seen = new Map<string, number>();
  private rules: SkateSession | null = null;
  private landed = new Map<string, number>();
  share = 1;

  set session(r: SkateSession | null) { this.rules = r; this.landed.clear(); this.share = 1; }
  get session() { return this.rules; }
  get cap() { return this.rules?.maxMult ?? MAX_MULT; }
  get mult() { return Math.max(1, Math.min(this.cap, this.count)); }

  private shareOf(name: string) {
    if (!this.rules?.worth) return 1;
    const t = classify(name);
    return this.rules.worth(t, this.landed.get(t.base) ?? 0);
  }
  get total() { return Math.round(this.base * this.mult); }

  value(name: string, points: number) {
    return Math.max(10, Math.round((points * Math.max(0.25, 0.75 ** (this.seen.get(name) ?? 0)) * this.shareOf(name)) / 5) * 5);
  }

  add(name: string, points: number): Done {
    const v = this.value(name, points);
    if (this.rules?.worth) {
      const t = classify(name);
      this.share = t.kind === 'manual' ? 1 : this.shareOf(name);
      this.landed.set(t.base, (this.landed.get(t.base) ?? 0) + 1);
    }
    this.seen.set(name, (this.seen.get(name) ?? 0) + 1);
    this.base += v;
    this.count++;
    this.names.push(name);
    if (this.names.length > 4) this.names.shift();
    this.left = WINDOW;
    return { name, points: v };
  }

  addJump(names: Done[], spin: number, gap: number): Done[] {
    const turns = halfTurns(spin), out: Done[] = [];
    names.forEach((n, i) => {
      if (i === 0 && turns) out.push(this.add(`${turns * 180} ${n.name === 'Ollie' ? '' : n.name}`.trim(), (n.name === 'Ollie' ? 0 : n.points) + 150 * turns));
      else out.push(this.add(n.name, n.points));
    });
    if (!names.length && turns) out.push(this.add(`${turns * 180}`, 150 * turns));
    if (gap >= 0.9) out.push(this.add('Stair Gap', Math.min(800, 250 + gap * 250)));
    return out;
  }

  tick(dt: number, busy: boolean) {
    if (!this.count || busy) return null;
    this.left -= dt;
    return this.left <= 0 ? this.bank() : null;
  }

  bank() {
    if (!this.count) return null;
    const r = { points: this.total, count: this.count };
    this.clear();
    return r;
  }

  clear() { this.base = this.count = this.left = 0; this.names.length = 0; this.seen.clear(); }
}

export const grindPoints = (g: Grind, held: number) => g.points + Math.min(held, 6) * 180;
export const manualPoints = (held: number) => 80 + Math.min(held, 8) * 110;
