
import { itemKind } from '../catalog.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { clamp, rd, rw } from '../geom.ts';
import type { Side } from '../looks/site.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { Face } from '../ornament.ts';
import type { Plan, PRoom } from '../plan.ts';
import { hold } from './kits-held.ts';
import { eraOf } from './kits.ts';
import { tended } from './tpl-light-dusk.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { purposeOf } from './sense-purpose.ts';
import { typeOf as typeOfBuilding } from './sense-type.ts';
import type { Dress } from './tpl-c-data.ts';
import { drawMarks, type Mark } from './tpl-c-draw.ts';
import { Room, Stock, hash } from './tpl-c-floor.ts';
import { classroom, flat, living, lobby, office, type Ctx } from './tpl-c-rooms.ts';
import { KITS, whoIs, type Line, type Who } from './tpl-c-trade.ts';

type Type = 'office' | 'classroom' | 'living' | 'lobby' | 'flat';
const LAY = { office, classroom, living, lobby };
interface Claim { type: Type; dress: Dress; line: Line; marks: Mark[]; focus?: Side; fin?: Finish; own: boolean }

const claims = new WeakMap<PRoom, Claim>(), floors = new WeakMap<Plan, { S: Stock; mine: Set<number>; share: number; old: boolean; v: number }>();

export const claimed = (r: PRoom) => claims.get(r)?.dress.from;
export const lineOf = (r: PRoom) => claims.get(r)?.line;

const OTHER = /dispatch cent|server room|radio|broadcast|studio booth|darkroom|projection|ticket|box office|concession|garage|kennel|greenhouse|barn|showroom|dance|yoga|martial|rehearsal|kitchen|laundr|pool\b|loading|airlock|sally|holding cell|vault|courtroom|stair landing|^elevator lobby|post(al| office)/;

const chapter = (f: Floor, r: PRoom) => r.kind === 'lounge' && r.src.kind === 'lounge' && !(r.src.tenant && f.tenant(r.src.tenant)) && typeOfBuilding(f) === 'greek' && !/study|game|\btv\b|basement|\brec/i.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`);

function typeOf(r: PRoom, f?: Floor): Type | undefined {
  if (f && chapter(f, r)) return 'living';
  if (r.kind === 'apartment') { const p = partOf(r); return p?.use === 'shared' && p.made[0] > 0 ? 'flat' : undefined; }
  return Object.hasOwn(LAY, r.kind) ? (r.kind as Type) : undefined;
}

function floorOf(f: Floor) {
  let F = floors.get(f.plan);
  if (!F) {
    const n = f.plan.rooms.filter((r) => r.reached && typeOf(r, f)).length, low = (f.opts.density ?? 1) < 0.8 ? 0.6 : 1;
    const budget = clamp(n * 130000, 500000, 3200000) * low;
    F = { S: new Stock(f, budget), mine: new Set(), share: clamp(budget / Math.max(1, n), 50000, 220000), old: eraOf(f) === 'classic', v: hash(f.b.id) % 60 };
    floors.set(f.plan, F);
  }
  return F;
}

function lay(f: Floor, r: PRoom): Laid | undefined {
  claims.delete(r);
  const type = typeOf(r, f), s = r.src;
  if (!type || !f.opts.modelOf || s.home || Array.isArray(s.furniture) || branded(r) || curated(f.plan, r) || r.look?.set || r.look?.classic || r.faces) return;
  const part = partOf(r), sp = s.space, own = !!sp && !sp.derived;
  if (own && (sp.features?.length || sp.accents?.length || sp.signs?.length)) return;
  if (type !== 'living' && type !== 'flat' && part) return;
  const biz = s.tenant ? f.tenant(s.tenant) : f.tenants.length === 1 ? f.tenants[0] : undefined;
  const about = `${s.name ?? ''} ${s.use ?? ''} ${s.furnishingSet ?? ''}`.toLowerCase();
  if ((type !== 'flat' && OTHER.test(about)) || r.area > 600 || Math.min(rw(r.inner), rd(r.inner)) < 1.5) return;
  const F = floorOf(f), home = type === 'living' || type === 'flat', purpose = home ? '' : purposeOf(f, r).id;
  const who: Who = home ? { trade: f.use === 'house' || f.use === 'apartments' || type === 'flat' ? 'homes' : 'dorm', line: 'plain', kit: KITS.plain, name: '' } : whoIs(f, r, purposeOf(f, r));
  const said = type === 'classroom' ? `${about} ${f.b.name ?? ''} ${biz?.subcategory ?? ''} ${sp?.layout ?? ''}`.toLowerCase() : about;
  F.S.prefer = new Map();
  if (own) for (const q of sp.furniture ?? []) { const k = itemKind(q.kind) ?? q.kind; if (q.asset?.startsWith('furn_') && /^(sofa|armchair|chair|desk|table|coffee_table|rug)$/.test(k)) F.S.prefer.set(k, q.asset.slice(5)); }
  const list = (part?.unit ?? s).furnishings, wants = [...(Array.isArray(list) ? list.map((q) => String(q?.item)) : []), ...(sp?.furniture ?? []).map((q) => `${q.kind} ${q.asset ?? ''}`)].join(' ').toLowerCase();
  const tries: [boolean, number][] = type === 'flat' ? [[false, 0], [false, 1], [true, 0], [true, 2]] : [[false, 0], [true, 0]];
  for (const [tight, turn] of tries) {
    const left = F.S.left, R = new Room(f, r, F.S, tight, part?.entry);
    R.cap = type === 'office' ? Math.max(F.share, Math.min(r.area * 2200, 600000)) : type === 'flat' ? F.share * 2 : clamp(r.area * 3500, 120000, 450000);
    const c: Ctx = { R, S: F.S, trade: who.trade, who, purpose, old: F.old, v: home ? F.v + (R.seed % 3) : F.v, greek: home && typeOfBuilding(f) === 'greek', about: said, house: f.use === 'house' };
    const dress = type === 'flat' ? flat(c, part!.made[0], wants, turn) : LAY[type](c);
    if (dress && R.items.length) {
      claims.set(r, { type, dress, own, line: who.line, marks: R.marks, focus: c.focus });
      F.mine.add(r.i);
      for (const i of R.items) if (i.model) hold(f.plan, r.i, i.model);
      return { items: R.items, npcs: R.npcs };
    }
    F.S.left = left;
  }
}

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function tone(hex: number): [number, number, number] {
  const c = [lin(hex >> 16), lin((hex >> 8) & 255) ** 1.3, lin(hex & 255) ** 1.5], k = 0.9 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  return [c[0] * k, c[1] * k, c[2] * k];
}

function finish(r: PRoom, was: Finish, finishFor: Stage['finishFor']): Finish | undefined {
  const c = claims.get(r);
  if (!c || was.ceil === 'sky' || was.ceil === 'dome') return;
  if (c.own) return (c.fin = was);
  const look = { wall: 'drywall', ...c.dress.look };
  if (look.lamp === 'pendant' && r.h < 2.9) look.lamp = 'recessed';
  if (look.lamp === 'drum' && r.h < 2.7) look.lamp = 'recessed';
  const bare: PRoom = { ...r, src: { ...r.src, floorMaterial: undefined, wallMaterial: undefined, ceilingMaterial: undefined, wallColor: undefined, finish: undefined } };
  return (c.fin = { ...finishFor(bare, look), look });
}

function accent(st: Stage, r: PRoom, c: Claim) {
  const s = c.focus, col = c.dress.accent;
  if (!s || col === undefined || s.w.gap || c.type === 'lobby') return;
  const w = s.w, sg = w.left === r.i ? 1 : -1, F = new Face(st.M, sg * s.off, sg), y0 = c.fin?.wainscot ? 1.08 : 0.17;
  st.M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
  let t = 0;
  for (const q of [...w.cuts].sort((a, b) => a.t0 - b.t0).concat([{ t0: w.len + 0.12, t1: w.len, y0: 0, y1: 0, kind: 'door' }])) {
    const a = t + (t ? 0.12 : 0.02), b = q.t0 - (q.t0 > w.len ? 0.14 : 0.12);
    t = Math.max(t, q.t1);
    if (b - a < 1.2) continue;
    F.flat('wall_paint', col, a, b, y0, r.h - 0.5, 0.012);
    F.flat('wall_paint', col, a, b, r.h - 0.5, r.h - 0.01, 0.012, 1, 0.8);
  }
  st.M.place();
}

export const pass: Pass = {
  room: lay,
  owns: (_f, r) => claims.has(r),
  finish: (_f, r, fin, finishFor) => finish(r, fin, finishFor),
  light(_f, r, t) {
    const c = claims.get(r);
    if (!c) return;
    tended.add(r);
    return { col: t.col.clone().setRGB(...tone(c.dress.light)), power: c.dress.power };
  },
  draw(f, st) {
    for (const i of floors.get(f.plan)?.mine ?? []) {
      const r = f.plan.rooms[i], c = claims.get(r)!;
      for (const l of st.lamps) if (l.room === i) { l.color = c.dress.light; l.power = 2 * c.dress.power; }
      if (c.fin && !c.own && !st.low) accent(st, r, c);
      if (!st.low) drawMarks(st, c.marks);
    }
  },
};
