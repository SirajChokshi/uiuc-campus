import { seenIn } from '../gen/barkit-seen.ts';
import type { Item } from '../furnish.ts';
import { clamp } from '../geom.ts';
import type { Finish } from '../looks/stage.ts';
import type { Plan, PRoom } from '../plan.ts';
import { shared } from './adopt-on.ts';
import { claimedBy, ownerOf } from './claimed.ts';
import { authorship } from './fixtures-place.ts';
import type { Floor, Laid, Pass, Site } from './pass.ts';
import { layWorkshop } from './rule-workshop-layout.ts';
import { callingOf, type Calling, type Trade } from './rule-workshop-trades.ts';
import { pass as shops } from './shops.ts';
import { applyFinishSet, finishSet, type Ceiling, type FinishSet, type Skin, type Style, type Wainscot } from './surfaces-sets.ts';
import { hash } from './surfaces-tone.ts';
import { jobOf } from './work-kinds.ts';

const laid = new WeakMap<Plan, Map<number, Trade>>();
export function workshopIn(plan: Plan, room: number): Trade | undefined { return laid.get(plan)?.get(room); }

const SNUG = /^(jewel|music|craft|darkroom)$/;
const WARM = /^(jewel|music|craft|roast|wood|farm|ceramics)$/;

function lower(s: Site, p: Plan) {
  for (const r of p.rooms) {
    if (r.kind !== 'workshop' || r.h < 3.8 || r.area > 60 || r.src.space || r.look?.height) continue;
    if (r.doors.some((d) => d.kind === 'open' || d.kind === 'exit') || p.links.some((l) => l.room === r.i)) continue;
    const c = callingOf(s, p, r);
    if (!c || !SNUG.test(c.trade)) continue;
    const h = r.area < 30 ? 3.1 : 3.3;
    if (r.walls.some((w) => w.cuts.some((k) => k.y1 > h - 0.3 && (k.kind !== 'window' || h - 0.3 - k.y0 < 0.9)))) continue;
    r.h = h;
    for (const w of r.walls) for (const k of w.cuts) {
      if (k.y1 <= h - 0.3) continue;
      k.y1 = h - 0.3;
      for (const d of r.windows) if (d.wall === w) { const t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz; if (Math.abs((k.t0 + k.t1) / 2 - t) < 0.05) d.h = k.y1 - k.y0; }
    }
  }
}

const cover = (l: Item[]) => l.reduce((s, i) => s + (i.y < 0.3 && i.h > 0.3 ? i.w * i.d : 0), 0);

function room(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined {
  if (r.kind !== 'workshop' || !f.opts.modelOf || ownerOf(f.plan, r.i) || claimedBy(f.plan, r.i)) return undefined;
  const c: Calling | undefined = callingOf(f, f.plan, r);
  if (!c || f.opts.local?.(r).length || seenIn(f.plan, r)) return undefined;
  const job = jobOf(f, r);
  if (job && (job.trade === 'garage' || job.trade === 'bulk' || job.trade === 'stalls' || job.trade === 'pens' || job.trade === 'warehouse')) return undefined;
  if (job?.trade === 'shop' && (c.trade === 'general' || c.trade === 'machine')) return undefined;
  if (r.doors.some((d) => d.kind === 'exit') && r.src.tenant && c.trade !== 'jewel' && shops.room?.(f, r, usual)) return undefined;
  const got = layWorkshop(f, r, c);
  if (!got) return undefined;
  const was = usual();
  if (was.items.some((i) => i.kind === 'parked_car' || i.kind === 'engine_truck')) return undefined;
  if (cover(got.items) < Math.min(cover(was.items), r.area * 0.2) * 0.9 || cover(got.items) < Math.min(r.area, 300) * 0.05) return undefined;
  let m = laid.get(f.plan);
  if (!m) laid.set(f.plan, (m = new Map()));
  m.set(r.i, c.trade);
  return got;
}

const paint = (colour: number): Skin => ({ mat: 'painted_drywall', colour });
const block = (colour: number): Skin => ({ mat: 'painted_block', colour });
const band = (s: Skin, height: number, cap: number): Wainscot => ({ kind: 'band', ...s, height, cap });
const timber = (colour: number, height = 1.1) => band({ mat: 'wood_panel', colour }, height, colour);
const beams = (colour = 0xd8cbb4): Ceiling => ({ shape: 'beams', mat: 'painted_plaster', colour, lamp: 'pendant' });
const deck: Ceiling = { shape: 'open', mat: 'exposed_structure' };
const concrete: Skin = { mat: 'sealed_concrete' };

interface Dress { style: Style; floor: Skin; walls: Skin; accent?: Skin; ceiling: Ceiling; wainscot?: Wainscot; trim: number }

function dressFor(t: Trade, n: number): Dress {
  const pick = <T>(l: T[]) => l[n % l.length];
  switch (t) {
    case 'jewel': { const a = pick([0x4a5e54, 0x46546a, 0x6a4a4a]); return { style: 'classic', floor: { mat: 'wood_plank' }, walls: paint(0xcfc2aa), accent: { mat: 'wallpaper', colour: a }, ceiling: beams(0xdccfb8), wainscot: band({ mat: 'wainscot', colour: 0x6a4630 }, 1.0, 0x6a4630), trim: 0x6a4630 }; }
    case 'music': return { style: 'warm', floor: { mat: 'wood_plank' }, walls: paint(0xc8b498), accent: { mat: 'brick', colour: 0x9a6450 }, ceiling: beams(), wainscot: timber(0x7a5a40), trim: 0x6a4a34 };
    case 'craft': return { style: 'warm', floor: { mat: 'wood_plank' }, walls: paint(0xd4c6b0), accent: paint(0x8a7a84), ceiling: beams(), wainscot: band({ mat: 'wainscot', colour: 0xe0d8c8 }, 1.0, 0xe0d8c8), trim: 0x8a6a4e };
    case 'roast': return { style: 'warm', floor: { mat: 'polished_concrete' }, walls: paint(0xc4b49c), accent: { mat: 'brick', colour: 0x9a6450 }, ceiling: { shape: 'open', mat: 'exposed_structure', variant: 'exposed_dark_deck' }, wainscot: timber(0x6a4a34, 1.2), trim: 0x4a3428 };
    case 'farm': return { style: 'warm', floor: { mat: 'sealed_concrete', colour: 0x7a7064 }, walls: { mat: 'wood_panel', colour: 0xa88a68 }, ceiling: deck, wainscot: timber(0x7a5a40, 1.2), trim: 0x5e4030 };
    case 'grounds': return { style: 'warm', floor: { mat: 'sealed_concrete', colour: 0x7a746a }, walls: block(0xc4bca8), ceiling: deck, wainscot: band(block(0x5e7458), 1.2, 0x3e4a3a), trim: 0x4a4a44 };
    case 'potting': return { style: 'warm', floor: concrete, walls: block(0xc8c4b0), accent: { mat: 'wood_panel', colour: 0xa88a68 }, ceiling: deck, wainscot: band(block(0x7a8a6c), 1.1, 0x5a6a50), trim: 0x5a5044 };
    case 'prep': case 'cores': return { style: 'institutional', floor: concrete, walls: block(0xc6bca6), ceiling: { shape: 'grid', mat: 'acoustic_tile', colour: 0xe2ded6 }, wainscot: band(block(0x8a7c64), 1.1, 0x5e5446), trim: 0x5a5044 };
    case 'wood': return { style: 'warm', floor: concrete, walls: paint(0xcbbfa8), accent: { mat: 'wood_panel', colour: 0xb89a74 }, ceiling: deck, wainscot: timber(0x9a7a58, 1.3), trim: 0x6a4a34 };
    case 'ceramics': return { style: 'warm', floor: concrete, walls: paint(0xd0c6b4), accent: { mat: 'brick', colour: 0xa8705c }, ceiling: deck, wainscot: band(paint(0x9a7a64), 1.1, 0x6a5040), trim: 0x5a4a40 };
    case 'meat': return { style: 'institutional', floor: { mat: 'quarry_tile' }, walls: { mat: 'wall_tile', colour: 0xe2e0da }, ceiling: { shape: 'grid', mat: 'vinyl_ceiling_tile' }, trim: 0x5a4a44 };
    case 'darkroom': return { style: 'modern', floor: { mat: 'polished_concrete' }, walls: paint(0xa8a298), accent: paint(0x6e6862), ceiling: { shape: 'flat', mat: 'painted_plaster', colour: 0x9a958e, lamp: 'recessed' }, wainscot: band(paint(0x6e6862), 1.0, 0x3a3836), trim: 0x34312e };
    case 'maker': case 'project': case 'signs': { const a = pick([0x3e5a7a, 0xa8683a, 0x4a6a5e]); return { style: 'modern', floor: { mat: 'polished_concrete' }, walls: paint(0xcac4b8), accent: paint(a), ceiling: deck, wainscot: band(paint(0x8e8a82), 1.1, 0x4a4a48), trim: 0x3a3a38 }; }
    case 'machine': case 'general': case 'contractor': case 'packing': { const a = pick([0x5a6e80, 0x6a7a64, 0x8a6a58, 0x7a7a74]); return { style: 'institutional', floor: concrete, walls: block(pick([0xc8c0ae, 0xc2c0b4, 0xcabca4])), ceiling: deck, wainscot: band(block(a), 1.25, 0x4a4a48), trim: 0x4a4a48 }; }
    default: { const never: never = t; return never; }
  }
}

export function workshopFinish(f: Floor, r: PRoom, t: Trade): FinishSet {
  const n = hash(r.src.tenant ?? f.b.id), d = dressFor(t, n), base = finishSet('workshop', d.style, n);
  const wall = d.walls.colour ?? 0xc8c0b0;
  return {
    id: `ruleworkshop/${t}`, keeps: t !== 'meat' && t !== 'darkroom', type: SNUG.test(t) && t !== 'darkroom' ? 'office' : 'workshop', style: d.style,
    floor: d.floor, walls: d.walls, accent: d.accent, ceiling: d.ceiling, wainscot: d.wainscot,
    baseboard: { colour: d.trim, height: 0.12, kit: false }, trim: { colour: d.trim, crown: false, picture: SNUG.test(t) && t !== 'darkroom' && r.h > 3 ? 2.75 : undefined },
    palette: { ...base.palette, wall, accent: d.accent?.colour ?? d.wainscot?.colour ?? base.palette.accent },
  };
}

export const pass: Pass = {
  plan: lower,
  room,
  finish(f, r, fin, finishFor) {
    const t = workshopIn(f.plan, r.i);
    if (!t || !shared('cut4-surfaces') || typeof fin?.wall !== 'string' || fin.ceil === 'sky' || fin.ceil === 'dome' || fin.look?.classic) return undefined;
    if (fin.floor.startsWith('lib:own:') || fin.wall.startsWith('lib:own:') || (r.look && authorship(f, r) === 'kept')) return undefined;
    const set = workshopFinish(f, r, t), out: Finish = applyFinishSet(r, set, fin, finishFor, {});
    if (set.ceiling.shape === 'open' && out.ceil !== 'open' && fin.ceil === 'open' && !set.ceiling.variant) Object.assign(out, { ceil: 'open', roof: fin.roof, rc: fin.rc, deep: fin.deep, lamp: fin.lamp });
    return out;
  },
  light(f, r, tone) {
    const t = workshopIn(f.plan, r.i);
    if (!t || r.src.space?.light) return undefined;
    const w = WARM.test(t) ? 0.85 : t === 'meat' ? 0.4 : 0.65, c = [1, 0.93 - w * 0.12, 0.86 - w * 0.3], k = 0.9 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
    return { col: tone.col.clone().setRGB(c[0] * k, c[1] * k, c[2] * k), power: clamp(tone.power, 0, 2) };
  },
};
