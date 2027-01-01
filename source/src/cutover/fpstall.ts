import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import { pacingOf } from '../core/pipelines.ts';
import { portalsFor } from '../core/portals.ts';
import { indoorView, type IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import { foretold } from '../modules/render/hillclimb/walkin-quick-foretold.ts';
import { cut, type Any } from './api.ts';
import { ledger } from './doorprep-binds.ts';
import { Builder, buildable, learn, outdoors } from './exitwarm-build.ts';
import { fpHooks, seldom } from './fpstall-hooks.ts';
import { Payer, orderFor, share, type Light } from './fpstall-pay.ts';
import { indoors } from './inbind-homes.ts';





export const BOOT = 6000, LOAD = 2000, DOOR = 1500;
export const HOLD = 3000;
const HURRY = 3, CALM = 1;
const EASE = 4, LEAST = 100;
const LOOK = 1000;

const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
const G: Any = globalThis;
const NONE = () => null;

interface Job { m: Any; mat: Any; geo: Any; light: Light; spare: boolean }

export class FirstPersonPrep {
  readonly stats = { bootMs: 0, loadMs: 0, doorMs: 0, held: 0, heldMs: 0, late: 0, gaveUp: 0 };
  private ctx: Ctx;
  private env: Any;
  private r: Any;
  private b: Builder;
  private pay: Payer;
  private shared: typeof ledger | null;
  private out: IndoorView | null = null;
  private known = new WeakMap<object, { mat: Any; geo: Any; of: Partial<Record<Light, Any[] | null>> }>();
  private busy = false;
  private off = false;
  private fetched = false;
  private next = 0;
  private look = 0;
  private todo: Job[] = [];
  private waits: Light | null = null;
  private since = 0;
  private spent = new Set<Light>();
  private hooked = false;
  private joined = false;

  static of(ctx: Ctx, holds: boolean): FirstPersonPrep | null {
    const env: Any = ctx.services.env, r: Any = ctx.renderer;
    if (!env?.movers?.target || typeof env.ahead?.ready !== 'function' || !buildable(r) || !fpHooks.root) return null;
    return new FirstPersonPrep(ctx, env, holds);
  }

  private constructor(ctx: Ctx, env: Any, holds: boolean) {
    this.ctx = ctx; this.env = env; this.r = ctx.renderer;
    this.b = new Builder(this.r, ctx.scene, ctx.camera);
    this.shared = cut.notes.doorprep ? ledger : null;
    this.pay = new Payer(this.r.backend, this.shared);
    share(this.pay);
    fpHooks.told = () => { this.look = 0; };
    if (holds) this.guard();
  }

  get report() { return { hold: this.stats, build: this.b.stats, pay: this.pay.stats }; }

  private fail(e: unknown) { this.off = true; this.todo = []; this.pay.stop(); console.warn('[fpstall] off', e); }
  private free() { const r = this.r; return !this.off && !r._precompilationState && !r._currentRenderContext && !r._isDeviceLost; }

  private fetch() {
    if (this.fetched || !fpHooks.fetch || !(this.ctx.services.player as Any)?.character?.member) return;
    this.fetched = true;
    fpHooks.fetch();
  }

  private meshes(): Any[] {
    const out: Any[] = [], root: Any = fpHooks.root;
    const parts = new Set<Any>([...fpHooks.parts, ...(root?.children ?? [])]);
    for (const p of parts) p.traverse((o: Any) => { if (o.isMesh && o.material && !Array.isArray(o.material) && o.geometry?.attributes?.position) out.push(o); });
    return out;
  }
  private loaded() { const n = new Set([...fpHooks.parts].filter((o: Any) => !o.isMesh).map((o) => o.name)); return n.size >= 2 && !fpHooks.coming; }

  private entry(m: Any) {
    let e = this.known.get(m);
    if (!e || e.mat !== m.material || e.geo !== m.geometry) this.known.set(m, (e = { mat: m.material, geo: m.geometry, of: {} }));
    return e;
  }

  private lists(): { outside: Any; inside: Any } | null { const L = this.env.host?.shared?.infeat?.lists; return L?.inside && L.outside ? L : null; }
  private takes(m: Any) { try { return !!this.env.host?.shared?.interior?.parts?.takes?.(m.material, NONE); } catch { return false; } }

  private gather(order: readonly Light[], spares = false) {
    const all = this.meshes(), L = this.lists();
    this.todo = [];
    for (const spare of spares ? [false, true] : [false]) for (const light of order) for (const m of all) {
      if (seldom(m.geometry) !== spare || this.entry(m).of[light] !== undefined) continue;
      if (light === 'room' && (!L || !this.takes(m))) continue;
      this.todo.push({ m, mat: m.material, geo: m.geometry, light, spare });
    }
  }

  private order(): Light[] {
    if (G.__dxwarm?.v) return orderFor('generated');
    const D = G.__inbind?.doors;
    return orderFor(D?.door?.kind ?? D?.kind);
  }

  private here(): Light {
    if (!this.env.within) return 'out';
    return this.lists() && this.env.host.shared.interior?.parts?.holds?.() ? 'room' : 'in';
  }

  private wanted(): Light[] { const h = this.here(); return h === 'out' ? this.order() : [h, ...this.order().filter((l) => l !== h)]; }

  private view(light: Light): IndoorView | null {
    if (light === 'out') return (this.out ??= learn(this.r, this.ctx.scene, this.ctx.camera, this.env.movers.target));
    if (this.env.ahead.stage < 2) this.env.ahead.ready();
    const v: IndoorView | null = this.env.indoor?.ahead?.view ?? indoorView.view?.(this.r) ?? null;
    const L = this.lists();
    return v && light === 'room' && L ? { ...v, lights: L.inside } : v;
  }

  private build(): boolean {
    const j = this.todo.shift();
    if (!j || j.m.material !== j.mat || j.m.geometry !== j.geo) return false;
    const e = this.entry(j.m), got: Any[] = [];
    let made = false;
    const run = () => {
      const v = this.view(j.light);
      e.of[j.light] = got;
      if (!v) return;
      e.of[j.light] = null;
      let open = true;
      made = this.b.within(v, (p) => {
        got.push(p);
        const f = this.shared ? this.b.fit(p) ?? this.shared.fit(p) : this.b.made(p) ? this.b.fit(p) : null;
        if (f && !this.off) this.pay.want(p, codeLength(p.vertexProgram) + codeLength(p.fragmentProgram), f, j.light, j.spare);
        if (!open) e.of[j.light] = got;
      }, (one) => one(j.m, 0));
      open = false;
      if (got.length || !this.b.flight.size) e.of[j.light] = got;
      else void Promise.allSettled([...this.b.flight]).then(() => { e.of[j.light] = got; });
    };
    let top = j.m;
    while (top.parent) top = top.parent;
    const lone = top !== fpHooks.root && top !== this.ctx.scene;
    if (lone) top.parent = fpHooks.root;
    try { if (j.light === 'out') outdoors(this.ctx, this.env, run); else indoors(this.ctx, this.env, run); } finally { if (lone) top.parent = null; }
    return made;
  }

  private async work(until: number, order: readonly Light[], only: boolean, load = 0) {
    this.busy = true;
    try {
      while (performance.now() < until && !this.off) {
        if (this.free()) {
          this.gather(only ? order.slice(0, 1) : order);
          const t = performance.now();
          while (this.todo.length && this.b.flight.size < HURRY && performance.now() - t < 30) this.build();
        }
        const paid = this.pay.tick('covered', order, only);
        const coming = !this.loaded() && performance.now() < load;
        if (this.todo.length && this.b.flight.size < HURRY) { await nap(0); continue; }
        const wait = paid ?? (this.b.flight.size ? Promise.race(this.b.flight) : null);
        if (!wait && !coming) break;
        await Promise.race([wait ?? nap(20), nap(Math.max(0, Math.min(100, until - performance.now())))]).catch(() => {});
      }
    } catch (e) { this.fail(e); } finally { this.busy = false; this.look = 0; }
  }

  private join() {
    if (this.joined) return;
    this.joined = true;
    (pacingOf(this.r) as Any)?.follow?.(() => this.tick());
  }

  early() { try { this.fetch(); } catch (e) { this.fail(e); } }

  async boot(pay: boolean) {
    this.join();
    if (!pay || this.off) return;
    const t0 = performance.now();
    try {
      this.early();
      while (!fpHooks.parts.size && performance.now() - t0 < LOAD) { this.early(); await nap(20); }
      this.stats.loadMs = Math.round(performance.now() - t0);
      if (!fpHooks.parts.size) return;
      if (this.env.ahead.stage < 2) this.env.ahead.ready();
      try { const D = G.__inbind; if (D && !this.env.within) { D.joined ||= !!D.join?.(); D.doors?.look?.(); } } catch {   }
      await this.work(t0 + BOOT, this.wanted(), false, t0 + LOAD);
      if (this.pay.working) this.stats.late++;
    } catch (e) { this.fail(e); } finally { this.stats.bootMs = Math.round(performance.now() - t0); }
  }

  hook() {
    const arrive = indoorView.arrive;
    if (!arrive || this.hooked || this.off) return;
    this.hooked = true;
    indoorView.arrive = () => {
      const first = arrive(), mine = () => {
        if (this.off || this.busy || !this.env.within || !fpHooks.parts.size) return undefined;
        const l = this.here();
        try { this.gather([l]); } catch (e) { this.fail(e); return undefined; }
        if (!this.todo.length && !this.pay.owesFor(l) && !this.b.flight.size) return undefined;
        const t0 = performance.now();
        return this.work(t0 + DOOR, [l], true).finally(() => { this.stats.doorMs += Math.round(performance.now() - t0); });
      };
      return first ? first.then(mine, mine) : mine();
    };
  }

  private lightOf(o: Any, m: Any, lights: Any): Light {
    if (this.r._renderTarget === this.env.movers.target) return 'out';
    const L = this.lists();
    if (!L) return 'in';
    const use = lights === L.outside && foretold.lights ? foretold.lights(o, m, lights) : lights;
    return use === L.inside ? 'room' : 'in';
  }

  private owes(o: Any, light: Light) {
    const e = this.entry(o);
    if (light === 'room' && !this.takes(o)) light = 'in';
    const got = e.of[light];
    if (got === undefined) {
      this.todo = this.todo.filter((j) => j.m !== o || j.light !== light);
      this.todo.unshift({ m: o, mat: o.material, geo: o.geometry, light, spare: false });
      return true;
    }
    if (got === null) return true;
    let owed = false;
    for (const p of got) if (this.pay.owes(p)) { this.pay.need(p, light); owed = true; }
    return owed;
  }

  private guard() {
    const r = this.r, direct = r._renderObjectDirect, self = this, { scene, camera } = this.ctx;
    let frame = -1;
    const verdict = new Map<Light, boolean>();
    const hook = function (this: Any, o: Any, m: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) {
      const root = fpHooks.root;
      if (root && root.parent && cam === camera && s === scene && !self.off && (o.parent === root || o.parent?.parent === root)) {
        try {
          const P: Any = pacingOf(r);
          if (P && P.mode === 'live' && !self.pay.off) {
            if (P.frames !== frame) { frame = P.frames; verdict.clear(); }
            const l = self.lightOf(o, m, lights);
            let hold = verdict.get(l);
            if (hold === undefined) verdict.set(l, (hold = self.judge(l)));
            if (hold || (seldom(o.geometry) && self.alone(o, l))) return;
          }
        } catch (e) { self.fail(e); }
      }
      return direct.call(r, o, m, s, cam, lights, group, clip, pass);
    };
    r._renderObjectDirect = hook;
    if (r._handleObjectFunction === direct) r._handleObjectFunction = hook;
  }

  private judge(l: Light) {
    if (this.spent.has(l)) return false;
    let owed = false;
    for (const m of this.meshes()) if ((m.parent === fpHooks.root || m.parent?.parent === fpHooks.root) && m.parent.visible && m.visible && !seldom(m.geometry) && this.owes(m, l)) owed = true;
    const now = performance.now(), t = this.began.get(l);
    if (!owed) { if (t !== undefined) { this.stats.heldMs += Math.round(now - t); this.began.delete(l); } return false; }
    if (t === undefined) { this.began.set(l, now); this.stats.held++; }
    else if (now - t > HOLD) { this.spent.add(l); this.stats.gaveUp++; this.stats.heldMs += Math.round(now - t); this.began.delete(l); return false; }
    this.want(l, now);
    return true;
  }

  private began = new Map<Light, number>();
  private late = new WeakMap<object, number>();
  private alone(o: Any, l: Light) {
    if (!this.owes(o, l)) return false;
    const now = performance.now();
    let t = this.late.get(o);
    if (t === undefined) { this.late.set(o, (t = now)); this.stats.held++; }
    if (now - t > HOLD) return false;
    this.want(l, now);
    return true;
  }
  private want(l: Light, now: number) { this.waits = l; this.since = now; }

  private tick() {
    if (this.off || this.busy || !this.free()) return;
    try {
      this.hook();
      const now = performance.now(), c: Any = this.ctx;
      if (now >= this.look) {
        this.look = now + LOOK;
        this.fetch();
        if (fpHooks.parts.size && (this.env.ahead.stage >= 2 || this.env.within)) this.gather(this.wanted(), this.pay.cheap);
      }
      const crossing = !!portalsFor(this.ctx).state.crossing;
      if (this.waits && now - this.since > 500) this.waits = null;
      if (this.waits) {
        const l = this.waits;
        const at = (j: Job) => +(j.light !== l || j.spare);
        this.todo.sort((a, b) => at(a) - at(b));
        if (this.todo[0] && !at(this.todo[0])) this.build();
        void this.pay.tick('held', [l], true);
        return;
      }
      const spares = this.pay.cheap;
      if (!this.todo.length && !this.pay.working && !spares) return;
      const order = this.wanted();
      if (covered() || c.state?.paused) void this.pay.tick('covered', order, false, spares);
      else if (!crossing && !G.__door?.view) void this.pay.tick(G.__inbind?.doors?.door || G.__dxwarm?.v || this.env.within ? 'near' : 'calm', order, false, spares);
      else return;
      if (!this.todo.length || now < this.next || this.b.flight.size >= CALM) return;
      while (this.todo.length && performance.now() - now < 3) if (this.build()) { this.next = performance.now() + Math.max(LEAST, (performance.now() - now) * EASE); break; }
    } catch (e) { this.fail(e); }
  }
}
