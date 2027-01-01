import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import type { Direction, Directory, Mark, Mount, Wayfinding } from '../gen/wayfinding.ts';
import { segDist } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Mesher } from '../mesher.ts';
import { HALF, type Plan } from '../plan.ts';

export interface Body { at: XZ; n: XZ; y: number; w: number; h: number; air: boolean; thick: number }

const APART = 0.8, OFF_WALL = 0.12, RIM = 0.03;
const IN_LINE = 2.5;
const VIEW = 3.5;

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const add = (a: XZ, d: XZ, k: number): XZ => [a[0] + d[0] * k, a[1] + d[1] * k];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const across = (n: XZ): XZ => [-n[1], n[0]];
const isAir = (m: Mount & { blade?: boolean }) => m.ceil !== undefined || !!m.blade;

export function bodyOf(m: Mount & { blade?: boolean; kind?: string }): Body {
  const air = isAir(m);
  return { at: m.at, n: m.n, y: m.y, w: m.w, h: m.h, air, thick: air ? 0.08 : m.kind === 'exit' ? 0.11 : 0.07 };
}

interface Foot { c: XZ; u: XZ; hu: number; hd: number }
function meet(A: Foot, B: Foot) {
  const v: XZ = [B.c[0] - A.c[0], B.c[1] - A.c[1]];
  const reach = (F: Foot, k: XZ) => Math.abs(dot(F.u, k)) * F.hu + Math.abs(dot(across(F.u), k)) * F.hd;
  return [A.u, across(A.u), B.u, across(B.u)].every((k) => Math.abs(dot(v, k)) < reach(A, k) + reach(B, k));
}
const foot = (b: Body, side = 0, deep = side): Foot => ({ c: b.air ? b.at : add(b.at, b.n, b.thick / 2), u: across(b.n), hu: b.w / 2 + RIM + side, hd: b.thick / 2 + deep });
const footOf = (it: Item): Foot => ({ c: [it.x, it.z], u: [Math.cos(it.yaw), -Math.sin(it.yaw)], hu: it.w / 2, hd: it.d / 2 });

export function crowds(a: Body, b: Body) {
  if (Math.abs(a.at[0] - b.at[0]) + Math.abs(a.at[1] - b.at[1]) > a.w + b.w + 4) return false;
  const lift = a.air || b.air ? 0.1 : 0;
  if (a.y > b.y + b.h + lift || b.y > a.y + a.h + lift) return false;
  if (a.air && b.air) {
    if (meet(foot(a, APART), foot(b))) return true;
    return a.w > 1 && b.w > 1 && Math.abs(dot(a.n, b.n)) > 0.8 && meet(foot(a, -0.3, IN_LINE), foot(b));
  }
  if (a.air || b.air) return meet(foot(a, OFF_WALL), foot(b));
  if (dot(a.n, b.n) < -0.5) return false;
  return a.y < b.y + b.h - 0.005 && b.y < a.y + a.h - 0.005 && meet(foot(a, -RIM - 0.005, 0.02), foot(b, -RIM - 0.005));
}

function shellSigns(M: Mesher | undefined): Body[] {
  const S = M?.bufs.get('sign'), out: Body[] = [];
  if (!S) return out;
  const P = S.pos;
  for (let i = 0; i + 11 < P.length; i += 12) {
    const nx = S.nor[i], nz = S.nor[i + 2], w = Math.hypot(P[i + 3] - P[i], P[i + 5] - P[i + 2]), h = P[i + 7] - P[i + 1];
    if (Math.abs(S.nor[i + 1]) > 0.1 || w < 0.2 || h < 0.1 || Math.abs(P[i + 4] - P[i + 1]) > 0.01) continue;
    out.push({ at: [(P[i] + P[i + 6]) / 2 - nx * 0.05, (P[i + 2] + P[i + 8]) / 2 - nz * 0.05], n: [nx, nz], y: P[i + 1], w, h, air: false, thick: 0.05 });
  }
  return out;
}

const rank = (m: Mark) => (m.kind === 'exit' ? 6 : m.frame ? 5 : !isAir(m) ? 4 : !m.blade ? (m.kind === 'room' ? 1 : 3) : m.kind === 'room' ? 0 : 2);

export function spaceSigns(wf: Wayfinding | null, M?: Mesher): Wayfinding | null {
  if (!wf) return wf;
  const { plan, net } = wf, held = shellSigns(M), kept = new Set<Mount>();
  const tall = plan.items.filter((it) => it.y + it.h > 1.9 && it.h > 0.1);
  const free = (m: Mount, view = 0) => {
    const b = bodyOf(m);
    return !held.some((o) => crowds(b, o) || (view > 0 && o.air && meet(foot(b, 0.5, view), foot(o)) && m.y < o.y + o.h && o.y < m.y + m.h));
  };
  const keep = (m: Mount) => { kept.add(m); held.push(bodyOf(m)); };

  const twin = (a: Mark, b: Mark) => a.room === b.room && a.kind === b.kind && a.title === b.title && a.sub === b.sub && !!a.blade === !!b.blade && dist(a.at, b.at) < 0.5 && a.y < b.y + b.h && b.y < a.y + a.h;
  const order = wf.marks.map((m, i) => ({ m, i })).sort((a, b) => rank(b.m) - rank(a.m) || b.m.w * b.m.h - a.m.w * a.m.h || a.i - b.i).map((q) => q.m);
  const marks = order.filter((m, i) => !order.slice(0, i).some((o) => twin(o, m)));
  const moved = new Map<Mount, Mount>();
  const place = (m: Mark) => {
    if (free(m)) { keep(m); return; }
    if (rank(m) >= 5 && !held.some((o) => cuts(bodyOf(m), o))) { keep(m); return; }
    if (m.kind === 'exit') keep(m);
  };
  for (const m of marks) if (rank(m) >= 3) place(m);

  const hall = (p: XZ) => { const r = plan.rooms[plan.roomAt(p[0], p[1])]; return r && isCirculation(r.kind) && !r.src.unit ? r : undefined; };
  const fits = (was: Mount, m: Mount, view: number) => {
    const r = hall(m.at);
    if (!r || r.h < m.ceil! - 0.01 || !free(m, view)) return false;
    const u = across(m.n), a = add(m.at, u, -m.w / 2 - 0.1), b = add(m.at, u, m.w / 2 + 0.1);
    if ([a, b].some((p) => (hall(p)?.h ?? 0) < m.y + m.h + 0.08)) return false;
    if (!net.sees(was.at, m.at) || net.view(m.at, m.n, 6) < 2.5) return false;
    if (crossesWall(plan, a, b, m.y + m.h)) return false;
    const F = foot(bodyOf(m), 0.15);
    return !tall.some((it) => it.y < m.y + m.h && it.y + it.h > m.y && dist([it.x, it.z], m.at) < m.w + Math.max(it.w, it.d) && meet(F, footOf(it)));
  };
  const shift = <T extends Mount>(m: T, ok: (q: T) => boolean): T | null => {
    for (const view of [VIEW, 1.2, 0]) { const q = seek(m, ok, view); if (q) return q; }
    return null;
  };
  const seek = <T extends Mount>(m: T, ok: (q: T) => boolean, view: number): T | null => {
    const u = across(m.n);
    for (const k of [1, 0.75, 0.6]) for (const o of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4, 3, -3, 3.6, -3.6]) for (const s of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
      const q = { ...m, at: add(add(m.at, m.n, o), u, s), w: Math.max(Math.min(m.w, 1.3), m.w * k) };
      if ((!o && !s && q.w === m.w) || !ok(q) || !fits(m, q, view)) continue;
      q.room = plan.roomAt(q.at[0], q.at[1]);
      return q;
    }
    return null;
  };

  const dir = wf.directory;
  if (dir && dir.ceil !== undefined && !free(dir)) {
    const q = shift<Directory>(dir, () => true);
    wf.directory = q;
    if (q) keep(q);
  } else if (dir) keep(dir);

  const boards: Direction[] = [];
  for (const d of wf.directions) {
    if (d.ceil === undefined || free(d)) { boards.push(d); keep(d); continue; }
    const u = across(d.n), trimmed = [0.2, 0.4, 0.6, 0.8].flatMap((cut) => [-1, 1].map((g) => ({ ...d, w: d.w - cut, at: add(d.at, u, (g * cut) / 2) })))
      .find((c) => c.w >= Math.max(1.2, d.w * 0.65) && free(c) && !held.some((o) => !o.air && crowds({ ...bodyOf(c), w: c.w + 0.1 }, o)));
    if (trimmed && held.every((o) => !o.air || !crowds(bodyOf(d), o))) { boards.push(trimmed); keep(trimmed); continue; }
    const lead = (q: Mount) => dot([q.at[0] - d.hub[0], q.at[1] - d.hub[1]], d.n);
    const q = shift(d, (c) => lead(c) > Math.min(-1.5, lead(d)) - 0.01 && !beforeDoor(plan, c) && boards.every((e) => dist(e.at, c.at) > 2));
    if (q) { boards.push(q); keep(q); }
    else if (!held.some((o) => cuts(bodyOf(d), o) || (o.air && meet(foot(bodyOf(d), 0.3, 1.2), foot(o)) && d.y < o.y + o.h && o.y < d.y + d.h))) { boards.push(d); keep(d); }
  }
  wf.directions = boards;

  for (const m of marks) {
    if (rank(m) >= 3) continue;
    if (m.blade && m.ceil !== undefined && m.kind !== 'restroom' && !free(m)) {
      const q = shift(m, (c) => dist(c.at, m.at) < 2.5);
      if (q) { keep(q); moved.set(m, q); }
      continue;
    }
    place(m);
  }
  wf.marks = wf.marks.flatMap((m) => (kept.has(m) ? [m] : moved.has(m) ? [moved.get(m) as Mark] : []));
  return wf;
}

const cuts = (a: Body, b: Body) => a.y < b.y + b.h + RIM && b.y < a.y + a.h + RIM && dist(a.at, b.at) < a.w + b.w && meet(foot(a), foot(b));

function crossesWall(plan: Plan, a: XZ, b: XZ, top: number) {
  const len = dist(a, b), n = Math.ceil(len / 0.2);
  for (const w of plan.walls) {
    if (segDist(a[0], a[1], w.a, w.b).d > len + 0.3) continue;
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n, q = segDist(x, z, w.a, w.b);
      if (q.d > HALF + 0.1) continue;
      const t = q.t * w.len;
      if (!w.cuts.some((c) => c.y0 < 0.1 && c.t0 < t && c.t1 > t && c.y1 > top + 0.05)) return true;
    }
  }
  return false;
}

function beforeDoor(plan: Plan, m: Mount) {
  return plan.doors.some((d) => {
    if (d.kind === 'window' || dist(d.at, m.at) > d.w + m.w + 1.5 || m.y > d.h + 0.6) return false;
    if (d.b >= 0 && isCirculation(plan.rooms[d.a].kind) && isCirculation(plan.rooms[d.b].kind)) return false;
    return Math.abs(dot(d.n, m.n)) > 0.7 && meet(foot(bodyOf(m)), { c: d.at, u: across(d.n), hu: d.w / 2, hd: 1.3 });
  });
}
