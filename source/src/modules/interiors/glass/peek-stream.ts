
import { specOn } from '../hillclimb/walkin-dh-seat2.ts';
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroInfo } from '../../heroes/api.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { followInterior, isFitted, refit, shutOut } from './peek-follow.ts';
import { Pace, atOnce } from '../hero-pace.ts';
import type { P3, PeekBuilder, PeekShell, PeekSite } from './peek-api.ts';
import { maskShell, type Mask } from './peek-mask.ts';
import { lightPanes, opening, openingOf, reach, type Opened, type Opening } from './peek-glass.ts';
import { outside } from './peek-opening.ts';
import { worthLoading } from './peek-drive.ts';
import { KEEP, TIERS, choose, clearance, inPlace, leadFor, readSites, wantsOpen, type PeekTier } from './peek-sites.ts';
import { Backoff, STALL, clock } from '../retry.ts';
import { buildPeekShell } from './peek-stopgap.ts';
import { pressShell } from './peek-depth.ts';
import { Sender, Sending, canSend } from './peek-upload.ts';

type Any = any;

const EVERY = 0.25;
const FADE = 0.6;
const FAST = 8;
const EARLY = 6;

export interface PeekInfo { interior: string; hero: string; state: 'idle' | 'loading' | 'ready' | 'open' | 'failed'; distance: number; triangles: number; draws: number; mb: number;   hidden: number; saved: number; loadMs: number }

interface Site {
  s: PeekSite; e: AssetEntry; spec: HeroSpec; hero: HeroInfo; finest: number; O: Opening[];
  shift: P3; d: number; lead: number; want: boolean; failed: boolean; fails?: Backoff; began?: number;
  job: AbortController | null; done: Promise<void> | null; shell: PeekShell | null; mask: Mask | null; loadMs: number;
  cut: Opened | null; cutting: THREE.Object3D | null;
  group: THREE.Group; drawn: Set<object> | null; open: boolean; k: number;
  sending?: Sending | null;
}

const watched = new WeakMap<object, Set<object>>();
const hooked = new WeakSet<object>();
function watch(ctx: Ctx) {
  const r: Any = ctx.renderer;
  if (!r) return false;
  if (hooked.has(r)) return true;
  const direct = r._renderObjectDirect;
  if (!direct || !r._objects?.get || !r._pipelines?.isReady) return false;
  r._renderObjectDirect = function (object: Any, material: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) {
    const out = direct.call(r, object, material, s, cam, lights, group, clip, pass);
    const left = watched.get(object);
    if (left && cam === ctx.camera && s === ctx.scene && r._pipelines.isReady(r._objects.get(object, material, s, cam, lights, r._currentRenderContext, clip, pass))) { left.delete(object); watched.delete(object); }
    return out;
  };
  hooked.add(r);
  return true;
}

const visible = (o: THREE.Object3D | null, scene: THREE.Object3D) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };

export class Peek {
  private ctx: Ctx; private tier: PeekTier; private build: PeekBuilder; private away: () => boolean;
  private sites: Site[] = [];
  private wait = 0; private watching = false;
  private root = new THREE.Group();
  private sender: Sender | null = null;

  static start(ctx: Ctx, specs: Iterable<HeroSpec>, away: () => boolean, sites = readSites(), build: PeekBuilder = buildPeekShell) {
    const tier = TIERS[ctx.config.quality], heroes = ctx.services.heroes;
    if (!tier || !heroes || !sites.length || (build === buildPeekShell && typeof document === 'undefined')) return null;
    const p = new Peek(ctx, tier, away, build), by = new Map<string, HeroSpec>();
    for (const s of specs) by.set(s.id, s);
    for (const listed of sites) {
      const whole = by.get(listed.interior), spec = whole && specOn(whole, listed.level), e = ctx.assets.get(listed.interior);
      const s = spec && e && followInterior(listed, spec, e.extra?.revision, (id) => ctx.assets.get(id)?.extra?.revision, e);
      if (!s) continue;
      const hero = heroes.list.find((h) => h.id === s.hero);
      if (!spec || !e || !hero || !inPlace(s, spec.origin)) continue;
      const lods = (ctx.assets.get(s.hero)?.lods ?? []).filter((l) => l.path).map((l) => l.level);
      const group = new THREE.Group(); group.name = `peek-site:${s.interior}`;
      const shift: P3 = [...(s.shift ?? [0, 0, 0])], l = spec.levels.find((q) => q.level === s.level);
      if (l && ctx.geo) {
        const g: number[] = [];
        for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) g.push(ctx.geo.height(l.box.x0 + shift[0] + ((l.box.x1 - l.box.x0) * i) / 6, l.box.z0 + shift[2] + ((l.box.z1 - l.box.z0) * j) / 6));
        shift[1] += clearance(l.y + shift[1], g);
      }
      p.sites.push({ s, e, spec, hero, shift, finest: lods.length ? Math.min(...lods) : 0, O: s.windows.map(openingOf), d: Infinity, lead: leadFor([...(e.lods ?? [])].sort((a, b) => a.level - b.level).at(-1)?.triangles ?? 0, tier), want: false, failed: false, job: null, done: null, shell: null, mask: null, loadMs: 0, cut: null, cutting: null, group, drawn: null, open: false, k: 0 });
    }
    if (!p.sites.length) return null;
    p.root.name = 'peek'; ctx.scene.add(p.root);
    Object.assign(p.root, { peekInfo: () => p.info(), peekSettle: () => p.settle() });
    if (!ctx.config.capture) ctx.events.on('game:ready', () => { p.watching = watch(ctx); if (canSend(ctx.renderer)) p.sender = new Sender(ctx.renderer); });
    else ctx.chunks.alongside.push((x, z) => p.settle(x, z));
    return p;
  }

  private constructor(ctx: Ctx, tier: PeekTier, away: () => boolean, build: PeekBuilder) { this.ctx = ctx; this.tier = tier; this.away = away; this.build = build; }

  info(): PeekInfo[] {
    return this.sites.map((q) => ({ interior: q.s.interior, hero: q.s.hero, state: q.failed ? 'failed' : q.open ? 'open' : q.shell ? 'ready' : q.job ? 'loading' : 'idle', distance: q.d,
      triangles: q.shell?.triangles ?? 0, draws: q.shell ? q.shell.draws + 1 : 0, mb: q.shell?.mb ?? 0, hidden: q.cut?.hidden ?? 0, saved: q.cut?.saved ?? 0, loadMs: q.loadMs }));
  }

  private measure(x: number, y: number | null, z: number) {
    for (const q of this.sites) {
      q.d = Infinity;
      for (const o of q.O) if (outside(o, x, y ?? o.c[1], z)) q.d = Math.min(q.d, reach(o, x, y ?? o.c[1], z));
    }
  }

  private pick(mayLoad: boolean) {
    const on = !this.away() && !this.ctx.services.env?.indoors;
    for (const q of this.sites) if (q.failed && q.fails?.due) q.failed = false;
    const chosen = new Set(on ? choose(this.sites.filter((q) => !q.failed && (q.job || this.worth(q))).map((q) => ({ k: q, hero: q.s.hero, d: q.d, held: q.want, open: q.open, lead: q.lead })), this.tier) : []);
    let busy = this.sites.some((q) => q.job && !q.shell && clock.now() - (q.began ?? 0) < STALL);
    for (const q of this.sites) {
      q.want = chosen.has(q);
      if (q.want && !q.job && mayLoad && (!busy || this.ctx.config.capture)) { this.load(q); busy = true; }
      else if (!q.want && q.job && (!q.shell || q.d > KEEP + q.lead || !on)) this.drop(q);
    }
    const spare = this.sites.filter((q) => !q.want && q.shell).sort((a, b) => a.d - b.d);
    for (const q of spare.slice(this.tier.most > 1 ? 1 : 0)) this.drop(q);
  }

  private worth(q: Site) {
    const c = this.ctx.camera.position, player = this.ctx.services.player;
    return this.ctx.config.capture || q.d > this.tier.load + 6 + q.lead || worthLoading(player?.vehicle, player?.velocity, q.O, q.d, c.x, c.y, c.z, this.tier);
  }

  private load(q: Site) {
    q.began = clock.now();
    const first = this.unfit(q);
    if (first && this.ctx.config.capture) atOnce(this.fit(q, first));
    else if (first) {
      const wait = (q.job = new AbortController());
      q.done = new Pace().run(this.fit(q, first)).then(async () => { if (q.job === wait) { this.load(q); await q.done; } });
      return;
    }
    if (shutOut(q)) { q.failed = true; q.job = null; return; }
    const job = (q.job = new AbortController()), t0 = performance.now(), { s, e, spec } = q;
    q.done = this.build(this.ctx, { entry: e, spec, level: s.level, windows: s.windows, keepOut: s.keepOut, look: s.look, large: s.large, shift: q.shift, budget: this.tier.budget, signal: job.signal }).then((shell) => {
      if (q.job !== job) { shell?.dispose(); return; }
      q.fails = undefined;
      if (!shell) { q.failed = true; q.job = null; return; }
      shell.object.traverse((o) => { o.userData.noOcclude = true; o.castShadow = o.receiveShadow = false; });
      q.mask = maskShell(shell.object, q.O);
      q.shell = shell; q.loadMs = performance.now() - t0;
      q.group.add(shell.object);
      this.wait = 0;
    }, (err) => {
      if (q.job !== job) return;
      console.warn(`[interiors] no view into ${e.id}`, err);
      q.failed = true; q.job = null; (q.fails ??= new Backoff()).fail();
    });
  }

  private shut(q: Site) {
    q.cut?.set(false); q.open = false; q.k = 0;
    q.group.removeFromParent();
    if (q.drawn) { for (const o of q.drawn) watched.delete(o); q.group.traverse((o) => { o.frustumCulled = true; }); }
    q.drawn = null;
  }
  private uncut(q: Site) { this.shut(q); q.cut?.dispose(); q.cut = null; q.cutting = null; }
  private drop(q: Site) {
    this.uncut(q);
    q.job?.abort(); q.job = null; q.done = null;
    q.sending?.stop(); q.sending = null;
    q.shell?.object.removeFromParent(); q.mask?.release(); q.mask = null; q.shell?.dispose(); q.shell = null;
  }

  private level(q: Site) {
    const h = q.hero, o = h.object;
    if (!o || h.lod !== q.finest || !visible(o, this.ctx.scene)) return null;
    if (o.parent!.children.some((c) => c !== o && (c as THREE.Group).isGroup)) return null;
    return o;
  }

  private prepare(q: Site, level: THREE.Object3D): Promise<void> {
    this.uncut(q);
    q.cutting = level;
    if (!isFitted(q, level)) {
      const then = (moved: boolean) => {
        if (q.cutting !== level) return;
        q.cutting = null;
        if (moved) { this.drop(q); this.load(q); } else return this.prepare(q, level);
      };
      if (this.ctx.config.capture) return then(atOnce(this.fit(q, level))) ?? Promise.resolve();
      return new Pace().run(this.fit(q, level)).then(then, (err) => { console.warn(`[interiors] cannot open ${q.s.hero}`, err); this.drop(q); q.failed = true; });
    }
    const steps = opening(q.s, level, q.hero.spec.origin, !this.ctx.config.capture);
    const take = (cut: Opened | null) => {
      if (q.cutting !== level) { cut?.dispose(); return; }
      q.cutting = null;
      if (!cut) { this.drop(q); q.failed = true; return; }
      if (q.shell) pressShell(q.s, q.shell.object, cut);
      q.cut = cut; q.group.add(cut.panes); if (cut.mix) q.group.add(cut.mix.group);
    };
    if (this.ctx.config.capture) { take(atOnce(steps)); return Promise.resolve(); }
    return new Pace().run(steps).then(take, (err) => { console.warn(`[interiors] cannot open ${q.s.hero}`, err); this.drop(q); q.failed = true; });
  }

  private show(q: Site, dt: number) {
    if (!q.shell) return;
    if (q.cut && q.cut.level !== q.hero.object) this.uncut(q);
    const level = q.want && wantsOpen(q, this.tier) ? this.level(q) : null;
    if (!level) {
      if (this.sender && q.want && (q.sending ? !q.sending.done : q.d <= this.tier.near + EARLY)) this.send(q, false);
      if (q.open && q.cut && this.level(q) === q.cut.level && !this.ctx.config.capture && (q.k -= dt / FADE) > 0) { this.fade(q, q.k); return; }
      if (q.group.parent) this.shut(q);
      return;
    }
    const sent = !this.sender || this.send(q, true);
    if (!q.cut) { if (q.cutting !== level) void this.prepare(q, level); if (!q.cut) return; }
    if (!sent) return;
    q.shell.update?.(dt); q.mask?.update(this.ctx.camera.position);
    if (!q.group.parent) {
      this.root.add(q.group); q.group.updateMatrixWorld(true);
      this.fade(q, -1);
      if (this.watching) {
        const left = (q.drawn = new Set<object>());
        q.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) { left.add(o); watched.set(o, left); o.frustumCulled = false; } });
      }
    }
    if (!q.open) {
      if (q.drawn?.size && (q.cut.mix?.holds(q.drawn, dt) ?? true)) return;
      if (q.drawn) q.group.traverse((o) => { o.frustumCulled = true; });
      q.drawn = null; q.open = true; q.cut.set(true);
    }
    const env = this.ctx.services.env;
    if (env) lightPanes(env.daylight?.level ?? 1 - (env.night ?? 0), env.night ?? 0);
    q.k = this.ctx.config.capture ? 1 : Math.min(1, q.k + dt / FADE);
    this.fade(q, q.k);
  }
  private send(q: Site, now: boolean) {
    if (!q.sending) {
      try { q.sending = new Sending(this.ctx.renderer, q.shell!.object); } catch (err) { console.warn('[interiors] cannot upload ahead', err); this.sender = null; return true; }
    }
    return this.sender!.push(q.sending, now);
  }
  private fade(q: Site, k: number) { const s = q.cut!.fade(k); q.mask?.fade(s); }

  update(dt: number) {
    const c = this.ctx.camera.position;
    if ((this.wait -= dt) <= 0) {
      this.wait = EVERY;
      this.measure(c.x, c.y, c.z);
      const v = this.ctx.services.player?.vehicle;
      this.pick(!v || Math.abs(v.speed) < FAST);
    } else if (this.away()) for (const q of this.sites) if (q.group.parent) { q.want = false; this.shut(q); }
    for (const q of this.sites) this.show(q, dt);
  }

  private fit(q: Site, level: THREE.Object3D) { return refit(q, level, q.hero.spec.origin, this.ctx.assets.get(q.s.hero)?.extra?.revision); }
  private unfit(q: Site) { const h = q.hero; return h.object && h.lod === q.finest && h.spec && !isFitted(q, h.object) ? h.object : null; }

  async settle(x = this.ctx.camera.position.x, z = this.ctx.camera.position.z) {
    for (let i = 0; i < 3; i++) {
      this.measure(x, null, z); this.pick(true);
      await Promise.all(this.sites.map((q) => q.done));
      for (const q of this.sites) this.show(q, 0);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
}
