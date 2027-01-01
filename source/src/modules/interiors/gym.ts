import { clamp } from './geom.ts';

type Dir = 0 | 1 | 2 | 3;
interface Spot { k: string; u: number; v: number; f: Dir }
export interface Gear { k: string; id: string; local: boolean }

export interface Floor {
  W: number; D: number; wants: string[]; about: string; annex: boolean;
  room: { h: number };
  o: { density?: number };
  via: Map<string, string>;
  items: { kind: string }[];
  size(k: string): [number, number, number];
  knows(w: string): boolean;
  lineup(kind: string, src: string): string[];
  adopt(kind: string, src: string, as?: string): Gear | null;
  put(p: Spot): boolean;
  against(k: string, sides: Dir[], frac?: number, o?: object, more?: undefined, any?: boolean): Spot | null;
  grid(u0: number, v0: number, u1: number, v1: number, du: number, dv: number, make: (u: number, v: number, i: number, j: number) => Spot | null, max: number): number;
}

const NUDGE = [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]];
const at = (k: string, u: number, v: number): Spot => ({ k, u, v, f: 0 });
const exact = (a: Floor, kind: string, src: string, as = src) => (a.knows(src) ? a.adopt(kind, src, as)?.k ?? null : null);
const light = (a: Floor) => (a.o.density ?? 1) < 1;
const programme = (a: Floor) => /crossfit|orangetheory|olympic|\bpower\b|\bhiit\b/.test(a.about);

function cardio(a: Floor, kinds: string[]): string[] {
  const listed = a.wants.find((w) => w === 'elliptical' || w === 'elliptical_trainer');
  if (!listed && programme(a)) return kinds;
  const e = exact(a, 'treadmill', listed ?? 'elliptical', 'elliptical');
  if (!e) return kinds;
  const out = kinds.map((k) => (k === 'exercise_bike' && a.via.has(k) ? a.adopt(k, k)?.k ?? k : k));
  return [out[0], e, ...out.slice(1)];
}

export function cardioRows(a: Floor, kinds: string[], cols: number, rows: number) {
  const line = cardio(a, kinds);
  if (line === kinds) return null;
  const block = clamp(Math.floor((Math.max(1, cols) * rows) / (line.length + 1)), 1, 4), had = a.items.length;
  return (j: number) => line[(j + Math.floor((a.items.length - had) / block)) % line.length];
}

class Turn {
  private i = 0;
  private keys: string[];
  private run: number;
  constructor(keys: string[], run = 1) { this.keys = keys; this.run = run; }
  put(place: (k: string) => boolean) {
    const n = this.keys.length, first = Math.floor(this.i / this.run);
    for (let t = 0; t < n; t++) {
      if (!place(this.keys[(first + t) % n])) continue;
      this.i = t ? (first + t) * this.run + 1 : this.i + 1;
      return true;
    }
    return false;
  }
}

interface Mix { floor: string[]; wall: string[] }

function machines(a: Floor): Mix | null {
  const asked = a.wants.includes('weight_machine'), racks = a.wants.some((w) => /squat|weight_rack|power_rack/.test(w));
  if (!asked && !(racks && !programme(a))) return null;
  const ids = a.lineup('squat_rack', 'weight_machine');
  if (ids.length < 2) return null;
  const lead = a.adopt('squat_rack', asked ? 'weight_machine' : 'squat_rack');
  if (!lead || (lead.local && !asked)) return null;
  const most = light(a) ? 3 : 6;
  const others = ids.map((id) => a.adopt('squat_rack', id, 'weight_machine')).filter((m): m is Gear => !!m && m.id !== lead.id && a.size(m.k)[1] <= a.room.h - 0.05).map((m) => m.k);
  const mix = [lead.k, ...others];
  const rack = asked && racks ? a.adopt('squat_rack', 'squat_rack') : null;
  if (rack && rack.id !== lead.id) mix.splice(2, 0, rack.k);
  const kept = mix.slice(0, most);
  const broad = (k: string) => { const [w, , d] = a.size(k); return w > 2.6 && w > d * 2; };
  const floor = kept.filter((k) => !broad(k));
  if (floor.length < 2) return null;
  const turns = lead.local && racks && floor[0] === lead.k ? floor.flatMap((k, i) => (i > 1 ? [lead.k, k] : [k])) : floor;
  return { floor: turns, wall: kept.filter(broad).slice(0, 1) };
}

function wallMachines(a: Floor, mix: Mix) {
  let n = 0;
  if (!a.annex) for (const k of mix.wall) for (let i = 0; i < (a.W * a.D > 300 ? 2 : 1); i++) if (a.against(k, [3, 1, 2], i ? 0.7 : 0.35, {}, undefined, true)) n++;
  return n ? 1 : 0;
}

function circuits(a: Floor, mix: Mix, u0: number, v0: number, u1: number, v1: number, most: number) {
  const turn = new Turn(mix.floor, (u1 - u0) * (v1 - v0) > 400 ? 2 : 1);
  const area = Math.max(0, (u1 - u0) * (v1 - v0)), tight = area < 150, aisle = tight ? 0.8 : 1;
  const w = Math.max(tight ? 2.2 : 3, Math.max(...mix.floor.map((k) => a.size(k)[0])) + aisle);
  const d = Math.max(tight ? 2.4 : 3, Math.max(...mix.floor.map((k) => a.size(k)[2])) + aisle);
  const grow = Math.max(1, Math.sqrt(area / (w * d * most))), du = w * grow, dv = d * grow;
  const nu = Math.max(1, Math.floor((u1 - u0) / du + 0.01)), nv = Math.max(1, Math.floor((v1 - v0) / dv + 0.01));
  const order = (i: number, j: number) => (i + j) % 3 === 2;
  let n = 0;
  if (v1 - v0 >= 1.6 && u1 - u0 >= 1.4) for (let j = 0; j < nv; j++) for (let i = 0; i < nu && n < most; i++) {
    for (const [x, y] of NUDGE) {
      const u = (u0 + u1) / 2 + (i - (nu - 1) / 2 + x) * du, v = (v0 + v1) / 2 + (j - (nv - 1) / 2 + y) * dv;
      if (order(i, j) ? a.put(at('weight_bench', u, v)) : turn.put((k) => a.put(at(k, u, v)))) { n++; break; }
    }
  }
  if (!a.items.some((i) => i.kind === 'squat_rack')) turn.put((k) => !!a.against(k, [1, 3, 0, 2]));
}

export function strengthFloor(a: Floor, from: number): boolean {
  const mix = machines(a);
  if (!mix) return false;
  const edge = 0.6 + wallMachines(a, mix);
  circuits(a, mix, edge, from, a.W - edge, a.D - 1, light(a) ? 16 : 36);
  return true;
}

export function fitnessFloor(a: Floor): boolean {
  const plain = ['treadmill', 'exercise_bike'], mix = machines(a), line = cardio(a, plain);
  if (!mix && line === plain) return false;
  const { W, D } = a;
  const rower = line !== plain && a.via.get('exercise_bike') === 'rowing_machine' ? exact(a, 'exercise_bike', 'rowing_machine') : null;
  if (rower) line.push(rower);
  const deep = Math.max(...line.map((k) => a.size(k)[2]));
  const du = 1.5, dv = Math.max(3, deep + 0.9), rows = clamp(Math.round(D / 9), 1, 2), front = 0.8, back = Math.max(front + dv, Math.min(D - 1, front + rows * dv));
  let end = W - 1, s = [0.8, front + 0.45 + rows * dv + 0.4, W - 0.8, D - 1];
  if (mix && s[3] - s[1] < 2.4 && W > D * 1.3 && W > 8) { end = W / 2; s = [W / 2 + 0.3, 0.8, W - 0.8, D - 0.8]; }
  const room = Math.floor((end - 1) / du + 0.01), block = clamp(Math.floor(room / (line.length + 1)), 1, 4), had = a.items.length;
  const pick = (i: number, j: number) => (line === plain ? (j === 1 || (j === 0 && i % 5 === 4) ? 'exercise_bike' : 'treadmill') : line[(j + Math.floor((a.items.length - had) / block)) % line.length]);
  a.grid(1, front, end, back, du, dv, (u, v, i, j) => at(pick(i, j), u, v), light(a) ? 12 : 24);
  if (!mix) {
    a.grid(1, 7.5, W - 1, D - 1.5, 3.2, 3.2, (u, v, i, j) => at((i + j) % 2 ? 'squat_rack' : 'weight_bench', u, v), 30);
    return true;
  }
  const edge = wallMachines(a, mix);
  circuits(a, mix, s[0] === 0.8 ? s[0] + edge : s[0], s[1], s[2] - edge, s[3], light(a) ? 12 : 30);
  return true;
}
