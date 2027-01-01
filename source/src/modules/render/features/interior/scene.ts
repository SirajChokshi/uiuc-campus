import * as THREE from 'three/webgpu';
import type { Building, XZ } from '../../../../core/data.ts';
import { inPolygon } from '../../../../core/geo.ts';
import { LECTURE_HALL, pooling, teaches } from '../roomlight/mood.ts';
import { RAPIER } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { FloorInfo, InteriorFloor, RoomDoor } from '../../../interiors/api.ts';
import type { Lamp, P2, Pane, Plan, Space } from './bake.ts';
import { dress, gather } from './lamps.ts';
import { strength } from '../roomslamps/beams.ts';
import { findGlows, modelLamps, pendant, slight, type Glow } from '../roomslamps/find.ts';
import { beams } from '../roomslamps/shade.ts';

const LOOK: Record<string, [number, number, number]> = {
  lobby: [0.6, 1.1, 0.35], corridor: [0.35, 1.05, 0.3], stairs: [0.25, 1.05, 0.15], classroom: [0.3, 1.08, 0.3], lecture: [0.5, 0.95, 0.15],
  lab: [0.1, 1.12, 0.1], computer_lab: [0.2, 1, 0.1], office: [0.4, 1, 0.2], open_office: [0.3, 1.08, 0.15], meeting: [0.5, 1, 0.25],
  library: [0.6, 1, 0.4], lounge: [0.7, 0.95, 0.4], dining: [0.6, 1.08, 0.4], kitchen_pro: [0.1, 1.12, 0.4], gym: [0.3, 1.12, 0.9],
  fitness: [0.2, 1.08, 0.1], locker: [0.25, 1, 0.1], dorm: [0.6, 1, 0.45], restroom: [0.2, 1.05, 0.1], bathroom: [0.5, 1, 0.3],
  shop: [0.55, 1.12, 0.8], cafe: [0.85, 0.95, 0.9], restaurant: [0.85, 0.9, 0.9], bar: [0.95, 0.7, 0.85], bank: [0.4, 1.1, 0.2],
  clinic: [0.25, 1.1, 0.15], salon: [0.5, 1.12, 0.2], living: [0.75, 0.95, 0.85], bedroom: [0.75, 0.95, 0.5], kitchen: [0.6, 1, 0.4],
  hall: [0.7, 0.95, 0.85], laundry: [0.3, 1, 0.2], worship: [0.9, 0.95, 0.9], gallery: [0.45, 1.1, 0.8], theater: [0.9, 0.7, 0.6],
  studio: [0.35, 1.12, 0.15], storage: [0.3, 0.92, 0.15], workshop: [0.2, 1, 0.15], garage: [0.25, 0.92, 0.1], concourse: [0.35, 1.05, 0.15],
  mechanical: [0.2, 0.92, 0.1], elevator: [0.35, 1, 0.2], apartment: [0.75, 0.95, 0.85], dining_room: [0.75, 0.95, 0.9], ballroom: [0.8, 1, 0.6],
  game_room: [0.7, 0.95, 0.1], music: [0.6, 1, 0.9], mailroom: [0.35, 1, 0.3], stands: [0.4, 1, 0.15], counter: [0.5, 1.1, 0.3],
};

export interface Frame { ox: number; oz: number; c: number; s: number }

const attr = (m: THREE.Object3D | undefined, name: string) => ((m as THREE.Mesh | undefined)?.geometry?.attributes[name] as THREE.BufferAttribute | undefined)?.array;

export function describe(ctx: Ctx, b: Building, floor: FloorInfo, layout: InteriorFloor | undefined, group: THREE.Object3D) {
  const angle = group.rotation.y;
  const f: Frame = { ox: group.position.x, oz: group.position.z, c: Math.cos(angle), s: Math.sin(angle) };
  const toLocal = ([x, z]: XZ): P2 => { const dx = x - f.ox, dz = z - f.oz; return [dx * f.c - dz * f.s, dx * f.s + dz * f.c]; };
  const toWorld = (x: number, z: number): P2 => [f.ox + x * f.c + z * f.s, f.oz - x * f.s + z * f.c];
  const dir = (yaw: number): P2 => { const a = yaw - angle; return [-Math.sin(a), -Math.cos(a)]; };

  const infos = floor.rooms.filter((r) => r.room?.polygon?.[0]?.length > 2);
  const ids = new Map(infos.map((r, i) => [r.room.id, i]));
  const whole = ctx.services.interiors?.inside?.interior as { kind?: string; finishes?: Record<string, { floor?: string; ceiling?: string }> } | null | undefined, finishes = whole?.finishes ?? {};
  const plan: Plan = { rooms: [], panes: [], lamps: [], gaps: [], blocks: [] };
  const halls = new Set<number>();
  const boxes = infos.map((r) => {
    const poly = r.room.polygon.map((ring) => ring.map(toLocal)), hall = teaches(whole?.kind ?? b.kind, r.kind, r.room.kind, r.room.space?.light), [warm, level, tone] = hall ? LECTURE_HALL : LOOK[r.kind] ?? [0.45, 1, 0.35];
    const fin = (r.room.finish && finishes[r.room.finish]) || {}, fl = (r.room.floorMaterial || fin.floor || '').toLowerCase(), cl = (r.room.ceilingMaterial || fin.ceiling || '').toLowerCase();
    const S: Space = { poly, area: Math.max(1, r.area || 1), h: Math.max(2, r.height || floor.height || 3), level: r.room.kind === 'stage' ? 0.9 : level, warm, tone, skylit: /sky|glass|open_to/.test(cl), neutral: r.kind === 'reserved', pool: pooling(hall ? 'lecture' : r.kind, warm) };
    if (/wood|plank|parquet|oak|maple|laminate/.test(fl)) S.tone = 0.9; else if (/carpet|concrete|terrazzo|marble|granite|rubber/.test(fl)) S.tone = 0.2;
    if (beams.on) S.beam = strength(hall ? 'lecture' : r.kind, warm);
    if (hall) halls.add(plan.rooms.length);
    plan.rooms.push(S);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of poly[0]) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    return { x0, z0, x1, z1 };
  });
  const order = infos.map((_, i) => i).sort((a, b) => plan.rooms[a].area - plan.rooms[b].area);
  const find = (x: number, z: number) => {
    for (const i of order) { const q = boxes[i]; if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && inPolygon(plan.rooms[i].poly, x, z)) return i; }
    return -1;
  };

  const shell = group.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true);
  type Rect = { x: number; z: number; w: number; y0: number; y1: number; used: boolean };
  const dressed = dress(plan.rooms, infos);
  const glass: Rect[] = [], glows: Glow[] = [];
  if (beams.on) plan.beams = true;
  for (const m of shell) {
    const P = attr(m, 'position');
    if (!P || m.geometry.attributes.position.itemSize !== 3) continue;
    if (m.name === 'glass') {
      for (let i = 0; i + 11 < P.length; i += 12) glass.push({ x: (P[i] + P[i + 6]) / 2, z: (P[i + 2] + P[i + 8]) / 2, w: Math.hypot(P[i + 3] - P[i], P[i + 5] - P[i + 2]), y0: Math.min(P[i + 1], P[i + 7]), y1: Math.max(P[i + 1], P[i + 7]), used: false });
      continue;
    }
    const C = attr(m, 'color'), Nn = attr(m, 'normal');
    if (m.name === 'glow' && beams.on) { for (const g of findGlows(P, C, m.geometry.index?.array)) glows.push(g); continue; }
    if (m.name === 'glow') {
      let g: (typeof glows)[0] | null = null;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        if (!g || x < g.x0 - 0.7 || x > g.x1 + 0.7 || z < g.z0 - 0.7 || z > g.z1 + 0.7) glows.push((g = { x0: x, x1: x, z0: z, z1: z, y, col: C ? C[i + 2] / Math.max(C[i], 1e-3) : 0.8 }));
        else { g.x0 = Math.min(g.x0, x); g.x1 = Math.max(g.x1, x); g.z0 = Math.min(g.z0, z); g.z1 = Math.max(g.z1, z); g.y = Math.min(g.y, y); }
      }
      continue;
    }
    const I = m.geometry.index?.array;
    if (!C || !Nn || !I) continue;
    const tint = m.material as THREE.MeshStandardMaterial, mc = m.name.endsWith(':tint') || !m.name.startsWith('lib:') ? null : tint.color;
    const sky = m.name === 'sky', woody = /wood|plank|parquet|oak|maple|court/.test(m.name);
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * 3, c = I[t + 1] * 3, d = I[t + 2] * 3;
      if (sky) { const i = find((P[a] + P[c] + P[d]) / 3, (P[a + 2] + P[c + 2] + P[d + 2]) / 3); if (i >= 0) plan.rooms[i].skylit = true; continue; }
      if (Nn[a + 1] < 0.99 || Math.abs(P[a + 1]) > 0.002 || Math.abs((P[c] - P[a]) * (P[d + 2] - P[a + 2]) - (P[d] - P[a]) * (P[c + 2] - P[a + 2])) < 0.5) continue;
      const i = find((P[a] + P[c] + P[d]) / 3, (P[a + 2] + P[c + 2] + P[d + 2]) / 3);
      if (i < 0) continue;
      const r = C[a] * (mc?.r ?? 1), bl = C[a + 2] * (mc?.b ?? 1);
      plan.rooms[i].tone = Math.max(woody ? 0.7 : 0, Math.min(1, ((r - bl) / Math.max(r, 0.02)) * 1.5));
      if (halls.has(i)) plan.rooms[i].tone = LECTURE_HALL[2];
    }
  }
  const take = (x: number, z: number, reach: number) => {
    let hit: Rect | null = null, bd = reach;
    for (const g of glass) { const d = Math.hypot(g.x - x, g.z - z); if (!g.used && d < bd) { bd = d; hit = g; } }
    if (hit) hit.used = true;
    return hit;
  };

  const under = !!layout?.basement;
  const pane = (o: RoomDoor, i: number, exit: boolean) => {
    if (under || plan.rooms[i].neutral) return;
    const [x, z] = toLocal(o.at), [nx, nz] = dir(o.yaw), S = plan.rooms[i];
    let y0 = 0.25, y1 = (o.height || 2.4) - 0.15, w = exit ? o.width - 0.3 : o.width;
    if (!exit) {
      const g = take(x, z, 0.6);
      y0 = g ? g.y0 : infos[i].kind === 'gym' ? Math.max(2.5, floor.height - 3) : Math.min(0.85, Math.max(0.3, S.h - 0.35 - (o.height || 1.5)));
      y1 = g ? g.y1 : y0 + (o.height || 1.5);
      if (g) w = g.w;
    }
    let sky = 1;
    for (const d of [6, 14, 26]) {
      const [wx, wz] = toWorld(x - nx * d, z - nz * d), o2 = ctx.geo.buildingAt(wx, wz);
      if (other(o2, b) && o2.baseY + o2.height > floor.floorY + y1 + d * 0.5) { sky = 0.55 + d / 80; break; }
    }
    const p: Pane = { x, z, nx, nz, w, y0, y1: Math.max(y0 + 0.3, y1), room: i, sky: exit ? sky * 0.8 : sky, sun: 1, plain: exit };
    plan.panes.push(p);
  };
  infos.forEach((r, i) => {
    for (const o of r.windows ?? []) pane(o, i, false);
    for (const it of r.furniture ?? []) {
      const sz = it.size;
      if (!sz || !it.at || sz[1] < 0.4 || sz[1] > 1.3 || sz[0] > 0.9 || !/chair|stool|seat/i.test(it.kind)) continue;
      const [x, z] = toLocal(it.at), a = (it.yaw ?? 0) - angle;
      plan.blocks.push({ x, z, c: Math.cos(a), s: Math.sin(a), hw: sz[0] * 0.35, hd: sz[2] * 0.35, h: 0.5, solid: 0.4 });
    }
    for (const o of r.doors ?? []) {
      const [x, z] = toLocal(o.at), [nx, nz] = dir(o.yaw), to = o.to === null ? -1 : ids.get(o.to) ?? -1;
      if (o.kind === 'exit') pane(o, i, true);
      else if (to >= 0 && to !== i && (i < to || !infos[to].doors?.length)) plan.gaps.push({ x, z, nx, nz, w: o.width || 1, h: o.height || 2.1, a: i, b: to, open: o.kind === 'open' });
    }
  });

  const block = (t: { x: number; y: number; z: number }, e: { x: number; y: number; z: number }, turn: number) => {
    const top = t.y + e.y - floor.floorY;
    if (t.y - e.y - floor.floorY > 0.5 || top < 0.3 || top > 8) return;
    const [x, z] = toLocal([t.x, t.z]), a = turn - angle;
    const airy = top < 1.15 && Math.min(e.x, e.z) > 0.25 && Math.max(e.x, e.z) > 0.45;
    plan.blocks.push({ x, z, c: Math.cos(a), s: Math.sin(a), hw: e.x * 0.92, hd: e.z * 0.92, h: Math.min(top, 2.6), solid: airy ? 0.6 : 0.95 });
  };
  ctx.physics?.world.forEachCollider((c) => {
    const tag = ctx.physics.tagOf(c);
    if (tag?.kind !== 'interior_prop') return;
    if (c.shapeType() !== RAPIER.ShapeType.Cuboid) return;
    const q = c.rotation();
    block(c.translation(), c.halfExtents()!, 2 * Math.atan2(q.y, q.w));
  });

  const lit = new Set<number>();
  gather(plan, infos, floor.survey?.ways, toLocal);
  for (const g of glows) {
    const x = (g.x0 + g.x1) / 2, z = (g.z0 + g.z1) / 2, i = find(x, z);
    if (i < 0) continue;
    const S = plan.rooms[i], hw = (g.x1 - g.x0) / 2, hd = (g.z1 - g.z0) / 2;
    if (g.y < 2.3 && g.y < S.h - 1 && !pendant(g)) continue;
    if (g.y < 1.8 || (beams.on ? slight(g) : Math.max(hw, hd) < 0.08) || (Math.max(hw, hd) < 0.13 && g.y < 3.4 && S.h > 4.5) || S.skylit || hw + hd > 6) continue;
    plan.lamps.push({ x, z, y: Math.min(g.y, S.h), hw: Math.max(hw, 0.12), hd: Math.max(hd, 0.12), room: i, ...(g.round && { round: true }) });
    if (!lit.has(i) && !halls.has(i) && !dressed.has(i) && g.col > 0.3 && g.col < 1) S.warm = (S.warm + Math.min(1, Math.max(0, (0.86 - g.col) / 0.3))) / 2;
    lit.add(i);
  }
  if (beams.on) {
    const drawn = plan.rooms.map((): Lamp[] => []);
    for (const f of plan.lamps) drawn[f.room].push(f);
    infos.forEach((r, i) => {
      for (const f of modelLamps(r.furniture, plan.rooms[i], i, drawn[i], toLocal, angle)) {
        if (find(f.x, f.z) !== i) continue;
        plan.lamps.push(f); lit.add(i);
      }
    });
  }
  infos.forEach((r, i) => {
    const q = boxes[i], S = plan.rooms[i];
    if (lit.has(i) || S.neutral || S.skylit) return;
    const step = Math.max(3.5, S.h * 0.9, Math.sqrt(S.area / 80)), nx = Math.max(1, Math.round((q.x1 - q.x0) / step)), nz = Math.max(1, Math.round((q.z1 - q.z0) / step));
    let any = false;
    for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) {
      const x = q.x0 + ((a + 0.5) / nx) * (q.x1 - q.x0), z = q.z0 + ((c + 0.5) / nz) * (q.z1 - q.z0);
      if (find(x, z) === i) { plan.lamps.push({ x, z, y: S.h - 0.1, hw: 0.3, hd: 0.3, room: i, unseen: true }); any = true; }
    }
    if (!any) { const [x, z] = r.box?.center ? toLocal(r.box.center) : [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2]; plan.lamps.push({ x, z, y: S.h - 0.1, hw: 0.3, hd: 0.3, room: i, unseen: true }); }
  });
  return { frame: f, plan, toWorld };
}

const other = (o: Building | undefined, b: Building): o is Building => !!o && o.id !== b.id && o.kind !== 'canopy';

export function exposePanes(ctx: Ctx, b: Building, y: number, panes: Pane[], toWorld: (x: number, z: number) => P2, sun: THREE.Vector3) {
  for (const p of panes) {
    const [wx, wz] = toWorld(p.x - p.nx * 0.5, p.z - p.nz * 0.5), [ax, az] = toWorld(p.x + p.nx, p.z + p.nz), [bx, bz] = toWorld(p.x, p.z);
    if (-((ax - bx) * sun.x + (az - bz) * sun.z) < 0.1) continue;
    let vis = 1;
    for (let d = 3; d < 120 * (1 - sun.y); d *= 1.5) {
      const o = ctx.geo.buildingAt(wx + sun.x * d, wz + sun.z * d), h = y + (p.y0 + p.y1) / 2 + sun.y * d;
      if (other(o, b) && o.baseY + o.height > h) { vis = 0; break; }
    }
    p.sun = vis;
  }
}
