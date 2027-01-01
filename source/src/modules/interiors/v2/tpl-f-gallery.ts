import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import { clearAt, type Side } from '../looks/site.ts';
import type { Picture, Subject } from './tpl-f-art.ts';
import { ART, type Made, type Piece, type Room } from './tpl-f-kit.ts';
import { shapeOf, type Shape } from './tpl-f-shapes.ts';

const has = (R: Room, re: RegExp) => Array.isArray(R.r.src.furnishings) && R.r.src.furnishings.some((q) => re.test(q?.item ?? ''));
const words = (R: Room) => `${R.r.src.name ?? ''} ${R.r.src.use ?? ''} ${R.f.L.name ?? ''} ${R.f.b.name ?? ''}`.toLowerCase();

function title(R: Room, dark: boolean) {
  const name = (R.r.src.name ?? '').replace(/\s+/g, ' ').trim();
  if (!name || name.length > 30 || /^(exhibit|gallery)/i.test(name)) return;
  let best: [Side, number, number] | null = null;
  for (const s of R.sides) for (let t = 1.6; t < s.len - 1.6; t += 0.5) {
    const p = s.at(t), k = Math.abs(Math.hypot(p[0] - R.entry[0], p[1] - R.entry[1]) - 4);
    if ((!best || k < best[2]) && R.bare(s, t, 1.3, 1.4, 2.1)) best = [s, t, k];
  }
  if (!best) return;
  R.mark(best[0], best[1], 1.3, 1.4, 2.1);
  R.deco.push({ t: 'title', p: best[0].at(best[1]), n: best[0].n, y: 1.6, text: name, dark });
}

type Spot = (it: Made | Piece | null, turn?: boolean) => Made | null;
type Exhibit = (at: Spot, i: number) => Made | null;

function deal(R: Room, list: Exhibit[], per: number, most: number, gap = 0.8) {
  const sp = clamp(Math.sqrt(per), 3, 6.5), want = clamp(Math.round(R.r.area / per), 1, most);
  let n = 0, k = 0;
  const next = (at: Spot) => {
    for (let tries = 0; tries < Math.min(4, list.length); tries++) {
      const got = list[k++ % list.length](at, n);
      if (got) { n++; return true; }
    }
    return false;
  };
  for (const [u, v] of R.grid(sp, sp, 1.1, R.D - 1.1, 1.1)) {
    if (n >= want) break;
    next((it, turn) => R.near(it, u, v, turn ? 1 : 0, turn ? 0 : 1, 1, gap));
  }
  for (let miss = 0; n < want && miss < 2;) if (!next((it, turn) => R.anywhere(it, turn ? R.dir(1, 0) : R.n, gap + 0.4))) miss++;
  return n;
}

const one = (p: Piece): Exhibit => (at, i) => at(p, i % 2 === 1);
const made = (R: Room, s: Shape, subj?: Subject, most = 99): Exhibit => (at, i) => (R.items.filter((q) => shapeOf(q) === s).length < most ? at(R.shape(s, { s: subj, i: i + (R.seed % 6) })) : null);
const bench = (R: Room, p: Piece = 'slatBench'): Exhibit => (at) => {
  if (R.items.filter((i) => i.kind === 'bench').length >= Math.max(1, Math.floor(R.r.area / 60))) return null;
  const b = at(p);
  if (b && R.r.area > 150 && !R.npcs.length) R.sit(b);
  return b;
};
const onDeck = (R: Room, p: Piece | (() => Made), size: [number, number, number] = [2.2, 0.15, 1.6]): Exhibit => {
  let used = false;
  return (at) => {
    const d = used ? null : at(R.shape('deck', {}, size));
    if (d) { used = true; R.onDeck(d, typeof p === 'string' ? p : p()); }
    return d;
  };
};

function hangings(R: Room, set: string[], more: string[], scale: number, pitch: number, spare: (i: number) => [Picture, number, number]) {
  R.spots(pitch, 44, (i) => {
    const m = R.fresh(set, scale * [1, 0.85, 1.15][i % 3], more);
    const label = (s: Side, t: number, w: number) => { if (clearAt(s.w, t + w / 2 + 0.25, 0.1, 1.2, 1.5)) R.deco.push({ t: 'label', p: s.at(t + w / 2 + 0.25), n: s.n, y: 1.3 }); };
    if (m) {
      R.unshow(m);
      return { w: m.w, h: m.h, y: m.y, put: (s, t) => { R.fresh(set, 1, more); R.hangOn(s, t, m); label(s, t, m.w); } };
    }
    const [pic, w, h] = spare(i);
    return { w, h, put: (s, t) => { R.hangPic(s, t, pic, w, h); label(s, t, w); } };
  });
}

export function gallery(R: Room, set: string[], kind: 'old' | 'new' | 'photo') {
  R.face(R.bestFront(0));
  title(R, kind === 'old');
  if (has(R, /fireplace/)) R.wall('fireplace', { goal: R.P(0, 0) });
  const plinth: Exhibit = (at, i) => at(R.shape('plinth', { i: i + (R.seed % 5) }, [0.6, [0.9, 1.05, 0.7][i % 3], 0.6]));
  let busts = 0, cases = 0;
  const bust: Exhibit = (at, i) => { const b = busts < (kind === 'old' ? 3 : 1) ? at('bust') : null; if (b) busts++; return b ?? plinth(at, i); };
  const vitrine: Exhibit = (at, i) => { const c = !cases && has(R, /display_case/) ? at(R.shape('showcase', { s: 'ancient', i })) : null; if (c) cases++; return c ?? plinth(at, i); };
  if (kind === 'new' && Math.min(R.W, R.D) > 11) for (const [u, v] of R.grid(9, 9, 3, R.D - 3, 3).slice(0, 6)) {
    const wall = R.near(R.shape('divider', { c: 0xe8e6e0 }, [3.2, Math.min(3, R.r.h - 0.6), 0.2]), u, v, 1, 0, 1, 1.6);
    if (!wall) continue;
    for (const s of [0, Math.PI]) {
      const m = R.fresh(set, 1.6, ART.more);
      if (!m) continue;
      const yaw = wall.yaw + s, p = R.fix(m, [wall.x - Math.sin(yaw) * 0.13, wall.z - Math.cos(yaw) * 0.13], [-Math.sin(yaw), -Math.cos(yaw)], 1.65 - m.h / 2);
      p.solid = false;
    }
  }
  const seat = bench(R, kind === 'old' ? 'softBench' : 'slatBench');
  const list = kind === 'old' ? [seat, bust, seat] : kind === 'photo' ? [seat, made(R, 'showcase', 'archive', 2), seat] : [bust, seat, vitrine, seat, plinth];
  deal(R, list, kind === 'new' ? 36 : 40, 14, 1.2);
  if (!R.items.length) R.near('slatBench', 0, R.D / 2, 0, -1, 2, 0.5) ?? R.wall('slatBench');
  if (kind === 'new' && R.r.h > 4.2 && R.r.area > 100) for (let i = 0; i < Math.min(3, R.r.area / 120); i++) R.fix(R.shape('mobile', { i }, [2.4, 2, 2.4]), R.P([0, -0.25, 0.25][i] * R.W, R.D * [0.5, 0.3, 0.7][i]), R.n, R.r.h - 2);
  if (has(R, /cafe_table/)) { const t = R.anywhere('roundTable', R.n, 1); R.seatAround(t, 'woodChair', 1); }
  const spare = (i: number): [Picture, number, number] => kind === 'photo' ? [{ k: 'print', i: i % 6 }, 0.9, 1.12] : kind === 'old' ? [{ k: 'sketch', i: i % 3 }, 0.7, 0.88] : [{ k: 'canvas', i: i % 12 }, i % 2 ? 1.1 : 1.4, i % 2 ? 1.35 : 1.7];
  hangings(R, set, kind === 'new' ? ART.more : [], kind === 'photo' ? 1.25 : R.r.h > 4 ? 1.8 : 1.5, kind === 'photo' ? 2.2 : 2.8, spare);
}

const HEADS: Record<Subject, string[]> = {
  history: ['The Early Years', 'Main Street', 'Life on the Prairie', 'A Town Grows', 'Across the River', 'Then and Now'],
  science: ['The Tree of Life', 'Life Under the Lens', 'Reading the Code', 'Decades of Discovery', 'In the Laboratory', 'New Frontiers'],
  music: ['The Composer at Work', 'Brass and Wind', 'On Tour', 'A Century of Music', 'The Concert Stage', 'Voices of the Band'],
  archive: ['From the Archives', 'Letters Home', 'Mapping the County', 'Through the Years', 'Preserving the Past', 'Hidden Stories'],
  service: ['In Service', 'Duty and Honor', 'Across the State', 'A Proud History', 'Serving the Community', 'Remembering'],
  sports: ['Game Day', 'Record Breakers', 'Champions', 'Through the Decades', 'The Trophy Room', 'Legends'],
  golf: ['Championship Seasons', 'The Course Record', 'Eighteen Holes', 'Through the Decades', 'Program Legends', 'On Tour'],
  tennis: ['Match Point', 'The Scoreboard', 'Program Legends', 'Through the Decades', 'Champions', 'On the Road'],
  nature: ['Wings of Summer', 'Inside the Hive', 'Prairie in Bloom', 'Pollinators', 'Seasons of Growth', 'Life in the Garden'],
  salvage: ['Saved from the Wreckers', 'Built to Last', 'The Old Downtown', 'Styles Through Time', 'Craft in Wood', 'Giving Buildings New Life'],
  ancient: ['Trade and Travel', 'Patterns and Meaning', 'Across the Centuries', 'A Long History', 'Makers and Materials', 'Objects of Daily Life'],
};

export type Museum = 'museum' | 'history' | 'sports' | 'nature' | 'study' | 'science' | 'instruments' | 'archive' | 'service' | 'salvage';
const SUBJECT: Record<Exclude<Museum, 'study'>, Subject> = { museum: 'ancient', history: 'history', sports: 'sports', nature: 'nature', science: 'science', instruments: 'music', archive: 'archive', service: 'service', salvage: 'salvage' };

function heads(R: Room, s: Subject) {
  const w = words(R);
  if (/woese/.test(w)) return ['The Tree of Life', 'Discovering Archaea', 'Ribosomal RNA', 'Carl Woese, 1928–2012', 'In Woese’s Laboratory', 'A New View of Life'];
  if (/sousa/.test(w)) return ['Sousa’s Scores', 'The March King', 'Sousa’s Band on Tour', 'A Century of Bands', 'The Concert Stage', 'Illinois Bands'];
  if (/firefight|fire service|\bfsi\b/.test(w)) return ['Answering the Call', 'Courage and Service', 'Across Illinois', 'A Proud History', 'Training Firefighters', 'In Their Memory'];
  if (/police/.test(w)) return ['Keeping the Peace', 'Behind the Badge', 'On Patrol', 'A Century of Service', 'Our City', 'In Their Memory'];
  return HEADS[s];
}

export function museum(R: Room, kind: Museum) {
  R.face(R.bestFront(0));
  if (kind === 'study') {
    const d = R.near('oldDesk', 0, 1.8, 0, 1, 1);
    if (d) { R.by(d, 'woodChair', 0, -0.65, 0); R.on(d, 'tableLamp', -0.5); R.on(d, 'stack', 0.3); }
    for (let i = 0; i < 4; i++) R.wall('homeBooks');
    R.wall('wing'); R.at('rug', 0, R.D / 2 + 0.5, 0, 1);
    R.hang('portrait', R.P(0, 0));
    R.line(() => R.fresh(ART.old), 2.4, 3);
    return;
  }
  const w0 = words(R), s: Subject = kind === 'sports' && /golf/.test(w0) ? 'golf' : kind === 'sports' && /tennis/.test(w0) ? 'tennis' : SUBJECT[kind], H = heads(R, s), big = R.r.area > 50, small = R.r.area < 40, narrow = Math.min(R.W, R.D) < 5;
  let pi = 0;
  const panel = (): Picture => { const i = pi++ % 8; return { k: 'panel', s, i, head: s === 'golf' || s === 'tennis' ? H[i % 4 === 3 ? 3 : [0, 1, 2, 5, 4][i % 5]] : H[i % H.length] }; };
  const show = made(R, 'showcase', s), tower = made(R, 'tower', s, 1 + Math.floor(R.r.area / 120)), seat = bench(R, kind === 'science' || kind === 'sports' ? 'slatBench' : 'softBench');
  let readers = 0, walls = 0;
  const reader: Exhibit = (at) => { const m = readers < 2 ? at(R.shape('stand', { pics: [panel()] })) : null; if (m) readers++; return m; };
  const divider: Exhibit = (at) => { const m = !narrow && walls < R.r.area / 100 ? at(R.shape('divider', { pics: [panel(), panel(), panel(), panel()], c: 0xd8d4cc }, [2.6, Math.min(2.5, R.r.h - 0.4), 0.16]), true) : null; if (m) walls++; return m; };
  const byWall = (sh: Shape, goal?: XZ) => R.wall(R.shape(sh, { s, i: R.items.length + (R.seed % 6) }), { goal, gap: 0.5, front: 0.8 });
  if (kind !== 'sports' || R.r.area > 80) title(R, kind === 'museum' || kind === 'sports');
  if ((small || narrow) && kind !== 'sports') for (let i = 0; i < (small ? 2 : 4); i++) R.picNear(s === 'salvage' && i ? { k: 'glass', i: 0 } : panel(), s === 'salvage' && i ? 0.75 : 1.2, s === 'salvage' && i ? 1.25 : 0.9, R.P((i % 2 ? 1 : -1) * R.W / 2, R.D * (0.35 + i * 0.15)), undefined, s === 'salvage' ? 0x5e3e2a : undefined);
  const team = s === 'golf' ? 0x1e3a2c : 0x1e2e4a;
  const cabinet = (goal?: XZ) => R.wall(R.shape('cabinet', { s, c: team, i: R.items.length }), { goal, gap: 0.6, front: 0.8 }) ?? R.wall(R.shape('cabinet', { s, c: team, i: R.items.length }, [1.3, 2.1, 0.45]), { goal, gap: 0.1, front: 0.5 });
  const gear = (goal: XZ) => R.hang(R.shape('gear', { s, i: R.items.length }), goal, 1.1);
  const honors = (goal: XZ, i = 0) => R.picNear({ k: 'honors', i }, 1.8, 1.2, goal, 1.0, 0x3e2a1c);
  if (has(R, /lectern/)) R.wall('lectern', { goal: R.entry });

  let list: Exhibit[];
  switch (kind) {
    case 'science': {
      let shown = 0;
      const bench2: Exhibit = (at, i) => {
        const p = at(R.shape('plinth', { top: true }, [0.7, 0.95, 0.7]));
        if (p) R.onDeck(p, (['microscope', 'centrifuge', 'jars', 'scope'] as Piece[])[shown++ % 4]);
        return p;
      };
      const desk: Exhibit = (at) => {
        const d = R.items.some((q) => shapeOf(q) === 'deck') ? null : at(R.shape('deck', {}, [2.4, 0.12, 2]));
        if (d) { const t = R.onDeck(d, 'oldDesk', 0, -0.2); R.on(t, 'tableLamp', -0.5); R.on(t, 'stack', 0.3); R.onDeck(d, 'woodChair', 0, 0.5, Math.PI); }
        return d;
      };
      list = [made(R, 'helix', undefined, 1), show, bench2, seat, tower, desk, bench2, divider, show, reader];
      if (big) R.wall('labBench', { goal: R.P(R.W / 2, R.D / 2) });
      break;
    }
    case 'instruments': {
      const piano = has(R, /piano/) && R.r.area > 80;
      if (piano) R.near('grand', -R.W / 4, 2.2, 1, 0.3, 2, 0.6);
      else R.wall('upright', { goal: R.P(0, 0) });
      if (small) { R.wall(R.shape('cello'), { gap: 0.4 }); R.wall(R.shape('tuba'), { gap: 0.4 }); byWall('tower'); R.wall(R.shape('bassDrum'), { gap: 0.4 }); }
      const pair: Exhibit = (at, i) => {
        const d = at(R.shape('deck', {}, [1.8, 0.15, 1]));
        if (d) { R.onDeck(d, R.shape(i % 2 ? 'cello' : 'tuba'), -0.45); R.onDeck(d, R.shape(i % 2 ? 'tuba' : 'cello'), 0.45); }
        return d;
      };
      list = [pair, show, onDeck(R, () => R.shape('timpani'), [2.2, 0.15, 1.4]), tower, seat, onDeck(R, () => R.shape('gong'), [1.8, 0.15, 1]), pair, show, onDeck(R, () => R.shape('bassDrum'), [1.5, 0.15, 1.3]), reader];
      break;
    }
    case 'salvage': {
      const col = R.get('column', Math.min(1, (R.r.h - 0.2) / 2.8));
      R.wall('fireplace', { goal: R.P(0, 0) });
      R.wall(col, { goal: R.P(-R.W / 2, 0.5), off: 0.2 });
      R.wall('doorLeaf', { goal: R.P(R.W / 2, 1.5), off: 0.05 });
      R.wall('railing', { goal: R.P(-R.W / 2, R.D * 0.6), off: 0.1 });
      R.wall(R.shape('lumber'), { goal: R.P(R.W / 2, R.D) });
      R.wall('workbench', { goal: R.P(0, R.D) });
      byWall('showcase');
      R.hang('cornice', R.P(0, 0), Math.min(2.2, R.r.h - 0.7));
      R.hang('oakPanel', R.P(-R.W / 2, 2), 0.9);
      list = [one('column'), show, made(R, 'plinth', s), onDeck(R, 'railing', [1.4, 0.15, 0.8]), seat];
      break;
    }
    case 'archive': {
      const read: Exhibit = (at) => { const t = R.items.some((q) => q.kind === 'reading_table') ? null : at('readingTable'); if (t) R.seatAround(t, 'woodChair', 2, 0.3); return t; };
      const papers: Exhibit = (at) => { const t = at('smallTable'); R.spread(t, 'papers'); return t; };
      list = [show, papers, read, show, made(R, 'globe', undefined, 1), tower, seat, divider];
      if (small) R.wall('flatFile');
      else for (let i = 0; i < 2; i++) R.wall('flatFile', { goal: R.P(R.W / 2, R.D), gap: 0.05 });
      break;
    }
    case 'service':
      list = [show, tower, seat, show, divider, reader];
      break;
    case 'sports': {
      cabinet(R.P(-R.W / 2, R.D * 0.3));
      honors(R.P(0, 0), s === 'golf' ? 1 : 0);
      gear(R.P(R.W / 2, R.D * 0.4));
      for (let i = 1; i < clamp(Math.round(R.r.area / 35), 1, 4); i++) cabinet(R.P((i % 2 ? 1 : -1) * R.W / 2, R.D * (0.3 + i * 0.2)));
      if (R.r.area > 30) { gear(R.P(-R.W / 2, R.D * 0.7)); honors(R.P(0, R.D), 2); }
      if (R.r.area > 90) for (const q of [-1, 1]) R.picNear({ k: 'panel', s, i: 2, head: H[2] }, 2.4, 1.8, R.P(q * R.W / 2, R.D * 0.6), 0.8, team);
      let cups = 0;
      const cup: Exhibit = (at, i) => { const c = cups < 2 ? at(R.shape('cup', { c: team, i })) : null; if (c) cups++; return c; };
      const kit = made(R, s === 'golf' ? 'golfBag' : 'hopper', s, 2);
      const feature = narrow ? show : s === 'golf' ? made(R, 'green', s, 1) : s === 'tennis' ? kit : onDeck(R, 'stadiumSeats', [2.5, 0.15, 1.2]);
      if (small || narrow) {
        R.wall(R.shape('cup', { c: team }), { gap: 0.5, front: 0.6 });
        if (s !== 'sports') R.wall(R.shape(s === 'golf' ? 'golfBag' : 'hopper', { i: 1 }), { gap: 0.4, front: 0.6 });
      }
      list = s === 'sports' ? [cup, show, feature, seat, tower, cup, divider] : [cup, kit, show, feature, seat, cup, kit, divider];
      break;
    }
    case 'nature':
      for (let i = 0; i < 3; i++) R.wall('plant');
      list = [show, one('growBench'), seat, tower, reader];
      break;
    case 'museum': {
      let pots = 0, busts = 0;
      const pots1: Exhibit = (at, i) => (pots++ < 2 ? at('vitrine') : show(at, i));
      const bust: Exhibit = (at, i) => (busts++ < 2 ? at('bust') : tower(at, i));
      list = [pots1, bust, show, seat, tower, divider];
      break;
    }
    case 'history': {
      if (has(R, /mannequin/)) for (let i = 0; i < (R.r.area < 30 ? 3 : 2); i++) R.wall('form', { goal: R.P((i - 1) * 1.2, 0), off: 0.3, gap: 0.3, front: 0.4 });
      if (has(R, /piano/)) R.wall('upright');
      
      list = [show, onDeck(R, 'rocker', [1.3, 0.12, 1.5]), made(R, 'globe', undefined, 1), seat, tower, show, reader];
      break;
    }
    default: { const never: never = kind; return never; }
  }
  const kimono = kind === 'history' && has(R, /mannequin/) && R.r.area < 30;
  if (!kimono) {
    if (small) {
      if (kind !== 'instruments' && kind !== 'salvage' && kind !== 'sports') {
        const c = byWall('showcase', R.P(0, 0)) ?? R.wall(R.shape('showcase', { s, i: R.seed % 6 }, [1.2, 1.4, 0.7]), { gap: 0.1, front: 0.4 });
        if (R.r.area > 20 || !c) byWall('tower');
        if (kind === 'history' && !has(R, /mannequin/)) R.on(R.wall('chest'), 'tableLamp');
      }
      if (kind !== 'sports') R.wall('slatBench', { front: 0.5 });
    } else if (narrow) {
      const want = clamp(Math.round(R.r.area / 16), 2, 16);
      for (let i = 0; i < want; i++) {
        const goal = R.P((i % 2 ? 1 : -1) * R.W / 2, ((i + 0.5) / want) * R.D);
        list[i % list.length]((it) => R.wall(it, { goal, gap: 1, front: 0.9, off: 0.1 }), i);
      }
    } else {
      deal(R, list, kind === 'sports' ? 14 : 16, 18, 0.8);
      if (R.items.filter((i) => i.solid).length < 4) { byWall('showcase', R.P(0, 0)); byWall('tower'); }
    }
    if (!R.items.some((i) => i.solid)) byWall('showcase') ?? R.anywhere(R.shape('tower', { s }), R.n, 0.5);
  }

  let other = 0;
  const pic = (p: Picture, w: number, h: number, frame = 0x303034) => ({ w, h, put: (sd: Side, t: number) => R.hangPic(sd, t, p, w, h, undefined, frame) });
  let portrait = false;
  R.spots(kind === 'sports' ? 1.9 : 2.1, 32, (i) => {
    const alt = i % 3 === 2;
    if (alt) switch (s) {
      case 'music': return pic(other % 2 ? { k: 'poster', i: other++ % 4 } : { k: 'score', i: other++ % 4 }, 0.75, 1.0, 0x5e3e2a);
      case 'sports': return pic({ k: 'jersey', i: other++ % 6 }, 0.9, 1.03);
      case 'golf': case 'tennis': {
        const j = other++;
        if (j % 2) return pic({ k: 'honors', i: j % 3 }, 1.35, 0.9, 0x3e2a1c);
        return { w: 1.2, h: 1.2, put: (sd: Side, t: number) => { for (let q = 0; q < 2; q++) R.hangPic(sd, t, { k: 'pennant', i: (j + q) % 4 }, 1.2, 0.54, 1.0 + q * 0.66, 0x3e2a1c); } };
      }
      case 'salvage': return pic({ k: 'glass', i: other++ % 2 }, 0.75, 1.25, 0x5e3e2a);
      case 'ancient': return pic({ k: 'weave', i: other++ % 6 }, 1.0, 1.38, 0x5e3e2a);
      case 'nature': case 'history': case 'service': {
        const face = s !== 'nature' && !portrait ? R.get('portrait', 1.1) : null, m = face ? { ...face, y: 1.6 - face.h / 2 } : s === 'service' ? null : R.fresh(s === 'nature' ? ART.nature : ART.old, 1.1);
        if (!m) break;
        if (!face) R.unshow(m);
        return { w: m.w, h: m.h, y: m.y, put: (sd: Side, t: number) => { if (face) portrait = true; else R.fresh(s === 'nature' ? ART.nature : ART.old); R.hangOn(sd, t, m); } };
      }
      default: break;
    }
    const [w, h] = i % 2 || small ? [1.2, 0.9] : [1.5, 1.125];
    return { w, h, put: (sd: Side, t: number) => R.hangPic(sd, t, panel(), w, h) };
  });
}
