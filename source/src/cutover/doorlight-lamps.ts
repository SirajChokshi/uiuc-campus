import type { Any } from './api.ts';
import { Hooks } from './doorlight-hooks.ts';



export interface LampSpec { at: { x: number; y: number; z: number }; color?: Any; power?: number; range?: number }

interface Entry {
  lamp: Any;
  off: (() => void) | null;
  expected: boolean;
  spec?: LampSpec;
}

const near = (a: Any, b: Any, r: number) => Math.abs(a.x - b.x) <= r && Math.abs(a.y - b.y) <= r && Math.abs(a.z - b.z) <= r;
const EXACT = 0.02, CLOSE = 0.75;
const GRACE = 1.5;

export class DoorLamps {
  readonly stats = { ghosts: 0, adopted: 0, carried: 0 };
  private P: Any;
  private list: Entry[] = [];
  private by = new Map<Any, Entry>();
  private own = new Set<Any>();
  private hidden: Any[] = [];
  private hooks = new Hooks();
  private add: Any;
  private quiet = false;
  private inside = false;
  private grace = 0;
  private left: Any[] = [];
  private holds: (x: number, y: number, z: number) => boolean = () => false;
  private known = false;
  private specs: LampSpec[] | null = null;

  constructor(pool: Any) { this.P = pool; }

  get usable() { return !!this.P?.full && Array.isArray(this.P.slots) && typeof this.P.pass === 'function'; }
  owns(l: Any) { return this.by.has(l) || this.own.has(l); }

  start(specs: LampSpec[] | undefined, gone: (() => void)[], inside: boolean, holds: (x: number, y: number, z: number) => boolean, at?: { x: number; z: number }) {
    this.stop();
    if (!this.usable) return;
    const P = this.P;
    this.inside = inside; this.holds = holds; this.known = !!specs; this.grace = 0;
    this.add = P.add;
    this.hooks.wrap(P, 'add', (was: Any) => {
      this.add = was;
      return (...a: Any[]) => {
        const off = was.apply(P, a);
        if (this.quiet) return off;
        const l = P.full.get(off)?.[0];
        if (!l || l.indoors || P.adding) return off;
        this.came(l);
        const mine = () => { this.went(l); off(); };
        P.full.set(mine, P.full.get(off));
        return mine;
      };
    });
    for (const q of specs ?? []) {
      if (!q?.at) continue;
      const e = this.ghost(q.at, q.color, q.power, q.range, true);
      if (!e) continue;
      e.spec = q;
      const real = this.find(e.lamp);
      if (real) { this.drop(e); e.lamp = real; this.by.set(real, e); this.own.add(real); }
    }
    if (!inside) this.hide(gone);
    else if (!specs && at) for (const l of P.around(at.x, at.z, 40)) if (!l.indoors && holds(l.x, l.y, l.z)) this.own.add(l);
    this.count();
  }

  again(specs: LampSpec[]) {
    if (!this.hooks.on) return;
    const is = (e: Entry, q: LampSpec) => e.spec === q || (!e.spec && near(e.lamp, q.at, EXACT));
    this.specs = specs;
    this.unload();
    if (!this.inside) for (const q of specs) {
      if (!q?.at || this.list.some((e) => is(e, q))) continue;
      const e = this.ghost(q.at, q.color, q.power, q.range, true);
      if (!e) continue;
      e.spec = q;
      const real = this.find(e.lamp);
      if (real) { this.drop(e); e.lamp = real; this.by.set(real, e); this.own.add(real); }
    }
    this.count();
  }

  private unload() {
    const specs = this.specs;
    if (!specs) return;
    for (const e of [...this.list]) if (e.off && !specs.some((q) => e.spec === q || (!e.spec && near(e.lamp, q.at, EXACT)))) this.forget(e);
    this.left = this.left.filter((e) => this.list.includes(e));
  }

  private find(l: Any): Any {
    for (const o of this.P.around(l.x, l.z, 1)) if (o !== l && !o.indoors && !this.by.has(o) && near(o, l, EXACT) && o.power > 0) return o;
    return null;
  }

  private ghost(at: Any, color: Any, power: Any, range: Any, expected: boolean): Entry | null {
    const off = this.make(at, color, power, range), lamp = this.P.full.get(off)?.[0];
    if (!lamp) { off(); return null; }
    if (lamp.power <= 0) { off(); return null; }
    const e = { lamp, off, expected };
    this.list.push(e); this.by.set(lamp, e);
    return e;
  }
  private make(at: Any, color: Any, power: Any, range: Any): () => void {
    this.quiet = true;
    try { return this.add.call(this.P, at, color ?? undefined, power ?? undefined, range ?? undefined, false); } finally { this.quiet = false; }
  }
  private drop(e: Entry) { this.by.delete(e.lamp); e.off?.(); e.off = null; }

  private hand(a: Any, b: Any) {
    const P = this.P;
    if (a.slot < 0 || b.slot >= 0 || P.slots[a.slot]?.lamp !== a) return;
    const s = P.slots[a.slot];
    if (s.gone) { s.gone = false; a.score = 0; }
    P.pass(a, b);
  }

  private match(l: Any, r: number) {
    let best: Entry | null = null, d = Infinity;
    for (const e of this.list) {
      if (!e.off || !near(e.lamp, l, r)) continue;
      const k = Math.abs(e.lamp.x - l.x) + Math.abs(e.lamp.y - l.y) + Math.abs(e.lamp.z - l.z);
      if (k < d) { d = k; best = e; }
    }
    return best;
  }

  private came(l: Any) {
    if (l.power <= 0) return;
    const e = this.match(l, EXACT) ?? (this.grace > 0 || !this.known ? this.match(l, CLOSE) : null);
    if (e) {
      this.hand(e.lamp, l);
      this.drop(e);
      e.lamp = l; this.by.set(l, e);
      this.own.add(l); this.stats.adopted++;
      this.count();
    } else if (this.holds(l.x, l.y, l.z)) this.own.add(l);
  }

  private went(l: Any) {
    const e = this.by.get(l), mine = !!e || this.own.has(l);
    this.own.delete(l);
    if (mine) this.carry(l, e);
  }

  private carry(l: Any, e: Entry | undefined) {
    const off = this.make(l, l.color, 1, l.range), g = this.P.full.get(off)[0];
    g.power = l.power; this.P.full.get(off)[1] = l.power;
    this.hand(l, g);
    this.by.delete(l);
    const n = e ?? { lamp: g, off, expected: false };
    n.lamp = g; n.off = off;
    if (!e) this.list.push(n);
    this.by.set(g, n);
    this.left.push(n);
    this.stats.carried++;
    this.count();
  }

  private hide(gone: (() => void)[]) {
    for (const f of gone) {
      const e = this.P.full.get(f);
      if (e && e[0].power > 0) { this.hidden.push([e[0], e[0].power]); e[0].power = 0; }
    }
    if (this.hidden.length) this.P.timer = 0;
  }
  private show() {
    for (const [l, p] of this.hidden) if (l.power === 0) l.power = p;
    if (this.hidden.length) this.P.timer = 0;
    this.hidden = [];
  }

  cross(inside: boolean, gone: () => (() => void)[]) {
    if (!this.hooks.on || inside === this.inside) return;
    this.inside = inside; this.grace = GRACE;
    this.left = [];
    if (inside) this.show(); else this.hide(gone());
  }

  frame(dt: number) {
    if (!this.hooks.on) return;
    if (this.specs && this.left.length) this.unload();
    if (this.inside) {
      if (this.left.length) { if (this.grace <= 0) for (const e of this.left) if (e.off) this.forget(e); this.left = []; }
      if (this.grace > 0 && (this.grace -= dt) <= 0) for (const e of [...this.list]) if (e.off) this.forget(e);
    } else {
      this.left = [];
      if (this.grace > 0) this.grace -= dt;
    }
    this.count();
  }

  private forget(e: Entry) { this.drop(e); this.list.splice(this.list.indexOf(e), 1); }
  private count() { let n = 0; for (const e of this.list) if (e.off) n++; this.stats.ghosts = n; }

  stop() {
    for (const e of this.list) if (e.off) e.off();
    this.list = []; this.left = []; this.specs = null; this.by.clear(); this.own.clear();
    this.show();
    this.hooks.off();
    this.stats.ghosts = 0;
  }
}
