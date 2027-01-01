import { folkShade } from '../core/dxhomec.ts';
import { pacingOf } from '../core/pipelines.ts';
import { ContactHome } from '../modules/homes/rendering/contact/index.ts';
import type { Any } from './api.ts';
import { wanted, wayIn, type Wanted } from './dxhomec-find.ts';
import { Payer } from './dxhomec-pay.ts';
import { homeHooks } from './inbind-hooks.ts';
import { MAYBE, USUAL } from './inbind-queue.ts';
import { homesIn } from './weston-boot.ts';
import { payable } from './weston-pay.ts';




export const NEAR = 35, FAR = 50;
const LOOK = 0.5, TURN = 1.5, HURRY = 3;
const CLOSE = 12;
const FLIGHT = 4;
export const MOST = 2_000_000;

interface Seen { mat: Any; v: number; geo: Any; shade: boolean }
const REST = 6;

export class Ready {
  readonly stats: Record<string, number> = { jobs: 0, meshes: 0, claimedK: 0, ms: 0, worstBuild: 0, looks: 0, lookMs: 0 };
  readonly pay: Payer;
  private ctx: Any;
  private env: Any;
  private A: Any = null;
  private home: Any = null;
  private model: Any = null;
  private floor: Any = null;
  private seen = new WeakMap<object, Seen>();
  private pipes = new Map<Any, number>();
  private order: Any[] | null = null;
  private jobs: Any[] = [];
  private claimed = 0;
  private look = 0;
  private d = Infinity;
  private contact = false;
  private off = false;
  private rest = 0;
  private live = false;
  private again = false;
  private door: number[] = [0, 0];
  private looked = 0;
  private roots = 0;
  private flight: () => number;

  constructor(ctx: Any, env: Any) {
    this.ctx = ctx; this.env = env; this.pay = new Payer(ctx.renderer);
    this.flight = () => (pacingOf(ctx.renderer) as Any)?.flight ?? 0;
  }

  private queue() { const I = (globalThis as Any).__inbind; return I && !I.failed && payable(I.q) ? I.q : null; }

  join(A: Any = homeHooks.ahead?.()) {
    if (!A || A === this.A || typeof A.prepare !== 'function') return;
    this.A = A;
    const prepare = A.prepare, self = this;
    const one = A.one;
    if (typeof one === 'function') A.one = (o: Any, mat: Any, ...rest: Any[]) => {
      if (o.userData?.side === undefined || !mat) return one(o, mat, ...rest);
      const side = mat.side;
      mat.side = o.userData.side;
      try { return one(o, mat, ...rest); } finally { mat.side = side; }
    };
    A.prepare = function (q: Any) {
      const j = prepare.call(this, q);
      if (!q.dxhomec && !q.background && !self.homes().some((h) => h.model && h.model === q.roots?.[0])) {
        if (!self.live && self.home) self.gather(self.home);
      } else if (!q.dxhomec && !q.background) {
        const was = j.request.uses;
        const home = self.homes().find((h) => h.model === q.roots[0]);
        const p = self.ctx.services.player.position;
        if ((wayIn(home, p.x, p.y, p.z)?.d ?? Infinity) > FAR) return j;
        self.follow(q);
        j.request.uses = (x: Any) => { was?.(x); if (self.home === home) self.claim(x, 0); };
      }
      return j;
    };
  }

  private follow(q: Any) {
    const home = this.homes().find((h) => h.model && h.model === q.roots?.[0]);
    if (!home || home.here || this.env.within) return;
    try { this.gather(home); } catch (e) { this.fail(e); }
  }

  private homes(): Any[] { return homeHooks.side?.estates ?? homesIn(this.ctx.scene); }

  private claim(p: Any, k: number) {
    if (this.off || !p) return;
    const q = this.queue(), o = q?.owed(p);
    if (!o) return;
    if (!this.live && k > 0 && !this.pipes.has(p) && o.home === 2 && o.westonLater === undefined) o.westonLater = true;
    if (k === 0) o.westonLater = false;
    if ((this.pipes.get(p) ?? Infinity) > k) { this.pipes.set(p, k); this.order = null; }
    if (o.home === 2) return;
    if (this.claimed + o.chars > MOST) return;
    if (!this.live && k > 0 && (o.ib ?? MAYBE) > USUAL) o.westonLater = true;
    if (!o.home && (o.ib ?? MAYBE) > USUAL) o.ib = o.base = MAYBE;
    o.home = 2;
    this.claimed += o.chars;
    this.stats.claimedK = Math.round(this.claimed / 1000);
  }

  private fail(e: unknown) {
    this.off = true; this.stats.failed = 1;
    this.drop();
    console.warn('[dxhomec] preparing the way into homes is off', e);
  }

  private drop() {
    for (const j of this.jobs) j.stop();
    this.jobs = []; this.seen = new WeakMap(); this.pipes.clear(); this.order = null;
    this.home = this.model = this.floor = null; this.looked = 0;
  }

  private gather(home: Any) {
    const p = this.ctx.services.player.position, at = wayIn(home, p.x, p.y, p.z);
    if (!at || !home.model) return;
    if (home !== this.home || home.model !== this.model || at.floor !== this.floor) {
      this.drop();
      this.home = home; this.model = home.model; this.floor = at.floor;
    }
    this.d = at.d;
    this.door = home.entrances[at.way].at;
    if (!this.contact && this.env.ahead?.stage >= 4) { this.contact = true; ContactHome.ahead(this.ctx); }
    const folk = (globalThis as Any).__inbind?.folk;
    if (typeof folk?.wanted === 'function') for (const x of folk.wanted(true)) this.claim(x, 7);
    if (this.looked === 5 && !this.again) { this.again = true; try { folkShade.again?.(); } catch {   } }
    const fresh: Wanted[] = [];
    for (const w of wanted(this.ctx, home, at, this.looked++ % 6 === 0)) {
      const { m } = w, v = m.material.version ?? 0, s = this.seen.get(m);
      if (s && s.mat === m.material && s.v === v && s.geo === m.geometry && (s.shade || !w.shade)) continue;
      this.seen.set(m, { mat: m.material, v, geo: m.geometry, shade: w.shade });
      fresh.push(w);
    }
    if (!fresh.length) return;
    const rank = new Map(fresh.map((w) => [w.m, w.k])), shade = new Set(fresh.filter((w) => w.shade).map((w) => w.m));
    const view = new Set(fresh.filter((w) => w.view).map((w) => w.m));
    const job = this.A.prepare({
      dxhomec: true, roots: fresh.map((w) => w.m), passes: ['view', 'shadow'], seconds: 0, hidden: () => false,
      skip: (m: Any, pass: string) => !(pass === 'shadow' ? shade : view).has(m), casts: (m: Any) => shade.has(m), rank: (m: Any) => rank.get(m) ?? 0,
    });
    const was = job.request.uses;
    job.request.uses = (x: Any) => {
      const it = job.items[job.at - 1];
      const k = 1 + (it?.k ?? 10) + (it?.pass === 'shadow' ? 5 : 0);
      was?.(x);
      this.claim(x, k);
    };
    const pace = pacingOf(this.ctx.renderer), close = job.close.bind(job);
    const pass = fresh.filter((w) => w.view && w.pass).map((w) => w.m);
    job.close = () => {
      if (pace && job.items.length && job.at === job.items.length && !job.stats.failed) for (const m of pass) pace.pass(m);
      close();
    };
    job.items.sort((a: Any, b: Any) => +(a.pass === 'shadow') - +(b.pass === 'shadow') || a.k - b.k);
    this.jobs.unshift(job);
    job.paused = this.live;
    this.stats.jobs++; this.stats.meshes += fresh.length;
  }

  tick(dt: number) {
    if (this.off) return;
    try { this.step(dt); } catch (e) { this.fail(e); }
  }

  private step(dt: number) {
    const P = this.ctx.services.player, r = this.ctx.renderer;
    if (!this.live) { this.live = true; for (const x of this.pipes.keys()) { const o = this.queue()?.owed(x); if (o && this.pipes.get(x)! < 15) o.westonLater = false; } }
    if (this.env.within) { this.hand(); return; }
    if (!P || P.mode !== 'foot' || P.vehicle || this.ctx.state?.paused) return;
    this.join();
    const q = this.queue();
    if (!q || !this.A) return;
    const roots = this.ctx.scene.children.length;
    if ((this.look -= dt) <= 0 || (roots > this.roots && this.d < CLOSE && this.look < LOOK - 0.1)) {
      this.look = LOOK;
      let best: Any = null, d = Infinity;
      for (const h of this.homes()) {
        if (!h.model || h.here) continue;
        const at = wayIn(h, P.position.x, P.position.y, P.position.z);
        if (at && at.d < d) { d = at.d; best = h; }
      }
      if (!best || d > (best === this.home ? FAR : NEAR)) { if (this.home) this.drop(); return; }
      const t = performance.now();
      this.gather(best);
      this.stats.looks++; this.stats.lookMs = Math.round(this.stats.lookMs + performance.now() - t);
    }
    this.roots = roots;
    if (!this.home) return;
    this.pace();
    if (this.rest > 0) this.rest--;
    else if (!r._precompilationState && !r._currentRenderContext && this.flight() < FLIGHT) this.build();
    const speed = Math.hypot(P.velocity?.x ?? 0, P.velocity?.z ?? 0);
    const away = speed > 0.6 && ((this.door[0] - P.position.x) * P.velocity.x + (this.door[1] - P.position.z) * P.velocity.z) < -0.3 * this.d * speed;
    if (away) return;
    this.order ??= [...this.pipes].sort((a, b) => a[1] - b[1]).map(([x]) => x);
    if (this.order.length && this.look === LOOK) for (const x of this.order) { const o = q.owed(x); if (o?.westonLater && this.pipes.get(x)! < 15) o.westonLater = false; }
    this.pay.tick(q, this.order, this.d / Math.max(3, speed));
  }

  hand() { for (const j of this.jobs) j.paused = false; }

  private pace() {
    this.jobs = this.jobs.filter((j) => {
      j.paused = true;
      if (!j.over && j.ready()) j.stop();
      return !j.over;
    });
  }

  private build() {
    const A = this.A;
    if (this.d > 9 && A.jobs.some((x: Any) => x.request.roots[0] === this.model && !x.over && !x.paused && x.at < x.items.length && x.items[x.at].pass !== 'shadow')) return;
    let j: Any = null, k = Infinity;
    for (const x of this.jobs) {
      const it = x.items[x.at];
      if (!it) continue;
      const n = it.k + (it.pass === 'shadow' ? 8 : 0);
      if (n < k) { k = n; j = x; }
    }
    if (!j) return;
    A.watch?.();
    const main = A.views?.get('view');
    if (!main) return;
    const t = performance.now(), turn = this.d < CLOSE ? HURRY : TURN;
    A.run(j, main, t + turn);
    const took = performance.now() - t;
    if (took > turn * 2) this.rest = Math.min(this.d < CLOSE ? 3 : REST, Math.floor(took / (turn * 2)));
    this.stats.ms = Math.round(this.stats.ms + took);
    this.stats.worstBuild = Math.max(this.stats.worstBuild, Math.round(took));
  }
}
