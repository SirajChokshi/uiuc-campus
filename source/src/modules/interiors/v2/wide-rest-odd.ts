import type { XZ } from '../../../core/data.ts';
import { branded } from '../gen/brands.ts';
import { zoneOf } from '../gen/spacing.ts';
import { curated, type Wared } from '../gen/wares.ts';
import { clamp, rCenter, rd, rw } from '../geom.ts';
import { KINDS } from '../kinds.ts';
import type { PRoom } from '../plan.ts';
import { B, PI, Q, dist, stands, type Group, type Put } from './fill-floor.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid } from './pass.ts';
import { kept } from './stock-fill.ts';
import { tradeSet, wearFinishSet, wornFinishSet } from './surfaces-sets.ts';
import { Room, add, dot, turn, type Size, type Spot } from './wide-rest-kit.ts';

type Odd = 'yard' | 'karaoke';

function oddOf(r: PRoom): Odd | undefined {
  if (String(r.src.kind ?? '') !== 'other' && r.kind !== 'lounge') return undefined;
  const text = `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
  if (/karaoke/.test(text)) return 'karaoke';
  return /courtyard|patio|terrace|open.air|outdoor (seating|dining|lounge|deck)|amenity deck/.test(text) ? 'yard' : undefined;
}

const SOFT = /carpet|cork|tatami|rubber/, HARD = /turf|grass|plank|wood|parquet|laminate|maple|terrazzo|epoxy|marble|travertine|stone|limestone|granite|slate|quarry|concrete|tile|vinyl|lino|ceramic/;
function outdoors(f: Floor, r: PRoom) {
  const s = r.src, look = r.look ?? {}, fin = (s.finish && f.L.finishes?.[s.finish]) || {}, shape = s.space?.ceilingShape;
  const sky = shape && /^(flat|coffered|beams|joists|trusses|exposed|skylight|open_air)$/.test(shape) ? shape === 'skylight' || shape === 'open_air' : /sky|glass|open_to/.test(f.plan.ceilOf(r));
  if (!sky || look.weave || wornFinishSet(r)) return false;
  const fl = (look.floor || s.floorMaterial || fin.floor || '').toLowerCase();
  if (SOFT.test(fl)) return false;
  return HARD.test(fl) || !SOFT.test(KINDS[r.kind].floor);
}

const SIZES: Record<string, Size> = {
  parasol: [1.0, 2.45, 1.0], patiochair: [0.55, 0.85, 0.55], patiosofa: [1.9, 0.8, 0.8], firepit: [1.2, 0.45, 1.2], bed: [2.0, 1.0, 0.7], grill: [2.0, 1.3, 0.7], picnic: [1.8, 0.8, 1.5],
  cornhole: [0.6, 0.35, 1.2], lounger: [0.7, 0.75, 1.9], lowtable: [1.0, 0.4, 0.6], neon: [1.4, 0.5, 0.05],
};
const SEATS = new Set(['patiochair', 'patiosofa', 'lounger', 'banquette']);

class Fit {
  R: Room; mid: XZ; far: XZ; text: string; short: number; long: number; axis: XZ;
  constructor(R: Room, text: string) {
    this.R = R; this.text = text; this.mid = rCenter(R.r.inner); this.far = add(R.entry, R.into, 30);
    const b = R.r.inner; this.short = Math.min(rw(b), rd(b)); this.long = Math.max(rw(b), rd(b)); this.axis = rw(b) > rd(b) ? [1, 0] : [0, 1];
  }
  o(w: string, s?: Size, c = this.R.c, text = ''): Wared { const it = this.R.own(w, s ?? SIZES[w], text, c); return SEATS.has(w) ? { ...it, seat: true } : it; }
  wall(it: Wared | Group | null, o: Spot = {}) { return this.R.wall(it, { near: this.far, front: 0.8, gap: 0.1, ...o }); }
  floor(it: Wared | Group, goal = this.mid, gap = 1.0, wall = 0.9, faces: XZ[] = [this.axis, turn(this.axis)]) { return this.R.seek(it, faces, (p) => dist(p, goal), gap, wall, this.R.r.area > 200 ? 1.0 : 0.4); }
  along(i: number, n: number, side = 0): XZ { return add(this.mid, this.axis, ((i + 0.5) / n - 0.5) * this.long * 0.85, side); }
  over(put: Put | null, it: Wared | null, y: number) {
    if (!put || !it) return null;
    const w = this.R.behind(put.p, put.f, 3);
    return w && this.R.on(w.s, w.t, it, Math.min(y, this.R.r.h - it.h - 0.1), 0.5);
  }
  plant() { return this.R.lib('plant', 'sc_clutter_plant_floor') ?? this.R.S.get('plant', this.R.r); }
  sit(put: Put | null, k = 0) { const i = put?.items.filter((q) => q.seat)[k]; if (i) this.R.people.push({ x: i.x, z: i.z, yaw: i.yaw, role: 'sit', room: this.R.r.i }); }
}

function yard(F: Fit) {
  const { R } = F, A = R.r.area, cloth = [0x4a6a7a, 0x8a5a44, 0x5a7a5a, 0xb8a888][R.seed % 4], shadeC = [0xd8ccb0, 0x3a5a7a, 0x9a4a3a, 0x5a7a6a][R.seed % 4];
  const chair = F.o('patiochair', undefined, cloth), sofa = F.o('patiosofa', undefined, cloth), arm = F.o('patiosofa', [0.9, 0.8, 0.8], cloth);
  const table = () => R.g(B(F.o('parasol', undefined, shadeC, R.r.h >= 4 ? '' : 'bare')), B(chair, 0.85, 0, -Q), B(chair, -0.85, 0, Q), B(chair, 0, 0.85, PI), B(chair, 0, -0.85, 0));
  const pit = () => R.g(B(F.o('firepit')), B(sofa, 0, -1.6, 0), B(arm, 1.6, 0, -Q), B(arm, -1.6, 0, Q), A > 150 && B(sofa, 0, 1.6, PI));
  const nook = () => R.g(B(sofa), B(F.o('lowtable'), 0, 1.1), B(arm, 1.5, 1.1, -Q));
  const dine = /dining|restaurant|steak/.test(F.text) || !!R.r.src.tenant, sport = R.f.use === 'stadium';
  const n = clamp(Math.round(A / 24), 2, 14), step = A > 300 ? 1.8 : 1.0;
  let got = 0;
  for (let i = 0; i < n; i++) {
    const rows = F.short > 14 ? 2 : 1, goal = F.along(Math.floor(i / rows), Math.ceil(n / rows), rows > 1 ? (i % 2 ? 1 : -1) * F.short * 0.22 : 0);
    const k = i % 4;
    const g = dine || sport ? (k === 3 && !dine ? pit() : k === 2 ? R.g(B(F.o('picnic'))) : table()) : k === 0 ? (A > 60 ? pit() : nook()) : k === 1 ? table() : k === 2 ? nook() : R.g(B(F.o('lounger', undefined, cloth), -0.6, 0), B(F.o('lounger', undefined, cloth), 0.6, 0));
    const put = F.floor(g, goal, step, 0.8) ?? F.floor(table(), goal, 0.8, 0.5) ?? F.floor(R.g(B(arm, -0.7, 0, Q), B(arm, 0.7, 0, -Q)), goal, 0.6, 0.3);
    if (put) { got++; if (i % 3 === 0) F.sit(put); }
  }
  if (!dine && !sport && A > 100) F.wall(F.o('grill'), { near: F.mid, front: 1.2 });
  if (/games/.test(F.text)) F.floor(R.g(B(F.o('cornhole', undefined, 0x13294b), 0, -3), B(F.o('cornhole', undefined, 0x13294b), 0, 3, PI)), F.mid, 1, 1);
  const beds = clamp(Math.round(A / 30), 2, 10);
  for (let i = 0; i < beds; i++) F.wall(F.o('bed', undefined, i % 2 ? 0x8a847a : 0x7a5a40, i % 2 ? 'stone' : ''), { near: F.along(i >> 1, Math.ceil(beds / 2), (i % 2 ? 1 : -1) * F.short), gap: 0.5, front: 0.6 });
  for (let i = 0; i < clamp(Math.round(A / 50), 1, 6); i++) F.wall(F.plant(), { near: F.along(i, 6, i % 2 ? -F.short : F.short), gap: 0.3, front: 0.5 });
  return got >= 2;
}

function karaoke(F: Fit) {
  const { R } = F, col = [0x6a2a5a, 0x2a3a7a, 0x7a2a3a][R.seed % 3], glow = [0xe84aa8, 0x4a8ae8, 0xa84ae8][R.seed % 3];
  const stage = R.first([F.o('karaoke', [2.8, 2.1, 0.5], glow), F.o('karaoke', [2.0, 1.9, 0.5], glow)], { near: F.far, front: 1.2 });
  if (!stage) return false;
  const set = (w: number) => R.g(B(F.o('banquette', [w, 1.1, 0.75], col)), B(F.o('glowtable', [Math.min(1.4, w - 0.4), 0.45, 0.6], glow), 0, 1.1));
  let n = 0;
  for (let i = 0; i < 3; i++) {
    const put = R.first([set(3.0), set(2.2), set(1.6)], { near: add(stage.p, stage.f, 4), front: 0.6, gap: 0.05, ok: (_p, f) => dot(f, stage.f) < 0.5 });
    if (!put) break;
    n++; if (!i) F.sit(put);
    F.over(put, F.o('neon', undefined, glow), 1.5);
  }
  R.stand(add(stage.p, stage.f, 1.0, 0.6), stage.f, 'guest');
  return n > 0;
}

export function odd(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  const k = oddOf(r);
  if (!k || r.area < 6 || r.area > 1500 || r.h < 2.3 || kept(f) || (f.opts.density ?? 1) < 0.8) return undefined;
  if (k === 'yard' && !outdoors(f, r)) return undefined;
  const s = r.src, sp = s.space;
  if (Array.isArray(s.furniture) || r.look?.set || r.faces || s.unit || zoneOf(r) || curated(f.plan, r) || branded(r) || f.opts.local?.(r).length) return undefined;
  if (sp && !sp.derived && sp.features?.length) return undefined;
  const items = laid.items as Wared[];
  if (items.some((i) => (i.y < 0.3 && i.w * i.d > 10 && i.kind !== 'rug' && stands(i)) || /range_bay|putting/.test(i.kind))) return undefined;
  const R = new Room(f, r, items.filter((i) => i.kind === 'mat' || i.kind === 'pillar' || i.kind === 'column'), 0x5a6a78, undefined, r.area < 40 ? 2 : 1);
  const F = new Fit(R, `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase());
  if (!(k === 'yard' ? yard(F) : karaoke(F))) return undefined;
  if (k === 'karaoke' && (!sp || sp.derived)) wearFinishSet(r, tradeSet('club', f.b.id));
  for (const i of R.all) if (i.model) hold(f.plan, r.i, i.model);
  return { items: R.all, npcs: R.people };
}
