
import { intentOf } from '../core/spawn-guard.ts';
import type { Ctx } from '../core/types.ts';
import type { Any, Engine } from './api.ts';
import { homeView, type HomeView } from './homehop-view.ts';

const FAR = 60;
const STAY = 60;
const CALM = 2;

interface Estate { entry: { id: string; extra?: unknown }; here: unknown; holds(v: { x: number; y: number; z: number }): boolean }
interface Stay { x: number; z: number; home: Estate; busy: Promise<void> | null; landed: boolean; calm: number; out: boolean }

const estates = (ctx: Ctx): Estate[] => ctx.scene.children.map((o) => (o as Any).detailOf).filter((e) => e?.entry && typeof e.holds === 'function');

export class HomeHop {
  readonly stats = { trips: 0, joined: 0, outs: 0, eyes: 0, viewMs: 0, waitMs: 0, first: 0, later: 0, left: 0 };
  private ctx: Ctx;
  private hop: Any;
  private stay: Stay | null = null;
  private from = { x: 0, z: 0 };

  constructor(ctx: Ctx, e: Engine) {
    this.ctx = ctx;
    this.hop = (e.app as Any).homehop;
    const p = ctx.services.player?.position;
    if (p) this.from = { x: p.x, z: p.z };
    const settle = e.settle.bind(e);
    e.settle = (x, z) => this.settle(x, z, settle);
  }

  static of(ctx: Ctx, e: Engine | null) { return (e?.app as Any)?.homehop ? new HomeHop(ctx, e!) : null; }

  private settle(x: number, z: number, settle: (x: number, z: number) => Promise<void>): Promise<void> {
    const ctx = this.ctx, S: Any = ctx.services, p = S.player?.position, intent = intentOf(ctx, x, z), s = this.stay;
    if (s && Math.hypot(x - s.x, z - s.z) < STAY) {
      if (intent === 'indoor' && (s.busy || S.homes?.busy)) { this.stats.joined++; return s.busy ?? Promise.resolve(); }
      if (intent === 'outdoor' && s.landed && this.filling()) { this.leave(s); return Promise.resolve(); }
      this.stay = null;
      return settle(x, z);
    }
    this.stay = null;
    if (!p || intent !== 'indoor' || !S.homes?.busy || Math.hypot(x - this.from.x, z - this.from.z) < FAR || Math.hypot(p.x - x, p.z - z) > 5) return settle(x, z);
    let home: Estate | undefined, view: HomeView | null = null;
    const t0 = performance.now();
    try {
      home = estates(ctx).find((q) => q.holds(p));
      if (home) view = this.view(home.entry.extra, p.x, p.y, p.z);
    } catch (err) { console.warn('[homehop]', err); }
    if (!home || !view) return settle(x, z);
    this.stats.trips++; this.stats.eyes = view.eyes.length; this.stats.viewMs = Math.round(performance.now() - t0);
    const now: Stay = (this.stay = { x, z, home, busy: null, landed: false, calm: CALM, out: false });
    this.hop.next(view);
    now.busy = settle(x, z).finally(() => { now.busy = null; now.landed = true; this.stats.waitMs = Math.round(performance.now() - t0); this.read(); });
    return now.busy;
  }

  private view(extra: unknown, x: number, y: number, z: number): HomeView {
    const G = this.ctx.geo, sun = (this.ctx.services.env as Any)?.sunDirection;
    const v = homeView(extra, x, y, z, { near: (a, b, r) => G.buildingsNear(a, b, r), ground: (a, b) => G.height(a, b) });
    if (sun) v.sun = [sun.x, sun.y, sun.z];
    return v;
  }

  private read() {
    const s = this.hop.state();
    if (s) { this.stats.first = s.first; this.stats.later = s.later; this.stats.left = s.left; }
    return s;
  }
  private filling() { return !!this.read()?.phase; }
  private leave(s: Stay) { if (!s.out) { s.out = true; this.stats.outs++; this.hop.out(true); } }

  tick(dt: number) {
    const S: Any = this.ctx.services, p = S.player?.position, s = this.stay;
    if (!p) return;
    if (!s?.busy) this.from = { x: p.x, z: p.z };
    if (!s?.landed || S.homes?.busy) return;
    if (!this.filling()) { this.stay = null; return; }
    if (!s.home.here) this.leave(s);
    else if (s.calm > 0 && (s.calm -= dt) <= 0) this.hop.go();
  }
}
