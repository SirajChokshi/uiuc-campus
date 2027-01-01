import { planned } from '../infra/bridges/index.ts';
import { PARTS } from '../infra/parts.ts';
import { creeksOf } from '../creek/index.ts';
import { exitFloor } from '../creek/escape.ts';
import { layTerraces } from '../creek/fix-walls.ts';
import type { TreeEdit } from '../creek/greenery.ts';
import { deckGone, heldBy, hold } from '../creek/held.ts';
import { Walks } from '../creek/walks.ts';
import { graves } from '../infra/cemetery/index.ts';
import { WORKS } from '../infra/construction/index.ts';
import { works } from '../infra/earthworks/index.ts';
import { layouts } from '../infra/industry/layout.ts';
import type { InfraPlan } from '../infra/plan.ts';
import type { InfraInput } from '../infra/types.ts';
import type { Model } from '../model.ts';
import { railDeck } from '../nport1/decks.ts';
import { looseOf } from '../nport1/loose-infra.ts';
import { drawAlone } from '../nport1/loose-infra-view.ts';
import { watersOf } from '../realism/water-site.ts';
import { lerp } from '../util.ts';
import { decode, encode } from './wplan-codec.ts';
import { Snapshot } from './wplan-diff.ts';
import { printOf, treeKey, type Baked, type BakedCreek, type BakedPatch, type Op, type Sampled, type Under } from './wplan-restore.ts';

type Any = any;
const KNOWN = new Set(['fuel', 'bridges', 'earthworks', 'rail', 'power', 'construction', 'industry', 'creek', 'cemetery', 'grounds', 'signwalls']);
const STEP = 0.2;

function sampled(q: Any): Sampled {
  const { minX, minZ, maxX, maxZ } = q.b, w = Math.ceil((maxX - minX) / STEP) + 1, h = Math.ceil((maxZ - minZ) / STEP) + 1, at = new Uint8Array(w * h), keys: (string | undefined)[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = q.finishAt(minX + (i + 0.5) * STEP, minZ + (j + 0.5) * STEP).ground;
    let n = keys.indexOf(k);
    if (n < 0) n = keys.push(k) - 1;
    at[j * w + i] = n;
  }
  return { x0: minX, z0: minZ, step: STEP, w, h, at, keys };
}

function underOf(q: Any): Under | undefined {
  if (typeof q.spec.y !== 'function' || q.level === q.level) return undefined;
  const { minX, minZ, maxX, maxZ } = q.b, step = Math.max(0.1, Math.sqrt(((maxX - minX) * (maxZ - minZ)) / 250000));
  const w = Math.ceil((maxX - minX) / step) + 2, h = Math.ceil((maxZ - minZ) / step) + 2, gap = new Uint8Array(w * h);
  let any = false;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = minX + i * step, z = minZ + j * step;
    for (const [dx, dz] of [[0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5]]) { const u = x + dx * step, v = z + dz * step; if (q.has(u, v) && q.on(u, v) === -Infinity) { gap[j * w + i] = 1; any = true; break; } }
  }
  if (!any) return undefined;
  const y = new Float32Array(w * h).fill(q.lo);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let near = false;
    for (let b = Math.max(0, j - 1); b <= Math.min(h - 1, j + 1) && !near; b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) if (gap[b * w + a]) { near = true; break; }
    if (near) { const v = q.spec.y(minX + i * step, minZ + j * step); if (Number.isFinite(v)) y[j * w + i] = v; }
  }
  return { x0: minX, z0: minZ, step, w, h, y };
}

const index = <T>(l: T[]) => { const m = new Map(l.map((v, i) => [v, i])); return (v: T) => { const i = m.get(v); if (i === undefined) throw new Error('wplan: unknown object'); return i; }; };

export const opened = (filed: Any[]): [Any, number, number][] => filed.find((l) => Array.isArray(l) && l.length && l.every((g) => Array.isArray(g) && g.length === 3 && g[0]?.line && typeof g[1] === 'number' && typeof g[2] === 'number')) ?? [];

export function recorder(M: Model, input: InfraInput) {
  const print = printOf(M, input), snap = new Snapshot(M), joined: Walks[] = [];
  const filed: Any[] = [], set = WeakMap.prototype.set;
  WeakMap.prototype.set = function (k: Any, v: Any) { if (k === M.L) filed.push(v); return set.call(this, k, v); };
  const join = Walks.prototype.join;
  Walks.prototype.join = function (w: Walks) { if (!joined.includes(this)) joined.push(this); join.call(this, w); };
  let walks: Walks | undefined;
  const add = Walks.prototype.add;
  Walks.prototype.add = function (pos, idx) { walks = this; add.call(this, pos, idx); };

  return (p: InfraPlan) => {
    Walks.prototype.join = join; Walks.prototype.add = add; WeakMap.prototype.set = set;
    const odd = PARTS.filter((q) => !KNOWN.has(q.name));
    if (odd.length) throw new Error(`wplan: unknown parts ${odd.map((q) => q.name)}`);
    if (p.failed.length) throw new Error(`wplan: ${p.failed} failed to plan`);
    const changes = snap.changes(), st = index(M.L.streets), all = index<object>([...M.F.items, ...M.F.barriers]), item = index(M.F.items);
    const kinds: string[] = [], D = new Float64Array(p.bodies.length * 9), meshes: number[] = [], loose: Baked['loose'] = [];
    let np = 0, ni = 0;
    const soups = p.bodies.map((b) => (b.type === 'mesh' ? b.make() : null));
    for (const s of soups) if (s) { np += s.pos.length; ni += s.idx.length; }
    const pos = new Float32Array(np), idx = new Uint32Array(ni);
    np = ni = 0;
    p.bodies.forEach((b, i) => {
      let k = kinds.indexOf(b.kind);
      if (k < 0) k = kinds.push(b.kind) - 1;
      const s = soups[i];
      if (b.type === 'box') D.set([0, b.x, b.y, b.z, b.w, b.h, b.d, b.yaw, k], i * 9);
      else if (b.type === 'post') D.set([1, b.x, b.y, b.z, b.r, b.h, 0, 0, k], i * 9);
      else { D.set([2, b.x, 0, b.z, +b.walk, 0, 0, 0, k], i * 9); meshes.push(np, ni); pos.set(s!.pos, np); idx.set(s!.idx, ni); np += s!.pos.length; ni += s!.idx.length; }
      const l = looseOf(b);
      if (l) { const { draw: _, ...rest } = l; loose.push([i, rest, [drawAlone(M.t, p.quality, l, 0), drawAlone(M.t, p.quality, l, 1)]]); }
    });
    meshes.push(np, ni);

    const decks: Baked['decks'] = [];
    M.L.streets.forEach((s, i) => {
      const e = s.e;
      if (e.cls !== 'rail' || !e.bridge || e.hidden || s.terraced || !s.prof) return;
      const a = s.end[0].trim, b = e.line.len - s.end[1].trim;
      if (b - a < 0.5) return;
      const n = Math.ceil((b - a) / 32);
      for (let k = 0; k < n; k++) {
        const s0 = lerp(a, b, k / n), s1 = lerp(a, b, (k + 1) / n), g: number[] = [], w: number[] = [];
        const into = (o: number[]) => ({ quad: (...q: number[][]) => { for (const v of q) o.push(v[0], v[1], v[2]); } });
        if (railDeck(M, s, s0, s1, into(g), into(w))) decks.push([i, s0, { ground: Float64Array.from(g), walls: Float64Array.from(w) }]);
      }
    });
    const corners = opened(filed).map(([c, a, b]): [number, number, number, number] => { const j = M.L.junctions.findIndex((q) => q.corners.includes(c)); return [j, M.L.junctions[j].corners.indexOf(c), a, b]; });

    const A = planned.get(p)?.atlas, S = WORKS.get(p), E = works.get(p), I = layouts.get(p), G = graves.get(p);
    const views: Baked['views'] = {};
    if (A) views.atlas = { cells: A.cells, h: A.h };
    if (S) views.sites = { sites: S.sites.length ? [{}] : [], boards: S.boards };
    if (E) views.works = { banks: E.banks.filter((b) => b.bed.laid).map((b) => ({ bed: { laid: b.bed.laid, lesser: b.bed.lesser, tint: b.bed.tint } })), verges: E.banks.length || E.verges.length ? [{}] : [], guards: [] };
    if (I) views.industry = { plumes: I.plumes, covered: I.covered };
    if (G) views.graves = G.cells;

    const held: number[] = [];
    let tended = false;
    let creek: BakedCreek | null = null;
    const C = creeksOf(M), H = heldBy(M);
    if (C?.built.length && H) {
      if (C.failed.length) throw new Error(`wplan: creek ${C.failed} failed`);
      const F = C.field, settled = F.any || C.built.some((c) => c.walks.any);
      const own = new Set(C.built.map((c) => c.walks));
      let W = joined.find((w) => !own.has(w)) ?? (walks && !own.has(walks) ? walks : undefined);
      if (settled && !W) { W = new Walks(); for (const e of C.exits) { const m = exitFloor(e); W.add(m.pos, m.idx); } }
      const patches = F.patches.map((q: Any): BakedPatch => {
        const { ring, cutPaths, trees, key, y } = q.spec, fn = typeof q.spec.finish === 'function', under = underOf(q);
        return { ...(under && { under }), ring: q.ring, cells: q.cells.map((c: Any) => [c.ring, c.y0]), pos: Float64Array.from(q.pos), idx: Uint32Array.from(q.idx), level: q.level,
          spec: { ring, ...(cutPaths !== undefined && { cutPaths }), ...(trees !== undefined && { trees }), ...(key !== undefined && { key }), ...(typeof y === 'number' && { y }) },
          ...(fn && key === undefined ? { sampled: sampled(q) } : { ground: fn ? undefined : q.finishAt(0, 0).ground }) };
      });
      const { edits, seat: _s, floor: _f, ...green } = C.green;
      const kept = edits.map((e) => {
        const trees = new Map<string, Op[]>(), f = e.f;
        e.f = (t: TreeEdit) => {
          const ops: Op[] = [];
          tended = true;
          trees.set(treeKey(t), ops);
          f({ ...t, remove: () => { ops.push(['remove']); t.remove(); },
            move: (x, z, y = e.ground(x, z)) => { ops.push(['move', x, z, y]); t.move(x, z, y); },
            replace: (o) => { ops.push(['replace', { ...o }]); t.replace(o); },
            add: (x, z, o = {}) => { const r = { ...o, y: o.y ?? e.ground(x, z) }; ops.push(['add', x, z, r]); t.add(x, z, r); } });
          if (!ops.length) trees.delete(treeKey(t));
        };
        return { b: e.b, trees };
      });
      hold(M, { ...H, terraces: (x, z) => { const r = H.terraces(x, z); if (r) held.push(x, z); return r; } });
      creek = {
        list: F.list.map((B) => ({ S: { key: B.S.key, reach: { speed: B.S.reach.speed, ways: B.S.reach.ways } }, seg: { water: B.seg.water?.speed === undefined ? undefined : { speed: B.seg.water.speed } }, b: B.b,
          secs: B.secs.map((q) => ({ st: { x: q.st.x, z: q.st.z, nx: q.st.nx, nz: q.st.nz, pond: q.st.pond }, s: q.s, level: q.level, seam: q.seam, halves: q.halves.map((h) => ({ side: h.side, edge: h.edge, o: h.o, y: h.y })) })) })),
        patches, walks: settled ? { pos: Float64Array.from((W as Any)?.P ?? []), idx: Uint32Array.from(((W as Any)?.I ?? []).map((i: number) => i / 3)) } : null,
        moves: C.built.flatMap((c) => c.moves), gone: C.built.flatMap((c) => c.gone).map(item), held: new Float64Array(0), green: { ...green, edits: kept },
      };
    }
    const B: Baked = { print, changes, dropped: M.L.streets.flatMap((s, i) => (deckGone(s) ? [i] : [])), corners, jobs: [...p.jobs.keys()], bodies: D, kinds, meshes: Uint32Array.from(meshes), pos, idx, loose,
      lights: p.lights, models: p.models, bare: p.bare, structures: p.structures, hidden: [...p.took.hidden].map(all), cleared: [...p.took.cleared].map(all), decks, views, creek };
    const early = encode(B);
    return {
      B,
      get tended() { return tended || !creek?.green.edits.length; },
      finish(drawn: number[]) {
        const out = decode<Baked>(early.buffer as ArrayBuffer);
        if (creek && out.creek) {
          const Wt = watersOf(M);
          if (!held.length && Wt.bodies.some((b) => b.terraces)) layTerraces(Wt, new Set(drawn), []);
          out.creek.held = Float64Array.from(held);
          out.creek.green.edits = creek.green.edits;
        }
        return encode(out);
      },
    };
  };
}
