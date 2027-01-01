import { grouped } from './adopt.ts';
import type { Lamp } from '../character.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { normKind } from '../kinds.ts';
import { clamp, rCenter, rd, rw } from '../geom.ts';
import type { Stage } from '../looks/stage.ts';
import type { Mat } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import { tended } from './tpl-light-dusk.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { purposeOf, type RoomPurpose } from './sense-purpose.ts';
import { drawFinishSets, finishSet, finishWorn, styleOf, wearFinishSet, type FinishSet, type Style } from './surfaces-sets.ts';
import { blend } from './surfaces-tone.ts';
import { homely } from './tpl-e-exits.ts';
import { loneFlats } from './tpl-e-flats.ts';
import { cuisineOf, kitchen, menuOf, ofTrade, tradeKitchen } from './tpl-e-kitchen.ts';
import { DV, Room, type Patch } from './tpl-e-room.ts';
import { breakRoom, laundry } from './tpl-e-service.ts';
import { diningRoom, gameRoom, lockerRoom, practice, study } from './tpl-e-shared.ts';
import { fullness, refit, studio } from './tpl-e-studio.ts';
import { switchedOn, type TplEType } from './tpl-e-switch.ts';

interface Dress { set: FinishSet; lamp?: Lamp;   warm: number; power: number; drape?: number }
interface Made { R: Room; group: TplEType; dress: Dress;   kept: boolean }
interface Template { least: number; most: number; lay(R: Room, p: RoomPurpose, style: Style): boolean;   alt?(R: Room, ok: boolean, usual: () => Laid): Room | undefined; dress(R: Room, p: RoomPurpose, style: Style): Dress }

const WASHABLE = { shape: 'grid', mat: 'vinyl_ceiling_tile', lamp: 'troffer' } as const;
const tiled = (colour: number, height: number, cap: number, mat = 'wall_tile') => ({ kind: 'band', mat, colour, height, cap }) as const;

const TEMPLATES: Record<Exclude<TplEType, 'trade_kitchen'>, Template> = {
  studio_apartment: {
    least: 10, most: 220, lay: (R) => studio(R),
    alt(R, ok, usual) {
      const items = usual().items;
      if (ok && fullness(items) <= fullness(R.items) + 0.5) return undefined;
      const A = new Room(R.f, R.r);
      return refit(A, items) ? A : undefined;
    },
    dress(R, _p, style) {
      const s = finishSet('living', style === 'institutional' ? 'warm' : style, R.bseed + R.r.i * 37);
      return { set: { ...s, inlay: undefined }, lamp: R.r.h >= 3 ? 'drum' : undefined, warm: 0.85, power: 1.06, drape: blend(s.palette.soft, 0xe4dccc, 0.55) };
    },
  },
  commercial_kitchen: {
    least: 8, most: 900, lay: (R, p) => kitchen(R, p),
    dress(R, p) {
      const c = cuisineOf(R, p), M = menuOf(c), s = finishSet('kitchen', 'institutional', R.f.b.id);
      const plain = !M.sign;
      const set: FinishSet = {
        ...s, id: `tpl-e/kitchen/${c}`, floor: { mat: M.floor }, walls: { mat: 'painted_drywall', colour: M.paint }, accent: undefined,
        ceiling: { ...WASHABLE, lamp: 'linear' },
        baseboard: { colour: 0x5a4a44, height: 0.12, kit: false }, wainscot: tiled(M.tile, plain ? 1.8 : 1.5, plain ? 0x9a9c9c : M.sign![2], c === 'hall' ? 'glazed_block' : 'wall_tile'),
      };
      return { set, warm: plain ? 0.55 : M.cold ? 0.6 : 0.75, power: 1.1 };
    },
  },
  break_room: {
    least: 7, most: 300, lay: (R, p, style) => breakRoom(R, p, style),
    dress(R, _p, style) {
      const s = finishSet('kitchen', style, R.f.b.id), { wall, accent, wood } = s.palette;
      const set: FinishSet = {
        ...s, id: `tpl-e/break/${style}`, accent: { mat: 'painted_drywall', colour: blend(accent, wall, 0.3) },
        floor: style === 'classic' ? { mat: 'wood_plank' } : style === 'institutional' ? { mat: 'vinyl_tile', variant: 'vct_soft_checker', colour: 0xb4ab9a } : { mat: 'luxury_vinyl_plank' },
        wainscot: style === 'modern' ? undefined : { kind: 'band', mat: 'painted_drywall', colour: blend(wall, accent, 0.45), height: 0.95, cap: wood },
      };
      return { set, lamp: style === 'institutional' ? undefined : R.r.h >= 3.1 ? 'drum' : 'recessed', warm: 0.72, power: 1.08 };
    },
  },
  laundry_room: laundryTemplate(),
  laundromat: laundryTemplate(),
  shared_kitchen: {
    least: 10, most: 300, lay: (R, p) => kitchen(R, p),
    dress(R, p, style) { return TEMPLATES.commercial_kitchen.dress(R, p, style); },
  },
  communal_dining: {
    least: 20, most: 600, lay: diningRoom,
    dress(R, p, style) {
      const s = finishSet('dining', p.building === 'greek' ? 'classic' : style === 'institutional' ? 'warm' : style, R.f.b.id);
      return { set: { ...s, ceiling: R.r.h >= 3.1 ? { shape: 'beams', mat: 'painted_plaster', colour: 0xdccfb8 } : s.ceiling }, lamp: R.r.h >= 2.9 ? 'chandelier' : undefined, warm: 0.85, power: 1.08, drape: blend(s.palette.accent, 0x6a4a3a, 0.5) };
    },
  },
  home_dining: {
    least: 10, most: 120, lay: diningRoom,
    dress(R, _p, style) {
      const s = finishSet('dining', style === 'classic' ? 'classic' : 'warm', R.f.b.id);
      return { set: { ...s, ceiling: { shape: 'flat', mat: 'painted_plaster', colour: 0xe8e3d8 } }, lamp: R.r.h >= 2.8 ? 'chandelier' : undefined, warm: 0.88, power: 1.06, drape: blend(s.palette.soft, 0xe4dccc, 0.5) };
    },
  },
  locker_room: {
    least: 8, most: 700, lay: lockerRoom,
    dress(R, _p, style) {
      const s = finishSet('restroom', style, R.f.b.id);
      return { set: { ...s, id: 'tpl-e/locker', floor: { mat: 'ceramic_tile', colour: 0x8e8a84 }, ceiling: WASHABLE, wainscot: tiled(blend(s.palette.accent, 0xe8e8e4, 0.6), 2.0, blend(s.palette.accent, 0x2a2a2a, 0.2)) }, warm: 0.5, power: 1.12 };
    },
  },
  game_room: {
    least: 15, most: 700, lay: gameRoom,
    dress(R, _p, style) {
      const s = finishSet('lounge', style === 'institutional' ? 'modern' : style, R.f.b.id);
      return { set: { ...s, floor: { mat: 'wood_plank', variant: 'vinyl_plank_walnut' } }, lamp: R.r.h >= 3 ? 'pendant' : undefined, warm: 0.8, power: 1.08 };
    },
  },
  home_study: {
    least: 7, most: 150, lay: study,
    dress(R, p, style) {
      const s = finishSet('office', p.building === 'greek' || style === 'classic' ? 'classic' : 'warm', R.f.b.id);
      return { set: { ...s, floor: { mat: 'wood_plank' }, wainscot: { kind: 'band', mat: 'wainscot', colour: s.palette.wood, height: 1.0, cap: s.palette.wood } }, lamp: R.r.h >= 3 ? 'drum' : undefined, warm: 0.85, power: 1.1, drape: blend(s.palette.accent, 0x6a4a3a, 0.5) };
    },
  },
  practice_room: {
    least: 6, most: 120, lay: practice,
    dress(R) {
      const s = finishSet('office', 'warm', R.f.b.id);
      return { set: { ...s, floor: { mat: 'wood_plank' }, wainscot: { kind: 'band', mat: 'wood_slat', height: 1.1, cap: s.palette.wood } }, warm: 0.75, power: 1.1 };
    },
  },
};

function laundryTemplate(): Template {
  return {
    least: 5, most: 600, lay: (R, p) => laundry(R, p),
    dress(R, p, style) {
      const s = finishSet('restroom', style, R.f.b.id), home = p.building === 'house' || R.area < 11, works = !home && (style === 'institutional' || p.id === 'laundromat');
      const set: FinishSet = {
        ...s, id: 'tpl-e/laundry', walls: { mat: 'painted_drywall', colour: blend(s.palette.wall, 0xe8e8e4, 0.5) },
        floor: home ? s.floor : p.id === 'laundromat' ? { mat: 'checker_tile' } : works ? { mat: 'vinyl_tile', variant: 'vct_soft_checker', colour: 0xb0aa9e } : { mat: 'ceramic_tile', colour: 0xa8a298 },
        ceiling: works ? WASHABLE : { shape: 'flat', mat: 'painted_plaster', colour: 0xe8e3d8, lamp: home ? undefined : 'strip' },
        wainscot: home ? undefined : tiled(blend(s.palette.accent, 0xe8e8e4, 0.6), 1.3, blend(s.palette.accent, 0x2a2a2a, 0.15)),
      };
      return { set, warm: home ? 0.75 : 0.55, power: 1.1 };
    },
  };
}

const made = new WeakMap<PRoom, Made>();
export const claimedBy = (r: PRoom) => made.get(r)?.R;

const PLAIN = /curtain|window|plant|rug|glass_walls|brick_accent|chandelier|screen/;

function open(f: Floor, r: PRoom) {
  const st = f.L.provenance?.status;
  return r.reached && !r.faces && !r.look?.classic && !r.look?.set && !curated(f.plan, r) && (!branded(r) || (r.kind === 'laundry' && branded(r)!.role === 'keep')) && !Array.isArray(r.src.furniture) && !r.src.home && st !== 'verified' && st !== 'fixture' && r.h >= 2.3;
}

function tone(warm: number): [number, number, number] {
  const g = 0.93 - warm * 0.12, b = 0.86 - warm * 0.3, k = 0.9 / (0.2126 + 0.7152 * g + 0.0722 * b);
  return [k, g * k, b * k];
}

function skin(st: Stage, r: PRoom, role: 'wall' | 'floor', q: Patch): [Mat, number] {
  if (q.mat === 'steel') return ['metal', q.c ?? 0xb8babc];
  if (q.mat === 'ceramic_tile') return ['floor_tile', q.c ?? 0xb0a898];
  const c = q.c ?? 0x808080, g = st.finishFor(r, role === 'wall' ? { wall: q.mat, wc: c } : { floor: q.mat, fc: c });
  const m = role === 'wall' ? g.wall : g.floor;
  if (!m.startsWith('lib:')) return [m, q.c ?? 0xd8d4cc];
  return q.c !== undefined ? [m, q.c] : [m.replace(/:tint$/, '') as Mat, 0xffffff];
}

function drawPatch(st: Stage, R: Room, q: Patch) {
  const M = st.M;
  if ('r' in q) { const [m, c] = skin(st, R.r, 'floor', q); M.quad(m, c, [q.r.x0, 0.005, q.r.z1], [rw(q.r), 0, 0], [0, 0, -rd(q.r)]); return; }
  const [m, c] = skin(st, R.r, 'wall', q), [fx, fz] = DV[q.e.o.f], y1 = Math.min(q.y1, R.r.h - 0.05);
  const piece = (a: number, b: number) => {
    if (b - a < 0.02 || y1 - q.y0 < 0.02) return;
    const p = R.at(q.e, b, 0.008);
    M.quad(m, c, [p.x, q.y0, p.z], [fz * (b - a), 0, -fx * (b - a)], [0, y1 - q.y0, 0]);
  };
  let t = Math.max(0, q.t0);
  const end = Math.min(q.e.len, q.t1);
  for (const g of q.e.gaps) {
    if (g.t1 <= t || g.t0 >= end || g.y1 < q.y0 || g.y0 > y1) continue;
    piece(t, g.t0 - 0.08); t = g.t1 + 0.08;
  }
  piece(t, end);
}

const KITCHENS = new Set(['commercial_kitchen', 'shared_kitchen']);
const isType = (id: string): id is keyof typeof TEMPLATES => Object.hasOwn(TEMPLATES, id);

export function groupOf(f: Floor, r: PRoom): TplEType | undefined {
  if (r.area < 5 || !open(f, r)) return undefined;
  const p = purposeOf(f, r), id = tradeKitchen(r, p) ? 'commercial_kitchen' : p.id;
  if (!isType(id) || r.area < TEMPLATES[id].least || r.area > TEMPLATES[id].most) return undefined;
  return KITCHENS.has(id) && ofTrade(cuisineOf({ f, r }, p)) ? 'trade_kitchen' : id;
}

grouped('tpl-e', groupOf);

export const pass: Pass = {
  plan(s, plan) { if (switchedOn('studio_apartment')) loneFlats(s, plan); },
  room(f, r, usual) {
    const id = groupOf(f, r);
    if (!id || !switchedOn(id)) return undefined;
    const p = purposeOf(f, r), T = TEMPLATES[id === 'trade_kitchen' ? 'commercial_kitchen' : id];
    let R = new Room(f, r);
    const style = styleOf(f);
    if (!R.edges.length) return undefined;
    const sp = r.src.space && !r.src.space.derived ? r.src.space : undefined;
    if (sp && (sp.stair || sp.features?.some((g) => !PLAIN.test(g.feature)) || (sp.kinds?.length && !sp.kinds.some((k) => normKind(k, f.L.kind) === r.kind)))) return undefined;
    const kept = (!!sp && !!(sp.look || sp.surfaces)) || !!branded(r), named = !!T.alt && !!sp?.furniture?.some((q) => q.asset);
    const ok = !named && T.lay(R, p, style), alt = T.alt?.(R, ok, usual);
    if (alt) R = alt; else if (!ok) return undefined;
    const dress = T.dress(R, p, style);
    made.set(r, { R, group: id, dress, kept });
    if (kept) R.patches = [];
    else wearFinishSet(r, dress.set, { accent: R.accent, lamp: dress.lamp });
    return R.done();
  },
  owns: (_f, r) => made.has(r),
  furnish(f, laid) {
    for (const r of f.plan.rooms) if (r.doors.some((d) => d.kind === 'exit') && made.get(r)?.group === 'studio_apartment') homely.add(r);
    laid.items = laid.items.filter((i) => i.kind !== 'mat' || i.src || !made.has(f.plan.rooms[i.room]) || !/kitchen/.test(f.plan.rooms[i.room].kind));
  },
  finish(_f, r, fin, finishFor) {
    const m = made.get(r);
    if (!m || m.kept) return;
    const out = finishWorn(r, fin, finishFor);
    if (out && fin.ceil === 'sky') Object.assign(out, { ceil: fin.ceil, roof: fin.roof, rc: fin.rc, lamp: undefined });
    if (out && m.dress.drape !== undefined && r.h >= 2.9) out.look = { ...out.look, drape: m.dress.drape };
    return out;
  },
  light(_f, r, was) {
    const m = made.get(r);
    if (!m || (m.kept && r.src.space?.light)) return;
    tended.add(r);
    const [a, b, c] = tone(m.dress.warm);
    return { col: was.col.clone().setRGB(a, b, c), power: m.dress.power };
  },
  draw(f, st) {
    const mine = f.plan.rooms.filter((r) => made.has(r));
    if (!mine.length) return;
    drawFinishSets(st);
    st.M.place();
    for (const r of mine) {
      const { R, dress, kept } = made.get(r)!;
      if (kept && r.src.space?.light) continue;
      for (const q of R.patches) drawPatch(st, R, q);
      if (st.atlas) for (const s of R.signs) {
        const [nx, nz] = DV[s.e.o.f], q = R.at(s.e, s.t, 0.012);
        st.sign(st.atlas.label(s.title, s.bg, s.fg, s.w / s.h, s.sub), q.x, s.y, q.z, nx, nz, s.w, s.h, 0.03);
      }
      const [a, b, c] = tone(dress.warm), enc = (v: number) => Math.round(255 * (v / a) ** (1 / 2.2)), color = (enc(a) << 16) | (enc(b) << 8) | enc(c);
      const here: { x: number; z: number }[] = [];
      for (const l of st.lamps) if (l.room === r.i) { l.color = color; l.power = Math.max(l.power, 2 * dress.power); const [x, z] = f.plan.frame.toLocal(l.x, l.z); here.push({ x, z }); }
      for (const q of R.rects) {
        const [x, z] = rCenter(q);
        if (here.some((h) => Math.hypot(h.x - x, h.z - z) < 6)) continue;
        here.push({ x, z });
        st.lamps.push({ ...st.W(x, Math.max(2.1, Math.min(r.h - 0.6, 6)), z), color, power: 2 * dress.power, range: clamp(r.h * 2.6, 7, 20), room: r.i });
      }
    }
  },
};
