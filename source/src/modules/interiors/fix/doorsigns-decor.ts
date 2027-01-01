import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Trim } from '../arch.ts';
import type { Item } from '../furnish.ts';
import type { Mount, Wayfinding } from '../gen/wayfinding.ts';
import { segDist } from '../geom.ts';
import { rgb, type Buf, type Mesher } from '../mesher.ts';
import { overdrawn, ownerOf } from '../v2/claimed.ts';
import { HALF, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';

const BACKING = rgb(0x303034), BOX = 24 * 3;
const FRONT = 0.35;
const GAP = 0.12;
const DECOR = new Set(['art', 'poster', 'board', 'clock', 'mirror', 'whiteboard', 'chalkboard', 'wall_tv', 'menu', 'neon', 'screen']);
const SHELVES = new Set(['wall_shelf', 'bookshelf', 'shelf']);

interface Patch { at: XZ; n: XZ; y: number; w: number; h: number }
interface Plate extends Patch { face: number; back: number; thick: number }

const add = (a: XZ, d: XZ, k: number): XZ => [a[0] + d[0] * k, a[1] + d[1] * k];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const sub = (a: XZ, b: XZ): XZ => [a[0] - b[0], a[1] - b[1]];
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const across = (n: XZ): XZ => [-n[1], n[0]];

function extent(it: Item, o: XZ, n: XZ) {
  const v = sub([it.x, it.z], o), c = Math.cos(it.yaw), s = Math.sin(it.yaw), k: XZ = [c, -s];
  const a = Math.abs(dot(k, across(n))), b = Math.abs(dot(k, n));
  const u = dot(v, across(n)), d = dot(v, n), hu = (a * it.w + b * it.d) / 2, hd = (b * it.w + a * it.d) / 2;
  return { u0: u - hu, u1: u + hu, d0: d - hd, d1: d + hd };
}
function covers(p: Patch, it: Item, pad: number, front = FRONT) {
  if (it.y >= p.y + p.h + pad || it.y + it.h <= p.y - pad) return false;
  const reach = p.w / 2 + Math.max(it.w, it.d) + front + 0.5;
  if (Math.abs(it.x - p.at[0]) > reach || Math.abs(it.z - p.at[1]) > reach) return false;
  const e = extent(it, p.at, p.n);
  return e.u0 < p.w / 2 + pad && e.u1 > -p.w / 2 - pad && e.d1 > -0.05 && e.d0 < front;
}
function overlap(p: Patch, q: Patch, pad: number) {
  if (q.y >= p.y + p.h + pad || q.y + q.h <= p.y - pad) return false;
  const v = sub(q.at, p.at);
  if (Math.abs(dot(v, p.n)) > 0.3 || dot(p.n, q.n) < 0.9) return false;
  return Math.abs(dot(v, across(p.n))) < (p.w + q.w) / 2 + pad;
}

const isDecor = (it: Item, r: PRoom | undefined) => !it.solid && it.y > 0.3 && ((DECOR.has(it.kind) && it.d < 0.3) || (SHELVES.has(it.kind) && it.d < 0.4)) && !('fix' in it) && !!r && !r.src.home;

function plates(M: Mesher): Plate[] {
  const S = M.bufs.get('sign'), B = M.bufs.get('paint'), out: Plate[] = [];
  if (!S || !B) return out;
  const backs: { i: number; c: [number, number, number] }[] = [];
  for (let i = 0; i + BOX <= B.pos.length; i += 12) {
    if (B.col[i] !== BACKING[0] || B.col[i + 1] !== BACKING[1] || B.col[i + 2] !== BACKING[2]) continue;
    const c: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < BOX; k++) c[k % 3] += B.pos[i + k] / 24;
    backs.push({ i, c }); i += BOX - 12;
  }
  const P = S.pos;
  for (let i = 0; i + 11 < P.length; i += 12) {
    const n: XZ = [S.nor[i], S.nor[i + 2]], w = Math.hypot(P[i + 3] - P[i], P[i + 5] - P[i + 2]), h = P[i + 7] - P[i + 1], y = P[i + 1];
    if (Math.abs(S.nor[i + 1]) > 0.01 || h < 0.05) continue;
    const c: XZ = [(P[i] + P[i + 6]) / 2, (P[i + 2] + P[i + 8]) / 2];
    const b = backs.find((q) => Math.abs(q.c[1] - (y + h / 2)) < 1e-3 && dist([q.c[0], q.c[2]], c) < 0.15 && Math.abs(dot(sub([q.c[0], q.c[2]], c), across(n))) < 1e-3);
    if (!b) continue;
    const thick = (dist([b.c[0], b.c[2]], c) - 0.004) * 2;
    out.push({ at: add(c, n, -thick - 0.004), n, y, w, h, face: i, back: b.i, thick });
  }
  return out;
}

function slide(b: Buf, from: number, len: number, dx: number, dy: number, dz: number) {
  for (let i = from; i < from + len; i += 3) { b.pos[i] += dx; b.pos[i + 1] += dy; b.pos[i + 2] += dz; }
}
function fold(b: Buf, from: number, len: number) {
  for (let i = from; i < from + len; i += 3) { b.pos[i] = b.pos[from]; b.pos[i + 1] = b.pos[from + 1]; b.pos[i + 2] = b.pos[from + 2]; }
}

function wallOf(plan: Plan, r: PRoom, p: Patch): { w: Wall; t: number; off: number } | null {
  for (const w of r.walls) {
    if (Math.abs(w.dx * p.n[0] + w.dz * p.n[1]) > 0.03) continue;
    const sg = w.left === r.i ? 1 : -1, other = plan.rooms[sg > 0 ? w.right : w.left];
    if (dot([-w.dz * sg, w.dx * sg], p.n) < 0) continue;
    const v = sub(p.at, w.a), t = v[0] * w.dx + v[1] * w.dz, off = dot(v, p.n) - (!other ? 0 : other.kind === 'reserved' ? 0.06 : HALF);
    if (t > -0.05 && t < w.len + 0.05 && off > -0.1 && off < 0.35) return { w, t, off };
  }
  return null;
}
function backed(plan: Plan, r: PRoom, p: Patch, pad: number) {
  const on = wallOf(plan, r, p);
  if (!on || p.y + p.h > r.h - 0.03) return false;
  const t0 = on.t - p.w / 2 - pad, t1 = on.t + p.w / 2 + pad;
  if (t0 < 0.12 || t1 > on.w.len - 0.12) return false;
  return !on.w.cuts.some((c) => c.t0 < t1 && c.t1 > t0 && c.y0 < p.y + p.h + pad && c.y1 > p.y - pad);
}

function intrudes(M: Mesher, p: Patch, own: Plate) {
  const u = across(p.n), half = p.w / 2 + 0.03, reach = half + 0.3, y0 = p.y - 0.03, y1 = p.y + p.h + 0.03;
  for (const [m, b] of M.bufs) {
    if (m === 'sky') continue;
    const P = b.pos, I = b.idx;
    for (let i = 0; i + 2 < I.length; i += 3) {
      const a = I[i] * 3, c = I[i + 1] * 3, e = I[i + 2] * 3;
      if (Math.max(P[a + 1], P[c + 1], P[e + 1]) < y0 || Math.min(P[a + 1], P[c + 1], P[e + 1]) > y1) continue;
      if (Math.min(P[a], P[c], P[e]) > p.at[0] + reach || Math.max(P[a], P[c], P[e]) < p.at[0] - reach || Math.min(P[a + 2], P[c + 2], P[e + 2]) > p.at[1] + reach || Math.max(P[a + 2], P[c + 2], P[e + 2]) < p.at[1] - reach) continue;
      if ((m === 'paint' && a >= own.back && a < own.back + BOX) || (m === 'sign' && a === own.face)) continue;
      let lo = Infinity, hi = -Infinity, d0 = Infinity, d1 = -Infinity;
      for (const k of [a, c, e]) {
        const v: XZ = [P[k] - p.at[0], P[k + 2] - p.at[1]], s = dot(v, u), d = dot(v, p.n);
        lo = Math.min(lo, s); hi = Math.max(hi, s); d0 = Math.min(d0, d); d1 = Math.max(d1, d);
      }
      if (hi > -half && lo < half && d1 > 0.025 && d0 < 0.25) return true;
    }
  }
  return false;
}

export function clearDecor(plan: Plan, M: Mesher, group?: THREE.Object3D, trim?: Trim): void { const g = clearDecorSteps(plan, M, group, trim); for (;;) { const s = g.next(); if (s.done) return s.value; } }
export function* clearDecorSteps(plan: Plan, M: Mesher, group?: THREE.Object3D, trim?: Trim): Generator<void, void> {
  const own = plates(M), wf = group?.children.find((c) => c.name === 'wayfinding')?.userData.wayfinding as Wayfinding | undefined;
  const fixed: (Mount & { blade?: boolean })[] = wf ? [...wf.marks, ...wf.directions, ...(wf.directory ? [wf.directory] : [])].filter((m: Mount & { blade?: boolean }) => m.ceil === undefined && !m.blade) : [];
  if (!own.length && !fixed.length) return;
  const items = plan.items.filter((it) => it.h > 0.1 && it.y + it.h > 0.8);
  const kit: Item[] = trim ? [...trim.placed.values()].flat().filter((it) => it.d > 0.06) : [];
  const gone = new Set<Item>(), live: Patch[] = [...own, ...fixed];
  const over = (p: Patch, pad = -0.01) => items.filter((it) => !gone.has(it) && covers(p, it, pad));
  const movable = (it: Item) => isDecor(it, plan.rooms[it.room]) && !overdrawn.has(it) && !ownerOf(plan, it.room);
  const roomOf = (p: Patch) => plan.rooms[plan.roomAt(...add(p.at, p.n, 0.25))];

  const open = (r: PRoom, p: Patch, self?: Item, own?: Plate) => backed(plan, r, p, 0.08)
    && !items.some((it) => it !== self && !gone.has(it) && covers(p, it, GAP))
    && !kit.some((it) => covers(p, it, 0.03, 0.2))
    && !live.some((q) => overlap(p, q, GAP))
    && !plan.links.some((l) => l.room === r.i && r.kind !== 'stairs' && dist(l.spot, p.at) < 1.6)
    && !r.doors.some((d) => d.a === r.i && d.kind === 'door' && dist(d.at, p.at) < d.w / 2 + p.w / 2 + 1 && p.y < d.h && Math.abs(dot(d.n, p.n)) < 0.5)
    && (!own || !intrudes(M, p, own));

  const rehang = (it: Item) => {
    const r = plan.rooms[it.room], n: XZ = [-Math.sin(it.yaw), -Math.cos(it.yaw)], u = across(n);
    const was: Patch = { at: [it.x, it.z], n, y: it.y, w: it.w, h: it.h };
    for (let k = 0.2; k <= 3.01; k += 0.2) for (const s of [1, -1]) {
      const p = { ...was, at: add(was.at, u, s * k) };
      if (open(r, p, it)) { it.x = p.at[0]; it.z = p.at[1]; return; }
    }
    gone.add(it);
  };
  const move = (s: Plate, p: Patch) => {
    const dx = p.at[0] - s.at[0], dy = p.y - s.y, dz = p.at[1] - s.at[1];
    slide(M.bufs.get('sign')!, s.face, 12, dx, dy, dz); slide(M.bufs.get('paint')!, s.back, BOX, dx, dy, dz);
    s.at = p.at; s.y = p.y;
  };
  const drop = (s: Plate) => { fold(M.bufs.get('sign')!, s.face, 12); fold(M.bufs.get('paint')!, s.back, BOX); live.splice(live.indexOf(s), 1); };
  const tryMove = (s: Plate, r: PRoom, spots: Patch[]) => {
    live.splice(live.indexOf(s), 1);
    const p = spots.find((q) => open(r, q, undefined, s));
    live.push(s);
    if (p) move(s, p);
    return !!p;
  };
  const beside = (s: Patch, most: number, lifts = [0]) => {
    const out: Patch[] = [];
    for (const up of lifts) for (let k = up ? 0 : 0.2; k <= most + 0.01; k += 0.2) for (const g of k ? [1, -1] : [1]) out.push({ at: add(s.at, across(s.n), g * k), n: s.n, y: s.y + up, w: s.w, h: s.h });
    return out;
  };

  for (const s of own) { yield;
    const hit = over(s);
    if (!hit.length) continue;
    const r = roomOf(s);
    if (!r) continue;
    const decor = hit.filter(movable), hard = hit.length > decor.length;
    const on = wallOf(plan, r, s);
    if (!on || on.off > 0.25) { decor.forEach(rehang); continue; }
    const named = s.thick > 0.025 && s.thick < 0.045, exit = s.thick > 0.055 && s.thick < 0.065;
    if (named) {
      const top = Math.max(...hit.map((it) => it.y + it.h)), up = top + GAP + 0.05 - s.y;
      const lifts = up > 0 && s.y + up + s.h < r.h - 0.25 && s.y + up < 3.2 ? [0, up] : [0];
      if (tryMove(s, r, beside(s, 3, lifts))) continue;
    } else if (hard && !exit) {
      const d = doorOf(r, s);
      if (d && s.y < d.h - 0.5) {
        const u = across(s.n), t = dot(sub(s.at, d.at), u), g = Math.sign(t) || 1, edge = Math.max(Math.abs(t), d.w / 2 + s.w / 2 + 0.1);
        const spots = [-1, 1].flatMap((k) => [0, 0.2, 0.4].map((more) => ({ at: add(s.at, u, k * g * (edge + more) - t), n: s.n, y: s.y, w: s.w, h: s.h })));
        const top = Math.max(...hit.map((it) => it.y + it.h)) + GAP + 0.02;
        if (top < 2.2) spots.push({ at: s.at, n: s.n, y: top, w: s.w, h: s.h });
        spots.push({ at: add(s.at, u, -t), n: s.n, y: d.h + 0.2, w: s.w, h: s.h });
        if (tryMove(s, r, spots)) continue;
      }
    }
    if (hard && !exit) { drop(s); continue; }
    decor.forEach(rehang);
  }
  yield;
  for (const m of fixed) { yield; for (const it of over(m, 0.02)) if (movable(it)) rehang(it); }
  if (gone.size) plan.items = plan.items.filter((it) => !gone.has(it));
}

function doorOf(r: PRoom, s: Patch): Door | undefined {
  let best: Door | undefined, bs = 1.5;
  for (const d of r.doors) {
    if (d.kind === 'window' || Math.abs(dot(d.n, s.n)) < 0.95 || Math.abs(dot(sub(s.at, d.at), s.n)) > 0.4) continue;
    const k = segDist(s.at[0], s.at[1], add(d.at, across(d.n), -d.w / 2), add(d.at, across(d.n), d.w / 2)).d;
    if (k < bs) { bs = k; best = d; }
  }
  return best;
}
