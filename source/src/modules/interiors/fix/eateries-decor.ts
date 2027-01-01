
import type { Business, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorRoom } from '../api.ts';
import { lookOf, type Look } from '../character.ts';
import type { FurnishOpts, Item, Npc } from '../furnish.ts';
import { barPiece } from '../gen/barkit-draw.ts';
import { seenIn } from '../gen/barkit-seen.ts';
import { fitsBar } from '../gen/barkit.ts';
import { brandOf } from '../gen/brands.ts';
import { eateryOf } from '../gen/dining.ts';
import { foot } from '../gen/spacing.ts';
import { clamp, inRect, rCenter, rd, rw, type Rect } from '../geom.ts';
import { dress } from '../looks/bind.ts';
import { accentWalls } from '../looks/site.ts';
import type { Accent, Piece, Space } from '../looks/spec.ts';
import type { Choice } from '../match.ts';
import type { Plan, PRoom } from '../plan.ts';
import { ownerOf } from '../v2/claimed.ts';
import { RECORDED } from './eateries-data.ts';
import { mark, type Made } from './eateries-draw.ts';
import { dressedAs, note, type Dressed, type Tone } from './eateries-stock.ts';

export type { Recorded } from './eateries-stock.ts';

type Laid = { items: Item[]; npcs: Npc[] };
const ASIDE = /outdoor|open.air|rooftop|patio|terrace|beer garden|vacant|former|staff|break ?room/i;
const TABLES = new Set(['table', 'cafe_table', 'high_table', 'round_table']);
const TONE: Record<string, Tone> = { chair: 'chair', booth: 'booth', bench: 'booth', stool: 'stool', sofa: 'sofa', armchair: 'sofa', table: 'table', cafe_table: 'table', high_table: 'table', round_table: 'table' };

const before = new WeakMap<Plan, { r: PRoom; src: InteriorRoom; look?: Look }[]>();

function stock(r: PRoom) {
  if (!r.look) return true;
  const usual = lookOf({}, r.src, r.kind);
  return !!usual && JSON.stringify(usual) === JSON.stringify(r.look);
}

export function noteEateries(plan: Plan, o: FurnishOpts) {
  try { survey(plan, o); } catch (err) { console.warn('[interiors] eatery decor', err); }
}
function survey(plan: Plan, o: FurnishOpts) {
  for (const q of before.get(plan) ?? []) { q.r.src = q.src; q.r.look = q.look; note(q.r, undefined); }
  before.delete(plan);
  if (!o.tenant) return;
  const by = new Map<string, PRoom[]>();
  for (const r of plan.rooms) {
    if (!r.reached || r.area < 10 || ASIDE.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`)) continue;
    let t: Business | undefined;
    if (r.kind === 'bar') { if (r.src.tenant && fitsBar(plan, r) && !seenIn(plan, r)) t = o.tenant(r.src.tenant); }
    else { const e = eateryOf(plan, r, o); if (e) t = o.tenant(e.owner); }
    if (!t || !Object.hasOwn(RECORDED, t.id) || brandOf(t) || !stock(r)) continue;
    by.set(t.id, [...(by.get(t.id) ?? []), r]);
  }
  const kept: { r: PRoom; src: InteriorRoom; look?: Look }[] = [];
  for (const [id, list] of by) {
    const rank = (r: PRoom) => r.area - (r.kind === 'counter' ? 1000 : 0) - (/private|party room/i.test(r.src.name ?? '') ? 500 : 0);
    list.sort((a, b) => rank(b) - rank(a));
    for (const r of list) {
      if (r.area < Math.min(40, list[0].area * 0.4)) continue;
      note(r, { ...RECORDED[id], id, main: r === list[0] });
      kept.push({ r, src: r.src, look: r.look });
    }
  }
  if (kept.length) before.set(plan, kept);
}

const ch = (c: number, s: number) => (c >> s) & 255;
const toned = (c: number, to: number) => {
  const v = [16, 8, 0].map((s) => ch(c, s) * 0.6 + 0x48 * 0.4), k = (to * 255) / Math.max(12, v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11);
  return v.reduce((o, x, i) => o | (clamp(Math.round(x * k), 1, 255) << (16 - i * 8)), 0);
};

function wear(plan: Plan, r: PRoom, d: Dressed): { said: Look; look: Look } {
  const said: Look = { ...d.look }, dim = d.light === 'dim';
  if (dim) {
    const hue = said.wc ?? said.fc ?? said.cc ?? 0x4a3c34;
    if (!said.floor && said.fc === undefined) { said.floor = 'hardwood'; said.fc = toned(hue, 0.22); }
    if (!said.wall && said.wc === undefined) { said.wall = 'painted_drywall'; said.wc = toned(hue, 0.3); said.wainscot ??= 0; }
    if (!said.ceiling && said.cc === undefined) { said.ceiling = 'painted_drywall'; said.cc = toned(hue, 0.16); }
  }
  if (/sky|glass|open_to/.test(plan.ceilOf(r))) { delete said.ceiling; delete said.cc; }
  if (said.wc !== undefined && !said.wall) said.wall = 'painted_drywall';
  if (said.cc !== undefined && !said.ceiling && !r.look?.ceiling) said.ceiling = 'painted_drywall';
  const look = dress({ name: '', look: said }, r.look, r.kind, plan.height);
  if ((said.wall || dim) && said.accent === undefined) delete look.accent;
  if ((said.wall || dim) && said.rail === undefined) delete look.rail;
  if (said.wall && said.wainscot === undefined && !/drywall|plaster|paint/.test(said.wall)) look.wainscot = 0;
  return { said, look };
}

export function dressEateries(plan: Plan, o: FurnishOpts, laid: Laid): Laid { const g = dressEateriesSteps(plan, o, laid); for (;;) { const s = g.next(); if (s.done) return s.value; } }
export function* dressEateriesSteps(plan: Plan, o: FurnishOpts, laid: Laid): Generator<void, Laid> {
  const rooms = before.get(plan)?.filter((q) => !ownerOf(plan, q.r.i));
  if (!rooms?.length) return laid;
  const of = new Map<number, Item[]>(rooms.map((q) => [q.r.i, []])), rest: Item[] = [];
  for (const i of laid.items) (of.get(i.room) ?? rest).push(i);
  for (const q of rooms) { yield;
    const { r } = q;
    try { dressRoom(plan, r, o, of.get(r.i)!, rest); } catch (err) { console.warn('[interiors] eatery decor', err); r.src = q.src; r.look = q.look; rest.push(...of.get(r.i)!); }
  }
  return { ...laid, items: rest };
}

function dressRoom(plan: Plan, r: PRoom, o: FurnishOpts, items: Item[], rest: Item[]) {
  const d = dressedAs(r)!, { said, look } = wear(plan, r, d);
  const held: Piece[] = Object.entries(TONE).filter(([, t]) => d.colours?.[t] !== undefined || (t === 'table' && d.cloth)).map(([kind, t]) => ({ kind, color: d.colours?.[t] ?? d.cloth }));
  for (const asset of Object.values(d.models ?? {})) held.push({ kind: '', asset });
  if (items.some((i) => i.src === 'banquette')) for (const i of items) if (i.model && (i.kind === 'chair' || i.kind === 'cafe_table')) { const asset = i.model.split('|')[0]; if (!held.some((p) => p.asset === asset)) held.push({ kind: i.kind, asset }); }
  const space: Space = { name: r.label, derived: true, ...r.src.space, look: said, ...(d.light && { light: d.light }), ...(d.accents && { accents: seen(plan, r, d.accents) }), ...(held.length && { furniture: held }) };
  r.src = { ...r.src, space };
  if (Object.keys(look).length) r.look = look;
  rest.push(...refit(plan, r, d, items, o));
}

function seen(plan: Plan, r: PRoom, list: Accent[]): Accent[] {
  const clear = (on: Accent['on']) => [...accentWalls(plan, r, on)].reduce((s, w) => s + w.len - w.cuts.reduce((t, c) => t + c.t1 - c.t0, 0), 0);
  return list.map((a) => {
    if (clear(a.on) >= 3) return a;
    const on = (['N', 'E', 'S', 'W'] as const).filter((q) => !list.some((o) => o.on === q)).sort((p, q) => clear(q) - clear(p))[0];
    return on && clear(on) > clear(a.on) + 1 ? { ...a, on } : a;
  });
}

function refit(plan: Plan, r: PRoom, d: Dressed, items: Item[], o: FurnishOpts): Item[] {
  const owned = new Map<string, boolean>();
  const own = (i: Item) => {
    if (!i.model) return false;
    let v = owned.get(i.model);
    if (v === undefined) {
      const c = o.modelOf?.(i.kind, i.src ?? i.kind, r, 0) as Partial<Choice> | null | undefined;
      owned.set(i.model, (v = (c?.key === i.model && !!c.local) || /furn_(local|hd_chain|uiuc)/.test(i.model)));
    }
    return v;
  };
  const out: Item[] = items.map((i: Made): Made => {
    if (i.fix || i.y >= 0.1) return i;
    const tone = TONE[i.kind], c = tone && d.colours?.[tone];
    if (i.src === 'banquette' && !i.model) return { ...barPiece('banquette', 'banquette', r.i, [i.x, i.z], i.yaw, [i.w, i.h, i.d], c || 0x5a3a30) };
    if (own(i)) return i;
    if (d.cloth && TABLES.has(i.kind) && i.kind !== 'high_table' && (i.h < 0.9 || i.kind === 'round_table') && !/hot.?pot|ledge|rail/.test(i.src ?? '')) {
      const round = i.kind === 'round_table' || /round|bistro/.test(i.model ?? '');
      return { ...i, h: Math.min(i.h, 0.76), model: undefined, parts: undefined, fix: mark(round ? 'cloth_round' : 'cloth', d.cloth) };
    }
    return c === undefined ? i : { ...i, dye: c };
  });
  hang(plan, r, d, out, (o.density ?? 1) < 0.8);
  return out;
}

const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function hang(plan: Plan, r: PRoom, d: Dressed, out: Item[], low: boolean) {
  const H = r.h;
  if ((!d.lanterns && !d.festoon) || H < (d.lanterns ? 2.75 : 2.5) || /sky|glass|open_to/.test(plan.ceilOf(r)) || out.some((i) => i.ownLamp)) return;
  const over: Rect[] = plan.links.filter((l) => l.room === r.i).map((l) => ({ x0: l.at[0] - 2.5, x1: l.at[0] + 2.5, z0: l.at[1] - 2.5, z1: l.at[1] + 2.5 }));
  const tall = out.filter((i) => i.solid && i.y < 0.5 && i.h > 2).map(foot);
  const free = (p: XZ, k: number) => [[0, 0], [k, 0], [-k, 0], [0, k], [0, -k]].every(([x, z]) => plan.roomAt(p[0] + x, p[1] + z) === r.i) && !over.some((q) => inRect(q, p[0], p[1], k)) && !tall.some((q) => inRect(q, p[0], p[1], k * 0.6));
  if (d.lanterns) {
    const s = d.mosaic ? 0.36 : 0.46, y = clamp(H - 1.15, 2.1, 2.5), drop = Math.round((H - y) * 100) / 100, most = low ? 8 : 18;
    const gap = Math.max(2.2, Math.sqrt(r.area / most)), spots: XZ[] = [];
    const under = out.filter((i) => i.y < 0.1 && (TABLES.has(i.kind) || i.kind === 'counter' || (i.kind === 'booth' && i.src !== 'banquette'))).map((i): XZ => [i.x, i.z]);
    const b = r.inner, nx = Math.max(1, Math.round(rw(b) / gap)), nz = Math.max(1, Math.round(rd(b) / gap)), grid: XZ[] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) grid.push([b.x0 + ((i + 0.5) * rw(b)) / nx, b.z0 + ((j + 0.5) * rd(b)) / nz]);
    for (const [n, list] of [under, grid].entries()) for (const p of list) {
      if (spots.length >= most || r.doors.some((q) => far(q.at, p) < 1.6) || spots.some((q) => far(q, p) < (n && under.length ? gap * 1.4 : gap)) || !free(p, 0.5)) continue;
      out.push({ kind: 'lamp', src: 'lantern', x: p[0], z: p[1], y: H - drop, yaw: 0, w: s, h: drop, d: s, solid: false, tint: spots.length % 4, room: r.i, ownLamp: true, fix: mark(d.mosaic ? 'mosaic' : 'lantern', d.lanterns) } as Made);
      spots.push(p);
    }
    return;
  }
  const b = r.inner, acrossX = rw(b) <= rd(b), wide = (acrossX ? rw(b) : rd(b)) - 0.8, len = acrossX ? rd(b) : rw(b);
  if (wide < 2) return;
  const n = clamp(Math.round(len / (low ? 4.5 : 3)), 1, low ? 5 : 10), spans = Math.ceil(wide / 6), w = Math.floor((wide / spans) * 10) / 10, drop = 0.45, y = Math.min(H - drop - 0.05, clamp(H - 1, 2.45, 3.3) - drop * 0.5), c = rCenter(b);
  for (let i = 0; i < n; i++) for (let j = 0; j < spans; j++) {
    const u = ((i + 0.5) / n - 0.5) * len, v = (j - (spans - 1) / 2) * w, P = (x: number): XZ => (acrossX ? [c[0] + x, c[1] + u] : [c[0] + u, c[1] + x]);
    if ([v - w / 2 + 0.3, v, v + w / 2 - 0.3].every((x) => free(P(x), 0.2))) { const [x, z] = P(v); out.push({ kind: 'lamp', src: 'string_lights', x, z, y, yaw: yawFromDir(acrossX ? 0 : 1, acrossX ? 1 : 0), w, h: H - y, d: 0.08, solid: false, tint: 0, room: r.i, ownLamp: true, fix: mark('festoon', 0xffc880) } as Made); }
  }
}
