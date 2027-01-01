
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import { restImages } from '../../core/shared-images.ts';
import { exitShell } from '../../core/hillclimb/walkin-exit-shell.ts';
import { inShowcase } from '../../core/showcase-areas.ts';
import type { Ctx } from '../../core/types.ts';
import { ultraFor, type Ultra, type UltraEntry } from '../../core/ultra.ts';
import type { HeroInfo, HeroUpgradeStats } from './api.ts';
import { readSpec, showcase, type Candidate, type Level } from './budget.ts';
import { Handoff } from './handoff.ts';
import { prepare, texturesOf, type Look, type Prepared } from './model.ts';
import { heldLevel } from './outlook.ts';
import { forgetSource } from './slim.ts';
import { LISTED_LEAD, ceilingsFor, limitsFor, type Ceilings, type Spend, type UpgradeLimits } from './upgrade-limits.ts';
import type { Textures } from './textures.ts';
import { breathe, paced, slicer } from './upgrade-pace.ts';
import { Origins, Sharpened, borrow, noting, resized, reuse, survey } from './upgrade-textures.ts';

const nothing = () => {};
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const isModel = (p: unknown): p is string => typeof p === 'string' && /\.(glb|gltf)$/i.test(p);
const total = (m?: Map<object, number>) => { let n = 0; for (const v of m?.values() ?? []) n += v; return n; };


export interface Form extends Spend {
  lod: number;
  whole: number; draws: number;
  measured: boolean;
  borrowed?: boolean;
  least?: number;
  guess?: boolean;
  skipped?: number;
}

type LodInfo = NonNullable<AssetEntry['lods']>[number] & { draw_calls?: number; texels?: number; bytes?: number };
type Base = Pick<Level, 'tris' | 'calls'>;

export function modelForm(lod: number, whole: number, draws: number, mb: number, dl: number, l0: Base, exact: boolean, passes = 1): Form {
  return { lod, whole, draws, mb, dl, triangles: Math.round(Math.max(0, whole - l0.tris) * passes), calls: exact ? Math.max(0, draws - l0.calls) : 0, measured: false };
}

export function refusal(f: Form, L: UpgradeLimits, top: Ceilings): string | null {
  const a = L.together;
  if (f.lod < 0) return null;
  if (f.whole > top.triangles) return `${f.whole} triangles, at most ${top.triangles}`;
  if (f.triangles > top.adds) return `adds ${f.triangles} triangles to LOD0, at most ${top.adds}`;
  if (f.draws > top.calls) return `${f.draws} draw calls, at most ${top.calls}`;
  if (f.calls > a.calls) return `adds ${f.calls} draw calls to LOD0, at most ${a.calls}`;
  if (f.mb > L.modelMB) return `${Math.round(f.mb)} MB of textures, at most ${L.modelMB}`;
  if (f.dl > top.dl) return `${f.dl.toFixed(1)} MB to download, at most ${Math.round(top.dl)}`;
  return null;
}

export function formsOf(e: UltraEntry, shared: AssetEntry, l0: Level, L: UpgradeLimits, top: Ceilings, scale: number, passes = 1): Form[] {
  const x = e.extra ?? {}, out: Form[] = [], maps = Object.keys(e.textures ?? {}).length;
  const stated = e.hifi || x.release_bytes !== shared.extra?.release_bytes ? pos(x.release_bytes) : 0;
  const dl = stated / 1e6 || (pos(e.bytes) * 0.5) / 1e6;
  const texMB = (texels: unknown) => Math.min(L.modelMB, (pos(texels) ? ((pos(texels) * 16) / 3 / 1048576) * scale : total(l0.images)) / 2);
  if (isModel(e.path) && e.path !== l0.path && e.path !== shared.path) {
    const info = (e.hifi ?? {}) as { triangles?: number; texels?: number }, levels = (e.lods ?? []) as LodInfo[], many = levels.length > 1;
    const whole = pos(info.triangles) || pos(e.triangles) || l0.tris, size = dl || l0.dl * 2, bytes = levels.reduce((n, l) => n + pos(l.bytes), 0);
    const said = pos(e.draw_calls), draws = many || said > top.calls * 2 ? 0 : said;
    const guess = (f: Form): Form => ({ ...f, guess: true });
    out.push(guess(modelForm(levels[0]?.level ?? 0, whole, draws, texMB(many ? levels[0].texels : info.texels), size, l0, !!l0.images, passes)));
    for (const l of levels.slice(1)) {
      if (isModel(l.path) && pos(l.triangles) && l.triangles! < whole) out.push(guess(modelForm(l.level, l.triangles!, 0, texMB(l.texels), bytes ? (size * pos(l.bytes)) / bytes : size, l0, false, passes)));
    }
  }
  const light = (mb: number, size: number): Form => ({ lod: -1, whole: l0.tris, draws: l0.calls, triangles: 0, calls: 0, mb: Math.min(L.lightMB, mb), dl: Math.min(top.dl, size), measured: false });
  if (maps) out.push(light(maps * L.perMap, (!out.length && dl) || maps * L.dlMap));
  else if (out.length && /\.gltf$/i.test(e.path) && /\.gltf$/i.test(l0.path)) out.push({ ...light(out[0].mb * 0.3 || L.perMap, out[0].dl * 0.5), borrowed: true });
  return out;
}

export interface Bid<K> { key: K;   rank: number; forms: Form[]; top: Ceilings;   reserved?: boolean }

export function admit<K>(bids: Bid<K>[], L: UpgradeLimits, roomMB = Infinity): Map<K, { f: Form; mb: number }> {
  const out = new Map<K, { f: Form; mb: number }>(), used: Spend = { triangles: 0, calls: 0, mb: 0, dl: 0 };
  let models = 0;
  const limit = Math.min(L.together.mb, roomMB), floor = Math.min(L.together.mb, Math.max(limit, L.reserveMB)), order = [...bids].sort((p, q) => p.rank - q.rank);
  for (const [i, b] of order.entries()) {
    if (out.size >= L.heroes) break;
    const cap = L.together, left = (b.reserved ? floor : limit) - used.mb;
    const others = Math.min(L.heroes - out.size, order.length - i) - 1;
    for (const f of b.forms) {
      if (refusal(f, L, b.top) || used.dl + f.dl > cap.dl) continue;
      let mb = f.mb;
      if (f.lod < 0) {
        if (left < (f.least ?? Math.min(f.mb, L.perMap))) continue;
        if (!f.measured) mb = Math.min(L.lightMB, left, Math.max(left / (others + 1), left * 0.5));
        else if (mb > left) continue;
      } else {
        if (f.guess) { if (left < L.perMap) continue; mb = Math.min(mb, left); }
        if (models >= L.models || used.triangles + f.triangles > cap.triangles || used.calls + f.calls > cap.calls || mb > left) continue;
      }
      if (f.lod >= 0) models++;
      used.triangles += f.triangles; used.calls += f.calls; used.mb += mb; used.dl += f.dl;
      out.set(b.key, { f, mb });
      break;
    }
  }
  return out;
}


export interface Upgradable extends Candidate, HeroInfo {
  entry: AssetEntry;
  group: THREE.Group;
  slots: Map<number, { p: Prepared; idle: number; merged?: { dispose(): void } | null }>;
  proxy: THREE.Mesh | null;
  proxyBelow: number;
  hidden: boolean;
  leaving: Handoff | null;
  say: (s: string) => void;
}

export interface UpgradeHost<H extends Upgradable> {
  live: readonly H[];
  shadows: boolean;
  calm?(): boolean;
  look(h: H, g: GLTF): Look;
  textures?: Textures;
  scale: number;
  shade(h: H): void;
  leave(h: H): void;
}

interface Up<H> {
  h: H; e: UltraEntry; top: Ceilings; reach: number;
  forms: Form[];
  found?: Record<string, string>;
  why?: string;
  reserved: boolean;
  costed: boolean;
  want: Form | null; room: number;
  form: Form | null; seat: Prepared | null; base: Prepared | null; free: () => void;
  undoing: (() => void) | null;
  job: Promise<void> | null; stop: AbortController | null; loading: Form | null;
}

function holder(root: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>(), tex = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry) return;
    geos.add(m.geometry);
    for (const x of [m.material].flat()) { mats.add(x); for (const t of texturesOf(x)) tex.add(t); }
  });
  return () => { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); for (const t of tex) t.dispose(); };
}

export class Upgrades<H extends Upgradable> {
  readonly limits: UpgradeLimits;
  private ctx: Ctx;
  private U: Ultra;
  private host: UpgradeHost<H>;
  private ups = new Map<H, Up<H>>();
  private origins = new WeakMap<H, Origins>();
  private sized = new WeakMap<Map<object, number>, Map<object, number>>();
  private refused: Record<string, string> = {};
  private waiting: Record<string, string> = {};
  private order: Up<H>[] = [];
  private busy = false;
  private dirty = false;
  private opened = false;
  private opening: Promise<void> = Promise.resolve();

  constructor(ctx: Ctx, host: UpgradeHost<H>) {
    this.ctx = ctx; this.host = host; this.U = ultraFor(ctx);
    this.limits = limitsFor();
    if (!this.U.enabled) return;
    this.U.onYield(() => this.plan());
    for (const e of ['player:mode', 'interior:enter', 'interior:exit'] as const) ctx.events?.on(e, () => { this.dirty = true; });
    this.opening = this.U.ready.then(() => this.open());
  }

  private open() {
    for (const h of this.host.live) {
      const e = this.U.get(h.id), l0 = h.levels[0];
      if (!e || e.for !== h.id || !l0) continue;
      if (l0.tier !== 0) { this.refuse(h, 'its LOD0 is not used here'); continue; }
      const top = ceilingsFor(this.limits, h.entry, h.radius);
      const u: Up<H> = { h, e, top, reach: Math.min(l0.reach, this.limits.reach, pos(e.max_distance_m) || this.limits.usual), forms: this.forms(e, h, top), reserved: inShowcase(h.x, h.z, h.radius), costed: !!l0.images,
        want: null, room: 0, form: null, seat: null, base: null, free: nothing, undoing: null, job: null, stop: null, loading: null };
      if (!u.forms.length) continue;
      if (this.prune(u)) this.ups.set(h, u);
    }
    this.opened = true;
    this.dirty = this.ups.size > 0;
  }

  private passes(h: H) {
    return this.host.shadows && h.shown === 0 && h.spec.shadow !== 'none' && !(h.proxy && h.proxyBelow > 0) ? 2.5 : 1;
  }
  private forms(e: UltraEntry, h: H, top: Ceilings) { return formsOf(e, h.entry, h.levels[0], this.limits, top, this.host.scale, this.passes(h)); }

  private refuse(h: H, why: string) { this.refused[h.id] = why; h.say(`upgrade refused: ${why}`); }

  private prune(u: Up<H>, cause?: string) {
    let why = cause;
    u.forms = u.forms.filter((f) => { const r = refusal(f, this.limits, u.top); why ??= r ?? undefined; return !r; });
    u.why = u.why && why ? `${u.why}; ${why}` : u.why ?? why;
    if (!u.forms.length) { this.refuse(u.h, u.why ?? 'nothing left to show'); return false; }
    if (why) u.h.say(`upgrade shown lighter: ${why}`);
    return true;
  }

  watch(h: H, L: Look): Look {
    if (!this.U.enabled) return L;
    const u = this.ups.get(h);
    let note: boolean, print: boolean;
    if (this.opened) { note = !!u && (!!u.e.textures || u.forms.some((f) => f.lod < 0)); print = !!u?.forms.some((f) => f.lod >= 0); }
    else {
      const c = this.ctx.assets.carriers?.find((q) => q.for === h.id)?.upgrade;
      note = !!c; print = isModel(c?.path);
    }
    if (!note && !print) return L;
    const o = new Origins();
    this.origins.set(h, o);
    return { ...L, textures: noting(L.textures, o, note, print) };
  }

  private shown(h: H) { return h.shown === 0 ? h.slots.get(0)?.p ?? null : null; }

  private shared() {
    const seen = new Set<object>();
    let mb = 0;
    for (const h of this.host.live) {
      if (h.want < 0) continue;
      for (const k of new Set([h.want, h.levels.length - 1])) {
        const l = h.levels[k], s = h.slots.get(k)?.p;
        if (s && l.images && !this.sized.has(l.images)) { const m = new Map(l.images); resized(s.object, m); this.sized.set(l.images, m); }
        for (const [i, v] of (l.images && this.sized.get(l.images)) ?? l.images ?? []) if (!seen.has(i)) { seen.add(i); mb += v; }
      }
    }
    return mb;
  }

  plan() {
    this.dirty = false;
    if (!this.ups.size) return;
    const bids: Bid<Up<H>>[] = [];
    this.waiting = {};
    if (this.U.open) for (const u of this.ups.values()) {
      const { h } = u, l0 = h.levels[0], held = !!u.want;

      const kept = exitShell.whole && h.hidden && !!u.seat;
      if (h.want !== 0 || (!kept && (h.hidden || heldLevel(h) !== undefined)) || h.d > u.reach * (held ? 1.2 : 1) || (!kept && !this.afoot(held))) continue;
      if (!u.costed && h.shown === 0) { u.costed = true; u.forms = this.forms(u.e, h, u.top); this.prune(u); u.want = null; }
      bids.push({ key: u, forms: u.forms, top: u.top, reserved: u.reserved, rank: (h.d + 10) / h.priority - (showcase(h.entry) ? LISTED_LEAD : 0) - (held ? 15 : 0) });
    }
    const room = bids.length ? this.limits.rowMB - this.shared() : 0;
    const got = bids.length ? admit(bids, this.limits, room) : new Map<Up<H>, { f: Form; mb: number }>();
    for (const { key: u } of bids) if (!got.has(u) && u.forms.length) this.waiting[u.h.id] = this.short(u, room);
    for (const u of this.ups.values()) {
      const g = got.get(u);
      u.want = g?.f ?? null; u.room = g?.mb ?? 0;
      this.sync(u);
    }
    this.order = [...got.keys()];
    this.pump();
  }

  private afoot(keeping: boolean) {
    const S = this.ctx.services, p = S?.player;
    if (this.ctx.config.capture || !p) return true;
    if (p.vehicle || S.env?.indoors || S.interiors?.inside) return false;
    return p.mode === 'foot' || (keeping && p.mode === 'locked');
  }

  private short(u: Up<H>, room: number) {
    const L = this.limits, f = u.forms[0], most = Math.max(0, Math.min(L.together.mb, u.reserved ? Math.max(room, L.reserveMB) : room));
    return `no room: needs ${Math.round(f.lod < 0 ? f.least ?? Math.min(f.mb, L.perMap) : f.mb)} MB of textures, ${Math.round(most)} MB free for upgrades${u.why ? ` (${u.why})` : ''}`;
  }

  private lesser(u: Up<H>) {
    const f = u.form;
    if (!f) return null;
    const as = f.lod < 0 ? 'textures alone' : `level ${f.lod}`;
    if (u.why) return `${as}: ${u.why}`;
    if (f !== u.forms[0]) return `${as}: the fuller form needs ${Math.round(u.forms[0].mb)} MB of textures or more than is free`;
    return f.skipped ? `${f.skipped} textures left out for want of room` : null;
  }

  update() {
    if (!this.ups.size) return;
    for (const u of this.ups.values()) {
      if (u.seat && u.h.hidden && u.want && !exitShell.whole) this.dirty = true;
      if (u.job || u.seat || u.undoing) this.sync(u);
      else if (u.want && !this.busy && u.h.shown === 0 && this.calm()) this.dirty = true;
    }
    if (this.dirty) this.plan();
  }

  private sync(u: Up<H>) {
    const { h } = u;
    if (u.job && (u.want !== u.loading || h.shown !== 0)) u.stop?.abort();
    if (u.undoing && !h.leaving) u.undoing();
    if (!u.seat) return;
    if (h.shown !== 0) { if (!u.seat.object.parent) this.drop(u, false); }
    else if (u.want !== u.form && !h.leaving) this.drop(u, true);
  }

  private calm() { return this.host.calm?.() ?? true; }

  private pump() {
    if (this.busy || !this.calm()) return;
    for (const u of this.order) {
      const f = u.want, base = f && u.costed && !u.seat && !u.undoing ? this.shown(u.h) : null;
      if (!f || !base) continue;
      this.busy = true;
      u.stop = new AbortController(); u.loading = f;
      u.job = this.U.track(this.load(u, f, base, u.stop.signal)).finally(() => { this.busy = false; u.job = u.stop = u.loading = null; this.dirty = true; });
      return;
    }
  }

  async settle() {
    await this.opening;
    if (!this.ups.size) return;
    this.plan();
    for (let i = 0; i < 20; i++) {
      const job = [...this.ups.values()].find((u) => u.job)?.job;
      if (!job) break;
      await job; this.plan();
    }
  }

  private async load(u: Up<H>, f: Form, base: Prepared, stop: AbortSignal) {
    const { ctx } = this, { h, e } = u, sharp = new Sharpened(this.U);
    let free = () => sharp.dispose();
    const slow = !ctx.config.capture, read = (q: string) => ctx.assets.fetch(q);
    const give = (why: string) => { free(); if (stop.aborted || !this.U.open) return; u.forms = u.forms.filter((q) => q !== f); this.prune(u, why); };
    try {
      if (slow) await wait(50);
      if (stop.aborted) return;
      let p: Prepared | null = null;
      if (f.lod < 0) {
        const from = this.origins.get(h);
        if (from && f.borrowed) {
          const found = u.found ?? (await borrow(read, this.U, h.levels[0].path, e.path, from, stop, slow));
          if (!stop.aborted) u.found = found;
        }
        if (from) await sharp.load(base, from, (f.borrowed ? u.found : e.textures) ?? {}, this.host.textures, u.room, stop, slow);
        if (stop.aborted) { free(); return; }
        if (!sharp.count) {
          if (sharp.skipped && u.room < this.limits.lightMB) { f.least = u.room + 1; free(); return; }
          give(sharp.found ? 'its stand-ins did not load or do not fit' : f.borrowed ? 'none of its textures can stand in on LOD0' : 'no image of LOD0 has a usable stand-in');
          return;
        }
        f.mb = sharp.mb; f.measured = true; f.skipped = sharp.skipped;
      } else {
        if (f.guess) {
          const path = e.lods?.find((l) => l.level === f.lod)?.path ?? e.path;
          const mb = await survey(read, path, base, this.origins.get(h), this.host.scale < 0.5, stop, slow);
          if (stop.aborted) return;
          f.guess = false;
          if (mb !== null) f.mb = mb;
          if (this.prune(u)) this.plan();
          if (u.want !== f || !u.forms.includes(f)) return;
        }
        const files = this.U.model(e) ? this.U.stream!.content.files : null;
        const g = files ? await files.take(e.id, f.lod, stop, 'late').catch(() => null) : null;
        if (g) { const held = holder(g.scene); free = () => { sharp.dispose(); held(); files!.give(e.id, f.lod); }; }
        if (stop.aborted) { free(); return; }
        if (!g) { give('its model did not load'); return; }
        if (slow) await breathe();
        const look = this.host.look(h, g), o = new Origins();
        const windows = e.extra?.hero !== h.entry.extra?.hero ? readSpec(e.extra?.hero, nothing)?.windows : undefined;
        const q = (p = await prepare(g.scene, { ...look, spec: windows !== undefined ? { ...look.spec, windows } : look.spec, textures: noting(slow && look.textures ? paced(look.textures) : look.textures, o, !!e.textures, true), pace: slow ? slicer() : undefined, say: (s) => h.say(`upgrade: ${s}`) }));
        const rest = free;
        free = () => { sharp.dispose(); q.dispose(); rest(); };
        if (slow) await breathe();
        await restImages(g, q.images.keys());
        if ((e.lods?.filter((l) => l.path === e.lods!.find((o) => o.level === f.lod)?.path).length ?? 0) <= 1) forgetSource(g, q.object);
        if (stop.aborted) { free(); return; }
        const off = q.box.getCenter(new THREE.Vector3()).distanceTo(base.box.getCenter(new THREE.Vector3()));
        if (off > Math.max(h.radius, 10)) { give(`its model lies ${Math.round(off)} m from LOD0`); return; }
        const mb = await reuse(q, base, o, this.origins.get(h), read), room = Math.min(this.limits.modelMB, u.room) - mb;
        if (stop.aborted) { free(); return; }
        Object.assign(f, modelForm(f.lod, q.tris, q.calls, mb, f.dl, base, true, this.passes(h)), { measured: true });
        if (refusal(f, this.limits, u.top)) { free(); this.prune(u); return; }
        if (e.textures) { await sharp.load(q, o, e.textures!, look.textures, room, stop, slow); f.skipped = sharp.skipped; if (sharp.count) { f.mb += sharp.mb; sharp.wear(); } }
        this.plan();
      }
      while (h.leaving && !stop.aborted && !ctx.config.capture) await wait(100);
      if (stop.aborted || u.want !== f || this.shown(h) !== base || h.leaving) { free(); return; }
      if (!p) {
        if (slow) await sharp.wearSlowly(stop); else sharp.wear();
        if (stop.aborted || u.want !== f || this.shown(h) !== base) { free(); return; }
      }
      this.put(u, f, p, base, free);
    } catch (err) {
      if (!u.seat) give(`failed: ${(err as Error)?.message ?? err}`);
    }
  }

  private put(u: Up<H>, f: Form, p: Prepared | null, base: Prepared, free: () => void) {
    const { h } = u, seen = p ?? base;
    const seat: Prepared = { ...seen, lamps: base.lamps, shadow: base.shadow, mb: base.mb, images: base.images,
      dispose: () => { if (u.seat === seat) this.clear(u); free(); base.dispose(); } };
    Object.assign(u, { form: f, seat, base, free });
    Object.defineProperty(h, 'upgraded', { configurable: true, enumerable: true, get: () => u.seat === seat && h.shown === 0 });
    if (!p) { h.slots.get(0)!.p = seat; return; }
    p.object.name = 'upgrade';
    this.swap(h, seat, base.object, nothing, true, true);
  }

  private clear(u: Up<H>) {
    if (u.form && u.form.lod < 0) u.form.measured = false;
    Object.assign(u, { form: null, seat: null, base: null, free: nothing });
  }

  private drop(u: Up<H>, soft: boolean) {
    const { h, seat, base, free } = u;
    if (!seat || !base) return;
    this.clear(u);
    const end = () => { if (u.undoing !== end) return; u.undoing = null; free(); };
    u.undoing = end;
    if (h.slots.get(0)?.p !== seat) { end(); return; }
    if (seat.object === base.object) { h.slots.get(0)!.p = base; end(); return; }
    this.swap(h, base, seat.object, end, soft);
  }

  private swap(h: H, p: Prepared, old: THREE.Object3D, done: () => void, soft = true, slowly = false) {
    const s = h.slots.get(0)!;
    s.merged?.dispose(); s.merged = undefined;
    s.p = p;
    if (h.shown !== 0) { done(); return; }
    old.removeFromParent();
    h.group.add(p.object);
    h.object = p.object; h.triangles = p.tris; h.drawCalls = p.calls;
    if (soft && Handoff.possible && !this.ctx.config.capture && !h.hidden) {
      const parts = slowly ? p.object.children.filter((m) => m.visible).slice(1) : [];
      for (const m of parts) m.visible = false;
      const over = h.leaving = new Handoff(-1, old, p.object, h.group, () => { this.host.leave(h); done(); });
      if (parts.length) {
        over.hold = true;
        over.ended = () => { for (const m of parts) m.visible = true; };
        void (async () => {
          for (const m of parts) { await breathe(); if (h.leaving !== over) return; m.visible = true; }
          over.hold = false;
        })();
      }
    } else done();
    this.host.shade(h);
  }

  get any() { return this.ups.size > 0 || Object.keys(this.refused).length > 0; }
  get stats(): HeroUpgradeStats {
    const all = [...this.ups.values()], on = all.flatMap((u) => (u.form ? [u.form] : []));
    const lighter: Record<string, string> = {};
    for (const u of all) { const l = this.lesser(u); if (l) lighter[u.h.id] = l; }
    return { known: all.length, shown: all.filter((u) => u.h.upgraded).length, loaded: on.length + all.filter((u) => u.undoing).length, loading: this.busy ? 1 : 0,
      triangles: on.reduce((n, f) => n + f.triangles, 0), drawCalls: on.reduce((n, f) => n + f.calls, 0), memory: Math.round(on.reduce((n, f) => n + f.mb, 0)), refused: this.refused, lighter, waiting: this.waiting };
  }
}
