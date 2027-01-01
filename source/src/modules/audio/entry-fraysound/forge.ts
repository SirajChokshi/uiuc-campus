import type { Pcm } from '../dsp.ts';
import { BLOW_RATE, mixBlow, ready, split, type BlowKind, type Layer, type Layers } from './blows.ts';
import { fitting, genderOfRegister, type Register } from '../voice/register.ts';
import { DRILL, RECIPES, TIMBRES, brightness, colour, leveled, plainCry, render, within, type Cry, type Ingredient, type Sound, type Takes } from './sounds.ts';

export const EACH = 3;
export const KINDS: Cry[] = ['hurt', 'effort', 'heavy'];

export function share<T>(sorted: readonly T[], lean: number, each = EACH): T[] {
  const n = Math.min(each, sorted.length), at = Math.round(lean * (sorted.length - n));
  return sorted.slice(at, at + n);
}

export interface Raw { x: Float32Array; voice?: Register }
export type Job =
  | { kind: 'takes'; takes: [Ingredient, Raw[]][] }
  | { kind: 'cries'; cries: [Cry, Raw[]][] }
  | { kind: 'sound'; name: Sound; i: number }
  | { kind: 'layers'; layers: Layers }
  | { kind: 'blow'; blow: BlowKind; i: number; split: boolean }
  | { kind: 'cry'; reg: Register; slot: number; drill: boolean; cry: Cry; i: number; each: number };
export interface Done { pcm?: Pcm; recorded?: boolean }

const usable = (l: Raw[]) => l.flatMap((r) => { const x = leveled(r.x); return x ? [{ x, voice: r.voice }] : []; });

export class Forge {
  private takes: Takes = {};
  private cries = {} as Record<Cry, Record<Register, Float32Array[]>>;
  private recorded = { low: false, high: false };
  private layers: Record<Layer, Float32Array[]> | null = null;
  private real = false;

  run(j: Job): Done {
    switch (j.kind) {
      case 'takes':
        for (const [p, l] of j.takes) { const u = usable(l); if (u.length) this.takes[p] = u.map((r) => r.x); }
        return {};
      case 'cries': {
        const got = new Map(j.cries.map(([c, l]) => [c, usable(l)] as const).filter(([, l]) => l.length));
        const same = (v: Register) => [...got.values()].map((l) => fitting(l, v)).find((l) => l.length) ?? [];
        this.recorded = { low: same('low').length > 0, high: same('high').length > 0 };
        for (const c of KINDS) {
          const of = (v: Register) => {
            const mine = fitting(got.get(c) ?? [], v), use = mine.length ? mine : same(v);
            return use.length ? use.map((t) => [brightness(t.x), t.x] as const).sort((a, b) => a[0] - b[0]).map((t) => t[1]) : [0, 1, 2].map((i) => plainCry(c, genderOfRegister(v), i));
          };
          this.cries[c] = { low: of('low'), high: of('high') };
        }
        return {};
      }
      case 'layers': this.layers = ready(j.layers); this.real = Object.keys(j.layers).length > 0; return {};
      case 'blow': {
        const x = mixBlow((this.layers ??= ready({})), j.blow, j.i);
        return { pcm: { rate: BLOW_RATE, ch: j.split ? split(x) : [x] }, recorded: this.real };
      }
      case 'sound': {
        const r = RECIPES[j.name], a = render(j.name, this.takes, j.i);
        if (r.stereo) a.ch.push(render(j.name, this.takes, j.i, 1).ch[0]);
        return { pcm: a, recorded: r.needs.some((p) => this.takes[p]) };
      }
      case 'cry': {
        const set = j.drill ? DRILL : TIMBRES, v = within(set[j.slot % set.length], genderOfRegister(j.reg)), x = share(this.cries[j.cry][j.reg], v.lean, j.each)[j.i];
        return x ? { pcm: colour(x, j.cry, v, j.drill, j.i), recorded: this.recorded[j.reg] } : {};
      }
      default: { const never: never = j; throw new Error(never); }
    }
  }
}
