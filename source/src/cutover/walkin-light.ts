
import { lightHost, type LightHost, type LightKit } from './walkin-light-host.ts';
import { timeLeft } from './walkin-light-ease.ts';
import { drawing, ended, Look, type Around, type Door, type Doorlight, type DoorView } from './walkin-light-look.ts';

type Any = any;

const PATIENCE = 1.5;
const IDLE = 10;

export interface Found { door: Door | null; light: Doorlight | null; fader?(): Promise<unknown> | undefined; peer?: Peer | null; alone?: boolean }
export interface Peer { view?: DoorView | null; hold?(on: boolean): void; tune?: ((spec: Any) => void) | null; stage?: ((door: Any, load: Any) => boolean) | null }

export const walkinLight = (ctx: Any): WalkinLight | null => (lightHost.of?.(ctx) as WalkinLight | null | undefined) ?? null;

export class WalkinLight implements LightHost {
  readonly view = null;
  readonly look = new Look(true);
  readonly stats = { views: 0, crossings: 0, cut: 0, mode: 'off', k: 0, shown: 0, trust: 0, bias: 0, failed: '' };
  place: Any = null;
  private ctx: Any;
  private find: () => Found;
  private kit: LightKit | null = null;
  private door: Door | null = null;
  private off: (() => void) | null = null;
  private c: Any = null;
  private group: Any = null;
  private crossing = false;
  private leaving = false;
  private hurry = false;
  private r = NaN;
  private away = 0;
  private idle = 0;
  private tail = false;
  private peer: Peer | null = null;
  private warm: Promise<unknown> | null = null;
  private a: Around = { inside: false, depth: 0, left: Infinity, sunY: 1, deck: 0, leaving: false, bound: false };

  constructor(ctx: Any, find: () => Found) { this.ctx = ctx; this.find = find; this.look.waits = () => !!find().light?.waiting; this.listen(); }

  get k() { return this.look.view ? this.look.k : this.inside() ? 1 : 0; }
  get easing() { return this.tail || this.look.easing || this.owes; }
  private get owes() { const L = this.look; return !!L.view && !L.apart && !L.progress.inside && !L.done; }
  get active() { return this.look.mixing; }
  get shown() { return this.look.view ? this.look.shown : 0; }
  get driving() { return !!this.look.view; }

  private inside() { return !!this.ctx.services.interiors?.inside; }
  private usable() { const d = this.find().door; return d?.usable ? d : null; }

  hold(p: Any) {
    this.place = p;
    if (this.c) this.describe();
  }
  before() { this.crossing = true; }
  after() {
    if (!this.crossing) return;
    this.crossing = false;
    this.stats.crossings++;
    this.hurry = false; this.away = 0; this.r = NaN;
    this.frame(0);
  }
  rest() {
    this.end();
    this.place = null; this.crossing = false;
  }

  part(kit: LightKit): Any {
    this.kit = kit;
    this.join();
    this.listen();
    const mine = (c: Any) => { const P = kit.prepared(); return P && P.hero === c.door.hero ? P : null; };
    return {
      readying: () => this.ready(),
      opened: (c: Any) => {
        if (!this.usable()) return;
        const carry = this.tail && this.look.progress.inside === !!c.inside && this.group === c.load?.group && !!this.door?.view && drawing(this.door.view);
        if (this.c) this.end(carry);
        this.join();
        void this.ready();
        this.c = c; this.group = c.load?.group ?? null; this.r = NaN; this.away = 0; this.leaving = this.hurry = false;
        if (!carry) this.look.begin(!!c.inside);
        this.listen();
        kit.prepare(c.door.hero, c.door.exit.inside.level, c.door);
        this.describe();
        this.frame(0);
      },
      crossing: (c: Any) => {
        if (this.c !== c) return;
        const P = mine(c) ?? kit.prepare(c.door.hero, c.door.exit.inside.level, c.door);
        if (P && !c.inside) { P.place.shown = P.drawn; if (P.drawn) P.update(); }
        this.before();
      },
      crossed: (c: Any) => {
        if (this.c !== c) return;
        const P = mine(c);
        if (P) {
          kit.freshen(P.load, false);
          if (!c.inside) { P.place.shown = P.drawn; P.update(); }
        }
        this.after();
      },
      update: (c: Any, dt: number) => { if (this.c === c) this.guard(() => this.frame(dt)); },
      lingers: (c: Any, left = Infinity) => {
        if (this.c !== c || !this.look.view) return false;
        this.leaving = true;
        if (left <= 0) this.hurry = true;
        return !this.look.done;
      },
      closed: (c: Any) => {
        if (this.c === c) {
          this.after();
          const v = this.look.view;
          if (v && this.easing && !ended(v) && this.door?.view === v) { this.tail = true; this.peer?.hold?.(true); return; }
          this.end();
        }
        const P = kit.prepared();
        if (P && !(P.asked && P.drawn)) P.release();
      },
      tick: (dt: number) => {
        if (this.tail) { this.guard(() => this.follow(dt)); if (this.tail) return; }
        const P = kit.prepared();
        if (P && (!P.live || (!this.c && (this.inside() || (P.seen && !P.drawn) || (!P.drawn && (this.idle += dt) > IDLE))))) P.release();
        else if (P?.drawn || this.c) this.idle = 0;
      },
      rest: () => { kit.prepared()?.release(); this.rest(); },
    };
  }

  private join() {
    const D = this.find().peer;
    if (!D || D === this.peer) return;
    this.peer = D;
    const kit = this.kit!;
    D.stage = (d) => !!d?.hero && !!kit.prepare(d.hero, d.exit.inside.level, d);
    const was = D.tune;
    D.tune = (spec) => { was?.(spec); if (this.look.view?.spec === spec) this.look.again(); };
  }

  private follow(dt: number) {
    const v = this.look.view;
    if (v && this.door?.view === v && this.inside() === !!this.c.inside) { this.leaving = true; this.frame(dt); }
    else { this.end(); }
    if (this.tail && this.look.done) this.end();
    if (!this.tail) { const P = this.kit!.prepared(); if (P && !(P.asked && P.drawn)) P.release(); }
  }

  private ready() {
    if (this.warm) return this.warm;
    const { door, light: L, fader } = this.find();
    const job = L?.usable ? L.ready?.() : door?.usable ? fader?.() : undefined;
    if (!job) return;
    return (this.warm = Promise.race([Promise.resolve(job).catch(() => false), new Promise((ok) => setTimeout(ok, PATIENCE * 1000))]));
  }

  private listen() {
    const d = this.find().door;
    if (!d || d === this.door) return;
    this.off?.();
    this.door = d;

    this.off = typeof d.onView === 'function' ? d.onView((v) => { if (this.c && v) this.guard(() => this.frame(0)); }) : null;
  }

  private describe() {
    const P = this.kit?.prepared(), c = this.c;
    if (!P || !c || P.hero !== c.door.hero) { this.look.occupy = null; return; }
    P.place.at ??= P.at;
    this.look.occupy = P.place;
  }

  private mine(v: DoorView | null | undefined): DoorView | null { return v?.spec && !ended(v) ? v : null; }

  private frame(dt: number) {
    const c = this.c, L = this.look;
    if (!c) return;
    const v = this.mine(this.door?.view);
    if (v !== L.view) {
      if (v) {
        L.apart = !!this.find().light?.usable;
        L.alone = !!this.find().alone;
        this.stats.views++;
        this.stats.mode = L.apart ? 'apart' : 'whole';
      }
      L.attach(v);
    }
    if (!v) return;
    if (!L.apart && !drawing(v) && this.find().light?.usable) { L.apart = true; this.stats.mode = 'apart'; }
    const a = this.a, d = c.door, pl = this.ctx.services.player, p = pl.position, env = this.ctx.services.env;
    const dx = p.x - d.at.x, dz = p.z - d.at.z, r = Math.hypot(dx, dz);
    if (dt > 0) {
      if (Number.isFinite(this.r)) this.away += ((r - this.r) / dt - this.away) * Math.min(1, dt * 6);
      this.r = r;
    }
    a.inside = !!c.inside;
    a.depth = dx * d.nx + dz * d.nz;
    a.left = this.hurry ? 0 : this.tail || this.peer?.view === v ? Infinity : timeLeft(r, this.away, Math.max(d.reachIn ?? 0, d.reachOut ?? 0));
    a.sunY = env?.sunDirection?.y ?? 1;
    a.deck = env?.host?.state?.deck ?? 0;
    a.leaving = this.leaving; a.over = this.tail;
    a.bound = this.away < -0.3; a.away = this.away > 0.3;
    if (dt > 0) this.leaving = false;
    L.step(dt, a);
    if (!L.apart && !a.inside && dt > 0) L.occupy?.follow?.();
    const S = this.stats;
    S.k = +L.k.toFixed(3); S.shown = +L.shown.toFixed(3); S.trust = +L.trust.k.toFixed(3); S.bias = +(L.meter.bias ?? 0).toFixed(3);
  }

  private guard(f: () => void) {
    try { f(); } catch (e) {
      this.stats.failed = String((e as Error)?.message ?? e);
      console.warn('[walkin] light', e);
      this.end();
    }
  }

  private end(carry = false) {
    const tail = this.tail;
    if (tail) { this.tail = false; this.peer?.hold?.(false); }
    if (carry) return;
    if (this.look.easing) this.stats.cut++;
    this.look.release(tail);
    this.look.occupy = null;
    this.c = this.group = null;
    this.stats.mode = 'off';
  }
}
