
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Item, Npc } from '../furnish.ts';
import { ware, type Wared } from '../gen/wares.ts';
import { clamp, edgeDist, inRect, inset, overlaps, rCenter, type Rect } from '../geom.ts';
import { clearAt } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import { B, PI, Q, dist, foot, square, stands, type Group, type Put } from './fill-floor.ts';
import type { Floor, Laid } from './pass.ts';
import { built, fillable } from './stock-fill.ts';
import { Site, add, dot, faceOf, neg, pos, slab, turn, what } from './stock-layout.ts';
import { dressedIn, jobOf } from './tpl-civic.ts';
import { CURTAIN } from './tpl-civic-curtain.ts';
import { onSide, type Mark } from './tpl-civic-fit.ts';
import { settleVisitors } from './tpl-civic-visitors.ts';
import { fixture } from './tpl-shops-fixtures.ts';

type Size = [number, number, number];
type Trade = 'eyes' | 'donor' | 'drip' | 'ink' | 'hair';
const TINT: Record<Trade, number> = { eyes: 0x2e5a7a, donor: 0x8a2e36, drip: 0x4a7a80, ink: 0x8a2a2a, hair: 0x6a4a58 };

export function careOf(r: PRoom, held: string | undefined, items: Wared[], text: string): Trade | undefined {
  if (r.kind === 'salon') {
    if (held) return held === 'tattoo studio' ? 'ink' : undefined;
    return items.some((i) => i.kind === 'salon_chair') && items.some((i) => i.kind === 'nightstand') && !/former|vacant|closed|nail|tattoo|massage/.test(text) ? 'hair' : undefined;
  }
  if (r.kind !== 'clinic' || /hospital|research|manufactur|biotech/.test(text)) return undefined;
  const t: Trade | undefined = /optom|ophthal|\boptical\b|eye ?(care|clinic|center|centre)/.test(text) ? 'eyes' : /blood (don|bank|cent)|plasma (don|cent)|don(or|ation) cent/.test(text) ? 'donor'
    : /\biv (hydrat|therap|drip|lounge)|infusion/.test(text) ? 'drip' : /tattoo/.test(text) ? 'ink' : undefined;
  return t && items.some((i) => i.kind === 'exam_table' && !/dental/.test(what(i))) ? t : undefined;
}

const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const markBox = (m: Mark, out: number): Rect => slab(onSide(m.side, (m.t0 + m.t1) / 2), m.side.n, out / 2, m.t1 - m.t0, out + 0.1);

export function care(f: Floor, r: PRoom, items: Wared[], npcs: Npc[], t: Trade): Laid | undefined {
  const job = jobOf(f, r), civic = dressedIn(f, r), dress = civic?.dress;
  if (r.area > 500 || !fillable(f, r, items) || (dress && job && job.type !== 'exam')) return undefined;
  if (t === 'hair') return styling(items, npcs);
  const c = TINT[t];
  const make = (w: string, kind: string, s: Size, k = 0, seat = false): Wared => ({ ...built(w, 'care', c, kind, s, `:${t}`), tint: k % 12, room: r.i, ...(seat ? { seat } : {}) });
  const tables = items.filter((i) => i.kind === 'exam_table' || /massage_table/.test(what(i)));
  const desks = items.filter((i) => i.kind === 'desk' || i.kind === 'reception' || i.kind === 'counter');
  const byDesk = (i: Item) => desks.some((o) => near(o, i) < 1.6);
  const big = t === 'eyes' && r.area > 110, cleared = big || t === 'ink';
  const screen = t === 'donor' && /screen/i.test(r.src.name ?? '');
  const carts = items.filter((i) => /clinic_cart/.test(what(i))), sinks = items.filter((i) => i.kind === 'sink');
  const spare = t === 'donor' ? carts.find((i) => sinks.some((o) => near(o, i) < 1.5)) : undefined;
  const out = (i: Wared): boolean => {
    if (tables.includes(i) || i.src === CURTAIN || (carts.includes(i) && i !== spare) || i.kind === 'stool') return true;
    if (i.kind === 'chair') return cleared || (!byDesk(i) && tables.some((o) => near(o, i) < 1.6));
    if (!cleared) return false;
    return i.kind === 'art' || i.kind === 'armchair' || i.kind === 'coffee_table' || i.kind === 'desk' || i.kind === 'office_chair' || (big && i.kind === 'sink') || (i.y > 0.5 && i.y < 1.1 && byDesk(i));
  };
  const keep = items.filter((i) => !out(i));
  const L = new Site(f, r, keep, c, 'care', undefined, 1.0);
  const people: Npc[] = [];
  const sitter = (i: Item) => people.push({ x: i.x, z: i.z, yaw: i.yaw, role: 'sit', room: r.i });
  const sit = (p: Put | null) => { const i = p?.items.find((o) => o.seat && o.kind !== 'stool'); if (i) sitter(i); };
  const staff = (p: Put, back: number) => { const [x, z] = add(p.p, p.f, -back); people.push({ x, z, yaw: yawFromDir(p.f[0], p.f[1]), role: 'staff', room: r.i }); };
  for (const i of desks) if (keep.includes(i)) { const F = faceOf(i); L.holds.push(slab(pos(i), F, i.d / 2 + 0.5, i.w + 0.2, 1.0), slab(pos(i), F, -(i.d / 2 + 0.5), i.w + 0.2, 1.0)); }
  for (const n of npcs) if (n.role === 'staff') L.holds.push({ x0: n.x - 0.5, x1: n.x + 0.5, z0: n.z - 0.5, z1: n.z + 0.5 });
  const sign = dress?.sign?.m, entry = L.entry, mid = rCenter(r.inner), far = add(entry, L.into, 30);
  const stool = () => make('rollstool', 'stool', [0.4, 0.5, 0.4], 0, true);
  const guest = (): Wared => { const g = items.find((i) => i.kind === 'chair'); return g ? L.S.copy(g) : L.lib('chair', 'furn_com_chair_shell') ?? stool(); };

  const place = (g: Group, goal: XZ, gap = 0.3, front = 0.8, ok?: (p: XZ, F: XZ) => boolean): Put | null =>
    L.wall(g, { near: goal, gap, front }, ok) ?? L.wall(g, { near: goal, gap: 0.05, front: 0.5 }, ok);
  const loose = (g: Group, goal: XZ, gap = 1.0, faces: XZ[] = [L.into, turn(L.into)]): Put | null => L.seek(g, faces, (p) => dist(p, goal), gap, 0.9, 0.5);
  const instead = (g: Group, o: Wared, gap = 0.3): Put | null => {
    const F = faceOf(o), back = add(pos(o), F, -o.d / 2);
    if (edgeDist(r.poly, back[0], back[1]) < 0.8) {
      const p = L.wall(g, { near: pos(o), gap, front: 0.7 }, (q, G) => dist(q, pos(o)) < 1.8 && dot(G, F) > 0.9);
      if (p) return p;
    }
    for (const [u, v] of [[0, 0], [0, 0.4], [0, -0.4], [0.4, 0], [-0.4, 0]]) {
      const p = L.at(g, add(pos(o), F, v - (g.z0 + g.z1) / 2, u - (g.x0 + g.x1) / 2), F, Math.max(gap, 0.5));
      if (p) return p;
    }
    return null;
  };
  const rows = (mix: Group[], most: number, gap: number, face: XZ) => {
    const n0 = L.G.puts.length;
    if (most > 0) L.G.rows(mix, most, () => false, { gap, wall: 1.3, face });
    return L.G.puts.slice(n0);
  };

  const hung: Wared[] = [];
  const hang = (it: Wared, y: number, goal: XZ, apart = 0.8, only?: XZ) => {
    const all = [...L.items, ...hung];
    let best: { p: XZ; f: XZ; s: number } | undefined;
    for (const s of L.G.sides) {
      const F = square(s.n);
      if (only && dot(F, only) < 0.9) continue;
      for (let u = it.w / 2 + 0.3; u <= s.len - it.w / 2 - 0.3; u += 0.25) {
        if (!clearAt(s.w, u, it.w / 2 + 0.15, y - 0.1, y + it.h + 0.1)) continue;
        const p = s.at(u, it.d / 2 + 0.06), sc = dist(p, goal);
        if ((best && sc >= best.s) || !L.G.inside(slab(p, F, 0.8, it.w, 1.2))) continue;
        const zone = slab(p, F, 0.5, it.w + 0.2, 1.1);
        if (sign && overlaps(markBox(sign, 0.5), zone)) continue;
        if (all.some((o) => (o.y > 0.9 ? o.y < y + it.h && o.y + o.h > y && overlaps(inset(foot(o), -0.25), slab(p, F, 0, it.w, 0.5)) : o.h > y - 0.05 && overlaps(foot(o), zone)))) continue;
        if (hung.some((o) => dist(pos(o), p) < (o.w + it.w) / 2 + apart)) continue;
        best = { p, f: F, s: sc };
      }
    }
    if (!best) return false;
    hung.push({ ...it, x: best.p[0], z: best.p[1], y, yaw: yawFromDir(best.f[0], best.f[1]), solid: false });
    return true;
  };
  const poster = (k: number) => make('careposter', 'board', [0.75, 1.0, 0.04], k);
  const chart = () => make('eyechart', 'board', [0.75, 1.0, 0.04]);
  const supply = () => L.g(make('supply', 'cabinet', [1.5, 2.1, 0.55]));
  const first = tables[0] ? pos(tables[0]) : far;
  let made = 0;

  if (t === 'eyes') {
    const lane = (full = true): Group => L.g(B(make('eyechair', 'armchair', [1.7, 1.65, 1.4], 0, true)), full && B(stool(), -1.15, 0.5, Q));
    const test = (): Group => L.g(B(make('scanner', 'cabinet', [0.7, 1.3, 0.6])), B(guest(), 0, 0.65, PI), B(stool(), 0, -0.6));
    const frames = (k: number): Wared => ({ ...ware('framewall', r.i, 'frames', 0xe4e0d8), tint: k % 4 });
    const fitting = (): Group => L.g(B(make('fitting', 'table', [1.3, 0.76, 0.7])), B(guest(), 0, 0.65, PI), B(guest(), 0, -0.65));
    const glass = (): Group => L.g(ware('showcase', r.i, 'frames', 0xe4e0d8));
    const lanes: Put[] = [];
    if (big) {
      const long: XZ = r.inner.x1 - r.inner.x0 > r.inner.z1 - r.inner.z0 ? [1, 0] : [0, 1], way = dot(entry, long) > dot(mid, long) ? neg(long) : long;
      const half = (r.inner.x1 - r.inner.x0) * Math.abs(way[0]) / 2 + (r.inner.z1 - r.inner.z0) * Math.abs(way[1]) / 2, cut = add(mid, way, half * 0.15);
      const rear = (p: XZ) => dot(p, way) > dot(cut, way);
      for (let k = 0; k < clamp(Math.round(r.area / 60), 3, 6); k++) {
        const p = L.wall(lane(), { near: add(mid, way, half), gap: 0.8, front: 1.4 }, rear) ?? loose(lane(), add(cut, way, 4), 1.2, [neg(way)]);
        if (p) lanes.push(p);
      }
      for (let k = 0; k < 4; k++) loose(test(), add(cut, way, half * 0.45, (k % 2 ? 2 : -2)), 1.3, [turn(way)]) ?? place(test(), add(cut, way, 2), 0.6, 0.7, rear);
      L.line(frames, 1.6, 0.3, 12, 1.0, (p) => !rear(p) && !(sign && inRect(markBox(sign, 1.0), p[0], p[1], 0.8)));
      const desk = L.lib('reception', 'furn_acad_reception_desk'), p = desk && loose(L.g(desk), add(cut, way, -2), 1.3, [neg(way)]);
      if (p) staff(p, 0.9);
      L.G.behind(cut, neg(way), 1.0);
      rows([fitting(), glass(), fitting()], clamp(Math.round(r.area / 30), 4, 12), 1.5, turn(way)).forEach((q, k) => { if (k % 3 === 0) sit(q); });
    } else {
      const n = r.area > 55 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const o = tables[k], goal = o ? pos(o) : far;
        const p = (o && instead(lane(), o)) ?? place(lane(), goal, 0.3, 1.0) ?? place(lane(false), goal, 0.05, 0.6) ?? loose(lane(false), goal, 0.5);
        if (p) lanes.push(p);
      }
      for (const p of lanes) L.holds.push(slab(pos(p.items[0]), p.f, 1.3, 1.4, 1.2));
      if (lanes.length && r.area > 36) {
        const o = tables[n] ?? tables[tables.length - 1];
        for (let k = 0; k < (r.area > 55 ? 2 : 1); k++) (k === 0 && tables.length > n && instead(test(), o, 0.5)) || place(test(), pos(o), 0.4, 0.7) || loose(test(), mid, 0.9);
        if (r.area > 40) sit(loose(fitting(), mid, 1.0));
      }
      if (lanes.length) place(supply(), first, 0.2, 0.7);
    }
    made = lanes.length;
    if (!made) return undefined;
    lanes.forEach((p, k) => { hang(chart(), 1.2, add(pos(p.items[0]), p.f, 20), 0.5, neg(p.f)); if (k % 2 === 0) sit(p); });
    if (!hung.length) hang(chart(), 1.2, entry);
    hang(poster(r.i), 1.2, first);
  } else if (t === 'donor' || t === 'drip') {
    const drip = t === 'drip';
    const chair = () => make('recliner', 'armchair', [1.0, 1.15, 1.5], 0, true);
    const bay = (): Group => L.g(B(chair()), B(drip || screen ? make('dripstand', 'cabinet', [0.4, 1.9, 0.4]) : make('collector', 'cabinet', [0.5, 1.25, 0.45]), 0.85, -0.2));
    const most = screen ? 2 : clamp(Math.round(r.area / (drip ? 12 : 11)), 1, 24);
    const put: Put[] = [];
    const take = (p: Put | null) => { if (p) put.push(p); return p; };
    if (!drip && !screen && r.area > 60) place(L.g(make('canteen', 'cabinet', [1.8, 1.1, 0.6])), add(entry, L.into, 4), 0.3, 1.0);
    if (r.area > 60 && !screen) {
      const face = faceOf(tables[0]);
      put.push(...rows([bay()], most, 1.1, face));
      for (let k = put.length; k < most; k++) if (!take(L.wall(bay(), { near: mid, gap: 0.6, front: 1.0 }) ?? loose(bay(), mid, 1.1, [face]))) break;
    } else {
      for (let k = 0; k < most; k++) {
        const o = tables[k], goal = o ? pos(o) : first;
        if (!take((o && instead(bay(), o)) ?? place(bay(), goal, 0.4, 0.8) ?? (k ? null : place(L.g(chair()), goal, 0.05, 0.5) ?? loose(L.g(chair()), goal, 0.4)))) break;
      }
    }
    made = put.length;
    if (!made) return undefined;
    put.forEach((p, k) => { if (k % 2 === 0) sit(p); });
    place(supply(), first, 0.2, 0.7);
    if (!spare && !drip && carts[0]) place(L.g(L.S.copy(carts[0])), first, 0.2, 0.6);
    for (let k = 0; k < (r.area > 60 ? 2 : 1); k++) hang(poster(k + r.i), 1.2, k ? entry : first, 3);
  } else {
    const bay = (k: number, wall = true, wide = true): Group => L.g(B(make('inkbed', 'exam_table', [0.95, 1.4, 1.8], k)), B(make('inkcart', 'cabinet', [0.6, 0.9, 0.45], k), 0.9, -0.55),
      B(stool(), 0.85, 0.15, -Q), wide && B(make('divider', 'partition', [1.8, 1.3, 0.1], k), 1.4, 0, Q),
      wall && r.h > 2.7 && B(make('flash', 'board', [1.0, 0.75, 0.04], k), 0.3, -0.91, 0, { y: 1.6 }));
    const shopfront = r.kind === 'salon' || r.area > 50;
    if (r.kind === 'clinic' && shopfront) {
      const desk = L.lib('counter', 'furn_com_counter_retail'), p = desk && loose(L.g(desk), add(entry, L.into, 3.5, 3), 1.1, [neg(L.into)]);
      if (p) staff(p, 0.8);
      const sofa = L.lib('sofa', 'furn_home_sofa_leather');
      if (sofa) sit(place(L.g(sofa), add(entry, L.into, 3), 0.2, 0.9));
    }
    const most = shopfront ? clamp(Math.round(r.area / 18), 2, 8) : 1, put: Put[] = [];
    const take = (p: Put | null) => { if (p) put.push(p); return p; };
    if (r.area > 90) for (const o of tables) if (put.length < most) take(instead(bay(put.length, false), o, 0.8));
    let goal = far;
    while (put.length < most) {
      const k = put.length, p = take(place(bay(k), goal, 0.3, 0.9) ?? (r.area > 90 ? loose(bay(k, false), mid, 1.1) : null) ?? place(bay(k, true, false), goal, 0.1, 0.6) ?? (k ? null : loose(bay(k, false, false), goal, 0.4)));
      if (!p) break;
      goal = p.p;
    }
    made = put.length;
    if (!made) return undefined;
    put.forEach((p, k) => { const s = p.items.find((i) => i.seat); if (s && k % 2 === 0) sitter(s); });
    if (shopfront) place(L.g(make('piercing', 'display_case', [1.4, 1.02, 0.6])), add(entry, L.into, 4), 0.2, 0.9);
    const prints = clamp(Math.round(r.area / 14), 3, 8);
    for (let k = 0; k < prints; k++) hang(make('flash', 'board', [1.0, 0.75, 0.04], k), 1.3, add(mid, [(k % 4) - 1.5 > 0 ? 1 : -1, k % 2 ? 1 : -1], 3 + k), 0.8);
    if (r.kind === 'clinic') settleVisitors(r.src, 'calm');
    if (civic) civic.scheme = { ...civic.scheme, look: { ...civic.scheme.look, floor: 'wood_plank', wc: 0xb8a890 }, dado: { c: 0x4a3a34, h: 1.0, rail: 0x2a2422, wood: true }, feature: { c: 0x6a3a34, frame: 0x2a2422 }, warm: 0.9 };
  }

  if (dress) dress.charts = dress.charts.filter((q) => q.kind === 'wash' && !cleared);
  const all = [...L.items, ...hung], floor = all.filter(stands);
  const stay = npcs.filter((n) => (n.role === 'sit' ? all.some((i) => i.x === n.x && i.z === n.z) : n.role === 'staff' || !floor.some((i) => inRect(foot(i), n.x, n.z, 0.25))));
  return { items: all, npcs: [...stay, ...people] };
}

function styling(items: Wared[], npcs: Npc[]): Laid | undefined {
  const old = items.filter((i) => i.kind === 'nightstand');
  if (!old.length) return undefined;
  const out = items.flatMap((i): Wared[] => {
    if (i.kind === 'mirror' && old.some((o) => near(o, i) < 0.6)) return [];
    if (i.kind !== 'nightstand') return [i];
    const s = fixture('styling', i.room) as Wared, [x, z] = add(pos(i), faceOf(i), (s.d - i.d) / 2);
    return [{ ...s, x, z, yaw: i.yaw, tint: old.indexOf(i) % 4 }];
  });
  return { items: out, npcs };
}
