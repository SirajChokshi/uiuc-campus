import type { RAPIER, Tag } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import { vacancyOf, type Free } from '../core/vacancy.ts';
import { REPLACED, baked, cut, type Any } from './api.ts';
import { readCell, readTerrain, treadAt, type Give, type Index, type Loose, type Solid, type Span } from './collide-format.ts';
import { PartyCuts, type PartyCut } from './collide-party.ts';
import { yields } from './collide-yield.ts';
import { inflateNow, prompt, promptIn } from './glplay-prompt.ts';

const STEP = 8, HOLD = 40;
const AHEAD = 80, KEEP = 120;
const CACHE = 4 << 20;
const BUDGET = 1.5;
const HOME_IN = 90, HOME_OUT = 110;

interface Box { x0: number; z0: number; x1: number; z1: number }
interface Item extends Box { s: Solid; layer: string; reach: number; square: boolean; c: RAPIER.Collider | null;   away: boolean }
interface Cell extends Box { span: Span; bytes: number; list: Item[] | null; job: Promise<void> | null; live: boolean }

const owner = (layer: string) => (layer === 'infra' || layer === 'cuts' ? 'world' : layer === 'rails' ? 'heroes' : layer);

const weight = (l: Item[]) => l.reduce((n, it) => n + 200 + (it.s.pos ? it.s.pos.byteLength + it.s.idx!.byteLength : 0), 0);

let ctx: Ctx, index: Index | null = null, keep = new Set<string>();
let cells: Cell[] = [], always: Item[] = [], later: Item[] = [];
let whole: Promise<ArrayBuffer> | null = null, cached = 0;
const cache = new Map<number, ArrayBuffer>();
const byId = new Map<string, Item[]>(), byHost = new Map<string, Item[]>(), gives = new Map<RAPIER.Collider, Give>(), loose = new Map<RAPIER.Collider, Loose>();
const off = new Set<string>(), hidden = new Set<string>(), fronts = new Set<string>();
let homes: { near: boolean; held: boolean; list: Item[] }[] = [], free: Free | null = null;
const party = new PartyCuts();
let last = { x: Infinity, z: Infinity }, owed = false, hooked = false;
const stats = { cells: 0, loaded: 0,   held: 0, solids: 0, standing: 0, made: 0, fetched: 0, reads: 0, hidden: 0, loadMs: 0, settleMs: 0, updateMs: 0, worstMs: 0, updates: 0 };

function refresh() {
  const w = ctx.physics.world, ts = w.timestep, n = w.numSolverIterations;
  w.timestep = 1e-5; w.numSolverIterations = 0;
  w.step();
  w.timestep = ts; w.numSolverIterations = n;
}


async function inflate(b: ArrayBuffer): Promise<Uint8Array> {
  if (prompt.on) return inflateNow(b);
  const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

async function fetchSpans(spans: Span[]): Promise<ArrayBuffer[]> {
  const out = new Array<ArrayBuffer>(spans.length), order: number[] = [];
  spans.forEach((s, i) => { const b = cache.get(s[0]); if (b) out[i] = b; else order.push(i); });
  order.sort((a, b) => spans[a][0] - spans[b][0]);
  const runs: number[][] = [];
  for (const i of order) {
    const r = runs[runs.length - 1], e = r && spans[r[r.length - 1]];
    if (e && spans[i][0] - (e[0] + e[1]) < 24576) r.push(i); else runs.push([i]);
  }
  await Promise.all(runs.map(async (r) => {
    const from = spans[r[0]][0], e = spans[r[r.length - 1]], to = e[0] + e[1];
    let buf: ArrayBuffer, base = from;
    if (whole) { buf = await whole; base = 0; } else {
      const res = await fetch(ctx.asset('cutover/collide/cells.bin'), { headers: { Range: `bytes=${from}-${to - 1}` } });
      if (!res.ok) throw new Error(`cutover/collide/cells.bin: ${res.status}`);
      stats.reads++;
      if (res.status === 206) { buf = await res.arrayBuffer(); stats.fetched += buf.byteLength; }
      else { whole ??= res.arrayBuffer().then((b) => { stats.fetched += b.byteLength; return b; }); buf = await whole; base = 0; }
    }
    for (const i of r) out[i] = buf.slice(spans[i][0] - base, spans[i][0] - base + spans[i][1]);
    if (!whole) for (const s of index!.cells) if (s[0] >= from && s[0] + s[1] <= to && !cache.has(s[0])) { cache.set(s[0], buf.slice(s[0] - base, s[0] - base + s[1])); cached += s[1]; }
    for (const [k, b] of cache) { if (cached <= CACHE) break; cache.delete(k); cached -= b.byteLength; }
  }));
  return out;
}

const note = (m: Map<string, Item[]>, k: string, it: Item) => { const l = m.get(k); if (l) l.push(it); else m.set(k, [it]); };
const forget = (m: Map<string, Item[]>, k: string, it: Item) => { const l = m.get(k); if (!l) return; const i = l.indexOf(it); if (i >= 0) l.splice(i, 1); if (!l.length) m.delete(k); };

function items(list: Solid[]): Item[] {
  const out: Item[] = [];
  for (const s of list) {
    const L = index!.layers[s.layer];
    if (keep.has(owner(L.name))) continue;
    const it: Item = { s, layer: L.name, reach: L.reach, square: L.name === 'infra' || L.name === 'streetlife', c: null, away: false, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    const o = s.box ?? s.cyl;
    if (o) { const r = s.box ? Math.hypot(o[3], o[5]) : o[3]; it.x0 = o[0] - r; it.x1 = o[0] + r; it.z0 = o[2] - r; it.z1 = o[2] + r; }
    else { const P = s.pos!; for (let i = 0; i < P.length; i += 3) { const x = P[i], z = P[i + 2]; if (x < it.x0) it.x0 = x; if (x > it.x1) it.x1 = x; if (z < it.z0) it.z0 = z; if (z > it.z1) it.z1 = z; } }
    if (s.home !== undefined) {
      const h = index!.homes[s.home];
      it.x0 = h.x - h.r; it.z0 = h.z - h.r; it.x1 = h.x + h.r; it.z1 = h.z + h.r;
      homes[s.home].list.push(it);
    } else if (L.grid) {
      const g = L.grid, wide = L.name === 'buildings', mx = (it.x0 + it.x1) / 2, mz = (it.z0 + it.z1) / 2, lo = (v: number) => Math.floor(v / g) * g;
      [it.x0, it.z0, it.x1, it.z1] = wide ? [lo(it.x0 - 8), lo(it.z0 - 8), lo(it.x1 + 8) + g, lo(it.z1 + 8) + g] : [lo(mx), lo(mz), lo(mx) + g, lo(mz) + g];
    } else if (it.square) { it.x0 = it.x1 = (it.x0 + it.x1) / 2; it.z0 = it.z1 = (it.z0 + it.z1) / 2; }
    if (s.id !== undefined) note(byId, s.id, it);
    for (const h of s.hides ?? []) note(byHost, h, it);
    out.push(it);
  }
  stats.solids += out.length;
  return out;
}

function load(want: Cell[]): Promise<void> {
  const mine = want.filter((c) => !c.list && !c.job);
  if (mine.length) {
    const got = fetchSpans(mine.map((c) => c.span));
    mine.forEach((c, i) => {
      c.job = got.then(async (b) => { c.list = items(readCell(await inflate(b[i]))); c.bytes = weight(c.list); stats.held += c.bytes; stats.loaded++; owed = true; })
        .catch((e) => { console.warn('[collide] cell unavailable', e); })
        .finally(() => { c.job = null; });
    });
  }
  return Promise.all(want.map((c) => c.job)).then(() => {});
}

function unload(c: Cell) {
  if (c.list!.some((it) => it.s.home !== undefined)) { const gone = new Set(c.list); for (const h of homes) h.list = h.list.filter((it) => !gone.has(it)); }
  for (const it of c.list!) { drop(it); if (it.s.id !== undefined) forget(byId, it.s.id, it); for (const h of it.s.hides ?? []) forget(byHost, h, it); }
  stats.solids -= c.list!.length; stats.loaded--;
  stats.held -= c.bytes; c.list = null; c.live = false;
}


const leaves = (it: Item) => !!free && !!it.c && yields(it.layer, it.s, it.c, free);

function isAway(it: Item) {
  const s = it.s;
  if (s.off || (s.id !== undefined && off.has(s.id))) return true;
  if (s.home !== undefined) { const h = homes[s.home]; if (h.held || (s.far && h.near)) return true; }
  if (s.hides) { const set = it.layer === 'signage' ? fronts : hidden; if (set.size && s.hides.some((h) => set.has(h))) return true; }
  if (it.c && party.emptied(it.c)) return true;
  if (!free || !it.c) return false;
  return leaves(it) || (!!s.item?.[6] && s.id !== undefined && !!byId.get(s.id)?.some(leaves));
}

function apply(it: Item) {
  if (!it.c) return false;
  const a = isAway(it);
  if (a === it.away) return false;
  it.away = a;
  it.c.setEnabled(!a);
  return true;
}

function make(it: Item) {
  const s = it.s, D = ctx.physics.R.ColliderDesc, b = s.box, k = s.cyl;
  const d = b ? D.cuboid(b[3], b[4], b[5]).setTranslation(b[0], b[1], b[2]).setRotation({ x: b[6], y: b[7], z: b[8], w: b[9] })
    : k ? D.cylinder(k[4], k[3]).setTranslation(k[0], k[1], k[2]) : D.trimesh(s.pos!, s.idx!);
  if (s.pose) { const p = s.pose; d.setTranslation(p[0], p[1], p[2]).setRotation({ x: p[3], y: p[4], z: p[5], w: p[6] }); }
  if (s.sensor) d.setSensor(true);
  if (s.mat) d.setFriction(s.mat[0]).setRestitution(s.mat[1]);
  const tag: Tag = { kind: s.kind, ...s.tag };
  if (s.id !== undefined) tag.id = s.id;
  if (s.treads) { const l = s.treads; tag.ref = { treadAt: (x: number, y: number, z: number) => treadAt(l, x, y, z) }; }
  const c = (it.c = ctx.physics.addStatic(d, tag));
  c.setCollisionGroups(s.groups);
  if (s.give) gives.set(c, s.give);
  if (s.loose) loose.set(c, s.loose);
  it.away = false;
  partyCut(it);
  apply(it);
  if (it.away && s.item?.[6] && s.id !== undefined) for (const o of byId.get(s.id) ?? []) apply(o);
  stats.standing++; stats.made++;
}

function partyCut(it: Item) {
  const C = party.now;
  if (!C || !it.c) return false;
  const r = it.square ? 20 : 0;
  if (it.x1 < C.box[0] - r || it.x0 > C.box[3] + r || it.z1 < C.box[2] - r || it.z0 > C.box[5] + r) return false;
  try { return party.take(it.c, it.s, it.layer, ctx.physics.R); } catch (e) { console.warn('[collide] could not cut a neighbour', e); return false; }
}

function drop(it: Item) {
  if (!it.c) return;
  gives.delete(it.c); loose.delete(it.c); party.forget(it.c);
  ctx.physics.remove(it.c); it.c = null; stats.standing--;
}

const gap = (b: Box, x: number, z: number) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
const far = (b: Item, x: number, z: number) => (b.square ? Math.max(b.x0 - x, 0, x - b.x1, b.z0 - z, z - b.z1) : gap(b, x, z));

function swapHomes(x: number, z: number) {
  let changed = false;
  index!.homes.forEach((h, i) => {
    const d = Math.hypot(x - h.x, z - h.z) - h.r, H = homes[i], near = d < (H.near ? HOME_OUT : HOME_IN);
    if (near !== H.near) { H.near = near; changed = true; }
  });
  if (changed) showHomes();
  return changed;
}

const idle = (it: Item) => it.s.home !== undefined && !it.s.far && (!homes[it.s.home].near || homes[it.s.home].held);

function showHomes() {
  for (const h of homes) for (const it of h.list) {
    if (it.s.far) apply(it);
    else if (idle(it)) drop(it);
    else if (!it.c) make(it);
  }
}

function around(x: number, z: number, until: number) {
  let changed = swapHomes(x, z), done = true;
  const want: Cell[] = [];
  for (const c of cells) {
    const d = gap(c, x, z), reach = c.span[6];
    if (!c.list) { if (d <= reach + AHEAD && !c.job) want.push(c); continue; }
    if (d > reach + AHEAD + KEEP) { unload(c); continue; }
    if (d > reach + HOLD) { if (c.live) { for (const it of c.list) drop(it); c.live = false; } continue; }
    if (d > reach && !c.live) continue;
    let any = false;
    for (const it of c.list) {
      const e = far(it, x, z);
      if (it.c) { if (e > it.reach + HOLD) drop(it); else any = true; }
      else if (e <= it.reach && !idle(it)) {
        if (done && until < Infinity && changed && performance.now() > until) done = false;
        if (done) { make(it); changed = any = true; }
      }
    }
    c.live = any;
  }
  if (want.length) void load(want);
  if (changed && until === Infinity) refresh();
  return done;
}

function fillIn() {
  if (!later.length) return;
  const have = new Set<string>(), mine = new Set(always.map((it) => it.c));
  ctx.physics.world.forEachCollider((c) => { const t = ctx.physics.tagOf(c); if (t?.id && (t.kind === 'hedge' || t.kind === 'handrail') && !mine.has(c)) have.add(`${t.kind}|${t.id}`); });
  for (const it of later) if (!have.has(`${it.s.kind}|${it.s.id}`)) { make(it); always.push(it); }
  later = [];
  refresh();
}


function mark(set: Set<string>, id: string, on: boolean) {
  if (set.has(id) === on) return false;
  if (on) set.add(id); else set.delete(id);
  stats.hidden = hidden.size;
  let changed = false;
  for (const it of byHost.get(id) ?? []) changed = apply(it) || changed;
  return changed;
}

function hook() {
  if (hooked) return;
  hooked = true;
  const S = ctx.services as Any;
  const wrap = (svc: Any, set: Set<string>) => {
    const was = svc?.setHidden;
    if (typeof was !== 'function') return;
    try { svc.setHidden = (id: string, h: boolean) => { const r = was.call(svc, id, h); if (mark(set, id, !!h)) refresh(); return r; }; } catch {   }
  };
  wrap(S.buildings, hidden); wrap(S.signage, fronts);
  if (homes.length) {
    const mine = new Set(homes.flatMap((h) => h.list.map((it) => it.c))), at = new Map(index!.homes.map((h, i) => [h.id, i]));
    ctx.physics.world.forEachCollider((c) => { const t = ctx.physics.tagOf(c), i = t?.id !== undefined ? at.get(t.id) : undefined; if (i !== undefined && !mine.has(c) && !c.parent() && (t!.kind === 'building' || t!.kind === 'home')) homes[i].held = true; });
    showHomes();
    refresh();
  }
  const ev = ctx.events as Any;
  ev.on('interior:enter', (e: Any) => { const id = e?.building?.id; if (id) { const a = mark(hidden, id, true), b = mark(fronts, id, true); if (a || b) refresh(); } });
  ev.on('interior:exit', (e: Any) => { const id = e?.building?.id; if (id) { const a = mark(hidden, id, false), b = mark(fronts, id, false); if (a || b) refresh(); } });
  const V = vacancyOf(ctx);
  free = V.now;
  V.watch((v) => {
    free = v;
    let changed = false;
    for (const c of cells) if (c.live) for (const it of c.list!) changed = apply(it) || changed;
    if (changed) refresh();
  });
}

export const collide = {
  without: '',
  async open(c: Ctx): Promise<void> {
    ctx = c;
    const t0 = performance.now();
    keep = new Set((c.config.params.get('cutkeep') ?? '').split(',').filter(Boolean));
    if (REPLACED.every((m) => keep.has(m))) return;
    if (collide.without) keep.add(collide.without);
    const I: Index = (index = await (await baked(c, 'collide/index.json')).json());
    if (I.v !== 2) throw new Error(`collision data version ${I.v}`);
    homes = I.homes.map(() => ({ near: false, held: false, list: [] }));
    cells = I.cells.map((span) => ({ span, bytes: 0, x0: span[2], z0: span[3], x1: span[4], z1: span[5], list: null, job: null, live: false }));
    stats.cells = cells.length;
    if (promptIn(c)) { whole = baked(c, 'collide/cells.bin').then((r) => r.arrayBuffer()); await whole; }
    const [x, z] = (c.config.params.get('at') ?? `${c.data.manifest.spawn.at[0]},${c.data.manifest.spawn.at[1]}`).split(',').map(Number);
    const first = load(cells.filter((k) => gap(k, x, z) <= k.span[6]));
    const [T, A] = await Promise.all((await fetchSpans([I.terrain, I.always])).map(inflate));
    if (!keep.has('world')) {
      const G = I.grid, t = c.data.terrain;
      if (t.cols !== G.cols || t.rows !== G.rows) throw new Error('collision was baked for another terrain');
      const { heights, solid } = readTerrain(T, G.cols, G.rows);
      for (let i = 0; i < heights.length; i++) t.heights[i] = heights[i];
      c.physics.ground.setShape(new c.physics.R.Heightfield(G.rows - 1, G.cols - 1, solid, { x: (G.cols - 1) * G.cell, y: 1, z: (G.rows - 1) * G.cell }));
    }
    const fixed = items(readCell(A));
    stats.held += weight(fixed);
    for (const it of fixed) { if (it.layer === 'rails') later.push(it); else { always.push(it); if (!idle(it)) make(it); } }
    refresh();
    await first;
    c.events.on('game:ready', hook);
    stats.loadMs = performance.now() - t0;
    cut.notes.collide = stats;
  },
  async settle(x: number, z: number): Promise<void> {
    if (!index) return;
    hook(); fillIn();
    await load(cells.filter((c) => gap(c, x, z) <= c.span[6]));
    const t0 = performance.now();
    around(x, z, Infinity);
    last = { x, z }; owed = false;
    stats.settleMs += performance.now() - t0;
  },
  update(x: number, z: number): void {
    if (!index) return;
    const d = Math.hypot(x - last.x, z - last.z);
    if (!owed && d < STEP) return;
    const t0 = performance.now();
    owed = false;
    owed = !around(x, z, d > 100 ? Infinity : t0 + BUDGET);
    last = { x, z };
    const ms = performance.now() - t0;
    stats.updateMs += ms; stats.updates++; if (ms > stats.worstMs) stats.worstMs = ms;
  },
  hide(id: string, on = true): void { const a = mark(hidden, id, on), b = mark(fronts, id, on); if (a || b) refresh(); },
  isHidden(id: string): boolean { return hidden.has(id); },
  release(id: string, on = true): void {
    const i = index?.homes.findIndex((h) => h.id === id) ?? -1;
    if (i < 0) return;
    homes[i].held = on;
    showHomes();
    refresh();
  },
  party(C: PartyCut): () => void {
    const set = (to: PartyCut | null) => {
      const had = party.size;
      party.give();
      party.now = to;
      let changed = had > 0;
      const each = (it: Item) => { if (!it.c) return; changed = partyCut(it) || changed; changed = apply(it) || changed; };
      for (const it of always) each(it);
      for (const c of cells) if (c.live) for (const it of c.list!) each(it);
      if (changed) refresh();
    };
    set(C);
    return () => { if (party.now === C) set(null); };
  },
  hosted(id: string): RAPIER.Collider[] { return (byHost.get(id) ?? []).flatMap((s) => (s.c ? [s.c] : [])); },
  find(id: string): RAPIER.Collider[] { return (byId.get(id) ?? []).flatMap((s) => (s.c ? [s.c] : [])); },
  setEnabled(id: string, on: boolean): void {
    if (on) off.delete(id); else off.add(id);
    for (const it of byId.get(id) ?? []) apply(it);
    if (index) refresh();
  },
  give(c: RAPIER.Collider): Give | undefined { return gives.get(c); },
  gives(): ReadonlyMap<RAPIER.Collider, Give> { return gives; },
  loose(): ReadonlyMap<RAPIER.Collider, Loose> { return loose; },
  stands(x: number, z: number): boolean {
    if (!index || Math.hypot(x - last.x, z - last.z) > STEP * 2 || owed) return false;
    for (const c of cells) if (!c.list && gap(c, x, z) <= c.span[6]) return false;
    return true;
  },
  get live(): boolean { return !!index; },
  pending(): number { let n = 0; for (const c of cells) if (c.job) n++; return n; },
  stats: (): Any => ({ ...stats }),
};
