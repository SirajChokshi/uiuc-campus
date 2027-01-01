import type { Look } from '../character.ts';
import type { Item } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import { inPoly, rd, rw } from '../geom.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { Face } from '../ornament.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { claimed } from './tpl-d-claim.ts';
import { layDorm } from './tpl-d-dorm.ts';
import { Kit, hash, type Made } from './tpl-d-kit.ts';
import { layOffice } from './tpl-d-office.ts';

const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const NOT_OFFICE = /vacant|raw office|shell\b|unfinished|storage|warehouse|control room|kennel|operating|surgery|clean ?room|exhibit|gallery/i;
const PLUMBING = /^(sink|toilet|shower|bathtub|vanity|stall)$/;
const FIXED = /^(column|pillar)$/;

const made = new WeakMap<Plan, { K: Kit; v: number; rooms: Map<number, Made> }>();
const of = (f: Floor, r: PRoom) => made.get(f.plan)?.rooms.get(r.i);

export function templateFor(f: Floor, r: PRoom): 'dorm' | 'office' | undefined {
  const s = r.src;
  const what = r.kind === 'dorm' ? 'dorm' : r.kind === 'open_office' ? 'office' : undefined;
  if (!what || !r.reached || SKIP.has(f.b.id) || Array.isArray(s.furniture) || r.faces || branded(r) || zoneOf(r) || partOf(r) || curated(f.plan, r)) return undefined;
  const sp = s.space;
  if (sp && !sp.derived && !(what === 'dorm' && sp.shared && !sp.features?.length && sp.layout !== 'open')) return undefined;
  if (r.look && !sp) return undefined;
  if (f.opts.local?.(r).length) return undefined;
  if (Math.min(rw(r.inner), rd(r.inner)) < 1.8) return undefined;
  if (what === 'office' && (r.area < 14 || r.area > 1500 || NOT_OFFICE.test(`${s.name ?? ''} ${s.use ?? ''}`))) return undefined;
  if (what === 'dorm' && (r.area < 6 || r.area > 120 || /^study room/.test(String(s.name ?? '').toLowerCase()))) return undefined;
  return what;
}

function room(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined {
  const what = templateFor(f, r);
  if (!what) return undefined;
  let F = made.get(f.plan);
  if (!F) made.set(f.plan, (F = { K: new Kit(f), v: hash(f.b.id) % 997, rooms: new Map() }));
  const listed = Array.isArray(r.src.furnishings) ? r.src.furnishings.map((q) => String(q?.item ?? '')).join(' ') : '';
  const kept: Item[] = what === 'dorm' && /sink|toilet|shower|bath/.test(listed) ? usual().items.filter((i) => (PLUMBING.test(i.kind) || FIXED.test(i.kind)) && i.model) : [];
  const got = (what === 'dorm' ? layDorm : layOffice)(f, r, F.K, F.v, kept);
  if (!got) return undefined;
  F.rooms.set(r.i, got);
  claimed.add(r);
  r.look = got.look;
  return { items: got.items, npcs: got.npcs };
}

function finishOf(r: PRoom, look: Look, finishFor: Stage['finishFor']): Finish {
  const { floor, wall, ceiling, fc, wc, cc, ...rest } = look;
  const src = { ...r.src, finish: undefined, floorMaterial: floor, wallMaterial: wall, ceilingMaterial: ceiling, wallColor: undefined };
  const out = finishFor({ ...r, src }, { ...rest, ceiling });
  const tints = (m: string | undefined) => !!m && (!m.startsWith('lib:') || m.endsWith(':tint'));
  if (fc !== undefined && tints(out.floor)) out.fc = fc;
  if (wc !== undefined && tints(out.wall)) out.wc = wc;
  if (cc !== undefined && tints(out.roof ?? 'wall_paint')) out.rc = cc;
  if (look.wainscot !== undefined) out.wainscot = look.wainscot || undefined;
  out.look = look;
  return out;
}

function tone(m: Made): [number, number, number] {
  const g = 0.93 - m.warm * 0.12, b = 0.86 - m.warm * 0.3, k = 0.9 / (0.2126 + 0.7152 * g + 0.0722 * b);
  return [k, g * k, b * k];
}

export const pass: Pass = {
  room,
  owns: (_f, r) => claimed.has(r),
  finish(f, r, fin, finishFor) {
    const m = of(f, r);
    if (!m) return;
    const own = r.src.space && !r.src.space.derived ? r.src.space.look : undefined;
    const out = finishOf(r, m.look, finishFor);
    if (!own) return out;
    return {
      ...fin, look: m.look, trim: m.look.trim ?? fin.trim, lamp: m.look.lamp ?? fin.lamp,
      ...(own.floor || own.fc !== undefined ? {} : { floor: out.floor, fc: out.fc, turned: out.turned }),
      ...(own.wall || own.wc !== undefined ? {} : { wall: out.wall, wc: out.wc }),
    };
  },
  light(f, r, t) {
    const m = of(f, r);
    if (!m) return;
    const [a, b, c] = tone(m);
    return { col: t.col.clone().setRGB(a, b, c), power: Math.max(t.power, m.power) };
  },
  draw(f, st) {
    const F = made.get(f.plan);
    if (!F) return;
    for (const l of st.lamps) { const m = F.rooms.get(l.room); if (m) l.power = Math.max(l.power, 2 * m.power); }
    for (const [i, m] of F.rooms) {
      const r = f.plan.rooms[i];
      for (const { box: [x0, z0, x1, z1], look } of m.mats ?? []) {
        if (![[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) => inPoly(r.poly, x, z))) continue;
        const g = finishOf(r, look, st.finishFor);
        st.M.place();
        st.M.quad(g.floor, g.fc, [x0, 0.006, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1]);
      }
      const q = m.feature;
      if (!q || st.low) continue;
      const w = q.w, sg = w.left === i ? 1 : -1, ext = w.left < 0 || w.right < 0;
      const g = finishOf(r, q.look, st.finishFor), fin = st.fin[i];
      st.M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
      const face = new Face(st.M, ext ? 0 : sg * 0.08, sg), y0 = fin.wainscot ? 1.11 : 0.16;
      face.flat(g.wall, g.wc, q.t0, q.t1, y0, Math.min(1.6, r.h), 0.008, 0.9, 1);
      face.flat(g.wall, g.wc, q.t0, q.t1, 1.6, r.h - 0.5, 0.008, 1, 1);
      face.flat(g.wall, g.wc, q.t0, q.t1, r.h - 0.5, r.h, 0.008, 1, 0.8);
      st.M.place();
    }
  },
};
