
import { FloorLight, type FieldData } from './hero-daylight.ts';
import { writeFloor } from './hero-layers.ts';
import type { Joint, LiveLight } from './hero-live.ts';
import { someOpen, windowsOf } from './hero-open.ts';
import type { HeroLevel, HeroSpec, HeroWindow } from './hero-spec.ts';
import { poolNight, poolNightAlone, writeNight } from './int-interiors/after-dark-light.ts';

type Gain = { lamps: number; day: number };
interface Share { floors: FloorLight[]; gain: Gain[]; light: LiveLight | null; spent: [number, number]; alone?: FieldData[] }

export class PooledLight {
  readonly sky: boolean;
  private spec: HeroSpec;
  private shares = new Set<Share>();
  private field: FloorLight[] = [];
  private blank: FloorLight[] = [];
  private exp = 1;
  private dirty = new Set<number>();
  private batching = false;
  private closed = false;
  private owed = false;
  private written: FloorLight[] = [];
  private texels: Uint16Array | null = null;
  private night: Uint16Array | null = null;
  windows: HeroWindow[];

  constructor(spec: HeroSpec, sky: boolean) { this.spec = spec; this.sky = sky; this.windows = spec.windows; }

  share() {
    const s: Share = { floors: [], gain: [], light: null, spent: [0, 0] };
    const joint: Joint = {
      sky: this.sky,
      join: (floors, gain, exp, alone) => {
        this.exp = exp; s.alone = alone;
        if (!this.blank.length) this.blank = floors.map((f) => f.pooled([]));
        s.floors = floors.map((f, i) => (f.measured ? f : this.blank[i]));
        floors.forEach((f, i) => {
          const from = this.lead(i), own = f.weight;
          if (from && from.floors[i].weight > own) gain[i] = { ...from.gain[i] };
          if (f.measured) this.dirty.add(i);
        });
        s.gain = gain.map((g) => ({ ...g }));
        this.shares.add(s);
      },
      room: (shell, small) => {
        let a = shell, b = small;
        for (const o of this.shares) { a -= o.spent[0]; b -= o.spent[1]; }
        return [Math.max(0, a), Math.max(0, b)];
      },
      spend: (shell, small) => { s.spent[0] += shell; s.spent[1] += small; },
    };
    return {
      joint,
      attach: (light: LiveLight) => { s.light = light; this.sync(light); },
      drop: () => {
        if (this.closed) { this.shares.delete(s); s.light = null; return; }
        if (!this.shares.has(s)) return;
        if (this.batching) s.floors.forEach((f, i) => {
          if (f.measured && this.dirty.has(i) && ![...this.shares].some((o) => o !== s && o.floors[i].measured)) {
            this.field[i] = this.settled(i); this.dirty.delete(i); this.owed = true;
          }
        });
        this.shares.delete(s);
        s.floors.forEach((f, i) => { if (f.measured && this.lead(i)) this.dirty.add(i); });
        s.light = null;
        if (!this.batching) this.sync();
      },
    };
  }

  close() { this.closed = true; this.dirty.clear(); this.written = []; this.texels = this.night = null; }

  batch<T>(letGo: () => T): T {
    if (this.batching || this.closed) return letGo();
    this.batching = true;
    try { return letGo(); } finally {
      this.batching = false;
      if (!this.closed && (this.dirty.size || this.owed)) { this.sync(); this.arrive(); }
    }
  }

  private lead(i: number) {
    let best: Share | undefined;
    for (const s of this.shares) if (s.floors[i].measured && (!best || s.floors[i].weight > best.floors[i].weight)) best = s;
    return best;
  }

  private settled(i: number) {
    const L = this.spec.levels, l = L[i], from = [...this.shares].map((s) => s.floors[i]).filter((f) => f.measured);
    const one = from.length <= 1 && [...this.shares].find((s) => (from.length ? s.floors[i] === from[0] : !!s.alone));
    const pre = one && one.alone?.[i];
    if (pre) {
      const f = new FloorLight(this.blank[i].G, pre.base, [], pre);
      if (!from.length || poolNightAlone(f, from[0])) return f;
    }
    const f = this.blank[i].pooled(from), est = !this.sky && this.windows.length > 0 && someOpen(l);
    f.finish(windowsOf(l, this.windows.filter((w) => w.level === l.level || (!!w.n && w.y + w.h / 2 > l.y + 1 && w.y - w.h / 2 < l.y + l.h))), est);
    if (est) { const k = (this.lead(i) ?? [...this.shares][0]).gain[i].day * this.exp * 0.6; for (let c = 0; c < f.day.length; c++) f.day[c] *= k; }
    poolNight(f, from);
    return f;
  }

  private sync(fresh?: LiveLight) {
    if (this.closed) return;
    const now = this.dirty.size > 0 || this.owed;
    this.owed = false;
    this.blank.forEach((_, i) => { if (!this.field[i] || this.dirty.has(i)) this.field[i] = this.settled(i); });
    this.dirty.clear();
    const lead = this.first;
    const texels = this.encode();
    for (const s of this.shares) if (s.light && (now || s.light === fresh)) s.light.refill(this.field, s.light === lead, texels);
  }

  private encode() {
    const G = this.field[0].G, n = this.field.length, day = (this.texels ??= new Uint16Array(G.nx * G.nz * n * 8));
    this.field.forEach((f, i) => {
      if (this.written[i] === f) return;
      writeFloor(day, G, f, i, n);
      this.written[i] = f; this.night = null;
    });
    return { day, night: () => { if (!this.night) writeNight((this.night = new Uint16Array(day.length / 2)), this.field); return this.night; } };
  }

  update(l: HeroLevel, at: { x: number; z: number }) { for (const s of this.shares) s.light?.update(l, at); }
  arrive() { for (const s of this.shares) s.light?.arrive(); }
  get first() { for (const s of this.shares) if (s.light) return s.light; return null; }
}
