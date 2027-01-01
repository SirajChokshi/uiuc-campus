import { yawForward, yawFromDir } from '../../core/geo.ts';
import { fuelOf } from '../world/fuel/host.ts';
import type { SignWall, WallPatch } from './api.ts';
import { layFacade } from './build.ts';
import { hasCampus } from './fixes/pc-campus.ts';
import { MeshBuf, SURF } from './mesh.ts';
import { isOpen, resolving, type City, type Front, type Ids, type Model, type Run, type Wall } from './model.ts';
import { MODE, TRIM, type Style, type Win } from './style.ts';

interface Laid { panes: WallPatch[]; solid: WallPatch[] }
const laid = new WeakMap<Wall, Laid>();
let skin: MeshBuf | undefined, rest: MeshBuf | undefined;

function read(b: MeshBuf, w: Wall, wins: (Win | undefined)[], out: Laid) {
  const f = b.f, e = w.e, S = [0, 0, 0], O = [0, 0, 0];
  for (let t = 0; t < b.ni; t += 3) {
    const A = b.idx[t] * 10, B = b.idx[t + 1] * 10, C = b.idx[t + 2] * 10;
    for (let k = 0; k < 3; k++) {
      const i = k === 0 ? A : k === 1 ? B : C, dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1];
      S[k] = dx * e.tx + dz * e.tz; O[k] = dx * e.nx + dz * e.nz;
    }
    const y0 = Math.min(f[A + 1], f[B + 1], f[C + 1]), y1 = Math.max(f[A + 1], f[B + 1], f[C + 1]);
    const o0 = Math.min(O[0], O[1], O[2]), o1 = Math.max(O[0], O[1], O[2]);
    const win = wins[f[A + 9]], bw = f[A + 8];
    if (win && bw > 0.05) {
      if (t + 5 >= b.ni || b.idx[t + 3] !== b.idx[t] || b.idx[t + 4] !== b.idx[t + 2]) continue;
      t += 3;
      if (Math.abs(o0) > 1.5 || f[A + 3] * e.nx + f[A + 5] * e.nz < 0.9 || f[A + 6] === f[B + 6] || win.mode === MODE.parking) continue;
      const wide = (win.mode === MODE.ribbon || win.mode === MODE.curtain) && win.lift !== -2;
      const half = wide ? bw / 2 : Math.min(win.w, bw) / 2 + (win.trimBits & TRIM.shutters ? 0.45 : 0.06);
      const u0 = f[A + 6], base = f[A + 1] - f[A + 7], fh = Math.max(win.floorH, 0.3);
      for (let k = Math.floor(u0 / bw + 1e-3); k * bw < f[B + 6] - 1e-3; k++) {
        const mid = S[0] + (k + 0.5) * bw - u0, s0 = Math.max(S[0], mid - half), s1 = Math.min(S[1], mid + half);
        if (s1 - s0 < 0.05) continue;
        for (let r = Math.floor(f[A + 7] / fh + 1e-3); base + r * fh < y1 - 1e-3; r++) {
          const lo = base + r * fh + win.sill, p = Math.max(y0, lo), q = Math.min(y1, lo + win.h);
          if (q - p > 0.05) out.panes.push({ s0, s1, y0: p - 0.08, y1: q + 0.06 });
        }
      }
      continue;
    }
    const surf = b.c[b.idx[t] * 4 + 3], glass = surf === SURF.glass || surf === SURF.glass_grid;
    const list = o1 > 0.25 && o0 < 1.5 ? out.solid : glass && Math.abs(o0) < 1.5 && f[A + 3] * e.nx + f[A + 5] * e.nz > 0.9 ? out.panes : undefined;
    if (!list) continue;
    const s0 = Math.min(S[0], S[1], S[2]), s1 = Math.max(S[0], S[1], S[2]), last = list[list.length - 1];
    if (!last || last.s0 !== s0 || last.s1 !== s1 || last.y0 !== y0 || last.y1 !== y1) list.push({ s0, s1, y0, y1 });
  }
}

function laidOn(m: Model, mi: number, w: Wall): Laid {
  let got = laid.get(w);
  if (got) return got;
  const d = m.detail![mi], e = w.e, wins: (Win | undefined)[] = [undefined];
  const id = (x: Win | undefined) => (x && x.mode !== MODE.none ? wins.push(x) - 1 : 0);
  const was = new Map<Style, Ids>(d.ids), panels = (w.fit?.panels ?? []).map((p) => [p, p.id] as const);
  for (const st of was.keys()) d.ids.set(st, [id(st.win), id(st.ground?.win), id(st.top?.win)]);
  for (const [p] of panels) p.id = id(p.win);
  const a = (skin ??= new MeshBuf(4096)), b = (rest ??= new MeshBuf(4096));
  a.nv = a.ni = b.nv = b.ni = 0; a.cuts = b.cuts = null; a.col = b.col = 0xffffff; a.surf = b.surf = 0; a.style = a.bay = b.style = b.bay = 0;
  const cover = [{ text: '', center: [e.a[0] + (e.tx * e.len) / 2, e.a[1] + (e.tz * e.len) / 2] as [number, number], yaw: yawFromDir(e.nx, e.nz), width: e.len, bottom: -1e4, top: 1e4, own: [] }];
  const copy = {} as Model;
  for (const key of Object.keys(m) as (keyof Model)[]) if (key !== 'cover') (copy as unknown as Record<string, unknown>)[key] = m[key];
  copy.cover = cover;
  try { layFacade(copy, mi, w, a, b, b, { id: (_, x) => id(x) }); }
  finally { for (const [st, ids] of was) d.ids.set(st, ids); for (const [p, i] of panels) p.id = i; }
  got = { panes: [], solid: [] };
  read(a, w, wins, got); read(b, w, wins, got);
  for (const o of m.doors ?? []) if (o.wall === w) {
    const half = o.w / 2 + 0.15;
    got.solid.push({ s0: Math.min(o.s - half, o.room?.[0] ?? Infinity), s1: Math.max(o.s + half, o.room?.[1] ?? -Infinity), y0: o.ground - 1, y1: o.ground + o.rise + o.h + 0.15 });
  }
  for (const p of w.fit?.portals ?? []) got.solid.push({ s0: p.s0, s1: p.s1, y0: -1e4, y1: p.top });
  const filled = (k: WallPatch) => w.fit!.panels.some((p) => Math.abs(p.depth) <= 0.25 && Math.abs(p.s0 - k.s0) < 0.01 && Math.abs(p.s1 - k.s1) < 0.01);
  for (const k of w.fit?.cuts ?? []) if (!k.coat && !filled(k)) got.solid.push({ s0: k.s0, s1: k.s1, y0: k.y0, y1: k.y1 });
  for (const k of w.fit?.balconies ?? []) got.solid.push({ s0: k.s0, s1: k.s1, y0: k.y - 0.25, y1: k.y + Math.max(1.1, k.h) });
  laid.set(w, got);
  return got;
}

export function signWall(city: City, id: string, at: Front, fronts: Front[], lo: number, hi: number): SignWall | undefined {
  const m = city.models.get(id);
  if (!m || fuelOf(m.b) || hasCampus(m)) return;
  if (resolving.has(m)) throw new Error(`${id} is still being laid out`);
  if (!m.detail) {
    const was = city.fronts;
    city.fronts = (i) => (i === id ? fronts : was(i));
    try { city.detail(m); } finally { city.fronts = was; }
  } else if (m.finish) city.detail(m);
  if (m.site || !m.doors) return;
  const [nx, nz] = yawForward(at.yaw), mid = (lo + hi) / 2;
  const along = (x: number, z: number) => (x - at.center[0]) * nz - (z - at.center[1]) * nx;
  const runs: { mi: number; w: Wall; s0: number; s1: number; gap: number; off: number; top: number }[] = [];
  m.detail!.forEach((d, mi) => {
    const q = m.masses[mi];
    if (isOpen(q) || mid < q.y0 - 0.5 || mid > q.y1) return;
    for (const w of d.walls) {
      const e = w.e, dx = at.center[0] - e.a[0], dz = at.center[1] - e.a[1], off = dx * e.nx + dz * e.nz, gap = Math.abs(off);
      if (w.ring || nx * e.nx + nz * e.nz < 0.95 || gap > 0.6) continue;
      for (const r of w.runs) if (r.hide < mid) {
        const a = along(e.a[0] + e.tx * r.s0, e.a[1] + e.tz * r.s0), b = along(e.a[0] + e.tx * r.s1, e.a[1] + e.tz * r.s1);
        runs.push({ mi, w, s0: Math.min(a, b), s1: Math.max(a, b), gap, off, top: q.y1 - Math.min(w.style.cornice || 0, 0.8) });
      }
    }
  });
  let best: (typeof runs)[number] | undefined;
  for (const r of runs) if (r.s0 <= 0 && r.s1 >= 0 && (!best || r.gap < best.gap)) best = r;
  if (!best || best.w.arc) return;
  const home = best, used = [home], reach = at.width / 2;
  let { s0, s1, top } = home;
  for (let grew = true; grew;) {
    grew = false;
    for (const r of runs) {
      if (used.includes(r) || r.w.arc || Math.abs(r.off - home.off) > 0.1 || r.w.e.nx * home.w.e.nx + r.w.e.nz * home.w.e.nz < 0.999) continue;
      if (s1 < reach && Math.abs(r.s0 - s1) < 0.1) s1 = r.s1;
      else if (s0 > -reach && Math.abs(r.s1 - s0) < 0.1) s0 = r.s0;
      else continue;
      used.push(r); top = Math.min(top, r.top); grew = true;
    }
  }
  const panes: WallPatch[] = [], solid: WallPatch[] = [];
  for (const [w, mi] of new Map(used.map((r) => [r.w, r.mi]))) {
    const e = w.e, o = along(e.a[0], e.a[1]), k = e.tx * nz - e.tz * nx > 0 ? 1 : -1, L = laidOn(m, mi, w);
    const take = (from: WallPatch[], to: WallPatch[]) => {
      for (const p of from) {
        if (p.y1 <= lo || p.y0 >= hi) continue;
        const a = k > 0 ? o + p.s0 : o - p.s1, b = k > 0 ? o + p.s1 : o - p.s0;
        if (b > -reach && a < reach) to.push({ s0: a, s1: b, y0: p.y0, y1: p.y1 });
      }
    };
    take(L.panes, panes); take(L.solid, solid);
  }
  return { s0, s1, top, panes, solid };
}
