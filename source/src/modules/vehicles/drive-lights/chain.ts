import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import { isLight } from '../impact/anchor.ts';
import { clamp, type Slab } from '../impact/boxes.ts';
import type { Blow } from '../impact/index.ts';
import { slabOf } from '../impact/touch.ts';
import type { Car } from '../vehicle.ts';

const DEEP = 4;
const CAUGHT = 0.5;
const BEARS = 0.6;
const HOLD = 0.4;
const FLUNG = 1;

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(s.fx * az - s.fz * ax);
const out = { x: 0, y: 0, z: 0 }, nrm = { x: 0, y: 0, z: 0 };

export function gather(mass: readonly number[], speed: readonly number[]) {
  const blocks: { m: number; u: number; n: number }[] = [];
  for (let i = 0; i < mass.length; i++) {
    let b = { m: mass[i], u: speed[i], n: 1 };
    while (blocks.length && blocks[blocks.length - 1].u > b.u) {
      const a = blocks.pop()!;
      b = { m: a.m + b.m, u: (a.m * a.u + b.m * b.u) / (a.m + b.m), n: a.n + b.n };
    }
    blocks.push(b);
  }
  return blocks.flatMap((b) => Array<number>(b.n).fill(b.u));
}

const free = (v: Car) => v.alive && !isLight(v.spec) && !v.trailer && !v.depth && v.owner !== 'activities' && !(v as Vehicle).giveWay
  && (v.driver === 'player' || (v.owner !== 'police' && v.owner !== 'transit'));

const carOf = (p: Physics, col: RAPIER.Collider) => {
  if (!col.isValid() || !((col.collisionGroups() >>> 16) & GROUP.vehicle)) return undefined;
  const tag = p.tagOf(col);
  return tag?.kind === 'vehicle' ? (tag.ref as Car | undefined) : undefined;
};

const along = (v: { x: number; z: number }, ux: number, uz: number) => v.x * ux + v.z * uz;

function carry(v: Car, u: number, ux: number, uz: number) {
  const c = v.chassis!, q = c.preVel, d = u - along(q, ux, uz);
  out.x = q.x + ux * d; out.z = q.z + uz * d; out.y = clamp(c.body.linvel().y, q.y - 1, q.y + 0.5);
  c.body.setLinvel(out, true);
  if (c.touch) c.body.setAngvel(c.touch.preSpin, true);
}

interface Held { row: Car[]; ux: number; uz: number; until: number }
const held = new WeakMap<Physics, Held>();

export class Chains {
  private ctx: Ctx;
  private p: Physics;
  private ux = 0; private uz = 0;
  private near = false;

  constructor(ctx: Ctx) { this.ctx = ctx; this.p = ctx.physics; }

  settle(B: Blow) {
    const { v, o, a, b, at } = B;
    if (v.driver === 'player' || o.driver === 'player' || B.frame || !free(v) || !free(o) || !v.chassis || !o.chassis) return;
    const ux = (this.ux = -at.nx), uz = (this.uz = -at.nz);
    const va = a.vx * ux + a.vz * uz, vb = b.vx * ux + b.vz * uz;
    if (va < 2 || va < 0.8 * Math.hypot(a.vx, a.vz)) return;
    let ahead = along(v.chassis.body.linvel(), ux, uz);
    const row: Car[] = [o, v], pre = [vb, va];
    for (let lead = v; row.length < DEEP + 2;) {
      const f = this.behind(lead, ahead, row);
      if (!f) break;
      const c = f.chassis!;
      row.push(f); pre.push(along(c.preVel, ux, uz));
      ahead = Math.min(ahead, along(c.body.linvel(), ux, uz));
      lead = f;
    }
    if (row.length === 2) return;
    row.reverse(); pre.reverse();
    const next = gather(row.map((c) => c.spec.mass), pre);
    for (let i = 0; i < row.length; i++) {
      if (i < row.length - 2) { carry(row[i], next[i], ux, uz); continue; }
      const body = row[i].chassis!.body, l = body.linvel(), d = next[i] - along(l, ux, uz);
      out.x = l.x + ux * d; out.y = l.y; out.z = l.z + uz * d;
      body.setLinvel(out, true);
    }
    held.set(this.p, { row, ux, uz, until: this.ctx.time + HOLD });
  }

  private behind(lead: Car, ahead: number, row: Car[]): Car | null {
    const body = lead.body, L = slabOf(lead), ux = this.ux, uz = this.uz;
    if (!body) return null;
    let best: Car | null = null, most = BEARS;
    for (let i = 0; i < body.numColliders(); i++) {
      const hull = body.collider(i);
      this.p.world.contactPairsWith(hull, (col) => {
        const f = carOf(this.p, col), c = f?.chassis;
        if (!f || !c || row.includes(f) || !free(f) || c.water || this.ctx.services.traffic?.driver?.(f)) return;
        const u = along(c.preVel, ux, uz);
        if (u <= ahead || u - along(c.body.linvel(), ux, uz) < CAUGHT) return;
        const F = slabOf(f), dx = L.x - F.x, dz = L.z - F.z;
        if (dx * ux + dz * uz <= 0) return;
        const over = reach(L, -uz, ux) + reach(F, -uz, ux) - Math.abs(dz * ux - dx * uz);
        if (over <= most) return;
        this.near = false;
        this.p.world.contactPair(hull, col, this.take);
        if (this.near) { best = f; most = over; }
      });
    }
    return best;
  }

  private take = (m: RAPIER.TempContactManifold) => {
    if (!m.numContacts()) return;
    const n = m.normal(nrm), l = Math.hypot(n.x, n.z);
    if (l > 0.5 && Math.abs(along(n, this.ux, this.uz)) / l > 0.7) this.near = true;
  };
}

function steady(ctx: Ctx) {
  const p = ctx.physics, H = held.get(p);
  if (!H) return;
  const { row, ux, uz } = H;
  if (ctx.time > H.until || row.some((v) => !v.alive || !v.chassis || !v.body?.isValid())) { held.delete(p); return; }
  const pre = row.map((v) => along(v.chassis!.preVel, ux, uz));
  if (!row.some((v, i) => Math.abs(along(v.body!.linvel(), ux, uz) - pre[i]) > FLUNG)) return;
  let outside = false;
  for (const v of row) for (let i = 0; i < v.body!.numColliders() && !outside; i++) {
    const hull = v.body!.collider(i);
    p.world.contactPairsWith(hull, (col) => {
      if (outside || row.includes(carOf(p, col)!)) return;
      p.world.contactPair(hull, col, (m) => {
        if (!m.numSolverContacts()) return;
        const n = m.normal(nrm);
        if (Math.abs(n.y) < 0.7) outside = true;
      });
    });
  }
  if (outside) { held.delete(p); return; }
  const next = gather(row.map((v) => v.spec.mass), pre);
  row.forEach((v, i) => carry(v, next[i], ux, uz));
}

function headOf(p: Physics, v: Car): RAPIER.Collider | null {
  const c = v.chassis!, q = c.preVel, sp = Math.hypot(q.x, q.z);
  if (sp < 2) return null;
  const ux = q.x / sp, uz = q.z / sp, t = c.body.translation(), x = t.x, z = t.z;
  let head = null as RAPIER.Collider | null, pressed = false;
  for (let i = 0; i < c.body.numColliders(); i++) {
    const hull = c.body.collider(i);
    p.world.contactPairsWith(hull, (col) => {
      const o = carOf(p, col);
      if (!o?.body || !free(o)) return;
      let touch = false;
      p.world.contactPair(hull, col, (m) => { if (m.numContacts()) touch = true; });
      if (!touch) return;
      const at = o.body.translation(), ahead = (at.x - x) * ux + (at.z - z) * uz;
      if (ahead > 0 && !o.chassis) head = col;
      else if (ahead < 0 && o.chassis) pressed = true;
    });
  }
  return pressed ? head : null;
}

export function headFirst<H extends { other: RAPIER.Collider }>(ctx: Ctx, hits: Map<Car, H>, crash: (v: Car, other: RAPIER.Collider) => void) {
  if (held.has(ctx.physics)) steady(ctx);
  if (hits.size < 2) return;
  const p = ctx.physics;
  for (const [v, hit] of hits) {
    const c = v.chassis;
    if (!c || v.driver === 'player' || !free(v)) continue;
    const l = c.body.linvel();
    if (Math.hypot(l.x - c.preVel.x, l.z - c.preVel.z) <= 1.2) continue;
    const was = carOf(p, hit.other);
    const head = was ? headOf(p, v) : null;
    if (!was || !head) continue;
    if (was.chassis) hit.other = head;
    for (const k of hits.keys()) if (k.body) { k.body.translation(k.cur); k.body.rotation(k.curQ); }
    hits.delete(v);
    crash(v, hit.other);
  }
}
