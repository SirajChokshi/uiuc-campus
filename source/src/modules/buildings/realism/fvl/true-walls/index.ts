
import type { Building } from '../../../../../core/data.ts';
import { SURF as S, type Surf } from '../../../mesh.ts';
import { hasSite } from '../../../sites/_registry.ts';
import { material, parseColor, within } from '../../../style.ts';
import type { TextureJob } from '../../../texels.ts';
import { pinOf, type Pin } from '../../mf-palette.ts';
import { TRUE_WALLS } from './facts.ts';
import { wallRecords } from './records.ts';

type Show = Pin | number;
interface Finish {
  on: readonly number[];
  shows: readonly Show[];
  slight?: boolean;
}

const scan = (id: string, like: number, floor: number): Pin => ({ name: id, asset: `mat_${id}`, like, color: 0x808080, floor, hue: 0.5 });
const pin = (name: string) => pinOf(name)!;
const on = (s: number | number[], ...shows: Show[]): Finish => ({ on: [s].flat(), shows });
const slight = (s: number | number[], ...shows: Show[]): Finish => ({ on: [s].flat(), shows, slight: true });

const BRICK = [S.brick, S.brick2, S.brick3], METAL = [S.panel, S.panel_composite];
const VINYL = scan('siding_vinyl_lap', S.siding, 0.6), CEMENT = pin('siding_fiber_cement_lap'), SHEETS = pin('metal_panel_rainscreen');
const BLEND = pin('brick_blend');

export const FINISHES: Record<string, Finish> = {
  lap: on(S.siding, VINYL, CEMENT),
  dutch: on(S.siding, scan('siding_dutch_lap', S.siding, 0.6)),
  cement: on(S.siding, CEMENT),
  vertical: on(S.siding, pin('siding_board_batten'), pin('siding_grooved')),
  panels: on(S.siding, pin('fiber_cement_panel'), SHEETS),
  blend: on(BRICK, BLEND),
  flecked: on(BRICK, pin('brick_flecked'), BLEND),
  buff: on(BRICK, pin('brick_buff_mottled'), BLEND),
  rough: slight(S.stucco, scan('stucco_scan_dash', S.stucco, 0.75)),
  smooth: slight(S.stucco, scan('stucco_scan_trowel', S.stucco, 0.75)),
  cast: slight(S.concrete, scan('concrete_scan_cast', S.concrete, 0.75), S.concrete),
  ribbed: slight(METAL, scan('metal_rib_panel', S.panel, 0.55), S.metal_corrugated),
  grid: slight(METAL, SHEETS, S.panel_composite),
};

export interface Fact { finish: string; material: string; color: number }

export const factsOf = (entry: string | undefined): Fact[] => (entry ? entry.split(' ').map((t) => {
  const [finish, m, c] = t.split(':');
  return { finish, material: m, color: parseInt(c, 16) };
}) : []);

interface Use { c: number; finish?: Finish }
interface Carrier { uses: Use[]; seen: Map<number, number> }

const NONE: Surf = { s: -1, c: 0 };
const built = (w: Surf) => (w.s === S.brick && (((w.c >> 8) & 255) > 125 || (w.c >> 16) - (w.c & 255) < 30) ? S.brick3 : w.s);

export function carriersOf(b: Building, facts: readonly Fact[]): Map<number, Carrier> {
  const out = new Map<number, Carrier>();
  if (!facts.length || hasSite(b.id)) return out;
  within(b.id, () => {
    for (const r of wallRecords(b)) {
      const pin = pinOf(r.material), w = pin ? { s: pin.like, c: parseColor(r.color) ?? pin.color } : material(r.material, r.color, NONE), s = pin ? w.s : built(w);
      if (s < 0) continue;
      const c = parseColor(r.color), f = r.chosen || pin ? undefined : facts.find((q) => q.material === r.material && q.color === c);
      const finish = f && FINISHES[f.finish]?.on.includes(s) ? FINISHES[f.finish] : undefined;
      let k = out.get(s);
      if (!k) out.set(s, (k = { uses: [], seen: new Map() }));
      if (!k.uses.some((u) => u.c === w.c && u.finish === finish)) k.uses.push({ c: w.c, finish });
    }
  });
  for (const [s, k] of out) if (!k.uses.some((u) => u.finish)) out.delete(s);
  return out;
}

function apart(c: number, ref: number) {
  if (c === ref) return 0;
  const r = c >> 16, g = (c >> 8) & 255, b = c & 255, R = ref >> 16, G = (ref >> 8) & 255, B = ref & 255;
  const k = Math.min(1.3, Math.max(0.5, (r * R + g * G + b * B) / Math.max(1, R * R + G * G + B * B)));
  return Math.hypot(r - R * k, g - G * k, b - B * k) + 40 * Math.abs(Math.log(k)) + 0.5;
}

function finishAt(k: Carrier, c: number): Finish | undefined {
  let best: Use | undefined, low = 24;
  for (const u of k.uses) { const d = apart(c, u.c); if (d < low || (d === low && best && !u.finish)) { low = d; best = u; } }
  return best?.finish;
}

export const shown = (k: Carrier, c: number) => !!finishAt(k, c);

type Remap = (id: string, s: number, c: number) => number;

let worn = new Map<string, Map<number, Carrier>>();
let layers = new Map<Finish, number>();
let table: Record<string, string> = TRUE_WALLS;

export const useFacts = (t: Record<string, string> = TRUE_WALLS) => { table = t; };

const each = (f: (finish: Finish, k: Carrier) => void) => { for (const k of worn.values()) for (const q of k.values()) for (const u of q.uses) if (u.finish) f(u.finish, q); };

export function planTrueWalls(buildings: readonly Building[], on = true): Map<Pin, number> {
  worn = new Map(); layers = new Map();
  const want = new Map<Pin, number>();
  if (!on) return want;
  for (const b of buildings) {
    const entry = Object.hasOwn(table, b.id) ? table[b.id] : undefined;
    if (!entry) continue;
    const k = carriersOf(b, factsOf(entry));
    if (!k.size) continue;
    worn.set(b.id, k);
    const seen = new Map<Pin, number>();
    for (const q of k.values()) for (const { finish: f } of q.uses) f?.shows.forEach((p, i) => { if (typeof p === 'object') seen.set(p, Math.max(seen.get(p) ?? 0, i || f.slight ? 0 : 1)); });
    for (const [p, n] of seen) want.set(p, (want.get(p) ?? 0) + n);
  }
  return want;
}

export function fillTrueWalls(job: TextureJob, seated: (p: Pin) => number | undefined): boolean {
  layers = new Map();
  const stock = (s: number) => (job.layers.some((l) => l.s === s && l.from) ? s : undefined);
  each((f, k) => {
    k.seen.clear();
    if (layers.has(f)) return;
    const to = f.shows.map((p) => (typeof p === 'number' ? stock(p) : seated(p))).find((s) => s !== undefined);
    if (to !== undefined) layers.set(f, to);
  });
  return layers.size > 0;
}

export function withTrueWalls(rest: Remap): Remap {
  if (!layers.size) return rest;
  return (id, s, c) => {
    const k = worn.get(id)?.get(s);
    if (!k) return rest(id, s, c);
    let to = k.seen.get(c);
    if (to === undefined) {
      const f = finishAt(k, c);
      k.seen.set(c, (to = (f && layers.get(f)) ?? -1));
    }
    return to < 0 ? rest(id, s, c) : to;
  };
}
