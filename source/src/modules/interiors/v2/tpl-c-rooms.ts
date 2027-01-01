import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import { foot } from '../gen/spacing.ts';
import { clamp, rCenter, rd, rw, segDist } from '../geom.ts';
import type { Side } from '../looks/site.ts';
import { HALF } from '../plan.ts';
import { accentWall } from '../trim-rules.ts';
import { ART, CLUSTERS, DESKS, DRESS, FLATS, KITCHENS, LOUNGES, NOOKS, ROWS, SCREENS, type Dress, type Layout } from './tpl-c-data.ts';
import { SETS, type Trade, type Who } from './tpl-c-trade.ts';
import { bit, dist, dot, go, group, mirror, neg, world, xz, type Bit, type Group, type Model, type Put, type Room, type Stock, type Where } from './tpl-c-floor.ts';

export interface Ctx { R: Room; S: Stock; trade: Trade; who: Who; purpose: string; old: boolean; v: number; about: string; house: boolean; greek?: boolean;   focus?: Side }

const v3 = (base: string, v: number) => { const l = [base, `hd_var_${base}_a`, `hd_var_${base}_b`]; return [l[v % 3], base]; };
const clutter = (S: Stock, n: string) => S.get('custom', `hd_clutter_${n}`);
const art = (c: Ctx, i: number) => {
  const own = c.who.kit.art?.split(' ');
  if (own) { const n = own[(c.v + (c.R.seed % 2) + i) % own.length]; return c.S.get('art', n === 'print' ? 'hd_hall_framed_print' : `hd_art_${n}`); }
  const l = c.trade === 'clinic' || c.trade === 'faith' ? ART.calm : c.old && c.R.r.kind !== 'living' ? ART.old : c.R.r.kind === 'living' || c.trade === 'homes' || c.trade === 'hotel' ? ART.home : ART.campus;
  return c.S.get('art', l[(c.v + (c.R.seed % 2) + (i % 4)) % l.length]);
};
const plant = (c: Ctx) => c.S.get('plant', 'home_plant');
const lamp = (c: Ctx) => c.S.get('lamp', 'home_floor_lamp');
const bin = (c: Ctx) => c.S.get('trash', 'acad_trash_bin');
const clock = (c: Ctx) => c.S.get('clock', 'acad_wall_clock');
const flip = (c: Ctx, g: Group) => (c.R.rand() < 0.5 ? mirror(g) : g);
const away = (R: Room, k = 0.5, most = 8) => (p: XZ) => -Math.min(dist(p, R.entry), most) * k;
const near = (q: XZ, k = 1) => (p: XZ) => dist(p, q) * k;
const centre = (s?: Side, t = 0) => (s ? Math.abs(t - s.len / 2) : 0);
const cornerOf = (s?: Side, t = 0) => (s ? Math.min(t, s.len - t) : 0);
const inCorner = (c: Ctx, m: Model | null, by?: XZ) => c.R.one(m, { front: 0.3, score: (p, _f, s, t) => (c.R.items.some((i) => i.kind === m?.it.kind && dist(xz(i), p) < 4) ? Infinity : 0) + cornerOf(s, t) + (by ? dist(p, by) * 0.4 : c.R.light(p) * 0.4) });

function pictures(c: Ctx, n: number, from = 1, k = 1) {
  for (let i = 0; i < n; i++) if (!c.R.hang(art(c, from + i), { k, gap: 1.6, y: k > 1 ? 1.25 : undefined, score: (p, f) => dot(f, c.R.head) * 1.5 + (dist(p, c.R.entry) < 2 ? 3 : 0) })) break;
}

function build(set: Layout, roles: Record<string, Model | null | undefined>, opt: string[] = [], host = 'coffee', shift = 0): Group {
  const h = roles[host];
  return group(set.spots.map(([role, s, a, t]): Bit | null => {
    const m = roles[role];
    if (!m) return null;
    const at = role === 'screen' ? a : a + shift;
    return role.startsWith('top') ? (h ? bit(m, s, at, t, { y: h.top }) : null) : bit(m, s, at, t, { opt: opt.includes(role) });
  }));
}

interface Suite { sofa: Model | null; arm: Model | null; coffee: Model | null; rug: Model | null; top: Model | null }
function suite(c: Ctx, homely: boolean, alt = 0): Suite {
  const { S } = c, v = c.v + alt, k = c.who.kit.set && SETS[c.who.kit.set];
  if (k) return { sofa: S.get('sofa', k.sofa, 'acad_sofa_lounge'), arm: S.get('armchair', k.armchair, 'acad_chair_lounge'), coffee: S.get('coffee_table', k.coffee_table, 'acad_table_coffee'), rug: k === SETS.plain || k === SETS.clinic ? null : S.get('rug', k.rug, 'home_rug'), top: clutter(S, 'living_coffee_table') };
  const m = c.R.seed >>> 4;
  return {
    sofa: homely ? S.get('sofa', ...v3('home_sofa', v)) : S.get('sofa', ...v3('acad_sofa_lounge', v)),
    arm: homely ? S.get('armchair', ...v3('home_armchair', v + (m % 2))) : S.get('armchair', ...v3('acad_chair_lounge', v)),
    coffee: homely ? S.get('coffee_table', ...v3('home_coffee_table', v + 1 + (m % 2))) : S.get('coffee_table', 'acad_table_coffee'),
    rug: S.get('rug', ...v3('home_rug', v + (homely ? (m >>> 2) % 3 : 0))),
    top: clutter(S, homely ? ['living_coffee_table', 'living_coffee_table', 'study_laptop', 'living_board_games'][(m >>> 5) % 4] : ['cafe_latte', 'living_coffee_table', 'study_book_stack'][v % 3]),
  };
}
const rugBit = (m: Model | null, a: number, w = 2.8, d = 2.0) => (m ? bit(m, 0, a, 0, { k: [w / m.w, d / m.d] }) : null);

function lounge(c: Ctx, set: Layout, u: Suite, opt = ['arm'], light = true): Group {
  const g = build(set, { ...u }, opt), mid = set.spots[1][2];
  const extra = [rugBit(u.rug, mid, 3.0, 2.1), light && u.sofa ? bit(lamp(c), u.sofa.w / 2 + 0.3, -0.15, 0, { opt: true }) : null];
  return flip(c, group([...g.bits, ...extra]));
}

function pair(c: Ctx, u: Suite, opt = false): Group {
  return group([bit(u.arm, -1.15, 0, -75), bit(u.arm, 1.15, 0, 75, { opt }), bit(u.coffee, 0, 0.1, 90, { opt }), u.coffee && bit(u.top, 0, 0.1, 80, { y: u.coffee.top }), rugBit(u.rug, 0.1, 2.8, 1.9)]);
}

function cluster(c: Ctx, i: number, table: Model | null, chair: Model | null, tops: (Model | null)[], opt = false) {
  return build(CLUSTERS[i % CLUSTERS.length], { table, chair, top: tops[0], top2: tops[1], top3: tops[2] }, opt ? ['chair'] : [], 'table');
}
const study = (c: Ctx, i: number) => [clutter(c.S, ['study_laptop', 'study_textbook', 'office_meeting'][i % 3]), clutter(c.S, ['study_textbook', 'cafe_takeaway', 'study_laptop'][i % 3]), clutter(c.S, 'study_book_stack')];

function bistro(c: Ctx, table: Model | null, chair: Model | null, n = 2, top: Model | null = null): Group {
  if (!table) return group([]);
  const o = table.w / 2 + 0.22, q = table.d / 2 + 0.22;
  return group([bit(table), bit(chair, -o, 0, -90), bit(chair, o, 0, 90), n > 2 && bit(chair, 0, -q, 0, { opt: true }), n > 2 && bit(chair, 0, q, 180, { opt: true }), bit(top, 0, 0, 20, { y: table.top })]);
}

function sideboard(c: Ctx, w: Where = {}, i = 2) {
  const m = c.S.get('cabinet', 'home_tv_stand');
  if (!m) return null;
  const put = c.R.lean(group([bit(m), bit(c.S.get('custom', 'home_table_lamp'), -0.45, 0, 0, { y: m.top }), bit(clutter(c.S, 'office_plant'), 0.4, 0, 0, { y: m.top })]), { tall: 2, front: 0.6, ...w });
  c.R.over(art(c, i), put, 1.2);
  return put;
}


const model = (c: Ctx, id: string) => (id[0] === '~' ? clutter(c.S, id.slice(1)) : c.S.get('custom', id));
const fitted = (c: Ctx, kind: keyof (typeof SETS)['plain'], ...ids: string[]) => { const k = c.who.kit.set; return c.S.get(kind, ...(k ? [SETS[k][kind], ...ids] : ids)); };

function piece(c: Ctx, spec: string): Group | null {
  const [host, top] = spec.split('+'), seated = host.endsWith('@'), [id, n = '1'] = host.replace('@', '').split('*');
  const m = model(c, id);
  if (!m) return null;
  const count = +n, bits: (Bit | null)[] = [];
  for (let i = 0; i < count; i++) bits.push(bit(m, (i - (count - 1) / 2) * (m.w + 0.02)));
  const t = top && model(c, top);
  if (t) {
    bits.push(bit(t, m.w > 1.1 ? -m.w * 0.22 : 0, 0, 6, { y: m.top }));
    if (m.w > 1.1) bits.push(bit(top[0] === '~' ? t : clutter(c.S, 'office_paperwork'), m.w * 0.24, 0, -8, { y: m.top }));
  }
  if (seated) {
    const ch = fitted(c, 'chair', 'hd_var_acad_chair_student_a', 'acad_chair_student'), q = m.d / 2 + 0.25;
    if (m.w < 1.4 && !/table_(four|bistro)|dining_table/.test(id)) bits.push(bit(ch, 0, q + 0.08, 180));
    else {
      const k = Math.max(1, Math.floor(m.w / 0.75));
      for (let i = 0; i < k; i++) { const s = (i - (k - 1) / 2) * (m.w / k); bits.push(bit(ch, s, q, 180 + (i % 2) * 6), bit(ch, s, -q, (i % 2) * -5, { opt: i > 0 })); }
      bits.push(bit(clutter(c.S, c.trade === 'shop' || c.who.line === 'auto' ? 'cafe_latte' : c.trade === 'campus' || c.trade === 'lab' ? 'study_textbook' : 'office_paperwork'), 0.1, 0, 10, { y: m.top }));
    }
  }
  return group(bits);
}

function kitWall(c: Ctx, list: string[] | undefined, n: number, w: Where = {}) {
  let got = 0;
  for (const spec of list ?? []) {
    if (got >= n) break;
    const o = { must: got === 0, gap: 0.2, front: 0.7, ...w };
    if (spec === 'util_mailboxes') { if (c.R.hang(c.S.get('mailboxes', spec), { ...o, front: 0.9 })) got++; continue; }
    const put = c.R.lean(piece(c, spec), o) ?? (spec.includes('*') ? c.R.lean(piece(c, spec.split('*')[0]), o) : null);
    if (put) got++;
  }
  return got;
}
const kitIsle = (c: Ctx, list: string[] | undefined, i: number, w: Where) => (list?.length ? c.R.stand(piece(c, list[i % list.length]), w) : null);
const snug = (w: Where): Where => ({ ...w, gap: 0.6, wall: 0.45 });

function chart(c: Ctx, i: number, at?: Put | null, k = 1) {
  const l = c.who.kit.charts;
  if (!l?.length || i >= l.length) return null;
  if (c.R.r.kind === 'office') k = 0.8;
  return c.R.mark({ chart: l[i], w: 1.2 * k, h: 0.9 * k, y: 1.25, ink: 0 }, at, { score: (p, f) => dot(f, c.R.head) * 1.5 });
}
function nameSign(c: Ctx, at: Put | null, y = 1.75) {
  const { name, kit } = c.who;
  if (!name) return null;
  const w = clamp(0.6 + name.length * 0.11, 1.4, 2.8), m = { sign: name, w, h: 0.42, y, ink: kit.ink ?? 0x2a3446 };
  return (at?.side ? c.R.mark(m, at) : null) ?? c.R.mark(m, null, { score: (_p, f) => dot(f, c.R.head) * 2 });
}


function desk(c: Ctx, d: Model | null, chair: Model | null, guest: Model | null, guests: number, o: { turn?: number; opt?: boolean; plain?: boolean } = {}): Group {
  if (!d) return group([]);
  const small = d.w < 1.4, mon = small ? c.S.get('computer', 'home_laptop', 'acad_monitor_keyboard') : fitted(c, 'computer', 'acad_monitor_keyboard');
  const own = o.plain ? undefined : c.who.kit.top;
  const paper = (own && model(c, own)) || clutter(c.S, c.trade === 'campus' || c.trade === 'lab' ? 'study_textbook' : c.trade === 'homes' ? 'office_meeting' : 'office_paperwork');
  const y = d.top, ga = -(d.d / 2 + 0.38);
  const seats = guests > 1 ? [bit(guest, -0.4, ga, 8, { opt: o.opt }), bit(guest, 0.42, ga - 0.05, -10, { opt: true })] : guests ? [bit(guest, 0.1, ga, 6, { opt: o.opt })] : [];
  return group([bit(d), bit(chair, -0.12, DESKS.lease.chair - (small ? 0.1 : 0), 180 + (o.turn ?? DESKS.lease.turn)),
    bit(mon, small ? -0.1 : DESKS.dean.monitor, 0.05, 0, { y }), !small && bit(paper, DESKS.dean.paper + 0.06, 0.02, 8, { y }), ...seats]);
}

const about = (g: Group): Group => ({ bits: g.bits.map((b) => ({ ...b, s: -b.s, a: -b.a, t: b.t + 180 })) });

function island(c: Ctx, d: Model, chair: Model, n: number): Group {
  const bits: Bit[] = [], h = Math.max(d.d, DESKS.island.across - 0.04) / 2 + 0.01;
  for (let i = 0; i < n; i++) {
    const s = (i - (n - 1) / 2) * (d.w + 0.01);
    for (const b of desk(c, d, chair, null, 0, { turn: i % 2 ? -10 : 8, plain: i > 0 }).bits) bits.push({ ...b, s: b.s + s, a: b.a + h });
    for (const b of about(desk(c, d, chair, null, 0, { turn: i % 2 ? 12 : -6, plain: true })).bits) bits.push({ ...b, s: b.s + s, a: b.a - h });
  }
  return group(bits);
}

function board(c: Ctx, chair: Model | null, top: Model | null): Group {
  const t = c.S.get('table', 'acad_table_conference');
  if (!t) return group([]);
  const bits = [bit(t)];
  for (const q of [-1, 0, 1]) bits.push(bit(chair, q * 0.95, -0.85, 0, { opt: q !== 0 }), bit(chair, q * 0.95, 0.85, 180, { opt: q !== 0 }));
  bits.push(bit(top, -0.5, 0, 0, { y: t.top }), bit(clutter(c.S, 'study_laptop'), 0.6, 0.3, 180, { y: t.top }));
  return group(bits);
}

export function office(c: Ctx): Dress | null {
  const { R, S, trade } = c, a = R.r.area, kit = c.who.kit, line = c.who.line;
  const home = trade === 'homes' && (!!R.r.src.unit || c.house);
  const D = home ? S.get('desk', 'home_desk') : fitted(c, 'desk', c.old ? 'hd_var_acad_desk_office_b' : 'acad_desk_office', 'acad_desk_office');
  const chair = home ? S.get('office_chair', 'hd_var_home_desk_chair_a', 'home_desk_chair') : fitted(c, 'office_chair', 'hd_var_acad_chair_task_a', 'acad_chair_task');
  const guest = fitted(c, 'chair', c.old ? 'hd_var_acad_chair_library_a' : 'hd_var_acad_chair_student_a', 'acad_chair_student');
  if (!D || !chair) return null;
  const shared = !home && (a > 40 || /control room/.test(c.about) || ((((c.purpose === 'shared_office' || c.purpose === 'open_office') && a > 35) || (/offices|dispatch|cubicle|bullpen|workroom|open office|shared/.test(c.about) && a > 28)) && !/executive|dean|president|director|corner office/.test(c.about)));
  const copy = /copy|mail|print|records|file room/.test(c.about);

  const score = (p: XZ, f: XZ, s?: Side, t?: number) => {
    const to: XZ = [R.entry[0] - p[0], R.entry[1] - p[1]], l = Math.hypot(to[0], to[1]) || 1, face = dot(f, to) / l;
    return -face * 3 - Math.min(l, 6) * 0.6 + centre(s, t) * 0.25 + (s && s.w === R.door?.wall ? 6 : 0);
  };
  const open = (p: XZ) => -Math.min(R.open(p), 5) + dist(p, R.mid) * 0.15;
  let main: Put | null = null, desks = 0;
  const sitAt = (put: Put | null) => { if (put) R.sit(put.items.find((i) => i.kind === 'office_chair')); return put; };

  if (copy) {
    const pr = S.get('printer', 'acad_printer_mfp');
    main = R.one(pr, { must: true });
    R.one(pr, { must: true, gap: 0.3 });
    for (let i = 0; i < clamp(Math.floor(a / 25), 1, 4); i++) R.stand(piece(c, 'util_folding_table+~office_paperwork'), { must: true, score: open });
    for (let i = 0; i < 3; i++) R.one(S.get('cabinet', 'acad_filing_cabinet_lateral'), { gap: 0.02 });
    R.one(S.get('custom', 'hd_clutter_office_boxes'));
  }
  if (!main && shared && a > 40 && Math.min(rw(R.r.inner), rd(R.r.inner)) > 4.2) {
    const big = a > 110, seat = big ? S.get('office_chair', 'uiuc_intermezzo_chair', 'hd_var_acad_chair_task_a') ?? chair : chair;
    const want = clamp(Math.round(a / (a > 70 ? 16 : 11)), 4, big ? 36 : 6), n = a > 75 ? (big ? 3 : 2) : 1;
    const w: Where = { must: true, gap: big ? 1.3 : 0.9, wall: big ? 1.4 : 0.9, score: open };
    main = R.stand(island(c, D, seat, n), { ...w, score: (p) => dist(p, R.mid) });
    if (main) {
      desks = 2 * n; sitAt(main);
      if (a > 55) kitIsle(c, kit.mid, 0, { ...w, gap: 1.0, wall: 0.9 }) ?? R.stand(a > 70 ? board(c, guest, clutter(S, 'office_meeting')) : cluster(c, 0, S.get('table', 'hd_var_acad_table_group_study_b', 'acad_table_group_study'), guest, [clutter(S, 'office_meeting'), clutter(S, 'study_laptop')], true), w);
      for (let i = 0; desks < want && i < 12; i++) {
        const put = R.stand(island(c, D, seat, n), { ...w, must: i < 2 || big }) ?? (n > 1 ? R.stand(island(c, D, seat, 1), w) : null);
        if (!put) break;
        desks += put.items.filter((q) => q.kind === 'desk').length;
        if (i % 2 === 0 && i < 6) sitAt(put);
        if (big && i % 3 === 2) kitIsle(c, kit.mid, i, w) ?? R.stand(board(c, guest, clutter(S, 'office_meeting')), w);
      }
    }
  }
  if (!main) {
    const off = clamp(Math.min(rw(R.r.inner), rd(R.r.inner)) * 0.36, 1.45, DESKS.dean.off);
    for (const [back, n] of [[off, a > 11 ? 2 : 1], [1.4, 1], [1.3, 0]] as [number, number][]) {
      main = R.lean(about(desk(c, D, chair, guest, n, { opt: n < 2 })), { must: true, back: -back, tall: 0.5, score, front: 0.5, tries: 16 });
      if (main) break;
    }
    main ??= R.lean(desk(c, D, chair, null, 0), { must: true, front: 0.3, score: (p, _f, s, t) => away(R)(p) + cornerOf(s, t) * 0.3 });
    main ??= R.stand(desk(c, D, chair, guest, 1, { opt: true }), { must: true, gap: 0.4, wall: 0.3, faces: [[1, 0], [-1, 0], [0, 1], [0, -1]] });
    main ??= R.lean(desk(c, S.get('desk', 'home_desk'), chair, null, 0), { must: true, front: 0.2 });
    if (!main) return null;
    desks = 1;
    if (!home && R.rand() < 0.45) sitAt(main);
  }
  c.focus = main.side;
  const at = main.p;

  const shown = home || copy ? 0 : kitWall(c, kit.wall, a > 30 ? 2 : 1, { score: (p, _f, s, t) => Math.abs(dist(p, at) - 3) * 0.4 + cornerOf(s, t) * 0.2 + (s && s.w === R.door?.wall ? 2 : 0) });

  if (shared && !copy) {
    const more = clamp(Math.round(a / 13), 2, 6) - desks;
    for (let i = 0; i < more && ((i === 0 && desks < 3) || R.cover < 0.26); i++) {
      const g = desk(c, D, chair, guest, 0, { turn: i % 2 ? -12 : 10, plain: true });
      const both = () => R.stand(island(c, D, chair, 1), { must: i < 2, gap: 0.8, wall: 0.7, score: open });
      const pod = a > 36 ? both() : null;
      if (pod) i++;
      const put = pod ?? R.lean(g, { must: i < 2, gap: 0.6, front: 0.6, score: (p) => -Math.min(R.open(p), 3) }) ?? both();
      if (!put) break;
      if (i < 2) sitAt(put);
    }
  }

  const rough = kit.set === 'plain' || trade === 'works';
  const shelf = trade === 'clinic' && line !== 'counsel' ? S.get('cabinet', 'acad_storage_cabinet', 'acad_bookshelf_office') : rough ? S.get('cabinet', 'util_storage_cabinet', 'acad_storage_cabinet') : S.get('bookshelf', home ? 'home_bookshelf' : 'acad_bookshelf_office');
  const file = S.get('cabinet', 'acad_filing_cabinet_lateral');
  if (shelf && !(shown && (a < 16 || kit.wall?.[0].includes('bookshelf')))) {
    const n = trade === 'campus' && a > 14 ? 2 : 1, w = shelf.w + 0.01;
    const g = group(Array.from({ length: n }, (_, i) => bit(shelf, i * w, 0)));
    const where = { gap: 0.1, front: 0.6, score: (p: XZ, _f: XZ, s?: Side, t?: number) => dist(p, at) * 0.5 + cornerOf(s, t) * 0.4 };
    if (!R.lean(g, where) && n > 1) R.one(shelf, where);
  }
  if (!home && file && !(kit.set === 'warm' && a < 40)) {
    const top = clutter(S, rough ? 'office_binders' : 'office_plant');
    const g = group([bit(file), bit(top, 0, 0, 0, { y: file.top }), a > 24 && bit(file, file.w + 0.01, 0, 0, { opt: true })]);
    R.lean(g, { gap: 0.1, front: 0.6, score: (p, _f, s, t) => dist(p, at) * 0.4 + cornerOf(s, t) * 0.5 }) ?? R.one(S.get('cabinet', 'acad_filing_cabinet'), { front: 0.5 });
  }

  if (a > 20 && !copy && R.cover < 0.26) {
    const u = suite(c, home || trade === 'homes');
    const far: Where = { score: (p) => -Math.min(dist(p, at), 7) + R.light(p) * 0.2, gap: 0.6 };
    const t = S.get('cafe_table', 'home_dining_table_round', 'hd_var_com_table_bistro_round_a');
    const meet = () => R.stand(bistro(c, t, guest, 4, clutter(S, 'office_meeting')), { ...far, gap: 0.8, wall: 0.5 });
    const sit = () => rough ? null : R.lean(lounge(c, NOOKS[c.v % NOOKS.length], u, ['arm'], false), { ...far, front: 0.4 }) ?? R.lean(pair(c, u), { ...far, front: 0.4 });
    const work = () => (a > 26 ? kitIsle(c, kit.mid, 0, { ...far, gap: 0.8, wall: 0.6 }) : null);
    if (line === 'counsel' || line === 'realty') sit() ?? meet();
    else if (!(a < 55 && work())) { if (c.v % 2 || trade === 'lab' || rough) meet() ?? sit(); else sit() ?? meet(); }
    const fill: Where = { must: true, gap: 0.8, wall: 0.6, score: open };
    for (let i = 0; i < (shared ? 6 : 1) && a > 30 && R.cover < (shared ? 0.25 : 0.18); i++) {
      const put = (i % 2 ? null : kitIsle(c, kit.mid, i / 2 + 1, fill))
        ?? (i % 3 === 1 && !rough ? R.stand(pair(c, u), fill) : null)
        ?? R.stand(cluster(c, i, S.get('table', 'hd_var_acad_table_group_study_b', 'acad_table_group_study'), guest, [clutter(S, 'office_meeting'), clutter(S, 'study_laptop')], true), fill)
        ?? R.stand(bistro(c, t, guest, 4, clutter(S, 'office_meeting')), { ...fill, gap: 0.6, wall: 0.4 });
      if (!put) break;
    }
  }
  if (a > 22 && !home && (shared || (trade === 'business' && kit.set !== 'leather') || trade === 'civic') && line !== 'print') R.one(S.get('printer', 'acad_printer_mfp'), { front: 0.7 });
  if (a > 30) { if (kit.wall && kit.wall.length > 2) kitWall(c, kit.wall.slice(2), 1, { must: false, gap: 0.3 }); else if (shelf && trade !== 'clinic') R.one(shelf, { gap: 0.3 }); }

  let told = 0;
  if (!home && kit.charts) { if ((main.side && chart(c, 0, main)) || chart(c, 0)) told = 1; }
  else if (!R.over(art(c, 0), main, 1.35)) pictures(c, 1, 0);
  if (!home && a > 12 && kit.board !== '') {
    if (!R.hang(S.get('whiteboard', kit.board ?? 'hd_var_acad_whiteboard_b', 'acad_whiteboard'), { k: 0.6, y: 1.0, gap: 0.5, clear: 0 })) R.hang(S.get('board', 'acad_bulletin_board'), { k: 0.7, gap: 0.5, clear: 0 });
  }
  if (told && (a > 16 || kit.board === '')) chart(c, 1);
  if (a > 14) pictures(c, a > 40 ? 2 : 1);
  if (a > 12 && !rough) inCorner(c, plant(c), at);
  if (home || line === 'counsel') inCorner(c, lamp(c), at);

  if (home) return DRESS.john;
  if (kit.office) return DRESS[kit.office];
  if (trade === 'clinic') return DRESS.clinic;
  if (trade === 'works') return DRESS.works;
  if (c.old) return DRESS.lincoln;
  return trade === 'homes' || trade === 'hotel' ? DRESS.deanOffice : trade === 'faith' || trade === 'civic' ? DRESS.newmanOffice : trade === 'lab' ? DRESS.noyes : DRESS.wassaja;
}


interface Front { s: Side; t: number; k: number; n: number; depth: number; span: number; c: number }

function frontOf(R: Room, board: Model): Front | null {
  let best: Front | null = null;
  for (const s of R.sides) {
    const cuts = s.w.cuts.filter((q) => q.kind !== 'window' || q.y0 < 2.2).sort((m, n) => m.t0 - n.t0);
    let t0 = 0.2;
    for (const q of [...cuts, { t0: s.len + 0.1, t1: s.len }]) {
      const t1 = q.t0 - 0.3, len = t1 - t0, from = t0;
      t0 = Math.max(t0, q.t1 + 0.3);
      if (len < 1.9) continue;
      const t = (from + t1) / 2, p = s.at(t, 0.1), depth = R.reach(p, s.n, 24);
      if (depth < 3.5) continue;
      const side: XZ = [-s.n[1], s.n[0]], m = go(p, s.n, Math.min(depth / 2, 5));
      const span = R.reach(m, side, 12) + R.reach(m, neg(side), 12);
      const k = Math.min(1, len / board.w), n = clamp(Math.floor(len / (board.w + 0.05)), 1, 3);
      const c = Math.min(depth, 11) * 1.0 + Math.min(len, 8) * 0.8 + k * 3 - (depth > span * 2.2 ? 2 : 0) - (span > depth * 1.8 ? 3 : 0) - (s.w === R.door?.wall ? 2.5 : 0) - s.w.cuts.filter((w) => w.kind !== 'window').length * 1.5 - (s.w.cuts.some((w) => w.kind === 'window') ? 3 : 0);
      if (!best || c > best.c) best = { s, t, k, n, depth, span, c };
    }
  }
  return best;
}

function little(m: Model | null, k: number): Model | null {
  if (!m) return null;
  const w = m.w * k, h = m.h * k, d = m.d * k;
  return { ...m, w, h, d, top: m.top * k, it: { ...m.it, w, h, d, ...(m.it.seat ? { src: 'child_chair' } : {}) } };
}

function nursery(c: Ctx): Dress | null {
  const { R, S } = c, a = R.r.area, crib = S.get('custom', 'home_crib'), rock = S.get('armchair', 'home_rocking_chair', 'home_armchair');
  if (!crib) return null;
  let n = 0;
  for (let i = 0; i < clamp(Math.round(a / 10), 2, 6); i++) { if (!R.one(crib, { must: true, gap: 0.5, front: 0.7, score: away(R, 0.5, 6) })) break; n++; }
  if (!n) return null;
  const toy = S.get('custom', 'util_toy_shelf'), low = S.get('coffee_table', 'hd_var_home_coffee_table_a', 'home_coffee_table');
  const play = R.stand(group([bit(low), low && bit(clutter(S, 'living_board_games'), 0, 0, 15, { y: low.top }), rugBit(S.get('rug', 'home_rug'), 0, 3.2, 2.4)]), { must: true, gap: 0.9, wall: 0.8 });
  if (a > 45) R.stand(group([bit(toy, 0, 0.2, 0), bit(toy, 0, -0.2, 180)]), { gap: 1, wall: 1, score: (p) => -R.open(p) });
  for (let i = 0; i < 2; i++) {
    const put = R.one(rock, { must: i === 0, gap: 0.4, front: 0.6, score: (p, _f, s, t) => cornerOf(s, t) + R.light(p) * 0.3 });
    if (i === 0) R.sit(put?.items[0]);
    R.one(toy, { gap: 0.3 });
  }
  R.one(S.get('cabinet', 'util_cubbies'), { gap: 0.3 });
  R.one(S.get('custom', 'hd_var_home_dresser_b', 'home_dresser'), { gap: 0.3 });
  for (const [i, k] of (['drawings', 'abc'] as const).entries()) R.mark({ chart: k, w: 1.3, h: 0.98, y: 1.3, ink: 0 }, null, { gap: 1 + i });
  pictures(c, 1);
  return play || n > 1 ? DRESS.john : null;
}

export function classroom(c: Ctx): Dress | null {
  const { R, S, trade } = c, a = R.r.area;
  const kids = c.purpose === 'preschool' || c.purpose === 'nursery' || /preschool|pre-school|pre-k|\bkids?\b|kidstime|child ?(care|development)|children|nursery|toddler|daycare|day care|kindergarten|early learning|sunday school/.test(c.about);
  if (/infant|babies/.test(c.about) && !/classroom|preschool|toddler/.test(c.about) && a < 60) { const d = nursery(c); if (d) return d; }
  const school = /elementary|grade|primary|school/.test(c.about);
  const listed = (R.r.src.space?.furniture ?? []).map((q) => q.kind).join(' ');
  const chalk = listed.includes('chalkboard') || (!listed.includes('whiteboard') && c.old && (c.v + R.seed) % 3 !== 0);
  const board = chalk && !kids ? S.get('chalkboard', 'acad_chalkboard') : S.get('whiteboard', ...(c.who.kit.board ? [c.who.kit.board, 'acad_whiteboard'] : v3('acad_whiteboard', c.v)));
  if (!board) return null;
  const F = frontOf(R, board);
  if (!F) return null;
  const s = F.s, f = s.n, o = s.at(F.t, 0);
  const right = dot([-f[1], f[0]], [s.w.dx, s.w.dz]) > 0 ? 1 : -1;
  const screen = !kids && !chalk && a > 70 && R.r.h >= 3.2 && F.n > 1 ? S.get('screen', 'acad_projection_screen') : null;
  let hung: Item | null = null;
  if (screen) {
    hung = R.hangAt(screen, s, F.t, 0.95);
    if (hung) for (const d of [-1, 1]) R.hangAt(board, s, F.t + d * (screen.w / 2 + 1.3), 0.9, 0.65, 0.05);
  }
  if (!hung) {
    const n = kids || (F.n === 2 && a < 60) ? 1 : F.n;
    for (let i = 0; i < n; i++) { const h = R.hangAt(board, s, F.t + (i - (n - 1) / 2) * (board.w + 0.05), kids ? 0.7 : board.it.y, kids ? Math.min(F.k, 0.6) : F.k, 0.02); hung ??= h; }
  }
  if (!hung) return null;
  c.focus = s;
  const P = (u: number, v: number) => world(o, f, u, v);
  const side: XZ = [-f[1], f[0]], probe = P(0, Math.min(F.depth * 0.5, 5));
  const u1 = R.reach(probe, side, 14), u0 = -R.reach(probe, neg(side), 14);
  const rows = c.old ? ROWS.lincoln : ROWS.noyes;
  const cap = R.r.src.capacity ?? 0;
  const first = clamp(F.depth * (cap ? 0.28 : 0.32), 1.9, cap ? 2.5 : rows.first), teach = Math.min(rows.teach, first - 0.95);
  const low = R.f.opts.density !== undefined && R.f.opts.density < 1;
  const most = clamp(cap || Math.round(a / 2), 6, low ? 28 : 64);

  const du = dot([R.entry[0] - o[0], R.entry[1] - o[1]], side), lean = du > 0 ? -1 : 1;
  const T = kids || trade === 'faith' ? S.get('desk', 'acad_desk_office') : S.get('instructor', 'acad_instructor_desk', 'acad_podium_instructor');
  let teacher: Put | null = null;
  if (T && !R.tight && a > 24) for (const u of [lean * 2.0, -lean * 2.0, lean * 1.2, -lean * 1.2, lean * 2.8, -lean * 2.8]) {
    const uu = clamp(u, u0 + 1.1, u1 - 1.1);
    const g = T.it.kind === 'desk' ? group([bit(T, 0, 0, 180), bit(S.get('chair', 'hd_var_acad_chair_library_a'), 0, -0.65, 0, { opt: true }), bit(S.get('computer', 'home_laptop'), 0, 0, 180, { y: T.top })]) : group([bit(T)]);
    teacher = R.put(g, P(uu, teach), f, { must: true, gap: 0.2 });
    if (teacher) break;
  }
  if (!teacher) { const l = S.get('lectern', 'acad_lectern'); if (l) for (const u of [lean * 1.3, -lean * 1.3, 0]) if ((teacher = R.put(group([bit(l)]), P(u, teach), f, { must: true }))) break; }

  const seats: Item[] = [];
  const take = (put: Put | null) => { if (put) seats.push(...put.items.filter((i) => i.seat)); return put; };
  const along = (p: XZ) => dot([p[0] - o[0], p[1] - o[1]], f);
  const grouped = /active|studio|collab|seminar|workshop|training|cluster|photo|art room/.test(c.about) || trade === 'faith' || c.purpose === 'church_classroom' || (c.purpose === 'training_room' && !school) || c.who.line === 'art';
  const mode = kids ? 'kids' : /tablet/.test(c.about) ? 'tablet' : a < 32 && F.depth < 8 && cap <= 10 ? 'seminar' : grouped ? 'cluster' : a > 75 && !c.old && !school ? 'tablet' : 'rows';
  const lo = u0 + 0.35, hi = u1 - 0.35, end = Math.min(F.depth - 0.5, first + 16);
  const mid = (lo + hi) / 2, width = hi - lo;

  if (mode === 'seminar') {
    const t = S.get('conference_table', 'acad_table_conference'), ch = S.get('chair', 'hd_var_acad_chair_library_a', 'acad_chair_library');
    if (t) {
      const bits = [bit(t, 0, 0, 90)];
      for (const q of [-1, 0, 1]) bits.push(bit(ch, -0.85, q * 0.95, -90, { opt: true }), bit(ch, 0.85, q * 0.95, 90, { opt: true }));
      bits.push(bit(ch, 0, 1.8, 180, { opt: true }), bit(clutter(S, 'office_meeting'), 0.2, 0.3, 90, { y: t.top }), bit(clutter(S, 'study_laptop'), -0.3, -0.6, -90, { y: t.top }));
      for (const v of [first + 1.6, first + 1.3, first + 2]) if (take(R.put(group(bits), P(clamp(0, lo + 1, Math.max(lo + 1, hi - 1)), v), f, { must: true, gap: 0.2 }))) break;
    }
  }
  if (mode === 'cluster' || mode === 'kids') {
    const t = kids ? little(S.get('table', 'home_dining_table'), 0.8) : S.get('table', 'hd_var_acad_table_group_study_b', 'acad_table_group_study');
    const ch = kids ? little(S.get('chair', 'hd_var_acad_chair_student_a', 'acad_chair_student'), 0.82) : S.get('chair', trade === 'faith' ? 'hd_venues_banquet_chair' : 'hd_var_acad_chair_student_a', 'acad_chair_student');
    const play = clutter(S, 'living_board_games'), six = !kids && most * 2.6 > a;
    const full = (i: number) => {
      if (!t) return group([]);
      const q = t.d / 2 + 0.24, e = t.w / 2 + 0.25, tops = study(c, i);
      return group([bit(t), ...[-0.5, 0.5].flatMap((x) => [bit(ch, x, -q, 0, { opt: true }), bit(ch, x, q, 180, { opt: true })]), bit(ch, -e, 0, -90, { opt: true }), bit(ch, e, 0, 90, { opt: true }), bit(tops[0], -0.45, -0.27, 0, { y: t.top }), bit(tops[1], 0.45, 0.27, 180, { y: t.top })]);
    };
    const make = (i: number) => (kids ? bistro(c, t, ch, 4, play) : six ? full(i) : cluster(c, i % 2, t, ch, study(c, i), true));
    const px = kids ? 2.4 : six ? 3.25 : 2.6, pz = kids ? 2.4 : 2.6, nx = Math.max(1, Math.floor((width + 0.9) / px)), nz = Math.max(1, Math.floor((end - first + 1.2) / pz));
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (seats.length >= most) break;
      const u = mid + (i - (nx - 1) / 2) * px, v = first + 1.0 + j * pz, g = make(i + j * 2);
      for (const [du2, dv] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.3]]) if (take(R.put(g, P(u + du2, v + dv), f, { must: true, gap: 0.4 }))) break;
    }
    for (let i = 0; i < 8 && seats.length < most * 0.85; i++) {
      if (!take(R.stand(make(i), { must: true, gap: 0.45, wall: 0.2, faces: [f, side], score: (p) => (along(p) < first + 0.6 ? Infinity : along(p)) }))) break;
    }
  }
  const rowsOf = (tablet: boolean, from: number, dense: boolean) => {
    const ch = tablet ? S.get('chair', 'acad_chair_tablet_arm') : S.get('chair', c.old ? 'hd_var_acad_chair_library_a' : 'hd_var_acad_chair_student_a', 'acad_chair_student');
    const d = tablet ? null : S.get('student_desk', ...v3('acad_desk_student', 1 + (c.v % 2)));
    const R2 = tablet ? ROWS.beckman : rows, pitch = dense ? (tablet ? 1.0 : 1.08) : R2.pitch, step = d ? d.w + 0.02 : dense ? 0.68 : R2.seat;
    const aisle = dense ? 1.0 : 1.05, per = dense ? (tablet ? 8 : 6) : tablet ? 6 : 4;
    const nb = Math.max(1, Math.ceil((width + aisle) / (per * step + aisle))), k = clamp(Math.floor((width - (nb - 1) * aisle) / nb / step), 1, per);
    const w1 = k * step, total = nb * w1 + (nb - 1) * aisle;
    const tops = [S.get('computer', 'home_laptop'), clutter(S, 'study_textbook')];
    for (let j = 0, v = from; v < end && seats.length < most; j++, v += pitch) for (let b = 0; b < nb; b++) {
      const u = mid - total / 2 + w1 / 2 + b * (w1 + aisle);
      for (let i = 0; i < k && seats.length < most; i++) {
        const x = u + (i - (k - 1) / 2) * step;
        const g = d ? group([bit(d), bit(ch, 0, 0.47, 180 + ((i * 7 + j * 3) % 9) - 4), (i + j * 2 + b) % 5 === 0 && bit(tops[(i + j) % 2], 0, 0, 180, { y: d.top })]) : group([bit(ch, 0, 0, 180)]);
        take(R.put(g, P(x, v), f, { must: true, gap: from > first + 0.5 ? 0.3 : 0 }));
      }
    }
  };
  if (!seats.length) {
    const dense = most * 2.4 > a;
    rowsOf(mode === 'tablet' || (a > 90 && c.old) || (dense && !school && a / most < 2.1 && (c.v + R.seed) % 3 !== 0), first + 0.3, dense);
  } else if (mode !== 'kids' && mode !== 'seminar' && seats.length < most * 0.8) {
    const last = Math.max(...seats.map((q) => along(xz(q))));
    rowsOf(true, last + 1.2, true);
  }
  if (seats.length < 4) return null;
  if (screen || (!kids && a > 40 && !chalk)) {
    const pr = S.get('projector', 'acad_projector_ceiling'), p = P(0, Math.min(4.2, F.depth * 0.55));
    if (pr && R.r.h > 2.6) R.items.push({ ...R.make(pr, p, yawFromDir(-f[0], -f[1]), R.r.h - pr.h), solid: false });
  }
  const n = clamp(Math.floor(seats.length / 7), 1, 5);
  if (!kids && R.rand() < 0.75) for (let i = 0; i < n; i++) R.sit(seats[Math.floor(((i + 0.3 + R.rand() * 0.4) / n) * seats.length * 0.8)]);

  const back = (p: XZ) => -dot([p[0] - o[0], p[1] - o[1]], f), notFront = (q: Side) => q !== s;
  if (kids) {
    for (let i = 0; i < 2; i++) { R.one(S.get('bookshelf', 'util_toy_shelf'), { only: notFront, gap: 0.3 }); R.one(S.get('cabinet', 'util_cubbies'), { only: notFront, gap: 0.3 }); }
    R.one(S.get('easel', 'util_easel'), { only: notFront });
    R.sit(R.one(S.get('armchair', 'home_rocking_chair', 'home_armchair'), { only: notFront, front: 0.5 })?.items[0]);
    R.mark({ chart: 'abc', w: 1.3, h: 0.98, y: 1.2, ink: 0 }, null, { only: notFront });
    R.mark({ chart: 'drawings', w: 1.3, h: 0.98, y: 1.2, ink: 0 }, null, { only: notFront, gap: 1.5 });
  } else {
    if (!c.old && trade !== 'faith') R.one(S.get('cabinet', 'acad_storage_cabinet', 'acad_filing_cabinet_lateral'), { only: notFront, score: back, front: 0.6 });
    if (trade === 'faith') R.one(S.get('piano', 'acad_piano_upright'), { only: notFront, front: 0.4 });
    else if (c.who.kit.wall) kitWall(c, c.who.kit.wall, 1, { only: notFront, score: back, must: false });
    if (c.who.kit.charts && c.who.line !== 'faith') c.R.mark({ chart: c.who.kit.charts[0], w: 1.2, h: 0.9, y: 1.25, ink: 0 }, null, { only: notFront });
    if (a > 40 || c.old || trade === 'faith') R.one(S.get('bookshelf', 'acad_bookshelf_office'), { only: notFront, score: back, front: 0.6 });
    if (mode === 'cluster') R.hang(board, { only: notFront, k: 0.8, clear: 0 });
  }
  R.hang(S.get('board', 'acad_bulletin_board'), { only: notFront, score: near(R.entry, 0.5), clear: 0, k: 0.85 });
  if (!R.hangAt(clock(c), s, F.t + right * (board.w * F.k * 0.5 + 0.6), 2.2)) R.hang(clock(c), { clear: 0, y: 2.2, gap: 0.3 });
  R.one(bin(c), { score: near(R.entry), front: 0.2 });
  if (a > 60) pictures(c, 1);
  return c.old ? DRESS.lincolnClass : trade === 'faith' ? DRESS.newmanOffice : kids ? DRESS.john : DRESS.noyes;
}


function facing(c: Ctx, u: Suite, score: NonNullable<Where['score']>, gap?: number): Put | null {
  const { R, S } = c;
  let main: Put | null = null;
  const tv = S.get('tv', 'home_tv_on_stand'), opp = (p: XZ, f: XZ) => { const d = R.reach(go(p, f, 0.1), f, 6); return d > 2.8 && d < 5.5 ? R.sides.find((s) => dot(s.n, f) < -0.9 && Math.abs(dot([p[0] - s.w.a[0], p[1] - s.w.a[1]], s.n) - d) < 0.6) : undefined; };
  const tOn = (s: Side, p: XZ) => dot([p[0] - s.w.a[0], p[1] - s.w.a[1]], [s.w.dx, s.w.dz]);
  if (tv) {
    const set = { from: '51 E Green St living room', spots: [['sofa', 0, 0, 0], ['coffee', 0.05, 1.25, 180], ['top', 0.05, 1.25, 10], ['arm', 1.7, 0.5, 65]] as Layout['spots'] };
    main = R.lean(lounge(c, set, u), { must: true, front: 1.0, gap, score: (p, f, s, t) => { const o = opp(p, f); return o && R.solidWall(o, tOn(o, p), 0.9) ? score(p, f, s, t) : Infinity; } });
    const o = main && opp(go(main.p, main.f, -0.48), main.f);
    if (main && o) R.put(group([bit(tv)]), o.at(tOn(o, main.p), tv.d / 2 + 0.03), o.n, { must: true, free: true });
    R.over(art(c, 0), main, 1.25);
  }
  return main;
}

function seating(c: Ctx, u: Suite, score: NonNullable<Where['score']>, o: { formal?: boolean; hearth?: boolean; sets: (Layout & { hung: boolean })[]; gap?: number; screen?: boolean; wallFirst?: boolean }): Put | null {
  const { R, S } = c, a = R.r.area, formal = !!o.formal, gap = o.gap;
  if (!u.sofa || !u.coffee) return null;
  let main: Put | null = null;

  if (o.hearth) {
    const fire = S.get('fireplace', 'home_fireplace');
    if (fire) {
      const g = group([bit(fire), bit(u.coffee, 0, 1.9, 0), bit(u.top, 0, 1.9, 10, { y: u.coffee.top }), bit(u.sofa, 0, 3.1, 180), bit(u.arm, -1.6, 1.8, -80, { opt: true }), bit(u.arm, 1.6, 1.8, 80, { opt: true }), rugBit(u.rug, 1.9, 3.0, 2.1)]);
      main = R.lean(g, { must: true, back: -fire.d / 2, tall: 2.3, score, front: 0.1, tries: 16 });
      if (main) R.over(art(c, 0), main, 1.4) ?? R.over(S.get('mirror', 'home_wall_mirror'), main, 1.35);
    }
  }
  if (!main && !formal && o.wallFirst) main = facing(c, u, score, gap);
  if (!main && !formal) {
    for (const set of o.sets) {
      const stand = set.hung ? S.get('cabinet', 'home_tv_stand') : S.get('tv', 'home_tv_on_stand');
      if (!stand) continue;
      const g = build(set, { ...u }, ['arm']);
      const all = flip(c, group([bit(stand, 0, stand.d / 2, 0), ...g.bits, rugBit(u.rug, set.spots[1][2], 2.8, 2.0),
        set.hung && bit(clutter(S, 'living_board_games'), 0.42, stand.d / 2, 0, { y: stand.top }), bit(lamp(c), -1.45, set.spots[0][2] + 0.15, 0, { opt: true })]));
      const w = { must: true, back: 0, tall: 2.1, score, front: gap ?? 0.05, gap, tries: 14 };
      main = R.lean(all, w) ?? (o.screen ? R.lean(mirror(all), w) : null);
      if (main) { if (set.hung) R.over(S.get('wall_tv', 'home_tv_wall'), main, 1.05); break; }
    }
  }
  if (!main && !formal && !o.wallFirst) main = facing(c, u, score, gap);
  if (!main && o.screen) return null;
  if (!main) {
    const sets = a > 20 ? [LOUNGES[c.v % 4], NOOKS[c.v % 3]] : [NOOKS[c.v % 3]];
    for (const set of sets) if ((main = R.lean(lounge(c, set, u), { must: true, score, front: 0.3, gap, tries: 14 }))) break;
    main ??= R.lean(lounge(c, NOOKS[0], { ...u, sofa: S.get('sofa', 'home_loveseat'), arm: null }), { must: true, score, front: 0.2 });
    main ??= R.lean(group([bit(S.get('sofa', 'home_loveseat') ?? u.sofa), bit(u.coffee, 0, 1.15, 0, { opt: true })]), { must: true, score, front: 0.3 });
    if (!main) return null;
    R.over(art(c, 0), main, 1.25);
    if (!formal) {
      const tv = S.get('wall_tv', 'home_tv_wall'), m = main;
      const opp = R.sides.filter((s) => dot(s.n, m.f) < -0.9).map((s) => ({ s, t: dot([m.p[0] - s.w.a[0], m.p[1] - s.w.a[1]], [s.w.dx, s.w.dz]), d: dot([m.p[0] - s.w.a[0], m.p[1] - s.w.a[1]], s.n) })).find((q) => q.d > 2.6 && q.d < 6.5 && q.t > 0.8 && q.t < q.s.len - 0.8);
      if (opp) R.hangAt(tv, opp.s, opp.t, 1.1);
    }
  }
  return main;
}

export function living(c: Ctx): Dress | null {
  const { R, S } = c, a = R.r.area, u = suite(c, true);
  const rental = !c.greek && !c.house && (/\bapt\b|apartment|unit|flat/.test(c.about) || !!R.r.src.unit || c.trade === 'homes');
  const formal = !!c.greek || /drawing|parlou?r|sitting|reception|formal|sun ?porch|sunroom/.test(c.about) || (c.old && !rental && c.trade !== 'homes' && !R.r.src.unit);
  if (formal || (c.old && !rental)) Object.assign(u, { sofa: S.get('sofa', c.v % 2 ? 'hd_var_home_sofa_a' : 'hd_var_home_sofa_b', 'home_sofa'), arm: S.get('armchair', c.v % 2 ? 'hd_var_home_armchair_a' : 'hd_var_home_armchair_b', 'home_armchair'), coffee: S.get('coffee_table', 'home_coffee_table'), rug: S.get('rug', 'hd_var_home_rug_b', 'home_rug') });
  const score = (p: XZ, _f: XZ, s?: Side, t?: number) => away(R, 0.6, 7)(p) + R.light(p) * 0.25 + centre(s, t) * 0.2;
  const all = [...SCREENS, ...FLATS], turn = R.seed % all.length;
  const main = seating(c, u, score, { formal, hearth: formal || (c.old && !rental && a > 22 && c.v % 2 === 1), wallFirst: R.seed % 4 === 1, sets: all.map((_, i) => all[(i + turn) % all.length]).filter((q, i) => i < 3 || q === SCREENS[0]) });
  if (!main) return null;
  c.focus = main.side;
  const at = rCenter(main.box), far: Where = { score: (p) => -Math.min(R.open(p), 5) - Math.min(dist(p, at), 6) * 0.3 };

  if (c.greek || (formal && a > 50)) {
    const ch = S.get('chair', 'uiuc_shebik_chair', 'hd_var_acad_chair_library_a'), w: Where = { ...far, must: true, gap: 0.8, wall: 0.6 };
    R.one(S.get('piano', 'acad_piano_upright'), { ...far, must: true, front: 0.5 });
    for (let i = 0; i < 7 && a > 36 && R.cover < 0.22; i++) {
      const g = lounge(c, LOUNGES[(c.v + i) % LOUNGES.length], u, ['arm'], i % 2 === 0);
      const put = i % 3 === 2 ? R.stand(bistro(c, S.get('cafe_table', 'home_dining_table_round'), ch, 4, clutter(S, 'living_board_games')), w) ?? R.stand(pair(c, u), w)
        : (i % 2 ? R.stand(g, w) : R.lean(g, { ...w, front: 0.6 })) ?? R.stand(g, w) ?? R.stand(pair(c, u), w);
      if (!put && !R.stand(bistro(c, S.get('cafe_table', 'home_dining_table_round'), ch, 4, clutter(S, 'study_textbook')), snug(w))) break;
      if (i === 0) R.sit(put?.items.find((q) => q.seat));
    }
    if (c.greek) {
      R.one(S.get('display_case', 'acad_trophy_case'), { ...far, front: 0.7 });
      R.mark({ chart: 'crest', w: 1.2, h: 0.9, y: 1.35, ink: 0 });
      for (let i = 0; i < (a > 70 ? 2 : 1); i++) R.mark({ chart: 'composite', w: 1.4, h: 1.05, y: 1.25, ink: 0 }, null, { gap: 1 });
    }
  } else if (a > 30) {
    const t = S.get('table', 'home_dining_table'), ch = S.get('chair', 'home_dining_chair');
    if (formal || (c.old && !rental)) R.one(S.get('piano', 'acad_piano_upright'), { ...far, front: 0.5 });
    if (R.cover < 0.2) {
      if ((c.v + R.seed) % 2 && t) R.stand(bistro(c, t, ch, 4, clutter(S, 'living_board_games')), { ...far, gap: 0.9 });
      else R.lean(pair(c, suite(c, true, 1)), { ...far, front: 0.5, gap: 0.6 });
    }
    if (a > 50 && R.cover < 0.16) R.stand(lounge(c, LOUNGES[(c.v + 1) % 4], suite(c, true, 1)), { ...far, gap: 1.0 });
    if (a > 70 && R.cover < 0.14) R.stand(bistro(c, S.get('cafe_table', 'home_dining_table_round'), ch, 4), { ...far, gap: 1.0 });
  }
  if (rental) lived(c, at);
  if (a > 16 && (!rental || R.seed % 2)) sideboard(c, { score: (p, _f, s, t) => centre(s, t) * 0.3 + dist(p, at) * 0.1 });
  const shelf = S.get('bookshelf', 'home_bookshelf');
  if (shelf && a > 12) {
    const w: Where = { front: 0.6, gap: 0.15, score: (p, _f, s, t) => cornerOf(s, t) * 0.5 + dist(p, at) * 0.2 };
    if (!(a > 28 && R.lean(group([bit(shelf), bit(shelf, shelf.w + 0.01)]), w))) R.one(shelf, w);
  }
  if (!R.items.some((i) => i.kind === 'armchair') && a > 14) R.one(u.arm, { score: near(at), front: 0.4 });
  inCorner(c, plant(c));
  if (a > 35) inCorner(c, plant(c), at);
  if (!R.items.some((i) => i.kind === 'lamp')) inCorner(c, lamp(c), at);
  pictures(c, a > 40 ? 3 : a > 20 ? 2 : 1);
  return (c.old && !rental) || formal ? DRESS.parlour : homeDress(c);
}

const PAINT = [[0xdcdad4, 0xb4a898], [0xd6d8da, 0x8e9ca6], [0xe0d8c8, 0x9aa88e], [0xd8dcd4, 0xc0a080], [0xe2dcd6, 0xa88e8a]];
function homeDress(c: Ctx): Dress {
  const d: Dress = c.v % 2 ? DRESS.healey : DRESS.john, [wc, accent] = PAINT[(c.R.seed >>> 3) % PAINT.length];
  return { ...d, look: { ...d.look, wc }, accent };
}

function lived(c: Ctx, at: XZ) {
  const { R, S } = c, k = (R.seed >>> 6) % 4, a = R.r.area;
  const far: Where = { score: (p) => -Math.min(R.open(p), 4), front: 0.5, gap: 0.3 };
  if (a > 18) {
    if (k === 0) R.lean(desk(c, S.get('desk', 'home_desk'), S.get('office_chair', 'hd_var_home_desk_chair_a', 'home_desk_chair'), null, 0), far);
    else if (k === 1) R.one(S.get('armchair', 'home_bean_bag'), { ...far, front: 0.3 });
    else if (k === 2) R.one(S.get('custom', 'home_dorm_shelf'), far);
    else R.one(S.get('armchair', 'home_rocking_chair'), { ...far, front: 0.3 });
  }
  if (k % 2) R.hang(S.get('poster', k === 1 ? 'home_poster_a' : 'home_poster_b'), { gap: 0.6, score: near(at, 0.3) });
}


interface Kitchen { put: Put; at: XZ; len: number }

function kitchen(c: Ctx, order: string[], from?: XZ): Kitchen | null {
  const { R, S } = c;
  const M: Record<string, Model | null> = { fridge: S.get('fridge', 'home_fridge'), stove: S.get('stove', 'home_stove'), run: S.get('kitchen_counter', ...v3('home_kitchen_run', c.v)), base: S.get('kitchen_counter', 'home_cabinet_base'), sink: S.get('kitchen_counter', 'home_sink_kitchen') };
  const tops = [clutter(S, 'kitchen_prep'), S.get('custom', 'home_microwave'), clutter(S, 'kitchen_pantry'), clutter(S, 'kitchen_dishes')];
  for (const name of order) {
    const roles = KITCHENS[name] ?? name.split(' ');
    if (!roles.every((k) => M[k])) continue;
    const len = roles.reduce((s, k) => s + M[k]!.w + 0.01, 0), bits: (Bit | null)[] = [], at: [string, number][] = [];
    let x = -len / 2, n = R.seed % 4;
    for (const k of roles) {
      const m = M[k]!, s = x + m.w / 2;
      x += m.w + 0.01; at.push([k, s]);
      bits.push(bit(m, s, m.d / 2));
      if (k === 'run') bits.push(bit(tops[n++ % 4], s - 0.65, m.d / 2 - 0.03, 0, { y: m.top }));
      if (k === 'base') bits.push(bit(tops[n++ % 4], s, m.d / 2 - 0.05, 0, { y: m.top }));
    }
    bits.push(bit(S.get('trash', 'home_trash_can'), len / 2 + 0.25, 0.2, 0, { opt: true }));
    const score = (p: XZ, _f: XZ, s?: Side, t = 0) => (from ? dist(p, from) * 2 : dist(p, R.entry) * 0.5) + Math.max(0, cornerOf(s, t) - len / 2) * 1.0 + (s && !s.off ? 2.5 : 0);
    for (const flipIt of [false, true]) {
      const g = flipIt ? mirror(group(bits)) : group(bits);
      const put = R.lean(g, { must: true, back: 0, tall: 1.8, front: 0.95, score, tries: 10 });
      if (!put) continue;
      for (const [k, s0] of at) {
        const s = flipIt ? -s0 : s0;
        if (k === 'stove') R.over(S.get('custom', 'home_range_hood'), put, 1.62, s);
        if (k === 'base' && R.r.h > 2.3) R.over(S.get('custom', 'home_cabinet_wall'), put, 1.42, s);
      }
      return { put, at: go(put.p, put.f, 0.4), len };
    }
  }
  return null;
}

function dining(c: Ctx, by: XZ, beds: number): Put | null {
  const { R, S } = c, ch = S.get('chair', ...v3('home_dining_chair', c.v)), top = clutter(S, ['kitchen_fruit', 'kitchen_fruit', 'cafe_latte', 'study_laptop'][(R.seed >>> 7) % 4]);
  const t = S.get('table', 'home_dining_table'), round = S.get('cafe_table', 'home_dining_table_round');
  const w: Where = { must: true, gap: 0.55, wall: 0.4, score: (p) => Math.abs(dist(p, by) - 3) };
  const sets: Group[] = [];
  if (t && beds >= 3 && R.r.area > 45) {
    const o = t.w / 2 + 0.005, q = t.d / 2 + 0.22;
    sets.push(group([bit(t, -o), bit(t, o), ...[-0.9, -0.3, 0.3, 0.9].flatMap((s, i) => [bit(ch, s, -q, (i % 2) * 6 - 3, { opt: true }), bit(ch, s, q, 180 + (i % 2) * 6, { opt: true })]), bit(top, 0.3, 0, 0, { y: t.top })]));
  }
  if (t) {
    const q = t.d / 2 + 0.22, o = t.w / 2 + 0.22;
    const four = group([bit(t), bit(ch, -0.32, -q, 3), bit(ch, 0.32, q, 176), bit(ch, 0.32, -q, -4, { opt: true }), bit(ch, -0.32, q, 183, { opt: true }), bit(top, 0, 0, 0, { y: t.top })]);
    const ends = group([bit(t), bit(ch, -o, 0, -90), bit(ch, o, 0, 90), bit(ch, 0, -q, 0, { opt: true }), bit(ch, 0, q, 180, { opt: true }), bit(top, 0, 0, 0, { y: t.top })]);
    sets.push(...((R.seed >>> 9) % 2 && round ? [bistro(c, round, ch, 4, top), four, ends] : [four, ends, bistro(c, round, ch, 4, top)]));
  }
  for (const g of sets) { const put = R.stand(g, w); if (put) return put; }
  for (const g of sets.slice(-2)) { const put = R.stand(g, { ...w, gap: 0.3, wall: 0.1 }); if (put) return put; }
  const small = t ?? round;
  return small ? R.lean(group([bit(small), bit(ch, -small.w / 2 - 0.22, 0.05, -90), bit(ch, small.w / 2 + 0.22, 0.05, 90, { opt: true }), bit(ch, 0, small.d / 2 + 0.22, 180, { opt: true }), bit(top, 0, 0, 0, { y: small.top })]), { must: true, front: 0.4, score: near(by) }) : null;
}

const SNUG = { from: FLATS[0].from, hung: false, spots: [['sofa', 0, 2.7, 180], ['coffee', 0, 1.5, 180], ['top', 0, 1.5, 12], ['arm', 1.6, 1.6, 80]] as Layout['spots'] };

export function flat(c: Ctx, beds: number, wants: string, turn: number): Dress | null {
  const { R, S } = c, a = R.r.area, u = suite(c, true);
  const first = c.v % 2 ? 'healey' : 'john';
  const runs = turn === 2 || a < 24 ? ['mid', 'short'] : a > 45 ? [first, 'long', 'mid', 'short'] : ['long', 'mid', 'short'];
  const all = [...FLATS, SCREENS[0], SCREENS[1]], pick = (R.seed >>> 8) % all.length, order = [0, 1, 2].map((i) => all[(pick + i) % all.length]);
  const sets = a > 50 ? [SCREENS[2], ...order] : order;
  let K: Kitchen | null = null, L: Put | null = null, D: Put | null = null;
  const cook = () => {
    K = kitchen(c, runs);
    if (!K && turn === 2) { K = kitchen(c, ['stove sink', 'stove base']); if (K) R.one(S.get('fridge', 'home_fridge'), { must: true, front: 0.7, score: near(K.at) }); }
  };
  const sit = () => {
    const from = K?.at ?? R.entry;
    const score = (p: XZ, _f: XZ, s?: Side, t?: number) => -Math.min(dist(p, from), 8) * 0.8 + R.light(p) * 0.3 + centre(s, t) * 0.15;
    L = seating(c, u, score, { sets, gap: 0.5, screen: true, wallFirst: (R.seed >>> 11) % 3 === 0 }) ?? seating(c, u, score, { sets: [SNUG], gap: 0.25, screen: true }) ?? (turn === 2 ? seating(c, u, score, { sets: [], gap: 0.2 }) : null);
  };
  const eat = () => { D = dining(c, K?.at ?? R.entry, beds); };
  const isle = () => {
    const m = S.get('kitchen_counter', 'home_kitchen_peninsula'), st = S.get('stool', 'hd_var_com_stool_bar_b', 'com_stool_bar');
    if (!K || !m || K.len < 3) return;
    const g = group([bit(m, 0, 0, 180), ...[-0.65, 0, 0.65].map((s) => bit(st, s, m.d / 2 + 0.25, 180, { opt: true })), bit(clutter(S, 'kitchen_fruit'), -0.5, 0.3, 0, { y: m.top })]);
    for (const s of [0, 0.6, -0.6, 1.2, -1.2]) if (R.put(g, world(K.put.p, K.put.f, s, 0.7 + 1.1 + m.d / 2), K.put.f, { must: true, gap: 0.6, free: true })) return;
  };
  if (turn === 1) { sit(); cook(); eat(); }
  else if (turn === 2) { cook(); eat(); sit(); }
  else { cook(); if (a > 65 || (/island|peninsula|bar_stool/.test(wants) && a > 35)) isle(); sit(); eat(); }
  const k = K as Kitchen | null, l = L as Put | null;
  if (!k || !l || (!D && turn < 2)) return null;

  const at = rCenter(l.box);
  c.focus = l.side;
  if (/washer|dryer|laundry/.test(wants)) R.one(S.get('washer', 'home_washer_dryer_stack'), { must: true, front: 0.7, score: (p, _f, s, t) => cornerOf(s, t) + dist(p, k.at) * 0.4 });
  const far: Where = { score: (p) => -Math.min(R.open(p), 5) };
  if (a > 50 && R.cover < 0.22) {
    R.lean(desk(c, S.get('desk', 'home_desk'), S.get('office_chair', 'hd_var_home_desk_chair_a', 'home_desk_chair'), null, 0), { ...far, front: 0.5, gap: 0.5 });
    if (R.cover < 0.2) R.lean(lounge(c, NOOKS[c.v % 3], u), { ...far, must: true, front: 0.6, gap: 0.8 }) ?? R.stand(pair(c, u), { ...far, must: true, gap: 0.9 });
    if (a > 70 && R.cover < 0.18) R.stand(bistro(c, S.get('cafe_table', 'home_dining_table_round'), S.get('chair', 'home_dining_chair'), 4, clutter(S, 'living_board_games')), { ...far, must: true, gap: 1 });
  }
  if (a > 28) lived(c, at);
  if (a > 40 && R.seed % 2) sideboard(c, { gap: 0.4 });
  if (a > 22) R.one(S.get('bookshelf', 'home_bookshelf'), { front: 0.6, gap: 0.15, score: (p, _f, s, t) => cornerOf(s, t) * 0.5 + dist(p, at) * 0.3 });
  inCorner(c, plant(c));
  if (a > 50) inCorner(c, plant(c), at);
  if (!R.items.some((i) => i.kind === 'lamp')) inCorner(c, lamp(c), at);
  pictures(c, a > 50 ? 3 : a > 28 ? 2 : 1);
  return c.old && c.house ? DRESS.parlour : homeDress(c);
}


function frontDesk(c: Ctx, must: boolean): Put | null {
  const { R, S } = c, own = c.who.kit.counter, D = (own && model(c, own)) || S.get('reception', 'acad_reception_desk'), chair = S.get('office_chair', 'hd_var_acad_chair_task_a', 'acad_chair_task');
  const score = (p: XZ, f: XZ, s?: Side, t?: number) => {
    const to: XZ = [R.entry[0] - p[0], R.entry[1] - p[1]], l = Math.hypot(to[0], to[1]) || 1;
    return -(dot(f, to) / l) * 3 + Math.abs(l - 6) * 0.5 + centre(s, t) * 0.15 + (s && s.w === R.door?.wall ? 8 : 0);
  };
  let put: Put | null = null;
  if (D && own === 'local_host_stand') put = R.lean(group([bit(D)], [[0, -0.7, 1.0, 0.8]]), { must, back: -1.1, tall: 2.2, front: 1.0, score: (p, f) => Math.abs(dist(p, R.entry) - 3) + dot(f, R.head) });
  else if (D) put = R.lean(group([bit(D), bit(chair, -0.2, -0.8, 10)], [[0, -0.95, D.w, 1.0]]), { must, back: -1.5, tall: 2.2, front: 1.2, score, tries: 16 });
  put ??= R.lean(about(desk(c, S.get('desk', 'acad_desk_office'), chair, null, 0)), { must, back: -1.5, tall: 2.2, front: 0.9, score });
  if (!put && D && R.r.area > 30) {
    const to: XZ = [R.entry[0] - R.mid[0], R.entry[1] - R.mid[1]], f: XZ = Math.abs(to[0]) > Math.abs(to[1]) ? [Math.sign(to[0]) || 1, 0] : [0, Math.sign(to[1]) || 1];
    put = R.stand(group([bit(D), bit(chair, -0.2, -0.8, 10)]), { must, gap: 0.6, wall: 0.3, faces: [f], score: (p) => away(R, 1, 10)(p) });
  }
  if (put) {
    const q = go(put.p, put.f, 1.6);
    R.soft.push(foot({ x: q[0], z: q[1], yaw: yawFromDir(put.f[0], put.f[1]), w: 2.2, d: 1.6 }));
    R.sit(put.items.find((i) => i.kind === 'office_chair'));
    const top = put.items[0].h;
    if (!(top < 1.6 && R.r.h > 2.5 && nameSign(c, put, Math.max(1.7, top + 0.4))) && put.side?.w !== accentWall(R.r)?.w) R.over(art(c, 0), put, 1.4, 0, R.r.h > 3.2 ? 1.3 : 1.1);
    c.focus = put.side;
  }
  return put;
}

function oneSign(c: Ctx) {
  const { R } = c, r = R.r, k = R.marks.findIndex((m) => m.sign);
  if (k < 0 || !R.f.L.name || R.f.plan.rooms.find((q) => q.kind === 'lobby' && q.area > 25) !== r) return;
  const ex = r.doors.find((d) => d.kind === 'exit'), goal: XZ = ex ? go(ex.at, ex.n, 20) : R.mid;
  let at: XZ | null = null, best = Infinity;
  for (const w of r.walls) {
    if (w.len < 3.4) continue;
    const q = segDist(goal[0], goal[1], w.a, w.b), t = clamp(q.t * w.len, 1.7, w.len - 1.7);
    if (w.cuts.some((o) => o.t0 < t + 1.7 && o.t1 > t - 1.7) || q.d >= best) continue;
    const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF;
    best = q.d; at = [w.a[0] + w.dx * t - w.dz * sg * off, w.a[1] + w.dz * t + w.dx * sg * off];
  }
  const p = at as XZ | null;
  if (!p || R.items.some((i) => dist(xz(i), p) < 1.7 && (i.y > 0.5 || i.h > 1.4))) return;
  const hang = art(c, 3) ?? clock(c);
  if (R.hang(hang, { must: true, clear: 0, gap: 0.2, y: 1.4, score: (q) => (dist(q, p) < 1.5 ? dist(q, p) : Infinity) })) return;
  R.marks.splice(k, 1);
}

export function lobby(c: Ctx): Dress | null {
  const { R, S, trade } = c, a = R.r.area, raw = String(R.r.src.kind).toLowerCase(), kit = c.who.kit, line = c.who.line;
  const waiting = (/waiting/.test(raw + c.about) && line !== 'bank') || (trade === 'clinic' && line !== 'counsel') || line === 'auto';
  const soft = waiting && (line === 'counsel' || line === 'beauty' || line === 'furnish' || line === 'jewels');
  R.clad = accentWall(R.r)?.w;
  const homely = trade === 'homes' || trade === 'hotel' || trade === 'faith';
  const narrow = Math.min(rw(R.r.inner), rd(R.r.inner)) < 3.2;
  const dress: Dress = kit.lobby ? DRESS[kit.lobby] : trade === 'clinic' ? DRESS.clinic : trade === 'works' ? DRESS.works : c.old ? (trade === 'homes' || trade === 'faith' ? DRESS.parlour : DRESS.lincolnHall)
    : trade === 'homes' || trade === 'hotel' ? DRESS.dean : trade === 'faith' ? DRESS.newman : trade === 'civic' || trade === 'sport' || trade === 'shop' ? DRESS.terminal : DRESS.wassajaHall;
  const bench = S.get('bench', 'acad_bench_corridor'), wait = S.get('bench', 'com_waiting_chairs', 'acad_bench_corridor');
  const mail = S.get('mailboxes', 'util_mailboxes'), notice = S.get('board', 'acad_bulletin_board');
  const residential = (trade === 'homes' && !c.house) || trade === 'dorm';

  if (a < 14 || narrow) {
    let got = 0;
    const add = (x: unknown) => { if (x) got++; };
    if (residential) add(R.hang(mail, { must: true, front: 0.8, k: a < 8 ? 0.75 : 1, score: away(R, 0.3) }));
    if (kit.hall && a > 9 && !residential) add(kitWall(c, kit.hall, 1, { front: 0.6 }));
    if (waiting) add(R.one(wait, { must: true, front: 0.7 }));
    else if (homely && c.house) add(sideboard(c, { must: true }));
    else add(R.one(bench, { must: true, front: 0.7, score: (p, _f, s, t) => centre(s, t) * 0.3 }));
    for (let i = 1; i < Math.min(4, a / 18); i++) add(R.one(i % 2 ? bench : wait, { front: 0.7, gap: 1.5 }));
    if (!got) add(R.one(suite(c, homely).arm, { must: true, front: 0.5 }));
    if (!chart(c, 0, null, 0.85)) add(R.hang(c.house && a < 12 ? S.get('mirror', 'home_wall_mirror') : notice, { must: true, k: 0.8, gap: 0.6, clear: 0 }));
    pictures(c, a > 20 ? 2 : 1);
    if (a > 8) inCorner(c, plant(c));
    return got ? dress : null;
  }

  const u = suite(c, homely);
  const front = trade === 'shop' || trade === 'works' || line === 'fire';
  const wantsDesk = /reception|front|check|welcome|desk|counter|service|security|info|host/.test(c.about) || (front ? !!kit.counter && a > (kit.counter === 'local_host_stand' ? 14 : 24) && line !== 'grocery' : waiting ? a > 18 : ['business', 'hotel', 'dorm', 'civic', 'sport'].includes(trade) ? a > 28 : trade === 'homes' ? a > 45 : a > 90);
  const D = wantsDesk ? frontDesk(c, true) : null;
  const spread = (p: XZ) => -Math.min(R.open(p), 4) * 1.2 + R.light(p) * 0.15 - Math.min(dist(p, R.entry), 5) * 0.3;
  let groups = 0;
  const seat = (put: Put | null) => { if (put) { groups++; if (groups === 1 || R.rand() < 0.4) R.sit(put.items.find((i) => i.seat && i.kind !== 'custom')); } return put; };

  const told = waiting && a < 24 ? 0 : kitWall(c, kit.hall, waiting && a < 60 ? 1 : a > 50 ? 3 : a > 24 ? 2 : 1, { gap: 0.4, front: 0.9, score: (p, _f, s) => Math.abs(dist(p, R.entry) - 5) * 0.3 + (s && s.w === R.door?.wall ? 2 : 0) });
  const isle: Where = { must: true, gap: 0.85, wall: 0.75, score: (p) => -Math.min(R.open(p), 5) + dist(p, R.mid) * 0.2 };

  if (waiting) {
    const n = clamp(Math.round(a / 8), 2, 10);
    for (let i = 0; i < n && R.cover < 0.22; i++) {
      const w: Where = { must: i < 4, gap: 0.35, front: 0.9, score: (p) => (D ? Math.abs(dist(p, D.p) - 5) * 0.4 : 0) - Math.min(R.open(p), 2) };
      const two = () => R.lean(group([bit(u.arm, -0.6), bit(u.arm, 0.6), bit(S.get('custom', 'home_end_table_glass'), 0, 0, 0, { opt: true, s: 1.4 })]), { ...w, front: 0.6 });
      const put = soft ? (i === 0 ? R.lean(lounge(c, NOOKS[c.v % 3], u), w) ?? R.lean(group([bit(S.get('sofa', 'home_loveseat'))]), { ...w, front: 0.6 }) : null) ?? two() : i % 3 === 2 ? R.lean(pair(c, u, true), w) : R.lean(group([bit(wait), bit(S.get('custom', 'home_end_table_glass'), 1.3, 0, 0, { opt: true })]), w);
      if (!seat(put ?? R.one(u.arm, w))) { seat(R.stand(group([bit(wait)]), { must: true, gap: 0.7, wall: 0.2, score: spread })); break; }
    }
    if (a > 40) kitIsle(c, kit.isle, 0, isle);
    const back2back = soft ? pair(c, u) : group([bit(wait, 0, 0.32, 0), bit(wait, 0, -0.32, 180)]);
    for (let i = 0; i < 5 && a > 30 && R.cover < 0.2; i++) if (!seat((i % 2 ? R.stand(pair(c, u), isle) : null) ?? R.stand(back2back, isle) ?? R.stand(group([bit(wait)]), { ...isle, gap: 0.7, wall: 0.6 }))) break;
    if (a > 30 && line === 'care' && !/oncol|cancer|cardio/.test(c.about)) R.one(S.get('bookshelf', 'util_toy_shelf'), { front: 0.6 });
    R.hang(S.get('wall_tv', 'home_tv_wall'), { y: 1.5, clear: 0 });
  } else if (front) {
    const soft = ['clothes', 'jewels', 'furnish', 'beauty', 'coffee', 'food', 'bar', 'flowers'].includes(line);
    const seatHere = soft ? (line === 'food' || line === 'bar' ? S.get('bench', 'hd_var_com_bench_dining_a', 'acad_bench_corridor') : u.arm) : trade === 'works' ? wait : bench;
    seat(soft && line !== 'food' && line !== 'bar' && a > 22 ? R.lean(pair(c, u, true), { must: true, front: 0.7, gap: 0.5, score: spread }) ?? R.one(seatHere, { must: true, front: 0.7 }) : R.one(seatHere, { must: true, front: 0.8, gap: 0.5, score: spread })) ?? seat(R.stand(group([bit(seatHere)]), { must: true, gap: 0.5, wall: 0.2 }));
    const n = clamp(Math.round(a / 16), 1, 8);
    for (let i = 0; i < n && (i === 0 || R.cover < 0.24); i++) {
      const put = (i % 3 === 2 ? R.stand(soft ? pair(c, u) : group([bit(bench, 0, 0.25, 0), bit(bench, 0, -0.25, 180)]), isle) : null) ?? kitIsle(c, kit.isle, i, isle) ?? kitIsle(c, kit.isle, i + 1, isle)
        ?? kitIsle(c, kit.isle, i, snug(isle)) ?? kitIsle(c, kit.isle, i + 1, snug(isle)) ?? R.stand(group([bit(bench, 0, 0.25, 0), bit(bench, 0, -0.25, 180)]), snug(isle));
      if (!put) break;
      groups++;
      if (i === 2) R.sit(put.items.find((q) => q.seat && q.kind !== 'custom'));
    }
    if (a > 45) seat(R.one(seatHere, { front: 0.8, gap: 0.8, score: spread }));
    if (line === 'grocery' && a > 40) R.one(S.get('custom', 'com_vending_machine'), { front: 1.0, gap: 0.3 });
    if (trade === 'works' && a > 40) R.one(S.get('custom', 'acad_recycling_station'), { front: 0.7, gap: 0.4 });
    groups += told;
  } else {
    if (a > 36) for (let i = 0; i < (a > 120 ? 2 : 1); i++) if (kitIsle(c, kit.isle, i, isle)) groups++;
    const n = clamp(Math.round(a / 26), 1, 8), campus = trade === 'campus' || trade === 'lab' || trade === 'dorm';
    const t = S.get('table', 'hd_var_acad_table_group_study_b', 'acad_table_group_study'), ch = S.get('chair', campus ? 'hd_var_acad_chair_student_a' : 'uiuc_intermezzo_chair', 'acad_chair_student');
    for (let i = 0; i < n && (i === 0 || R.cover < 0.18); i++) {
      const kind = i % 3, w: Where = { must: i < 3, gap: 0.9, front: 0.7, score: spread };
      const v = u;
      let put: Put | null;
      if (kind === 1 && (campus || trade === 'hotel' || trade === 'faith' || a > 100)) {
        put = campus ? R.stand(cluster(c, i, t, ch, study(c, i), true), { ...w, wall: 1.0 }) : R.stand(bistro(c, S.get('cafe_table', 'home_dining_table_round'), ch, 4, clutter(S, 'cafe_latte')), { ...w, wall: 1.0 });
      } else if (kind > 0) put = R.lean(pair(c, v), w) ?? R.stand(pair(c, v), w);
      else {
        const g = lounge(c, LOUNGES[(c.v + i) % LOUNGES.length], v, ['arm']);
        put = (i % 2 || (i === 0 && a > 60) ? R.stand(g, { ...w, wall: 1.0, score: isle.score }) : null) ?? R.lean(g, w) ?? R.stand(g, { ...w, wall: 0.8 });
        R.over(art(c, i + 1), put, 1.25, 0, 1.2);
      }
      put ??= R.lean(lounge(c, NOOKS[(c.v + i) % 3], v), { ...w, gap: 0.6 }) ?? R.lean(pair(c, v, true), { ...w, gap: 0.5 });
      if (!seat(put)) { if (i > 0) break; seat(R.stand(pair(c, v, true), { must: true, gap: 0.5, wall: 0.3, score: spread }) ?? R.one(bench, { must: true, front: 0.8 }) ?? R.stand(group([bit(bench)]), { must: true, gap: 0.5, wall: 0.2 })); }
      if (put && !c.focus) c.focus = put.side;
    }
    for (let i = 0; i < 5 && a > 36 && R.cover < 0.18; i++) {
      const small = bistro(c, S.get('cafe_table', 'home_dining_table_round'), ch, 4, clutter(S, 'cafe_latte'));
      if (!seat((i % 2 ? R.stand(pair(c, u), isle) : null) ?? R.stand(small, isle) ?? R.stand(group([bit(bench, 0, 0.25, 0), bit(bench, 0, -0.25, 180)]), { ...isle, gap: 0.7, wall: 0.6 }))) break;
    }
    if (residential) {
      R.hang(mail, { must: true, front: 1.0, score: (p) => Math.abs(dist(p, R.entry) - 4) });
      if (a > 60) R.one(S.get('custom', 'util_parcel_pickup'), { front: 1.0 });
    }
    if ((trade === 'hotel' || trade === 'homes' || trade === 'business' || trade === 'faith') && a > 40) R.one(S.get('cabinet', 'com_coffee_bar'), { front: 1.0, gap: 0.4 });
    if (trade === 'hotel' && a > 70) {
      const fire = S.get('fireplace', 'home_fireplace');
      if (fire) R.over(art(c, 3), R.lean(group([bit(fire), bit(u.arm, -1.3, 1.6, -110, { opt: true }), bit(u.arm, 1.3, 1.6, 110, { opt: true })]), { front: 1.5, tall: 2.4, score: spread }), 1.4);
    }
    if (!kit.hall && trade === 'campus' && a > 40) R.one(S.get('display_case', 'acad_vitrine_museum', 'acad_trophy_case'), { front: 1.0, gap: 0.4 });
    if (campus || trade === 'civic' || trade === 'sport') {
      R.one(bench, { front: 0.8, gap: 0.6 });
      if (a > 50) R.one(S.get('custom', 'acad_recycling_station'), { front: 0.7 });
      if (a > 40 && !kit.charts) R.hang(S.get('wall_tv', 'hd_var_acad_wall_display_a', 'acad_wall_display'), { y: 1.2 });
    }
    if (homely && a > 25) sideboard(c, { gap: 0.5 });
  }
  if (!groups && !D && !told) return null;
  if (!R.marks.some((m) => m.sign) && a > 20 && (kit.ink !== undefined || trade === 'business')) nameSign(c, null, 1.9);
  oneSign(c);
  chart(c, 0, null, a > 60 ? 1.3 : 1.1);
  if (a > 30) chart(c, 1, null, a > 60 ? 1.3 : 1.1);
  if ((!homely || waiting || trade === 'faith') && (!kit.charts || trade === 'campus' || trade === 'faith')) R.hang(notice, { k: 0.9, score: near(R.entry, 0.4), clear: 0 });
  R.hang(clock(c), { y: 2.3, clear: 0, gap: 0.4 });
  pictures(c, clamp(Math.round(a / 30), 1, 4), 2, a > 60 ? 1.3 : 1);
  for (let i = 0; i < (kit.set === 'plain' ? 0 : clamp(Math.round(a / 40), 1, 3)); i++) inCorner(c, plant(c), i ? rCenter(R.taken[(i * 5) % R.taken.length]) : undefined);
  if (!homely) R.one(bin(c), { front: 0.2, score: near(R.entry) });
  return dress;
}
