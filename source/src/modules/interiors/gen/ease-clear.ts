import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { XZ } from '../../../core/data.ts';
import type { Item, Stair } from '../furnish.ts';
import { inRect, inset, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import type { Door, PRoom, Plan } from '../plan.ts';

const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
const off = (d: Door, n: XZ, s: number, o = 0): XZ => [d.at[0] + n[0] * s - n[1] * o, d.at[1] + n[1] * s + n[0] * o];

export function approach(d: Door, i: number, depth: number, squeeze = 0, most = 3): Rect {
  const n = into(d, i), hw = Math.max(0.3, Math.min(d.w, most) / 2 - squeeze);
  const skew = Math.min(Math.abs(n[0]), Math.abs(n[1])) > 0.2;
  const k = skew ? Math.min(hw, 0.5) : hw, reach = skew ? Math.min(depth, 1.1) : depth;
  return rectOf([off(d, n, 0, -k), off(d, n, reach, k), off(d, n, 0, k), off(d, n, reach, -k)]);
}

const boxOf = (i: Item): Rect => {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), hx = (c * i.w + s * i.d) / 2, hz = (s * i.w + c * i.d) / 2;
  return { x0: i.x - hx, z0: i.z - hz, x1: i.x + hx, z1: i.z + hz };
};
const hits = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
function covers(i: Item, d: Door, room: number) {
  const n = into(d, room), c = Math.cos(i.yaw), s = Math.sin(i.yaw), hw = Math.max(0.2, Math.min(d.w, 2.4) / 2 - 0.25);
  for (const a of [0.2, 0.5, 0.8]) for (const o of [-hw, 0, hw]) {
    const [x, z] = off(d, n, a, o), dx = x - i.x, dz = z - i.z;
    if (Math.abs(dx * c - dz * s) < i.w / 2 + 0.1 && Math.abs(dx * s + dz * c) < i.d / 2 + 0.12) return true;
  }
  return false;
}

export function keepOut(r: PRoom): Rect[] {
  const snug = r.area < 20 || !!r.src.unit;
  return r.doors.filter((d) => d.kind !== 'window' && d !== r.faces?.door).map((d) => approach(d, r.i, d.gap + (snug ? 1.3 : r.area > 60 ? 2 : 1.7), snug ? 0 : -0.15));
}

export function clearApproaches(p: Plan, items: Item[]): Item[] {
  const gone = new Set<Item>(), under: { room: number; box: Rect; h: number }[] = [];
  for (const it of items) {
    if (!(it.solid || (it.seat && it.h > 0.3)) || it.y > 0.5) continue;
    const r = p.rooms[it.room];
    if (!r?.doors.length || r.kind === 'stands' || r.kind === 'stairs' || r.src.kind === 'stage' || it.kind === 'stage') continue;
    if ((r.src.space?.features?.length && !r.src.space.derived) || (r.src.space && it.kind === 'custom' && !it.model)) continue;
    if (it.w * it.d > 12 || Math.max(it.w, it.d) > 6 || (Array.isArray(r.src.furniture) && it.src)) continue;
    if (!r.doors.some((d) => d.kind !== 'window' && d !== r.faces?.door && Math.hypot(d.at[0] - it.x, d.at[1] - it.z) < 1.5 + (it.w + it.d + Math.min(d.w, 2.4)) / 2 && covers(it, d, r.i))) continue;
    gone.add(it); under.push({ room: it.room, box: boxOf(it), h: it.h });
  }
  if (!gone.size) return items;
  return items.filter((it) => !gone.has(it) && !(it.y > 0.2 && under.some((u) => u.room === it.room && it.y <= u.h + 0.15 && inRect(u.box, it.x, it.z))));
}

type RectOf = (s: Stair, pad?: number) => Rect;

function landings(r: PRoom, depth: number) {
  return r.doors.filter((d) => d.kind !== 'window').map((d) => approach(d, r.i, d.kind === 'open' && d.w > 3 ? depth * 0.6 : depth, 0.3, 1.6));
}

function joined(p: Plan, r: PRoom, foot: XZ, rect: Rect) {
  const g = p.grid, W = g.w, b = inset(rect, -0.25), seen = new Set<number>();
  const ok = (k: number) => k >= 0 && p.cellRoom[k] === r.i && !!p.reach[k] && !inRect(b, g.cx(k), g.cz(k));
  const k0 = g.idx(foot[0], foot[1]);
  if (!ok(k0)) return false;
  const q = [k0]; seen.add(k0);
  for (let h = 0; h < q.length; h++) for (const o of [1, -1, W, -W]) { const m = q[h] + o; if (!seen.has(m) && ok(m)) { seen.add(m); q.push(m); } }
  return r.doors.every((d) => {
    if (d.kind === 'window') return true;
    const n = into(d, r.i);
    for (const s of [0.4, 0.7, 1]) for (const o of [0, -0.3, 0.3]) if (seen.has(g.idx(...off(d, n, s, o)))) return true;
    return false;
  });
}

function find(p: Plan, s: Stair, r: PRoom, rect: RectOf, keep: Rect[]): Stair | null {
  const b = inset(r.inner, 0.12), [cx, cz] = rCenter(b), door = r.doors[0], w0 = Math.min(s.w, 1.5);
  let best: Stair | null = null, bs = 0;
  for (const dir of [[1, 0], [-1, 0], [0, 1], [0, -1]] as XZ[]) {
    const len = dir[0] ? rw(b) : rd(b), wid = dir[0] ? rd(b) : rw(b), sx = -dir[1], sz = dir[0];
    for (let run = Math.min(4.2, len - 1); run >= 1.3; run -= 0.3) {
      if (best && run * 1.3 * 1.6 + 0.1 < bs) break;
      const forms: [number, number, number][] = w0 < 1.15 ? [[Math.min(w0, wid - 0.04), 0, 0]] : [[Math.min(w0, wid - 0.04), 0, 0], [1.1, 0, 0]];
      if (s.back) forms.unshift([s.w, s.back, s.half]);
      for (const [w, back, half] of forms) {
        const span = w + back;
        if (span > wid || half + run > len - 1) continue;
        for (const end of [0, 0.6, 1.2]) for (const side of [1, -1, 0]) {
          const o0 = (side * (wid - span)) / 2 - back / 2, s0 = len / 2 - run - half - end;
          const o: XZ = [cx + dir[0] * s0 + sx * o0, cz + dir[1] * s0 + sz * o0];
          const st: Stair = { link: s.link, o, yaw: yawFromDir(dir[0], dir[1]), w, run, back, half, rise: back ? Math.min(run * 0.65, p.height * 0.48) : Math.min(run * 0.65, p.height - 0.4), at: [o[0] - dir[0] * 0.6, o[1] - dir[1] * 0.6] };
          const score = run * Math.min(w, 1.3) * (back ? 1.6 : 1) - Math.hypot(st.at[0] - door.at[0], st.at[1] - door.at[1]) * 0.3 + (side ? 0.1 : 0);
          if (score <= bs) continue;
          const box = rect(st, 0.05);
          if (keep.some((q) => hits(q, box)) || !p.reach[p.grid.idx(...st.at)] || !joined(p, r, st.at, rect(st))) continue;
          best = st; bs = score;
        }
      }
    }
  }
  return best;
}

function shorten(p: Plan, s: Stair, rect: RectOf, keep: Rect[]): Stair | null {
  const [fx, fz] = yawForward(s.yaw);
  for (let cut = 0.15; s.run - cut >= (s.back ? 1.8 : 1.3); cut += 0.15) {
    const run = s.run - cut, st: Stair = { ...s, run, rise: Math.min(run * 0.65, s.back ? p.height * 0.48 : p.height - 0.4), o: [s.o[0] + fx * cut, s.o[1] + fz * cut], at: [s.at[0] + fx * cut, s.at[1] + fz * cut] };
    if (!keep.some((q) => hits(q, rect(st, 0.05)))) return st;
  }
  return null;
}

export function clearFlights(p: Plan, flights: Stair[], rect: RectOf): Stair[] {
  return flights.map((s) => {
    const r = p.rooms[s.link?.room];
    if (!r || r.kind !== 'stairs' || !r.doors.length) return s;
    for (const depth of [1, 0.75]) {
      const keep = landings(r, depth);
      if (!keep.some((q) => hits(q, rect(s, 0.05)))) return s;
      const cut = shorten(p, s, rect, keep);
      if (cut && cut.run >= s.run * 0.75) return cut;
      const alt = find(p, s, r, rect, keep);
      if (alt && (!cut || alt.run > cut.run)) return alt;
      if (cut) return cut;
    }
    return s;
  });
}
