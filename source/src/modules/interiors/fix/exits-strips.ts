
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, clamp, cleanPoly, edgeDist, inPoly, inRect, maxRect, overlaps, polyArea, rArea, rCenter, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { entryFloor, frameFor } from '../plan.ts';

export const NARROW = 2.6, LONG = 10;
const USABLE = 3.5;

const WORK = new Set<Kind>(['office', 'open_office', 'meeting', 'lounge']);
const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const VACANT = /unconfirmed|unidentified|vacant|available|unknown|for lease|unoccupied/i;

interface Cell { r: InteriorRoom; p: Polygon; box: Rect; k: Kind; a: number; inner?: Rect }

const short = (b: Rect) => Math.min(rw(b), rd(b)), long = (b: Rect) => Math.max(rw(b), rd(b));
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const cm = (v: number) => Math.round(v * 100) / 100;
const fixed = (r: InteriorRoom) => !!(r.unit || r.home || r.verified || Array.isArray(r.furniture));
const special = (r: InteriorRoom) => !!r.space && !r.space.shared && !r.spaceOf;
const notable = (r: InteriorRoom) => !!(r.name || r.tenant || r.number || special(r));
const plain = (r: InteriorRoom) => !fixed(r) && !notable(r) && !r.furnishingSet;

function innerOf(p: Polygon): Rect {
  const box = rectOf(p[0]);
  if (p.length === 1 && polyArea(p) > rArea(box) * 0.97) return box;
  const g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 4000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? { x0: g.x0 + q[0] * g.cell, z0: g.z0 + q[1] * g.cell, x1: Math.min(box.x1, g.x0 + q[2] * g.cell), z1: Math.min(box.z1, g.z0 + q[3] * g.cell) } : box;
}
const inner = (c: Cell) => (c.inner ??= innerOf(c.p));

export function isStrip(p: Polygon) {
  const box = rectOf(p[0]), a = polyArea(p);
  if (long(box) <= LONG) return false;
  if (short(box) < NARROW) return true;
  if (short(box) > 4.5 || a / long(box) >= NARROW) return false;
  const b = innerOf(p);
  return short(b) < NARROW && long(b) > LONG * 0.6;
}
const considered = (r: InteriorRoom, k: Kind) => WORK.has(k) && r.kind !== 'other' && r.kind !== 'suite' && !fixed(r);

export const lanky = (p: Polygon) => {
  const box = rectOf(p[0]), w = polyArea(p) / long(box);
  return long(box) > LONG && w < 3.2 && long(box) > w * 3.6 && short(innerOf(p)) < 3.3;
};

export function mendStrips(L: InteriorLayout, b: Building, ents: Entrance[]) {
  if (SKIP.has(b.id) || L.provenance?.status === 'fixture' || L.provenance?.status === 'verified') return;
  try {
    const doors = new Map(ents.map((e) => [e, entryFloor(L, ents, e, b.entrances)]));
    L.floors.forEach((f, i) => {
      const maybe = f.rooms.some((r) => {
        if (!r.polygon?.[0] || !considered(r, normKind(r.kind, L.kind))) return false;
        const box = rectOf(r.polygon[0]), span = Math.hypot(rw(box), rd(box));
        return span > LONG && polyArea(r.polygon) < span * (notable(r) ? 3.2 : NARROW * 1.2);
      });
      if (!maybe) return;
      const was = { rooms: f.rooms, openings: f.openings };
      const mine = ents.filter((e) => doors.get(e) === f);
      if (mendFloor(L, i, frameFor(f, b.polygon), mine) && ents.some((e) => entryFloor(L, ents, e, b.entrances) !== doors.get(e))) Object.assign(f, was);
    });
  } catch (err) { console.warn(`[interiors] could not mend narrow rooms in ${b.id}`, err); }
}

function mendFloor(L: InteriorLayout, i: number, F: Frame2, ents: Entrance[]) {
  const f = L.floors[i], kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
  const loc = (p: XZ) => F.toLocal(p[0], p[1]);
  const world = (p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [cm(w[0]), cm(w[1])]; };
  const cell = (r: InteriorRoom): Cell => { const p = F.polyToLocal(r.polygon); return { r, p, box: rectOf(p[0]), k: kind(r), a: polyArea(p) }; };
  const cells = f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length > 2).map(cell);
  const strips = cells.filter((c) => considered(c.r, c.k) && (isStrip(c.p) || (!!c.r.name && !/\brow\b|carrel|gallery|alcove/i.test(c.r.name) && lanky(c.p))));
  if (!strips.length) return false;

  let openings: InteriorOpening[] = (f.openings ?? []).slice();
  const links = [...(f.links ?? []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l?.at).map((l) => loc(l.at));
  const exits = [...openings.filter((o) => o?.kind === 'exit' && o.at).map((o) => loc(o.at)), ...ents.map((e) => loc(e.at))];
  const byId = new Map(cells.map((c) => [c.r.id, c]));
  const ways = (c: Cell) => openings.filter((o) => o?.at && o.kind !== 'window' && o.between?.includes(c.r.id) && o.between.length === 2);
  const across = (c: Cell, o: InteriorOpening) => byId.get(o.between!.find((id) => id !== c.r.id) ?? '');
  const onHall = (c: Cell) => ways(c).some((o) => { const q = across(c, o); return !!q && isCirculation(q.k); });
  const loose = (c: Cell) => openings.some((o) => o?.at && !o.between && o.kind !== 'exit' && o.kind !== 'window' && edgeDist(c.p, ...loc(o.at)) < 0.5);
  const taken = new Set<Cell>(strips);
  const like = (k: Kind) => cells.find((c) => c.k === k && c.r.finish)?.r.finish;
  let changed = false;

  const put = (c: Cell, r: InteriorRoom) => { c.r = r; c.k = kind(r); byId.set(r.id, c); };
  const moveTo = (s: Cell, to: Cell) => { put(to, { ...s.r, id: to.r.id, polygon: to.r.polygon }); taken.add(to); };

  for (const s of strips.slice().sort((m, n) => +notable(n.r) - +notable(m.r))) {
    const mid = rCenter(s.box), own = ways(s);
    const front = exits.some((e) => off(s.p, e) < 4);
    const through = own.length > 1 || links.some((l) => inPoly(s.p, l[0], l[1])) || (front && own.length > 0) || own.some((o) => o.kind === 'open');

    let moved = false;
    if (notable(s.r) || s.k === 'meeting' || s.k === 'lounge') {
      const reach = s.r.tenant ? 40 : notable(s.r) ? 60 : 25;
      const fits = (c: Cell) => {
        if (taken.has(c) || !plain(c.r) || c.a < Math.max(12, s.a * 0.5) || c.a > Math.max(notable(s.r) ? 90 : 60, s.a * 2.5)) return false;
        const b = inner(c);
        return short(b) >= USABLE && long(b) < short(b) * 3 && ways(c).length > 0 && !exits.some((e) => off(c.p, e) < 4);
      };
      const nearest = (ok: (c: Cell) => boolean) => cells.filter((c) => ok(c) && fits(c)).map((c) => ({ c, d: off(c.p, mid) })).filter((q) => q.d < reach)
        .map(({ c, d }) => ({ c, cost: d + Math.abs(Math.log(c.a / Math.max(15, s.a))) * 12 + (c.k === s.k ? -10 : 0) + (onHall(c) ? -8 : 0) + (c.r.use && c.r.use !== s.r.use ? 6 : 0) }))
        .sort((m, n) => m.cost - n.cost)[0]?.c;
      const to = nearest((c) => WORK.has(c.k) && c.r.kind !== 'other' && c.r.kind !== 'suite' && (notable(s.r) || c.k === 'office'));
      if (to) { moveTo(s, to); moved = true; }
      else if (notable(s.r)) {
        const spare = s.r.tenant ? undefined : nearest((c) => c.k === 'storage' && c.a <= 60 && onHall(c) && ways(c).length === 1);
        if (spare) { moveTo(s, spare); moved = true; }
        else {
          const donors = cells.filter((c) => !taken.has(c) && !loose(c) && off(c.p, mid) < reach);
          const made = carve(s, donors, cells, openings, [...links, ...exits], loc, world, F, onHall, !through && !front && !loose(s));
          if (made) {
            const c = cell(made.room);
            cells.push(c); taken.add(c); byId.set(c.r.id, c);
            openings = made.openings;
            moved = true;
            if (made.joined) { byId.delete(s.r.id); cells.splice(cells.indexOf(s), 1); changed = true; continue; }
          }
        }
      }
    }
    if (notable(s.r) && !moved) continue;

    const as: Kind = through ? 'corridor' : 'storage';
    const finish = like(as);
    put(s, { id: s.r.id, kind: as, polygon: s.r.polygon, ...(finish ? { finish } : {}) });
    changed = true;
  }
  if (!changed) return false;
  const gone = new Set(strips.filter((s) => !byId.has(s.r.id)).map((s) => s.r.id));
  f.rooms = [...f.rooms.filter((r) => !gone.has(r.id)).map((r) => (r.kind === 'void' ? r : byId.get(r.id)?.r ?? r)), ...cells.filter((c) => !f.rooms.some((r) => r.id === c.r.id)).map((c) => c.r)];
  f.openings = openings;
  return true;
}

const tidy = (got: Map<number, Polygon[]>, k: number) => (got.get(k) ?? []).map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q);

const square = (p: Polygon) => p.length === 1 && p[0].every((u, k) => { const v = p[0][(k + 1) % p[0].length]; return Math.min(Math.abs(u[0] - v[0]), Math.abs(u[1] - v[1])) < 0.02; });

function join(a: Cell, b: Cell): Polygon | null {
  const box = { x0: a.box.x0 - 0.1, z0: a.box.z0 - 0.1, x1: a.box.x1 + 0.1, z1: a.box.z1 + 0.1 };
  if (!overlaps(box, b.box) || !square(a.p) || !square(b.p)) return null;
  const pts = [...a.p[0], ...b.p[0]], all = rectOf(pts);
  const P = new Partition([[[all.x0, all.z0], [all.x1, all.z0], [all.x1, all.z1], [all.x0, all.z1]]], pts.map((q) => q[0]), pts.map((q) => q[1]));
  const got = tidy(P.merge(P.pieces.map((q) => (inPoly(a.p, q.cx, q.cz) || inPoly(b.p, q.cx, q.cz) ? 0 : -1))), 0);
  return got.length === 1 && got[0].length === 1 && Math.abs(polyArea(got[0]) - a.a - b.a) < 0.5 ? got[0] : null;
}

function carve(s: Cell, donors: Cell[], cells: Cell[], openings: InteriorOpening[], avoid: XZ[], loc: (p: XZ) => XZ, world: (p: XZ) => XZ, F: Frame2, onHall: (c: Cell) => boolean, mayJoin: boolean) {
  const mid = rCenter(s.box);
  const rank = (c: Cell) => {
    if (fixed(c.r) || (c.r.tenant ?? '') !== (s.r.tenant ?? '') || special(c.r) || c.r.furnishingSet || c.a < 50) return Infinity;
    if (c.k === 'storage' && !c.r.name) return 0;
    if (c.k === 'shop' && VACANT.test(`${c.r.name ?? ''} ${c.r.use ?? ''}`)) return 4;
    if ((c.k === 'office' || c.k === 'open_office') && c.a >= 70) return c.r.name ? 14 : 8;
    return Infinity;
  };
  const list = donors.map((c) => ({ c, cost: rank(c) + off(c.p, mid) * 0.5 + (onHall(c) ? 0 : 20) })).filter((q) => q.cost < Infinity).sort((m, n) => m.cost - n.cost).slice(0, 6);
  let best: { c: Cell; joined: boolean; room: Polygon; rest: Polygon; at: XZ; n: XZ; to: Cell; cost: number } | undefined;
  for (const { c, cost: base } of list) {
    if (best && base - 10 > best.cost) break;
    const whole = mayJoin ? join(c, s) : null;
    for (const joined of whole ? [true, false] : [false]) {
      if (!joined && best?.joined && best.c === c) break;
      const src = joined ? whole! : c.p, box = joined ? rectOf(src[0]) : c.box, b = joined ? innerOf(src) : inner(c), area = polyArea(src);
      const mine = openings.filter((o) => o?.at && o.kind !== 'window' && (o.between ? o.between.includes(c.r.id) && !o.between.includes(s.r.id) : o.kind === 'exit' && edgeDist(src, ...loc(o.at)) < 4))
        .map((o) => ({ at: loc(o.at), pad: Math.max(1, (o.width ?? 1) / 2 + 0.4) }));
      const want = clamp(Math.min(s.a, area * 0.4), 18, 48), d = clamp(Math.sqrt(want / 1.5), 3.8, 6), l = clamp(want / d, d, 10);
      const shapes: [number, number, number][] = [[l, d, 0], [d, l, 0]];
      if (rd(b) >= USABLE && rd(b) <= 13) { const w = Math.max(4, want / rd(b)); if (rd(b) <= w * 2.6) shapes.push([w, rd(b), -6]); }
      if (rw(b) >= USABLE && rw(b) <= 13) { const h = Math.max(4, want / rw(b)); if (rw(b) <= h * 2.6) shapes.push([rw(b), h, -6]); }
      const seen = new Set<string>();
      for (const [w, h, bonus] of shapes) {
        if (rw(b) < w - 0.01 || rd(b) < h - 0.01) continue;
        const W = rw(b) - w < 2.5 ? rw(b) : w, H = rd(b) - h < 2.5 ? rd(b) : h;
        if (W === rw(b) && H === rd(b)) continue;
        for (const x of [b.x0, b.x1 - W]) for (const z of [b.z0, b.z1 - H]) {
          const reach = (from: number, to: number) => (Math.abs(from - to) <= (joined ? 2.8 : 1.6) ? to : from);
          const rect = { x0: x === b.x0 ? reach(b.x0, box.x0) : x, z0: z === b.z0 ? reach(b.z0, box.z0) : z, x1: x !== b.x0 || W === rw(b) ? reach(b.x1, box.x1) : x + W, z1: z !== b.z0 || H === rd(b) ? reach(b.z1, box.z1) : z + H };
          const key = [rect.x0, rect.z0, rect.x1, rect.z1].map(cm).join();
          if (seen.has(key)) continue;
          seen.add(key);
          if (avoid.some((p) => inRect(rect, p[0], p[1], 3)) || mine.some((m) => inRect(rect, m.at[0], m.at[1], m.pad))) continue;
          const P = new Partition(src, [rect.x0, rect.x1], [rect.z0, rect.z1]);
          const got = P.merge(P.pieces.map((q) => (inRect(rect, q.cx, q.cz) ? 1 : 0)));
          const rest = tidy(got, 0), room = tidy(got, 1);
          if (rest.length !== 1 || room.length !== 1 || rest[0].length !== src.length || room[0].length !== 1) continue;
          const a = polyArea(room[0]);
          if (a > area * 0.5 || a > 70 || a < rArea(rect) * 0.8 || short(innerOf(rest[0])) < 3) continue;
          const ring = room[0][0];
          ring.forEach((u, k) => {
            const v = ring[(k + 1) % ring.length], len = gap(u, v);
            if (len < 2) return;
            const t: XZ = [(v[0] - u[0]) / len, (v[1] - u[1]) / len];
            for (const along of len > 5 ? [0.5, 1.2 / len, 1 - 1.2 / len] : [0.5]) {
              const at: XZ = [u[0] + t[0] * len * along, u[1] + t[1] * len * along];
              let n: XZ = [-t[1], t[0]];
              if (inPoly(room[0], at[0] + n[0] * 0.3, at[1] + n[1] * 0.3)) n = [t[1], -t[0]];
              const faces = (p: Polygon) => [-0.8, 0, 0.8].every((o) => inPoly(p, at[0] + n[0] * 0.4 + t[0] * o, at[1] + n[1] * 0.4 + t[1] * o));
              const to = faces(rest[0]) ? c : cells.find((q) => q !== c && q !== s && isCirculation(q.k) && (!q.r.tenant || q.r.tenant === s.r.tenant) && inRect(q.box, at[0], at[1], 1) && faces(q.p));
              if (!to) continue;
              const cost = base + bonus + (joined ? -8 : 0) + (to === c ? 30 : 0) + (along === 0.5 ? 0 : 1) + gap(rCenter(rect), mid) * 0.2;
              if (!best || cost < best.cost) best = { c, joined, room: room[0], rest: rest[0], at, n, to, cost };
            }
          });
        }
      }
    }
  }
  if (!best) return null;
  const { c, joined, room, rest, at, n, to } = best;
  let id = `${c.r.id}b`;
  while (cells.some((q) => q.r.id === id)) id += 'b';
  const out = (p: Polygon) => p.map((ring) => ring.map(world));
  Object.assign(c, { r: { ...c.r, polygon: out(rest) }, p: rest, box: rectOf(rest[0]), a: polyArea(rest), inner: undefined });
  const kept = joined ? openings.filter((o) => !o?.between?.includes(s.r.id)) : openings.slice();
  kept.push({ at: world(at), yaw: Math.round((yawFromDir(n[0], n[1]) + F.angle) * 1000) / 1000, width: 1.3, kind: 'door', between: [to.r.id, id] });
  return { joined, openings: kept, room: { ...s.r, id, polygon: out(room) } };
}
