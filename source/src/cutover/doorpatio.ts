
import { bothSides } from '../modules/interiors/climb/walkstair-both.ts';
import type { Building, Polygon } from '../core/data.ts';
import type { Ctx } from '../core/types.ts';
import { vacancyOf } from '../core/vacancy.ts';
import { baked, cut, type Any } from './api.ts';
import { GROUND, gridOf, within } from './doorpatio-grid.ts';
import { roomLight } from './doorpatio-light.ts';
import { Clear, Cut, Kind, cutOf, kindOf, roleOf, type Role, type Thing } from './doorpatio-rules.ts';
import { bridge, type Pit, type Space } from './doorpatio-space.ts';
import type { Span, Volume } from './inlight-volume.ts';

export const keptTable = (ctx: Ctx): Promise<Any> => baked(ctx, 'doorpatio/kept.json').then((r) => r.json()).catch(() => null);

export interface Giving { box: number[]; takes(t: Thing): boolean; cuts(base: number, mat: number, keyed: boolean): number }
export type CutVolume = Volume & { cut: { grid: Float32Array; give: Giving } };
type Planned = Span[] & { plan?: Space };

const stats = { made: 0, ms: 0, left: 0, id: '', rooms: 0, held: 0, ground: 0 };
let ctx: Ctx | null = null, paused = false;

const extra = new Set<{ prisms: readonly Pit[] }>();

export const alone = (prisms: readonly Pit[]): Pit[] => prisms.map((p) => ({ ...p, alone: true }));

function engine(): Any {
  const E: Any = cut.engine;
  return E?.hiding?.give && E.app?.carve?.doorpatio && E.app.loader?.bases ? E : null;
}

let known: { of: Any; kinds: Uint8Array; cuts: Uint8Array } | null = null;
function table(app: Any): { of: Any; kinds: Uint8Array; cuts: Uint8Array } {
  if (known && known.of === app) return known;
  const layers: Any[] = app.layers, bases: number[][] = app.loader.bases;
  const nm = layers.reduce((n, L) => n + (L.models?.length ?? 0), 0), nt = layers.reduce((n, L) => n + (L.materials?.length ?? 0), 0);
  const kinds = new Uint8Array(nm + 1), cuts = new Uint8Array(nt + 1);
  layers.forEach((L, i) => {
    const role: Role = roleOf(L), [mat, model] = bases[i];
    (L.models ?? []).forEach((m: Any, k: number) => { kinds[model + k] = kindOf(role, m.name ?? '', m.r ?? 1); });
    (L.materials ?? []).forEach((m: Any, k: number) => { cuts[mat + k] = cutOf(role, m.name ?? ''); });
  });
  known = { of: app, kinds, cuts };
  return known;
}

export function volumeOf(S: Space, terrain: (x: number, z: number) => number, kinds: Uint8Array, cuts: Uint8Array, spare?: (box: number[]) => ArrayLike<number>, mask = true): CutVolume {
  const G = gridOf(S, terrain, spare, mask), C = new Clear(S.cells, S.held);
  const dug = S.ground.length ? (x: number, y: number, z: number) => within(G, GROUND, x, y, z) : undefined;
  const b = G.box;
  return {
    x0: G.x0, z0: G.z0, cell: G.cell, w: G.w, h: G.h, data: G.data,
    cut: {
      grid: G.grid,
      give: {
        box: [b[0] - 1, b[1] - 1, b[2] - 1, b[3] + 1, b[4] + 1, b[5] + 1],
        takes: (t) => C.takes((kinds[t.model] ?? Kind.Stay) as Kind, t, dug),
        cuts: (_base, mat, keyed) => (keyed ? Cut.None : cuts[mat] ?? Cut.None),
      },
    },
  };
}

export function spansFor(S: Any, shells: Building[]): Span[] | null {
  if (!ctx || !bridge.space || paused) return null;
  if (shells.length || !engine()) { stats.left++; return null; }
  let plan: Space | null = null;
  try { plan = bridge.space(ctx, S); } catch (e) { console.warn('[doorpatio]', e); }
  if (!plan) return null;
  if (!plan.authored && S.interiors === ctx.services.interiors) {
    const held = vacancyOf(ctx).held?.volumes;
    if (extra.size || held?.length) plan = { ...plan, ground: [...plan.ground, ...[...extra].flatMap((c) => c.prisms)], held: held?.length ? held : plan.held };
  }
  const out: Planned = [];
  for (const c of plan.cells) out.push({ poly: c.polygon, lo: c.bottom, hi: c.top, grow: (c.keeps ?? 0) / 10, core: false });
  for (const v of plan.held) out.push({ poly: [[...v.polygon]], lo: v.bottom, hi: v.top, grow: v.open ? 2 : 1, core: false });
  for (const p of plan.ground) out.push({ poly: [[...p.ring]] as Polygon, lo: p.lo, hi: p.hi, grow: p.alone ? 0.01 : 0, core: true });
  out.plan = plan;
  return out;
}

const masked = () => !!cut.notes.doorgen?.cleared && (globalThis as Any).__doorgen?.cleared?.on !== false;

const recent = new Map<Space, CutVolume>();
const once = new WeakMap<Space, CutVolume>();

export function volumeFor(spans: Span[]): Volume | null | undefined {
  const plan = (spans as Planned).plan, E = engine();
  if (!plan || !E || !ctx) return undefined;
  const t0 = performance.now(), T = table(E.app), geo = ctx.geo;
  let V = recent.get(plan) ?? once.get(plan);
  if (V) recent.delete(plan);
  else { V = volumeOf(plan, (x, z) => geo.height(x, z), T.kinds, T.cuts, (b) => E.hiding.keptBoxes(b), !masked()); stats.made++; }
  if (plan.authored) {
    recent.set(plan, V);
    if (recent.size > 3) recent.delete(recent.keys().next().value!);
  } else once.set(plan, V);
  Object.assign(stats, { ms: +(performance.now() - t0).toFixed(1), id: plan.id, rooms: plan.cells.length, held: plan.held.length, ground: plan.ground.length });
  return V;
}

export function openLight(c: Ctx) {
  const q = c.config.params;
  if (q.get('doorpatio') === '-light' || q.get('inlight') === 'off' || q.get('inside') === 'off') return;
  const G = globalThis as Any;
  let seen = -1, of: Any = null, kept = false;
  roomLight.follow = (L) => {
    const I = G.__inlight, H = (cut.engine as Any)?.hiding, env: Any = c.services.env, v = G.__door?.view;
    if (H && (H !== of || H.version !== seen)) {
      of = H; seen = H.version;
      kept = (H.goneKeys() as string[]).some((k) => H.has(`o:${k}`));
    }
    L.take(kept && I?.vol?.cut && !(v?.live && v.eye === 'outside') ? env?.room : null, env?.night ?? 0);
  };
}

export function startClearing(c: Ctx) {
  ctx = c;
  cut.notes.doorpatio = stats;
  const again = () => { const I = (globalThis as Any).__inlight; if (I) I.carved = {}; };
  (globalThis as Any).__doorpatio = {
    stats,
    get light() { return roomLight.now; },
    all: () => bridge.all?.(c) ?? [],
    now: () => bridge.space?.(c, c.services) ?? null,
    pause(on: boolean) { paused = on; again(); },
  };
  let held = vacancyOf(c).held;
  vacancyOf(c).watch(() => {
    const now = vacancyOf(c).held;
    if (now !== held && (!(c.services.interiors as Any)?.hero || bothSides())) again();
    held = now;
  });
  (globalThis as Any).__doorpatioGround = (C: { prisms: readonly Pit[]; authored?: boolean; alone?: boolean }, end: () => void) => {
    if (C.authored || ((c.services.interiors as Any)?.hero && !bothSides())) return end;
    const e = { prisms: C.alone ? alone(C.prisms) : C.prisms };
    extra.add(e); again();
    return () => { if (extra.delete(e)) again(); end(); };
  };
}
