import * as THREE from 'three/webgpu';
import type { Building } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Layout } from '../layout.ts';
import { isSoft } from '../site.ts';
import { Flock, type Ground, type Habitat, type Mover, type P, type Perch } from './flock.ts';
import { coping } from './perch.ts';
import { BirdView } from './view.ts';

const SHOPS = /^(commercial|office|hotel|dining|mixed_use)$/, PAVING = /concrete|sidewalk|paver|brick|limestone|stone|gravel/;

export class Birds {
  readonly flock: Flock;
  readonly view: BirdView;
  private ctx: Ctx;
  private me: Mover = { x: 0, z: 0, speed: 0 };
  private towns = new Map<number, number>();
  private frustum = new THREE.Frustum(); private pm = new THREE.Matrix4(); private ball = new THREE.Sphere();
  get mesh() { return this.view.batch.mesh; }

  constructor(ctx: Ctx, layout: Layout, ground: (x: number, z: number) => number, scale: number, sound: (b: P) => void) {
    this.ctx = ctx;
    const max = Math.round(10 * scale), site = layout.site, ph = ctx.physics, geo = ctx.geo;
    const dir = { x: 0, y: 0, z: 0 }, o = { x: 0, y: 0, z: 0 }, DOWN = { x: 0, y: -1, z: 0 };
    const taken = (x: number, z: number) => { o.x = x; o.z = z; o.y = ground(x, z) + 2.5; return !!ph.raycast(o, DOWN, 2.4, GROUP.static | GROUP.prop); };

    const cover = (x: number, z: number): Ground => {
      if (!site.inBounds(x, z, 5) || site.wallGap(x, z) < 1 || site.roadGap(x, z, false, true) < 0.6) return null;
      const a = site.areaAt(x, z);
      if (a && (a.ground === 'turf' || a.item.landmark || (a.ground === 'blocked' && a.item.kind !== 'plaza'))) return null;
      if (site.covered(x, z, 0.5) || site.blocked(x, z, 0.3)) return null;
      const s = site.surface(x, z);
      const kind = isSoft(s) && a?.item.kind !== 'plaza' ? 'grass' : (s === undefined || PAVING.test(s)) && !ctx.services.world?.concreteRoadAt?.(x, z) ? 'paved' : null;
      if (!kind || layout.near(x, z, 2).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunk + 0.3) || taken(x, z)) return null;
      return kind;
    };
    const town = (x: number, z: number) => {
      const i = Math.floor(x / 24), j = Math.floor(z / 24), k = (i + 2000) * 4096 + j;
      let v = this.towns.get(k);
      if (v === undefined) {
        const near = geo.buildingsNear(i * 24 + 12, j * 24 + 12, 30), shops = near.filter((b) => SHOPS.test(b.kind ?? '')).length;
        const blocks = near.filter((b) => b.kind === 'residential' && (b.height ?? 0) > 11).length;
        v = site.quadGap(x, z) < 15 ? 0 : Math.min(1, shops * 0.35 + blocks * 0.25);
        this.towns.set(k, v);
      }
      return v;
    };
    const footing = (id: string, x: number, z: number, nx: number, nz: number) => {
      const city = ctx.services.buildings, shell = city?.shell?.(id);
      const roof = shell && city!.roofHeight?.(x - nx * 0.6, z - nz * 0.6);
      if (!roof) return null;
      const p = coping(shell, x, z, nx, nz, roof - 1), up = p ? p.y - ground(p.x, p.z) : 0;
      if (!p || up < 3 || up > 28) return null;
      p.beside = (o) => { const q = coping(shell, x + nz * o, z - nx * o, nx, nz, roof - 1); return q && Math.abs(q.y - p.y) < 0.5 ? q : null; };
      return p;
    };
    const ledge = (x: number, z: number, r: number, rnd: () => number): Perch | null => {
      const list = geo.buildingsNear(x, z, r).filter((b: Building) => !b.landmark && !/canopy|stadium|arena/.test(b.kind ?? '') && (b.height ?? 8) < 28);
      if (!list.length) return null;
      const b = list[Math.floor(rnd() * list.length)], ring = b.polygon[0];
      let best: { x: number; z: number; nx: number; nz: number; score: number } | null = null;
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i], dx = ring[(i + 1) % ring.length][0] - ax, dz = ring[(i + 1) % ring.length][1] - az, l = Math.hypot(dx, dz);
        if (l < 6) continue;
        const along = ((x - ax) * dx + (z - az) * dz) / l, t = Math.max(2, Math.min(l - 2, along + (rnd() - 0.5) * 16)), px = ax + (dx / l) * t, pz = az + (dz / l) * t;
        let nx = dz / l, nz = -dx / l;
        if (inPolygon(b.polygon, px + nx * 0.5, pz + nz * 0.5)) { nx = -nx; nz = -nz; }
        const d = Math.hypot(x - px, z - pz) || 1, face = ((x - px) * nx + (z - pz) * nz) / d;
        if (face > 0.4 && d > 10 && d < r && (!best || d < best.score)) best = { x: px, z: pz, nx, nz, score: d };
      }
      return best && footing(b.id, best.x, best.z, best.nx, best.nz);
    };
    const H: Habitat = {
      ground, cover, town, ledge,
      trees: (x, z) => layout.near(x, z, 20).length,
      clear: (a, b) => {
        const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        dir.x = (b.x - a.x) / l; dir.y = (b.y - a.y) / l; dir.z = (b.z - a.z) / l;
        if (ph.raycast(a, dir, l, GROUP.static | GROUP.prop)) return false;
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, y = (a.y + b.y) / 2, under = geo.buildingAt(mx, mz);
        return !under || y > (ctx.services.buildings?.roofHeight?.(mx, mz) ?? geo.height(mx, mz) + (under.height ?? 10) + 1);
      },
      seen: (x, y, z) => { this.ball.center.set(x, y, z); this.ball.radius = 3; return this.frustum.intersectsSphere(this.ball); },
    };
    this.flock = new Flock(H, ctx.rng('nature.birds'), max);
    this.flock.onFlush = sound;
    this.view = new BirdView(max + 8, ctx.config.quality !== 'low');
  }

  update(dt: number, pl: { position: P; velocity: P }, active: boolean) {
    const cam = this.ctx.camera, m = this.me;
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    m.x = pl.position.x; m.z = pl.position.z; m.speed = Math.hypot(pl.velocity.x, pl.velocity.z);
    this.flock.update(dt, m, active, this.people);
    this.view.draw(this.flock.birds, cam);
  }
  private people = (): Mover[] => (this.ctx.services.pedestrians?.near(this.me.x, this.me.z, 40) ?? []).flatMap((p) => (p.velocity ? [{ x: p.position.x, z: p.position.z, speed: Math.hypot(p.velocity.x, p.velocity.z) }] : []));
}
