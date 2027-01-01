import type { Building, XZ } from '../../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../../core/geo.ts';
import type { Ctx } from '../../../../../core/types.ts';
import type { BuildingsService, Frontage } from '../../../../buildings/api.ts';
import { readingFacade, surroundings } from '../../../../buildings/windows.ts';
import type { Facade, SpotSpec } from '../api.ts';
import { frontShop } from '../hard-fire-scout/frontage.ts';
import { raisedPanes } from '../hard-fire-scout/bays.ts';

export interface Snapped { at: XZ;   y: number }
interface Pane { u: number; o: number; w: number; y0: number; y1: number }
interface Survey { panes: Pane[];   sill?: number; top?: number }

const OUT = 0.5;
const surveys = new WeakMap<Facade, Survey>();
const taken = new WeakMap<Facade, Map<string, Snapped | null>>();

const U = (f: Facade, p: XZ) => (p[0] - f.at[0]) * f.along[0] + (p[1] - f.at[1]) * f.along[1];
const O = (f: Facade, p: XZ) => (p[0] - f.at[0]) * f.out[0] + (p[1] - f.at[1]) * f.out[1];
const P = (f: Facade, u: number, o: number): XZ => [f.at[0] + f.along[0] * u + f.out[0] * o, f.at[1] + f.along[1] * u + f.out[1] * o];
const faces = (f: Facade, n: XZ) => n[0] * f.out[0] + n[1] * f.out[1] > 0.85;
const quiet = <T>(ask: () => T): T | undefined => { try { return ask(); } catch { return undefined; } };

function frontsOf(ctx: Ctx, id: string): Frontage[] {
  return (quiet(() => ctx.services.signage?.forBuilding?.(id)) ?? []).filter((s) => (s.mode === 'full' || s.mode === 'office') && s.center && s.width > 0);
}

function settle(B: BuildingsService, f: Facade) {
  for (const o of [-1, -2.5, -5]) { const p = P(f, 0, o), y = quiet(() => B.roofHeight?.(p[0], p[1])); if (y !== undefined) return y; }
  return undefined;
}

function tidy(list: Pane[], edge: number): Pane[] {
  const out: Pane[] = [];
  for (const p of [...list].sort((a, b) => a.u - b.u)) {
    const twin = out.find((q) => Math.abs(q.o - p.o) < 0.4 && Math.min(q.y1, p.y1) - Math.max(q.y0, p.y0) > 0.5 * Math.min(q.y1 - q.y0, p.y1 - p.y0) && p.u - p.w / 2 < q.u + q.w / 2 + 0.15);
    if (!twin) { out.push({ ...p }); continue; }
    const a = Math.min(twin.u - twin.w / 2, p.u - p.w / 2), b = Math.max(twin.u + twin.w / 2, p.u + p.w / 2);
    twin.u = (a + b) / 2; twin.w = b - a; twin.y0 = Math.min(twin.y0, p.y0); twin.y1 = Math.max(twin.y1, p.y1);
  }
  for (const p of out) if (p.w > 6) { const a = Math.max(-edge, p.u - p.w / 2), b = Math.min(edge, p.u + p.w / 2); p.u = (a + b) / 2; p.w = b - a; }
  return out.filter((p) => p.w >= 0.6 && p.y1 - p.y0 >= 0.7).flatMap((p) => {
    const H = p.y1 - p.y0, n = Math.max(1, Math.round(p.w / 3.2)), m = H > 5 ? Math.round(H / 3.6) : 1;
    return Array.from({ length: n * m }, (_, i) => {
      const y0 = p.y0 + (Math.floor(i / n) * H) / m;
      return { ...p, w: p.w / n, u: p.u - p.w / 2 + (((i % n) + 0.5) * p.w) / n, y0, y1: y0 + H / m };
    });
  });
}

function fromSigns(B: BuildingsService, f: Facade, fronts: Frontage[], hi: number): Survey | undefined {
  if (!B.signWall) return undefined;
  const yaw = yawFromDir(f.out[0], f.out[1]), right: XZ = [f.out[1], -f.out[0]], k = right[0] * f.along[0] + right[1] * f.along[1] > 0 ? 1 : -1;
  const panes: Pane[] = [];
  let top: number | undefined;
  const covered: [number, number][] = [];
  for (const u of [0, -f.width / 3, f.width / 3]) {
    if (covered.some(([a, b]) => u > a && u < b)) continue;
    const mid = f.base + Math.min(2, f.height / 2);
    const w = quiet(() => B.signWall!(f.building.id, { center: P(f, u, 0), yaw, width: f.width + 6 }, fronts, mid - (hi - mid), hi));
    if (!w) continue;
    const a = u + k * w.s0, b = u + k * w.s1;
    covered.push([Math.min(a, b), Math.max(a, b)]);
    top = Math.max(top ?? -Infinity, w.top);
    for (const p of w.panes) {
      const c = (p.s0 + p.s1) / 2;
      if (c < w.s0 - 0.2 || c > w.s1 + 0.2) continue;
      panes.push({ u: u + k * c, o: 0, w: p.s1 - p.s0, y0: p.y0 + 0.08, y1: p.y1 - 0.06 });
    }
  }
  return top === undefined ? undefined : { panes, top };
}

function fromGenerator(ctx: Ctx, f: Facade, fronts: Frontage[], hi: number): Pane[] {
  const terrain = ctx.data?.terrain;
  if (!terrain || !ctx.geo?.buildingsNear) return [];
  const steps = readingFacade(surroundings(f.building, ctx.geo, ctx.data.businesses ?? [], fronts), terrain);
  let r = steps.next();
  while (!r.done) r = steps.next();
  const out: Pane[] = [];
  for (const g of r.value ?? []) {
    if (g.kind === 'deck' || g.y0 > hi || !faces(f, g.n)) continue;
    const o = (O(f, g.a) + O(f, g.b)) / 2, edge = f.width / 2 + 3;
    let a = Math.min(U(f, g.a), U(f, g.b)), b = Math.max(U(f, g.a), U(f, g.b));
    if (Math.abs(o) > 1.5 || b < -edge || a > edge) continue;
    if (b - a > 6) { a = Math.max(a, -edge); b = Math.min(b, edge); }
    out.push({ u: (a + b) / 2, o, w: b - a, y0: g.y0, y1: g.y1 });
  }
  return out;
}

function fromGround(B: BuildingsService, f: Facade): Pane[] {
  const out: Pane[] = [];
  for (const w of quiet(() => B.groundWalls?.(f.building.id)) ?? []) {
    if (!faces(f, w.normal) || Math.abs(O(f, w.at)) > 1) continue;
    for (const q of w.use) {
      if (q.kind !== 'window' || q.y0 < -1e3) continue;
      const s = (q.s0 + q.s1) / 2, c: XZ = [w.at[0] + w.dir[0] * s, w.at[1] + w.dir[1] * s], u = U(f, c);
      if (Math.abs(u) <= f.width / 2 + 3) out.push({ u, o: O(f, c), w: q.s1 - q.s0, y0: q.y0 + 0.12, y1: q.y1 - 0.1 });
    }
  }
  return out;
}

function survey(ctx: Ctx, B: BuildingsService, f: Facade, want: number): Survey {
  let s = surveys.get(f);
  if (s) return s;
  const fronts = frontsOf(ctx, f.building.id), hi = Math.min(f.base + f.height + 0.5, Math.max(f.base + 22, want + 6));
  const signed = fromSigns(B, f, fronts, hi);
  let panes = signed?.panes ?? [];
  if (signed) panes = [...panes, ...(quiet(() => raisedPanes(B, f, fronts, hi)) ?? [])];
  if (!signed) panes = quiet(() => fromGenerator(ctx, f, fronts, hi)) ?? [];
  if (!panes.length) panes = fromGround(B, f);
  for (const fr of fronts) {
    if (!faces(f, yawForward(fr.yaw)) || Math.abs(O(f, fr.center)) > 1.5) continue;
    const y = (fr as Frontage & { y?: number }).y ?? f.base, u = U(f, fr.center);
    if (Math.abs(u) < f.width / 2 + fr.width / 2) panes = [...panes, { u, o: O(f, fr.center), w: Math.max(1, fr.width - 0.8), y0: y + 0.5, y1: y + 2.8 }];
  }
  s = { panes: tidy(panes, f.width / 2 + 3), top: signed?.top };
  if (!s.panes.length) s.sill = quiet(() => B.groundFloor?.(f.building.id, { center: f.at, yaw: yawFromDir(f.out[0], f.out[1]), width: f.width }, fronts, f.base + f.height))?.sill;
  surveys.set(f, s);
  return s;
}

function toWindow(ctx: Ctx, B: BuildingsService, f: Facade, spec: SpotSpec, others: Snapped[]): Snapped | null {
  const u = U(f, spec.at), y = (spec.base ?? f.base) + spec.up, s = survey(ctx, B, f, y);
  let best: Snapped | null = null, low = Infinity;
  const kept = !!frontShop(f), edge = kept ? f.width / 2 - 0.4 : f.width / 2 + 1.5, ground = kept && spec.up < 3;
  if (ground && f.width < 10) return null;
  for (const p of s.panes) {
    const du = Math.abs(p.u - u), dy = Math.abs(p.y0 - y);
    if (du > 5 || dy > 4.5 || Math.abs(p.u) > edge) continue;
    if (kept && (p.y0 - (spec.base ?? f.base) < 3) !== ground) continue;
    const at = P(f, p.u, p.o + OUT), fy = p.y0 - 0.2;
    if (others.some((q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < 1.8 && Math.abs(q.y - fy) < 1.5)) continue;
    const cost = du + dy * 2.2;
    if (cost < low) { low = cost; best = { at, y: fy }; }
  }
  if (best || s.panes.length) return best;
  if (s.sill !== undefined && Math.abs(s.sill - y) < 2.5) return { at: [spec.at[0], spec.at[1]], y: s.sill - 0.2 };
  return null;
}

function toDoor(ctx: Ctx, B: BuildingsService, f: Facade, spec: SpotSpec): Snapped | null {
  const b: Building = f.building, u = U(f, spec.at);
  let best: Snapped | null = null, low = 6;
  const offer = (at: XZ, n: XZ, y: number) => {
    if (!faces(f, n) || Math.abs(O(f, at)) > 3.5) return;
    if (frontShop(f) && Math.abs(U(f, at)) > f.width / 2 - 0.3) return;
    const d = Math.abs(U(f, at) - u);
    if (d < low) { low = d; best = { at: [at[0] + n[0] * OUT, at[1] + n[1] * OUT], y: y + 0.3 }; }
  };
  for (const e of quiet(() => B.entrances?.(b)) ?? b.entrances ?? []) {
    if (!e?.at || e.door === 'overhead' || /garage|loading|gate/.test(e.kind ?? '') || Math.abs(U(f, e.at) - u) > 10) continue;
    const d = quiet(() => B.doorSill?.(b.id, e));
    if (d) { offer(d.at, d.face, d.y); continue; }
    const l = quiet(() => B.drawnLeaves?.(b.id, e.at, spec.at));
    if (l && l.leaf !== 'overhead') offer(l.at, yawForward(l.yaw), l.y);
  }
  for (const s of quiet(() => ctx.services.signage?.forBuilding?.(b.id)) ?? []) {
    if (s.mode !== 'full') continue;
    const d = quiet(() => s.drawnDoor);
    if (d?.drawn) offer(d.at, yawForward(d.yaw), s.y);
  }
  return best;
}

function toRoof(B: BuildingsService, f: Facade, spec: SpotSpec): Snapped | null {
  if (!B.roofHeight) return null;
  const u = U(f, spec.at), o = Math.min(-0.8, O(f, spec.at)), eaves = f.base + f.height;
  for (const [du, d] of [[0, 0], [0, -1.5], [2, 0], [-2, 0], [0, -3]]) {
    const at = P(f, u + du, o + d), y = quiet(() => B.roofHeight!(at[0], at[1]));
    if (y !== undefined && y > eaves - 2.5 && y < eaves + 12) return { at, y: y - 0.2 };
  }
  return null;
}

export function snap(ctx: Ctx, spec: SpotSpec): Snapped | null {
  const f = spec?.facade, B = ctx?.services?.buildings;
  if (!f || !B || (spec.form !== 'window' && spec.form !== 'door' && spec.form !== 'roof')) return null;
  if (quiet(() => ctx.services.heroes?.get?.(f.building.id))?.ownsCollision) return null;
  let mine = taken.get(f);
  if (!mine) taken.set(f, (mine = new Map()));
  const key = `${spec.form}:${spec.at[0].toFixed(2)}:${spec.at[1].toFixed(2)}:${spec.up.toFixed(2)}:${spec.label}`;
  if (mine.has(key)) return mine.get(key)!;
  let got: Snapped | null = null;
  try {
    settle(B, f);
    if (spec.form === 'window') got = toWindow(ctx, B, f, spec, [...mine.values()].filter((q): q is Snapped => !!q));
    else got = spec.form === 'door' ? toDoor(ctx, B, f, spec) : toRoof(B, f, spec);
  } catch { got = null; }
  mine.set(key, got);
  return got;
}
