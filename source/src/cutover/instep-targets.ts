
export const GRACE = 3, LONGEST = 60;
export const STEP = 48 << 20, HURRIED = 200 << 20;
const RATE = 30;

export interface TargetInfo { bytes: number; held: number; measured: boolean; width: number; height: number; holds: number; grace: number; left: number }
export interface HoldOptions { targets?: boolean; hurry?: boolean; grace?: number }
export interface Hold {
  readonly ready: Promise<boolean>;
  readonly wants: boolean;
  readonly left: number;
  targets(on: boolean): Promise<boolean>;
  hurry(): void;
  release(): void;
}

export interface Keeper {
  built(): boolean;
  build(): void;
  drawing(): boolean;
  may(led: boolean): boolean;
  size(): { width: number; height: number };
  measure(): { bytes: number; held: number; measured: boolean };
  lost(): boolean;
  raise(most: number): boolean;
  drop(): void;
  tight(): boolean;
}

const graceOf = (g: number | undefined) => (typeof g === 'number' && Number.isFinite(g) ? Math.min(LONGEST, Math.max(0, g)) : GRACE);

interface Entry { wants: boolean; hurry: boolean; grace: number; live: boolean; done: ((ok: boolean) => void) | null;   led: boolean }

export class Targets {
  private K: Keeper;
  private holds = new Set<Entry>();
  private idle = -1;
  private grace = GRACE;
  private kept = false;
  private up = false;

  constructor(K: Keeper) { this.K = K; }

  private get wanting() { let n = 0; for (const h of this.holds) if (h.wants) n++; return n; }

  info(): TargetInfo {
    const m = this.K.measure(), s = this.K.size();
    return { ...m, width: s.width, height: s.height, holds: this.wanting, grace: GRACE, left: this.idle > 0 ? +this.idle.toFixed(2) : 0 };
  }

  hold(o: HoldOptions = {}, led = false): Hold {
    const e: Entry = { wants: o.targets !== false, hurry: !!o.hurry, grace: graceOf(o.grace), live: true, done: null, led };
    this.holds.add(e);
    if (e.wants) this.idle = -1;
    let ready = this.promise(e);
    const self = this;
    return {
      get ready() { return ready; },
      get wants() { return e.live && e.wants; },
      get left() { return e.live && e.done ? self.estimate(e) : 0; },
      targets(on) {
        if (!e.live) return Promise.resolve(false);
        on = !!on;
        if (on === e.wants) return ready;
        e.wants = on;
        if (on) self.idle = -1; else self.letGo(e.grace);
        const was = e.done;
        ready = self.promise(e);
        if (was) void ready.then(was);
        return ready;
      },
      hurry() { e.hurry = true; },
      release() {
        if (!e.live) return;
        e.live = false; self.holds.delete(e);
        e.done?.(false);
        if (e.wants) self.letGo(e.grace);
      },
    };
  }

  private promise(e: Entry): Promise<boolean> {
    if (this.met(e)) return Promise.resolve(true);
    return new Promise((ok) => { e.done = (v) => { e.done = null; ok(v); }; });
  }

  private met(e: Entry) { return this.K.built() && (!e.wants || this.up || this.K.drawing()); }

  private estimate(e: Entry) {
    let s = this.K.built() ? 0 : 0.1;
    if (e.wants && !this.up && !this.K.drawing()) {
      const m = this.K.measure();
      s += Math.max(1, Math.ceil((m.bytes - m.held) / (e.hurry ? HURRIED : STEP))) / RATE;
    }
    return +s.toFixed(2);
  }

  private letGo(grace: number) {
    if (this.wanting) return;
    this.grace = grace;
    if (this.kept && !this.K.drawing()) this.idle = grace;
  }

  keep(): boolean {
    let g = -1;
    for (const h of this.holds) if (h.wants) g = Math.max(g, h.grace);
    if (g < 0) { this.kept = this.up = false; this.idle = -1; return false; }
    this.kept = true; this.grace = g; this.idle = -1;
    return true;
  }

  tick(dt: number) {
    if (!this.holds.size && !this.kept) return;
    const K = this.K;
    if (!K.built()) {
      if ([...this.holds].some((h) => !h.led)) K.build();
      if (!K.built()) { for (const h of this.holds) if (!h.led) h.done?.(false); return; }
    }
    else if (K.drawing()) { this.up = false; this.idle = -1; }
    else if (this.wanting) {
      if (this.up && K.lost()) this.up = false;
      let hurry = false, led = true;
      for (const h of this.holds) if (h.wants) { hurry ||= h.hurry; led &&= h.led; }
      if (!this.up && K.may(led)) {
        this.kept = true;
        this.up = K.raise(hurry ? HURRIED : STEP);
      }
    } else if (this.kept) {
      if (this.idle < 0) this.idle = this.grace;
      this.idle -= dt;
      if (this.idle <= 0 || K.tight()) { this.kept = this.up = false; this.idle = -1; K.drop(); }
    }
    for (const h of this.holds) if (h.done && this.met(h)) h.done(true);
  }
}
