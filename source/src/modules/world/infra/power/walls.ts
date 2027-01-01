import type { Building } from '../../../../core/data.ts';
import { layFacade } from '../../../buildings/build.ts';
import { MeshBuf, SURF } from '../../../buildings/mesh.ts';
import { inMass, isOpen, type City, type Model, type Wall } from '../../../buildings/model.ts';
import { MODE, TRIM, isGlassy, type Win } from '../../../buildings/style.ts';

export type Seat = [x: number, z: number, y: number, yaw: number];

interface Patch { s0: number; s1: number; y0: number; y1: number }
const GLAZED = new Set<number>([SURF.glass, SURF.glass_grid, SURF.panel_translucent, SURF.door, SURF.louver, SURF.lamp]);
const PLAIN = /^(house|apartment|georgian|utility|shed)$/;

export function servable(b: Building) {
  if (b.landmark || b.name || !/^(house|residential)$/.test(b.kind) || b.height > 13 || (b.parts?.length ?? 0) > 4) return false;
  const f = b.facade;
  return !f || ![f, f.ground, ...Object.values(f.sides ?? {})].some((q) => q && (isGlassy(q.material) || /ribbon|curtain|storefront/.test(q.windowStyle ?? '') || (q.glazing ?? 0) > 0.45));
}

const skin = new MeshBuf(1024), hang = new MeshBuf(1024), porch = new MeshBuf(512);
function fresh(m: MeshBuf) { m.nv = m.ni = 0; m.cuts = null; m.col = 0xffffff; m.surf = m.bay = m.style = 0; return m; }

function openingsOf(m: Model, mi: number, w: Wall): { busy: Patch[]; solid: Patch[]; glass: number } {
  const d = m.detail![mi], e = w.e, wins: (Win | undefined)[] = [undefined], q = m.masses[mi];
  const id = (x: Win | undefined) => (x && x.mode !== MODE.none ? wins.push(x) - 1 : 0);
  for (const st of d.ids.keys()) d.ids.set(st, [id(st.win), id(st.ground?.win), id(st.top?.win)]);
  for (const p of w.fit?.panels ?? []) p.id = id(p.win);
  layFacade(m, mi, w, fresh(skin), fresh(hang), fresh(porch), { id: (_, x) => id(x) });
  const busy: Patch[] = [], solid: Patch[] = [];
  let glass = 0;
  const read = (buf: MeshBuf, kind: number) => {
    const f = buf.f;
    for (let t = 0; t < buf.ni; t += 3) {
      const I = [buf.idx[t] * 10, buf.idx[t + 1] * 10, buf.idx[t + 2] * 10];
      let s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity, o0 = Infinity, o1 = -Infinity, u0 = Infinity, v0 = Infinity;
      for (const i of I) {
        const dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
        s0 = Math.min(s0, s); s1 = Math.max(s1, s); o0 = Math.min(o0, o); o1 = Math.max(o1, o);
        y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]); u0 = Math.min(u0, f[i + 6]); v0 = Math.min(v0, f[i + 7]);
      }
      if (o1 < -1.5 || o0 > 4 || y0 > q.y1) continue;
      const surf = buf.c[(I[0] / 10) * 4 + 3], out = f[I[0] + 3] * e.nx + f[I[0] + 5] * e.nz;
      const win = wins[f[I[0] + 9]], bw = f[I[0] + 8];
      if (kind === 2) { busy.push({ s0: s0 - 0.3, s1: s1 + 0.3, y0: y0 - 0.3, y1: y1 + 0.3 }); continue; }
      if (win && bw > 0 && win.floorH > 0.1) {
        if (Math.abs(f[I[0] + 1] - f[I[1] + 1]) < 1e-3 && f[I[0] + 1] < f[I[2] + 1] - 1e-3 && out > 0.9) {
          const cont = (win.mode === MODE.ribbon || win.mode === MODE.curtain) && win.lift !== -2, half = cont ? bw / 2 : Math.min(win.w, bw) / 2;
          const side = win.trimBits & TRIM.shutters ? 0.15 + Math.max(0, Math.min(half * 0.9, 0.5, (bw - win.w) / 2 - 0.15)) : win.trimBits & (TRIM.surround | TRIM.lintel | TRIM.sill) ? 0.18 : 0.06;
          const above = win.trimBits & (TRIM.lintel | TRIM.keystone | TRIM.transom) ? 0.35 : 0.15;
          for (let k = Math.floor(u0 / bw + 1e-3); k * bw < u0 + s1 - s0 - 1e-3; k++) {
            const mid = s0 + (k + 0.5) * bw - u0;
            for (let r = Math.floor(v0 / win.floorH + 1e-3); r * win.floorH < v0 + y1 - y0 - 1e-3; r++) {
              const lo = y0 - v0 + r * win.floorH + win.sill;
              const p = win.trimBits & TRIM.spandrel ? lo - win.sill : lo, hi = win.trimBits & TRIM.spandrel ? p + win.floorH : lo + win.h;
              const a = Math.max(s0, mid - half), b = Math.min(s1, mid + half), c = Math.max(y0, p), h = Math.min(y1, hi);
              if (b - a < 0.05 || h - c < 0.05) continue;
              glass += (b - a) * (h - c);
              busy.push({ s0: a - side, s1: b + side, y0: c - 0.22, y1: h + above });
            }
          }
        } else if (out <= 0.9 || kind) busy.push({ s0, s1, y0, y1 });
      }
      if (GLAZED.has(surf)) { busy.push({ s0: s0 - 0.15, s1: s1 + 0.15, y0: y0 - 0.15, y1: y1 + 0.15 }); if (surf === SURF.glass || surf === SURF.glass_grid) glass += ((s1 - s0) * (y1 - y0)) / 2; }
      else if (kind === 1) { if (o1 > 0.12) busy.push({ s0, s1, y0, y1 }); }
      else if (o1 - o0 < 0.05 && Math.abs(o1) < 0.08 && out > 0.95) solid.push({ s0, s1, y0, y1 });
      else if (o1 > 0.15) busy.push({ s0, s1, y0, y1 });
    }
  };
  read(skin, 0); read(hang, 1); read(porch, 2);
  for (const o of m.doors ?? []) if (o.wall === w) busy.push({ s0: o.s - Math.max(o.w, o.span || 0) / 2 - 0.4, s1: o.s + Math.max(o.w, o.span || 0) / 2 + 0.4, y0: -1e4, y1: o.ground + o.rise + o.h + 0.8 });
  const F = w.fit;
  if (F) {
    for (const [a, b] of [...w.taken, ...F.crossings]) busy.push({ s0: a, s1: b, y0: -1e4, y1: 1e4 });
    for (const p of F.portals) busy.push({ s0: p.s0 - 0.5, s1: p.s1 + 0.5, y0: -1e4, y1: p.top + 0.5 });
    for (const p of F.balconies) busy.push({ s0: p.s0 - 0.3, s1: p.s1 + 0.3, y0: p.y - 0.5, y1: p.y + p.h + 0.5 });
    for (const p of F.shades) busy.push({ s0: p.s0 - 0.3, s1: p.s1 + 0.3, y0: -1e4, y1: p.y + 0.6 });
    for (const p of [...F.bows, ...F.cuts.filter((c) => !c.coat), ...F.panels.filter((p) => Math.abs(p.depth) > 0.04 || p.glass !== undefined)]) busy.push({ s0: p.s0 - 0.1, s1: p.s1 + 0.1, y0: p.y0, y1: p.y1 });
    for (const p of F.dormers) busy.push({ s0: p.s0 - 0.3, s1: p.s1 + 0.3, y0: -1e4, y1: 1e4 });
    for (const p of F.crests) busy.push({ s0: p.s0, s1: p.s1, y0: p.y - 0.2, y1: 1e4 });
  } else for (const [a, b] of w.taken) busy.push({ s0: a, s1: b, y0: -1e4, y1: 1e4 });
  return { busy, solid, glass };
}

const hits = (l: Patch[], s: number, half: number, y0: number, y1: number) => l.some((p) => p.s0 < s + half && p.s1 > s - half && p.y0 < y1 && p.y1 > y0);

export function seatsOn(city: City, id: string, height = 4.6): Seat[] {
  const m = city.models.get(id);
  if (!m || !servable(m.b) || !PLAIN.test(m.arch) || m.area > 900 || m.area < 45 || m.shops.length || m.tenants.length) return [];
  const detail = city.detail(m);
  if (m.columns?.some((c) => !c.door) || detail.some((d) => d.hollows?.length || d.style.glass !== undefined || d.style.win.mode === MODE.curtain || d.style.win.mode === MODE.ribbon || d.style.ground?.win.mode === MODE.store)) return [];
  const faces: { w: Wall; mi: number; rank: number }[] = [];
  detail.forEach((d, mi) => {
    const q = m.masses[mi];
    if (!q.grounded || isOpen(q) || q.area < 25) return;
    for (const w of d.walls) {
      if (w.ring || w.arc || w.front || w.e.len < 2.5 || w.style.glass !== undefined || !w.runs.some((r) => r.hide === -Infinity)) continue;
      faces.push({ w, mi, rank: -w.e.len + (w.runs.some((r) => r.street) ? 20 : 0) });
    }
  });
  const out: Seat[] = [];
  for (const { w, mi } of faces.sort((a, b) => a.rank - b.rank).slice(0, 6)) {
    const q = m.masses[mi], d = detail[mi], e = w.e;
    const ceiling = Math.min(q.y1, d.roof.eave, d.roof.slab?.y0 ?? Infinity) - 0.75 - (w.style.cornice || 0);
    if (ceiling < q.y0 + 3) continue;
    const { busy, solid, glass } = openingsOf(m, mi, w);
    if (glass > e.len * (q.y1 - q.y0) * 0.4) continue;
    for (const dir of e.len > 7 ? [1, -1] : [1]) for (const r of w.runs) {
      if (r.hide > -Infinity || r.clear < 2) continue;
      for (let i = 0; i * 0.15 <= (r.s1 - r.s0) * (e.len > 7 ? 0.5 : 1) - 0.45; i += 1) {
        const s = dir > 0 ? r.s0 + 0.45 + i * 0.15 : r.s1 - 0.45 - i * 0.15;
        const x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s, base = city.geo.height(x + e.nx * 0.5, z + e.nz * 0.5), y = Math.min(base + height, ceiling);
        if (y < base + 3.1) continue;
        if (hits(busy, s, 0.36, base + 1.1, y + 0.5)) continue;
        if (![y, base + 1.5].every((h) => solid.some((p) => s >= p.s0 && s <= p.s1 && h >= p.y0 && h <= p.y1))) continue;
        if ([0.6, 1.5, 2.5].some((o) => m.masses.some((n) => inMass(n, x + e.nx * o, z + e.nz * o)))) continue;
        out.push([x, z, y, Math.atan2(e.nx, e.nz)]);
        break;
      }
    }
    if (out.length >= 4) break;
  }
  return out;
}
