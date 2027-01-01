import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import { clearAt } from '../looks/site.ts';
import type { Template } from './tpl-f-kinds.ts';
import { lecture } from './tpl-f-lecture.ts';
import { editing, ensemble, practice, radio, recording, tutor, tvStudio } from './tpl-f-music.ts';
import { gallery, museum } from './tpl-f-gallery.ts';
import { ART, foot, type Made, type Piece, type Room } from './tpl-f-kit.ts';
import { children, columbarium, mosque, quiet, sanctuary, seating, synagogue } from './tpl-f-worship.ts';
import { SHAPES, shapeOf, type Shape, type Spread } from './tpl-f-shapes.ts';

const has = (R: Room, re: RegExp) => Array.isArray(R.r.src.furnishings) && R.r.src.furnishings.some((q) => re.test(q?.item ?? ''));
const words = (R: Room) => `${R.r.src.name ?? ''} ${R.r.src.use ?? ''} ${R.f.L.name ?? ''} ${R.f.b.name ?? ''}`.toLowerCase();

type Kit = (Spread | Piece)[];
const PAINT: Kit = ['paint', 'sketch', 'paint', 'paint', 'craft'];
const DESK: Kit = ['proofs', 'model', 'laptop', 'proofs', 'paint'];
function dress(R: Room, t: Made | null, set: Kit = PAINT) {
  if (!t) return;
  const k = set[(R.seed + R.items.indexOf(t) + R.deco.length) % set.length];
  if (SPREADS.has(k)) { R.spread(t, k as Spread); return; }
  R.on(t, k as Piece, -t.w / 4, 0.05, 0.2);
  if (t.w > 1.6) R.on(t, k === 'laptop' ? 'stack' : 'laptop', t.w / 4, -0.05, Math.PI);
}
const SPREADS = new Set<string>(['paint', 'sketch', 'clay', 'model', 'ink', 'cloth', 'papers', 'flowers', 'craft', 'proofs']);

function tables(R: Room, v0: number, o: { table?: Piece; seat?: Piece; most?: number; set?: Kit; sit?: number; easels?: boolean; pots?: boolean } = {}) {
  const table = o.table ?? 'longTable', seat = o.seat ?? 'plyChair';
  let n = 0;
  const lay = (t: Made | null, i: number) => { if (o.pots && i % 2 === 0) R.pots(t); else dress(R, t, o.pots ? ['clay'] : o.set); };
  const cells = R.grid(3.5, 3.1, v0, R.D - 0.7, 0.6), most = o.most ?? 8, every = Math.max(1, cells.length / (most * (o.easels ? 1.5 : 1.2)));
  cells.forEach(([u, v], i) => {
    if (n >= most || Math.floor(i / every) === Math.floor((i - 1) / every)) return;
    if (o.easels && i % 3 === 2) {
      for (const s of [-0.9, 0.9]) easelAt(R, u + s, v - 0.3, u + s * 3, v - 3, 0.25);
      return;
    }
    const t = R.near(table, u, v, 0, -1, 1, 0.6);
    if (!t) return;
    R.seatAround(t, seat, t.w > 2.6 ? 3 : 2, o.sit ?? 0.2);
    lay(t, n++);
  });
  const fill = Math.min(most, Math.floor((R.r.area * Math.max(0, R.D - v0)) / R.D / 16));
  while (n < fill && n > 0) {
    const t = R.anywhere(table, R.n, 0.9);
    if (!t) break;
    R.seatAround(t, seat, 2, o.sit ?? 0.2);
    lay(t, n++);
  }
  if (!n) { const t = R.anywhere(table, R.n, 0.7) ?? R.anywhere('smallTable', R.n, 0.6); R.seatAround(t, seat, 1, 0.5); lay(t, 0); }
  return n;
}
type Store = Piece | Shape;
const store = (R: Room, k: Store, goal?: XZ, front = 0.6) => R.wall(k in SHAPES ? R.shape(k as Shape, { i: R.items.length }) : (k as Piece), { goal, front, gap: 0.12 });
function stores(R: Room, list: Store[]) { for (const k of list) store(R, k); }
function lineWalls(R: Room, list: Store[], per = 14, most = 10) {
  const want = clamp(Math.round(R.r.area / per), 2, most);
  for (let i = 0, miss = 0; i < want && miss < 3; i++) {
    const a = (i / want) * Math.PI * 2 + (R.seed % 7);
    if (!store(R, list[i % list.length], R.P(Math.cos(a) * R.W * 0.5, R.D / 2 + Math.sin(a) * R.D * 0.5), 0.5)) miss++;
  }
}
function pinUp(R: Room, kinds: ('canvas' | 'sketch' | 'print' | 'plan' | 'weave' | 'graphic')[], set: string[] = [], pitch = 1.7, most = 24) {
  R.spots(pitch, most, (i) => {
    if (set.length && i % 4 === 3) {
      const m = R.fresh(set, 1);
      if (m) { R.unshow(m); return { w: m.w, h: m.h, y: m.y, put: (s, t) => { R.fresh(set); R.hangOn(s, t, m); } }; }
    }
    const k = kinds[i % kinds.length], j = (i + (R.seed % 12)) % 12;
    if (k === 'graphic') return { w: 1.3, h: 0.83, put: (s, t) => { for (const q of [0, 1]) R.hangPic(s, t + (q - 0.5) * 0.68, { k, i: (j + q * 3) % 6 }, 0.6, 0.83, Math.max(R.low, 1.2), 0xf0ece2); } };
    if (k === 'plan') return { w: 1.3, h: 0.89, put: (s, t) => R.hangPic(s, t, { k, i: j % 6 }, 1.3, 0.89, undefined, 0xe8e8e4) };
    if (k === 'canvas' || k === 'weave') { const w = [0.9, 1.15, 0.75][i % 3], h = w * (k === 'canvas' ? 1.22 : 1.37); return { w, h, put: (s, t) => R.hangPic(s, t, { k, i: k === 'weave' ? j % 6 : j }, w, h, undefined, k === 'canvas' ? 0xd8d0c0 : 0x6a4a30) }; }
    const n = k === 'print' ? 6 : 3;
    return { w: 1.0, h: 1.2, put: (s, t) => {
      const y = Math.max(R.low, 1.0);
      for (let q = 0; q < 4; q++) R.hangPic(s, t + ((q % 2) - 0.5) * 0.52, { k, i: (j + q) % n }, 0.44, 0.55, y + (q >> 1) * 0.63, 0xf0ece2);
    } };
  });
}
function workstation(R: Room, goal?: XZ, sit = 0.3) {
  const d = R.wall('desk', { goal, front: 0 });
  if (!d) return null;
  R.on(d, 'computer', 0, -0.05);
  const c = R.by(d, 'taskChair', 0, 0.75);
  if (c && R.rand() < sit) R.sit(c);
  return d;
}
function easel(R: Room, big = false) {
  const i = R.items.length + (R.seed % 12), w = big ? 1.05 : [0.75, 0.85, 0.7][i % 3];
  return R.shape('easel', { i }, [w, Math.min(2.15, R.r.h - 0.2), 0.7]);
}
function painter(R: Room, e: Made | null, sit: number) {
  if (!e) return null;
  const c = R.by(e, 'stool', 0.05, 0.9);
  if (c && R.r.area > 60 && R.npcs.length < 2 && R.rand() < sit) R.sit(c);
  R.by(e, R.shape('taboret', { i: R.items.length }), 0.85, 0.4, Math.PI / 2) ?? R.by(e, R.shape('taboret', { i: R.items.length }), -0.85, 0.4, -Math.PI / 2);
  return e;
}
function easelAt(R: Room, u: number, v: number, tu: number, tv: number, sit = 0.2) {
  const l = Math.hypot(tu - u, tv - v) || 1, du = (tu - u) / l, dv = (tv - v) / l;
  return painter(R, R.at(easel(R), u, v, -du, -dv, { gap: 0.25 }), sit);
}
function cloth(R: Room, under: Made | null, w = 2.2, d = 1.8) {
  if (!under) return;
  const fx = -Math.sin(under.yaw), fz = -Math.cos(under.yaw), x = under.x + fx * 0.5, z = under.z + fz * 0.5;
  if (R.inside(foot({ x, z, w, d, yaw: under.yaw }), 0.1)) R.deco.push({ t: 'cloth', x, z, yaw: under.yaw, w, d });
}
function fillFloor(R: Room, per: number, most: number, kinds: ('easel' | 'table' | 'form')[]) {
  const want = clamp(Math.round(R.r.area / per), 1, most);
  for (let i = 0, miss = 0; i < want && miss < 2; i++) {
    const k = kinds[i % kinds.length], a = R.rand() * 1.2 - 0.6 + (i % 2) * Math.PI, n = R.dir(Math.sin(a), Math.cos(a));
    let got: Made | null;
    if (k === 'easel') { got = painter(R, R.anywhere(easel(R), n, R.r.area < 60 ? 0.45 : 0.7, 0.5), 0.25); if (i % 6 === 1) cloth(R, got); }
    else if (k === 'table') { got = R.anywhere('workTable', R.n, 0.8, 0.8) ?? R.anywhere('smallTable', R.n, 0.6, 0.6); if (got) { dress(R, got); R.seatAround(got, 'stool', 1, 0.3); } }
    else got = R.anywhere(R.shape('plinth', { i: i + (R.seed % 5) }, [0.55, 0.9, 0.55]), R.n, 0.8, 0.8);
    if (!got) miss++;
  }
}
const easels = (R: Room) => R.items.filter((i) => shapeOf(i) === 'easel').length;

function painting(R: Room) {
  R.keepWays();
  stores(R, ['sink', 'supplies', 'flatFile']);
  if (Math.min(R.W, R.D) >= 7) {
    const cv = Math.min(R.D * 0.42, 5), t = R.near('roundTable', 0, cv, 0, 1, 1);
    if (t) {
      R.on(t, 'fruit');
      const [u, v] = R.UV([t.x, t.z]);
      for (const [rad, k] of [[2.4, 6], [4.4, 9]]) for (let i = 0; i < k; i++) {
        const g = (i / (k - 1) - 0.5) * 4.6;
        easelAt(R, u + Math.sin(g) * rad, v + Math.cos(g) * rad, u, v);
      }
      R.near('bust', u + 0.9, v - 0.3, 0, 1, 0.5);
    }
  } else {
    if (R.W > R.D) R.face([R.n[1], -R.n[0]]);
    for (let v = 1.6, i = 0; v < R.D - 1.2; v += 3.4, i++) {
      const s = i % 2 ? 1 : -1;
      if (i % 3 === 2) { const t = R.near('workTable', s * R.W * 0.15, v, 0, 1, 1, 0.6); dress(R, t); R.seatAround(t, 'stool', 2, 0.25); continue; }
      cloth(R, easelAt(R, s * R.W * 0.2, v, s * R.W, v - 0.6, 0.3));
      easelAt(R, -s * R.W * 0.15, v + 0.8, -s * R.W, v + 0.4, 0.2);
    }
  }
  lineWalls(R, ['lean', 'stack', 'supplies', 'rolls', 'lean', 'workbench', 'dryer', 'supplies'], 12, 10);
  fillFloor(R, 16, 10, ['table', 'easel', 'easel', 'table']);
  if (!easels(R)) R.anywhere(easel(R), R.n, 0.2, 0.3);
  pinUp(R, ['canvas', 'sketch', 'canvas', 'print'], ART.studio);
}

function artClass(R: Room, craft = false) {
  if (R.W < 8.5 && R.D > R.W * 1.4) R.face([R.n[1], -R.n[0]]);
  R.keepWays();
  const florist = craft && /flower|florist/.test(words(R)), set: Kit = florist ? ['flowers'] : craft ? ['craft', 'cloth', 'paint', 'flowers'] : PAINT;
  if (craft) R.hang('bulletin', R.P(0, 0), 0.95); else R.picNear({ k: 'lesson' }, 3, 1, R.P(0, 0), 1.05, 0xa0a4a8);
  const front = R.near('workTable', 0, 1.5, 0, 1, 1);
  dress(R, front, florist ? ['flowers'] : ['paint']);
  stores(R, florist ? ['sink', 'growBench', 'plant'] : ['sink', 'supplies', 'cubbies']);
  tables(R, 2.6, { set, most: clamp(Math.round(R.r.area / 16), 4, 10), easels: !florist });
  lineWalls(R, florist ? ['plant', 'supplies', 'plant'] : ['dryer', 'supplies', 'flatFile', 'lean', 'rolls', 'cubbies'], 18, 8);
  if (!florist && !easels(R)) painter(R, R.anywhere(easel(R), R.dir(0.4, 1), 0.4, 0.5), 0.5);
  pinUp(R, florist ? ['sketch'] : ['canvas', 'print', 'sketch'], florist ? ART.nature : ART.studio, 1.8);
}

function privateStudio(R: Room) {
  R.keepWays();
  const tight = R.r.area < 16;
  const cw = clamp(R.W * 0.35, 1.1, 1.7), ch = Math.min(cw * 1.22, R.r.h - 1.1);
  R.picNear({ k: 'canvas', i: R.seed % 12 }, ch / 1.22, ch, R.P(0, 0), 0.8, 0xd8d0c0);
  if (tight) painter(R, R.near(easel(R), 0, R.D * 0.4, 0.2, 1, 1, 0.1) ?? R.anywhere(easel(R), R.n, 0.1, 0.2), 0);
  const t = R.wall(tight ? 'smallTable' : 'workTable', { goal: R.P(R.W / 2, R.D / 2), front: 0 }) ?? R.wall('smallTable', { front: 0, gap: 0.05 }) ?? R.wall('homeDesk', { front: 0, gap: 0.05 });
  if (t) { R.by(t, 'stool', 0, t.d / 2 + 0.25); R.spread(t, 'paint'); }
  const e = tight && easels(R) ? null : R.near(easel(R, true), -0.4, Math.min(2, R.D * 0.4), 0.2, 1, 1.5, 0.15) ?? R.anywhere(easel(R), R.n, 0.15, 0.3) ?? R.wall(easel(R), { front: 0.4, gap: 0.05 });
  painter(R, e, 0); cloth(R, e);
  if (!tight) painter(R, R.near(easel(R), 1.2, R.D * 0.62, -0.6, 0.8, 1.5, 0.3) ?? R.anywhere(easel(R), R.dir(-1, 0.3), 0.3, 0.4), 0);
  store(R, 'supplies', R.P(-R.W / 2, R.D * 0.6), 0.5) ?? store(R, 'rolls');
  pinUp(R, ['canvas', 'sketch'], ART.studio, 3.2, 4);
  store(R, 'lean', R.P(R.W / 2, 0.5), 0.3);
  if (!tight) {
    if (R.r.area > 26) store(R, 'stack', R.P(-R.W / 2, 1));
    lineWalls(R, ['lean', 'rolls', has(R, /sink/) ? 'sink' : 'supplies', 'lean', 'flatFile'], 9, 6);
    if (R.r.area > 28) fillFloor(R, 16, 3, ['easel', 'table']);
  }
  pinUp(R, ['canvas', 'sketch', 'canvas', 'print'], ART.studio, 1.5, 14);
}

function sculpture(R: Room) {
  R.keepWays();
  stores(R, ['workbench', 'tools', 'lumber', 'supplies']);
  if (has(R, /fume_hood/)) R.wall('hood');
  let n = 0;
  for (const [u, v] of R.grid(3.2, 3.1, 1.3, R.D - 1.1, 1.1)) {
    if (n > 9) break;
    if (n % 3 === 1) { if (R.near(R.shape('plinth', { i: n + (R.seed % 5) }, [0.6, 0.85, 0.6]), u, v, 0.5, 1, 0.5, 0.7)) n++; continue; }
    if (n % 3 === 2) { const t = R.near('trestle', u, v, 0, 1, 0.5, 0.7); if (t) { R.spread(t, 'clay'); n++; } continue; }
    const t = R.near('workTable', u, v, 0, -1, 0.5, 0.7);
    if (!t) continue;
    n++;
    R.spread(t, n % 2 ? 'clay' : 'model');
    R.seatAround(t, 'stool', 1, 0.4);
  }
  lineWalls(R, ['workbench', 'lumber', 'supplies', 'cabinet', 'rolls'], 14, 6);
  fillFloor(R, 18, 4, ['table', 'form']);
  pinUp(R, ['sketch', 'canvas', 'plan'], [], 2);
}

function ceramics(R: Room) {
  R.keepWays();
  stores(R, [R.r.area > 50 ? 'steelSink' : 'sink', 'kiln']);
  if (R.r.area > 70) store(R, 'kiln');
  for (let i = 0; i < clamp(Math.round(R.r.area / 25), 1, 4); i++) R.wall(R.shape('supplies', { s: 'ancient', i }));
  let wheels = 0;
  const want = clamp(Math.round(R.r.area / 14), 2, 8);
  for (let v = 1.8; v < R.D - 1.5 && wheels < want; v += 1.5) for (const s of R.W > 10 ? [-1, 1] : [-1]) {
    if (wheels < want && R.at(R.shape('wheel'), s * (R.W / 2 - 1.5), v, -s, 0, { gap: 0.3 })) wheels++;
  }
  const show = R.wall('smallTable', { goal: R.P(R.W / 2, 1) });
  R.pots(show);
  tables(R, 1.2, { table: R.W < 8 ? 'workTable' : 'longTable', most: 5, pots: true, sit: 0.3 });
  lineWalls(R, ['workbench', 'cabinet'], 40, 2);
  pinUp(R, ['sketch', 'canvas'], [], 3, 5);
}

function architecture(R: Room) {
  stores(R, ['flatFile', 'rolls', 'books', 'copier', 'flatFile']);
  const crit = R.near('bigTable', 0, 2, 0, -1, 1, 0.6) ?? R.near('workTable', 0, 1.8, 0, -1, 1, 0.5);
  R.spread(crit, 'model');
  let n = 0;
  for (const [u, v] of R.grid(3.3, 2.6, crit ? 3.8 : 1, R.D - 0.9, 0.8)) for (const s of [-0.6, 0.6]) {
    if (n >= 22) break;
    const d = R.at('drafting', u + s, v, 0, 1, { gap: 0.05 });
    if (!d) continue;
    n++;
    const c = R.by(d, 'plyChair', 0, 0.7);
    if (c && R.rand() < 0.18) R.sit(c);
  }
  if (n < 2) tables(R, 1, { table: 'workTable', most: 3, set: ['model', 'laptop', 'sketch'] });
  lineWalls(R, ['rolls', 'flatFile', 'cubbies'], 40, 4);
  pinUp(R, ['plan', 'plan', 'sketch'], ['academic_colonnade'], 1.8);
}

function design(R: Room) {
  const keep = /conservation/.test(words(R));
  if (keep) { stores(R, ['flatFile', 'flatFile', 'flatFile', 'sink', 'books']); tables(R, 1.2, { table: 'longTable', set: ['papers', 'sketch', 'stack'], most: 8 }); return; }
  R.keepWays();
  const t = R.r.src.tenant ? R.f.tenant(R.r.src.tenant) : undefined, w = `${words(R)} ${t?.name ?? ''} ${t?.subcategory ?? ''}`.toLowerCase();
  if (/printing|print shop|printers|copy/.test(w)) {
    stores(R, ['plotter', 'cutter', 'reams', 'dryer']);
    R.near(R.shape('press'), 0, 2.2, 0, 1, 1.5, 0.7) ?? store(R, 'press');
    if (R.r.area > 90) R.anywhere(R.shape('press', { i: 2 }), R.n, 1);
    workstation(R, R.P(R.W / 2, R.D), 0.5);
    tables(R, 4, { table: 'workTable', seat: 'stool', set: ['proofs', 'ink', 'proofs'], most: 4, sit: 0.1 });
    lineWalls(R, ['reams', 'plotter', 'rolls', 'flatFile', 'supplies'], 14, 6);
    pinUp(R, ['graphic', 'graphic', 'print'], [], 1.8);
    return;
  }
  if (/industrial/.test(w)) {
    stores(R, ['flatFile', 'workbench', 'tools', 'supplies']);
    const f = R.items.find((i) => i.src === 'util_flat_file');
    if (f) R.on(f, 'printer3d');
    tables(R, 1.4, { table: 'workTable', seat: 'stool', set: ['model', 'laptop', 'sketch', 'model'], most: 8 });
    lineWalls(R, ['workbench', 'rolls', 'supplies', 'lumber'], 25, 5);
    pinUp(R, ['sketch', 'plan', 'graphic'], [], 1.8);
    return;
  }
  R.picNear({ k: 'lesson' }, 2.7, 0.9, R.P(0, 0), 1.1, 0xa0a4a8);
  stores(R, ['plotter', 'supplies', 'flatFile']);
  if (R.r.area > 45) workstation(R, R.P(R.W / 2, R.D * 0.7), 0.4);
  if (R.r.area > 60) workstation(R, R.P(R.W / 2, R.D * 0.5), 0.3);
  let n = 0;
  for (const [u, v] of R.grid(3.4, 3.0, 1.2, R.D - 0.8, 0.9)) {
    if (n >= 10) break;
    if (n % 3 === 1) {
      let any = false;
      for (const s of [-0.65, 0.65]) {
        const d = R.at('drafting', u + s, v, 0, 1, { gap: 0.05 });
        if (d) { any = true; R.by(d, 'stool', 0, 0.7); }
      }
      if (any) { n++; continue; }
    }
    const tb = R.near(R.r.area > 80 ? 'longTable' : 'workTable', u, v, 0, -1, 0.5, 0.6);
    if (!tb) continue;
    n++;
    R.seatAround(tb, 'stool', 2, 0.15);
    dress(R, tb, DESK);
  }
  if (!n) tables(R, 1, { table: 'workTable', seat: 'stool', most: 2, set: DESK });
  if (R.r.area <= 45) workstation(R, R.P(R.W / 2, R.D * 0.7), 0);
  painter(R, R.anywhere(easel(R), R.dir(0.5, 1), 0.5, 0.6), 0);
  lineWalls(R, ['rolls', 'dryer', 'lean', 'supplies', 'cubbies'], 16, 7);
  pinUp(R, ['graphic', 'sketch', 'graphic', 'canvas'], [], 1.7);
}

function printShop(R: Room) {
  stores(R, ['steelSink', 'flatFile', 'dryer', 'supplies', 'workbench', 'dryer', 'rolls']);
  if (has(R, /fume_hood/)) R.wall('hood');
  tables(R, 1.3, { table: 'workTable', set: ['ink'], most: 8 });
  pinUp(R, ['print'], ['home_cranes', 'cafe_berries', 'academic_ink_mountains'], 1.7);
}

function textile(R: Room) {
  stores(R, ['garments', 'cubbies', 'garments', 'cubbies']);
  for (let i = 0; i < 3; i++) R.near('form', (i - 1) * 1.5, 1.3, 0, 1, 0.5, 0.3);
  tables(R, 2.6, { set: ['cloth', 'sketch', 'cloth'], most: 8 });
  pinUp(R, ['weave', 'sketch'], [], 2);
}

function sweep(R: Room): { u: number; w: number; d: number } | null {
  const first = R.n, tries: XZ[] = [first, [first[1], -first[0]], [-first[1], first[0]], [-first[0], -first[1]]];
  for (const wide of [4.2, 3.2, 2.4]) for (const n of tries) {
    R.face(n);
    const w = Math.min(wide, R.W - 1.6), d = clamp(R.D * 0.3, 1.4, 2.6), s = R.front;
    if (!s || w < 2.2 || R.D < d + 3) continue;
    for (const u of [0, -0.8, 0.8, -1.6, 1.6, -2.4, 2.4, -3.2, 3.2]) {
      if (Math.abs(u) + w / 2 > R.W / 2 - 0.2) continue;
      if (clearAt(s.w, R.along(s, R.P(u, 0)), w / 2 + 0.1) && R.free(R.box(u - w / 2, 0.1, u + w / 2, d), 0, 0)) return { u, w, d };
    }
  }
  R.face(first);
  return null;
}

function photo(R: Room) {
  const h = Math.min(R.r.h - 0.3, 3.2), spot = sweep(R), d = spot?.d ?? 2;
  if (spot && R.front) {
    const { u, w } = spot, s = R.front, t = R.along(s, R.P(u, 0));
    R.mark(s, t, w / 2, 0, h);
    R.deco.push({ t: 'backdrop', u, w, h, d, c: has(R, /green_screen/) ? 0x3c9a50 : R.pick([0xe8e6e0, 0xc9c4bb, 0x9fa8ad, 0xd8c8b4]) });
    R.at('stool', u, d * 0.55, 0, 1);
    for (const sg of [-1, 1]) R.near(R.shape('softbox'), u + sg * (w / 2 + 0.1), d + 0.4, -sg, -0.5, 0.5);
    R.near('camera', u, Math.min(d + 2, R.D - 1), 0, -1, 1);
    R.hold(R.box(u - 1, 0.1, u + 1, d + 1.5));
  } else { R.near('camera', 0, R.D / 2, 0, -1, 2); R.near('stool', 0, 1.2, 0, 1, 1); }
  workstation(R, R.P(R.W / 2, R.D - 1)); workstation(R, R.P(-R.W / 2, R.D - 1));
  stores(R, ['flatFile', 'roadcase', 'rack', 'roadcase']);
  if (R.r.area > 40) R.wall('sofa', { goal: R.P(0, R.D) });
  if (R.D > 11 || (!spot && R.r.area > 60)) tables(R, spot ? d + 4 : R.D / 2 + 1, { table: 'workTable', set: ['laptop', 'sketch'], most: 3 });
  R.line(() => R.fresh(ART.photo, 1.1), 2.4, 6, undefined, (s) => s !== R.front);
}

function darkroom(R: Room) {
  stores(R, ['steelSink', 'steelSink', 'flatFile', 'cabinet']);
  for (let i = 0; i < 4; i++) { const t = R.wall('steelTable'); R.on(t, 'jars', -0.3); }
  store(R, 'dryer');
  tables(R, 1.5, { table: 'workTable', set: ['jars', 'papers'], most: 2 });
  R.line(() => R.fresh(ART.photo, 0.8), 2.4, 5);
}

export function compose(R: Room, t: Template) {
  switch (t) {
    case 'church': case 'chapel': return sanctuary(R);
    case 'children': return children(R);
    case 'quiet': return quiet(R);
    case 'mosque': return mosque(R);
    case 'synagogue': return synagogue(R);
    case 'seating': return seating(R);
    case 'columbarium': return columbarium(R);
    case 'oldmasters': return gallery(R, ART.old, 'old');
    case 'contemporary': return gallery(R, R.seed % 3 ? ART.modern : [...ART.modern, ...ART.old], 'new');
    case 'photos': return gallery(R, ART.photo, 'photo');
    case 'museum': case 'history': case 'sports': case 'nature': case 'study': case 'science': case 'instruments': case 'archive': case 'service': case 'salvage': return museum(R, t);
    case 'painting': return painting(R);
    case 'classroom': return artClass(R);
    case 'craft': return artClass(R, true);
    case 'private': return privateStudio(R);
    case 'sculpture': return sculpture(R);
    case 'ceramics': return ceramics(R);
    case 'architecture': return architecture(R);
    case 'design': return design(R);
    case 'print': return printShop(R);
    case 'textile': return textile(R);
    case 'photo': return photo(R);
    case 'darkroom': return darkroom(R);
    case 'lecture': return lecture(R);
    case 'practice': return practice(R);
    case 'tutor': return tutor(R);
    case 'band': return ensemble(R, false);
    case 'choir': return ensemble(R, true);
    case 'radio': return radio(R);
    case 'recording': return recording(R);
    case 'editing': return editing(R);
    case 'tv': return tvStudio(R);
    default: { const never: never = t; return never; }
  }
}
