
import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import { exitShell } from '../../../core/hillclimb/walkin-exit-shell.ts';
import { tell } from '../../../core/hillclimb/walkin-street.ts';
import { outlook } from '../../../core/outlook.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../buildings/api.ts';
import type {} from '../../heroes/api.ts';
import type {} from '../../landmarks/api.ts';
import type {} from '../../signage/api.ts';
import type { Load } from '../hero.ts';
import { sealedNow } from '../hero-open.ts';
import type { Steps } from '../hero-pace.ts';
import { fittingOf } from '../hero-site.ts';
import { levelOf, type HeroExit, type HeroSpec } from '../hero-spec.ts';
import type { Crossing, Doorway, Open, WalkIn } from './walkin-api.ts';
import { partsHere, partsKept, partsOf } from './walkin-cross-parts.ts';
import { MOST, Shown, View, drawable, faces, find, piecesOf, placed, type Found, type Piece, type Way } from './walkin-exit-shell.ts';
import { Plan, airy, type Pane, type Storey } from './walkin-exit-shell-plan.ts';
import { plain, shadeOf, type Caster, type Shade } from './walkin-exit-shell-shade.ts';
import { AHEAD, type Asked, type Hole } from './walkin-portal-fit.ts';
import { Filled, replaced } from './walkin-exit-shell-trim.ts';
import { isLeaf, leafKit, surveyKit, wholeOf, type ClearBox, type Swung } from './walkin-portal-peers.ts';
import { alongOf, asideOf, type Axes } from './walkin-portal-scan.ts';
import { levelsWith } from './walkin-portal-site.ts';
import { Trim, type Cut, type Span } from './walkin-portal-trim.ts';

type Any = any;

export interface Source {
  hidden(): boolean;
  now(): object | null;
  pieces(of: object): Piece[];
  keeps?(of: object): boolean;
  casters?(of: object, pieces: Piece[]): Caster[];
}

interface Outdoors { parts?: Set<THREE.Object3D>; away?: THREE.Object3D[] }
interface Slot { p: { object: THREE.Object3D; outdoors?: Outdoors; casters?: THREE.Mesh[] }; merged?: { mesh: THREE.Mesh; of: Set<THREE.Mesh> } | null }
interface Model { object: THREE.Object3D | null; group?: THREE.Object3D; hidden?: boolean; shown?: number; want?: number; slots?: Map<number, Slot>; proxy?: THREE.Mesh | null; proxyBelow?: number; levels?: unknown[]; spec?: { shadow?: string } }

export function modelSource(m: Model): Source {
  const hidden = () => m.hidden ?? (m.group ?? m.object?.parent)?.visible === false;
  return {
    hidden,
    now() {
      let best = m.object, k = m.shown ?? -1;
      if (m.slots && k > 0 && hidden() && m.slots.get(k)?.p.object === best) for (const [i, s] of m.slots) if (i >= Math.max(0, m.want ?? 0) && i < k) { k = i; best = s.p.object; }
      return best;
    },
    keeps(of) {
      if (!m.slots || of === m.object) return true;
      for (const s of m.slots.values()) if (s.p.object === of) return true;
      return false;
    },
    casters(of, pieces) {
      let k = -1, S: Slot | undefined;
      for (const [i, s] of m.slots ?? []) if (s.p.object === of) { k = i; S = s; }
      if (!S?.p.casters) return pieces.filter((q) => plain(q.mesh));
      const n = m.levels?.length ?? 1, mine = new Set(pieces.map((q) => q.mesh));
      if (m.spec?.shadow === 'none') return [];
      if (m.proxy && k < (m.proxyBelow ?? -1)) return [{ mesh: m.proxy, M: placed(m.proxy, new THREE.Matrix4()), push: 0.3, both: true }];
      if (n > 1 && k >= n - 1) return [];
      const home = (of as THREE.Object3D).parent ? null : m.group ?? null, out: Caster[] = [];
      const merged = S.merged && !S.p.outdoors ? S.merged : null;
      if (merged) out.push({ mesh: merged.mesh, M: placed(merged.mesh, new THREE.Matrix4()) });
      for (const c of S.p.casters) if (mine.has(c) && !merged?.of.has(c) && plain(c)) out.push({ mesh: c, M: placed(c, new THREE.Matrix4(), home) });
      return out;
    },
    pieces(of) {
      const o = of as THREE.Object3D;
      let O: Outdoors | undefined;
      for (const s of m.slots?.values() ?? []) if (s.p.object === o) O = s.p.outdoors;
      const away = new Set(O?.away ?? []);
      return piecesOf(o.children.filter((c) => !O?.parts?.has(c)), (c) => away.has(c), o.parent ? null : m.group ?? null);
    },
  };
}

function stretchSource(hidden: () => boolean, get: () => { mesh: THREE.Mesh; idx: ArrayLike<number> }[]): Source {
  let parts: Piece[] = [], key: object | null = null, sig = '', at = -Infinity;
  return {
    hidden,
    now() {
      if (!hidden()) return key;
      const t = performance.now();
      if (t - at < 1000) return key;
      at = t;
      const got = get().filter((q) => drawable(q.mesh)), s = got.map((q) => `${q.mesh.id}.${q.mesh.geometry.id}:${q.idx.length}`).join();
      if (s !== sig) { sig = s; key = got.length ? { parts: (parts = got.map((q) => ({ mesh: q.mesh, M: placed(q.mesh, new THREE.Matrix4()), idx: q.idx }))) } : null; }
      return key;
    },
    pieces: (of) => (of as { parts: Piece[] }).parts ?? parts,
    keeps: (of) => (of as { parts: Piece[] }).parts.every((q) => !!q.mesh.parent),
  };
}

export const shellsOf = (spec: HeroSpec) => [spec.b.id, ...(fittingOf(spec)?.joined ?? [])];

export function sourcesOf(ctx: Ctx, spec: HeroSpec): Source[] {
  const S = ctx.services, ids = shellsOf(spec), out: Source[] = [], models = new Set<Model>(), H = S.heroes, B = S.buildings, G = S.signage;
  if (H) {
    for (const id of ids) { const h = H.get(id); if (h) models.add(h); }
    for (const h of H.list ?? []) if (h.spec?.inset && ids.includes(h.spec.inset.building)) models.add(h);
  }
  for (const m of models) out.push(modelSource(m));
  const marks = new Set<string>();
  for (const id of ids) {
    if (G?.hiddenParts && G.forBuilding?.(id).length) out.push(stretchSource(() => !!B?.isHidden?.(id), () => G.hiddenParts!(id)));
    if (H?.get(id)) continue;
    const l = S.landmarks?.get(id);
    if (l) {
      if (marks.has(l.key)) continue;
      marks.add(l.key);
      const g = ctx.scene.children.find((o) => o.name === 'landmarks')?.children.find((o) => o.name === `landmark:${l.key}`);
      if (g) out.push({
        hidden: () => l.hidden, now: () => g.children.find((o) => o.visible && o.children.length) ?? null, pieces: (of) => piecesOf([of as THREE.Object3D]), keeps: (of) => !!(of as THREE.Object3D).parent,
        casters(_of, pieces) {
          const c = g.children.find((o) => o.name === 'shadow' && o.visible && o.castShadow) as THREE.Mesh | undefined;
          if (!c?.geometry.index) return pieces.filter((q) => q.mesh.castShadow && plain(q.mesh));
          const all = c.geometry.index.array as Uint16Array | Uint32Array, n = c.geometry.drawRange.start || c.geometry.drawRange.count;
          return [{ mesh: c, M: placed(g, new THREE.Matrix4()), idx: all.subarray(0, Math.min(n, all.length)), push: l.lod === 0 ? 0.4 : 0, both: true }];
        },
      });
      continue;
    }
    if (B?.hiddenParts) out.push(stretchSource(() => !!B.isHidden?.(id), () => B.hiddenParts!(id)));
  }
  return out;
}

export const storeysOf = (spec: Pick<HeroSpec, 'levels'>): Storey[] => spec.levels.map((l) => ({
  lo: Math.min(l.y, l.low ?? l.y), hi: l.y + l.h,
  rooms: l.rooms.map((r) => ({ polygon: r.room.polygon, lo: r.y, hi: r.y + r.h, open: airy(`${r.room.kind ?? ''} ${r.room.use ?? ''} ${r.room.name ?? ''}`) })),
}));

export const panesOf = (spec: Pick<HeroSpec, 'windows'>): Pane[] => (spec.windows ?? []).flatMap((w) => (w.n ? [{ x: w.at[0], y: w.y, z: w.at[1], nx: -w.n[0], nz: -w.n[1], hw: w.w / 2, hh: w.h / 2 }] : []));

function drawnAt(ctx: Ctx, d: Doorway, f: Axes): Asked['drawn'] {
  const S = ctx.services, ids = shellsOf(d.spec), led = d.how === 'lead', wide = led ? 2.6 : 1.3, deep = led ? 3.2 : AHEAD;
  let best: Asked['drawn'], score = led ? 4 : 2.5;
  const offer = (at: readonly number[], yaw: number, width: number, bonus = 0) => {
    const [fx, fz] = yawForward(yaw), a = alongOf(f, at[0], at[1]), s = asideOf(f, at[0], at[1]);
    if (fx * f.nx + fz * f.nz < (led ? 0.8 : 0.95) || a < -1.2 || a > deep || Math.abs(s - asideOf(f, d.at.x, d.at.z)) > wide || width < 0.5) return;
    const k = Math.abs(s - asideOf(f, d.at.x, d.at.z)) + Math.abs(a) * 0.3 - bonus;
    if (k < score) { score = k; best = { s, a, width }; }
  };
  try {
    if (surveyKit && d.door) {
      const q = surveyKit.surveyDoor(ctx, d.spec, d.exit, d.door);
      if (q && q.source !== 'record' && !q.outside.ways?.length) offer(q.outside.at, q.outside.yaw, q.outside.width ?? d.width, 1);
    }
    for (const id of ids) for (const q of S.signage?.forBuilding?.(id) ?? []) {
      if (Math.hypot(q.center[0] - f.x, q.center[1] - f.z) > q.width / 2 + 12) continue;
      const o = q.drawnDoor;
      if (o?.drawn) offer(o.at, o.yaw, o.width);
    }
    if (!best && d.door && !ids.some((id) => S.heroes?.get(id))) { const l = S.buildings?.drawnLeaves?.(d.spec.b.id, d.door.at, d.exit.at.at); if (l) offer(l.at, l.yaw, l.width); }
  } catch {   }
  return best;
}

export function waysOf(ctx: Ctx, row: readonly Doorway[], swung: readonly (Swung | null)[], boxes: readonly (ClearBox | null)[]): { f: Axes; ways: Way[] } {
  const d0 = row[0], o0 = swung[0], f: Axes = { x: d0.at.x, y: d0.at.y, z: d0.at.z, nx: d0.nx, nz: d0.nz };
  if (o0 && o0.nx * f.nx + o0.nz * f.nz < 0.999 && o0.nx * f.nx + o0.nz * f.nz > 0.7) { f.nx = o0.nx; f.nz = o0.nz; }
  const ways = row.map((d, i): Way => {
    const o = swung[i], C = boxes[i], led = d.how === 'lead', drawn = drawnAt(ctx, d, f);
    if (!o) { const s = asideOf(f, d.at.x, d.at.z), h = Math.max(0.4, Math.min(d.width, 4) / 2); return { s0: s - h, s1: s + h, y0: 0, y1: Math.max(1.9, Math.min(4, d.height || 2.3)), a: alongOf(f, d.at.x, d.at.z), drawn, led }; }
    const s = asideOf(f, o.at.x, o.at.z), h = o.width / 2, w: Way = { s0: s - h, s1: s + h, y0: o.floor - f.y, y1: o.top - f.y, a: alongOf(f, o.at.x, o.at.z), drawn, led, swung: true };
    if (C && C.nx * f.nx + C.nz * f.nz > 0.99) {
      const ca = alongOf(f, C.center.x, C.center.z), cs = asideOf(f, C.center.x, C.center.z), cy = C.center.y - f.y;
      w.clear = { s0: cs - C.half.x, s1: cs + C.half.x, y0: cy - C.half.y, y1: cy + C.half.y, a0: ca - C.half.z, a1: ca + C.half.z };
    }
    return w;
  });
  return { f, ways };
}

const SLICE = 1.5, HURRY = 4;
const WAIT = 4;

interface Held { src: Source; of: object | null; shown: Shown | null }

function* standIns(d: Doorway, load: Load, G: View, door: number, ways: readonly Way[], found: readonly Found[]): Steps<Cut[]> {
  const f = G.f, level = levelOf(d.spec, d.exit.at.level) ?? d.spec.levels[0], levels = levelsWith(d, level);
  const storeys = levels.map((l) => {
    const spans: Span[] = [];
    for (const w of d.spec.windows) {
      if (w.level !== l.level || !w.n || -(w.n[0] * f.nx + w.n[1] * f.nz) < 0.95) continue;
      const s = asideOf(f, ...w.at);
      spans.push({ s0: s - w.w / 2, s1: s + w.w / 2, a: alongOf(f, ...w.at) });
    }
    if (l === level) for (const w of ways) spans.push({ s0: w.s0, s1: w.s1, a: door, door: true });
    return { y: l.y, rings: l.rooms.map((r) => r.room.polygon[0] ?? []), spans };
  });
  const off = new Set<THREE.Object3D>(), on = new Set<THREE.Object3D>(levels.flatMap((q) => load.nodes.get(q.level) ?? []));
  for (const q of d.spec.levels) { const n = load.nodes.get(q.level); if (n && !levels.includes(q)) off.add(n); }
  const list: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (off.has(o) || isLeaf(o) || o.name.startsWith('hinge:') || o.userData.walkinSill || o.userData.walkinRest || (!o.visible && o !== load.group && !on.has(o))) return;
    if ((o as THREE.Mesh).isMesh && o.name !== 'casters') list.push(o as THREE.Mesh);
    for (const c of o.children) walk(c);
  };
  load.group.updateMatrixWorld(true);
  walk(load.group);
  return yield* replaced(list, f, door, storeys, () => Filled.of(G, found), wholeOf);
}

export class Front {
  readonly x: HeroExit;
  f: Axes | null = null; view: View | null = null; holes: Hole[] = [];
  ms = 0;
  private ways: Way[] | null = null;
  private held: Held[];
  private steps: Steps<{ got: Found[]; shade: Shade | null }[]> | null = null;
  private of: (object | null)[] = [];
  private waited = 0;
  private scene: THREE.Object3D; private renderer: object; private most: number;
  redraw: (() => void) | null = null;
  ready = false;
  inner: { d: Doorway; load: Load } | null = null;
  taken: () => boolean = () => false;
  private trim: Trim | null = null; private trimming: Steps<Cut[]> | null = null; private trimmed: object[] = []; private found: Found[] = [];
  cut = 0; private sought = false;

  constructor(x: HeroExit, scene: THREE.Object3D, renderer: object, most: number, sources: readonly Source[]) {
    this.x = x; this.scene = scene; this.renderer = renderer; this.most = most;
    this.held = sources.map((src) => ({ src, of: null, shown: null }));
  }

  aim(f: Axes, ways: Way[]) { if (!this.ways) { this.f = f; this.ways = ways; } }
  get aimed() { return !!this.ways; }
  wait(dt: number) { return (this.waited += dt) > WAIT; }
  get busy() { return !this.ways || !!this.steps || !!this.trimming; }

  tend(plan: Plan, ms = SLICE, cam?: THREE.Camera, soon = false) {
    for (const h of this.held) h.shown?.tend(cam, soon);
    if (!this.ways) return;
    const now = this.held.map((h) => h.src.now());
    if (now.some((o, i) => o !== (this.steps ? this.of[i] : this.held[i].of)) || (!this.ready && !this.steps)) {
      this.of = now; this.steps = this.build(now, plan);
    }
    if (!this.steps) { this.pare(ms); return; }
    const t0 = performance.now();
    try {
      for (;;) {
        const r = this.steps.next();
        if (r.done) {
          this.steps = null; this.ready = true;
          this.untrim(); this.found = r.value.flatMap((q) => q.got);
          r.value.forEach(({ got, shade }, i) => {
            const h = this.held[i];
            h.shown?.dispose(); h.of = this.of[i]; h.shown = null;
            if (got.length) { h.shown = new Shown(h.of!, got, this.renderer, shade, this.redraw ?? undefined); this.scene.add(h.shown.group); }
          });
          break;
        }
        if (performance.now() - t0 >= ms) break;
      }
    } catch (e) {
      this.steps = null; this.ready = true;
      this.held.forEach((h, i) => { h.of = this.of[i]; });
      console.warn('[walkin] exit shell', e);
    }
    this.ms += performance.now() - t0;
  }

  private pare(ms: number) {
    const I = this.inner;
    if (!I || !this.ready || !this.view || !this.found.length) return;
    if (I.d.hero.got !== I.load) { this.untrim(); this.inner = null; return; }
    if (this.sought && !partsKept(I.load, this.trimmed)) this.untrim();
    if (!this.sought) {
      if (!partsHere(I.load, I.d.exit.inside)) return;
      this.sought = true; this.trimmed = partsOf(I.load, I.d.exit.inside);
      this.trimming = standIns(I.d, I.load, this.view, Math.min(...this.ways!.map((w) => w.a)), this.ways!, this.found);
    }
    if (!this.trimming || this.taken()) return;
    const t0 = performance.now();
    try {
      do {
        const r = this.trimming.next();
        if (r.done) { this.trimming = null; this.cut = r.value.reduce((n, c) => n + c.at.length, 0); this.trim = new Trim(r.value); break; }
      } while (performance.now() - t0 < ms);
    } catch (e) { this.trimming = null; console.warn('[walkin] exit shell', e); }
    this.ms += performance.now() - t0;
  }

  private untrim() { this.trim?.set(false); this.trim = this.trimming = null; this.trimmed = []; this.cut = 0; this.sought = false; }

  restore() { this.trim?.set(false); }

  private *build(of: (object | null)[], plan: Plan): Steps<{ got: Found[]; shade: Shade | null }[]> {
    const f = this.f!, pieces = of.map((o, i) => (o ? this.held[i].src.pieces(o) : []));
    this.holes = yield* faces(pieces.flat(), f, this.ways!);
    const G = (this.view = new View(f, this.holes, plan)), out: { got: Found[]; shade: Shade | null }[] = [];
    let left = this.most;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i], got = p.length ? yield* find(p, G, Math.max(left, this.most / 4)) : [];
      for (const q of got) left -= q.tris;
      let shade: Shade | null = null;
      if (got.length && this.redraw) {
        const src = this.held[i].src;
        const list: Caster[] = src.casters ? src.casters(of[i]!, p) : got.flatMap((q) => (q.idx && plain(q.src) ? [{ mesh: q.src, M: q.M, idx: q.idx }] : []));
        shade = yield* shadeOf(list, f, G.from, plan);
      }
      out.push({ got, shade });
    }
    return out;
  }

  follow(on: boolean) {
    let any = false;
    for (const h of this.held) {
      if (!h.shown) continue;
      if (h.src.keeps?.(h.shown.of) === false) { h.shown.dispose(); h.shown = null; h.of = null; this.ready = false; continue; }
      const v = on && h.src.hidden();
      h.shown.show(v); any ||= v;
    }
    this.trim?.set(any && !this.taken());
  }

  get stats() { return this.held.reduce((s, h) => ({ draws: s.draws + (h.shown?.draws ?? 0), tris: s.tris + (h.shown?.tris ?? 0) }), { draws: 0, tris: 0 }); }
  dispose() { this.untrim(); this.found = []; for (const h of this.held) { h.shown?.dispose(); h.shown = null; } this.held = []; this.steps = null; }
}

const NEAR = 45, GONE = 60;
const HELD = 3;
const STICK = 3;
const SOON = 6;

export class Keeper {
  private w: WalkIn; private spec: HeroSpec | null = null;
  private sources: Source[] = [];
  private plan: Plan | null = null; private planning: Steps<Plan> | null = null;
  private kept = new Map<HeroExit, Front>();
  private on: Front | null = null;
  private look = 0;
  private sealed = false;

  constructor(w: WalkIn) { this.w = w; exitShell.follow = () => { this.follow(); for (const f of exitShell.also) f(); }; exitShell.restore = () => this.restore(); }

  restore() { for (const F of this.kept.values()) F.restore(); }

  private taken(load: Load) {
    const sh = this.w.shell as Any;
    if (!sh) return false;
    if (sh.outdoors?.on) return true;
    if (sh.c?.load === load && !sh.site) return true;
    return false;
  }

  tick(dt: number) {
    const w = this.w, c = w.now, hero = w.owner.hero ?? c?.door.hero ?? null;
    if (!hero) { if (this.spec) this.clear(); return; }
    if (hero.spec !== this.spec) {
      this.clear(); this.spec = hero.spec;
      if (w.serves && !w.serves(hero)) return;
      this.sources = sourcesOf(w.ctx, hero.spec);
      if (this.sources.length) {
        this.planning = Plan.make(storeysOf(hero.spec));
        exitShell.whole = true;
        if (outlook.thin) tell('heroes');
      }
    }
    if (!this.sources.length) return;
    if (this.planning) {
      const t0 = performance.now();
      do { const r = this.planning.next(); if (r.done) { this.plan = r.value; this.plan.panes = panesOf(hero.spec); this.planning = null; break; } } while (performance.now() - t0 < SLICE);
      if (!this.plan) return;
    }
    if ((this.look -= dt) <= 0 || (c && !this.kept.has(c.door.exit))) { this.look = 0.3; this.choose(hero, c); }
    const here = w.owner.hero === hero ? hero.here?.l : null;
    this.sealed = !!here && sealedNow(here);
    let spent = false;
    for (const F of this.order()) {
      if (!F.aimed && F.wait(dt)) this.aim(F, hero, null);
      const at = c?.door.exit === F.x, far = this.far(F.x), soon = (at && (!c!.inside || c!.depth > -SOON)) || (!c && far < SOON);
      if (spent) { F.tend(this.plan!, 0, this.w.ctx.camera, soon); continue; }
      F.tend(this.plan!, (at || far < 12) && !F.ready ? HURRY : SLICE, this.w.ctx.camera, soon);
      spent = F.busy && F.aimed;
    }
    this.follow();
  }

  private order() { return this.on ? [this.on, ...[...this.kept.values()].filter((F) => F !== this.on)] : [...this.kept.values()]; }

  private far(x: HeroExit) {
    const p = this.w.ctx.services.player.position, dy = Math.abs(x.at.y - p.y);
    return Math.hypot(x.at.at[0] - p.x, x.at.at[1] - p.z) + (dy > 3 ? 10 + dy * 4 : 0);
  }

  follow() {
    const c = this.w.now, want = c ? this.kept.get(c.door.exit) ?? this.on : this.on;
    const next = want && !want.ready && this.on?.ready && this.on !== want && this.kept.get(this.on.x) === this.on ? this.on : want;
    this.on = next ?? null;
    for (const F of this.kept.values()) F.follow(F === this.on && !this.sealed);
  }

  private row(hero: Open, x: HeroExit): Doorway[] {
    const d = this.w.doorway(hero, x);
    if (!d) return [];
    const C = this.w as Any, row: Doorway[] = C.rows?.get?.(x) ?? [d];
    return row.map((q) => { const f = C.rowFits?.get?.(q); return f?.ok ? f.door : q; });
  }

  private aim(F: Front, hero: Open, got: { swung: (Swung | null)[]; boxes: (ClearBox | null)[] } | null) {
    const row = this.row(hero, F.x);
    if (!row.length) return;
    const { f, ways } = waysOf(this.w.ctx, row, got?.swung ?? [], got?.boxes ?? []);
    const load = hero.got;
    if (load?.group && load.nodes) { F.inner = { d: row[0], load }; F.taken = () => this.taken(load); }
    F.aim(f, ways);
  }

  private measure(F: Front, hero: Open) {
    const load: Load | null | undefined = hero.got, row = this.row(hero, F.x);
    if (!leafKit || !load?.group || !partsHere(load, F.x.inside ?? F.x.at)) { this.aim(F, hero, null); return; }
    const kit = leafKit;
    Promise.all(row.map((d) => kit.prepareOpening(d, load).catch(() => null))).then((swung) => {
      if (this.kept.get(F.x) !== F || F.aimed) return;
      const boxes = row.map((d, i) => { try { return swung[i] ? kit.clearBoxOf(d, load) : null; } catch { return null; } });
      this.aim(F, hero, { swung, boxes });
    });
  }

  private choose(hero: Open, c: Crossing | null) {
    const spec = hero.spec, ctx = this.w.ctx, want: HeroExit[] = c ? [c.door.exit] : [];
    if (this.w.owner.hero === hero) {
      const near = spec.exits.filter((x) => !want.includes(x) && this.far(x) < (this.kept.has(x) ? GONE : NEAR)).sort((a, b) => this.far(a) - (this.kept.has(a) ? STICK : 0) - (this.far(b) - (this.kept.has(b) ? STICK : 0)));
      for (const x of near) { if (want.length >= HELD) break; if (this.w.doorway(hero, x)) want.push(x); }
    }
    for (const [x, F] of this.kept) if (!want.includes(x)) { F.dispose(); this.kept.delete(x); if (this.on === F) this.on = null; }
    for (const x of want) {
      if (this.kept.has(x)) continue;
      const F = new Front(x, ctx.scene, ctx.renderer, MOST[ctx.config.quality] ?? MOST.high, this.sources);
      const cs = (ctx.services.env as Any)?.sun?.cascades;
      if (cs) F.redraw = () => { cs.dirty = true; };
      this.kept.set(x, F);
      this.measure(F, hero);
    }
    if (!c && want.length) {
      const best = this.kept.get(want[0])!;
      if (!this.on || (best !== this.on && best.ready && this.far(best.x) < this.far(this.on.x) - STICK) || (!this.on.ready && best.ready)) this.on = best;
    }
  }

  get stats() { return [...this.kept.values()].map((F) => ({ exit: F.x.id, on: F === this.on, ready: F.ready, busy: F.busy, ms: Math.round(F.ms), from: F.view?.from, cut: F.cut, ...F.stats })); }

  clear() {
    for (const F of this.kept.values()) F.dispose();
    this.kept.clear(); this.on = null; this.spec = null; this.sources = []; this.plan = this.planning = null; this.look = 0; this.sealed = false;
    exitShell.whole = false;
  }
}
