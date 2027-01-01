import { layout, forced, type Door, type Mass, type Model, type Run } from '../model.ts';
import { seatedSpan, seatBalcony } from '../lead-facades/balcony-deck.ts';
import { windowFloor } from './side-gaps.ts';
import { MODE, TRIM, type Win } from '../style.ts';


export interface PorchFit {
  ceiling: number;
  beam: number;
  pitch: number;
  gable: number;
  deck?: boolean;
}

const BEAM = 0.25, PITCH = 0.8, GABLE = 0.75, STEP = 0.16;
const EASY = { gap: 0.12, beam: 0.2, pitch: 0.3 };
const TIGHT = { gap: 0.12, beam: 0.18, pitch: 0.15 };
const DOOR = 2.03;
const ONE_STOREY = 3.6;
const AIR = 0.06;

const stack = (k: { gap: number; beam: number; pitch: number }) => k.gap + k.beam + k.pitch;

export function porchSpan(o: Door, run: Run): [number, number] {
  const K = o.cols;
  if (K) return [Math.max(run.s0, Math.min(o.s - o.w / 2 - 0.3, K.at[0] - K.r - 0.1)), Math.min(run.s1, Math.max(o.s + o.w / 2 + 0.3, K.at[K.at.length - 1] + K.r + 0.1))];
  const seated = seatedSpan(o);
  if (seated) return seated;
  const a = Math.max(run.s0 + 0.2, Math.min(o.s - o.span / 2, run.s1 - 0.2 - o.span));
  return [a, Math.min(run.s1 - 0.2, a + o.span)];
}
const runOf = (o: Door) => o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? o.wall.runs[0];

const isWindow = (w: Win | undefined): w is Win => !!w && (w.mode === MODE.punched || w.mode === MODE.arched || w.mode === MODE.pointed || w.mode === MODE.round) && w.floorH > 0.5;

function stock(m: Model, o: Door, q: Mass, a: number, b: number) {
  const y = o.ground + o.rise, K = o.cols;
  const high = K ? Math.max(K.h, o.h + 0.1) : Math.min(Math.max(2.7, o.h + 0.3), Math.max(o.h + 0.15, q.y1 - 0.3 - y));
  const small = o.wall.style.arch === 'house' && (m.seed % 3 === 0 || /craft|bungalow|prairie/i.test(m.b.style ?? '')) && o.s + o.w / 2 + 0.9 < b && o.s - o.w / 2 - 0.9 > a;
  return { high, gable: K?.pediment ? (b - a) * 0.2 : small ? GABLE : 0 };
}

export function porchFit(m: Model, o: Door, a: number, b: number): PorchFit {
  if (o.fit) return o.fit;
  const s = stock(m, o, m.masses[o.mass], a, b);
  return { ceiling: o.ground + o.rise + s.high, beam: BEAM, pitch: PITCH, gable: s.gable };
}

interface Pane { s0: number; s1: number; y0: number; y1: number; lip: number }

function upperRow(o: Door, q: Mass, r: Run, a: number, b: number): Pane[] {
  const st = o.wall.style, g = st.ground, u0 = q.y0 + (g?.h ?? 0);
  let base: number, w: Win | undefined, bay: number, margin: number, force: number;
  const deep = g && g.h > g.win.floorH * 1.5;
  if (deep) { base = q.y0 + g.win.floorH; w = g.win; bay = g.bay; margin = g.win.fit ? 0.1 : st.margin || 0.6; force = forced(o.wall, r, g); }
  else if (g ? st.floors > 0 : st.floors > 1) { base = g ? u0 : u0 + st.floorH; w = st.win; bay = st.bay; margin = st.margin; force = forced(o.wall, r); }
  else return [];
  if (windowFloor(r) > base + 0.05 || r.hide > base + 0.05) return [];
  const out: Pane[] = [];
  if (isWindow(w)) {
    const [n, bw, s] = layout(r.s0, r.s1, bay, margin, w, force), half = Math.min(w.w, bw) / 2, y0 = base + w.sill, lip = w.trimBits & TRIM.sill ? 0.1 : 0;
    for (let i = 0; i < n; i++) {
      const c = s + (i + 0.5) * bw;
      if (Math.min(b, c + half) - Math.max(a, c - half) < 0.2) continue;
      if (o.wall.fit?.cuts.some((k) => (!k.coat || k.blank) && k.s0 < c && k.s1 > c && k.y0 < y0 + w.h && k.y1 > y0)) continue;
      out.push({ s0: c - half, s1: c + half, y0, y1: y0 + w.h, lip });
    }
  }
  for (const P of o.wall.fit?.panels ?? []) {
    const v = P.win;
    if (!P.id || !isWindow(v) || Math.abs(P.depth) > 0.3) continue;
    for (let k = 0; k < P.rows; k++) {
      const fl = P.base + k * v.floorH;
      if (fl < q.y0 + 1.8 || fl - base > 1.5) continue;
      for (let i = 0; i < P.n; i++) { const c = P.a + (i + 0.5) * P.bw, half = Math.min(v.w, P.bw) / 2; if (Math.min(b, c + half) - Math.max(a, c - half) >= 0.2) out.push({ s0: c - half, s1: c + half, y0: fl + v.sill, y1: fl + v.sill + v.h, lip: 0 }); }
      break;
    }
  }
  return out;
}

function share(room: number, gap: number) {
  const lo = Math.min(gap, EASY.gap), t = Math.min(1, Math.max(0, (room - lo - EASY.beam - EASY.pitch) / (gap - lo + BEAM + PITCH - EASY.beam - EASY.pitch)));
  const mix = (from: number, to: number) => from + (to - from) * t;
  return { gap: mix(lo, gap), beam: mix(EASY.beam, BEAM), pitch: mix(EASY.pitch, PITCH) };
}

function gableRoom(o: Door, a: number, b: number, row: Pane[], eave: number) {
  const wide = o.cols?.pediment, mid = wide ? (a + b) / 2 : o.s, half = wide ? (b - a) / 2 : o.w / 2 + 0.9;
  let most = Infinity;
  for (const p of row) {
    const off = Math.max(0, Math.max(p.s0 - mid, mid - p.s1) - 0.15);
    if (off < half) most = Math.min(most, Math.max(0, p.y0 - AIR - p.lip - eave) / Math.max(0.2, 1 - off / half));
  }
  return most;
}

const hand = (m: Model, path: string) => !!m.b.provenance?.overridden?.includes(path);

export function fitPorches(m: Model) {
  for (const o of m.doors ?? []) {
    if (o.kind !== 'porch' || o.wall.arc || o.seat || o.shade || !o.wall.runs.length) continue;
    const K = o.cols, q = m.masses[o.mass];
    if (seatBalcony(m, o, porchSpan, porchFit) || (K && (K.h > ONE_STOREY || hand(m, 'columns')))) continue;
    const r = runOf(o), [a, b] = porchSpan(o, r), s = stock(m, o, q, a, b);
    const row = upperRow(o, q, r, a - 0.2, b + 0.2);
    if (!row.length) continue;
    const limit = Math.min(...row.map((p) => p.y0 - AIR - p.lip));
    if (o.ground + o.rise + s.high + BEAM + PITCH <= limit && gableRoom(o, a, b, row, o.ground + o.rise + s.high + BEAM) >= s.gable) continue;
    if (o.wall.fit?.balconies.some((k) => k.s1 > a && k.s0 < b && k.y < limit + 1)) continue;

    const deck0 = o.rise, h0 = o.h, gap0 = s.high - h0;
    let room = limit - (o.ground + o.rise);
    const fixed = o.ramp || hand(m, 'entrances') || !!m.terraces?.length;
    const floor = Math.max(0, Math.min(o.rise, m.base - o.ground));
    const sink = (want: number, keep: number) => {
      if (fixed || want <= 0) return;
      const most = Math.floor((o.rise - Math.max(floor, keep) + 1e-6) / STEP), n = Math.min(Math.max(0, most), Math.ceil(want / STEP - 1e-6));
      o.rise -= n * STEP; room += n * STEP;
    };

    sink(h0 + stack(EASY) - room, 2 * STEP);
    let k: typeof EASY;
    if (room >= h0 + gap0 + BEAM + PITCH) k = { gap: gap0, beam: BEAM, pitch: PITCH };
    else if (room >= h0 + stack(EASY) - 1e-6) k = share(room - h0, gap0);
    else {
      const lack = () => o.h + stack(TIGHT) - room;
      if (lack() > 0 && !fixed) o.h = Math.max(Math.min(h0, DOOR), h0 - lack());
      sink(lack(), STEP);
      const t = Math.min(1, Math.max(0, -lack() / (stack(EASY) - stack(TIGHT))));
      k = { gap: TIGHT.gap, beam: TIGHT.beam + (EASY.beam - TIGHT.beam) * t, pitch: TIGHT.pitch + (EASY.pitch - TIGHT.pitch) * t };
    }
    k.gap = Math.min(k.gap, gap0);

    const y = o.ground + o.rise, ceiling = y + o.h + k.gap, eave = ceiling + k.beam;
    const worst = Math.max(...row.map((p) => (eave + k.pitch - p.y0) / (p.y1 - p.y0)));
    if (worst > 0.45) { o.rise = deck0; o.h = h0; continue; }

    let gable = Math.min(s.gable, gableRoom(o, a, b, row, eave));
    if (gable < s.gable) {
      if (K?.pediment) gable = Math.max(gable, Math.min(s.gable, Math.max(0.3, (b - a) * 0.08)));
      else if (gable < 0.4) gable = 0;
    }
    if (K) { K.y0 = y; K.h = ceiling - y; }
    o.fit = { ceiling, beam: k.beam, pitch: k.pitch, gable };
  }
}
