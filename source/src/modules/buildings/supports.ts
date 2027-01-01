import type { Road, XZ } from '../../core/data.ts';
import { isDrivable, yawForward } from '../../core/geo.ts';
import { inPiece, outside, union } from './carve.ts';
import type { Columns } from './fields.ts';
import { postCanopy } from './fixes/city-canopy-posts.ts';
import { inLoggia } from './fixes/loggia.ts';
import { clearWalks } from './lead-facades/clear-walks.ts';
import { remember } from './gameplay/keep.ts';
import { SURF, pt2, type Surf } from './mesh.ts';
import { inMass, isOpen, type City, type Colonnade, type Mass, type Model, type Wall } from './model.ts';
import { drivesNear, isPassage, markedDrives, waysNear, type Shade } from './place.ts';
import { segDist, type Edge } from './poly.ts';
import { material, num } from './style.ts';
import { stepPosts } from './lead-facades/drive-posts.ts';
import { openRow } from './gameplay/passages.ts';

interface Bay { mi: number; w: Wall; s0: number; s1: number; top: number; edge: number; shade?: Shade; road: boolean }

const FREE = /^(pilotis|colonnade|portico|porch_posts)$/;
const bodies = (m: Model) => m.masses.filter((q) => q.grounded && !isOpen(q) && q.area >= 3 && m.arch !== 'canopy');

function openAt(m: Model, solid: Mass[], x: number, z: number) {
  for (const q of solid) if (inMass(q, x, z) && !m.detail![m.masses.indexOf(q)].hollows?.some((h) => h.pieces.some((k) => inPiece(k, x, z)))) return false;
  return true;
}

function reachIn(m: Model, solid: Mass[], b: Bay, s: number) {
  if (b.shade) return b.shade.depth;
  const q = m.masses[b.mi], hs = m.detail![b.mi].hollows, limit = Math.hypot(q.box.maxX - q.box.minX, q.box.maxZ - q.box.minZ);
  let d = 0.25;
  for (; d < limit; d += 0.25) {
    const [x, z] = pt2(b.w.e, s, -d);
    if (!inMass(q, x, z) || !openAt(m, solid, x, z) || (q.grounded && !isOpen(q) && m.arch !== 'canopy' && !hs?.some((h) => h.pieces.some((k) => inPiece(k, x, z))))) break;
  }
  return d;
}

function baysOf(m: Model): Bay[] {
  const out: Bay[] = [], solid = bodies(m);
  m.masses.forEach((q, mi) => {
    const D = m.detail![mi], roof = D.style.arch === 'canopy';
    if (roof || (!q.grounded && q.y0 - m.base >= 2)) {
      const top = roof ? q.y1 - (D.roof.faces.length ? 0.15 : 0.4) : q.y0;
      if (top - Math.max(q.grounded ? q.y0 : m.base, q.foot) < 2) return;
      for (const w of D.walls) {
        if (w.ring || w.e.len < 2) continue;
        const n = Math.ceil(w.e.len / 0.5), step = w.e.len / n;
        let from = -1;
        for (let i = 0; i <= n; i++) {
          const s = (i + 0.5) * step;
          const ok = i < n && openAt(m, solid, ...pt2(w.e, s, -0.7)) && openAt(m, solid, ...pt2(w.e, s, 0.5));
          if (ok && from < 0) from = i * step;
          else if (!ok && from >= 0) { if (i * step - from >= 2) out.push({ mi, w, s0: from, s1: i * step, top, edge: 0, road: false }); from = -1; }
        }
      }
    }
    for (const w of D.walls) {
      const fit = w.fit;
      if (!fit) continue;
      for (const p of fit.portals) {
        const shut = union(w.runs.filter((r) => r.hide > q.y0 + 0.5).map((r): [number, number] => [r.s0, r.s1]));
        const h = D.hollows?.find((k) => k.pieces.some((c) => inPiece(c, ...pt2(w.e, (p.s0 + p.s1) / 2, -0.5))));
        for (const [s0, s1] of outside(p.s0, p.s1, shut)) if (s1 - s0 >= 2 && !p.arch) out.push({ mi, w, s0, s1, top: p.top, edge: 0, road: !!h?.road });
      }
      for (const k of fit.shades) if (k.kind === 'canopy' && !k.curved && k.depth >= 1) out.push({ mi, w, s0: k.s0, s1: k.s1, top: k.y, edge: k.depth, shade: k, road: false });
    }
  });
  for (const o of m.doors!) if (o.shade && o.shade.kind === 'canopy' && !o.shade.curved && o.shade.depth >= 1) out.push({ mi: o.mass, w: o.wall, s0: o.shade.s0, s1: o.shade.s1, top: o.shade.y, edge: o.shade.depth, shade: o.shade, road: false });
  return out;
}

const fin = Number.isFinite;
const pinned = (c: Columns): XZ | undefined => (Array.isArray(c.at) && fin(c.at[0]) && fin(c.at[1]) ? c.at : undefined);
export const isPinned = (c: Columns) => !!c && typeof c.kind === 'string' && (!!pinned(c) || fin(c.part));

function throughWays(city: City, m: Model): Road[] {
  const ways = waysNear(city, m.box);
  const roofs = m.masses.filter((q, i) => m.detail![i].style.arch === 'canopy' || (!q.grounded && q.y0 - m.base >= 2));
  if (!roofs.length) return ways;
  const b = { minX: Math.min(...roofs.map((q) => q.box.minX)), maxX: Math.max(...roofs.map((q) => q.box.maxX)), minZ: Math.min(...roofs.map((q) => q.box.minZ)), maxZ: Math.max(...roofs.map((q) => q.box.maxZ)) };
  const under = (road: Road) => {
    for (let i = 1; i < road.points.length; i++) {
      const [x, z] = road.points[i - 1], dx = road.points[i][0] - x, dz = road.points[i][1] - z;
      if (Math.max(x, x + dx) < b.minX || Math.min(x, x + dx) > b.maxX || Math.max(z, z + dz) < b.minZ || Math.min(z, z + dz) > b.maxZ) continue;
      const l = Math.hypot(dx, dz);
      for (let t = 0.5; t < l; t += 1) if (roofs.some((q) => inMass(q, x + (dx * t) / l, z + (dz * t) / l))) return true;
    }
    return false;
  };
  return [...ways, ...drivesNear(city, b).filter(under)];
}

function inWay(ways: Road[], x: number, z: number, r: number) {
  return ways.some((road) => {
    const W = road.width > 0 ? road.width : 2, keep = (isDrivable(road) ? (isPassage(road) ? Math.min(W / 2, 3.5) : 1.6) : Math.min(1.1, W / 2)) + r;
    for (let i = 1; i < road.points.length; i++) if (segDist(x, z, road.points[i - 1], road.points[i]).d < keep) return true;
    return false;
  });
}

function dodge(at: number[], lo: number, hi: number, gap: number, blocked: (s: number) => boolean) {
  const out: number[] = [];
  at.forEach((s, i) => {
    if (!blocked(s)) { out.push(s); return; }
    const reach = Math.min(6, Math.max(1.5, gap * 0.75)), prev = out[out.length - 1] ?? -Infinity, next = at[i + 1] ?? Infinity;
    for (let d = 0.2; d <= reach; d += 0.2) for (const t of i && i === at.length - 1 ? [s + d, s - d] : [s - d, s + d]) {
      if (t >= lo && t <= hi && t - prev >= 1 && next - t >= 1 && !blocked(t)) { out.push(t); return; }
    }
  });
  return out;
}

function row(city: City, m: Model, solid: Mass[], b: Bay, src: Columns, ways: Road[]): Colonnade | undefined {
  const kind = src.kind.toLowerCase(), e = b.w.e, st = b.w.style, L = b.s1 - b.s0, mid = (b.s0 + b.s1) / 2, spot = pinned(src);
  const reach = reachIn(m, solid, b, mid), ground = city.groundY(...pt2(e, mid, b.edge - Math.min(1, reach / 2)));
  const q = m.masses[b.mi], y0 = isOpen(q) ? q.y0 + 0.1 : ground, h = b.top - y0;
  if (h < 1.8 || reach < 0.7) return undefined;
  const r = Math.min(reach / 2, (num(src.diameter, 0.1, 3) ?? (kind === 'porch_posts' ? 0.2 : kind === 'pilotis' ? 0.4 : Math.min(1, Math.max(0.3, h / 9)))) / 2);
  const asked = spot ? b.edge - ((spot[0] - e.a[0]) * e.nx + (spot[1] - e.a[1]) * e.nz) : r + 0.25;
  const inset = Math.min(Math.max(r + 0.05, asked), Math.max(r + 0.05, reach - r - 0.05));
  const out = b.edge - inset, span = Math.max(0, L - 2 * (r + 0.15));
  let gap = num(src.spacing, r * 2 + 0.3, 30) ?? (kind === 'pilotis' ? 5 : kind === 'porch_posts' ? 3 : Math.max(2.4, h * 0.4));
  const count = Math.round(num(src.count, 1, 80) ?? 0);
  const n = count || Math.max(L < 4 ? 1 : 2, Math.floor(span / gap) + 1);
  if (n > 1) gap = Math.min(src.spacing === undefined && count ? span / (n - 1) : gap, span / (n - 1));
  const len = gap * (n - 1), lo = b.s0 + r + 0.15 + len / 2, hi = Math.max(lo, b.s1 - r - 0.15 - len / 2);
  const along = typeof src.along === 'number' && src.along >= 0 && src.along <= 1 ? src.along : 0.5;
  const c = Math.min(hi, Math.max(lo, spot ? (spot[0] - e.a[0]) * e.tx + (spot[1] - e.a[1]) * e.tz : b.s0 + along * L));
  let at = Array.from({ length: n }, (_, i) => c - len / 2 + i * gap);
  if (!spot) at = dodge(at, b.s0 + r, b.s1 - r, gap, (s) => {
    const [x, z] = pt2(e, s, out);
    return inWay(ways, x, z, r) || m.doors!.some((o) => {
      const f = o.wall.e, dx = x - f.a[0], dz = z - f.a[1], ahead = dx * f.nx + dz * f.nz;
      return ahead > 0 && ahead < 2.5 && Math.abs(dx * f.tx + dz * f.tz - o.s) < Math.min(o.w, 3) / 2 + r;
    });
  });
  if (spot && !b.shade) at = clearWalks(at, e, out, r, b.s0 + r, b.s1 - r, ways.filter(isPassage), ([x, z]) => openAt(m, solid, x, z) && inMass(q, x, z));
  at = at.filter((s) => openAt(m, solid, ...pt2(e, s, out)));
  if (!at.length) return undefined;
  const trad = st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic';
  const order = typeof src.order === 'string' ? src.order : trad && (kind === 'portico' || kind === 'colonnade') ? 'doric' : 'square';
  const fb: Surf = kind === 'pilotis' ? { s: SURF.concrete, c: 0xa8a49b } : st.trim;
  return { src, kind, mass: b.mi, wall: b.w, at, y0, h, r, out, order, surf: material(src.material, src.color, fb), pediment: false, under: true };
}

function supportFor(city: City, m: Model, bays: Bay[], src: Columns, usual: Colonnade | undefined, taken: Bay[], ways: Road[]): { col: Colonnade; bay: Bay } | undefined {
  const kind = src.kind.toLowerCase(), spot = pinned(src), named = isPinned(src);
  if (!named && !FREE.test(kind)) return undefined;
  if (!named && kind !== 'pilotis' && !usual && m.arch !== 'canopy' && !m.masses.some(isOpen)) return undefined;
  const [nx, nz] = fin(src.yaw) ? yawForward(src.yaw!) : m.front!, solid = bodies(m);
  const want = num(src.height, 1.5, 40), gap = num(src.spacing, 0.5, 30) ?? 0, count = num(src.count, 1, 80) ?? 0, need = count > 1 ? gap * (count - 1) : 0;
  const ranked: [number, Bay][] = [];
  for (const b of bays) {
    if (!named && taken.includes(b)) continue;
    const e = b.w.e, L = b.s1 - b.s0, k = e.nx * nx + e.nz * nz, [x, z] = pt2(e, (b.s0 + b.s1) / 2, b.edge);
    if (fin(src.part) && m.masses[b.mi].part !== src.part) continue;
    let score = Math.min(L, 60) + k * 20 + ((x - m.c[0]) * nx + (z - m.c[1]) * nz) * 0.3;
    if (spot) {
      const dx = spot[0] - e.a[0], dz = spot[1] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, inside = b.edge - o;
      const off = s < b.s0 ? b.s0 - s : s > b.s1 ? s - b.s1 : 0;
      if (off > 3 || inside < -3 || inside > reachIn(m, solid, b, Math.min(b.s1 - 0.3, Math.max(b.s0 + 0.3, s))) + 1) continue;
      if (fin(src.yaw) && k < 0.6) continue;
      score = -Math.abs(inside) - off * 3 + k;
    } else {
      if ((fin(src.yaw) || !named) && k < 0.6) continue;
      if (!named) {
        if (b.shade || b.road) continue;
        const clear = b.top - m.base, miss = want === undefined ? 0 : Math.abs(clear - want);
        if (miss > Math.max(want !== undefined && kind !== 'pilotis' ? 0.6 : 1, clear * 0.12) || L < Math.max(need * 0.6, count * 1.5)) continue;
        if (m.arch !== 'canopy') {
          const q = m.masses[b.mi];
          if (m.masses.filter((o) => o.grounded && o.area < 4 && Math.abs(o.y1 - b.top) < 0.6 && inMass(q, (o.box.minX + o.box.maxX) / 2, (o.box.minZ + o.box.maxZ) / 2)).length >= 2 && !q.grounded) continue;
          if (kind !== 'pilotis') {
            if (want === undefined && !isOpen(q)) continue;
            if (usual) {
              const near = usual.at.filter((s) => { const p = pt2(usual.wall.e, s, usual.out); return inMass(q, ...p) || Math.hypot(p[0] - x, p[1] - z) < L / 2 + 1; }).length;
              if (near < usual.at.length / 2) continue;
            }
          } else if (isOpen(q) || (want === undefined && clear > 8)) continue;
        }
        score -= miss * 10;
      }
    }
    ranked.push([score, b]);
  }
  ranked.sort((a, b) => b[0] - a[0]);
  for (const [, b] of ranked) { const col = row(city, m, solid, b, src, ways); if (col) return { col, bay: b }; }
  return undefined;
}

export class Supports {
  private bays?: Bay[];
  private lane?: Road[];
  private ways() { return (this.lane ??= throughWays(this.city, this.m)); }
  private taken: Bay[] = [];
  private city: City;
  private m: Model;
  constructor(city: City, m: Model) { this.city = city; this.m = m; remember(city, m); }
  place(src: Columns, usual?: Colonnade): Colonnade | undefined {
    const m = this.m, named = isPinned(src);
    if (!named && !FREE.test(src.kind.toLowerCase())) return undefined;
    if (!named && m.arch !== 'canopy' && m.masses.every((q) => q.grounded && !isOpen(q)) && !m.detail!.some((d) => d.hollows)) return undefined;
    const hit = supportFor(this.city, m, (this.bays ??= baysOf(m)), src, usual, this.taken, this.ways());
    if (!hit) return undefined;
    const { col, bay } = hit, e = col.wall.e;
    this.taken.push(bay);
    if (bay.shade) bay.shade.posts = [];
    for (const h of m.detail![col.mass].hollows ?? []) h.posts = h.posts.filter(([x, z]) => {
      const s = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
      return !(s > bay.s0 && s < bay.s1 && Math.abs((x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz) < 1.5);
    });
    return col;
  }
  pin() {
    const list = Array.isArray(this.m.b.columns) ? this.m.b.columns.filter(isPinned).slice(0, 32) : [];
    for (const src of list) { const k = inLoggia(this.city, this.m, src) ?? this.place(src); if (k) this.m.columns!.push(k); }
  }
  markWays() {
    const m = this.m;
    if (!m.detail!.some((d) => d.style.arch === 'canopy')) return;
    const ways = this.ways();
    if (ways.length) m.inWay = (x, z) => inWay(ways, x, z, 0.15);
  }
  clearWays(k: Colonnade, s0: number, s1: number) {
    openRow(this.m, k, s0, s1);
    const ways = waysNear(this.city, this.m.box);
    if (!ways.length || k.out < 0.6) return;
    const moved = dodge(k.at, s0 + k.r, s1 - k.r, k.at.length > 1 ? k.at[1] - k.at[0] : 3, (s) => inWay(ways, ...pt2(k.wall.e, s, k.out), k.r));
    if (moved.length) k.at = moved;
  }
  clearPosts() {
    postCanopy(this.city, this.m);
    const m = this.m, ways = markedDrives(this.city, m.box);
    if (m.inWay) stepPosts(this.city, m, this.ways());
    if (!ways.length) return;
    const clear = (e: Edge, k: Shade) => { if (k.posts.length) k.posts = dodge(k.posts, k.s0 + 0.3, k.s1 - 0.3, 6, (s) => inWay(ways, ...pt2(e, s, k.depth - 0.3), 0.2)); };
    for (const d of m.detail!) for (const w of d.walls) if (w.fit) for (const k of w.fit.shades) clear(w.e, k);
    for (const o of m.doors!) if (o.shade) clear(o.wall.e, o.shade);
  }
}
