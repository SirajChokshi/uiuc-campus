
import { streetWay } from '../core/seamless/leave-anchor.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';

export const EXIT = {
  hand: 3.6,
  from: 2.2, gone: 0.9,
  near: 2.5, far: 6,
  heading: 0.8,
  fall: 0.35, rise: 1,
  hold: 0.6,
};

interface V3 { x: number; y: number; z: number }
const G = globalThis as Any;
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function shareAt(d: number, v: number, T = EXIT) {
  if (v < T.heading) return 1;
  const left = d - T.hand;
  const a = Math.max(T.near, v * T.gone), b = Math.max(T.far, v * T.from);
  return clamp((left - a) / (b - a));
}

function toward(vx: number, vz: number, dx: number, dz: number, d: number) {
  const s = Math.hypot(vx, vz);
  if (d <= 0.05) return s;
  const v = (vx * dx + vz * dz) / d;
  return v > s * 0.6 ? v : 0;
}

export class Exits {
  tune = { ...EXIT };
  share = 1;
  rate = 1;
  away = Infinity;
  private ctx: Ctx;
  private ways: number[] = [];
  private of: Any = null;
  private look = 0;
  private held = 0;
  private stuck = 0;
  private vx = 0;
  private vz = 0;
  private px = NaN;
  private pz = NaN;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  reset() { this.share = this.rate = 1; this.held = this.stuck = 0; this.of = null; this.ways.length = 0; this.px = NaN; this.vx = this.vz = 0; this.look = 0; this.away = Infinity; }

  private gather(S: Any, p: V3) {
    const I = S.interiors, hero = I?.inside ? I.hero : null, live = I?.inside && !hero ? I.live : null;
    let key: Any = hero?.spec ?? live?.plan ?? null, home: Any = null;
    if (!key) {
      const kids = this.ctx.scene?.children ?? [];
      for (let i = 0; i < kids.length; i++) { const e = (kids[i] as Any).detailOf; if (e?.here && e.spec) { home = e; key = e; break; } }
    }
    if (!key && I?.walked && I.walked === this.of) return;
    if (key && key === this.of) return;
    this.of = key;
    const W = this.ways;
    W.length = 0;
    if (hero?.spec?.exits) {
      for (const x of hero.spec.exits) if (x.at?.at) W.push(x.at.at[0], x.inside?.y ?? x.at.y, x.at.at[1]);
    } else if (live?.plan?.exits && live.plan.frame) {
      for (const e of live.plan.exits) { const [x, z] = live.plan.frame.toWorld(e.door.at[0], e.door.at[1]); W.push(x, live.y, z); }
    } else if (home && typeof home.W === 'function') {
      const list = home.detail?.entrances ?? [home.spec.door, ...(home.spec.entrances ?? []), home.spec.unitDoor].filter(Boolean).map((q: Any) => q.p);
      for (const q of list) { const w = home.W(q); W.push(w.x, w.y, w.z); }
      if (home.spec.unitDoor && home.detail?.entrances) { const w = home.W(home.spec.unitDoor.p); W.push(w.x, w.y, w.z); }
    } else if (I?.inside && I.walked?.outside?.at) {
      const w = I.walked; this.of = w;
      W.push((w.inside.at[0] + w.outside.at[0]) / 2, w.inside.y, (w.inside.at[1] + w.outside.at[1]) / 2);
    } else if (I?.inside) {
      const w = streetWay(this.ctx);
      if (w) W.push(w.x, w.y ?? p.y, w.z);
    }
  }

  private leaving(S: Any) {
    const I = S.interiors;
    if (!I?.inside) return false;
    const W = I.walkIn, c = W?.now;
    if (W?.intent?.now || (c?.inside && (W.lead || W.fit?.way?.armed))) return true;
    const N = G.__inwalk;
    return !!(N?.now && (N.lead > 0 || N.busy === 'out' || N.now.way?.armed));
  }

  step(dt: number) {
    const S: Any = this.ctx.services, P = S.player, p: V3 | undefined = P?.position, T = this.tune;
    if (!p) return (this.share = this.rate = 1);
    if (!(dt > 0)) return this.share;
    if ((this.look -= dt) <= 0) { this.look = 0.25; try { this.gather(S, p); } catch { this.ways.length = 0; } }
    let vx = P.velocity?.x, vz = P.velocity?.z;
    if (!Number.isFinite(vx) || !Number.isFinite(vz)) { vx = this.px === this.px ? (p.x - this.px) / dt : 0; vz = this.px === this.px ? (p.z - this.pz) / dt : 0; }
    this.px = p.x; this.pz = p.z;
    const k = Math.min(1, dt * 10);
    this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
    const asked = P.wishSpeed > 0 ? P.wishSpeed : 0;
    this.stuck = asked && Math.hypot(vx, vz) < T.heading ? this.stuck + dt : 0;
    const ws = this.stuck < 0.4 ? asked : 0, wx = ws ? P.wishX * ws : 0, wz = ws ? P.wishZ * ws : 0;

    let want = this.leaving(S) ? 0 : 1, away = Infinity;
    const W = this.ways;
    for (let i = 0; i < W.length; i += 3) {
      if (Math.abs(W[i + 1] - p.y) > 2.5) continue;
      const dx = W[i] - p.x, dz = W[i + 2] - p.z, d = Math.hypot(dx, dz);
      if (d < away) away = d;
      if (d > 30) continue;
      const v = Math.max(toward(this.vx, this.vz, dx, dz, d), toward(wx, wz, dx, dz, d));
      want = Math.min(want, shareAt(d, v, T));
    }
    this.away = away;
    if (want < 1 && want <= this.share) this.held = T.hold;
    else if (this.held > 0) { this.held -= dt; want = Math.min(want, this.share); }
    this.share = want < this.share ? Math.max(want, this.share - dt / T.fall) : Math.min(want, this.share + dt / T.rise);
    this.rate = want <= 0 ? 0 : this.share;
    return this.share;
  }
}
