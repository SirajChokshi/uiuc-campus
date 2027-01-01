
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import { seenIn } from '../gen/barkit-seen.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { approach, keepOut } from '../gen/ease-clear.ts';
import { zoneOf } from '../gen/spacing.ts';
import { clamp, inset, overlaps, rCenter, rd, rw } from '../geom.ts';
import { clearAt, type Side } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { claimedBy } from './claimed.ts';
import type { Floor, Laid } from './pass.ts';
import { behind } from './props-fit.ts';
import { purposeOf } from './sense-purpose.ts';
import { kept } from './stock-fill.ts';
import { hash } from './surfaces-tone.ts';
import { ahead, dist, facing, itemRect, pos, Space } from './wide-homestore-floor.ts';
import { gear, sizeOf, type Fitted, type Piece } from './wide-homestore-gear.ts';

export type Store = 'household' | 'service' | 'pantry' | 'linen';

const PURPOSES = new Set(['storeroom', 'closet', 'janitor_closet']);
const LISTED = new Set(['storage_shelf', 'storage_cabinet', 'shelf', 'shelving', 'shelves', 'boxes', 'workbench', 'tool_cabinet', 'lockers']);
const PLAIN = /storage_shelf|pallet|storage_cabinet|tool_cabinet|workbench|lockers|^shelf$|^crates$|^cabinet$|boxes/;
const FIXED = /^(column|pillar)$/;
const TRADE = /^(shop|restaurant|cafe|bar|kitchen_pro|salon|clinic|counter|bank)$/;
const OTHER = /vacant|vacated|disused|abandon|unfurnished|unfinished|\bempty\b|decommission|for lease|unknown|former|self.?storage|garage|parking|wine|cellar|crawl|attic|roof|outdoor|chemical|hazard|medical|sterile|soiled|blood|music|instrument|piano|\bart\b|costume|prop|scenery|chair|table|furniture|athletic|sport|computer|server|electric|boiler|mechanical|hvac|laundry|coat|stroller|storm|shelter|tornado|safe room|retail|shop|\bstore\b|restaurant|kitchen|receiving|loading|shipping/;
const ODD_HOST = /self.?storage|storage units|mini.?storage|greenhouse|substation|fire station|burn|police|warehouse/;

export function storeOf(f: Floor, r: PRoom, items: Item[]): Store | undefined {
  if (r.kind !== 'storage' || !f.opts.modelOf) return undefined;
  const s = r.src, raw = String(s.furnishingSet || s.kind).toLowerCase();
  if (raw !== 'storage' && raw !== 'closet' && raw !== 'storeroom') return undefined;
  if (r.area < 6 || r.area > 160 || r.h < 2.3 || Math.min(rw(r.inner), rd(r.inner)) < 1.6) return undefined;
  if (claimedBy(f.plan, r.i) || kept(f) || s.tenant || Array.isArray(s.furniture) || s.home || r.look?.set || r.faces) return undefined;
  if (branded(r) || zoneOf(r) || curated(f.plan, r) || sportOf(s, r.kind) || f.opts.local?.(r).length || seenIn(f.plan, r)) return undefined;
  if (s.space && (!s.space.derived || s.space.features?.length || s.space.furniture?.length || s.space.layout)) return undefined;
  if (f.plan.links.some((l) => l.room === r.i) || f.stairs.some((q) => q.link.room === r.i)) return undefined;
  if (r.doors.some((d) => d.kind === 'open')) return undefined;
  if (Array.isArray(s.furnishings) && s.furnishings.some((q) => q?.item && !LISTED.has(String(q.item).toLowerCase()))) return undefined;
  if (items.some((i) => !FIXED.test(i.kind) && !PLAIN.test(nameOf(i)) && !/floor_mat|electrical_panel/.test(nameOf(i)))) return undefined;
  const text = `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase().replace(/[_-]+/g, ' ');
  if (OTHER.test(text) || ODD_HOST.test(`${f.b.name ?? ''} ${f.L.name ?? ''}`.toLowerCase())) return undefined;
  const p = purposeOf(f, r);
  if (!PURPOSES.has(p.id) || p.tenant) return undefined;
  const next = r.doors.map((d) => f.plan.rooms[d.a === r.i ? d.b : d.a]).filter(Boolean);
  if (next.length && next.every((o) => o.src.tenant || TRADE.test(o.kind))) return undefined;
  const firms = f.use === 'dorm' ? [] : f.tenants.filter((t) => !/apartment|residential|housing|dorm/.test(String(t.category ?? '')));
  if (firms.length && (firms.some((t) => t.storefront === 'whole_building') || f.plan.rooms.some((o) => o.src.tenant || TRADE.test(o.kind)))) return undefined;

  if (/pantry|\bfood\b|grocer|provisions|larder/.test(text) || (!text.trim().replace('storage', '') && next.length && next.every((o) => o.kind === 'kitchen' || o.kind === 'dining'))) return 'pantry';
  if (/linen|bedding|towel/.test(text)) return 'linen';
  if (p.id === 'janitor_closet' || /janitor|custodi|housekeep|clean|maint|utilit|service|suppl|tool|repair|facilit|support/.test(text)) return 'service';
  return 'household';
}
const nameOf = (i: Item) => (i.model ? i.model.split('|')[0] : i.kind);
const cover = (l: Item[]) => l.reduce((a, i) => a + (i.y < 0.3 && i.h > 0.3 && !FIXED.test(i.kind) ? i.w * i.d : 0), 0);
const isShelf = (i: Item) => i.kind === 'shelf' || /storage_shelf/.test(nameOf(i));
const isPallet = (i: Item) => i.kind === 'crates' || /pallet/.test(nameOf(i));
const snap = (v: number) => Math.round(v * 20) / 20;

const LIB = {
  chest: ['home_dorm_dresser', true],
  tall: ['home_dresser', false],
  fridge: ['home_mini_fridge', true],
  cabinet: ['util_storage_cabinet', false],
  tools: ['util_tool_cabinet', false],
  freezer: ['com_chest_freezer', false],
} as const;
type Lib = keyof typeof LIB;
type What = Piece | `@${Lib}`;

interface Scheme { shelf: Piece; all: boolean; more: What[]; sign: string }

function planFor(t: Store, f: Floor, A: number): Scheme {
  switch (t) {
    case 'household':
      if (f.use === 'house') return { shelf: 'woodshelf', all: true, more: ['woodshelf', '@chest', 'stack', 'woodshelf', 'luggage', '@tall'], sign: '' };
      if (f.use === 'dorm') return { shelf: 'shelf', all: false, more: ['shelf', 'luggage', '@fridge', 'shelf', '@chest', 'stack'], sign: A >= 20 ? 'STUDENT STORAGE' : '' };
      return { shelf: 'shelf', all: false, more: ['shelf', 'stack', '@tall', 'shelf', 'luggage', 'dolly'], sign: A >= 20 ? 'RESIDENT STORAGE' : '' };
    case 'service': return { shelf: 'supplies', all: false, more: A < 14 ? ['cart', 'supplies'] : ['bench', 'cart', '@tools', 'supplies', '@cabinet', 'ladder'], sign: A >= 20 ? 'MAINTENANCE' : '' };
    case 'pantry': return { shelf: 'pantry', all: true, more: A < 12 ? ['pantry'] : ['@freezer', 'pantry'], sign: A >= 20 ? 'PANTRY' : '' };
    case 'linen': return { shelf: 'linen', all: true, more: ['linen'], sign: '' };
    default: { const never: never = t; return never; }
  }
}

const SIGNS = [0x2e3e50, 0x3e4a3e, 0x5a3a30, 0x44403c];

export function layStore(f: Floor, r: PRoom, t: Store, had: Item[]): Laid | undefined {
  const A = r.area, P = planFor(t, f, A), seed = hash(`${f.b.id}:${r.src.id}`) % 12;
  let k = seed, mine = 0;
  const make = (what: Piece, extra = '', w?: number, h?: number, d?: number): Fitted => {
    const s = sizeOf(what);
    return gear(what, r.i, k++, extra, [snap(w ?? s[0]), Math.min(h ?? s[1], Math.floor((r.h - 0.25) * 20) / 20), snap(d ?? s[2])]);
  };
  const at = (it: Fitted, o: Item): Fitted => ({ ...it, x: o.x, z: o.z, yaw: o.yaw });

  const stay: Fitted[] = [];
  let shelves = 0;
  for (const o of had) {
    const wall = behind(r, o) < 0.45;
    if (isPallet(o) && t !== 'service' && o.w >= 0.8 && o.d >= 0.7) {
      if (t === 'pantry' || t === 'linen') continue;
      stay.push(at(make('heap', '', Math.min(o.w, 1.3), 1.1, Math.min(o.d, 1.1)), o)); mine++;
    } else if (isShelf(o) && o.w >= 0.9 && (P.all || shelves++ % 2 === 0)) {
      stay.push(at(make(P.shelf, wall ? '' : 'open', o.w, undefined, Math.max(o.d, 0.5)), o)); mine++;
    } else stay.push(o);
  }

  const S = new Space(f, r, stay), narrow = Math.min(S.W, S.D);
  for (const q of keepOut(r)) S.reserve(q);
  if (A >= 14) for (const d of r.doors) if (d.kind !== 'window') S.reserve(approach(d, r.i, d.gap + 1.6, -0.4));
  for (const i of stay) if (/electrical_panel/.test(nameOf(i))) S.reserve(inset(itemRect(i), -0.5));
  for (const i of stay) if (i.solid && i.h > 1.2) S.keep(pos(i), facing(i), i.d / 2 + 0.4, i.w * 0.8, 0.75);

  const group = (what: What): Fitted[] | null => {
    if (what[0] !== '@') return [make(what as Piece, '', A < 12 && /shelf|supplies|pantry|linen/.test(what) ? 1.1 : undefined)];
    const [id, top] = LIB[what.slice(1) as Lib], it = S.model(`furn_${id}`);
    if (!it) return null;
    return top ? [it, { ...gear('topper', r.i, k++), y: it.h }] : [it];
  };
  const walls = [...new Map(S.walls.filter((s) => !s.w.gap).map((s) => [s.w, s])).values()];
  const front = narrow < 2.6 ? 0.8 : 1.0, goal = A * (A < 14 ? 0.26 : 0.22), most = clamp(Math.round(A / 7), 2, 10);
  const used = new Map<What, number>();
  const first = stay.find((i) => i.solid && i.kind === 'shelf'), anchor: XZ = first ? pos(first) : S.far;
  let added = 0;
  for (let i = 0, miss = 0; added < most && miss < P.more.length && (added < 1 || cover(stay) + cover(S.items) < goal); i++) {
    const what = P.more[i % P.more.length], n = used.get(what) ?? 0;
    const g = n < (what === P.shelf ? 6 : A > 60 ? 2 : 1) ? group(what) : null;
    const aim = added % 3 === 2 ? S.far : S.items.length ? pos(S.items[S.items.length - 1]) : anchor;
    if (g && S.near(g, aim, front, 0.06)) { used.set(what, n + 1); added++; mine++; miss = 0; } else miss++;
  }
  if (A >= 40 && narrow >= 5 && !P.all && cover(stay) + cover(S.items) < A * 0.14) {
    const it = make('heap');
    let tries = 0;
    for (const p of S.spots(ahead(rCenter(r.inner), S.inward, 0.5), 0.5, 4)) {
      if (!S.inside(inset(itemRect({ ...it, x: p[0], z: p[1] }), -1.4))) continue;
      if (S.put([it], p, S.inward, 1.3)) { mine++; break; }
      if (++tries > 40) break;
    }
  }

  const all = [...stay, ...S.items], solid = all.filter((i) => i.solid);
  if (mine < 2 || !solid.some((i) => i.kind === 'shelf') || cover(solid) < Math.min(A, 100) * 0.1) return undefined;

  const hung: Fitted[] = [];
  const hang = (it: Fitted, y: number) => {
    y = Math.min(y, r.h - it.h - 0.12);
    const half = it.w / 2;
    let best: Fitted | null = null, top = -Infinity;
    for (const s of walls) for (let u = half + 0.25; u <= s.len - half - 0.25; u += 0.3) {
      if (!clearAt(s.w, u, half + 0.2, y - 0.1, y + it.h + 0.1) || s.w.cuts.some((q) => q.kind !== 'window' && q.t0 < u + half + 0.7 && q.t1 > u - half - 0.7)) continue;
      const [x, z] = s.at(u, it.d / 2 + 0.03), yaw = yawFromDir(s.n[0], s.n[1]);
      const [qx, qz] = s.at(u, 0.8), q = itemRect({ x: qx, z: qz, w: it.w + 0.4, d: 1.6, yaw });
      if ([...solid, ...stay].some((o) => o.y + o.h > y - 0.08 && overlaps(itemRect(o), q)) || hung.some((o) => dist(pos(o), [x, z]) < (o.w + it.w) / 2 + 0.4)) continue;
      const score = -(s.n[0] * S.inward[0] + s.n[1] * S.inward[1]) * 2 - Math.abs(u - s.len / 2) * 0.2;
      if (score > top) { top = score; best = { ...it, x, z, y, yaw }; }
    }
    if (best) { hung.push(best); S.items.push(best); }
  };
  if (P.sign) hang(gear('name', r.i, 0, `${SIGNS[hash(f.b.id) % SIGNS.length].toString(16)},f4f0e6,${P.sign}`, [1.4, 0.35, 0.03]), 2.3);
  if (A >= 16 && f.use !== 'house' && t !== 'linen' && t !== 'pantry') hang(gear('notice', r.i, 0, t === 'service' ? 'work' : '', [0.96, 0.64, 0.04]), 1.3);
  return { items: [...stay, ...S.items], npcs: [] };
}
