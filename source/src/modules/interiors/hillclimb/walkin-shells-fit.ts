
import type { Polygon, XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { GROUP, RAPIER, groups, type Physics, type V3 } from '../../../core/physics.ts';
import { BODY, Shell, gapTo, solid, type Solid } from '../climb/clear-b-body.ts';
import { innerHalf } from '../ewperf/inwalk-door.ts';
import { aside, depth, pointAt, type Half } from '../ewperf/inwalk-way.ts';
import type { Exit, Plan } from '../plan.ts';
import { shutIn, walksOn, type Probe } from './walkin-cross-fit.ts';
import type { Drawn } from './walkin-shells-door.ts';
import { STEP, type Lane } from './walkin-shells-way.ts';

export const REACH = { side: 4.8, deep: 5.5, back: 3.5, up: 2.2, down: 1.6, square: 0.55 };
const LONGEST = 5;
const ROOM = BODY + 0.08;

export function pairs(out: Half, inn: Half) {
  const sq = out.nx * inn.nx + out.nz * inn.nz;
  if (sq < REACH.square) return false;
  const rise = inn.y - out.y, t = depth(inn, out.x, out.z), k = sq < 0.85 ? 0.6 : 1;
  return Math.abs(aside(inn, out.x, out.z)) <= REACH.side * k && t <= REACH.deep * k && t >= -REACH.back * k && rise <= REACH.up && rise >= -REACH.down;
}


export function innerDoor(plan: Plan, x: Exit, y: number): Half {
  const [ax, az] = x.door.at, [ix, iz] = x.door.n;
  const [wx, wz] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax - ix, az - iz), n = Math.hypot(ox - wx, oz - wz) || 1;
  return { x: wx, y, z: wz, nx: (ox - wx) / n, nz: (oz - wz) / n, reach: 1.2 };
}

function clearance(plan: Plan, x: Exit, shell: Shell) {
  const [ax, az] = x.door.at, [ix, iz] = x.door.n, props: Solid[] = [];
  for (const it of plan.items) {
    if (!it.solid || it.y > 1.7 || Math.hypot(it.x - ax, it.z - az) > 4.5 + Math.max(it.w, it.d)) continue;
    if (it.parts) { const c = Math.cos(it.yaw), s = Math.sin(it.yaw); for (const [px, pz, w, h, dd] of it.parts) if (it.y + h > 0.3) props.push(solid(it.x + px * c + pz * s, it.z - px * s + pz * c, w, dd, it.yaw)); }
    else props.push(solid(it.x, it.z, it.w, it.d, it.yaw));
  }
  const at = (r: number, o: number): XZ => [ax + ix * r + iz * o, az + iz * r - ix * o];
  const room = (r: number, o: number) => {
    const [px, pz] = at(r, o);
    let m = shell.room(px, pz, 1);
    for (const p of props) m = Math.min(m, gapTo(p, px, pz));
    return m;
  };
  const joined = (r: number, o: number) => { const k = plan.grid.idx(...at(r, o)); return k >= 0 && plan.cellRoom[k] >= 0 && !!plan.reach[k]; };
  return { room, joined };
}

export function landInside(plan: Plan, x: Exit, y: number, shell = new Shell(plan)): Lane | null {
  if (x.door.w < 0.8) return null;
  const C = clearance(plan, x, shell), h = innerDoor(plan, x, y);
  const wide = (r: number, o: number, most: number) => { let w = 0; while (w + 0.1 <= most + 1e-6 && C.room(r, o + w + 0.1) >= BODY + 0.03 && C.room(r, o - w - 0.1) >= BODY + 0.03 && C.joined(r, o + w + 0.1) && C.joined(r, o - w - 0.1)) w += 0.1; return w; };
  const make = (r: number, o: number): Lane => {
    const half = Math.max(0.1, Math.min(0.6, x.door.w / 2 - BODY - 0.05));
    return { h: { ...h, reach: r, ...(o && { lean: o }) }, reach: r, lean: o, half, wide: Math.max(0.05, wide(r, o, half)) };
  };
  const usual = innerHalf(plan, x, y, shell);
  if (usual) return make(usual.reach, usual.lean ?? 0);

  let best: { r: number; o: number } | null = null, low = Infinity;
  for (let r = 0.8; r <= 3; r += 0.2) for (let k = 0; k <= 14; k++) {
    const o = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2;
    if (Math.abs(o) > r + 0.2) continue;
    const cost = Math.abs(r - 1.3) + Math.abs(o) * 1.8;
    if (cost >= low || !C.joined(r, o) || C.room(r, o) < ROOM) continue;
    if (![[0.5, 0], [0, 0.5], [0, -0.5]].some(([dr, dO]) => C.room(r + dr, o + dO) >= BODY && C.joined(r + dr, o + dO))) continue;
    let from = r;
    while (from - 0.15 >= 0.6 && C.room(from - 0.15, (o * (from - 0.15)) / r) >= BODY) from -= 0.15;
    if (from > 2) continue;
    const total = cost + Math.max(0, from - 0.8) * 2;
    if (total < low) { low = total; best = { r, o }; }
  }
  return best && make(Math.round(best.r * 10) / 10, Math.round(best.o * 10) / 10);
}

export interface Body {
  floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null;
  free(x: number, y: number, z: number, mask?: number): boolean;
  clearLine?(a: V3, b: V3, mask?: number): boolean;
}
const FLOOR = GROUP.ground | GROUP.static, STILL = FLOOR | GROUP.prop;

export interface Street extends Probe {
  cast(o: V3, dx: number, dz: number, max: number): { d: number; own: boolean; facing: number } | null;
}

export function streetOf(body: Body, ph: Physics, tags: Set<string>, polys: Polygon[], frame: { at: V3; nx: number; nz: number }): Street {
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  const wall = (c: RAPIER.Collider) => { const k = ph.tagOf(c)?.kind; return k === 'building' || k === 'landmark'; };
  const shells = {
    within: (x: number, z: number) => polys.some((q) => inPolygon(q, x, z)),
    walled: (a: V3, e: V3) => {
      const dx = e.x - a.x, dz = e.z - a.z, n = Math.hypot(dx, dz) || 1;
      ray.origin = a; ray.dir = { x: dx / n, y: 0, z: dz / n };
      return !!ph.world.castRay(ray, n, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static), undefined, undefined, wall);
    },
  };
  return {
    ...(polys.length && { shutIn: (p: V3) => shutIn(frame, p, shells) }),
    walled: shells.walled,
    floor: (x, top, z, d) => body.floorAt(x, top, z, d, FLOOR)?.y,
    free: (x, y, z) => body.free(x, y, z, STILL),
    clear: (a, b) => body.clearLine?.(a, b, STILL) ?? true,
    cast(o, dx, dz, max) {
      const h = ph.raycast(o, { x: dx, y: 0, z: dz }, max, GROUP.static);
      if (!h) return null;
      const k = h.tag?.kind;
      return { d: h.dist, own: (!!h.tag?.id && tags.has(h.tag.id)) || k === 'building' || k === 'landmark' || k === 'storefront' || !h.tag, facing: Math.abs(h.normal.x * dx + h.normal.z * dz) };
    },
  };
}


const CLIMB = 0.45, DROP = 0.6;

function follow(S: Street, h: Half, lean: (r: number) => number, r0: number, y0: number, far: number) {
  const F: number[] = [];
  const n0 = Math.round(r0 / STEP);
  for (let i = 0; i <= n0; i++) F.push(y0);
  let y = y0, prev = pointAt(h, n0 * STEP, y0, lean(n0 * STEP));
  for (let i = n0 + 1; i * STEP <= far + 1e-6; i++) {
    const r = i * STEP, p = pointAt(h, r, y, lean(r)), f = S.floor(p.x, y + 1.2, p.z, 1.2 + DROP);
    if (f === undefined || f - y > CLIMB || y - f > DROP) break;
    if (!S.clear({ x: prev.x, y: y + 1, z: prev.z }, { x: p.x, y: f + 1, z: p.z })) break;
    y = f; F.push(f); prev = p;
  }
  return F;
}

export function landOutside(S: Street, d: Drawn, guess: number, width: number, inn?: Half): Lane | null {
  const h: Half = { x: d.x, y: guess, z: d.z, nx: d.nx, nz: d.nz, reach: 1.2 };
  const sure = d.y !== undefined, up = sure ? 0.7 : 1.6;
  let base: number | undefined;
  for (const r of [0.8, 1.2, 0.5, 1.8, 2.5]) {
    const p = pointAt(h, r), f = S.floor(p.x, guess + up, p.z, up + (sure ? 0.9 : 1.5));
    if (f !== undefined) { base = f; break; }
  }
  if (base === undefined) { if (!sure) return null; base = guess; }

  const FROM = sure ? 1.6 : 2.4, hits: number[] = [];
  let foreign = 0;
  for (const s of [0, -0.35, 0.35]) {
    const y = (sure ? Math.max(base, guess) : base) + 1.2;
    let from = FROM, c = S.cast(pointAt(h, from, y, s), -h.nx, -h.nz, from + 3);
    if (c && c.d < 0.05 && c.own) { from = 3; c = S.cast(pointAt(h, from, y, s), -h.nx, -h.nz, from + 3); }
    if (!c) continue;
    if (c.d < 0.05) { foreign++; continue; }
    if (!c.own && from - c.d > 0.3) { foreign++; continue; }
    hits.push(from - c.d);
  }
  if (foreign >= 2) return null;
  hits.sort((a, b) => a - b);
  let stop = hits.length ? hits[hits.length >> 1] : 0;
  const loose = d.source === 'record' || d.source === 'model';
  if (hits.length) {
    const shift = loose ? (stop > -2.5 && stop < 2 ? stop : 0) : stop > 0.6 || stop < -1 ? stop : 0;
    if (stop > 2) return null;
    h.x += h.nx * shift; h.z += h.nz * shift; stop -= shift;
  }
  const face = Math.max(0, stop);

  let sill: number | undefined, r0 = 0;
  for (const r of [0.5, 0.75, 1]) {
    const q = Math.ceil((face + r) / STEP - 1e-6) * STEP, p = pointAt(h, q), f = sure ? S.floor(p.x, guess + 0.8, p.z, 1.7) : S.floor(p.x, base + 1, p.z, 2.2);
    if (f !== undefined) { sill = f; r0 = q; break; }
  }
  if (sill === undefined) return null;
  h.y = sill;
  const frame = { at: { x: h.x, y: sill, z: h.z }, nx: h.nx, nz: h.nz };
  const half = Math.max(0.1, Math.min(0.6, width / 2 - BODY - 0.05));
  let start = face + 0.9;
  if (inn) {
    const wall = depth(inn, h.x, h.z), skew = Math.abs(aside(inn, h.x, h.z)), sq = Math.max(0.5, inn.nx * h.nx + inn.nz * h.nz);
    start = Math.max(start, (Math.max(0.8, Math.min(2, skew * 0.5)) - wall) / sq, Math.min(1.8, skew * 0.5 - Math.max(0, wall)));
    if (start > Math.max(LONGEST, face + 1)) return null;
  }
  const far = Math.max(3.5 + face, start + 2), most = Math.max(1.3, start * 0.6);
  const stand = (r: number, s: number, y: number) => {
    const p = pointAt(h, r, y, s);
    return (S.free(p.x, y, p.z) || S.free(p.x, y + 0.2, p.z)) && !S.shutIn?.(p) ? p : null;
  };

  let dead = 0;
  for (const sideways of [false, true]) for (const lean of [0, 0.4, -0.4, 0.8, -0.8]) {
    const span = Math.max(start, 1.2), bend = (r: number) => lean * Math.min(1, Math.max(0, r / span));
    const F = follow(S, h, bend, r0, sill, far);
    for (let i = Math.ceil(start / STEP - 1e-6); i < F.length; i++) {
      const r = i * STEP, y = F[i];
      if (Math.abs(y - sill) > most) break;
      const p = stand(r, bend(r), y);
      if (!p) continue;
      if (!walksOn(frame, S, p, sideways)) { if (++dead > (sideways ? 24 : 12)) break; i += 1; continue; }
      let k = i;
      const flat = (j: number) => j > 0 && j + 1 < F.length && Math.abs(F[j + 1] - F[j - 1]) < 0.08;
      if (!flat(i)) for (let j = i + 1; j <= i + 4 && j + 1 < F.length; j++) if (flat(j) && Math.abs(F[j] - sill) <= most && stand(j * STEP, bend(j * STEP), F[j])) { k = j; break; }
      const R = k * STEP, L = bend(R), Y = F[k];
      let w = 0;
      while (w + 0.15 <= half + 1e-6) {
        const ok = [1, -1].every((sg) => { const q = pointAt(h, R, Y, L + sg * (w + 0.15)), f = S.floor(q.x, Y + 0.5, q.z, 1); return f !== undefined && Math.abs(f - Y) < 0.3 && S.free(q.x, f, q.z); });
        if (!ok) break;
        w += 0.15;
      }
      return { h: { ...h, reach: R, ...(L && { lean: L }) }, reach: R, lean: L, half, wide: Math.max(0.05, w), floor: F.slice(0, k + 2) };
    }
    if (dead > 24) break;
  }
  return null;
}
