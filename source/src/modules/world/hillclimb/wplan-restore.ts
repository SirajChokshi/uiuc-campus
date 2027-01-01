import type { Bounds, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Structure } from '../api.ts';
import { Field, type Built } from '../creek/field.ts';
import { offerGreenery, type Greenery, type Species, type TreeEdit } from '../creek/greenery.ts';
import { dropDeck, furnish, hold } from '../creek/held.ts';
import { openFor } from '../creek/openings.ts';
import { Patch, type Reshape } from '../creek/patch.ts';
import { Walks } from '../creek/walks.ts';
import { openGround } from '../cuts/collide.ts';
import type { Cuts } from '../cuts/plan.ts';
import { cellOf, type Cell } from '../cuts/shape.ts';
import { planned, type Bridges } from '../infra/bridges/index.ts';
import { graves, type Cell as GraveCell } from '../infra/cemetery/index.ts';
import { WORKS, type Works as Sites } from '../infra/construction/index.ts';
import { works, type Works } from '../infra/earthworks/index.ts';
import { layouts } from '../infra/industry/layout.ts';
import { InfraPlan } from '../infra/plan.ts';
import type { Body, InfraInput, Job, Light, Placed } from '../infra/types.ts';
import type { PartView } from '../infra/view.ts';
import type { Street } from '../layout.ts';
import type { MeshData } from '../mesh.ts';
import type { Model } from '../model.ts';
import { loosen, type LooseBody } from '../nport1/loose-infra.ts';
import type { Move } from '../pathclear/apply.ts';
import type { Barrier, Item } from '../props.ts';
import { Grid } from '../util.ts';
import { prepare, type Change } from './wplan-diff.ts';
import { keepAlone, keepDecks, type Alone, type DeckQuads } from './wplan-state.ts';

export type Op = ['remove'] | ['move', number, number, number] | ['replace', { species?: Species; height?: number }] | ['add', number, number, { species?: Species; height?: number; y: number }];
export interface Sampled { x0: number; z0: number; step: number; w: number; h: number; at: Uint8Array; keys: (string | undefined)[] }
export interface BakedPatch { ring: XZ[]; cells: [XZ[], number][]; pos: Float64Array; idx: Uint32Array; level: number; spec: Omit<Reshape, 'y' | 'finish' | 'pos' | 'idx' | 'edge' | 'fill'>; ground?: string; sampled?: Sampled; under?: Under }
export interface Under { x0: number; z0: number; step: number; w: number; h: number; y: Float32Array }
export interface BakedCreek {
  list: { S: unknown; seg: unknown; secs: unknown[]; b: Bounds }[];
  patches: BakedPatch[];
  walks: { pos: Float64Array; idx: Uint32Array } | null;
  moves: Move[]; gone: number[];
  held: Float64Array;
  green: Omit<Greenery, 'edits' | 'seat' | 'floor'> & { edits: { b: Bounds; trees: Map<string, Op[]> }[] };
}
export interface Baked {
  print: string;
  changes: Change[];
  dropped: number[];
  corners: [number, number, number, number][];
  jobs: number[];
  bodies: Float64Array; kinds: string[];
  meshes: Uint32Array; pos: Float32Array; idx: Uint32Array;
  loose: [number, Omit<LooseBody, 'draw'>, [Alone<MeshData>, Alone<MeshData>]][];
  lights: Light[]; models: Map<string, Placed[]>; bare: XZ[][][]; structures: Structure[];
  hidden: number[]; cleared: number[];
  decks: [number, number, DeckQuads][];
  views: { atlas?: unknown; sites?: unknown; works?: unknown; industry?: unknown; graves?: GraveCell[] };
  creek: BakedCreek | null;
}

export function printOf(M: Model, input: InfraInput) {
  let h = 0x811c9dc5 | 0;
  const mix = (v: number) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 0x01000193); h ^= h >>> 13; };
  const F = M.F;
  mix(F.items.length); mix(F.barriers.length); mix(M.L.streets.length); mix(M.zones.list.length); mix(M.input.seed);
  for (const it of F.items) { mix(it.x); mix(it.z); mix(it.off ? 1 : 0); }
  for (const b of F.barriers) { mix(b.pts.length); if (b.pts[0]) { mix(b.pts[0][0]); mix(b.pts[0][1]); } mix(b.off ? 1 : 0); }
  for (const st of M.L.streets) { mix(st.e.line.len); mix(st.cuts.length); }
  for (const i of input.drawn) mix(i);
  mix(input.buildings.length); mix(M.input.assetKinds.length); mix(M.input.fuel?.length ?? 0); mix(M.cuts?.list.length ?? 0);
  return (h >>> 0).toString(16);
}

export const treeKey = (t: { id: string; x: number; z: number }) => `${t.id}@${t.x},${t.z}`;
export const spotKey = (x: number, z: number) => `${x},${z}`;

type Any = any;

function patchOf(b: BakedPatch): Patch {
  const p = Object.create(Patch.prototype) as Any, near = new Grid<Cell>(4);
  const cells = b.cells.map(([r, y]) => cellOf(r, y));
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, lo = Infinity;
  for (const [x, z] of b.ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  for (let i = 1; i < b.pos.length; i += 3) if (b.pos[i] < lo) lo = b.pos[i];
  for (const c of cells) near.addB(c, c.b);
  const S = b.sampled, finish = S ? (x: number, z: number) => ({ layer: '', ground: S.keys[S.at[Math.min(S.h - 1, Math.max(0, Math.floor((z - S.z0) / S.step))) * S.w + Math.min(S.w - 1, Math.max(0, Math.floor((x - S.x0) / S.step)))]] }) : { layer: '', ground: b.ground };
  const U = b.under, under = U && ((x: number, z: number) => {
    const u = Math.min(U.w - 1.0001, Math.max(0, (x - U.x0) / U.step)), v = Math.min(U.h - 1.0001, Math.max(0, (z - U.z0) / U.step)), i = Math.floor(u), j = Math.floor(v), k = j * U.w + i, Y = U.y;
    const a = Y[k], c = Y[k + 1], d = Y[k + U.w], e = Y[k + U.w + 1], fu = u - i, fv = v - j;
    if (Math.max(a, c, d, e) - Math.min(a, c, d, e) > 0.15) return Y[k + (fu > 0.5 ? 1 : 0) + (fv > 0.5 ? U.w : 0)];
    return (a * (1 - fu) + c * fu) * (1 - fv) + (d * (1 - fu) + e * fu) * fv;
  });
  Object.assign(p, { ring: b.ring, b: { minX: x0, minZ: z0, maxX: x1, maxZ: z1 }, cells, pos: Array.from(b.pos), idx: Array.from(b.idx), spec: { ...b.spec, finish, ...(under && { y: under }) }, rank: 0, near, lo, gx: 0, gz: 0, gw: 0, gh: 0, start: new Int32Array(1), tris: new Int32Array(0), level: b.level });
  if (b.level !== b.level) p.file();
  return p;
}

function settle(M: Model, F: Field, walks: Walks) {
  const plain = M.ground.bind(M), hit = { y: 0, key: '', st: undefined as Street | undefined };
  const boxes: { b: Bounds }[] = [...F.list, ...F.patches], reach = new Grid<Bounds>(32);
  for (const { b } of boxes) reach.addB(b, b, 1);
  const touched = (x: number, z: number) => reach.at(x, z).length > 0 || walks.near(x, z, 0);
  const ground = (x: number, z: number, near?: number) => {
    const g = plain(x, z, near), q = F.patches.length ? F.patchAt(x, z) : undefined;
    if (g.st && !(q?.spec.cutPaths && !g.st.prof)) {
      if (near === undefined || g.st.prof || near > g.y - 1.5 || near < -1000) return g;
      const y = F.floorOn(q, x, z);
      if (Number.isNaN(y) || y > g.y - 1.5) return g;
      hit.y = y; hit.key = 'water';
      return hit;
    }
    if (q) {
      const f = q.finishAt(x, z), bed = q.at(x, z), y = F.floorOn(q, x, z, bed);
      hit.y = y; hit.key = q.spec.key ?? (y > bed + 0.01 ? 'water' : f.ground ?? 'concrete');
      return hit;
    }
    const y = F.floorOn(undefined, x, z);
    if (Number.isNaN(y)) return g;
    hit.y = y; hit.key = F.key;
    return hit;
  };
  M.ground = (x, z, near) => {
    if (!touched(x, z)) return plain(x, z, near);
    const g = ground(x, z, near);
    let top = g.y;
    const y = walks.at(x, z, top, near);
    if (y > top) top = y;
    if (top === g.y) return g;
    if (top - g.y < 0.05) { g.y = top; return g; }
    hit.y = top; hit.key = 'concrete';
    return hit;
  };
  return (x: number, z: number) => {
    const g = plain(x, z);
    if (!g.st || g.st.prof || (F.patches.length && F.patchAt(x, z)?.spec.cutPaths)) return false;
    return !(walks.at(x, z, g.y) - g.y >= 0.05);
  };
}

function replay(t: TreeEdit, ops: Op[]) {
  for (const o of ops) {
    switch (o[0]) {
      case 'remove': t.remove(); break;
      case 'move': t.move(o[1], o[2], o[3]); break;
      case 'replace': t.replace(o[1]); break;
      case 'add': t.add(o[1], o[2], o[3]); break;
      default: { const never: never = o; throw never; }
    }
  }
}

const views = new WeakMap<InfraPlan, PartView>();
export const bakedCreekView = (p: InfraPlan) => views.get(p);

const creekView = (F: Field, carried?: (x: number, z: number) => boolean): PartView => ({ ctx, M }: { ctx: Ctx; M: Model }) => {
  if (!F.any) return;
  const old = M.cuts?.list.length ? M.cuts : undefined;
  openFor(M, F);
  if (!old) openGround(ctx.physics, ctx.data.terrain, F as unknown as Cuts);
  ctx.geo.openCuts((x, z) => {
    const y = old ? old.floor(x, z) : NaN;
    if (!Number.isNaN(y)) return y;
    const f = F.floor(x, z);
    if (Number.isNaN(f)) return f;
    return carried?.(x, z) ? NaN : f;
  });
};

export function restore(M: Model, input: InfraInput, B: Baked, openCorner: (L: Model['L'], c: Any, a: number, b: number) => void, make = () => new InfraPlan(M, input, [])): InfraPlan {
  if (B.print !== printOf(M, input)) throw new Error('wplan: baked for another model');
  const apply = prepare(M, B.changes), streets = M.L.streets, all: (Item | Barrier)[] = [...M.F.items, ...M.F.barriers];
  const at = <T>(l: T[], i: number) => { const v = l[i]; if (v === undefined) throw new Error('wplan: unknown index'); return v; };

  const D = B.bodies, bodies: Body[] = [];
  for (let o = 0, m = 0; o < D.length; o += 9) {
    const kind = B.kinds[D[o + 8]], x = D[o + 1], y = D[o + 2], z = D[o + 3];
    if (D[o] === 0) bodies.push({ type: 'box', x, y, z, w: D[o + 4], h: D[o + 5], d: D[o + 6], yaw: D[o + 7], kind });
    else if (D[o] === 1) bodies.push({ type: 'post', x, y, z, r: D[o + 4], h: D[o + 5], kind });
    else {
      const pos = B.pos.subarray(B.meshes[m * 2], B.meshes[m * 2 + 2]), idx = B.idx.subarray(B.meshes[m * 2 + 1], B.meshes[m * 2 + 3]);
      m++;
      bodies.push({ type: 'mesh', x, z, make: () => ({ pos: pos as unknown as number[], idx: idx as unknown as number[] }), walk: !!D[o + 4], kind });
    }
  }
  for (const [i, piece, drawn] of B.loose) { const l = { ...piece, draw: () => {} }; keepAlone(l, drawn); loosen({ bodies: [at(bodies, i)] } as InfraPlan, l); }
  const hidden = B.hidden.map((i) => at(all, i)), cleared = B.cleared.map((i) => at(all, i));

  const decks = new Map<object, Map<number, DeckQuads | null>>();
  for (const [i, s0, q] of B.decks) { const st = at(streets, i); let d = decks.get(st); if (!d) decks.set(st, (d = new Map())); d.set(s0, q); }
  const corners = B.corners.map(([j, c, a, b]) => [at(at(M.L.junctions, j).corners, c), a, b] as const);
  const dropped = B.dropped.map((i) => at(streets, i));

  let creek: () => PartView = () => () => {};
  const C = B.creek;
  if (C) {
    const F = new Field(M), gone = new Set(C.gone.map((i) => at(M.F.items, i)));
    for (const l of C.list) F.add({ S: l.S, seg: l.seg, secs: l.secs, cells: [], b: l.b, open: [false, false] } as unknown as Built);
    for (const q of C.patches) F.addPatch(patchOf(q));
    const walks = new Walks();
    if (C.walks) walks.add(C.walks.pos, C.walks.idx);
    const held = new Set<string>();
    for (let i = 0; i < C.held.length; i += 2) held.add(spotKey(C.held[i], C.held[i + 1]));
    const { edits, ...rest } = C.green;
    const G: Greenery = { ...rest, edits: edits.map((e) => ({ b: e.b, has: () => true, ground: () => NaN, f: (t) => { const ops = e.trees.get(treeKey(t)); if (ops) replay(t, ops); } })) };
    if (F.any) {
      G.floor = (x, z) => F.floor(x, z);
      if (F.patches.length) G.seat = (x, z) => { const q = F.patchAt(x, z); return q && q.spec.trees !== false ? q.at(x, z) : NaN; };
    }
    creek = () => {
      furnish(M, C.moves, gone);
      hold(M, { terraces: (x, z) => held.has(spotKey(x, z)), deck: () => false, dry: () => false });
      const carried = C.walks ? settle(M, F, walks) : undefined;
      offerGreenery(G);
      return creekView(F, carried);
    };
  }

  apply();
  for (const st of dropped) dropDeck(M, st);
  for (const [c, a, b] of corners) openCorner(M.L, c, a, b);
  keepDecks(M, decks);
  const view = creek();

  const p = make();
  for (const k of B.jobs) p.jobs.set(k, [] as Job[]);
  p.bodies = bodies; p.lights = B.lights; p.models = B.models; p.bare = B.bare; p.structures = B.structures;
  for (const it of hidden) p.took.hidden.add(it);
  for (const it of cleared) p.took.cleared.add(it);
  const V = B.views;
  if (V.atlas) planned.set(p, { all: [], atlas: V.atlas } as unknown as Bridges);
  if (V.sites) WORKS.set(p, V.sites as Sites);
  if (V.works) works.set(p, V.works as Works);
  if (V.industry) layouts.set(p, V.industry as Any);
  if (V.graves) graves.set(p, { by: new Map(), cells: V.graves });
  views.set(p, view);
  return p;
}
