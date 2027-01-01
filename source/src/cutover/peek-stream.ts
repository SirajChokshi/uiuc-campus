
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../core/assets.ts';
import type { Ctx } from '../core/types.ts';
import type { P3, PeekRequest, PeekSite } from '../modules/interiors/glass/peek-api.ts';
import { worthLoading } from '../modules/interiors/glass/peek-drive.ts';
import { followInterior } from '../modules/interiors/glass/peek-follow.ts';
import { openingOf, outside, reach, type Opening } from '../modules/interiors/glass/peek-opening.ts';
import { buildOf } from '../modules/interiors/glass/peek-refit-needs.ts';
import { KEEP, TIERS, choose, clearance, inPlace, leadFor, readSites, wantsOpen, type PeekTier } from '../modules/interiors/glass/peek-sites.ts';
import { preparePeekShell, type Built } from '../modules/interiors/glass/peek-stopgap.ts';
import { daylight, skyOf } from '../modules/interiors/hero-daylight.ts';
import type { HeroSpec } from '../modules/interiors/hero-spec.ts';
import { duskOf } from '../modules/interiors/int-interiors/after-dark.ts';
import { Backoff, STALL, clock } from '../modules/interiors/retry.ts';
import { baked, cut, type Any } from './api.ts';
import { Handover, dimOf, doorway, gatesFor, refit, type DoorView, type Holder } from './peek-door.ts';
import { Painter, type View } from './peek-draw.ts';
import { FAR, NEAR, wayOut, type Out } from './peek-exit.ts';
import { fitted, glaze, standIns, type GlassTable } from './peek-glass.ts';
import { VERSION } from './peek-table.ts';
import { attach, peek, yielded, type Handoff } from './peek.ts';

const EVERY = 0.25, FADE = 0.6, FAST = 8;
const SETTLE = 2, AFTER = 3;
const ROOM = [0.25, 1.4], GLOW = [0.6, 1], KNEE = [0.16, 2], CONTRAST = [1.3, 1.2], COLOUR = [1.3, 1.2], GLOW_COLOUR = [1.5, 1.25];

export interface PeekInfo { interior: string; hero: string; state: 'idle' | 'loading' | 'ready' | 'open' | 'failed'; distance: number; triangles: number; draws: number; mb: number; hidden: number; saved: number; loadMs: number }
type Build = (ctx: Ctx, req: PeekRequest) => Promise<Built | null>;

interface Site extends Holder {
  s: PeekSite; e: AssetEntry; spec: HeroSpec; O: Opening[]; shift: P3; d: number; lead: number;
  want: boolean; failed: boolean; fails?: Backoff; began: number; job: AbortController | null; done: Promise<void> | null;
  view: View | null; open: boolean; k: number; loadMs: number;
  group: THREE.Group; shell: { object: THREE.Object3D; mb: number } | null; cut: null;
}

const mine = (q: Holder, o: Out) => q.interior === o.interior || (!!o.building && q.building === o.building);
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export class Peek {
  private ctx: Ctx; private tier: PeekTier; private build: Build;
  private indoors: () => boolean;
  private sites: Site[] = [];
  private wait = 0;
  private paint: Painter | null = null;
  private ready: Promise<void>;
  private broken = false;
  private root = new THREE.Group();
  private door: Handover;
  private outside: DoorView | null = null;
  private walked = false;
  private back = new Set<Site>();
  private out: Out | null = null;
  private held = new Set<Site>();
  private within = false; private stay = 0; private since = Infinity;
  private stats = { sites: 0, fitted: 0, open: 0, loads: 0, failed: 0, updateMs: 0, updates: 0, worstMs: 0, joined: [] as string[], table: false, draw: null as unknown, door: null as unknown };

  static start(ctx: Ctx, specs: Iterable<HeroSpec>, away: () => boolean, sites = readSites(), build: Build = preparePeekShell) {
    const tier = TIERS[ctx.config.quality], q = ctx.config.params;
    if (!tier || !ctx.services.heroes || !sites.length || typeof document === 'undefined' || q.get('peek') === 'off') return null;
    for (const kv of (q.get('peektune') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in peek.tune && v !== undefined) (peek.tune as Any)[k] = +v; }
    return new Peek(ctx, tier, away, build, [...specs], sites);
  }

  private constructor(ctx: Ctx, tier: PeekTier, away: () => boolean, build: Build, specs: HeroSpec[], sites: PeekSite[]) {
    this.ctx = ctx; this.tier = tier; this.indoors = away; this.build = build;
    this.root.name = 'peek'; ctx.scene.add(this.root);
    Object.assign(this.root, { peekInfo: () => this.info(), peekSettle: () => this.settle() });
    this.door = new Handover(() => this.sites, (b) => ctx.services.heroes?.get(b)?.id);
    this.stats.door = this.door.stats;
    cut.notes.peek = this.stats;
    attach({
      usable: () => !!this.paint && !this.broken,
      open: () => this.sites.filter((q) => q.open && q.view).map((q) => ({ interior: q.s.interior, hero: q.s.hero, share: q.k, windows: q.O.length, level: q.s.level, large: q.large, look: q.s.look ?? {}, takes: !q.large })),
      handoff: (id, level, at) => this.handoff(id, level, at),
      windowsFor: (d, level) => {
        const q = this.site(d.spec.id, level);
        return q && !q.large ? { level, large: false, windows: q.O.filter((o) => !o.lean).map((o) => ({ c: o.c, n: o.n, hw: o.hw, hh: o.hh, depth: o.depth })) } : undefined;
      },
      fit: (d, level, gates) => { const q = this.site(d.spec.id, level); if (q && !q.large) refit(q, gates); },
    });
    this.ready = this.open(specs, sites).catch((e) => { this.broken = true; console.warn('[peek] off', e); });
    if (ctx.config.capture) ctx.chunks?.alongside?.push(async (x, z) => { if (cut.engine) await this.settle(x, z); });
  }

  private async open(specs: HeroSpec[], sites: PeekSite[]) {
    const ctx = this.ctx;
    const table: GlassTable | null = await baked(ctx, 'peek/glass.json').then((r) => r.json()).then((t) => (t?.v === VERSION ? t : null)).catch(() => null);
    if (!cut.engine) await new Promise<void>((ok) => {
      const t = setInterval(() => { if (cut.engine) done(); }, 50), done = () => { clearInterval(t); ok(); };
      ctx.events.on('game:ready', done);
    });
    const E: Any = cut.engine, app = E?.app;
    if (!app?.peek) return;
    const paint = new Painter(app, peek.tune);
    await paint.open();
    const ref = app.envlink?.ref;
    paint.gain = ref?.game?.light && lum(ref.game.light) > 0.5 ? lum(ref.light) / lum(ref.game.light) : (globalThis as Any).__compose?.light.gain ?? 1;
    paint.before = this.door.turn = () => this.turn();
    this.stats.joined = app.peek.found; this.stats.table = !!table; this.stats.draw = paint.stats;
    (globalThis as Any).__peekPaint = paint;
    const by = new Map(specs.map((s) => [s.id, s])), heroes = ctx.services.heroes!;
    const rev = (id: string) => app.world?.ultra?.heroes?.[id] ?? table?.revs?.[id] ?? ctx.assets.get(id)?.extra?.revision;
    for (const listed of sites) {
      const spec = by.get(listed.interior), e = ctx.assets.get(listed.interior);
      const found = spec && e && followInterior(listed, spec, e.extra?.revision, rev, e);
      if (!found || !spec || !e || !inPlace(found, spec.origin) || !heroes.list.some((h) => h.id === found.hero)) continue;
      if (E.hiding && !E.hiding.has(`h:${found.hero}`)) continue;
      const { s, baked: rec } = fitted(table, found, buildOf(e));
      if (!s.windows.length || (rec && !rec.windows)) continue;
      const glazing = glaze(s, rec, standIns(s, rec, app.layers ?? [], app.loader?.bases ?? []));
      if (!glazing.glazed) continue;
      if (rec) this.stats.fitted++;
      const shift: P3 = [...(found.shift ?? [0, 0, 0])], l = spec.levels.find((q) => q.level === found.level);
      if (l && ctx.geo) {
        const g: number[] = [];
        for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) g.push(ctx.geo.height(l.box.x0 + shift[0] + ((l.box.x1 - l.box.x0) * i) / 6, l.box.z0 + shift[2] + ((l.box.z1 - l.box.z0) * j) / 6));
        shift[1] += clearance(l.y + shift[1], g);
      }
      for (let k = 0; k < 3; k++) shift[k] += (s.shift?.[k] ?? 0) - (found.shift?.[k] ?? 0);
      const lead = leadFor([...(e.lods ?? [])].sort((a, b) => a.level - b.level).at(-1)?.triangles ?? 0, this.tier);
      const group = new THREE.Group(); group.name = `peek-site:${s.interior}`;
      this.sites.push({ s, e, spec, shift, glazing, O: s.windows.map(openingOf), d: Infinity, lead, want: false, failed: false, began: 0, job: null, done: null, view: null, open: false, k: 0, loadMs: 0,
        group, shell: null, cut: null, interior: s.interior, hero: s.hero, level: s.level, building: spec.b?.id ?? '', large: !!s.large, look: s.look, shown: false });
    }
    this.stats.sites = this.sites.length;
    app.peek.cut?.watch?.(this.sites.map((q) => ({ mats: q.glazing.stand, clear: q.glazing.clear })));
    this.paint = paint;
  }

  private site(id: string, level?: number) { return this.sites.find((x) => x.s.interior === id && (level === undefined || x.s.level === level)); }

  private handoff(id: string, level?: number, at?: { x: number; z: number }): Handoff | null {
    const q = this.site(id, level);
    if (!q) return null;
    return { interior: q.s.interior, hero: q.s.hero, level: q.s.level, large: q.large, takes: !q.large, open: q.open, dim: dimOf(q.s.look, this.ctx.services.env?.night ?? 0),
      gates: q.large ? [] : gatesFor(q, at ?? this.ctx.camera.position) };
  }

  info(): PeekInfo[] {
    return this.sites.map((q) => ({ interior: q.s.interior, hero: q.s.hero, state: q.failed ? 'failed' : q.open ? 'open' : q.view ? 'ready' : q.job ? 'loading' : 'idle', distance: q.d,
      triangles: q.view?.tris ?? 0, draws: q.view ? q.view.parts.length + 1 : 0, mb: q.view?.mb ?? 0, hidden: q.open ? q.glazing.hidden : 0, saved: 0, loadMs: q.loadMs }));
  }

  private away() {
    const v = doorway();
    if (v) return v.eye === 'inside';
    return this.indoors();
  }

  private measure(x: number, y: number | null, z: number, also = false) {
    for (const q of this.sites) {
      if (!also) q.d = Infinity;
      for (const o of q.O) if (outside(o, x, y ?? o.c[1], z)) q.d = Math.min(q.d, reach(o, x, y ?? o.c[1], z));
    }
  }

  private foresee() {
    const S: Any = this.ctx.services, p = S.player?.position ?? this.ctx.camera.position;
    const o = wayOut(S.interiors, p, this.out);
    if (!o) {
      if (this.out && this.indoors()) return;
      if (this.out) this.forget();
      this.pick(false);
      return;
    }
    this.out = o;
    const near = o.far <= (this.held.size ? FAR : NEAR);
    this.measure(o.x, o.y, o.z);
    for (const q of this.sites) if (q.failed && q.fails?.due) q.failed = false;
    const chosen = new Set(near ? choose(this.sites.filter((q) => !q.failed).map((q) => ({ k: q, hero: q.s.hero, d: q.d, held: this.held.has(q) || q.want, open: false, lead: q.lead })), this.tier) : []);
    for (const q of this.sites) {
      q.want = chosen.has(q);
      if (q.want) { if (q.view) { this.back.add(q); this.paint!.warm(q.view); } }
      else if (q.job && (!q.view || !near || q.d > KEEP + q.lead)) this.drop(q);
    }
    if (this.stay > SETTLE && !this.sites.some((q) => q.job && !q.view && clock.now() - q.began < STALL)) {
      const due = [...chosen].filter((q) => !q.job), next = due.find((q) => mine(q, o)) ?? due[0];
      if (next) this.load(next);
    }
    this.held = chosen;
    const spare = this.sites.filter((q) => !q.want && q.view).sort((a, b) => a.d - b.d);
    for (const q of spare.slice(this.tier.most > 1 ? 1 : 0)) this.drop(q);
    this.paint!.arm(this.sites.some((q) => q.view));
  }
  private forget() { this.out = null; this.held.clear(); this.paint!.arm(false); }

  private pick(mayLoad: boolean) {
    const on = !this.away() && (!!this.outside || !!this.out || !this.ctx.services.env?.indoors), c = this.ctx.camera.position, pl = this.ctx.services.player;
    if (!on && this.walked) { for (const q of this.sites) if (q.job && !q.view) this.drop(q); return; }
    for (const q of this.sites) if (q.failed && q.fails?.due) q.failed = false;
    const worth = (q: Site) => this.ctx.config.capture || q.d > this.tier.load + 6 + q.lead || worthLoading(pl?.vehicle, pl?.velocity, q.O, q.d, c.x, c.y, c.z, this.tier);
    const chosen = new Set(on ? choose(this.sites.filter((q) => !q.failed && (q.job || worth(q))).map((q) => ({ k: q, hero: q.s.hero, d: q.d, held: q.want, open: q.open, lead: q.lead })), this.tier) : []);
    let busy = this.sites.some((q) => q.job && !q.view && clock.now() - q.began < STALL);
    for (const q of this.sites) {
      q.want = chosen.has(q);
      if (q.want && !q.job && mayLoad && (!busy || this.ctx.config.capture)) { this.load(q); busy = true; }
      else if (!q.want && q.job && (!q.view || q.d > KEEP + q.lead || !on)) this.drop(q);
    }
    const spare = this.sites.filter((q) => !q.want && q.view).sort((a, b) => a.d - b.d);
    for (const q of spare.slice(this.tier.most > 1 ? 1 : 0)) this.drop(q);
  }

  private load(q: Site) {
    const job = (q.job = new AbortController()), t0 = performance.now(), { s, e, spec, shift } = q, paint = this.paint!;
    q.began = clock.now();
    q.done = (async () => {
      const built = await this.build(this.ctx, { entry: e, spec, level: s.level, windows: s.windows, keepOut: s.keepOut, look: s.look, large: s.large, shift, budget: this.tier.budget, signal: job.signal });
      if (q.job !== job) return;
      if (!built) { q.failed = true; q.job = null; this.stats.failed++; return; }
      const at = [spec.origin[0] + shift[0], spec.origin[1] + shift[1], spec.origin[2] + shift[2]];
      const v = await paint.upload(built, at, s.look ?? {}, q.glazing, job.signal, this.ctx.config.capture);
      if (q.job !== job) { paint.free(v); return; }
      const object = new THREE.Group(); object.name = `peek:${e.id}`; object.position.set(at[0], at[1], at[2]);
      q.group.add(object); q.shell = { object, mb: v.mb };
      q.fails = undefined; q.view = v; q.loadMs = performance.now() - t0; this.wait = 0; this.stats.loads++;
    })().catch((err) => {
      if (q.job !== job) return;
      console.warn(`[interiors] no view into ${e.id}`, err);
      q.failed = true; q.job = null; this.stats.failed++; (q.fails ??= new Backoff()).fail();
    });
  }

  private shut(q: Site) {
    if ((this.walked || this.out) && q.group.parent && this.away()) this.back.add(q);
    q.open = q.shown = false; q.k = 0; q.group.removeFromParent();
    if (q.view) { q.view.share = 0; this.paint!.hide(q.view); }
  }
  private drop(q: Site) {
    this.shut(q);
    q.job?.abort(); q.job = null; q.done = null;
    if (q.view) this.paint!.free(q.view);
    q.shell?.object.removeFromParent();
    q.view = null; q.shell = null; this.back.delete(q);
  }

  private follow() {
    const env = this.ctx.services.env, H = this.paint!.hour;
    if (!env) return;
    const d = daylight(env.sunDirection?.y ?? 0.6, skyOf(env.weather), env.daylight?.color).day, n = env.night ?? 0, mix = ([a, b]: number[]) => a + (b - a) * n;
    H.day[0] = d[0]; H.day[1] = d[1]; H.day[2] = d[2]; H.dusk = n; H.after = duskOf(env);
    H.gain[0] = mix(ROOM); H.gain[1] = mix(GLOW); H.gain[2] = mix(KNEE);
    H.look[0] = mix(CONTRAST); H.look[1] = mix(COLOUR); H.look[2] = mix(GLOW_COLOUR);
    const g = (globalThis as Any).__compose?.light.gain;
    if (g > 0) this.paint!.gain = g;
  }

  private share() {
    const v = doorway(), was = this.outside;
    this.outside = this.door.follow();
    if (v) this.walked = true; else if (!this.indoors()) this.walked = false;
    if (!was !== !this.outside) this.wait = 0;
  }

  private show(q: Site, dt: number) { this.reveal(q, dt); }
  private reveal(q: Site, dt: number) {
    const v = q.view;
    if (!v) return;
    const E: Any = cut.engine, now = this.ctx.config.capture;
    if (this.away()) { this.veil(q, v); return; }
    const C = E?.app.peek.cut, able = !C || C.ready || !!C.error;
    const want = able && q.want && !yielded(q.hero) && !E?.hiding?.isHidden?.(`h:${q.hero}`) && wantsOpen(q, this.tier);
    if (!want) {
      if (q.open && !now && !E?.hiding?.isHidden?.(`h:${q.hero}`) && (q.k -= dt / FADE) > 0) { v.share = q.k; return; }
      if (q.group.parent) this.shut(q);
      return;
    }
    if (!q.group.parent) { this.root.add(q.group); this.paint!.show(v); }
    q.open = q.shown = true;
    q.k = v.share = now || this.back.delete(q) ? 1 : Math.min(1, q.k + dt / FADE);
  }

  private veil(q: Site, v: View) {
    const o = this.out, E: Any = cut.engine, C = E?.app.peek.cut, H = E?.hiding;
    const seen = !!o && this.held.has(q) && !mine(q, o) && wantsOpen(q, this.tier) && (!C || C.ready || !!C.error) && !yielded(q.hero) && !H?.isHidden?.(`h:${q.hero}`);
    if (!seen) { if (q.group.parent) { if (!o) q.want = false; this.shut(q); } return; }
    if (!q.group.parent) { this.root.add(q.group); this.paint!.show(v); }
    q.open = q.shown = true; q.k = v.share = 1;
  }

  private turn() {
    if (!this.paint || this.broken) return;
    this.share();
    if (this.away() === this.within) return;
    this.cross();
    let open = 0;
    for (const q of this.sites) {
      if (!q.view) continue;
      if (this.within) this.veil(q, q.view); else if (this.back.has(q) || q.open) this.reveal(q, 0);
      if (q.group.parent) open++;
    }
    if (open) this.follow();
    this.stats.open = open;
  }
  private cross() {
    this.within = this.away();
    this.wait = 0;
    if (this.within) { this.stay = 0; this.paint!.arm(this.sites.some((q) => q.view)); return; }
    this.since = 0;
    for (const q of this.held) if (q.view) { q.want = true; this.back.add(q); }
  }

  update(dt: number) {
    const paint = this.paint;
    if (!paint || this.broken) return;
    if ((cut.engine as Any)?.app.peek.error) { this.broken = true; this.forget(); for (const q of this.sites) this.drop(q); return; }
    const t0 = performance.now(), c = this.ctx.camera.position;
    this.share();
    if (this.away() !== this.within) this.cross();
    if (this.within) this.stay += dt; else this.since += dt;
    if ((this.wait -= dt) <= 0) {
      this.wait = EVERY;
      if (this.within) this.foresee();
      else {
        if (this.out && this.since > AFTER && !this.indoors() && !(this.outside && this.since < AFTER * 4)) this.forget();
        if (this.out) { this.measure(this.out.x, this.out.y, this.out.z); this.measure(c.x, c.y, c.z, true); }
        else if (!(this.walked && this.indoors())) this.measure(c.x, c.y, c.z);
        else for (const q of this.sites) if (q.view && this.outside && !q.want && q.d <= this.tier.far) q.want = true;
        const v = this.ctx.services.player?.vehicle;
        this.pick(!v || Math.abs(v.speed) < FAST);
      }
    }
    let open = 0;
    for (const q of this.sites) {
      if (!this.within) this.show(q, dt); else if (q.view) this.veil(q, q.view);
      if (q.group.parent) open++;
    }
    if (this.back.size && this.wait === EVERY && !this.within && (!this.out || this.since > 1)) this.back.clear();
    if (open) this.follow(); else paint.rest(dt);
    const S = this.stats, ms = performance.now() - t0;
    S.open = open; S.updateMs += ms; S.updates++; S.worstMs = Math.max(S.worstMs, ms);
  }

  async settle(x = this.ctx.camera.position.x, z = this.ctx.camera.position.z) {
    await this.ready;
    if (!this.paint) return;
    const C = (cut.engine as Any)?.app.peek.cut;
    for (let i = 0; C && !C.ready && !C.error && i < 200; i++) await new Promise((r) => setTimeout(r, 25));
    for (let i = 0; i < 2; i++) {
      this.share();
      if (this.away() !== this.within) this.cross();
      if (this.within) { this.stay = Math.max(this.stay, SETTLE + 1); this.foresee(); } else { this.measure(x, null, z); this.pick(true); }
      await Promise.all(this.sites.map((q) => q.done));
    }
    this.update(FADE);
    this.update(FADE);
  }
}
