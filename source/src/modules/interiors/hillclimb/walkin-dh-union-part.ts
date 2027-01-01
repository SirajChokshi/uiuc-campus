import type * as THREE from 'three/webgpu';
import { yawFromDir } from '../../../core/geo.ts';
import { RAPIER, refreshQueries } from '../../../core/physics.ts';
import type { Way } from '../../../core/hillclimb/walkin-way.ts';
import type { Load } from '../hero.ts';
import { atOnce, type Steps } from '../hero-pace.ts';
import type { HeroExit } from '../hero-spec.ts';
import { aside, point, type Crossing, type Doorway, type Open, type PartMaker } from './walkin-api.ts';
import { solidOf } from './walkin-cross-parts.ts';
import { SILL, steps } from './walkin-dh.ts';
import { keepClear } from './walkin-dh-ground-hook.ts';
import { fixes, MOST, ownFlight, profile } from './walkin-dh-union.ts';
import { rework, type Ask, type Made } from './walkin-dh-union-build.ts';
import { reworked } from './walkin-dh-union-hook.ts';
import { keepCuts } from './walkin-dh-union-mesh.ts';
import { setFlight } from './walkin-dh-view-hook.ts';
import { fin, hintOf, recordOf } from './walkin-leaf-hint.ts';
import { localOf, worldOf, type Frame } from './walkin-leaf-near.ts';

interface Row { f: Frame; hero: Open; load: Load; work: Steps<Made[]> | null; made: Made[]; undo: (() => void)[]; fenced: object | null }

const PAST = 0.4;

const make: PartMaker = (w) => {
  const ctx = w.ctx, core = w as unknown as { rows?: Map<HeroExit, Doorway[]> };
  const rows = new Map<Load, Map<HeroExit, Row>>();
  const rise = new WeakMap<HeroExit, number>();
  let look = 0;

  const riseOf = (d: Doorway) => {
    let r = rise.get(d.exit);
    if (r === undefined) {
      const v = d.exit && d.spec ? recordOf(d).portal.raised : 0;
      r = fin(v) && Math.abs(v) > SILL && Math.abs(v) <= MOST ? v : 0;
      if (d.exit) rise.set(d.exit, r);
    }
    return r;
  };

  const rowOf = (d: Doorway, load: Load): Row | null => {
    const r = riseOf(d);
    if (!r || !load?.group) return null;
    let by = rows.get(load);
    if (!by) {
      const mine = (by = new Map<HeroExit, Row>()), free = load.free, v = load.v;
      rows.set(load, mine);
      if (v && solidOf(load) === load) load.v = v.slice();
      load.free = () => { for (const q of mine.values()) drop(q); rows.delete(load); load.v = v; free(); };
    }
    let R = by.get(d.exit);
    if (R) return R;
    const all = core.rows?.get(d.exit) ?? [d], H = hintOf(all[0]);
    const f: Frame = { x: H.x, y: d.exit.at.y, z: H.z, nx: H.nx, nz: H.nz };
    const landing = fixes[d.spec.id]?.exits?.[d.exit.id]?.landing ?? 0.6;
    const asks: Ask[] = all.map((q, n) => { const h = hintOf(q); return { id: `${d.spec.id}:${d.exit.id}${n ? `#${n}` : ''}`, s: localOf(f, h.x, h.y, h.z)[0], width: h.width, height: h.height, dy: -r, landing, pair: (h.leaves ?? 2) > 1 }; });
    const skip = new Set<THREE.Object3D>();
    for (const [n, o] of load.nodes ?? []) if (n !== d.exit.at.level) skip.add(o);
    const undo: (() => void)[] = [], whole = solidOf(load), solid = whole === load ? load : { ...whole, fixed: true };
    R = { f, hero: d.hero, load, work: rework(load.group, skip, solid, f, asks, undo), made: [], undo, fenced: null };
    by.set(d.exit, R);
    return R;
  };
  const drop = (R: Row) => { R.work = null; R.made = []; for (const u of R.undo.splice(0).reverse()) u(); };

  const done = (R: Row, made: Made[]) => {
    R.work = null; R.made = made;
    const col = R.hero.cols?.[0];
    if (made.some((M) => M.aside) && col?.isValid() && col.shapeType() === RAPIER.ShapeType.TriMesh) { col.setShape(new RAPIER.TriMesh(R.load.v, R.load.i)); refreshQueries(ctx.physics); }
    for (const M of made) {
      const f = R.f, at = worldOf(f, M.s, 0, 0), outY = f.y + M.L.dy, base = { id: M.id, kind: 'authored' as const, x: at.x, z: at.z, nx: f.nx, nz: f.nz, width: M.half * 2, outY, inY: f.y };
      const was = steps.get(M.id), now = { ...base, outRun: 0, inRun: -M.L.end };
      steps.set(M.id, now);
      R.undo.push(() => { if (steps.get(M.id) === now) { if (was) steps.set(M.id, was); else steps.delete(M.id); } }, setFlight(ownFlight(base, M.L, M.found.f.y + M.found.y1)));
      if (M.L.dy < 0) {
        const ring = [[-1, 0], [1, 0], [1, M.L.end], [-1, M.L.end]].map(([k, t]) => { const p = worldOf(f, M.s + k * M.half, 0, t); return [p.x, p.z] as [number, number]; });
        R.undo.push(keepClear(R.hero.spec, { only: true, more: [{ outline: ring, y: outY, top: f.y + 0.5 }] }));
      }
    }
  };
  const finish = (R: Row) => {
    for (const q of rows.get(R.load)?.values() ?? []) { if (q === R) break; if (q.work && R.work) finish(q); }
    if (R.work) try { done(R, atOnce(R.work)); } catch (e) { console.warn('[walkin] steps', e); drop(R); }
    return R;
  };
  const find = (R: Row, d: Doorway) => { const s = localOf(R.f, d.at.x, d.at.y, d.at.z)[0]; return R.made.find((M) => Math.abs(M.s - s) < 0.6) ?? null; };
  const of = (d: Doorway, load: Load) => { const R = rowOf(d, load); const M = R && find(finish(R), d); return M ? { R: R!, M } : null; };

  const fence = (R: Row) => {
    const cols = R.hero.cols, ph = ctx.physics;
    if (!cols?.length || R.fenced === cols || !ph) return;
    R.fenced = cols;
    const id = R.hero.spec.b.id, yaw = yawFromDir(R.f.nx, R.f.nz);
    for (const M of R.made) for (const b of M.solid) cols.push(ph.addBox(worldOf(R.f, (b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), { x: b[3] - b[0], y: b[4] - b[1], z: b[5] - b[2] }, yaw, { kind: 'interior', id, ref: id }));
    refreshQueries(ph);
  };

  reworked.has = (d, load) => !!load?.group && riseOf(d) !== 0;
  reworked.leaves = function* (d, load) {
    const R = rowOf(d, load);
    if (!R) return null;
    try {
      while (R.work) {
        const first = [...rows.get(load)!.values()].find((q) => q.work)!;
        if (first !== R) {
          let r: IteratorResult<void, Made[]> | null = null;
          try { r = first.work!.next(); if (r.done) done(first, r.value); } catch (e) { console.warn('[walkin] steps', e); drop(first); }
          if (r && !r.done) yield;
          continue;
        }
        const r = R.work.next(); if (r.done) done(R, r.value); else yield;
      }
    } catch (e) { console.warn('[walkin] steps', e); drop(R); }
    return find(R, d)?.found ?? null;
  };
  reworked.lay = (d, load, way: Way) => {
    const hit = of(d, load);
    if (!hit) return;
    const { R, M } = hit, off = localOf(R.f, d.at.x, d.at.y, d.at.z)[2];
    const reach = -M.L.end + off + PAST, c = worldOf(R.f, M.s, 0, 0);
    d.reachIn = reach; d.in = point(d, -reach, aside(d, c.x, c.z), R.f.y);
    way.b = d.in; way.in = reach; way.m = d.at; way.half = way.halfIn = Math.max(0.05, M.half - 0.4);
    let laid: { a: Way['a']; p: Way['floor'] } | null = null;
    Object.defineProperty(way, 'floor', {
      configurable: true, enumerable: true,
      get: () => (laid?.a === way.a ? laid : (laid = { a: way.a, p: profile(M.L, R.f.y, off, -reach - 0.2, way.out + 0.2, way.a.y, way.out) })).p,
      set: (p: Way['floor']) => { laid = { a: way.a, p }; },
    });
  };

  const on = (c: Crossing) => {
    const R = rows.get(c.load)?.get(c.door.exit), M = R && find(R, c.door);
    if (!R || !M) return false;
    const p = ctx.services.player.position, [s, , t] = localOf(R.f, p.x, p.y, p.z);
    return t < 0.2 && t > M.L.end - 0.2 && Math.abs(s - M.s) < M.half + 0.1;
  };

  return {
    fitted(d, load) {
      const hit = of(d, load);
      if (!hit) return d;
      d.at = { ...d.at, y: hit.R.f.y + hit.M.L.dy };
      d.how = 'walk';
      return d;
    },
    opened(c) { const R = rows.get(c.load)?.get(c.door.exit); if (R) fence(R); },
    crossed(c) { const by = rows.get(c.load); if (by && c.inside) for (const R of by.values()) fence(R); },
    lingers: (c) => on(c),
    tick(dt) {
      if (!rows.size) return;
      keepCuts();
      if ((look -= dt) > 0) return;
      look = 0.5;
      const h = w.owner.hero, by = h?.got && rows.get(h.got);
      if (by) for (const R of by.values()) fence(R);
    },
  };
};
export default make;
