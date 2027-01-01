
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG } from '../catalog.ts';
import type { Item } from '../furnish.ts';
import { clamp, inPoly } from '../geom.ts';
import type { Choice } from '../match.ts';
import { ownerOf } from '../v2/claimed.ts';
import { HALF, type Cut, type Plan, type PRoom } from '../plan.ts';

const SKIN = 0.005;
const SLACK = 0.035, BARE = 0.08;

interface Run { o: XZ; u: XZ; n: XZ; len: number; cuts: Cut[] }
interface Pose { x: number; z: number; yaw: number; y: number }

export function wallMounted(it: Item & { fix?: string }, chosen?: Map<string, Choice>) {
  if (it.y < 0.1 || it.solid || it.seat || it.ownLamp || it.fix || it.parts) return false;
  const c = it.model ? chosen?.get(it.model) : undefined;
  if (c) return c.e.scale?.origin === 'wall' && !c.lift && !c.def.hang && it.d < 0.8;
  return it.kind !== 'computer' && CATALOG[it.kind]?.y !== undefined;
}

function runsOf(r: PRoom): Run[] {
  const pieces: Run[] = [];
  for (const w of r.walls) {
    const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF;
    const n: XZ = [-w.dz * sg, w.dx * sg], u: XZ = [w.dx * sg, w.dz * sg], s = sg > 0 ? w.a : w.b;
    pieces.push({
      o: [s[0] + n[0] * off, s[1] + n[1] * off], u, n, len: w.len,
      cuts: w.cuts.map((c) => (sg > 0 ? c : { ...c, t0: w.len - c.t1, t1: w.len - c.t0 })),
    });
  }
  const runs: Run[] = [];
  for (const p of pieces) {
    let cur = p;
    for (let i = runs.length - 1; i >= 0; i--) {
      const q = runs[i];
      if (q.n[0] * cur.n[0] + q.n[1] * cur.n[1] < 0.9999 || Math.abs(ahead(q, cur.o[0], cur.o[1])) > 0.01) continue;
      const t = along(q, cur.o[0], cur.o[1]);
      if (t > q.len + 0.02 || t + cur.len < -0.02) continue;
      const [a, b, s] = t >= 0 ? [q, cur, t] : [cur, q, -t];
      cur = { ...a, len: Math.max(a.len, s + b.len), cuts: [...a.cuts, ...b.cuts.map((c) => ({ ...c, t0: c.t0 + s, t1: c.t1 + s }))] };
      runs.splice(i, 1);
    }
    runs.push(cur);
  }
  return runs;
}
const along = (q: Run, x: number, z: number) => (x - q.o[0]) * q.u[0] + (z - q.o[1]) * q.u[1];
const ahead = (q: Run, x: number, z: number) => (x - q.o[0]) * q.n[0] + (z - q.o[1]) * q.n[1];

function bare(q: Run, t: number, w: number, y: number, h: number, pad = 0) {
  const a = t - w / 2 - pad, b = t + w / 2 + pad;
  let miss = Math.max(0, -a) + Math.max(0, b - q.len);
  for (const c of q.cuts) if (c.y0 < y + h - 0.02 && c.y1 > y + 0.02) miss += Math.max(0, Math.min(b, c.t1) - Math.max(a, c.t0));
  return miss;
}

function behind(runs: Run[], it: Item) {
  const [fx, fz] = yawForward(it.yaw);
  let best: { q: Run; t: number; gap: number } | null = null;
  for (const q of runs) {
    if (q.n[0] * fx + q.n[1] * fz < 0.9) continue;
    const t = along(q, it.x, it.z), gap = ahead(q, it.x, it.z) - it.d / 2;
    if (t < 0 || t > q.len || gap < -0.4) continue;
    if (!best || gap < best.gap) best = { q, t, gap };
  }
  return best;
}

function clash(a: Pose & { w: number; h: number; d: number }, b: Item, pad: number, reach: number) {
  if (b.y > a.y + a.h - 0.03 || b.y + b.h < a.y + 0.03 || b.h < 0.1) return false;
  const dx = b.x - a.x, dz = b.z - a.z;
  if (Math.abs(dx) + Math.abs(dz) > (a.w + a.d + b.w + b.d) / 2 + 1) return false;
  const c = Math.cos(a.yaw), s = Math.sin(a.yaw), turn = b.yaw - a.yaw, ct = Math.abs(Math.cos(turn)), st = Math.abs(Math.sin(turn));
  const side = dx * c - dz * s, fwd = -(dx * s + dz * c), hs = (ct * b.w + st * b.d) / 2, hf = (st * b.w + ct * b.d) / 2;
  return Math.abs(side) < a.w / 2 + hs + pad && fwd + hf > -a.d / 2 - 0.05 && fwd - hf < a.d / 2 + reach;
}

const tied = (it: Item) => it.kind === 'mirror' || /hood|extractor/.test(`${it.src ?? ''} ${it.model ?? ''}`);
const focal = (it: Item, r: PRoom) => it.kind === 'screen' || it.kind === 'menu' || (['whiteboard', 'chalkboard', 'wall_tv'].includes(it.kind) && ['classroom', 'lecture', 'theater', 'worship', 'apartment', 'living'].includes(r.kind));

const decor = (it: Item & { fix?: string }, chosen?: Map<string, Choice>) => /^(art|poster|board|clock|whiteboard|chalkboard|wall_tv|screen)$/.test(it.kind) && wallMounted(it, chosen)
  || (it.y > 0.5 && !it.solid && it.d < 0.2 && /^(labgear:(sketch|paper)|academic:display|widemeet:screen)/.test(it.src ?? ''));
const DRESS = 0.12;
const TALL = /^(bookshelf|stacks|wardrobe|fridge|cabinet|lockers|vending|cooler|shelf|wall_shelf|rack|fume_hood|server_rack|gondola|display_case|shower|stall|tv)$/;

const tall = (o: Item) => TALL.test(o.kind) || (o.kind === 'custom' && o.solid && o.h > 1.4 && o.d > 0.3);

function hidden(a: Pose & { w: number; h: number; d: number }, others: Item[]) {
  const c = Math.cos(a.yaw), s = Math.sin(a.yaw);
  let n = 0;
  for (let k = 0; k < 5; k++) {
    const u = ((k + 0.5) / 5 - 0.5) * a.w * 0.9;
    if (others.some((o) => {
      if (o.y > 0.3 || o.parts || !tall(o) || Math.min(o.y + o.h, a.y + a.h) - a.y < a.h * 0.5) return false;
      const dx = o.x - a.x, dz = o.z - a.z, turn = o.yaw - a.yaw, ct = Math.abs(Math.cos(turn)), st = Math.abs(Math.sin(turn));
      const side = dx * c - dz * s - u, fwd = -(dx * s + dz * c), hs = (ct * o.w + st * o.d) / 2, hf = (st * o.w + ct * o.d) / 2;
      return Math.abs(side) < hs && fwd + hf > -a.d / 2 && fwd - hf < a.d / 2 + 0.3;
    })) n++;
  }
  return n >= 2;
}

export function mountOnWalls(plan: Plan, chosen?: Map<string, Choice>) {
  const by = plan.rooms.map((): Item[] => []);
  for (const it of plan.items) by[it.room]?.push(it);
  const gone = new Set<Item>();
  by.forEach((items, i) => {
    const r = plan.rooms[i];
    const owned = !!ownerOf(plan, i);
    if (Array.isArray(r.src.furniture) || r.src.kind === 'stage' || !r.walls.length) return;
    const hung = items.filter((it) => (owned ? decor(it, chosen) : wallMounted(it, chosen) || decor(it, chosen)));
    if (owned && r.kind === 'gallery') return;
    if (!hung.length) return;
    const runs = runsOf(r), loose: { it: Item; was: ReturnType<typeof behind>; hid: boolean }[] = [];
    const high = items.filter((o) => o.y <= 0.3 && o.h > 1 && tall(o));
    for (const it of hung) {
      if (it.y + it.h > r.h) it.y = Math.max(0.1, r.h - it.h - 0.05);
      const was = behind(runs, it), hid = decor(it, chosen) && hidden(it, high);
      const flush = was && (owned ? Math.abs(was.gap) <= DRESS : Math.abs(was.gap) <= SLACK);
      if (was && flush && bare(was.q, was.t, it.w, it.y, it.h) <= (owned ? Math.min(0.2, it.w * 0.15) : Math.min(BARE, it.w * 0.08))) {
        if (hid) loose.push({ it, was, hid });
        continue;
      }
      if ((!was || was.gap > 0.7) && items.some((o) => o !== it && o.y < 0.1 && o.y + o.h > it.y + it.h * 0.8 && /partition|column|pillar|backdrop/.test(o.kind) && clash({ ...it, d: it.d + 0.3 }, o, 0, 0))) continue;
      if (owned && (!was || was.gap > DRESS) && items.some((o) => o !== it && o.y < 0.1 && o.y + o.h > it.y + it.h * 0.8 && !tall(o) && clash({ ...it, d: it.d + 0.3 }, o, 0, 0))) continue;
      loose.push({ it, was, hid });
    }
    const waiting = new Set(loose.map((l) => l.it));
    for (const { it, was, hid } of loose) {
      waiting.delete(it);
      const skin = owned && was && was.gap > SKIN && was.gap <= DRESS ? was.gap : SKIN;
      const pose = (q: Run, t: number): Pose => {
        const d = it.d / 2 + skin;
        return { x: q.o[0] + q.u[0] * t + q.n[0] * d, z: q.o[1] + q.u[1] * t + q.n[1] * d, yaw: yawFromDir(q.n[0], q.n[1]), y: it.y };
      };
      const others = items.filter((o) => o !== it && !gone.has(o) && !waiting.has(o) && o.h > 0.1);
      const free = (p: Pose, strict: boolean) => {
        const box = { ...p, w: it.w, h: it.h, d: it.d };
        if (decor(it, chosen) && hidden(box, high)) return false;
        return !others.some((o) => (o.y >= 0.1 && !o.solid ? clash(box, o, strict ? 0.1 : 0, 0.1) : strict && clash(box, o, 0.05, 0.3)));
      };
      if (!hid && was && was.gap < 0.7 && bare(was.q, was.t, it.w, it.y, it.h) <= Math.min(BARE, it.w * 0.08)) {
        const p = pose(was.q, was.t);
        if (free(p, false)) { Object.assign(it, p); continue; }
      }
      const [fx, fz] = yawForward(it.yaw), fixed = tied(it), front = fixed || focal(it, r), far = fixed ? 0.5 : 6;
      const find = (strict: boolean) => {
        const spots: { p: Pose; q: Run; cost: number }[] = [], edge = it.w / 2 + 0.1;
        for (const q of runs) {
          if (q.len < edge * 2 || Math.abs(ahead(q, it.x, it.z)) > far) continue;
          const same = q.n[0] * fx + q.n[1] * fz > 0.9, t0 = clamp(along(q, it.x, it.z), edge, q.len - edge);
          if (front && !same) continue;
          for (let k = 0; k <= far / 0.25; k++) for (const sg of k ? [1, -1] : [1]) {
            const t = t0 + sg * k * 0.25;
            if (t < edge - 1e-6 || t > q.len - edge + 1e-6 || bare(q, t, it.w, it.y, it.h, 0.1) > 0) continue;
            const p = pose(q, t), cost = Math.hypot(p.x - it.x, p.z - it.z) + (same ? 0 : 1);
            if (cost <= far + (front ? 0 : 1)) spots.push({ p, q, cost });
          }
        }
        spots.sort((a, b) => a.cost - b.cost);
        return spots.find(({ p, q }) => free(p, strict) && [-0.45, 0.45].every((k) => inPoly(r.poly, p.x + q.u[0] * it.w * k + q.n[0] * 0.3, p.z + q.u[1] * it.w * k + q.n[1] * 0.3))
          && !r.doors.some((d) => d.kind !== 'open' && d.a === r.i && it.y < d.h && Math.hypot(d.at[0] - p.x, d.at[1] - p.z) < Math.min(d.w, 1.1) + it.w / 2)
          && !plan.links.some((l) => l.room === r.i && Math.hypot(l.at[0] - p.x, l.at[1] - p.z) < 1.5 + it.w / 2))?.p;
      };
      let got = find(true);
      if (!got && hid) got = find(false);
      if (!got && hid && it.w > 1.2 && /labgear|board/.test(`${it.kind} ${it.src ?? ''}`)) {
        const w = it.w;
        it.w = w * 0.65;
        got = find(true) ?? find(false);
        if (!got) it.w = w;
      }
      if (!got && it.w > 2.4 && /whiteboard|chalkboard|screen|mirror|menu/.test(it.kind)) {
        const w = it.w;
        it.w = w * 0.65;
        got = find(true) ?? find(false);
        if (!got) it.w = w;
      }
      if (got) Object.assign(it, got);
      else if (!hid || /^(art|poster|board|clock)$/.test(it.kind) || /^labgear:/.test(it.src ?? '')) gone.add(it);
    }
  });
  if (gone.size) plan.items = plan.items.filter((it) => !gone.has(it));
}
