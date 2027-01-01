import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { doorExt, type DoorFrame, type OverPass } from './door-ext.ts';
import { MOST, ROW, along, coverOf, pixels, within, type Cover, type Eye, type Opening } from './door-geom.ts';
import { COMMON } from './door-wgsl.ts';
import { door } from './door.ts';
import { Exposer, fillTone, type Exposure } from './doorview-expose.ts';
import { PANE_AUTO, PANE_OFF, Rows, boxOf, inPassage, isRGB, liningOf, match, rgb, roomLight, skyOf, type Backing, type Box, type RGB, type Row } from './doorview-geom.ts';
import { Passes, type Street } from './doorview-gpu.ts';
import { Withheld, rootsOf } from './doorview-hold.ts';
import { isLive, liveLit } from './doorview-tone.ts';
import { XHEAD, extend } from './doorview-wgsl.ts';



export type { Backing, RGB, ViewOpening } from './doorview-geom.ts';

export const backingOf = (b: Backing) => b as unknown as ArrayLike<number>;

const NEAR = 0, FAR = 1;
const THROUGH = 0.8;

const stats = { frames: 0, glazed: 0, panes: 0, backed: 0, after: 0, waited: 0, withheld: 0, layer: 0, tone: null as Record<string, number | null> | null };
const cell: Cover = [0, 0, 0, 0], WHOLE: Cover = [-1, -1, 1, 1];

function coverFor(o: Opening, W: ArrayLike<number>, cam: THREE.PerspectiveCamera): Cover | null {
  if ((o.show ?? 1) <= 0) return null;
  const a = along(o, W[12], W[14]);
  if (within(o, W[12], W[13], W[14]) || (a > 0 && a < cam.near * 3)) return WHOLE;
  if (a <= 0 || !coverOf(o, cam.matrixWorldInverse.elements, cam.projectionMatrix.elements, cam.near, cell)) return null;
  return cell;
}
const shaped = (b: Any): b is Backing => !!b && typeof b === 'object' && !isRGB(b);

class Details {
  private ctx: Ctx;
  private env: Any;
  private P: Passes | null;
  private rows = new Rows();
  private street: Street = { g0: null, g1: null, color: null, depth: null, glaze: null };
  private sky = [0, 0, 0]; private light = [0, 0, 0]; private wall = [0, 0, 0]; private dflt = [0, 0, 0];
  private boxes = new WeakMap<object, { key: string; box: Box }>();
  private bounds = new WeakMap<object, THREE.Box3>();
  private rect = [0, 0, 0, 0];
  private now: { f: DoorFrame; rows: (Row | null)[]; box: Box | null; glass: boolean; panes: boolean; counting: boolean; lift: boolean; mapped: boolean; tone: Exposure | null } | null = null;
  private z: { t: GPUTexture; v: GPUTextureView } | null = null;
  private kept: Any[] = [];
  private exposer: Exposer;
  private ev: { t: GPUTexture; v: GPUTextureView } | null = null;
  private wallK = 1;
  tune = { through: THROUGH, mirror: 1, exact: false, least: 0.3, most: 5, night: 0.06, tone: 1 };
  private lifted: WeakRef<object> | null = null;

  constructor(ctx: Ctx, dev: GPUDevice) {
    this.ctx = ctx; this.env = ctx.services.env; this.exposer = new Exposer(ctx);
    const P = new Passes(dev, COMMON, 32 + MOST * 16 + 32);
    this.P = P.common ? P : null;
    if (this.P) {
      const was = doorExt.wgsl, more = doorExt.binds;
      doorExt.wgsl = (c) => { const b = was ? was(c) : c; return extend(b) ?? b; };
      doorExt.binds = () => [...(more?.() ?? []), ...P.binds()];
      P.moved = () => this.unbind();
    }
    const prior = doorExt.opening;
    doorExt.opening = (o, i, eye, v) => {
      if (i === 0) this.rows.reset();
      const q = prior ? prior(o, i, eye, v) : o;
      return q ? this.adjust(q, i, eye, v.spec) : null;
    };
    doorExt.hooks.push({ begin: (f) => this.begin(f), around: (f, draw) => this.around(f, draw), over: (f, p) => this.over(f, p), end: () => { this.end(); } });
  }

  private get V(): Any { return doorExt.core?.views ?? null; }
  private get E(): Any { return cut.engine; }
  private get glazing(): Any { return this.E?.app?.doorview ?? null; }
  get panes() { const s = this.E?.app?.shade?.slots; return !!this.P && !this.P.broken && !!s?.[0] && !!s?.[1]; }

  prepare(t?: THREE.RenderTarget): Promise<boolean> {
    const tex = t && (this.ctx.renderer as Any).backend.get(t.textures[0])?.texture;
    return this.P ? this.P.prepare(tex?.format ?? 'rgba16float') : Promise.resolve(false);
  }

  private unbind() {
    const K = this.V?.splitter?.K;
    if (!K) return;
    K.sets = [];
    if (K.M) {
      for (const t of [K.M.out?.texture, K.M.mid]) { const i = K.own.indexOf(t); if (i >= 0) { K.own.splice(i, 1); t.destroy(); } }
      K.M = null;
    }
  }

  private adjust(o: Opening, i: number, eye: Eye, s: Any): Opening | null {
    const b = s.backing, wall = shaped(b) && b.wall ? rgb(b.wall, this.wall, this.wall) : null;
    if (i === 0) this.wallK = shaped(b) && b.live !== false ? this.outdoorWall() : 1;
    const r = this.rows.add(o, i, eye, !!this.P?.ready && this.panes, wall);
    if (r && this.wallK !== 1 && r.o.lining) { const c = r.o.lining; r.tint[0] = c[0] * this.wallK; r.tint[1] = c[1] * this.wallK; r.tint[2] = c[2] * this.wallK; r.o.lining = r.tint; }
    return r?.o ?? null;
  }

  private ambient(): { x: number; y: number; z: number } | null {
    const env = this.env, L = this.E?.app?.envlink, G = L?.game;
    if (env.host?.state?.indoors && G?.fill && L.indoors === false) { const f = G.fill; return { x: f[0], y: f[1], z: f[2] }; }
    return env.uniforms?.ambientColor?.value ?? null;
  }
  private outdoorWall() {
    const a = this.env.uniforms?.ambientColor?.value, o = this.ambient(), day = this.env.daylight?.level ?? 1;
    if (!a || !o || o === a) return 1;
    const l = (c: { x: number; y: number; z: number }) => 0.3 * c.x + 0.6 * c.y + 0.1 * c.z;
    return liveLit(l(o), day) / liveLit(l(a), day);
  }

  private begin(f: DoorFrame) {
    const s: Any = f.view.spec, V = this.V, S = V?.splitter, plan = V?.plan, env = f.env ?? this.env;
    this.now = null;
    if (!s.openings?.length) this.rows.reset();
    if (f.split) stats.frames++;
    const b = s.backing, day = env.daylight?.level ?? 1;
    let box: Box | null = null;
    this.fill = null;
    let mapped = false;
    if (b && typeof b.length !== 'number' && f.split && plan) {
      rgb(shaped(b) ? b.light : b, this.light, roomLight(day, this.dflt));
      const fill = (this.fill = !shaped(b) || b.fill !== false);
      mapped = fill && (!shaped(b) || b.live !== false);
      if (fill && shaped(b) && f.eye === 'outside' && s.openings?.[0]) box = this.boxFor(b, s.openings[0], s);
    } else if (b && f.split && plan && f.eye === 'outside' && isLive(b)) {
      rgb(b, this.light, this.light); this.fill = true; mapped = true;
    }
    if (!this.P || !f.split || f.eye !== 'outside' || !plan?.count) { this.P?.off(); return; }
    if (!this.P.ready) { void this.prepare(door.room()?.target); this.P.off(); return; }
    const W = this.ctx.camera.matrixWorld.elements, rows = match(this.rows.rows, S.table, plan.count, W[12], W[13], W[14]);
    let glass = false, panes = false, counting = false, deep = false, engine = false;
    const X = this.P.X, r4 = this.rect;
    X.fill(0);
    r4[0] = r4[1] = 1; r4[2] = r4[3] = -1;
    rows.forEach((r, i) => {
      const k = (XHEAD + i) * 4;
      X[k + 3] = -1;
      if (!r) return;
      X[k] = r.glass; X[k + 1] = r.pane; X[k + 2] = r.reflect; X[k + 3] = r.through; X[k + MOST * 4] = r.spare;
      glass ||= r.glass > 0 || r.reflect > 0; panes ||= r.pane !== PANE_OFF; counting ||= r.pane === PANE_AUTO;
      deep ||= inPassage(r.o, W[12], W[13], W[14]);
      if (r.pane !== PANE_OFF || r.reflect > 0) {
        engine = true;
        const c = coverFor(r.o, W, this.ctx.camera);
        if (c) { r4[0] = Math.min(r4[0], c[0]); r4[1] = Math.min(r4[1], c[1]); r4[2] = Math.max(r4[2], c[2]); r4[3] = Math.max(r4[3], c[3]); }
      }
    });
    const d = s.openings?.[0], T = d && (mapped || (glass && !s.sky)) ? this.exposer.frame(f.view, d) : null;
    if (!T) mapped = false;
    if (!glass && !panes && !box && !deep && !mapped) { this.P.off(); return; }
    if (T) {
      X[32] = 1;
      stats.tone = { nominal: +T.nominal.toFixed(2), want: +T.want.toFixed(2), weight: +T.weight.toFixed(2) };
    }
    const sky = rgb(s.sky, this.sky, skyOf(this.ambient(), this.dflt));
    X[0] = sky[0]; X[1] = sky[1]; X[2] = sky[2]; X[3] = 1;
    if (box) { X.set([W[12] - box.x, W[13], W[14] - box.z, box.nx], 4); X.set([box.a0, box.a1, box.s0, box.s1], 8); X.set([box.y0 - W[13], box.y1 - W[13], box.nz, 1], 12); }
    X[18] = Math.max(0, Math.min(1, env.night ?? 0)); X[19] = this.tune.through;
    const t = this.tune;
    X[28] = t.mirror; X[29] = t.exact ? 1 : 0; X[30] = t.least; X[31] = Math.max(1, t.most);
    X[26] = this.lifted?.deref() === f.view ? 0 : 1;
    if (engine && r4[0] < r4[2] && this.E?.app?.preset?.name !== 'low') this.glazing?.want(r4);
    this.now = { f, rows, box, glass, panes, counting, lift: engine, mapped, tone: T };
  }

  private end() { this.glazing?.want(null); this.now = null; }

  private boxFor(b: Backing, d: Opening, s: Any): Box {
    const key = `${b.x},${b.z},${b.nx},${b.nz},${b.a0},${b.a1},${b.s0},${b.s1},${b.y0},${b.y1},${d.x},${d.y},${d.z},${d.nx},${d.deep}`;
    const had = this.boxes.get(b);
    if (had?.key === key) return had.box;
    let pts: ArrayLike<number>[] | null = null, lo: number | undefined, hi: number | undefined;
    const rooms: Any[] = (s.carve && s.carve.rooms) || [];
    for (const r of rooms) {
      const ring = (r.polygon ?? r.room?.polygon)?.[0], h = r.height ?? r.h ?? 3.2;
      if (!ring || d.y < r.y - 0.5 || d.y > r.y + h + 0.5) continue;
      (pts ??= []).push(...ring);
      lo = Math.min(lo ?? Infinity, r.y); hi = Math.max(hi ?? -Infinity, r.y + h);
    }
    if (!pts) for (const o of rootsOf(s.interior)) {
      let q = this.bounds.get(o);
      if (!q) { q = new THREE.Box3().setFromObject(o); if (!q.isEmpty()) this.bounds.set(o, q); }
      if (q.isEmpty()) continue;
      (pts ??= []).push([q.min.x, q.min.z], [q.max.x, q.min.z], [q.min.x, q.max.z], [q.max.x, q.max.z]);
      lo = Math.min(lo ?? Infinity, Math.max(q.min.y, d.y - d.hh - 0.5)); hi = Math.max(hi ?? -Infinity, Math.min(q.max.y, d.y - d.hh + 6));
    }
    const box = boxOf(b, d, pts, lo, hi);
    this.boxes.set(b, { key, box });
    return box;
  }

  private send(f: DoorFrame) {
    const n = this.now, P = this.P!, I = f.inlight, h = I?.hook, st = this.street, X = P.X;
    if (!n || n.f !== f) return;
    st.g0 = h?.g0 ?? null; st.g1 = h?.g1 ?? null; st.color = h?.color ?? null; st.depth = h?.depth ?? null;
    st.glaze = this.glazing?.layer?.view ?? null;
    if (st.glaze) stats.layer++;
    const seen = !!st.g0 && !!st.g1 && !!st.depth;
    X[16] = (I.base ?? 1) * (I.gain ?? 1); X[17] = st.glaze ? 1 : 0; X[25] = seen ? 1 : 0;
    n.lift &&= seen;
    X[33] = this.tune.night; X[34] = n.lift ? 1 : 0;
    if (n.tone) {
      const t = this.exposer.texel(), tex: GPUTexture | undefined = t && (this.ctx.renderer as Any).backend.get(t)?.texture;
      if (tex && this.ev?.t !== tex) this.ev = { t: tex, v: tex.createView() };
      fillTone(P.T, n.tone, this.tune.tone);
      P.expose(tex ? this.ev!.v : null);
    }
    if (!seen) { X[24] = 0; P.send(st, null, 0, false); return; }
    const S = this.V.splitter, plan = this.V.plan, U: Float32Array = S.U, cam = this.ctx.camera, W = cam.matrixWorld.elements, M = cam.projectionMatrix.elements;
    const w = h.width, ht = h.height;
    X.set(pixels(plan.cover, w, ht), 20);
    if (!n.panes) { X[24] = 0; P.send(st, null, 0, false); return; }
    P.fit(w, ht);
    X[24] = 1;
    U[0] = -W[8]; U[1] = -W[9]; U[2] = -W[10]; U[3] = plan.count;
    U[4] = W[0] / M[0]; U[5] = W[1] / M[0]; U[6] = W[2] / M[0]; U[7] = -M[8];
    U[8] = W[4] / M[5]; U[9] = W[5] / M[5]; U[10] = W[6] / M[5]; U[11] = -M[9];
    U[12] = M[10]; U[13] = M[14]; U[20] = 1 / w; U[21] = 1 / ht;
    stats.panes++;
    P.send(st, U, plan.count, n.counting);
  }

  private over(f: DoorFrame, p: OverPass) {
    const n = this.now;
    if (!n || n.f !== f || (!n.box && !n.glass && !n.mapped)) return;
    let depth: GPUTextureView | null = null;
    if (n.box || n.mapped) {
      const t = door.room()?.target.depthTexture, tex: GPUTexture | undefined = t && (this.ctx.renderer as Any).backend.get(t).texture;
      if (tex) { if (this.z?.t !== tex) this.z = { t: tex, v: tex.createView() }; depth = this.z.v; if (n.box) stats.backed++; }
    }
    if (n.glass) stats.glazed++;
    if (n.lift) this.lifted = new WeakRef(f.view);
    this.P!.over(p, depth, n.glass, n.lift);
  }

  private fill: boolean | null = null;

  private around(f: DoorFrame, draw: () => void) {
    if (this.fill !== null && f.split) {
      const S = this.V.splitter, plan = this.V.plan;
      plan.fill = this.fill; S.backing(this.light);
      if (!this.fill) for (let i = 0; i < plan.count; i++) S.table[i * ROW + 15] = 0;
    }
    this.send(f);
    const s: Any = f.view.spec;
    if (f.split) { if (f.eye === 'inside') this.outward(draw); else draw(); return; }
    const waits = s.waits;
    if (!waits) { draw(); return; }
    const r: Any = this.ctx.renderer, list = r._renderObjects, { scene, camera } = this.ctx, kept = this.kept;
    let on = true;
    const hook = function (items: Any[], cam: Any, sc: Any, lights: Any, pass: Any = null) {
      if (!on || sc !== scene || cam !== camera || sc.overrideMaterial || r._precompilationState != null) return list.call(r, items, cam, sc, lights, pass);
      let i = 0;
      while (i < items.length && !waits.call(s, items[i].object)) i++;
      if (i === items.length) return list.call(r, items, cam, sc, lights, pass);
      kept.length = 0;
      for (let k = 0; k < i; k++) kept.push(items[k]);
      for (i++; i < items.length; i++) if (!waits.call(s, items[i].object)) kept.push(items[i]);
      stats.waited += items.length - kept.length;
      return list.call(r, kept, cam, sc, lights, pass);
    };
    r._renderObjects = hook;
    try { draw(); } finally { on = false; kept.length = 0; if (r._renderObjects === hook) r._renderObjects = list; }
  }

  private outward(draw: () => void) {
    const S = this.V?.splitter, plan = this.V?.plan;
    if (!plan?.where || !Array.isArray(S?.both)) { draw(); return; }
    const where = plan.where, trim = plan.trim, live = plan.count > 0;
    plan.where = (o: Any, clear: boolean) => { const k = where(o, clear); return k === FAR && (clear || !live) ? NEAR : k; };
    if (trim) plan.trim = (items: Any[], clear: boolean, c: Any) => {
      if (!clear) { for (const it of items) S.both.push(it); stats.after = items.length; }
      trim(items, clear, c);
    };
    try { draw(); } finally { plan.where = where; plan.trim = trim; }
  }

  readTone() { return this.P?.ready ? this.P.readTone() : Promise.resolve(null); }

  rest() { this.lifted = null; this.P?.free(); this.glazing?.free(); this.z = null; this.ev = null; }
}

const watchers = new WeakMap<object, Set<(s: string) => void>>();
const told = new WeakMap<object, string>();
function watch(v: Any) {
  if (told.has(v)) return;
  told.set(v, v.state);
  if (typeof v.onState !== 'function') v.onState = (fn: (s: string) => void) => {
    let set = watchers.get(v);
    if (!set) watchers.set(v, (set = new Set()));
    set.add(fn);
    return () => { set!.delete(fn); };
  };
  v.onEnd?.(() => tell(v));
}
function tell(v: Any) {
  if (!v || !told.has(v) || told.get(v) === v.state) return;
  told.set(v, v.state);
  for (const f of [...(watchers.get(v) ?? [])]) { try { f(v.state); } catch (e) { console.warn('[doorview]', e); } }
}

let ctx: Ctx | null = null, details: Details | null = null, held: Withheld | null = null, joined = false, idle = 0;

function join() {
  if (joined || !details || !door.usable || !doorExt.core) return joined;
  joined = true;
  const { keeper, views } = doorExt.core, D = details, fitted = keeper.fitted;
  keeper.fitted = (t: THREE.RenderTarget) => Promise.all([fitted?.(t), D.prepare(t)]);
  const enter = views.enter;
  if (typeof enter === 'function') views.enter = function () { const v = views.now; enter.call(views); if (v) { tell(v); if (held?.active) held.tend(); } };
  return true;
}

export const doorview = {
  get usable() { return join() && door.usable; },
  get panes() { return join() && !!details?.panes; },
  async ready(): Promise<boolean> {
    if (!details || !(await door.whenUsable()) || !join()) return false;
    return details.prepare(door.room()?.target);
  },
  liningOf(c: RGB): [number, number, number] {
    const env: Any = ctx?.services.env;
    return liningOf(c, env?.uniforms?.ambientColor?.value, env?.daylight?.level ?? 1) as [number, number, number];
  },
  backingOf,
  readTone() { return details?.readTone() ?? Promise.resolve(null); },
  get tune() { return details?.tune ?? null; },
  stats,
};
(globalThis as Any).__doorview = doorview;

export const doorviewLane = {
  start(c: Ctx) {
    const p = c.config.params, dev = (c.renderer as Any)?.backend?.device;
    if (!dev || ['doorview', 'door', 'inlight', 'inside'].some((k) => p.get(k) === 'off')) return;
    ctx = c;
    try { details = new Details(c, dev); } catch (e) { console.warn('[doorview] off', e); return; }
    Object.defineProperty(stats, 'withheld', { enumerable: true, get: () => held?.count ?? 0 });
    cut.notes.doorview = stats;
    const env: Any = c.services.env;
    held = new Withheld(c.renderer, c.scene, () => !!((c.services as Any).interiors?.inside ?? env?.inside));
    door.onView((v) => { join(); if (v) { watch(v); idle = 0; } held!.follow(v); });
    const show = door.show;
    door.show = (spec) => {
      join();
      const v = show.call(door, spec);
      watch(v);
      if (v.state === 'failed' && door.view !== v) held!.refuse(v);
      return v;
    };
    void door.whenUsable().then((ok) => { if (ok) join(); });
  },
  tick(dt: number) {
    if (held?.active) held.tend();
    if (details && idle >= 0 && !door.view && (idle += dt) > 5) { details.rest(); idle = -1; }
  },
};
declare module './door-geom.ts' {
  interface Opening {
    glass?: number;
    pane?: boolean | 'auto';
    reflect?: number;
    through?: number;
    dressed?: boolean;
    side?: 'outside' | 'inside' | 'both';
    innerCut?: number;
  }
}
declare module './door-view.ts' {
  interface ViewSpec { sky?: RGB | null; withhold?: boolean }
}
