
import type { XZ } from '../../../core/data.ts';
import type { Dressing } from '../climb/sidegrade-draw.ts';
import { cutOf, hangs } from '../climb/sidegrade-fit.ts';
import { guarded, keepWells, wellsOf, without, type Rim, type Tread, type Well } from '../climb/sidegrade-well.ts';
import { deckOf } from '../fix/garages-deck.ts';
import { inward, itemRect } from '../furnish.ts';
import { inPoly, inRect, inset, overlaps, rArea, rCenter, rectOf, type Rect } from '../geom.ts';
import { HALF, type Door, type Exit, type Plan } from '../plan.ts';
import { CONCRETE, SIDE, STEEL, YELLOW, clearStalls, lid, slabs, upright, type Owned } from './walkin-rest-garages-draw.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const TREAD = 0.3, RISER = 0.18, LAND = 1.2;
const dirOf = (n: XZ) => (Math.abs(n[0]) > 0.99 ? (n[0] > 0 ? 0 : 2) : Math.abs(n[1]) > 0.99 ? (n[1] > 0 ? 1 : 3) : -1);
const vec = (d: number): XZ => [DX[d], DZ[d]];
const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const [p, q] = a0 < a1 ? [a0, a1] : [a1, a0];
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const beyond = (r: Rect, d: number, from: number, to: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => {
  const s = d < 2 ? 1 : -1, f = front(r, d);
  return mk(d & 1, f + s * from, f + s * to, c0, c1);
};

export interface Join { doors: Door[]; pad: Rect; d: number; steps: Tread[]; foot: XZ }
export interface Lowered { well: Owned; joins: Join[]; n: number; rise: number; tread: number }

export function lowerGarage(plan: Plan, exit: Exit, drop: number, low: ReadonlySet<Exit>, npcs?: { x: number; z: number }[]): Lowered | null {
  const R = plan.rooms[exit.door.a], cut = cutOf(exit);
  if (!R || !cut || drop <= 0) return null;
  for (const ring of R.poly) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    if (Math.abs(a[0] - b[0]) > 0.01 && Math.abs(a[1] - b[1]) > 0.01) return null;
  }
  const room = slabs(R.poly), n = Math.max(1, Math.ceil(drop / RISER - 1e-6)), rise = drop / n, run = (n - 1) * TREAD;
  const whole = (r: Rect) => room.reduce((s, q) => s + (overlaps(q, r) ? (Math.min(q.x1, r.x1) - Math.max(q.x0, r.x0)) * (Math.min(q.z1, r.z1) - Math.max(q.z0, r.z0)) : 0), 0) > rArea(r) - 1e-3;
  const posts = plan.items.filter((it) => it.room === R.i && it.solid && /pillar|column/.test(it.kind)).map(itemRect);
  const inside = (x: number, z: number) => inPoly(R.poly, x, z);
  const reach = (at: XZ, d: number, most: number) => { let o = 0; while (o < most && inside(at[0] + DX[d] * (o + 0.05), at[1] + DZ[d] * (o + 0.05))) o += 0.05; return o; };
  const flat = new Set([...low, exit].map((e) => e.door));
  const high = plan.doors.filter((q) => (q.a === R.i || q.b === R.i) && !flat.has(q) && dirOf(inward(q, R.i)) >= 0);

  const joins: Join[] = [];
  const padFor = (q: Door) => {
    const d = dirOf(inward(q, R.i)), ax = d & 1, mid = q.at[1 - ax], half = q.w / 2 + 0.15;
    const probe: XZ = [q.at[0] + DX[d] * 0.2, q.at[1] + DZ[d] * 0.2];
    const a = reach(probe, ax ? 2 : 3, half + 0.8), b = reach(probe, ax ? 0 : 1, half + 0.8);
    const c0 = mid - (a < half + 0.8 ? a : half), c1 = mid + (b < half + 0.8 ? b : half);
    return mk(ax, q.at[ax], q.at[ax] + (d < 2 ? LAND : -LAND), c0, c1);
  };
  for (const q of [...high.filter((q) => q.b >= 0), ...high.filter((q) => q.b < 0)]) {
    const pad = padFor(q), d = dirOf(inward(q, R.i));
    const near = joins.find((j) => overlaps(inset(j.pad, -0.8), pad));
    if (near) {
      const both = rectOf([[near.pad.x0, near.pad.z0], [near.pad.x1, near.pad.z1], [pad.x0, pad.z0], [pad.x1, pad.z1]]);
      if (whole(both)) { near.pad = both; near.doors.push(q); continue; }
    }
    if (whole(pad)) joins.push({ doors: [q], pad, d, steps: [], foot: rCenter(pad) });
  }
  const mouth = (() => { const d = dirOf(exit.door.n), ax = d & 1, c = exit.door.at[1 - ax]; return mk(ax, exit.door.at[ax], exit.door.at[ax] + (d < 2 ? 2 : -2), c - exit.door.w / 2 - 0.1, c + exit.door.w / 2 + 0.1); })();
  const taken: Rect[] = [...joins.map((j) => j.pad), mouth];
  for (const j of joins) {
    let done = false;
    for (const [gap, most] of [[0.4, 1.6], [0.15, 1.4], [0, 1.2]]) for (const e of [j.d, (j.d + 1) & 3, (j.d + 3) & 3]) {
      if (done) break;
      const width = Math.max(1.2, Math.min(most, j.doors[0].w));
      const c0 = lo(j.pad, 1 - (e & 1)), c1 = hi(j.pad, 1 - (e & 1)), w = Math.min(width, c1 - c0);
      const aim = e === j.d ? j.doors[0].at[1 - (e & 1)] - w / 2 : c0;
      for (const s of [Math.min(c1 - w, Math.max(c0, aim)), c0, c1 - w]) {
        const all = beyond(j.pad, e, 0, run + 0.9, s, s + w);
        if (!whole(all) || taken.some((t) => overlaps(t, inset(all, 0.01))) || posts.some((t) => overlaps(t, inset(all, -gap)))) continue;
        for (let k = 0; k < n - 1; k++) j.steps.push({ r: beyond(j.pad, e, k * TREAD, (k + 1) * TREAD, s, s + w), y: -(k + 1) * rise, up: [-DX[e], -DZ[e]], flat: false });
        j.foot = rCenter(beyond(j.pad, e, run, run + 0.9, s, s + w));
        taken.push(all);
        done = true;
        break;
      }
    }
    if (!done) return null;
  }

  const pads = joins.map((j) => j.pad), steps = joins.flatMap((j) => j.steps);
  const ground = room.flatMap((r) => without(r, [...pads, ...steps.map((s) => s.r)]));
  const ed = dirOf(exit.door.n), eax = ed & 1, ec = exit.door.at[1 - eax];
  const pad = mouth, wide = hi(pad, 1 - eax) - lo(pad, 1 - eax);
  const rest = ground.flatMap((r) => without(r, [pad]));
  if (ground.reduce((a, r) => a + rArea(r), 0) - rest.reduce((a, r) => a + rArea(r), 0) < rArea(pad) - 1e-3) return null;
  ground.splice(0, ground.length, pad, ...rest);
  const treads: Tread[] = [...ground.map((r): Tread => ({ r, y: -drop, up: vec(ed), flat: true })), ...steps];
  const legs = treads.map((t) => t.r);

  const rims: Rim[] = [];
  const lines = [...legs, ...pads];
  treads.forEach((t, of) => {
    for (let s = 0; s < 4; s++) {
      const ax = s & 1, cx = 1 - ax, at = front(t.r, s), cuts = [lo(t.r, cx), hi(t.r, cx)];
      const mark = (c: number) => { if (c > cuts[0] + 1e-3 && c < cuts[1] - 1e-3) cuts.push(c); };
      for (const o of lines) if (Math.abs(front(o, (s + 2) & 3) - at) < 1e-3) { mark(lo(o, cx)); mark(hi(o, cx)); }
      const isDoor = s === ((ed + 2) & 3) && Math.abs(at - exit.door.at[eax]) < 0.01;
      if (isDoor) { mark(ec - exit.door.w / 2); mark(ec + exit.door.w / 2); }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i++) {
        if (cuts[i + 1] - cuts[i] < 1e-3) continue;
        const P = (c: number, o = 0): XZ => (ax ? [c, at + DZ[s] * o] : [at + DX[s] * o, c]);
        const m = (cuts[i] + cuts[i + 1]) / 2, q = P(m, 0.05);
        if (legs.some((o) => inRect(o, q[0], q[1]))) continue;
        const j = joins.find((x) => inRect(x.pad, q[0], q[1]));
        const head = !!j && !t.flat && t.up[0] === DX[s] && t.up[1] === DZ[s] && Math.abs(t.y + rise) < 1e-6;
        rims.push({ a: P(cuts[i]), b: P(cuts[i + 1]), out: vec(s), y: t.y, of, walled: !j && !inside(q[0], q[1]), head, door: isDoor && Math.abs(m - ec) < exit.door.w / 2 });
      }
    }
  });

  const stand = rCenter(pad), first = joins[0];
  clearStalls(plan, R.i, [...pads, ...joins.flatMap((j) => [...j.steps.map((s) => s.r), { x0: j.foot[0] - 0.6, z0: j.foot[1] - 0.6, x1: j.foot[0] + 0.6, z1: j.foot[1] + 0.6 }])]);
  for (const it of plan.items) {
    if (it.room !== R.i || hangs(it) || it.y > 0.5) continue;
    if (pads.some((p) => inRect(p, it.x, it.z))) continue;
    it.y -= drop;
    if (/pillar|column/.test(it.kind) || it.y + drop + it.h > R.h - 0.3) it.h += drop;
  }
  const well: Owned = {
    whole: true, joins, exit, cut, room: R.i, drop, rise, n, tread: TREAD, width: wide, head: cut.y1 - drop, run: 0, lands: true,
    treads, legs, rims, box: R.box, stand, face: vec(ed), top: first ? rCenter(first.pad) : stand, path: [stand],
    own: { draw: (D) => drawLowered(plan, well, joins, D) },
  };
  keepWells(plan, [...wellsOf(plan), well]);
  exit.spot = stand; delete exit.land; delete exit.look;
  for (const e of plan.exits) {
    const j = joins.find((x) => x.doors.includes(e.door));
    if (j) { e.spot = rCenter(j.pad); delete e.land; delete e.look; }
    else if (e.land && legs.some((l) => inRect(l, e.land![0], e.land![1]))) { delete e.land; delete e.look; }
  }
  if (npcs) npcs.splice(0, npcs.length, ...npcs.filter((p) => !legs.some((l) => inRect(l, p.x, p.z, 0.3))));
  return { well, joins, n, rise, tread: TREAD };
}

function drawLowered(plan: Plan, w: Well, joins: Join[], D: Dressing) {
  const { M } = D, f = D.fin[w.room], R = plan.rooms[w.room], deck = !!deckOf(plan, w.room), guard = guarded(w);
  M.place();
  for (const t of w.treads) {
    if (t.flat) { lid(M, f.floor, f.fc, t.r, t.y); continue; }
    lid(M, 'concrete', CONCRETE, t.r, t.y);
  }
  const riser = (a: XZ, b: XZ, down: XZ, y0: number, y1: number) => {
    upright(M, 'concrete', SIDE, a, b, down, y0, y0, y1, y1);
    const p: XZ = [a[0] - down[0] * 0.06, a[1] - down[1] * 0.06], q: XZ = [b[0] - down[0] * 0.06, b[1] - down[1] * 0.06];
    lid(M, 'paint', YELLOW, rectOf([a, q, p]), y1 + 0.004);
  };
  for (const j of joins) {
    const e = j.steps.length ? dirOf([-j.steps[0].up[0], -j.steps[0].up[1]]) : j.d, down = vec(e);
    j.steps.forEach((t, i) => {
      const ax = e & 1, at = front(t.r, e), a: XZ = ax ? [t.r.x0, at] : [at, t.r.z0], b: XZ = ax ? [t.r.x1, at] : [at, t.r.z1];
      riser(a, b, down, t.y - w.rise, t.y);
      for (const s of [(e + 1) & 3, (e + 3) & 3]) {
        const c = front(t.r, s), p: XZ = ax ? [c, t.r.z0] : [t.r.x0, c], q: XZ = ax ? [c, t.r.z1] : [t.r.x1, c];
        if (inPoly(R.poly, (p[0] + q[0]) / 2 + DX[s] * 0.05, (p[1] + q[1]) / 2 + DZ[s] * 0.05) && !inRect(j.pad, (p[0] + q[0]) / 2 + DX[s] * 0.05, (p[1] + q[1]) / 2 + DZ[s] * 0.05)) upright(M, 'concrete', SIDE, p, q, vec(s), -w.drop, -w.drop, t.y, t.y);
      }
      if (i) return;
      const bk = front(t.r, (e + 2) & 3);
      riser(ax ? [t.r.x0, bk] : [bk, t.r.z0], ax ? [t.r.x1, bk] : [bk, t.r.z1], down, t.y, 0);
    });
  }
  for (const r of w.rims) {
    if (r.head || r.door) continue;
    const n: XZ = [-r.out[0], -r.out[1]];
    if (r.walled) {
      if (!deck) continue;
      const m = mix(r.a, r.b, 0.5), wall = R.walls.find((q) => Math.abs(-(m[0] - q.a[0]) * q.dz + (m[1] - q.a[1]) * q.dx) < 0.2 && Math.abs(q.dx * r.out[0] + q.dz * r.out[1]) < 0.2);
      const zf = wall && wall.left >= 0 && wall.right >= 0 ? HALF : 0;
      const a: XZ = [r.a[0] + n[0] * zf, r.a[1] + n[1] * zf], b: XZ = [r.b[0] + n[0] * zf, r.b[1] + n[1] * zf];
      upright(M, f.wall, f.wc, a, b, n, r.y, r.y, 0.01, 0.01, 0.7);
      if (zf) {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u: XZ = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        for (const [p, k] of [[a, -1], [b, 1]] as [XZ, number][]) {
          const o: XZ = [u[0] * k, u[1] * k];
          if (!inPoly(R.poly, p[0] + o[0] * 0.2 - n[0] * 0.2, p[1] + o[1] * 0.2 - n[1] * 0.2)) continue;
          const q: XZ = [p[0] + o[0] * zf, p[1] + o[1] * zf];
          upright(M, f.wall, f.wc, p, q, n, r.y, r.y, 0.01, 0.01, 0.7);
        }
      }
      continue;
    }
    upright(M, 'concrete', SIDE, r.a, r.b, n, r.y, r.y, 0, 0);
    lid(M, 'paint', YELLOW, rectOf([r.a, [r.b[0] + r.out[0] * 0.08, r.b[1] + r.out[1] * 0.08]]), 0.004);
    const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
    if (!guard || len < 0.25) continue;
    const a: XZ = [r.a[0] + r.out[0] * 0.05, r.a[1] + r.out[1] * 0.05], b: XZ = [r.b[0] + r.out[0] * 0.05, r.b[1] + r.out[1] * 0.05], k = Math.max(1, Math.ceil(len / 1.2));
    M.rod('metal', STEEL, [a[0], 1, a[1]], [b[0], 1, b[1]], 0.05);
    M.rod('metal', STEEL, [a[0], 0.5, a[1]], [b[0], 0.5, b[1]], 0.03);
    for (let i = 0; i <= k; i++) { const p = mix(a, b, i / k); M.box('metal', STEEL, p[0], 0, p[1], 0.05, 1, 0.05, 'b'); }
  }
}
const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
