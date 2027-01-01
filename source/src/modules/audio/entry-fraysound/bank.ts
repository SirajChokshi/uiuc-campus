import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { IDLE } from '../action/reels.ts';
import type { SoundDef } from '../catalog.ts';
import type { Rng } from '../dsp.ts';
import type { Mixer, PlayOpts, Register, Variant, Voice } from '../mixer.ts';
import { byRegister, entryRegister, takeRegister } from '../voice/register.ts';
import { withSlice } from '../samples.ts';
import { EACH, KINDS, type Job, type Raw } from './forge.ts';
import { Smith } from './smith.ts';
import { PARTS, RATE, RECIPES, defOf, type Cry, type Ingredient, type Kit, type Sound } from './sounds.ts';

export { share } from './forge.ts';

interface Cut { path: string; start: number; length: number; voice?: Register }
type Library = Pick<Assets, 'fetch' | 'entries'>;

const CRIES: Record<string, Cry> = { grunt_effort: 'effort', grunt: 'hurt', grunt_heavy: 'heavy' };

const fits = (a: unknown, n: unknown) => typeof a === 'number' && typeof n === 'number' && a >= 0 && n >= 0.05 && n <= 5;

const WANTED = new Set<string>(Object.values(PARTS).flat());

export function cutsOf(entries: Iterable<AssetEntry>) {
  const out = new Map<string, Cut[]>();
  for (const e of entries) {
    const x = e?.extra as Record<string, unknown> | undefined;
    if (e?.category !== 'audio' || !e.path || !x || !Array.isArray(x.takes)) continue;
    const cry = typeof x.takes_for === 'string' && Object.hasOwn(CRIES, x.takes_for) ? x.takes_for : null;
    if (!cry && !x.gamefx && !x.foley) continue;
    for (const t of x.takes as { sound?: string; foley?: string; start: number; length: number; voice?: Register; gender?: string }[]) {
      const name = cry ?? t?.sound ?? t?.foley;
      if (!t || typeof name !== 'string' || (!cry && !WANTED.has(name)) || !fits(t.start, t.length)) continue;
      const l = out.get(name);
      if (l && l[0].path !== e.path) continue;
      const c = { path: e.path, start: t.start, length: t.length, voice: cry ? takeRegister(t) ?? entryRegister(e) : t.voice };
      if (l) l.push(c); else out.set(name, [c]);
    }
  }
  return out;
}

type Got<K> = [K, Raw[]][];
const soon = () => new Promise<void>((ok) => setTimeout(ok, 0));

class Cutter {
  private lib: Library;
  private open = new Map<string, { all: Promise<AudioBuffer | null>; n: number }>();
  private decoder: OfflineAudioContext | null = null;
  constructor(lib: Library) { this.lib = lib; }

  private async decode(path: string) {
    const r = await this.lib.fetch(path);
    if (!r.ok) return null;
    const bytes = await r.arrayBuffer();
    return (this.decoder ??= new OfflineAudioContext(1, 1, RATE)).decodeAudioData(bytes);
  }

  async cut<K>(want: Map<K, Cut[]>): Promise<Got<K>> {
    const out = new Map<K, Raw[]>();
    await Promise.all([...new Set([...want.values()].flatMap((l) => l.map((c) => c.path)))].map(async (path) => {
      let f = this.open.get(path);
      if (!f) this.open.set(path, (f = { all: this.decode(path).catch(() => null), n: 0 }));
      f.n++;
      const all = await f.all;
      if (--f.n === 0) this.open.delete(path);
      if (!all) return;
      for (const [k, cuts] of want) for (const c of cuts) {
        if (c.path !== path) continue;
        const a = Math.round(c.start * RATE), n = Math.min(Math.round(c.length * RATE), all.length - a);
        if (n < c.length * RATE - RATE * 0.01) continue;
        const x = withSlice(all, 0, a, n, (d) => d.slice()), l = out.get(k);
        if (l) l.push({ x, voice: c.voice }); else out.set(k, [{ x, voice: c.voice }]);
      }
    }));
    return [...out];
  }
}

interface Made { def: SoundDef; list: Variant[]; last: number }
interface Throat { def: SoundDef; cries: Partial<Record<Cry, Made>> }

export class Bank {
  private m: Mixer; private cutter: Cutter | null; private lib: Library | undefined; private rng: Rng;
  private cuts: Map<string, Cut[]> | null = null;
  private made = new Map<Sound, Made>();
  private kits = new Set<Kit>();
  private asked = new Map<Ingredient, Promise<unknown>>();
  private pools: Promise<unknown> | null = null;
  private throats = new Map<string, Throat>();
  private used = 0; private era = 0;
  private live: Voice[] = [];
  private smith: Smith | null = null;
  private pending = new Set<Promise<unknown>>();

  constructor(m: Mixer, lib: Library | undefined, rng: Rng) {
    this.m = m; this.rng = rng;
    this.lib = lib?.entries?.size && typeof OfflineAudioContext !== 'undefined' ? lib : undefined;
    this.cutter = this.lib ? new Cutter(this.lib) : null;
  }
  private get lean() { return this.m.maxVoices <= 20; }
  private index() { return (this.cuts ??= cutsOf(this.lib?.entries.values() ?? [])); }
  private get forge() { return (this.smith ??= new Smith(typeof AudioContext !== 'undefined')); }
  private cut<K>(want: Map<K, Cut[]>): Promise<Got<K>> { return this.cutter && want.size ? this.cutter.cut(want) : Promise.resolve([]); }
  private track(p: Promise<unknown>) { const q: Promise<unknown> = p.catch(() => {}).then(() => { this.pending.delete(q); }); this.pending.add(q); return q; }
  async ready() { while (this.pending.size) await Promise.all(this.pending); }

  private async make(j: Job, urgent: boolean, into: () => Made) {
    const era = this.era, d = await this.forge.add(j, urgent);
    if (era === this.era && d.pcm) into().list.push({ buffer: this.m.buffer(d.pcm), gain: 1, authored: !!d.recorded });
  }

  want(kit: Kit) {
    this.used = this.m.ac.currentTime;
    if (this.kits.has(kit)) return;
    this.kits.add(kit);
    const era = this.era;
    void this.track(soon().then(() => (era === this.era ? this.build(kit, era) : undefined)));
  }
  private build(kit: Kit, era: number) {
    const names = (Object.keys(RECIPES) as Sound[]).filter((n) => RECIPES[n].kit === kit);
    const want = new Map<Ingredient, Cut[]>(), waits: Promise<unknown>[] = [];
    for (const n of names) for (const p of RECIPES[n].needs) {
      const had = this.asked.get(p);
      if (had) { waits.push(had); continue; }
      const src = PARTS[p].find((q) => this.index().has(q));
      if (src) want.set(p, this.index().get(src)!.slice(0, this.lean ? 2 : 4));
    }
    if (want.size) {
      const fed = this.cut(want).then((takes) => (era === this.era && takes.length ? this.forge.add({ kind: 'takes', takes }) : null));
      for (const p of want.keys()) this.asked.set(p, fed);
      waits.push(fed);
    }
    const make = (name: Sound, i: number) => this.make({ kind: 'sound', name, i }, !i, () => {
      let s = this.made.get(name);
      const r = RECIPES[name];
      if (!s) this.made.set(name, (s = { def: defOf(name, r.desc, r.dur, r.level, r.loop ? { loop: 'exact', bus: 'ambience' } : {}), list: [], last: -1 }));
      return s;
    });
    return Promise.all(waits).then(() => {
      if (era !== this.era) return;
      const all: Promise<void>[] = [];
      for (let i = 0; i < (this.lean ? 2 : 4); i++) for (const n of names) if (i < RECIPES[n].vars) all.push(make(n, i));
      return Promise.all(all);
    });
  }

  hear() {
    this.used = this.m.ac.currentTime;
    if (this.pools) return this.pools;
    const want = new Map<Cry, Cut[]>(), era = this.era;
    return (this.pools = soon().then(() => {
      for (const [n, c] of Object.entries(CRIES)) { const l = this.index().get(n); if (l) want.set(c, byRegister(l, 12)); }
      return this.cut(want);
    }).then((cries) => (era === this.era ? this.forge.add({ kind: 'cries', cries }) : null)));
  }

  cast(reg: Register, slot: number, drill: boolean) {
    const key = `${reg}${slot}${drill}`, pools = this.hear();
    if (this.throats.has(key)) return;
    const t: Throat = { def: defOf(drill ? 'fray_cop' : 'fray_voice', 'A fighter\'s own voice', 0.4, 0.07), cries: {} };
    this.throats.set(key, t);
    const era = this.era, each = this.lean ? 2 : EACH;
    void this.track(pools.then(() => {
      if (era !== this.era) return;
      const all: Promise<void>[] = [];
      for (let i = 0; i < each; i++) for (const cry of KINDS) all.push(this.make({ kind: 'cry', reg, slot, drill, cry, i, each }, !i, () => (t.cries[cry] ??= { def: t.def, list: [], last: -1 })));
      return Promise.all(all);
    }));
  }

  private start(s: Made | undefined, o: PlayOpts, loop = false): Voice | null {
    if (!s?.list.length) return null;
    if (!loop && this.m.voices.size >= this.m.maxVoices) {
      let n = 0;
      for (const v of this.m.voices) if (!v.loop) n++;
      if (n >= this.m.maxVoices) return null;
    }
    let i = Math.floor(this.rng() * s.list.length) % s.list.length;
    if (s.list.length > 1 && i === s.last) i = (i + 1) % s.list.length;
    s.last = i; this.used = this.m.ac.currentTime;
    const v = this.m.start(s.def, s.list[i], o, loop);
    if (!loop) { if (this.live.length > 16) this.live = this.live.filter((q) => q.alive); this.live.push(v); }
    return v;
  }
  has(n: Sound) { return this.made.has(n); }
  hush(all: boolean) {
    const now = this.m.ac.currentTime;
    for (const v of this.live) if (v.alive && (all || v.start > now)) v.stop(all ? 0.25 : 0.02);
    this.live = all ? [] : this.live.filter((v) => v.alive);
  }
  play(n: Sound, o: PlayOpts) {
    if (!this.kits.has(RECIPES[n].kit)) this.want(RECIPES[n].kit);
    return this.start(this.made.get(n), { ...o, pitch: (o.pitch ?? 1) * (0.96 + this.rng() * 0.08), volume: (o.volume ?? 1) * (0.92 + this.rng() * 0.16) });
  }
  loop(n: Sound, o: PlayOpts) { return this.start(this.made.get(n), o, true); }
  cry(reg: Register, slot: number, drill: boolean, c: Cry, o: PlayOpts) {
    const t = this.throats.get(`${reg}${slot}${drill}`);
    if (!t) { this.cast(reg, slot, drill); if (drill) { this.want('holds'); this.want('police'); } return null; }
    return this.start(t.cries[c], { ...o, pitch: (o.pitch ?? 1) * (0.98 + this.rng() * 0.04) });
  }

  trim() {
    if ((!this.kits.size && !this.pools) || this.m.ac.currentTime - this.used < IDLE) return;
    this.era++; this.made.clear(); this.kits.clear(); this.throats.clear(); this.asked.clear(); this.pools = null;
    this.smith?.close(); this.smith = null;
  }
}
