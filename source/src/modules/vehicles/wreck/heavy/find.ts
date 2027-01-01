
import { pace, type Steps } from '../../dooranim/steps.ts';
import { areaOf, shellsOf, standOut } from '../../drive-hitches/shells.ts';
import type { P3 } from '../../mesh.ts';
import type { Model, Part } from '../../model.ts';
import { bufOf, idxOf, S } from '../debris/cut.ts';
import { BUMPER_F, BUMPER_R, COUNT, MIRROR_L, MIRROR_R, RACK, type DoorBox } from './code.ts';
import { copy, empty, join, mid, size, touch, within, type Box, type Island } from './islands.ts';

export interface Found extends Box {
  shells: Island[];
  pivot: P3;
  leaf: number;
}
export interface Survey { found: (Found | null)[]; door: DoorBox | null }

const outer = (b: Box, side: number) => (side > 0 ? b.hi[0] : -b.lo[0]);
const inner = (b: Box, side: number) => (side > 0 ? b.lo[0] : -b.hi[0]);

function each(parts: Part[], shells: Island[], fn: (x: number, y: number, z: number) => void) {
  for (const s of shells) {
    const g = parts[s.part].geo, b = bufOf(g), I = idxOf(g);
    for (const t of s.tris) for (let v = 0; v < 3; v++) { const o = I[t + v] * S; fn(b[o], b[o + 1], b[o + 2]); }
  }
}
function take(shells: Island[], pivot: P3): Found {
  const box = empty();
  for (const s of shells) { s.taken = true; join(box, s); }
  return { ...box, shells, pivot, leaf: shells[0].leaf };
}

function cabWall(all: Island[], parts: Part[], m: Model) {
  const [, sy, sz] = m.seat;
  let wall = 0;
  for (const s of all) {
    if (!s.glass || s.hi[0] < 0.6 || size(s, 0) > 0.35 || size(s, 2) < 0.3) continue;
    if (s.lo[2] < sz + 0.3 && s.hi[2] > sz - 1.2 && s.hi[1] > sy + 0.3) wall = Math.max(wall, s.hi[0]);
  }
  if (wall) return wall;
  const y = sy + 0.5, z = sz + 0.1;
  for (const s of all) {
    if (s.lo[1] > y || s.hi[1] < y || s.lo[2] > z || s.hi[2] < z || s.hi[0] < 0.6) continue;
    const g = parts[s.part].geo, b = bufOf(g), I = idxOf(g);
    for (const t of s.tris) {
      const A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
      const az = b[A + 2], ay = b[A + 1], bz = b[B + 2] - az, by = b[B + 1] - ay, cz = b[C + 2] - az, cy = b[C + 1] - ay;
      const det = bz * cy - cz * by;
      if (Math.abs(det) < 1e-9) continue;
      const u = ((z - az) * cy - cz * (y - ay)) / det, v = (bz * (y - ay) - (z - az) * by) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      wall = Math.max(wall, b[A] + u * (b[B] - b[A]) + v * (b[C] - b[A]));
    }
  }
  return wall || m.spec.w / 2;
}

function mirror(all: Island[], parts: Part[], m: Model, wall: number, side: number, doors: boolean): Found | null {
  const [, sy, sz] = m.seat;
  const near = all.filter((s) => !s.glass && !s.taken && (doors || s.leaf < 0) && inner(s, side) > wall - 0.45
    && s.lo[1] > sy - 0.1 && s.hi[1] < sy + 2.1 && s.lo[2] > sz - 2.2 && s.hi[2] < sz + 0.5
    && size(s, 0) < 0.7 && size(s, 1) < 1.3 && size(s, 2) < 1.0);
  let head: Island | null = null, best = 0;
  for (const s of near) {
    const out = outer(s, side), h = size(s, 1), y = mid(s, 1);
    if (s.lamp || out < wall + 0.12 || inner(s, side) < wall - 0.12 || h < 0.14 || h > 0.9 || y < sy + 0.15 || y > sy + 1.5 || size(s, 0) + size(s, 2) < 0.12) continue;
    const score = out - wall + Math.min(areaOf(parts, s), 0.3) * 0.5;
    if (score > best) { best = score; head = s; }
  }
  if (!head) return null;
  const got = [head], box = copy(head), seen = new Set(got);
  for (let grew = true; grew;) {
    grew = false;
    for (const s of near) {
      if (seen.has(s) || s.leaf !== head.leaf || !got.some((o) => touch(o, s, 0.07))) continue;
      if (outer(s, side) < wall + 0.04 || (inner(s, side) < wall && size(s, 0) < 0.08)) continue;
      const next = join(copy(box), s);
      if (size(next, 1) > 1.4 || size(next, 2) > 1.1) continue;
      seen.add(s); got.push(s); join(box, s); grew = true;
    }
  }
  const root = inner(box, side);
  let top = -9, y = 0, z = 0, n = 0;
  each(parts, got, (px, py) => { if (px * side < root + 0.06 && py > top) top = py; });
  each(parts, got, (px, py, pz) => { if (px * side < root + 0.06 && py > top - 0.12) { y += py; z += pz; n++; } });
  return take(got, [side * root, y / n, z / n]);
}

function bumper(all: Island[], m: Model, end: number, bus: boolean): Found | null {
  const axles = m.spec.axles, r = m.wheelR || m.spec.r || 0.45;
  const axle = end < 0 ? Math.min(...axles) : Math.max(...axles);
  const face = (b: Box) => (end > 0 ? b.hi[2] : -b.lo[2]), back = (b: Box) => (end > 0 ? b.lo[2] : -b.hi[2]);
  const limit = axle * end + r * 0.6;
  let lead = -Infinity;
  for (const s of all) if (!s.glass && s.lo[1] < 1.0 && s.hi[1] > 0.3 && size(s, 0) > 1.2) lead = Math.max(lead, face(s));
  let core: Island | null = null, best = 0;
  for (const s of all) {
    const w = size(s, 0), h = size(s, 1), d = size(s, 2);
    if (s.glass || s.lamp || s.taken || s.leaf >= 0 || w < 1.5 || h < 0.075 || h > 0.5 || d < 0.06 || d > 0.8) continue;
    if (s.lo[1] > 0.7 || s.hi[1] > 1.0 || Math.abs(mid(s, 0)) > 0.12 || back(s) < limit || face(s) < lead - 0.45) continue;
    const score = w * Math.min(h, 0.3) - s.lo[1] * 0.8 + (face(s) - lead) * 0.5;
    if (!core || score > best) { best = score; core = s; }
  }
  if (!core) return null;
  const c = core;
  if (end > 0 && !all.some((s) => s !== c && !s.glass && size(s, 0) > 1.5 && size(s, 2) > 1 && s.hi[2] > c.lo[2] - 0.3)) return null;
  const box = copy(core), got = [core];
  for (const s of all) {
    if (s === core || s.glass || s.taken || s.leaf >= 0 || Math.abs(size(s, 0) - size(core, 0)) > 0.08) continue;
    if (Math.abs(face(s) - face(core)) > 0.04 || Math.abs(back(s) - back(core)) > 0.06 || !touch(s, box, 0.02)) continue;
    const next = join(copy(box), s);
    if (size(next, 1) <= 0.5) { got.push(s); join(box, s); }
  }
  if (!bus && all.some((s) => !s.glass && !s.lamp && !got.includes(s) && size(s, 0) > 0.9 && size(s, 2) < 0.4 && s.lo[1] < box.hi[1] - 0.03 && s.hi[1] > box.hi[1] + 0.35 && face(s) > face(box) - 0.1)) return null;
  const room = copy(box);
  room.lo[1] -= 0.04; room.hi[1] += 0.04;
  if (end < 0) room.lo[2] -= bus ? 0.04 : 0.08; else room.hi[2] += 0.04;
  for (const s of all) {
    if (s.glass || s.taken || s.leaf >= 0 || got.includes(s)) continue;
    if ((within(s, room, 0.02) || ((!bus || Math.abs(mid(s, 0)) > 0.1) && face(s) > face(box) && back(s) > face(box) - 0.03 && face(s) < face(box) + 0.08 && s.lo[1] > box.lo[1] && s.hi[1] < box.hi[1] && size(s, 1) < 0.06 && s.hi[0] < box.hi[0] && s.lo[0] > box.lo[0])) && (mid(s, 1) < box.hi[1] || size(s, 1) < 0.05)) got.push(s);
    else if (Math.abs(s.lo[1] - box.hi[1]) < 0.03 && s.hi[1] < box.hi[1] + 0.2 && back(s) > back(box) + 0.05 && face(s) < face(box) + 0.02 && s.lo[0] > box.lo[0] && s.hi[0] < box.hi[0]) got.push(s);
    else if (!bus && back(s) > face(box) - 0.12 && face(s) > face(box) + 0.03 && s.lo[1] > box.lo[1] - 0.12 && s.hi[1] < box.hi[1] + 0.1 && size(s, 2) < 0.5 && s.lo[0] > box.lo[0] && s.hi[0] < box.hi[0] && !s.lamp) got.push(s);
  }
  for (const s of all) if (!s.glass && !s.taken && s.leaf < 0 && !got.includes(s) && got.some((o) => o !== core && o.lo[1] > box.hi[1] - 0.03 && within(s, o, 0.02))) got.push(s);
  return take(got, [0, box.hi[1] - 0.03, mid(box, 2)]);
}

function rack(all: Island[], b: Found): Found | null {
  const front = b.lo[2];
  const near = all.filter((s) => !s.glass && !s.lamp && !s.taken && s.leaf < 0 && s.hi[2] < front + 0.04 && s.lo[2] > front - 0.45
    && Math.abs(s.lo[0]) < 1.0 && Math.abs(s.hi[0]) < 1.0 && s.lo[1] > b.lo[1] - 0.05 && s.hi[1] < b.hi[1] + 0.9);
  const rails = near.filter((s) => size(s, 0) > 1.2 && size(s, 1) < 0.16 && size(s, 2) < 0.12 && Math.abs(mid(s, 0)) < 0.1);
  if (rails.length < 2) return null;
  const box = empty();
  for (const s of rails) join(box, s);
  if (size(box, 1) < 0.3) return null;
  const got = near.filter((s) => s.lo[0] > box.lo[0] - 0.05 && s.hi[0] < box.hi[0] + 0.05 && s.hi[1] < box.hi[1] + 0.12);
  for (const s of got) join(box, s);
  return take(got, [0, Math.max(box.lo[1], mid(b, 1)), box.hi[2]]);
}

export function* survey(m: Model, parts: Part[], bus: boolean): Steps<Survey> {
  const all = yield* shellsOf(parts), found: (Found | null)[] = new Array(COUNT).fill(null);
  const wall = cabWall(all, parts, m);
  yield;
  const doors = !m.doorTime;
  found[MIRROR_L] = mirror(all, parts, m, wall, -1, doors);
  yield;
  found[MIRROR_R] = mirror(all, parts, m, wall, 1, doors);
  yield;
  let door: DoorBox | null = null;
  const on = [found[MIRROR_L], found[MIRROR_R]].filter((f): f is Found => !!f && f.leaf >= 0);
  if (on.length) {
    const d: DoorBox = { x: 9, y: 0, z: 0, y0: 9, y1: -9, z0: 99, z1: -99 };
    let tip = 9;
    for (const f of on) {
      const side = Math.sign(f.pivot[0]);
      tip = Math.min(tip, outer(f, side));
      d.x = Math.min(d.x, Math.abs(f.pivot[0]) - 0.01); d.y += f.pivot[1] / on.length;
      d.y0 = Math.min(d.y0, f.lo[1] - 0.02); d.y1 = Math.max(d.y1, f.hi[1] + 0.04);
      d.z0 = Math.min(d.z0, f.lo[2] - 0.02); d.z1 = Math.max(d.z1, f.hi[2] + 0.04);
    }
    let done = 0;
    for (const s of all) {
      if (s.leaf < 0 || s.taken || Math.max(s.hi[0], -s.lo[0]) < d.x - 0.02 || s.hi[1] < d.y0 || s.lo[1] > d.y1 || s.hi[2] < d.z0 || s.lo[2] > d.z1) continue;
      d.x = standOut(parts, s, d, d.x);
      if ((done += s.tris.length) > pace(8000)) { done = 0; yield; }
    }
    d.z = (d.z0 + d.z1) / 2;
    if (tip - d.x > 0.12 && d.z0 > -10 && d.y1 - d.y0 < 1.2 && d.z1 - d.z0 < 1.2) { door = d; for (const f of on) f.pivot = [Math.sign(f.pivot[0]) * d.x, d.y, d.z]; }
    else for (const i of [MIRROR_L, MIRROR_R]) if (found[i] && found[i]!.leaf >= 0) found[i] = null;
  }
  yield;
  const front = (found[BUMPER_F] = bumper(all, m, -1, bus));
  yield;
  found[BUMPER_R] = bumper(all, m, 1, bus);
  if (front && bus) found[RACK] = rack(all, front);
  return { found, door };
}
