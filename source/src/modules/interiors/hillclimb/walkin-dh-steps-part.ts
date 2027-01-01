import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import { along, aside, point, type Crossing, type Doorway, type Part, type PartMaker } from './walkin-api.ts';
import { LEVEL } from './walkin-dh.ts';
import { barred, build, decline, fitted, frameOf, idOf, isBuilt, knownOut, listed, measureOut, moved, offerPlan, recheck, remodelled, settledAt, taken, wishOf, type Built, type Outside, type Result } from './walkin-dh-steps.ts';
import { lapsedAt } from './walkin-dh-seat-state.ts';
import { onStale } from './walkin-dh-merge-live.ts';
import { stairs } from './walkin-dh-view-hook.ts';
import { fitOpening, layWay, seatLeaves, stands, straighten, type Fit } from './walkin-dh-steps-way.ts';
import { Plan } from './walkin-cross-fit.ts';
import { solidOf } from './walkin-cross-parts.ts';
import { entryOf, prepareOpening } from './walkin-leaf.ts';
import { fin } from './walkin-leaf-hint.ts';
import { overFill } from './walkin-rest-authored-fill.ts';
import { fillOf } from './walkin-rest-authored-plan.ts';

type Any = any;
interface Core { rowFits?: Map<Doorway, Fit & { load: Load }>; rows?: Map<object, Doorway[]>; fitOutside?(f: Fit): boolean; fit?: Fit | null }

const SLICE = 2, RUSH = 6;
const HOLD = 0.6;

interface Job { fit: Fit & { load: Load }; steps: Steps<Result> | null; res: Result | null; wait: boolean; laid: unknown; tries: number; undo?: () => void }

const make: PartMaker = (w): Part | null => {
  const ctx = w.ctx, core = w as unknown as Core;
  if (!ctx.scene || !ctx.physics || ctx.config?.capture) return null;
  offerPlan();
  const jobs = new Map<Doorway, Job>();
  const outs = new Map<Doorway, Outside>();
  const stats = { built: 0, ms: 0, worst: 0, off: false };
  let look = 0, now: Job | null = null, seen = 0;

  const fitOf = (d: Doorway) => { for (const f of core.rowFits?.values() ?? []) if (f.door === d) return f; return null; };
  const laneOf = (k: Doorway) => Math.max(0, core.rows?.get(k.exit)?.indexOf(k) ?? 0);
  const siteOf = (d: Doorway, load: Load): Any => {
    const sh = w.shell as Any;
    if (!sh) return null;
    if (sh.site && w.now?.door === d) return sh.site;
    for (const j of sh.jobs?.values?.() ?? []) if (j.door === d && j.load === load) return j.site;
    return null;
  };

  const level = (d: Doorway) => {
    const b = (ctx.services.player as unknown as { body?: { floorAt?(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null } }).body;
    if (!b?.floorAt || Math.abs(d.in.y - d.at.y) > 0.03) return false;
    for (const a of [0.3, 0.9]) {
      const p = point(d, a), g = b.floorAt(p.x, d.in.y + 0.5, p.z, 1, GROUP.ground | GROUP.static);
      if (!g || Math.abs(g.y - d.in.y) > 0.03) return false;
    }
    return true;
  };
  const jobOf = (d: Doorway) => { for (const j of jobs.values()) if (j.fit.door === d) return j; return null; };
  const drop = (j: Job) => { j.undo?.(); j.undo = undefined; if (isBuilt(j.res)) j.res.dispose(); j.res = null; j.steps = null; if (now === j) now = null; };

  const begin = (j: Job) => {
    const F = j.fit, d = F.door;
    let out = outs.get(F.key);
    if (!w.owner.inside && !w.owner.hero) {
      const p = ctx.services.player.position;
      if (Math.hypot(p.x - d.at.x, p.z - d.at.z) > 30) return false;
      if (!F.fitted && !core.fitOutside?.(F)) { if (++j.tries > 3) { j.res = { why: 'no room outside' }; j.wait = false; } return false; }
      recheck(ctx, d, true);
      const e = entryOf(d, F.load), f = frameOf(d, e);
      out = measureOut(ctx, f, d.out, (e?.opening?.width ?? d.width) / 2) ?? undefined;
      if (out) outs.set(F.key, out);
    }
    if (!out) {
      const told = listed(d, laneOf(F.key)), wish = wishOf(d), y = wish.outY ?? knownOut(d, laneOf(F.key)) ?? told?.outY;
      if (y === undefined) return false;
      out = { y, front: 0, run: told?.outRun || 3, prof: [], walled: [false, false] };
    }
    const s = siteOf(d, F.load), D = s?.fit?.door;
    j.steps = build(ctx, d, F.load, { id: idOf(F.key, laneOf(F.key)), out, gate: D && (s.fit.seen || D.front - D.back > 0.01) ? { front: D.front, back: D.back, s0: D.s0, s1: D.s1, y1: D.y1, ...s.axes } : null });
    j.wait = false;
    return true;
  };

  const work = (j: Job, ms: number) => {
    if (!j.steps) return;
    const t0 = performance.now();
    try {
      do {
        const r = j.steps.next();
        if (r.done) { done(j, r.value); break; }
      } while (performance.now() - t0 < ms);
    } catch (e) { console.warn('[walkin] steps', e); j.steps = null; j.res = { why: 'error' }; }
    stats.worst = Math.max(stats.worst, performance.now() - t0);
  };

  const done = (j: Job, r: Result) => {
    j.steps = null; j.res = r;
    if (log.size < 400) log.set(idOf(j.fit.key, laneOf(j.fit.key)), info(j));
    if (!isBuilt(r)) {
      const told = listed(j.fit.door, laneOf(j.fit.key));
      if (told && r.why !== 'built by another' && r.why !== 'declined' && !taken(j.fit.door, told.id) && Math.abs(told.inY - told.outY) > LEVEL) j.undo = decline(told);
      return;
    }
    stats.built++; stats.ms += r.ms;
    dress(j, r);
  };

  const spot = (F: Fit & { load: Load }, p: V3): V3 | null => {
    const d = F.door, a = along(d, p.x, p.z);
    if (a > 0) {
      const b = (ctx.services.player as unknown as { body: { floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null; free(x: number, y: number, z: number, mask?: number): boolean } }).body;
      if (w.owner.inside) return null;
      const g = b.floorAt(p.x, p.y + 0.4, p.z, 0.8, GROUP.ground | GROUP.static);
      return g && b.free(p.x, g.y, p.z, GROUP.ground | GROUP.static | GROUP.prop) ? { x: p.x, y: g.y, z: p.z } : null;
    }
    const s = aside(d, p.x, p.z), P = new Plan(d, solidOf(F.load), p.y, a - 0.3, a + 0.3, s - 0.3, s + 0.3), c = P.cell(a, s);
    return P.open(c, 0.28) && Math.abs(P.floor[c] - p.y) < 0.3 ? { x: p.x, y: P.floor[c], z: p.z } : null;
  };

  const dress = (j: Job, B: Built) => {
    const F = j.fit, L = B.layout;
    if (j.laid !== F.way.a) {
      if (B.straight) straighten(F, B.frame, L, (p) => spot(F, p));
      if (!moved()) layWay(F, B.frame, L);
      j.laid = F.way.a;
    }
    if (fitted()) return;
    const e = entryOf(F.door, F.load);
    if (e?.rig && e.opening && L.kind !== 'sill') seatLeaves(e.rig as Any, e.opening.floor, B.frame.y + L.sillY, e.opening.top);
    const s = siteOf(F.door, F.load);
    if (s) fitOpening(s, B.frame, L);
  };

  const follow = (j: Job) => {
    const B = j.res;
    if (!isBuilt(B)) return;
    const c = w.now, h = B.door.hero, here = c?.door === j.fit.door, L = B.layout;
    if (stats.off) { B.show(false); B.solid(false); return; }
    const occupied = w.owner.hero === h && !!h.cols?.length;
    if (L.side === 'in') {
      B.show(!!B.load.group.parent && (occupied || c?.load === B.load));
      if (occupied && fillOf(B.door.spec.id, B.door.exit.id, wishOf(B.door))) {
        const P = ctx.services.player as unknown as { position: V3; body?: { place?(x: number, y: number, z: number): void } }, q = P.position, y = overFill(B.frame, L, q);
        if (y !== undefined) { P.body?.place?.(q.x, y, q.z); q.y = y; }
      }
      B.solid(occupied);
      const e = ctx.camera?.position;
      B.eye(occupied && (!e || (e.x - B.frame.x) * B.frame.nx + (e.z - B.frame.z) * B.frame.nz < 0));
    } else {
      const p = ctx.services.player.position, on = B.shown && !c?.inside && !occupied && stands(B.frame, L, p, 0.5);
      const open = here && (c!.inside || c!.open > 0 || B.shown);
      B.show(open || on);
      B.solid((open || on) && !occupied);
    }
  };

  const reset = () => { for (const j of jobs.values()) drop(j); jobs.clear(); now = null; };
  onStale((interior, exit) => {
    for (const [k, j] of jobs) if (k.spec.id === interior && k.exit.id === exit) {
      const keep = j === now;
      drop(j); outs.delete(k);
      if (keep) { now = j; j.res = { why: 'exterior rebuilt' }; } else jobs.delete(k);
    }
  });

  const log = new Map<string, object>();
  const info = (j: Job) => {
    const r = j.res, q = (v: number) => Math.round(v * 100) / 100;
    if (!r) return { why: 'pending' };
    if (!isBuilt(r)) return { why: r.why, ...(r.rise !== undefined && { rise: q(r.rise) }) };
    const L = r.layout;
    return { id: r.id, kind: L.kind, side: L.through ? 'passage' : L.side, sunk: L.sunk && !L.through, rise: q(L.inY - L.outY), n: L.n, riser: q(L.riser), tread: q(L.tread), landing: q(L.landing), width: q(L.s1 - L.s0), reach: q(Math.max(L.a1, -L.a0)), ...(L.tight && { tight: true }), look: r.look, ms: q(r.ms), shown: r.shown, at: q(along(j.fit.door, r.frame.x, r.frame.z)) };
  };

  const part: Part & { steps: unknown } = {
    readying(d, load) {
      const F = fitOf(d);
      if (!F) return;
      const old = jobs.get(F.key);
      if (old) drop(old);
      const p = ctx.services.player?.position;
      recheck(ctx, d, !!p && !w.owner.inside && !w.owner.hero && Math.hypot(p.x - d.at.x, p.z - d.at.z) < 30);
      const lane = laneOf(F.key), told = remodelled(d) ? null : listed(d, lane), wish = wishOf(d), known = outs.get(F.key), out = wish.outY ?? knownOut(d, lane) ?? told?.outY;
      const guess = (wish.inY ?? told?.inY ?? (lapsedAt(d.spec, d.exit.id) ? d.exit.at.y : d.in.y)) - (out ?? known?.y ?? d.out.y);
      const j: Job = { fit: F, steps: null, res: null, wait: true, laid: null, tries: 0 };
      jobs.set(F.key, j);
      const no = barred(d);
      if (no) { j.wait = false; j.res = { why: no }; return; }
      if ((known || fin(out)) && settledAt(ctx, d, lane, known?.y)) { j.wait = false; j.res = { why: 'settled by authors', rise: guess }; return; }
      if ((known || fin(out)) && Math.abs(guess) <= LEVEL) { j.wait = false; j.res = { why: 'level', rise: guess }; return; }
      if (!told && !known && !F.fitted && !fin(wish.inY) && !fin(out) && !w.owner.inside && level(d)) { j.wait = false; j.res = { why: 'level' }; return; }
      const e = entryOf(d, load);
      if (e && !e.done) void prepareOpening(d, load);
    },
    hold(d, _load, waited) {
      const j = jobOf(d);
      if (!j || j.res || waited > HOLD) return false;
      if (j.wait && !begin(j)) return false;
      work(j, RUSH);
      return !j.res;
    },
    opened(c: Crossing) {
      now = jobOf(c.door);
      if (!now) return;
      if (now.wait) begin(now);
      if (now.steps) work(now, Infinity);
      if (isBuilt(now.res)) { dress(now, now.res); follow(now); }
    },
    crossing(c) {
      if (c.inside && now && isBuilt(now.res) && now.res.layout.side === 'out') now.res.solid(false);
    },
    crossed(c) {
      if (!now) return;
      if (!c.inside && now.wait && begin(now)) work(now, Infinity);
      if (isBuilt(now.res)) { dress(now, now.res); follow(now); }
    },
    update() {
      if (!now || !isBuilt(now.res)) return;
      const B = now.res;
      if (now.laid !== now.fit.way.a) dress(now, B);
      if (!fitted()) { const s = (w.shell as Any)?.site; if (s) fitOpening(s, B.frame, B.layout); }
      follow(now);
      const L = B.layout, way = now.fit.way;
      if (L.sunk && !L.through && !way.held && stands(B.frame, L, ctx.services.player.position, 0)) way.held = true;
    },
    lingers(_c, left = Infinity) {
      return left > 0 && !!now && isBuilt(now.res) && now.res.layout.sunk && !now.res.layout.through && stands(now.res.frame, now.res.layout, ctx.services.player.position, 0);
    },
    closed() { const j = now; now = null; if (j) follow(j); },
    rest: reset,
    tick(dt) {
      if (!jobs.size) return;
      for (const j of jobs.values()) {
        if (j.steps) { work(j, w.heading === j.fit.door ? RUSH : SLICE); break; }
      }
      if ((look -= dt) > 0) return;
      look = 0.25;
      if (seen !== stairs.version) {
        for (const j of jobs.values()) if (isBuilt(j.res) && taken(j.fit.door, j.res.id)) { j.res.dispose(); j.res = { why: 'built by another' }; }
        seen = stairs.version;
      }
      let began = false;
      for (const [k, j] of jobs) {
        if (j.fit.door.hero.got !== j.fit.load) { drop(j); jobs.delete(k); continue; }
        if (j.wait && !began) {
          const e = entryOf(j.fit.door, j.fit.load);
          if (!e || e.done) { began = true; begin(j); }
        }
        if (isBuilt(j.res)) { if (!fitted()) dress(j, j.res); follow(j); }
      }
    },
    steps: {
      stats, jobs,
      log,
      info(d: Doorway) { const j = jobOf(d) ?? jobs.get(d); return j ? info(j) : null; },
    },
  };
  return part;
};
export default make;
