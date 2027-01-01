
import type { DeckFill, Facade, ParkingDeckSpec } from '../../../core/data.ts';
import { compass, type City, type Detail, type Ids, type Mass, type Model, type Wall } from '../model.ts';
import { storeyLines, type Balcony } from '../place.ts';
import type { Edge } from '../poly.ts';
import { cloneStyle, MODE, num, overlay, overlaySide, parseColor, TRIM, type Style, type Win } from '../style.ts';

export const DECK = { open: 1, grille: 2, screen: 3, spandrel: 4, blind: 5 } as const;
export const DECK_LOW = 8;

export const isDeck = (w: Win | undefined) => !!w && w.frameW < 0;
export const deckOf = (w: Win | undefined) => (isDeck(w) ? Math.round(-w!.frameW) % DECK_LOW : 0);
export const deckName = (w: Win) => Object.keys(DECK).find((k) => DECK[k as keyof typeof DECK] === deckOf(w));

export const DECK_PIER = 64;
export const gapOf = (w: Win) => (w.group > 1 ? (isDeck(w) && Math.floor(-w.frameW / DECK_PIER) / 100) || 0.12 : 0);
const stacked = new WeakMap<Win, NonNullable<ParkingDeckSpec['stacks']>>();

const codeOf = (f: DeckFill | undefined): number => (f === undefined ? DECK.open : f === 'window' ? 0 : DECK[f] ?? 0);
const DEPTH = [0, 0.4, 0.3, 0.2, 0.12, 0.12];
const TINT = [0, 0x2a2a2a, 0x2a2a2a, 0x7b746d, 0x3f62a8, 0xa8a59e];

type Zone = NonNullable<ParkingDeckSpec['zones']>[number];

function filled(w: Win, o: ParkingDeckSpec): Win {
  const fill = codeOf(o.fill), low = o.lowest ? codeOf(o.lowest) || fill : fill;
  const out: Win = {
    ...w, frameW: -(fill + (low === fill ? 0 : low * DECK_LOW)),
    glass: parseColor(o.color) ?? TINT[fill], frame: parseColor(o.barColor) ?? 0x8a8d90,
    trimBits: w.trimBits & ~(TRIM.transom | TRIM.rail | TRIM.shutters),
    cols: 1, rows: 1, recess: w.deep ? w.recess : DEPTH[fill],
  };
  if (w.barred) out.barred = false;
  const k = o.stacks, n = Math.max(1, w.group);
  if (k && w.mode === MODE.punched && num(k.width, 0.5, 20) && num(k.height, 0.5, 20) && num(k.pier, 0.24, 4) && Number.isFinite(k.sill)) {
    const half = Math.round(k.pier * 50), h = Math.min(k.height, w.floorH - 0.4);
    Object.assign(out, { frameW: out.frameW - half * DECK_PIER, w: (k.width + half / 50) * n, h, sill: Math.max(0.1, Math.min(k.sill, w.floorH - h - 0.1)), trimBits: 0, recess: 0.55, trim: parseColor(k.color) ?? w.trim });
    delete out.splay;
    stacked.set(out, k);
  }
  if (fill === DECK.spandrel) { out.cols = w.cols; out.rows = w.rows; out.frame = parseColor(o.barColor) ?? w.frame; }
  return out;
}

const list = <T>(v: T[] | undefined) => (Array.isArray(v) ? v : undefined);

function onWall(o: ParkingDeckSpec, q: Mass, e: Edge, s: number) {
  const parts = list(o.parts), sides = list(o.sides), box = list(o.within);
  if (parts && !parts.includes(q.part)) return false;
  if (sides && !sides.some((k) => { const d = typeof k === 'string' ? compass(k) : undefined; return !!d && d[0] * e.nx + d[1] * e.nz > 0.72; })) return false;
  if (box) {
    const x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s;
    if (x < box[0] || z < box[1] || x > box[2] || z > box[3]) return false;
  }
  return true;
}

function pick(specs: ParkingDeckSpec[], zone: Zone, rec: Partial<Facade>) {
  let hit: ParkingDeckSpec | undefined;
  for (const o of specs) {
    const zones = list(o.zones);
    if (zones && !zones.includes(zone)) continue;
    if (!holds(o.recorded, rec)) continue;
    hit = o;
  }
  return hit && codeOf(hit.fill) ? hit : undefined;
}

const holds = (want: Partial<Facade> | undefined, rec: Partial<Facade>) => !want || typeof want !== 'object' || Object.entries(want).every(([k, v]) => rec[k as keyof Facade] === v);
const specsOf = (m: Model) => (list(m.b.parkingDecks) ?? []).filter((o) => o && typeof o === 'object' && holds(o.recordedMain, m.b.facade ?? {}));
function opens(w: Win | undefined): w is Win {
  if (!w || w.mode === MODE.none || isDeck(w)) return false;
  if (w.mode !== MODE.ribbon && w.mode !== MODE.curtain) return true;
  const lift = w.lift ?? 0;
  return lift <= -1.5 || (w.mode === MODE.curtain && lift > -0.5 && !(w.trimBits & TRIM.spandrel));
}

function recordedOn(m: Model, q: Mass, w: Wall): Partial<Facade> {
  if (w.side === undefined) return q.facade;
  const side = ((q.part >= 0 ? m.b.parts![q.part].facade?.sides : undefined) ?? m.b.facade?.sides)?.[w.side];
  return side ? overlaySide(q.facade, side) : q.facade;
}
const zoneOf = (f: Partial<Facade>, z: 'ground' | 'top'): Partial<Facade> => (f[z] && typeof f[z] === 'object' ? overlay(f, f[z]!) : f);

export function openDecks(city: City, m: Model, detail: Detail[]) {
  const specs = specsOf(m);
  if (!specs.length) return;
  m.masses.forEach((q, i) => {
    const d = detail[i];
    if (!d || d.style.arch === 'canopy') return;
    const made = new Map<Style, Map<string, Style>>();
    const walls = [...d.walls.filter((w) => !w.arc), ...(d.arcs ?? []).map((A) => A.wall)];
    const chosen = walls.map((w) => {
      const st = w.style, here = specs.filter((o) => onWall(o, q, w.e, w.e.len / 2));
      if (!here.length) return { w, picks: [] as (ParkingDeckSpec | undefined)[] };
      const f = recordedOn(m, q, w);
      const picks = [
        opens(st.win) ? pick(here, 'main', f) : undefined,
        opens(st.ground?.win) ? pick(here, 'ground', zoneOf(f, 'ground')) : undefined,
        opens(st.top?.win) ? pick(here, 'top', zoneOf(f, 'top')) : undefined,
      ];
      return { w, picks };
    });
    const keyOf = (p: (ParkingDeckSpec | undefined)[]) => (p.some(Boolean) ? p.map((o) => (o ? specs.indexOf(o) : -1)).join() : '');
    const votes = new Map<Style, Map<string, number>>();
    for (const { w, picks } of chosen) {
      const v = votes.get(w.style) ?? votes.set(w.style, new Map()).get(w.style)!, k = keyOf(picks);
      v.set(k, (v.get(k) ?? 0) + w.e.len);
    }
    const apply = (from: Style, to: Style, picks: (ParkingDeckSpec | undefined)[]) => {
      const was = d.ids.get(from)!, ids: Ids = [was[0], was[1], was[2]];
      const turn = (w: Win, k: number) => { const o = picks[k]; if (!o) return w; const n = filled(w, o); ids[k] = city.addStyle(n); return n; };
      to.win = turn(from.win, 0);
      if (to.ground && from.ground) to.ground.win = turn(from.ground.win, 1);
      if (to.top && from.top) to.top.win = turn(from.top.win, 2);
      d.ids.set(to, ids);
      if (to === d.style) d.winId = ids[0];
    };
    for (const [st, v] of votes) {
      if (v.size === 1 && v.has('')) continue;
      const lead = [...v].sort((a, b) => b[1] - a[1])[0][0], by = new Map<string, Style>([[lead, st]]);
      made.set(st, by);
      for (const { w, picks } of chosen) {
        const k = keyOf(picks);
        if (w.style !== st || by.has(k)) continue;
        const copy = cloneStyle(st);
        by.set(k, copy);
        apply(st, copy, picks);
      }
      if (lead) apply(st, st, chosen.find((c) => c.w.style === st && keyOf(c.picks) === lead)!.picks);
    }
    for (const { w, picks } of chosen) {
      const to = made.get(w.style)?.get(keyOf(picks));
      if (!to || to === w.style) continue;
      w.style = to;
      for (const f of w.arc?.facets ?? []) f.style = to;
    }
  });
}

function splitFrames(q: Mass, w: Wall) {
  const fit = w.fit, win = w.style.win, k = stacked.get(win);
  if (!fit || !k) return;
  const n = Math.max(1, win.group), gw = win.w / n, gap = gapOf(win), t = Math.min(num(k.surround, 0.1, 0.8) ?? 0.3, gap - 0.05), depth = 0.12;
  const lines = storeyLines(q, w.style), out: Balcony[] = [];
  for (const b of fit.balconies) {
    if (b.kind !== 'frame') { out.push(b); continue; }
    const rows = lines.filter(([lo, hi]) => lo > b.y - 0.05 && hi < b.y + b.h + 0.05).map(([lo]) => [lo + win.sill, lo + win.sill + win.h]);
    if (!rows.length) { out.push(b); continue; }
    const surf = { ...b.surf, c: win.trim }, g0 = (b.s0 + b.s1 - win.w) / 2, foot = rows[0][0] - t, head = rows[rows.length - 1][1] + t;
    for (let i = 0; i < n; i++) {
      const a = g0 + i * gw + gap, z = a + gw - 2 * gap;
      out.push({ ...b, s0: a - t, s1: z + t, y: foot, h: head - foot, thick: t, depth, surf });
      for (let r = 1; r < rows.length; r++) fit.bands.push({ s0: a, s1: z, y0: rows[r - 1][1], y1: rows[r][0], depth: depth * 0.6, surf });
    }
  }
  fit.balconies = out;
}

export function openDeckPanels(city: City, m: Model) {
  const specs = specsOf(m);
  if (!specs.length) return;
  m.masses.forEach((q, i) => {
    const d = m.detail![i];
    for (const w of d.walls) splitFrames(q, w);
    for (const w of [...d.walls, ...(d.arcs ?? []).map((A) => A.wall)]) for (const p of w.fit?.panels ?? []) {
      if (!opens(p.win) || isDeck(p.win)) continue;
      const here = specs.filter((o) => onWall(o, q, w.e, (p.s0 + p.s1) / 2));
      if (!here.length) continue;
      const o = pick(here, 'panels', p.src);
      if (o) { p.win = filled(p.win, o); p.id = city.addStyle(p.win); }
    }
  });
}
