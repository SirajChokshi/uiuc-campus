import type { Any } from './api.ts';
import type { DoorFrame } from './door-ext.ts';
import { along } from './door-geom.ts';
import { wrap } from './doorlight-hooks.ts';
import { isOwnCaster } from './doorprep-people.ts';



export const exitCastFell = (name: string, why: string, e: unknown = null) => { (globalThis as Any).__slateFallbacks?.fell?.(name, why, e, null); };

class Lent {
  private held = new Map<Any, Map<string, { outer: Any; on: boolean; own: boolean; was: Any }>>();
  put(o: Any, k: string, make: (was: Any) => Any) {
    let m = this.held.get(o);
    if (!m) this.held.set(o, (m = new Map()));
    const h = m.get(k);
    if (h && o[k] !== h.was) { h.on = true; return; }
    const own = Object.hasOwn(o, k), was = o[k], mine = make(was);
    const n = { outer: null as Any, on: true, own, was };
    n.outer = function (this: Any, a?: Any, b?: Any, c?: Any, d?: Any, e?: Any) { return (n.on ? mine : was).call(this, a, b, c, d, e); };
    o[k] = n.outer;
    m.set(k, n);
  }
  has(o: Any, k: string) { return !!this.held.get(o)?.get(k)?.on; }
  off() {
    for (const [o, m] of this.held) {
      for (const [k, h] of m) {
        h.on = false;
        if (o[k] !== h.outer) continue;
        if (h.own) o[k] = h.was; else delete o[k];
        m.delete(k);
      }
      if (!m.size) this.held.delete(o);
    }
  }
}

export function firstHook<T>(hooks: T[], hook: T) {
  if (hooks[0] === hook) return;
  const i = hooks.indexOf(hook);
  if (i > 0) hooks.splice(i, 1);
  hooks.unshift(hook);
}

export const castsFor = (root: Any, body: Any) => !!root && (root === body || isOwnCaster(root));

export function rootOf(o: Any, scene: Any) {
  if (!o) return null;
  while (o.parent && o.parent !== scene) o = o.parent;
  return o.parent === scene ? o : null;
}

export const MARGIN = 0.03;
export const HOLD = 3;

export function outsideRooms(v: Any, x: number, y: number, z: number) {
  if (v.holds) return !v.holds(x, y + 1, z);
  const o = v.spec?.openings?.[0];
  return !o || along(o, x, z) >= -(o.deep ?? 0);
}

export function feetOut(view: Any, p: { x: number; y: number; z: number }, was: boolean) {
  if (!view || !p || !outsideRooms(view, p.x, p.y, p.z)) return false;
  if (was) return true;
  let o = view.spec?.openings?.[0];
  if (!o) return true;
  if (view.holds) for (const q of view.spec.openings) if (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(o.x - p.x, o.z - p.z)) o = q;
  return outsideRooms(view, p.x - o.nx * MARGIN, p.y, p.z - o.nz * MARGIN);
}

export class ExitCast {
  readonly stats = { frames: 0, joined: 0, kept: 0, letIn: 0, unrouted: 0, alone: 0 };
  active = false;
  private indoors = false;
  private held = 0;
  private stood = false;
  private at = NaN;
  private body: Any = null;
  private was = false;
  private f: DoorFrame | null = null;
  private before: DoorFrame['shared'] = null;
  private free = false;
  private only = false;
  private drawing = false;
  private drew = false;
  private ran = false;
  private views: Any;
  private ctx: Any;
  private on: () => boolean;
  private compose: () => Any;
  private C: Any = null;
  private G: Any = null;
  private lent = new Lent();
  private hero: Any = null;
  private heroAt = NaN;
  private inner = false;
  private aloneLost = false;
  private shown = false;
  private shared = (o: Any) => (this.f && !this.shown && castsFor(o, this.body)) || !!(this.f ? this.before : this.left)?.(o);
  private left: DoorFrame['shared'] = null;
  private mine = (o: Any) => castsFor(o, this.body);

  constructor(views: Any, ctx: Any, on: () => boolean, compose: () => Any) {
    this.views = views; this.ctx = ctx; this.on = on; this.compose = compose;
  }

  install() {
    const V = this.views, I = V.I;
    wrap(V, 'skips', (was) => (o: Any, pass: string) => {
      if (this.indoors) return pass === 'shadow' && I.sight.street && this.mine(o) ? true : was.call(V, o, pass);
      if (!this.active) return was.call(V, o, pass);
      const mine = this.mine(o);
      if (this.only) {
        if (mine && pass === 'shadow') { this.stats.letIn++; return false; }
        return true;
      }
      if (!I.sight.street || !mine) return was.call(V, o, pass);
      if (pass === 'shadow') { this.stats.letIn++; return false; }
      const F = V.F;
      if (!F || F !== this.f) return was.call(V, o, pass);
      const joined = F.shared, was0 = this.shown;
      this.shown = true;
      if (joined === this.shared) F.shared = this.before;
      try { return was.call(V, o, pass); } finally { F.shared = joined; this.shown = was0; }
    });
    wrap(V, 'street', (was) => (h: Any) => {
      if (this.active) this.follow();
      this.join(V.F);
      try { return was.call(V, h); } finally { this.leave(); }
    });
    if (I.mine) wrap(I.mine, 'hdr', (was) => (h: Any) => {
      if (!this.active || !V.drawing || V.routed || !I.sight.apart || !V.F) return was.call(I.mine, h);
      this.follow();
      this.free = true; this.ran = false;
      try {
        const r = was.call(I.mine, h);
        if (!this.ran && this.C && !this.aloneLost) this.alone(h);
        return r;
      } finally { this.free = false; }
    });
  }

  private follow() {
    const C = this.compose();
    if (!C) return;
    const V = this.views, S = V.I.sight, r = this.ctx.renderer, pipe = r?.drawingPipeline, self = this;
    if (typeof pipe?.project === 'function' && !this.lent.has(pipe, 'project')) {
      this.lent.put(pipe, 'project', (was) => function (this: Any, o: Any, cam: Any, order: Any, L: Any, clip: Any) {
        const out = was.call(this, o, cam, order, L, clip);
        if (o !== self.ctx.scene || !self.free || !self.drawing) return out;
        const shadow = clip?.shadowPass === true, lists = [L.opaque, L.transparent, L.transparentDoublePass].filter(Array.isArray);
        if (!shadow) return out;
        const apart = S.apart;
        S.apart = false;
        try {
          for (const c of o.children) if (self.mine(c) && !lists.some((l) => l.some((it: Any) => rootOf(it.object, o) === c))) was.call(this, c, cam, order, L, clip);
        } finally { S.apart = apart; }
        return out;
      });
    }
    if (typeof r?._renderObjects === 'function' && !this.lent.has(r, '_renderObjects')) {
      this.lent.put(r, '_renderObjects', (was) => (items: Any[], cam: Any, sc: Any, lights: Any, pass: Any = null) => {
        if (!this.only || sc !== this.ctx.scene) return was.call(r, items, cam, sc, lights, pass);
        const kept = cam !== this.ctx.camera && !!this.C?.cs?.cams?.includes(cam) ? items.filter((it) => this.mine(rootOf(it.object, sc))) : [];
        if (kept.length) this.drew = true;
        return was.call(r, kept, cam, sc, lights, pass);
      });
    }
    if (this.C !== C || !this.lent.has(C, 'hdr')) {
      this.C = C;
      const M = C.movers;
      if (typeof M?.paint === 'function') this.lent.put(M, 'paint', (was) => (over: boolean) => {
        const out = was.call(M, over);
        const node = C.cs?.shadowNode;
        if (this.only && !this.drew && node?.shadowMap && typeof node.updateShadow === 'function') {
          C.cs.dirty = true;
          node.updateShadow({ renderer: r, scene: this.ctx.scene, camera: this.ctx.camera });
        }
        return out;
      });
      this.lent.put(C, 'hdr', (was) => (h: Any) => {
        if (!this.free) return was.call(C, h);
        if (!this.only) { this.ran = true; this.stats.unrouted++; }
        this.drawing = true;
        try { return was.call(C, h); } finally { this.drawing = false; }
      });
    }
    const G = C.grounding;
    if (!G) return;
    if (typeof G.posed !== 'function') { exitCastFell('steady-exit-cast-feet', 'foot shading cannot keep the player pose'); return; }
    if (this.G === G && this.lent.has(G, 'posed')) return;
    this.G = G;
    if (typeof G.takes === 'function') this.lent.put(G, 'takes', (was) => (x: number, y: number, z: number) => {
      if (!this.free || !this.drawing || V.routed) return was.call(G, x, y, z);
      const e = this.body.matrixWorld.elements;
      if (Math.abs(x - e[12]) > 0.01 || Math.abs(z - e[14]) > 0.01) return this.only ? false : was.call(G, x, y, z);
      const street = S.street;
      V.routed = true; S.street = true;
      try { return was.call(G, x, y, z); } finally { V.routed = false; S.street = street; }
    });
    this.lent.put(G, 'posed', (was) => (all: Any[]) => {
      if (this.inner) return was.call(G, all);
      this.hero = all.find((s) => s.hero) ?? null;
      this.heroAt = this.ctx.time;
      was.call(G, all);
      if (this.free && !V.routed) this.feet(G);
    });
    if (typeof G.gather === 'function') this.lent.put(G, 'gather', (was) => () => {
      if (this.free && !V.routed && this.heroAt === this.ctx.time) this.feet(G);
      if (!this.only) return was.call(G);
      const cars = G.nCars;
      G.nCars = 0;
      if (Array.isArray(G.blobs)) G.blobs.length = 0;
      if (Array.isArray(G.people)) G.people = G.people.filter((s: Any) => s.hero);
      try { return was.call(G); } finally { G.nCars = cars; }
    });
  }

  private feet(G: Any) {
    const V = this.views, S = V.I.sight, F = V.F, had: Any[] = G.people.slice();
    if (!this.hero || !F || had.some((s) => s.hero)) return;
    const shared = F.shared, street = S.street;
    F.shared = this.mine; V.routed = true; S.street = true; this.inner = true;
    try { G.posed([this.hero]); } finally { F.shared = shared; V.routed = false; S.street = street; this.inner = false; }
    for (const s of had) if (!G.people.includes(s)) G.people.push(s);
    if (had.length) G.press?.posed?.(G.people);
  }

  begin(view: Any) {
    const P = this.ctx.services.player;
    this.body = rootOf(P?.character?.object, this.ctx.scene);
    const live = !!view && !!this.body && !P.vehicle;
    const out = live && outsideRooms(view, P.position.x, P.position.y, P.position.z);
    if (!out) this.held = 0; else if (this.ctx.time !== this.at) this.held++;
    this.at = this.ctx.time;
    this.stood = out && feetOut(view, P.position, this.stood || this.held >= HOLD);
    this.active = this.stood && this.on();
    this.indoors = live && !this.stood && !!this.ctx.services.interiors?.inside && this.on();
    if (this.active) { this.stats.frames++; this.follow(); }
    else this.lent.off();
    if (this.active !== this.was) { this.was = this.active; const cs = this.compose()?.cs; if (cs) cs.dirty = true; }
  }

  join(f: DoorFrame | null) {
    if (!this.active || !f || !this.views.routed || f.shared === this.shared) return;
    if (f.shared?.(this.body) || this.views.movers?.(this.body)) this.stats.kept++; else this.stats.joined++;
    this.f = f; this.before = f.shared;
    f.shared = this.shared;
  }

  leave() {
    if (this.f && this.f.shared === this.shared) this.f.shared = this.before;
    else if (this.f) this.left = this.before;
    this.f = this.before = null;
  }

  end() { this.leave(); this.active = false; this.indoors = false; this.lent.off(); }

  private alone(h: Any) {
    const I = this.views.I, S = I.sight, C = this.C, L = I.E?.app?.envlink, apart = S.apart;
    C.ground = I.ground; S.street = true; S.apart = false; this.only = true; this.drew = false;
    try { this.ctx.services.env.asOutdoors(() => C.hdr(h), L?.active && L.apply ? () => L.apply(L) : undefined); this.stats.alone++; }
    catch (e) { this.aloneLost = true; exitCastFell('steady-exit-cast-alone', 'the player shadow alone failed to draw', e); }
    finally { S.street = false; S.apart = apart; this.only = false; }
  }
}
