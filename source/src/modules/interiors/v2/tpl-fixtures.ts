import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Look } from '../character.ts';
import { seenIn } from '../gen/barkit-seen.ts';
import { branded } from '../gen/brands.ts';
import { curated, eateryOf, serviceOf } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import { clamp, inPoly, rCenter, rd, rw } from '../geom.ts';
import type { Stage } from '../looks/stage.ts';
import type { Mesher, UV } from '../mesher.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { shared } from './adopt-on.ts';
import { baysFor, nearDivision } from './diningscale-divide.ts';
import { divisionsOf, joineryOf, keepDivisions } from './diningscale-look.ts';
import { paintFrieze, paintMenu, paintNoren, paintPiece, paintSign, PIECES } from './tpl-fixtures-decor.ts';
import { drawDuct, drawLight, layTable, turn, type Laid as Setting, type Shape } from './tpl-fixtures-draw.ts';
import { grillsOf, serveTable } from './tpl-fixtures-food.ts';
import { furnish } from './tpl-fixtures-layout.ts';
import { Room, type Run } from './tpl-fixtures-room.ts';
import { styleFor, type Style } from './tpl-fixtures-styles.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid, Pass } from './pass.ts';

interface Claim { S: Style; tables: XZ[]; laid: Setting[]; boards: Room['boards']; walls: Run[]; look: Look;   kept: boolean }
const claims = new WeakMap<Plan, Map<number, Claim>>();
const EATS = /^(dining|dining_room|cafe|restaurant|bar)$/;
const OUTDOORS = /(?<!by the )patio|terrace|rooftop|deck|outdoor|courtyard|garden seating|former|vacant/i;

const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003; return h; };

export const owned = (plan: Plan) => claims.get(plan);

export function eligible(f: Floor, r: PRoom): boolean {
  if (!EATS.test(r.kind) || r.area < 6 || Math.min(rw(r.inner), rd(r.inner)) < 1.8) return false;
  const space = r.src.spaceOf ? undefined : r.src.space;
  if (Array.isArray(r.src.furniture) || branded(r) || curated(f.plan, r) || r.look?.set || (r.look?.classic && !space)) return false;
  if (space?.ceilingShape === 'open_air') return false;
  if ((space || r.kind === 'bar') && f.opts.local?.(r)?.length) return false;
  if (r.kind === 'bar' && (seenIn(f.plan, r) || zoneOf(r) || sportOf(r.src, r.kind) || /dance|other/.test(r.src.kind) || /axe/i.test(r.src.name ?? '') || /stadium|arena/.test(f.L.kind ?? ''))) return false;
  return !OUTDOORS.test(r.src.name ?? '') || (!!r.src.tenant && f.tenant(r.src.tenant)?.name === r.src.name);
}

export function lay(f: Floor, r: PRoom): Laid | undefined {
  let mine = claims.get(f.plan);
  mine?.delete(r.i);
  keepDivisions(f.plan, r.i, []);
  if (!eligible(f, r)) return undefined;
  const e = eateryOf(f.plan, r, f.opts), host = (f.L.kind || f.use || '').toLowerCase();
  const eatery = /restaurant|cafe|fast_food|bar/.test(host);
  const space = r.src.spaceOf ? undefined : r.src.space;
  const food = (f.tenants ?? []).filter((t) => /^(restaurant|fast_food|cafe|dessert)$/.test(t.category) || (r.kind === 'bar' && t.category === 'bar'));
  const biz = (r.src.tenant ? f.tenant(r.src.tenant) : undefined) ?? (space?.tenant ? f.tenant(space.tenant) : undefined) ?? (e && (f.tenant(e.owner) ?? food.find((t) => t.id === e.owner))) ?? ((!e || e.owner === 'house') && r.kind !== 'dining_room' && food.length === 1 && (eatery || f.plan.rooms.some((q) => q.src.tenant && f.tenant(q.src.tenant) === food[0] && r.doors.some((d) => d.a === q.i || d.b === q.i))) ? food[0] : undefined);
  const name = biz?.name ?? r.src.tenant ?? (eatery ? f.L.name || r.src.name || '' : r.src.name ?? '');
  const business = !!biz || eatery || (!!e && e.owner !== 'house');
  const seed = hash(`${f.b.id}|${business ? name : ''}`);
  const S = styleFor({ kind: r.kind, name, room: `${r.src.name ?? ''} ${r.src.kind} ${r.src.use ?? ''}`, host, area: r.area, seed, business,
    category: biz?.category, sub: biz?.subcategory, layout: biz?.layout, about: biz?.flavor, sells: (biz?.offerings ?? []).join('. '),
    service: e?.service ?? (biz ? serviceOf(biz, r.kind) ?? undefined : undefined),
    byBar: r.doors.some((d) => f.plan.rooms[d.a === r.i ? d.b : d.a]?.kind === 'bar'),
    has: [...(Array.isArray(r.src.furnishings) ? r.src.furnishings.map((q) => String(q?.item ?? '').toLowerCase()) : []), ...(space?.furniture ?? []).map((q) => q.kind), ...(space?.features ?? []).map((q) => q.feature), ...(space?.layout === 'banquet' ? ['banquet_table'] : [])] });
  const kin = (q: PRoom) => q !== r && q.reached && EATS.test(q.kind) && q.src.tenant === r.src.tenant && (biz || eatery || q.kind === r.kind);
  const served = f.plan.rooms.some((q) => q.kind === 'counter' && /servery|order/.test(q.src.kind) && q.src.tenant === r.src.tenant && r.doors.some((d) => d.a === q.i || d.b === q.i));
  const annex = served || /private|party|upstairs|upper|second|back/i.test(r.src.name ?? '') || (e ? e.part === 'dine' : f.plan.rooms.some((q) => kin(q) && q.area > r.area));

  const described = !!space && !space.derived && (!!space.features?.length || space.density === 'sparse');
  const joinery = !described && !r.look?.classic && shared('diningscale') ? joineryOf(S) : undefined;
  const attempt = (tight: number, cut?: typeof joinery) => {
    const R = new Room(f, r, seed + r.i, tight === 2);
    if (e?.door) R.door = e.door;
    return furnish(R, S, annex, tight, cut) && (tight ? R.clear() : R.joined()) ? R : undefined;
  };
  const seated = (R: Room) => R.items.reduce((s, i) => s + (i.y < 0.3 && i.h > 0.3 ? i.w * i.d : 0), 0);
  for (let tight = 0; tight < 3; tight++) {
    let R = attempt(tight);
    if (joinery && tight < 2 && baysFor(r, f.plan) > 1) {
      const cut = attempt(tight, joinery) ?? (tight ? undefined : attempt(1, joinery));
      if (cut?.divisions.length && (!R || seated(cut) >= seated(R) * 0.82)) R = cut;
    }
    if (!R) continue;
    if (!mine) claims.set(f.plan, (mine = new Map()));
    const kept = !!space?.look && !space.derived && !!(space.look.floor || space.look.wall || space.look.wc);
    const look: Look = kept ? { ...r.look } : { ...S.look, signage: !!S.look.signage && !!biz && !annex && !S.cook };
    if (!kept && S.cook) { look.classic = false; if (R.boards.some((b) => b.kind === 'lamp')) look.sconce = false; }
    if (!kept && r.h < 2.9 && look.classic) look.classic = false;
    if (!kept && look.ceiling === 'wood_beam' && r.h < 2.8) look.ceiling = 'painted_plaster';
    mine.set(r.i, { S, tables: R.tables, laid: R.laid, boards: R.boards, walls: S.cook ? R.runs : [], look, kept });
    keepDivisions(f.plan, r.i, R.divisions);
    for (const it of R.items) if (it.model) hold(f.plan, r.i, it.model);
    return { items: R.items, npcs: R.npcs };
  }
  return undefined;
}

const TALL: Partial<Record<Shape, number>> = { onion: 3.4, paper: 2.3, chochin: 2.6, andon: 2.8, rattan: 1.5, silk: 3 };
const tall = (s: Shape, r: number) => (TALL[s] ? r * TALL[s] : s === 'lantern' ? r * 4.3 : s === 'globe' ? r * 2.2 : s === 'chandelier' ? 0.5 : r * 0.85);

export function lightsOf(r: PRoom, c: Claim): { at: XZ[]; step: number; shape: Shape; y: number; r: number } {
  const H = r.h, L = c.S.light;
  let shape = L.shape, rad = L.r * clamp(H / 3.4, 1, 1.4);
  if (H < 2.45) { shape = 'flush'; rad = 0.2; }
  else if (TALL[shape]) rad = Math.min(rad, (H - 2.1) / tall(shape, 1));
  const want = c.S.service === 'home' ? 1.95 : shape === 'lantern' ? 2.25 : 2.3 + Math.max(0, H - 3.6) * 0.3;
  const y = shape === 'flush' ? H - 0.11 : Math.max(Math.min(want, H - tall(shape, rad) - 0.08), Math.min(1.95, H - 0.5));
  const gap = shape === 'chandelier' ? 4.2 : shape === 'paper' || shape === 'chochin' || shape === 'silk' ? 2.6 : 2.8, at: XZ[] = [];
  for (const t of c.tables) if (at.length < 24 && at.every((p) => Math.hypot(p[0] - t[0], p[1] - t[1]) >= gap)) at.push(t);
  const b = r.box, nx = Math.max(1, Math.round(rw(b) / 4.5)), nz = Math.max(1, Math.round(rd(b) / 4.5));
  if (c.S.service !== 'home') for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const p: XZ = [b.x0 + ((i + 0.5) * rw(b)) / nx, b.z0 + ((j + 0.5) * rd(b)) / nz];
    if (at.length < 28 && inPoly(r.poly, p[0], p[1]) && at.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= 3.6)) at.push(p);
  }
  if (!at.length) at.push(rCenter(r.inner));
  return { at, step: Math.max(3.5, Math.sqrt(r.area / at.length)), shape, y, r: rad };
}

export function hangLights(plan: Plan, r: PRoom, M: Mesher, lid: number, glow: number, low: boolean) {
  const c = claims.get(plan)?.get(r.i);
  if (!c || r.src.space?.ceilingShape === 'skylight') return null;
  const q = lightsOf(r, c), cut = divisionsOf(plan, r.i), grill = c.S.cook?.serve === 'grill' && c.S.service !== 'bar';
  if (cut) q.at = q.at.filter((p) => !nearDivision(cut, p, q.r + 0.3));
  if (grill) {
    const here = plan.items.filter((i) => i.room === r.i && /table/.test(i.kind));
    for (const t of c.laid) {
      const it = here.find((i) => Math.abs(i.w - t.w) < 0.01 && Math.hypot(i.x - t.x, i.z - t.z) < 0.4);
      if (!it) continue;
      M.place(it.x, 0, it.z, it.yaw);
      for (const x of grillsOf(t.w)) drawDuct(M, x, t.top + 0.62, lid, !low && c.laid.length < 14);
    }
    for (const [x, z] of q.at.filter((_, i) => i % 2 === 0)) {
      const p: XZ = inPoly(r.poly, x + 1.1, z) ? [x + 1.1, z] : inPoly(r.poly, x - 1.1, z) ? [x - 1.1, z] : [x, z];
      if (c.laid.some((t) => Math.hypot(t.x - p[0], t.z - p[1]) < 0.6)) continue;
      M.place(p[0], 0, p[1], 0); drawLight(M, { shape: q.shape, y: q.y, top: lid, r: q.r, body: c.S.light.body, glow }, !low && q.at.length < 16);
    }
    M.place();
    return q;
  }
  for (const [x, z] of q.at) {
    if (c.boards.some((b) => b.kind === 'noren' && Math.hypot(b.x - x, b.z - z) < b.w / 2 + 0.5)) continue;
    M.place(x, 0, z, 0); drawLight(M, { shape: q.shape, y: q.y, top: lid, r: q.r, body: c.S.light.body, glow }, !low && q.at.length < 16); }
  M.place();
  return q;
}

function decorate({ M, atlas, low }: Stage, r: PRoom, c: Claim) {
  const K = c.S.cook!, d = K.decor, P = PIECES[d], wood = P.frame ?? 0x5a3a24;
  const face = (w: number, y: number, h: number, z: number, uv: UV, x = 0, back = false) => (back ? M.quad('sign', 0xffffff, [x - w / 2, y, z], [w, 0, 0], [0, h, 0], uv) : M.quad('sign', 0xffffff, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv));
  for (const b of c.boards) {
    M.place(b.x, b.y, b.z, yawFromDir(b.n[0], b.n[1]));
    switch (b.kind) {
      case 'piece':
        if (P.frame !== undefined) { M.box('wood', P.frame, 0, -0.05, -0.025, b.w + 0.1, b.h + 0.1, 0.05); face(b.w, 0, b.h, -0.055, paintPiece(atlas, d, b.k)); }
        else { face(b.w, 0, b.h, -0.03, paintPiece(atlas, d, b.k)); M.box('wood', wood, 0, b.h - 0.01, -0.035, b.w + 0.16, 0.04, 0.04); M.box('wood', wood, 0, -0.03, -0.035, b.w + 0.06, 0.03, 0.03); }
        break;
      case 'sign': M.box('wood', wood, 0, -0.05, -0.03, b.w + 0.1, b.h + 0.1, 0.06); face(b.w, 0, b.h, -0.065, paintSign(atlas, K, r.look?.signage ? '' : c.S.house ?? '')); break;
      case 'menu': M.box('paint', 0x1c1b1a, 0, -0.03, -0.025, b.w + 0.06, b.h + 0.06, 0.05); face(b.w, 0, b.h, -0.055, paintMenu(atlas, K)); break;
      case 'slats': {
        M.quad('paint', 0x2a1e16, [b.w / 2, 0, -0.005], [-b.w, 0, 0], [0, b.h, 0]);
        const n = Math.floor(b.w / (low ? 0.3 : 0.14));
        for (let i = 0; i < n; i++) M.box('wood', 0x8a6040, -b.w / 2 + ((i + 0.5) / n) * b.w, 0, -0.025, (b.w / n) * 0.55, b.h, 0.04);
        break;
      }
      case 'noren': {
        const n = Math.max(3, Math.round(b.w / 0.45)), w = b.w / n;
        M.box('wood', wood, 0, b.h, 0, b.w + 0.1, 0.04, 0.04);
        for (const s of [-0.4, 0.4]) M.box('paint', 0x242220, s * b.w, b.h, 0, 0.015, r.h - b.y - b.h, 0.015, 'tb');
        const uv = paintNoren(atlas, K);
        for (let i = 0; i < n; i++) { const x = -b.w / 2 + (i + 0.5) * w; face(w - 0.03, 0, b.h, -0.005, uv, x); face(w - 0.03, 0, b.h, 0.005, uv, x, true); }
        break;
      }
      case 'lamp': {
        const red = d === 'chinese' || d === 'sichuan' || K.id === 'ramen';
        M.box('paint', wood, 0, 0.05, -0.015, 0.1, 0.3, 0.03); M.box('paint', wood, 0, 0.18, -0.08, 0.025, 0.025, 0.14);
        if (d === 'korean' || (d === 'japanese' && !red)) { M.box('glow', 0x9a8464, 0, 0.05, -0.16, 0.14, 0.3, 0.14); M.box('paint', wood, 0, 0.03, -0.16, 0.16, 0.03, 0.16); M.box('paint', wood, 0, 0.34, -0.16, 0.16, 0.03, 0.16); }
        else {
          turn(M, 'glow', red ? 0xb85a34 : 0xd8a060, [[0.04, 0.1], [0.09, 0.17], [0.09, 0.25], [0.04, 0.32]], 8, 0, -0.17, 0.5);
          turn(M, 'paint', 0x8a6a34, [[0, 0.04], [0.045, 0.1]], 8, 0, -0.17); turn(M, 'paint', 0x8a6a34, [[0.045, 0.32], [0, 0.38]], 8, 0, -0.17);
        }
        break;
      }
      default: { const never: never = b.kind; return never; }
    }
  }
  const strip = r.h >= 2.9 && !c.kept ? paintFrieze(atlas, d) : undefined, top = Math.min(r.h - 0.12, 3.3), h = 0.24;
  if (strip) for (const w of c.walls) {
    if (w.glazed) continue;
    const n = Math.floor(w.len / (h * 4)), len = w.len / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      if (w.sill(i * len, (i + 1) * len) < r.h) continue;
      const p = w.at((i + 0.5) * len, 0);
      if (c.boards.some((b) => b.y + b.h > top - h - 0.08 && Math.hypot(b.x - p[0], b.z - p[1]) < b.w / 2 + len / 2)) continue;
      M.place(p[0], top - h, p[1], yawFromDir(w.n[0], w.n[1]));
      face(len, 0, h, -0.015, strip);
    }
  }
  M.place();
}

export const pass: Pass = {
  room: (f, r) => lay(f, r),
  owns: (f, r) => !!claims.get(f.plan)?.has(r.i),
  finish(f, r, fin, finishFor) {
    const c = claims.get(f.plan)?.get(r.i);
    if (!c) return;
    if (c.kept) return { ...fin, lamp: undefined };
    const out = finishFor(r, c.look);
    return { ...out, look: c.look, lamp: undefined, wainscot: c.look.wainscot || undefined };
  },
  draw(f, stage) {
    const mine = claims.get(f.plan);
    if (!mine?.size) return;
    const here = f.plan.items.filter((i) => mine.has(i.room) && (i.kind === 'table' || i.kind === 'cafe_table'));
    for (const [room, c] of mine) if (c.S.cook) decorate(stage, f.plan.rooms[room], c);
    for (const [room, c] of mine) for (const t of c.laid) {
      if (c.S.linen === undefined && !c.S.cook) break;
      const it = here.find((i) => i.room === room && Math.abs(i.w - t.w) < 0.01 && Math.hypot(i.x - t.x, i.z - t.z) < 0.4);
      if (!it) continue;
      stage.M.place(it.x, 0, it.z, it.yaw);
      if (c.S.cook) serveTable(stage.M, stage.atlas, t, c.S.cook, !stage.low);
      else if (c.S.linen !== undefined) layTable(stage.M, t, c.S.linen, !stage.low);
    }
  },
  light(f, r, tone) {
    const c = claims.get(f.plan)?.get(r.i);
    if (!c) return;
    if (c.kept) return tone;
    const w = c.S.light.warm;
    return { col: tone.col.clone().setRGB(1, 0.93 - w * 0.12, 0.86 - w * 0.3), power: c.S.light.power };
  },
};
