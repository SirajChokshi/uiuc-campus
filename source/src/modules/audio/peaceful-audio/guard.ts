import { allows } from '../../../core/peaceful.ts';
import type { AudioService, SoundHandle } from '../api.ts';
import type { SoundDef } from '../catalog.ts';
import type { Loop, Mixer, PlayOpts, Variant, Voice } from '../mixer.ts';
import { mayHear, roughSound } from './sounds.ts';
import { standIn } from './stand-ins.ts';

type Fn = (this: unknown, ...a: any[]) => unknown;

export const quietNow = () => !allows('fight') || !allows('police') || !allows('harm') || !allows('theft') || !allows('mission');

const made = new WeakSet<Fn>();
const guarded = new WeakMap<object, Set<string>>();

export function guard<T extends object>(o: T, key: string, wrap: (f: Fn) => Fn) {
  const had = (o as Record<string, unknown>)[key];
  if (typeof had !== 'function') return;
  let keys = guarded.get(o);
  if (!keys) guarded.set(o, (keys = new Set()));
  if (keys.has(key)) return;
  keys.add(key);
  const own = Object.getOwnPropertyDescriptor(o, key);
  if (!own) {
    let p = Object.getPrototypeOf(o);
    while (p && p !== Object.prototype && !Object.hasOwn(p, key)) p = Object.getPrototypeOf(p);
    if (p && p !== Object.prototype) guard(p, key, wrap);
  }
  const around = (f: Fn) => {
    if (made.has(f)) return f;
    const g = wrap(f);
    made.add(g);
    return g;
  };
  let now = around((o as Record<string, Fn>)[key]);
  Object.defineProperty(o, key, {
    configurable: true, enumerable: !!own?.enumerable,
    get: () => now,
    set: (f: Fn) => { now = typeof f === 'function' ? around(f) : f; },
  });
}

const rough = (d: SoundDef) => {
  const r = roughSound(d.name, d.group) ?? (d.group === 'Assets' && d.desc && d.desc !== d.name ? roughSound(d.desc, d.group) : null);
  return !!r && !allows(r);
};

export const heardVoice = (name: string) => { const r = roughSound(name); return !r || allows(r); };

export function heardDef(d: SoundDef, at?: { x: number; z: number } | null): SoundDef | null {
  if (!d || typeof d.name !== 'string' || !rough(d)) return d;
  const s = standIn(d.name, at);
  if (s && !!s.loop === !!d.loop) return s;
  if (mayHear(d.name, d.group)) mayHear(d.desc, d.group);
  return null;
}

const heardName = (n: string, at?: { x: number; z: number } | null) => {
  const r = roughSound(n);
  if (!r || allows(r)) return n;
  return standIn(n, at)?.name ?? (mayHear(n) ? n : null);
};

export function guardMixer(m: Mixer, silentVoice: (m: Mixer, d: SoundDef) => Voice, silentLoop: (m: Mixer, d: SoundDef) => Loop) {
  if (!quietNow()) return;
  const one = (none: (m: Mixer, d: SoundDef) => unknown) => (f: Fn): Fn => function (d: SoundDef, o?: { at?: { x: number; z: number } | null }, ...a) {
    const s = heardDef(d, o?.at);
    return s || !d ? f.call(this, s, o, ...a) : none(this as Mixer, d);
  };
  guard(m, 'play', one(() => null));
  guard(m, 'loose', one(() => false));
  guard(m, 'loop', one(silentLoop));
  guard(m, 'start', (f) => function (d: SoundDef, v: Variant, o?: PlayOpts, loop?: boolean) {
    const s = heardDef(d, o?.at);
    if (s === d) return f.call(this, d, v, o, loop);
    const self = this as Mixer;
    if (!s) return silentVoice(self, d);
    if (loop) return silentVoice(self, s);
    return self.play(s, o) ?? silentVoice(self, s);
  });
  const silence = (self: Mixer): Variant => ({ buffer: self.ac.createBuffer(1, 1, 8000), gain: 0, authored: false });
  guard(m, 'load', (f) => function (d: SoundDef, cb: (v: Variant) => void, ...a) { return !d || !rough(d) ? f.call(this, d, cb, ...a) : cb(silence(this as Mixer)); });
  guard(m, 'loadLayers', (f) => function (d: SoundDef, cb: (v: Variant[]) => void, ...a) { return !d || !rough(d) ? f.call(this, d, cb, ...a) : cb([silence(this as Mixer)]); });
  guard(m, 'prewarm', (f) => function (defs: SoundDef[], ...a) {
    return f.call(this, Array.isArray(defs) ? defs.filter((d) => !d || !rough(d)) : defs, ...a);
  });
  guard(m.ducking, 'event', (f) => function (e: { name: string }, ...a) { return !e || heardName(e.name) ? f.call(this, e, ...a) : undefined; });
}

export function guardService(s: AudioService, none: SoundHandle) {
  if (!quietNow()) return;
  const pick = (n: string, o?: { at?: { x: number; z: number } }) => (typeof n === 'string' ? heardName(n, o?.at) : n);
  guard(s, 'play', (f) => function (n: string, ...a) { const k = pick(n, a[0]); if (k !== null) return f.call(this, k, ...a); });
  guard(s, 'loop', (f) => function (n: string, ...a) { const k = pick(n, a[0]); return k !== null ? f.call(this, k, ...a) : none; });
  guard(s, 'warm', (f) => function (l: readonly string[], ...a) { return f.call(this, Array.isArray(l) ? l.filter((n) => typeof n !== 'string' || !roughSound(n)) : l, ...a); });
}

export function guardQueue(h: object) {
  if (!quietNow()) return;
  const one = (f: Fn): Fn => function (d: SoundDef, o?: { at?: { x: number; z: number } | null }, ...a) { const s = heardDef(d, o?.at); return s || !d ? f.call(this, s, o, ...a) : null; };
  guard(h, 'request', one);
  guard(h, 'loop', one);
  guard(h, 'auto', (f) => function (n: string, ...a) {
    const k = typeof n === 'string' ? heardName(n, a[0]?.at) : n;
    if (k !== null) return f.call(this, k, ...a);
  });
}
