import { playBounds } from '../../../cutover/build-bounds.ts';
import { heroBars } from '../ncol2/drawn.ts';
import { followThrough } from '../njump/followthrough.ts';
import type { Building, Home } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { weigh } from '../ncam/carryview.ts';
import { ontoCar } from '../ncarin1/onto.ts';
import { GROUP, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';
import { dropOff, shapeDrop } from '../njump/dropoff.ts';
import { railed, raiseRails } from '../ncol2/rails.ts';
import { fordable } from '../nwater/ford.ts';
import { drawnAcross } from './rails.ts';
import { along, Prober, type Rules, type Traversal } from './parkour.ts';
import { isBandTower } from '../../../core/band-tower-id.ts';
import { knowMonuments, monument } from '../njump/monuments.ts';
import { NEXT_MOVE, runOn } from '../agility/land-flow.ts';
import { aside, catchLip } from '../agility/land-grab.ts';

const RING = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]];

export class Climber {
  move: Traversal | null = null;
  t = 0;
  private ctx: Ctx;
  private prober: Prober;
  private at: V3 = { x: 0, y: 0, z: 0 };
  private wait = 0;
  private rules: Rules;
  private asked: Rules;
  private homes: { home: Home; b?: Building }[] | null = null;

  constructor(ctx: Ctx, body: Body) {
    knowMonuments(ctx);
    this.ctx = ctx;
    raiseRails(ctx);
    this.prober = new Prober(ctx.physics, body.collider);
    this.rules = {
      allow: (c) => this.allowed(c),
      safe: (p) => this.safe(p),
      barred: (c, m) => {
        if (this.occupied(m) || railed(ctx, m)) return true;
        const t = ctx.physics.tagOf(c), l = t?.kind === 'building' && t.id ? ctx.services.landmarks?.get(t.id) : undefined;
        return (!!l && drawnAcross(ctx.scene, l.key, m.from.x, m.from.z, m.dx, m.dz, m.near - 0.25, m.kind === 'mantle' ? m.near + 0.8 : m.far + 0.3, m.top + 0.35, m.top + 1.4)) || heroBars(ctx, t, m);
      },
    };
    this.asked = { ...this.rules, safe: (p, kind) => this.safe(p, kind === 'vault') };
  }

  private occupied(m: Traversal) {
    const f = m.from;
    for (const p of this.ctx.services.pedestrians?.near(f.x + m.dx * m.length / 2, f.z + m.dz * m.length / 2, m.length / 2 + 0.6) ?? []) {
      if (p.state !== 'sit' && p.state !== 'npc') continue;
      const x = p.position.x - f.x, z = p.position.z - f.z, d = x * m.dx + z * m.dz;
      if (d > 0.2 && d < m.length + 0.4 && Math.abs(x * m.dz - z * m.dx) < 0.5 && Math.abs(p.position.y - f.y) < 2.5) return true;
    }
    return false;
  }

  get k() { return this.move ? Math.min(1, this.t / this.move.duration) : 0; }

  private indoors() {
    const s = this.ctx.services;
    return !!s.interiors?.inside || !!s.homes?.current || !!s.homes?.busy;
  }
  private home(x: number, z: number) {
    const { geo } = this.ctx;
    this.homes ??= (this.ctx.data.homes ?? []).map((h) => ({ home: h, b: geo.buildings.get(h.buildingId) }));
    for (const { home, b } of this.homes) {
      const at = home.spawn?.at;
      if (at && Math.hypot(at[0] - x, at[1] - z) > 150) continue;
      if (!b?.polygon?.[0]?.length) { if (at && Math.hypot(at[0] - x, at[1] - z) < 15) return true; continue; }
      for (const [ox, oz] of RING) if (inPolygon(b.polygon, x + ox, z + oz)) return true;
    }
    return false;
  }
  private allowed(c: RAPIER.Collider) {
    const t = this.ctx.physics.tagOf(c);
    if (!t) return true;
    if (/home|interior/.test(t.kind)) return false;
    if (monument(this.ctx.physics, c)) return false;
    if (t.id) {
      if (isBandTower(t.id) || this.ctx.data.homes?.some((h) => h.buildingId === t.id || h.id === t.id)) return false;
      if (t.kind === 'landmark') return false;
    }
    return true;
  }
  private outdoorsAt(p: V3) {
    const { geo, physics } = this.ctx, g = geo.buildingAt(p.x, p.z);
    if (!g || p.y > g.baseY + g.height - 0.5) return true;
    if (p.y - geo.height(p.x, p.z) > 6) return false;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, hit = physics.raycast({ x: p.x, y: p.y + 1.3, z: p.z }, { x: Math.cos(a), y: 0, z: Math.sin(a) }, 25, GROUP.static);
      if (!hit || !geo.buildingAt(p.x + Math.cos(a) * hit.dist, p.z + Math.sin(a) * hit.dist)) return true;
    }
    return false;
  }

  private safe(p: V3, ford = false) {
    const { data, services } = this.ctx, b = playBounds(data.manifest.bounds);
    if (p.x < b.minX + 3 || p.x > b.maxX - 3 || p.z < b.minZ + 3 || p.z > b.maxZ - 3) return false;
    if (!this.outdoorsAt(p)) return false;
    if (this.home(p.x, p.z)) return false;
    return services.world?.surfaceAt(p.x, p.z, p.y) !== 'water' || (ford && fordable(data.areas, p.x, p.z));
  }

  permitted(body: Body) {
    const f = body.feet;
    if (body.underground || body.ghost || this.indoors()) return false;
    const under = body.floor && body.floor.isValid() ? this.ctx.physics.tagOf(body.floor)?.kind : undefined;
    if (under && /home|interior/.test(under)) return false;
    return this.outdoorsAt(f) && !this.home(f.x, f.z);
  }

  start(body: Body, dx: number, dz: number, speed: number, air: boolean, onlyVault = false) {
    if (body.underground || this.indoors()) return null;
    if (onlyVault && !this.prober.ahead(body.feet, dx, dz, 1.2)) return null;
    if (!this.permitted(body)) return null;
    const m = this.prober.plan(body.feet, dx, dz, speed, air, onlyVault ? this.rules : this.asked) ?? (air || onlyVault ? null : ontoCar(this.ctx.physics, body, dx, dz, speed))
      ?? (onlyVault ? null : aside(this.prober, this.asked, body.feet, dx, dz, speed, air));
    if (!m) return null;
    if (onlyVault && (m.kind !== 'vault' || m.top - m.from.y > 1.15 || m.dx * dx + m.dz * dz < 0.97)) return null;
    this.move = m;
    this.t = 0;
    return m;
  }

  peek(body: Body, dx: number, dz: number, speed: number) {
    if (body.underground || this.indoors() || !this.prober.ahead(body.feet, dx, dz, 2) || !this.permitted(body)) return null;
    return this.prober.plan(body.feet, dx, dz, speed, false, this.asked);
  }

  scan(body: Body, dx: number, dz: number, speed: number, air: boolean, dt: number) {
    if ((this.wait -= dt) > 0) return null;
    this.wait = 0.08;
    if (!air) return this.start(body, dx, dz, speed, false, true);
    return this.prober.ahead(body.feet, dx, dz, 0.8) ? this.start(body, dx, dz, speed, true) : null;
  }

  follow(body: Body, from: number | null, dx: number, dz: number, speed: number, aimed = true) {
    if (from === null || body.underground || this.indoors() || !this.permitted(body)) return null;
    const m = (aimed ? followThrough(this.prober, this.rules, body, from, dx, dz, speed) : null) ?? catchLip(this.prober, this.asked, body, from, dx, dz, speed);
    if (m) { this.move = m; this.t = 0; }
    return m;
  }

  awaits(body: Body, dx: number, dz: number, far: number) {
    const f = body.feet;
    if (body.underground || this.indoors() || !this.prober.ahead(f, dx, dz, far) || !this.permitted(body)) return false;
    for (let d = 0.6; d < far; d += 0.5) {
      const p = { x: f.x + dx * d, y: f.y, z: f.z + dz * d };
      if (this.prober.plan(p, dx, dz, 4, false, this.asked)) return true;
    }
    return false;
  }

  scanFrom(body: Body, high: V3, dx: number, dz: number, speed: number) {
    if (body.underground || this.indoors() || !this.prober.ahead(high, dx, dz, 0.8) || !this.permitted(body)) return null;
    const m = this.prober.plan(high, dx, dz, speed, true, this.asked);
    if (!m) return null;
    m.duration = Math.min(1.05, m.duration + (high.y - body.feet.y) * 0.25);
    m.from = { ...body.feet }; m.low = false;
    this.move = m; this.t = 0;
    return m;
  }

  shape(body: Body, m: Traversal) {
    const planned = m.exit, i = this.ctx.input;
    weigh(this.ctx, this, body, m);
    runOn(m, planned, !!i && !!(i.axis('back', 'forward') || i.axis('left', 'right')));
    shapeDrop(body, m, along);
  }

  step(body: Body, dt: number): Traversal | null {
    const m = this.move!;
    this.t += dt;
    if (dropOff(body, m, this.k, along)) { this.move = null; this.wait = 0.4; return m; }
    if (this.t < m.duration) { body.carry(along(m, this.k, this.at)); return null; }
    this.move = null;
    this.wait = NEXT_MOVE;
    body.place(m.to.x, m.to.y, m.to.z);
    body.vel.x = m.dx * m.exit; body.vel.z = m.dz * m.exit;
    return m;
  }

  cancel(body: Body) {
    const m = this.move;
    if (!m) return;
    this.move = null;
    const p = this.k < 0.4 ? m.from : m.to;
    body.place(p.x, p.y, p.z);
  }

  drop() { this.move = null; this.wait = 0.3; }
}
