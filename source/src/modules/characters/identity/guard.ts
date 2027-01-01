import type { Form, Identity } from './identities.ts';
import type { Model, Wardrobe } from '../authored.ts';
import type { Appearance } from '../api.ts';
import type { Gender } from '../gender/index.ts';
import { allowing, wearable, wears } from './gender.ts';

type Dress = (m: Model, job?: string) => Form;
type Call = (i: Identity, ...rest: unknown[]) => unknown;
const CASTS = ['made', 'appear', 'fix', 'drive'];

export function hold(f: Form): () => void {
  const { kit, tints, scale } = f, height = f.look.height, look = f.look;
  const lock = (o: object, k: string, v: unknown) => Object.defineProperty(o, k, { get: () => v, set: () => {}, configurable: true, enumerable: v !== undefined });
  lock(f, 'kit', kit); lock(f, 'tints', tints); lock(f, 'scale', scale); lock(look, 'height', height);
  return () => {
    const free = (o: object, k: string, v: unknown) => Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: true });
    if (kit === undefined) delete f.kit; else free(f, 'kit', kit);
    free(f, 'tints', tints); free(f, 'scale', scale); free(look, 'height', height);
  };
}

const FAMILIES = ['f', 'm'] as const;
const aliases = new WeakMap<Model, Model>(), reals = new WeakMap<Model, Model>();
const aliasOf = (k: Model) => {
  let a = aliases.get(k);
  if (!a) {
    const family = FAMILIES.find((f) => f !== k.kit!.family)!;
    a = Object.create(k) as Model;
    Object.defineProperties(a, { kit: { value: { ...k.kit, family }, enumerable: true }, female: { value: family === 'f', enumerable: true } });
    aliases.set(k, a);
    reals.set(a, k);
  }
  return a;
};
const real = (m: Model) => reals.get(m) ?? m;

interface Only { gender: Gender; unstated: boolean }

export function guardCast(cast: object, only: (i: Identity) => Only | null, around: (i: Identity, run: (dress: Dress) => unknown) => unknown) {
  const c = cast as Record<string, Call> & { S?: { wardrobe: Wardrobe } };
  let now: Only | null = null;
  const stage = c.S;
  if (stage) {
    const view = Object.create(stage) as { wardrobe: Wardrobe };
    let from: Wardrobe | null = null, w: Wardrobe | null = null;
    Object.defineProperty(view, 'wardrobe', { get: () => {
      const W = stage.wardrobe;
      if (!now) return W;
      if (from !== W || !w) {
        from = W;
        const v = Object.create(W) as Wardrobe;
        const ok = (m: Model | null) => (m && now && !wears(m, now.gender, now.unstated) ? null : m);
        Object.defineProperties(v, {
          models: { get: () => (now ? wearable(W.models, now.gender, now.unstated) : W.models) },
          onCall: { get: () => (now ? wearable(W.onCall, now.gender, now.unstated) : W.onCall) },
        });
        v.named = (a: Appearance) => ok(W.named(a));
        v.crew = (j: string) => allowing(!!now?.unstated, () => W.crew(j, now?.gender));
        v.kits = () => {
          if (!now) return W.kits();
          const kits = W.kits(now.gender);
          return kits.length ? [kits[0], aliasOf(kits[0])] : W.kits();
        };
        w = v;
      }
      return w;
    } });
    c.S = view;
  }
  for (const k of CASTS) {
    const call = c[k];
    if (typeof call !== 'function') continue;
    c[k] = (i, ...rest) => {
      const at = k === 'drive' ? 2 : rest.length - 1;
      if (typeof rest[at] !== 'function') return call.call(c, i, ...rest);
      const was = now;
      now = only(i);
      try {
        return around(i, (d) => { const next = rest.slice(); next[at] = (m: Model, j?: string) => d(real(m), j); return call.call(c, i, ...next); });
      } finally { now = was; }
    };
  }
}
