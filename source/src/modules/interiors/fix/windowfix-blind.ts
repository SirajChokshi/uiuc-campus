
import { modelled } from '../climb/prep-exteriors.ts';
import type { Building, Facade, XZ } from '../../../core/data.ts';
import { boundsOf, yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { showsZone, treatment } from '../../buildings/build.ts';
import { City, isOpen, type Wall as Shell } from '../../buildings/model.ts';
import { windowPattern } from '../../buildings/style.ts';
import type { Kind } from '../kinds.ts';
import type { Cut, Door, PRoom, Plan, Wall } from '../plan.ts';
import { closedWalls } from './windowfix-blind-shelves.ts';

export { shelveClosedWalls } from './windowfix-blind-shelves.ts';

interface Stretch { a: XZ; tx: number; tz: number; nx: number; nz: number; s0: number; s1: number; y0: number; y1: number }
interface Skin { shut: Stretch[]; lit: Stretch[] }

const DEPTH = 3.5, SQUARE = 0.85;
const SIEBEL = 'osm:way/138519998';

const LIVED = new Set<Kind>(['bedroom', 'dorm', 'living', 'apartment']);

const SHOPS = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'lobby', 'lounge', 'fitness']);

const known = new WeakMap<Ctx, Map<string, Skin | null>>();

const blank = (s: string | undefined) => windowPattern(s) === 'none';
const obj = <T>(o: T | undefined): T | undefined => (o && typeof o === 'object' ? o : undefined);
const sidesOf = (f: Partial<Facade> | undefined) => Object.values(obj(obj(f)?.sides) ?? {}).filter((s) => obj(s));
const anyBlank = (f: Partial<Facade> | undefined) => !!obj(f) && (blank(f!.windowStyle) || blank(obj(f!.ground)?.windowStyle) || blank(obj(f!.top)?.windowStyle) || sidesOf(f).some(anyBlank));

const shopLike = (f: Partial<Facade> | undefined) => !!obj(f) && (windowPattern(f!.windowStyle) === 'storefront' || windowPattern(obj(f!.ground)?.windowStyle) === 'storefront' || (Array.isArray(f!.features) && f!.features.some((k) => /store|shop/i.test(String(k)))));

function partlyBlank(ctx: Ctx, b: Building) {
  const f = obj(b.facade), parts = Array.isArray(b.parts) ? b.parts : [];
  if (blank(f?.windowStyle)) return false;
  if (anyBlank(f) || shopLike(f) || parts.some((p) => anyBlank(p?.facade) || shopLike(p?.facade))) return true;
  return /commerc|retail|mixed|shop|store/.test(b.kind ?? '') || /strip|storefront|retail|podium/.test(b.style ?? '') || !!ctx.data.businesses?.some((s) => s.buildingId === b.id);
}

function replaced(ctx: Ctx, b: Building) {
  const S = ctx.services;
  if (S.heroes?.get?.(b.id) || S.landmarks?.get?.(b.id)) return true;
  return modelled(ctx.assets?.entries, b.id);
}

export function closeBlindSides(ctx: Ctx, b: Building, plan: Plan, base: number, skip: boolean) {
  const f = plan.floor;
  if (skip || f.basement || f.level < 0 || f.under?.length || f.openings?.some((o) => o?.kind === 'window')) return;
  if (b.id === SIEBEL || !b.polygon?.[0]?.length || /stadium|arena|parking|canopy/.test(b.kind ?? '') || !partlyBlank(ctx, b)) return;
  try {
    let all = known.get(ctx);
    if (!all) known.set(ctx, (all = new Map()));
    let skin = all.get(b.id);
    if (skin === undefined) {
      all.set(b.id, (skin = replaced(ctx, b) ? null : skinOf(ctx, b)));
      for (const k of all.keys()) { if (all.size <= 24) break; all.delete(k); }
    }
    if (skin) close(plan, skin, base + f.y);
  } catch (err) { console.warn(`[interiors] could not read the blank walls of ${b.id}`, err); }
}

function skinOf(ctx: Ctx, b: Building): Skin | null {
  const B = boundsOf([...b.polygon[0], ...(b.parts ?? []).flatMap((p) => p?.polygon?.[0] ?? [])]);
  const near = [b, ...ctx.geo.buildingsNear((B.minX + B.maxX) / 2, (B.minZ + B.maxZ) / 2, Math.hypot(B.maxX - B.minX, B.maxZ - B.minZ) / 2 + 15).filter((o) => o.id !== b.id)];
  const city = new City(near, (ctx.data.businesses ?? []).filter((s) => s.buildingId === b.id), ctx.geo), m = city.models.get(b.id);
  if (!m) return null;
  const fronts = (ctx.services.signage?.forBuilding?.(b.id) ?? []).filter((s) => (s.mode === 'full' || s.mode === 'office') && s.center && s.width > 0);
  city.fronts = (k) => (k === b.id ? fronts : []);
  const skin: Skin = { shut: [], lit: [] };
  city.detail(m).forEach((d, i) => {
    const q = m.masses[i];
    if (!q || isOpen(q)) return;
    const own = q.part >= 0 ? obj(b.parts?.[q.part]?.facade) : undefined, main = obj(b.facade);
    const sides = obj(own?.sides) ?? obj(main?.sides);
    for (const w of d.walls) {
      if (w.arc && w.arc.wall === w) continue;
      const st = w.style, side = w.side !== undefined ? obj(sides?.[w.side]) : undefined;
      const rec = (k: 'ground' | 'top') => obj(side?.[k])?.windowStyle ?? (blank(side?.windowStyle) ? side!.windowStyle : obj(own?.[k])?.windowStyle ?? obj(q.facade[k])?.windowStyle);
      const whole = blank(side?.windowStyle ?? q.facade.windowStyle);
      const put = (to: Stretch[], s0: number, s1: number, y0: number, y1: number) => { if (s1 > s0 && y1 > y0) to.push(stretch(w, s0, s1, y0, y1)); };
      const g = st.ground, u0 = q.y0 + (g?.h ?? 0), uy = u0 + st.floors * st.floorH;
      const f0 = b.facade, kept = w.side !== undefined || (st.exact && !!f0?.windowStyle && !(f0.windowStyle === 'storefront' && (!f0.windowWidth || f0.windowWidth >= 2.4)));
      for (const r of w.runs) {
        if (r.own && r.hide >= q.y1 - 0.5) continue;
        const lo = (y: number) => Math.max(y, r.hide);
        const foot = q.grounded ? q.y0 - 3 : q.y0;
        const zone = (glazed: boolean, plain: boolean, y0: number, y1: number) => { if (glazed || plain) put(glazed ? skin.lit : skin.shut, r.s0, r.s1, lo(y0), y1); };
        const taken = w.taken.some(([a, c]) => c > r.s0 && a < r.s1), bare = treatment(m, w, r, taken) === 'blank';
        if (g) {
          const shown = showsZone(m, w, r, taken), upper = !shown && st.floors > 0 && st.floorH <= g.h + 0.01 && (kept || r.s1 - r.s0 > 8) && !!st.win.mode;
          zone(shown ? !!g.win.mode : upper, blank(rec('ground')) || (!shown && !!g.win.mode), foot, u0);
        }
        if (st.floors > 0 || whole) zone(!!st.win.mode && !bare, whole || (bare && !!st.win.mode), g ? u0 : foot, st.top ? uy : q.y1 + 1);
        if (st.top) zone(!!st.top.win.mode && !bare, blank(rec('top')) || (bare && !!st.top.win.mode), uy, q.y1 + 1);
      }
      for (const p of w.fit?.panels ?? []) if (p.win?.mode || p.glass !== undefined) put(skin.lit, p.s0, p.s1, p.y0, p.y1);
      for (const p of w.fit?.bows ?? []) put(skin.lit, p.s0, p.s1, p.y0, p.y1);
      for (const p of w.fit?.balconies ?? []) put(skin.lit, p.s0, p.s1, p.y, p.y + p.h);
      for (const [s0, s1] of w.taken) put(skin.lit, s0, s1, q.y0 - 3, q.y0 + Math.max(g?.h ?? st.floorH, 3.5));
    }
  });
  for (const s of fronts) for (const c of s.cover ?? []) {
    if (!(c.top - c.bottom > 2) || !(c.width > 2)) continue;
    const [nx, nz] = yawForward(c.yaw);
    skin.lit.push({ a: c.center, tx: nz, tz: -nx, nx, nz, s0: -c.width / 2, s1: c.width / 2, y0: c.bottom - 3, y1: c.top });
  }
  return skin.shut.length ? skin : null;
}

const stretch = ({ e }: Shell, s0: number, s1: number, y0: number, y1: number): Stretch => ({ a: e.a, tx: e.tx, tz: e.tz, nx: e.nx, nz: e.nz, s0, s1, y0, y1 });

function close(plan: Plan, skin: Skin, y: number) {
  const F = plan.frame;
  const here = (l: Stretch[]) => l.filter((s) => s.y1 > y && s.y0 < y + 12);
  const shut = here(skin.shut), lit = here(skin.lit);
  if (!shut.length) return;
  const gone = new Set<Door>();
  const meets = (s: Stretch, at: XZ, o: XZ, y0: number, y1: number, half: number) => {
    const over = Math.min(y1, s.y1) - Math.max(y0, s.y0);
    if (over <= 0) return 0;
    const [x, z] = F.toWorld(at[0], at[1]), ox = o[0] * F.c + o[1] * F.s, oz = -o[0] * F.s + o[1] * F.c;
    if (s.nx * ox + s.nz * oz < SQUARE) return 0;
    const dx = x - s.a[0], dz = z - s.a[1], t = dx * s.tx + dz * s.tz;
    return Math.abs(dx * s.nx + dz * s.nz) <= DEPTH && t > s.s0 - half && t < s.s1 + half ? over / (y1 - y0) : 0;
  };
  const bare = new Set<Wall>();
  for (const r of plan.rooms) {
    if (r.kind === 'shop' && !r.look?.bays && !r.src.home) for (const w of r.walls) {
      if ((w.left < 0) === (w.right < 0) || w.len < 4) continue;
      const sg = w.left >= 0 ? 1 : -1, at: XZ = [w.a[0] + (w.dx * w.len) / 2, w.a[1] + (w.dz * w.len) / 2], o: XZ = [w.dz * sg, -w.dx * sg];
      if (shut.some((s) => meets(s, at, o, y + 0.5, y + 2.5, 0) > 0.5) && !lit.some((s) => meets(s, at, o, y + 0.5, y + 2.5, w.len / 4) > 0.15)) bare.add(w);
    }
    if (!r.windows.length || r.look?.bays || r.src.home) continue;
    const shutHere = new Map<Door, Cut>();
    for (const d of r.windows) {
      const w = d.wall;
      if (d.b >= 0 || (w.left < 0) === (w.right < 0)) continue;
      const t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz;
      const c = w.cuts.find((k) => k.kind === 'window' && t >= k.t0 - 0.01 && t <= k.t1 + 0.01);
      if (!c) continue;
      const o: XZ = [-d.n[0], -d.n[1]], y0 = y + c.y0, y1 = y + c.y1;
      let covered = 0;
      for (const s of shut) covered += meets(s, d.at, o, y0, y1, 0);
      if (covered >= 0.7 && !lit.some((s) => meets(s, d.at, o, y0, y1, d.w / 2) > 0.15)) shutHere.set(d, c);
    }
    if (!shutHere.size) continue;
    if (shutHere.size === r.windows.length && LIVED.has(r.kind)) shutHere.delete(r.windows[0]);
    for (const [d, c] of shutHere) { d.wall.cuts = d.wall.cuts.filter((k) => k !== c); gone.add(d); }
    r.windows = r.windows.filter((d) => !shutHere.has(d));
    if (!r.windows.length && SHOPS.has(r.kind)) {
      const like = [...shutHere.values()][0];
      moveTo(plan, r, like, (at, o, half) => lit.some((s) => meets(s, at, o, y + like.y0, y + like.y1, -half) > 0.5));
    }
  }
  if (gone.size) plan.windows = plan.windows.filter((d) => !gone.has(d));
  for (const d of gone) bare.add(d.wall);
  if (bare.size) closedWalls.set(plan, bare);
}

function moveTo(plan: Plan, r: PRoom, like: Cut, glazed: (at: XZ, o: XZ, half: number) => boolean) {
  const open = plan['open'], GAP = 0.35;
  for (const w of new Set<Wall>(r.walls)) {
    if ((w.left < 0) === (w.right < 0) || w.gap || w.len < 1.6) continue;
    const sg = w.left >= 0 ? 1 : -1, o: XZ = [w.dz * sg, -w.dx * sg];
    const at = (t: number, k = 0): XZ => [w.a[0] + w.dx * t + o[0] * k, w.a[1] + w.dz * t + o[1] * k];
    let t = GAP;
    for (const c of [...w.cuts].sort((p, q) => p.t0 - q.t0).concat({ t0: w.len, t1: w.len, y0: 0, y1: 0, kind: 'open' })) {
      const len = c.t0 - GAP - t, from = t;
      t = Math.max(t, c.t1 + GAP);
      if (len < 0.9) continue;
      const n = Math.max(1, Math.round(len / 3.6)), width = Math.min(len / n - (n > 1 ? 0.5 : 0), Math.max(1.2, like.t1 - like.t0));
      for (let i = 0; i < n; i++) {
        const m = from + ((i + 0.5) / n) * len;
        if (!glazed(at(m), o, width / 2) || [1.5, 4].some((k) => { const q = at(m, k); return plan.roomAt(q[0], q[1]) >= 0 || !open(...plan.frame.toWorld(q[0], q[1])); })) continue;
        w.cuts.push({ t0: m - width / 2, t1: m + width / 2, y0: like.y0, y1: like.y1, kind: 'window' });
        const d: Door = { at: at(m), n: [-o[0], -o[1]], w: width, h: like.y1 - like.y0, kind: 'window', a: r.i, b: -1, wall: w, gap: 0 };
        plan.windows.push(d); r.windows.push(d);
      }
    }
  }
}
