import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Any } from './api.ts';
import { ledger } from './doorprep-binds.ts';
import { doorprep } from './doorprep.ts';
import { Builder } from './dxhitchb-build.ts';
import { Payer } from './dxhitchb-pay.ts';
import { indoors } from './exitwarm-build.ts';



const SLICE = 3;
export const PATIENCE = 6000;
export const HOLD = 2500;
const LOOKS = 6;
const MAYBE = 4;

export interface Source {
  view(): IndoorView | null;
  usable(): boolean;
  within(f: (one: (m: Any) => Any[] | null) => void): void;
  paid(p: Any): boolean;
  tick(): void;
  fade(m: Any, found: (p: Any) => void): void;
  flying(): boolean;
  draws(m: Any): boolean;
}

interface Mesh { mat: Any; mask: Any; geo: Any; v: number; pipes: Any[] | null; ready: boolean; fade: { pipes: Any[]; made: boolean; ready: boolean } | null }

export class Ready {
  readonly stats = { held: 0, joined: 0, gaveUp: 0, waiting: 0 };
  private src: Source;
  private now: () => number;
  private meshes = new WeakMap<object, Mesh>();
  private looks = new WeakMap<object, Mesh[]>();
  private since = new WeakMap<object, number>();
  private inside = new WeakSet<object>();
  private given = new WeakSet<object>();
  private todo: Any[] = [];
  private queued = new Set<object>();
  private view: IndoorView | null = null;
  private last: IndoorView | null = null;
  private off = false;
  private heldSince = 0;

  constructor(src: Source, now: () => number = () => performance.now()) { this.src = src; this.now = now; }

  get waiting() { return this.stats.waiting > 0; }

  holds() {
    if (!this.waiting || this.off) return false;
    const t = this.now();
    if (!this.heldSince) this.heldSince = t;
    return t - this.heldSince < HOLD;
  }

  begin() {
    this.stats.waiting = 0;
    this.todo.length = 0; this.queued.clear();
    if (this.off) return;
    const v = this.src.view();
    if (!v || !this.src.usable()) { this.view = null; return; }
    this.follow();
  }

  private follow() {
    const v = this.src.view() ?? this.view!, was = this.view ?? this.last;
    if (was && (was.state.renderContext !== v.state.renderContext || was.lights !== v.lights || was.lamps.length !== v.lamps.length)) { this.meshes = new WeakMap(); this.looks = new WeakMap(); this.todo.length = 0; this.queued.clear(); }
    this.view = this.last = v;
  }

  ready(root: Any) {
    if (this.off || !this.view || this.given.has(root)) return true;
    if (this.walk(root)) {
      if (this.since.has(root)) { this.since.delete(root); this.stats.joined++; }
      this.inside.add(root);
      return true;
    }
    const t = this.now(), at = this.since.get(root);
    if (at === undefined) { this.since.set(root, t); this.stats.held++; }
    else if (t - at > PATIENCE) { this.stats.gaveUp++; this.given.add(root); this.since.delete(root); return true; }
    this.inside.delete(root);
    this.stats.waiting++;
    return false;
  }

  still(root: Any) {
    if (this.off || !this.view || this.given.has(root)) return true;
    this.follow();
    this.quick = true;
    try { return this.walk(root); } finally { this.quick = false; }
  }

  private quick = false;
  private lookup(o: Any, e: Mesh) {
    try {
      this.src.within((one) => { e.pipes = one(o); });
      if (e.pipes) this.settle(e);
    } catch (err) { this.off = true; console.warn('[doorlight] indoor shaders of passers-by are off', err); }
  }

  again(root: Any) {
    if (this.off || !this.view || this.inside.has(root) || !this.since.has(root)) return this.inside.has(root) || this.given.has(root);
    if (!this.walk(root)) return false;
    this.since.delete(root); this.inside.add(root);
    this.stats.held--; this.stats.waiting--;
    return true;
  }

  ahead(root: Any) { if (!this.off && this.view) this.walk(root); }

  rest() { this.stats.waiting = 0; }

  step() {
    if (this.off || !this.view) return;
    try {
      if (this.todo.length) this.src.within((one) => {
        const end = this.now() + SLICE;
        for (const m of this.todo) {
          const e = this.meshes.get(m)!;
          if (e.pipes) continue;
          const pipes = one(m);
          if (!pipes) break;
          e.pipes = pipes;
          if (this.now() > end) break;
        }
      });
      for (const m of this.todo) {
        const e = this.meshes.get(m)!;
        if (e.pipes && e.fade && !e.fade.made) {
          const f = e.fade;
          f.made = true;
          this.src.fade(m, (p) => f.pipes.push(p));
        }
        if (e.pipes && !e.ready) this.settle(e);
      }
      this.todo.length = 0; this.queued.clear();
      this.src.tick();
    } catch (e) { this.off = true; console.warn('[doorlight] indoor shaders of passers-by are off', e); }
  }

  end() { this.stats.waiting = 0; this.heldSince = 0; this.todo.length = 0; this.queued.clear(); this.inside = new WeakSet(); this.since = new WeakMap(); this.given = new WeakSet(); }

  private settle(e: Mesh) {
    let ok = true;
    for (const p of e.pipes!) if (!this.src.paid(p)) ok = false;
    e.ready = ok;
    return ok;
  }

  private walk(o: Any): boolean {
    if (!o.visible) return true;
    let ok = true;
    if (this.src.draws(o)) {
      const mat = o.material, mask = mat.maskNode ?? null, geo = o.geometry, v = mat.version ?? 0;
      let e = this.meshes.get(o);
      if (!e || e.mat !== mat || e.mask !== mask || e.geo !== geo || e.v !== v) {
        const looks = this.looks.get(o) ?? [];
        e = looks.find((x) => x.mat === mat && x.mask === mask && x.geo === geo && x.v === v);
        if (!e) {
          e = { mat, mask, geo, v, pipes: null, ready: false, fade: null };
          looks.push(e);
          if (looks.length > LOOKS) looks.shift();
          this.looks.set(o, looks);
        }
        this.meshes.set(o, e);
      }
      if (o._fade && !e.fade) e.fade = { pipes: [], made: false, ready: false };
      if (!e.ready && e.pipes) this.settle(e);
      if (!e.ready && !e.pipes && this.quick) this.lookup(o, e);
      if (!e.ready) ok = false;
      const f = o._fade ? e.fade : null;
      if (f && !f.ready) {
        if (f.made && !this.src.flying()) f.ready = f.pipes.reduce((all, p) => this.src.paid(p) && all, true);
        if (!f.ready) ok = false;
      }
      if ((!e.pipes || (f && !f.made)) && !this.queued.has(o)) { this.queued.add(o); this.todo.push(o); }
    }
    const list = o.children;
    for (let i = 0; i < list.length; i++) if (!this.walk(list[i])) ok = false;
    return ok;
  }
}

export function sourceOf(ctx: Any, env: Any): Source {
  const r = ctx.renderer, be = r.backend, pay = new Payer(be), asked = new WeakSet<object>(), fades = new Builder(r, ctx.scene, ctx.camera);
  const maker = () => {
    const I = (globalThis as Any).__inbind;
    if (!I || I.failed) return null;
    if (!I.maker) I.join?.();
    return I.maker?.ready ? I.maker : null;
  };
  return {
    view: () => doorprep.view(),
    usable: () => doorprep.usable && !!env.within && !r._precompilationState && !r._currentRenderContext && !!maker(),
    within: (f) => {
      const M = maker();
      indoors(env, () => M.sliced(MAYBE, undefined, (one: (m: Any) => Any[]) => f((m) => { const got = one(m); return M.pending ? null : got; })));
    },
    fade: (m, found) => {
      const v = doorprep.view();
      if (v) indoors(env, () => fades.within(v, found, (one) => one(m, 0, true)));
    },
    flying: () => fades.flight.size > 0,
    paid: (p) => {
      const d = be.get(p);
      if (d.error) return true;
      if (!d.pipeline) return false;
      if (ledger.known(p)) return true;
      if (!asked.has(p)) {
        const fit = ledger.fit(p) ?? fades.fit(p);
        if (!fit) return true;
        asked.add(p);
        ledger.take(p);
        pay.want(p, fit, 0);
      }
      return !pay.working;
    },
    tick: () => pay.tick('near'),
    draws: (m) => !!m.isMesh && !!m.material && !Array.isArray(m.material) && m.material.visible !== false && m.material.colorWrite !== false &&
      !!m.geometry?.attributes?.position && m.layers.test(ctx.camera.layers) && !(m.castShadow && !m.receiveShadow) && !(m.isInstancedMesh && m.count === 0),
  };
}
