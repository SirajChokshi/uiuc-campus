// Nothing is hidden until its replacement is ready, in every layer of the scenery.
//
// Each level of a road, tree, prop, sign or building is baked to draw inside its own band of distances, and each
// level is a cell of its own. When one was late, the others stopped at their edges and left a hole. Here the ready
// levels of each object cover those holes, inward and outward, and return to their baked edges once the others are
// ready. What hangs on an object, casts from it or lies on it is drawn only where that object is drawn.
//
// Only the bands of resident records change, when a cell arrives, leaves or becomes ready.
import { AROUND, LOOK, TURN, building as guardBuilding, climbLate, drawsAt as guardDrawsAt, giveBack, guardStep, handoverGuard, hiddenAt, modelAt, phaseOf, shadeOnly, solidLevel, solidPiece } from './steady-switch-guard.js';
// ?steadycover=0 leaves the engine untouched.
import { LEAVE, buildingGap, followEdge, laterFootprint as footprint, landmarkGap, keptEdge, landmarkWalls, outline, keepStretch, standing } from './steady-near-walls.js';
import { canDraw } from './steady-near-draw.js';
import { coverIndex, ownerStem, stemOf } from './steady-cover-index.js';
import { OFF, OPEN, coverBands, within } from './steady-cover-bands.js';
import { coverReady } from './steady-cover-ready.js';
import { reads as readsBands, writes as writesBands } from './steady-exit-kept.js';
import { hungTies } from './steady-shops-hang.js';
import { NONE, addScratch, addTwin, anchorIndex, dropPart, groundLeaves, instLevel, joined, leafFinder, makeUnit, partStore, staticLevel, staticPart, tagsOf, twinOf } from './steady-cover-add.js';

const IOFF = 1e9, REACH = 900, JUMP = 40;
/** Only the join of e29f857f3 and ccd313a1a has this mark. */
export const STUCK_SWITCH_KEPT_JOIN = 'stuck-switch-kept-join';
/** Only the join of 844dbe868 and 573fe9887 has this mark. */
export const STUCK_SWITCH_KEPT_FADE_JOIN = 'stuck-switch-kept-fade-join';
/** Only the join of popin-top-1, popin-top-2 and crash-top-1 on r15 has this mark. */
export const STUCK_SWITCH_RETRY_FADE_JOIN = 'stuck-switch-retry-fade-join';
/** Only the join of seamless-top-2, crash-top-1, popin-top-1 and popin-top-2 on r15 has this mark. */
export const STUCK_SWITCH_RETRY_FLUSH_JOIN = 'stuck-switch-retry-flush-join';
export const coverOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadycover') !== '0';

const q20 = (v) => Math.round(v * 20);
const spotOf = (x, z) => (q20(x) + 100000) * 200000 + q20(z) + 100000;
const nested = (u) => !!u.owner?.owner;
import { coverChanges } from './steady-cover-flush.js';

/** G: { write(id, k, near, far), send(id, k, n), inst(id, k, near, far), sendInst(id, k, n), model(id, near, far) } */
export function steadyCover(app, G) {
  if (!app.embedded || !coverOn() || app.Q?.get?.('steadycover') === '0') return null;
  const I = coverIndex(app.layers);
  if (!I.cells.length) return null;
  const R = coverReady(I.cells.length), ties = hungTies(app.layers);
  const units = new Map(), pieces = new Map(), dirty = new Set(), late = new Set(), swept = new Set(), subs = new Set(), wallSubs = new Set();
  const ofCell = I.cells.map(() => null), fading = new Set(), owed = new Set();
  const bases = new Map(), models = [], modelUsers = new Map(), keyUnits = new Map();
  R.join(app, I);
  const st = { ms: 0, maxMs: 0, writes: 0, fades: 0, holds: 0, unbuiltTimes: 0 };
  const per = I.layers.map(() => ({ held: 0, holds: 0, handed: 0, waiting: 0, orphans: 0 }));
  let moved = false, ex = NaN, ez = NaN, started = false, version = 0, ease = false;

  const stemIds = new Map(), spots = new Map();
  const stemId = (j, k) => { const q = `${j}|${k}`; let v = stemIds.get(q); if (v === undefined) stemIds.set(q, (v = stemIds.size + 1)); return v; };
  I.layers.forEach((L, j) => {
    L.j = j;
    if (L.L.materials?.length && !L.empty && !bases.has(L.base)) bases.set(L.base, L);
    for (const m of L.L.models ?? []) {
      const ls = L.empty ? [] : (m.levels ?? []).filter((l) => l.len > 0);
      let near = Infinity, far = 0;
      for (const l of ls) { near = Math.min(near, l.near ?? 0); far = Math.max(far, l.far > 0 ? l.far : OPEN); }
      models.push({ stem: stemId(j, stemOf(m)), owner: ownerStem(m) ? stemId(j, ownerStem(m)) : 0, near: ls.length ? near : 0, far: ls.length ? far : 0, n: ls.length, res: [], L, users: null });
    }
  });
  const nModels = models.length, ghosts = new Map();
  const modelOf = (m) => (m < nModels ? models[m] : ghosts.get(m));

  // ---- units
  const unit = (key, L, x, z) => {
    let u = units.get(key);
    if (!u) units.set(key, (u = make(key, L, x, z)));
    return u;
  };
  const make = makeUnit, anchorAt = anchorIndex(), cellSets = new Map(), scratch = addScratch();
  const spotUnit = (L, x, y, z, stem, shade) => {
    const k = spotOf(x, z);
    const l = spots.get(k), id = shade ? -stem : stem;
    if (l) for (let i = 0; i < l.length; i++) if (l[i].sid === id && Math.abs(l[i].y - y) < 0.05) return l[i];
    const u = make(k, L, x, z);
    u.sid = id; u.y = y; u.kind = 'inst';
    if (l) l.push(u); else spots.set(k, [u]);
    return u;
  };
  const touch = (u) => { dirty.add(u); };
  const follow = (u, owner) => {
    if (u.owner === owner || !owner || owner === u) return;
    u.owner?.deps.delete(u);
    u.owner = owner;
    owner.deps = joined(owner.deps, u);
  };
  const expect = (u, c) => {
    let w = u.want.get(c.rank);
    if (!w) u.want.set(c.rank, (w = new Set()));
    w.add(c.id);
    (ofCell[c.id] ??= new Set()).add(u);
  };

  // Buildings and landmarks, by key.
  for (const o of I.ownerKeys.values()) {
    const c0 = I.cells[o.cells[0]], u = unit(`k:${o.key}`, o.layer, c0.x, c0.z);
    u.kind = 'owner'; u.want = new Map(); u.ownerKey = o.key;
    for (const id of o.cells) expect(u, I.cells[id]);
    keyUnits.set(o.key, u);
  }
  const fixedOwners = new Map();
  const ownerUnit = (k, x, z) => {
    let u = fixedOwners.get(k);
    if (u !== undefined) return u;
    const o = I.ownerOf(k);
    if (o || !I.ownerNear(k)) { u = o ? keyUnits.get(o) : null; fixedOwners.set(k, u); return u; }
    const n = I.ownerOf(k, x, z);
    return n ? keyUnits.get(n) : null;
  };
  for (const c of I.cells) for (const list of [c.e.objects, c.e.iobjects]) for (const [k] of list ?? []) if (!keyUnits.has(k)) keyUnits.set(k, ownerUnit(k) ?? null);
  const name = (k, u) => {
    if (keyUnits.get(k)) return;
    keyUnits.set(k, u);
    (u.keys ??= []).push(k);
  };

  // Ground, by the finest cell.
  const groundOf = new Map();
  if (I.ground) {
    for (const c of I.ground.cells) {
      if (c.part || c.side || c.chain === null || c.fine.length) continue;
      const u = unit(`g:${c.id}`, I.ground, c.x, c.z);
      u.kind = 'ground'; u.cell = c.id; u.want = new Map();
      groundOf.set(c.id, u);
      const todo = [c.id], seen = new Set(todo);
      while (todo.length) {
        const k = todo.pop();
        expect(u, I.cells[k]);
        for (const j of I.coarse(k)) if (!seen.has(j)) { seen.add(j); todo.push(j); }
      }
    }
  }
  let lastGround = null;
  const leafAt = groundLeaves(I, groundOf), leafUnder = leafFinder(I, ofCell);
  const groundAt = (x, z) => {
    if (!I.ground) return null;
    if (lastGround) { const f = I.cells[lastGround.cell]; if (Math.abs(f.x - x) < f.h && Math.abs(f.z - z) < f.h) return lastGround; }
    const u = leafAt(x, z);
    if (u) lastGround = u;
    return u;
  };
  const anchors = new Map();
  const anchored = (c, x, z) => {
    if (Math.abs(c.x - x) < 0.5 && Math.abs(c.z - z) < 0.5) return true;
    let l = anchors.get(c.id);
    if (!l) anchors.set(c.id, (l = I.root(c.id).concat(c.coarse).map((k) => I.cells[k])));
    for (let j = 0; j < l.length; j++) if (Math.abs(l[j].x - x) < 0.5 && Math.abs(l[j].z - z) < 0.5) return true;
    return false;
  };
  const leafOf = (c, x, z) => groundOf.get(c.id) ?? leafUnder(c, x, z);

  // ---- writing
  const put = (p, j, a, b) => {
    if (p.now[j * 2] === a && p.now[j * 2 + 1] === b) return;
    p.now[j * 2] = a; p.now[j * 2 + 1] = b;
    const k = p.k[j], P = p.P;
    if (p.inst) {
      G.inst(P.id, k, a, b);
      if (k < P.ilo) P.ilo = k;
      if (k > P.ihi) P.ihi = k;
    } else {
      writesBands(app, P.id);
      G.write(P.id, k, a, b);
      if (k < P.lo) P.lo = k;
      if (k > P.hi) P.hi = k;
    }
    owed.add(P);
  };
  const offAt = (p, j) => (p.inst ? put(p, j, IOFF, IOFF * 2) : put(p, j, OFF, OFF));
  const off = (l) => { for (const p of l.parts) for (let j = 0; j < p.k.length; j++) offAt(p, j); };
  const write = (l, a, b, lo, hi) => {
    for (const p of l.parts) {
      for (let j = 0; j < p.k.length; j++) {
        let v = a, w = b;
        if (!l.stand && !p.inst) {
          if (p.b[j * 2] < l.near - 0.5) v = Math.min(p.b[j * 2], a);
          if (p.b[j * 2 + 1] < l.far - 0.5) w = Math.min(p.b[j * 2 + 1], b);
        }
        if (lo > 0 || hi < 1e8) [v, w] = within(v, w, lo, hi);
        if (w > v) put(p, j, v, w); else offAt(p, j);
      }
    }
  };
  const send = () => {
    for (const P of owed) {
      if (!pieces.has(P.id)) continue;
      if (P.hi >= 0) { writesBands(app, P.id); G.send(P.id, P.lo, P.hi - P.lo + 1); st.writes++; moved = true; }
      if (P.ihi >= 0) { G.sendInst(P.id, P.ilo, P.ihi - P.ilo + 1); st.writes++; moved = true; }
      P.lo = P.ilo = Infinity; P.hi = P.ihi = -1;
    }
    owed.clear();
  };

  // ---- settling
  const cellReady = (l, c) => (l.model >= 0 ? R.inst(c, l.model) : R.statics(c));
  const cellWhole = (l, c) => R.whole(c) && (l.model < 0 || R.modelReady(l.model));
  const lod = () => app.renderer?.shade?.engine?.tune?.lod || 1;
  const shown = (u, d) => {
    for (const l of u.levels) if (l.band && d >= l.band[0] && d < l.band[1]) return l;
    return null;
  };
  const whole = (u, l, test) => {
    if (!R.built(l.lists)) return false;
    if (!u.want || l.rank < 0) return test(l, l.cell);
    for (const c of u.want.get(l.rank) ?? []) if ((!l.cells.has(c) && !(u.kind === 'owner' && R.whole(c))) || !test(l, c)) return false;
    return true;
  };

  const reachOf = new Map();
  const rootReach = (k) => {
    let r = reachOf.get(k);
    if (r === undefined) { r = 0; for (const j of I.root(k)) r = Math.max(r, Math.min(I.cells[j].reach, 1e8)); reachOf.set(k, r); }
    return r;
  };

  /** How far out this object is drawn when every level is ready. */
  function topOf(u) {
    let top = 0;
    for (const l of u.levels) if (l.far > top) top = l.far;
    if (u.want) {
      let last = -1;
      for (const r of u.want.keys()) if (r > last) last = r;
      if (!u.levels.some((l) => l.rank === last && l.ready)) {
        for (const c of u.want.get(last) ?? []) top = Math.max(top, I.cells[c].reach);
        if (top > 1e8 || (u.kind === 'owner' && !u.L.named)) top = OPEN;
      }
      return top;
    }
    let best = null;
    for (const l of u.levels) if (l.ready && (!best || l.far > best.far)) best = l;
    if (!best || best.cell < 0) return top;
    const own = R.top(u, best);
    if (own >= 0) return Math.max(top, own);
    const up = I.coarse(best.cell);
    for (let j = 0; j < up.length; j++) {
      const k = up[j];
      const q = I.cells[k];
      if (R.ready(k) || Math.abs(q.x - u.x) > q.h + 1 || Math.abs(q.z - u.z) > q.h + 1) continue;
      if (u.kind === 'inst' && q.e.insts === 0) continue;
      top = Math.max(top, rootReach(k));
    }
    return top;
  }

  function settle(u) {
    const ls = u.levels;
    let any = false;
    for (const l of ls) {
      l.ready = l.stand ? R.built(l.lists) && (l.model < 0 || R.modelReady(l.model)) : whole(u, l, cellReady);
      l.lent = false;
      any ||= l.ready;
    }
    if (!any && u.kind === 'inst') for (const l of ls) if (!l.stand && R.whole(l.cell) && G.lent?.(l.model)) { l.ready = l.lent = any = true; }
    // With nothing ready, a whole level that only waits for textures is better than a hole.
    if (!any) for (const l of ls) if (!l.stand) l.ready = whole(u, l, cellWhole);
    const d = Math.hypot((u.ax ?? u.x) - ex, (u.az ?? u.z) - ez) * lod();
    const before = ease ? shown(u, d) : null, was = before?.band.slice();
    const bands = coverBands(ls, 0, topOf(u));
    let lo = 1e30, hi = 0, held = false;
    if (u.kind === 'owner' && ls.length > 1) guard.st.given += giveBack(ls, bands, u.nearK ?? 1, keptOf);
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i], b = bands[i];
      l.band = b;
      if (!b) continue;
      if (b[0] < lo) lo = b[0];
      if (b[1] > hi) hi = b[1];
      if (!l.stand && (b[0] < l.near - 0.5 || b[1] > l.far + 0.5)) held = true;
    }
    const olo = u.owner ? u.owner.lo : 0, ohi = u.owner ? u.owner.hi : OPEN;
    const P = per[u.L.j];
    if (held !== u.held) { u.held = held; P.held += held ? 1 : -1; if (held) { P.holds++; st.holds++; } else P.handed++; }
    const wait = ls.length > 0 && !(hi > lo);
    if (wait !== !!u.wait) { u.wait = wait; P.waiting += wait ? 1 : -1; }
    const orphan = !wait && ls.length > 0 && !(ohi > olo);
    if (orphan !== !!u.hid) { u.hid = orphan; P.orphans += orphan ? 1 : -1; }
    const nlo = Math.max(lo, olo), nhi = Math.min(hi, ohi);
    if (nlo !== u.lo || nhi !== u.hi) {
      u.lo = nlo; u.hi = nhi;
      for (const q of u.deps) late.add(q);
      if (u.kind === 'owner') { version++; if (wallSubs.size) readsBands(app); for (const f of wallSubs) f(u.ownerKey); }
    }
    u.olo = olo; u.ohi = ohi;
    hand(u, before, was, d);
    paint(u);
  }

  function paint(u) {
    const f = u.fade;
    for (const l of u.levels) {
      if (f?.from === l) write(l, l.band ? Math.min(l.band[0], f.was[0]) : f.was[0], l.band ? Math.max(l.band[1], f.was[1]) : f.was[1], u.olo, u.ohi);
      else if (!l.band) off(l);
      else write(l, l.band[0], l.band[1], u.olo, u.ohi);
    }
  }

  // ---- handover
  const hands = new Map();
  let batch = [];
  const endFade = (u) => { u.fade = null; fading.delete(u); };
  const stopFade = (u) => {
    const id = u.fade?.id;
    if (id) for (const v of hands.get(id) ?? []) for (const l of v.levels) for (const p of l.parts) if (!p.inst) readsBands(app, p.P.id);
    endFade(u); if (id) app.coverFade?.end(id);
  };
  const listOf = (l, out) => { for (const p of l.parts) if (!p.inst) readsBands(app, p.P.id); for (const p of l.parts) out.push(p.inst ? { piece: p.P.id, clusters: [], insts: p.k } : { piece: p.P.id, clusters: p.k, insts: [] }); };
  function hand(u, before, was, d) {
    const after = shown(u, d), lost = u.lost;
    u.lost = false;
    const alive = !!before && u.levels.includes(before) && before.ready;
    if (u.fade) {
      if (after === u.fade.to && (!u.fade.from || (u.levels.includes(u.fade.from) && u.fade.from.ready))) return;
      stopFade(u);
      return;
    }
    if (!ease || !after || after === before || d > REACH || !app.coverFade || u.L.named) return;
    if (before ? !alive : lost) return;
    if (u.olo > d || u.ohi <= d) return;
    u.fade = { from: alive ? before : null, to: after, was, id: 0 };
    fading.add(u);
    batch.push(u);
    st.fades++;
  }
  function startFades() {
    if (!batch.length) return;
    const F = app.coverFade, groups = new Map();
    F.onEnd = (_, __, { id }) => {
      for (const u of hands.get(id) ?? []) {
        if (u.fade?.id !== id) continue;
        endFade(u);
        if (u.levels.length) paint(u);
      }
      hands.delete(id);
      send();
      if (moved) { moved = false; G.stir?.(); }
    };
    for (const u of batch) {
      if (!u.fade || u.fade.id) continue;
      const k = u.kind === 'inst' ? `${u.L.j}:${u.fade.to.cell}:${u.fade.from?.cell ?? -1}` : u.key;
      let g = groups.get(k);
      if (!g) groups.set(k, (g = { a: [], b: [], us: [] }));
      listOf(u.fade.to, g.a);
      if (u.fade.from) listOf(u.fade.from, g.b);
      g.us.push(u);
    }
    batch = [];
    for (const g of groups.values()) {
      const id = F.hand(g.a, g.b);
      for (const u of g.us) if (u.fade && !u.fade.id) u.fade.id = id;
      hands.set(id, g.us);
    }
  }

  // ---- kept detail beside close walls
  // Wrapped around settle, hand, paint, added and dropped, so that it works with either layout of the cover records.
  // Beside the cover records, so that those stay compact.
  const walled = new Set(), keptEdges = new Map(), walls = landmarkWalls(app.layers);
  const edgeOf = new Map(), pushedOf = new Map(), feet = new WeakMap(), outlines = new WeakMap(), finestOf = new WeakMap();
  const followKept = followEdge(app, keptEdges, (n) => { const u = keyUnits.get(`L:${n}`); return Math.hypot((u.ax ?? u.x) - ex, (u.az ?? u.z) - ez) * lod(); }, (n) => { const l = finest(keyUnits.get(`L:${n}`)); return !!l && canDraw(app, l); }, (n) => drawing.has(keyUnits.get(`L:${n}`)));
  const drawing = new Set();
  let drawTick = 0, hiddenWas = -1;
  let wx = NaN, wz = NaN, wpx = NaN, wpz = NaN, wl = 0;
  const finest = (u) => {
    let f = finestOf.get(u);
    if (f === undefined) { f = Infinity; for (const r of u.want.keys()) if (r < f) f = r; finestOf.set(u, f); }
    for (let i = 0; i < u.levels.length; i++) { const l = u.levels[i]; if (!l.stand && l.rank === f) return l; }
    return undefined;
  };
  /** Far edge that keeps the ready finest level of a building beside a close wall under pressure, or 0. */
  function keepEdge(u) {
    const l = finest(u), s = lod(), base = app.roam?.lod0 || s;
    if (!l?.ready || (u.behind?.has(l) && u.levels.some((q) => q.ready && !u.behind.has(q))) || !(s > base) || u.nearK > 1) { drawing.delete(u); return 0; }
    const d = Math.hypot((u.ax ?? u.x) - ex, (u.az ?? u.z) - ez);
    if (d * s + 12 * s < l.far || d * base >= l.far) { drawing.delete(u); return 0; }
    const w = walls(l.cell);
    let o = w ? null : outlines.get(l);
    if (!w && !o) outlines.set(l, (o = outline(l.parts.filter((q) => feet.has(q)).map((q) => feet.get(q)))));
    const [px, pz] = standing(app, ex, ez), gapTo = (x, z) => (w ? landmarkGap(w, x, z, LEAVE) : buildingGap(o, x, z, LEAVE));
    const edge = keptEdge(d, Math.min(gapTo(px, pz), gapTo(ex, ez)), s, base, l.far, edgeOf.get(u)?.edge ?? 0);
    if (!edge) { drawing.delete(u); return 0; }
    drawing.add(u);
    return canDraw(app, l) ? edge : 0;
  }
  /** Looks again at kept levels and at those waiting to be kept, which may have been hidden or become drawable. */
  function watchDrawing() {
    if (!drawing.size) return;
    const v = app.renderer?.hide?.version ?? 0;
    const all = v !== hiddenWas || ++drawTick >= 10;
    if (all) { hiddenWas = v; drawTick = 0; }
    for (const u of drawing) {
      const k = edgeOf.get(u);
      // A kept level is looked at every frame, so that the coarser one returns at once.
      if (!all && !k?.edge) continue;
      if (!u.levels.length) { drawing.delete(u); continue; }
      if (keepEdge(u) !== (k?.asked ?? 0)) touch(u);
    }
  }
  /** Stretches the kept level and what hangs on it, in place. Returns the kept edge. */
  function keepBands(u, ls, from0) {
    const k0 = edgeOf.get(u), was = k0?.edge ?? 0;
    if (!k0 && !(lod() > (app.roam?.lod0 || Infinity))) return 0;
    let edge = 0, from = 0, asked = 0, bands = from0;
    const owner = u.owner ? edgeOf.get(u.owner) : null;
    if (u.kind === 'owner') {
      edge = asked = keepEdge(u);
      const i = edge ? ls.indexOf(finest(u)) : -1;
      if (i >= 0 && bands[i] && bands[i][1] < edge) { from = bands[i][1]; bands = keepStretch(ls, bands, i, edge); }
      else edge = 0;
    } else if (owner?.edge && !(u.nearK > 1) && u.L === u.owner.L && Math.hypot(u.x - (u.owner.ax ?? u.owner.x), u.z - (u.owner.az ?? u.owner.z)) < 1) {
      const i = ls.findIndex((l, k) => bands[k] && !l.stand && l.ready && l.near < 0.5 && l.model < 0);
      if (i >= 0 && bands[i][1] < owner.edge && bands[i][1] >= owner.from - 0.5) { edge = owner.edge; from = bands[i][1]; bands = keepStretch(ls, bands, i, edge); }
      else if (i >= 0 && bands[i][1] < owner.edge && ls[i].far * (lod() / (app.roam?.lod0 || lod())) > Math.hypot(u.x - ex, u.z - ez) * lod()) {
        // Roof detail ends sooner than the walls, and keeps its share of them.
        edge = Math.min(owner.edge, Math.ceil(bands[i][1] * (lod() / (app.roam?.lod0 || lod()))));
        from = bands[i][1];
        bands = keepStretch(ls, bands, i, edge);
      }
    }
    if (edge || was) for (let k = 0; k < ls.length; k++) { if (edge && bands[k]) pushedOf.set(ls[k], { edge, from }); else pushedOf.delete(ls[k]); }
    if (was !== edge || (edge && k0.from !== from)) for (const q of u.deps) late.add(q);
    if (edge || asked) edgeOf.set(u, { edge, from, asked }); else edgeOf.delete(u);
    if (u.kind === 'owner' && u.L.named) { const n = u.ownerKey.slice(2); if (edge) keptEdges.set(n, edge); else keptEdges.delete(n); }
    if (bands !== from0) for (let k = 0; k < bands.length; k++) from0[k] = bands[k];
    return edge;
  }
  function watchWalls() {
    const s = lod(), base = app.roam?.lod0 || s;
    const [px, pz] = standing(app, ex, ez);
    if (s === wl && (s <= base || Math.hypot(ex - wx, ez - wz) + Math.hypot(px - wpx, pz - wpz) < 1)) return;
    wl = s; wx = ex; wz = ez; wpx = px; wpz = pz;
    for (const u of walled) {
      const asked = edgeOf.get(u)?.asked ?? 0;
      if (asked === 0 && s <= base) continue;
      if (keepEdge(u) !== asked) touch(u);
    }
  }

  const keeps = (u) => u.kind !== 'inst' && (u.kind === 'owner' || !!u.owner || edgeOf.has(u));
  let heldBefore = false, bandsBefore = null;
  const settleBaked = settle, handBaked = hand, paintBaked = paint, addedBaked = added, droppedBaked = dropped;
  settle = function (u, ...a) {
    heldBefore = !!u.held;
    bandsBefore = edgeOf.get(u)?.edge ? u.levels.map((l) => l.band) : null;
    return settleBaked(u, ...a);
  };
  /** Puts the kept bands in force and counts what settle counted again. */
  function keepSettled(u) {
    const ls = u.levels, bands = ls.map((l) => l.band);
    if (!keepBands(u, ls, bands)) return;
    let lo = 1e30, hi = 0;
    for (let i = 0; i < ls.length; i++) {
      let b = bands[i];
      const old = bandsBefore?.[i];
      // Bands in force may be shared, so none is written into.
      if (b && b !== ls[i].band && old && old[0] === b[0] && old[1] === b[1]) b = old;
      ls[i].band = b;
      if (!b) continue;
      if (b[0] < lo) lo = b[0];
      if (b[1] > hi) hi = b[1];
    }
    const P = per[u.L.j];
    if (u.held) {
      u.held = false; P.held--;
      if (heldBefore) P.handed++; else { P.holds--; st.holds--; }
    }
    const wait = ls.length > 0 && !(hi > lo);
    if (wait !== !!u.wait) { u.wait = wait; P.waiting += wait ? 1 : -1; }
    const orphan = !wait && ls.length > 0 && !(u.ohi > u.olo);
    if (orphan !== !!u.hid) { u.hid = orphan; P.orphans += orphan ? 1 : -1; }
    const nlo = Math.max(lo, u.olo), nhi = Math.min(hi, u.ohi);
    if (nlo !== u.lo || nhi !== u.hi) {
      u.lo = nlo; u.hi = nhi;
      for (const q of u.deps) late.add(q);
      if (u.kind === 'owner') { version++; for (const f of wallSubs) f(u.ownerKey); }
    }
  }
  hand = function (u, before, was, d, ...a) {
    if (keeps(u)) keepSettled(u);
    handBaked(u, before, was, d, ...a);
    const keptNow = edgeOf.get(u)?.edge ?? 0;
    if (keptNow && u.fade?.from && u.fade.was && u.fade.from !== u.fade.to) u.fade.was = [Math.min(u.fade.was[0], d), Math.max(u.fade.was[1], keptNow)];
  };
  function writePushed(u, l, push, a, b, lo, hi) {
    const cut = lo > 0 || hi < 1e8, handsOver = !!u.fade && (u.fade.from === l || u.fade.to === l) && l.near >= 0.5 && a < push.edge;
    for (const p of l.parts) {
      const baked = p.s ? p.s.b : p.b, at = p.s ? p.at : 0, n = p.s ? p.n : p.k.length;
      for (let j = 0; j < n; j++) {
        const t = (at + j) * 2;
        let v = a, w = b;
        if (baked[t] < l.near - 0.5) v = Math.min(baked[t], v);
        if (baked[t + 1] < l.far - 0.5) w = Math.min(baked[t + 1], w);
        // The level that is handing over keeps drawing inside the kept edge until the finer one can.
        if (baked[t] >= push.from - 0.5 && !handsOver) v = Math.max(v, push.edge);
        if (baked[t + 1] >= push.from - 0.5) w = Math.max(w, push.edge);
        if (cut) { if (lo > 0) v = Math.max(v, lo); if (hi < 1e8) w = Math.min(w, hi); }
        if (w > v) put(p, j, v, w); else put(p, j, OFF, OFF);
      }
    }
  }
  paint = function (u, ...a) {
    if (!edgeOf.get(u)?.edge) return paintBaked(u, ...a);
    const f = u.fade;
    for (const l of u.levels) {
      const from = f?.from === l;
      if (!from && !l.band) { off(l); continue; }
      const v = from ? (l.band ? Math.min(l.band[0], f.was[0]) : f.was[0]) : l.band[0];
      const w = from ? (l.band ? Math.max(l.band[1], f.was[1]) : f.was[1]) : l.band[1];
      const push = l.stand || l.model >= 0 ? null : pushedOf.get(l);
      if (push) writePushed(u, l, push, v, w, u.olo, u.ohi);
      else write(l, v, w, u.olo, u.ohi);
    }
  };
  added = function (id, o, rec, ...a) {
    const out = addedBaked(id, o, rec, ...a), P = pieces.get(id);
    if (!P || P.cell < 0) return out;
    for (const p of P.parts) {
      const l = p.l, u = p.u;
      if (p.inst || l.stand || u.kind !== 'owner' || u.L.kind !== 'buildings') continue;
      if (!walls(P.cell)) feet.set(p, footprint(rec, p.s ? p.s.k.subarray(p.at, p.at + p.n) : p.k));
      outlines.delete(l);
      walled.add(u);
    }
    return out;
  };
  dropped = function (id, ...a) {
    const P = pieces.get(id);
    const was = P ? P.parts.slice() : [];
    for (const p of was) outlines.delete(p.l);
    const out = droppedBaked(id, ...a);
    if (pushedOf.size) for (const p of was) if (!p.u.levels.includes(p.l)) pushedOf.delete(p.l);
    return out;
  };

  // ---- adding
  const depOwner = (c, L, x, z) => {
    if (!I.ground || L.owns) return null;
    if (L.ground) return c?.part || c?.side ? groundAt(x, z) : null;
    if (c?.shade) return null;
    return groundAt(x, z);
  };

  function added(id, o, rec, from, src, inst, cover) {
    const cell = o.cell ?? -1, c = cell >= 0 ? I.cells[cell] : null, stand = !c && !!o.stand;
    const L = c ? c.layer : bases.get(o.matBase);
    const f = new Float32Array(rec.buffer, rec.byteOffset, rec.length), n = rec.length >> 4, ni = inst ? inst.length >> 4 : 0;
    const g = inst ? new Float32Array(inst.buffer, inst.byteOffset, inst.length) : null;
    const P = { id, cell, parts: [], lo: Infinity, hi: -1, ilo: Infinity, ihi: -1, models: ni ? new Set() : NONE, lists: n ? new Set() : NONE };
    pieces.set(id, P);
    scratch.begin(n);
    const lists = scratch.lists;
    if (G.listOf) {
      let la = -1, lb = -1, lx = -1;
      for (let i = 0; i < n; i++) {
        const a = rec[i * 16 + 13], b = rec[i * 16 + 7];
        if (a !== la || b !== lb) {
          la = a; lb = b;
          lx = G.listOf(a, b) ?? -1;
          if (lx >= 0) P.lists.add(lx);
        }
        lists[i] = lx;
      }
    } else lists.fill(-1, 0, n);
    let lm = -1;
    for (let i = 0; i < ni; i++) { const m = inst[i * 16 + 12]; if (m !== lm && m < nModels) P.models.add(m); lm = m; }
    if (c) R.piece(cell, P.lists, P.models);
    if (c) R.note(cell, rec, inst);
    if (!L || (!c && !stand)) return;
    const first = o.first ?? 0, ref = c ?? I.cells[o.coarse] ?? null;
    const tie = ties(c ? cell : undefined, inst, L.j);
    const { own, ownI, tagC, tagI } = tagsOf(o.tagged, tie, n, ni, from, first, src);
    const isOwnerLevel = L.owns && (!ref || (!ref.part && ref.chain !== null));
    const isGroundLevel = L.ground && !!ref && !ref.part && !ref.side && ref.chain !== null;
    const named = L.named && ref ? keyUnits.get(`L:${ref.name}`) : undefined;
    const shadeKey = !!ref?.shade, shadeText = shadeKey ? 's' : '';
    let lastU = null, lastQ = null, lastX = NaN, lastZ = NaN, lastT, lastS = null, lastA = NaN, lastB = NaN, lastKey = false;
    let lastLeafX = NaN, lastLeafZ = NaN, lastLeaf = null, lastOwner = null, lastOwnerKey;

    for (let i = 0; i < n; i++) {
      const t = i * 16, a = f[t + 8], b = f[t + 9], x = f[t], z = f[t + 2], gx = f[t + 10], gz = f[t + 11];
      let u = null, rank = -1, keyed = false;
      if (isOwnerLevel) {
        if (L.named && ref) u = named;
        else {
          const k = own[i] ?? '';
          if (k !== lastOwnerKey || lastOwner === undefined) {
            lastOwnerKey = k;
            lastOwner = I.ownerNear(k) ? undefined : ownerUnit(k, x, z);
          }
          u = lastOwner === undefined ? ownerUnit(k, x, z) : lastOwner;
        }
        if (u && u.L !== L) u = null;
      } else if (isGroundLevel) {
        const r = cover ? cover.of[from[i]] : -1;
        const leaf = r >= 0 && cover.ids;
        if (leaf) u = groundOf.get(cover.ids[r]);
        if (!u && (leaf || anchored(ref, gx, gz))) {
          if (x !== lastLeafX || z !== lastLeafZ) { lastLeafX = x; lastLeafZ = z; lastLeaf = leafOf(ref, x, z); }
          u = lastLeaf;
        }
      }
      if (u) {
        u.ax = gx; u.az = gz;
        rank = stand ? -1 : c.rank;
      } else {
        const k = tagC[i];
        const ow = L.named && ref?.part ? named : k ? ownerUnit(k, x, z) : null;
        if (lastS && gx === lastX && gz === lastZ && k === lastT) u = lastS;
        else {
          const tag = k ?? '';
          u = anchorAt.get(L.j, gx, gz, tag, shadeKey);
          if (!u) {
            u = unit(`${L.j}|${gx}|${gz}|${tag}|${shadeText}`, L, gx, gz);
            anchorAt.set(L.j, gx, gz, tag, shadeKey, u);
          }
          lastX = gx; lastZ = gz; lastT = k; lastS = u;
        }
        u.kind = 'static';
        if (ow) follow(u, ow);
        else if (!u.owner) follow(u, depOwner(ref, L, gx, gz));
        keyed = !stand;
        if (own[i]) name(own[i], u);
      }
      if (u !== lastU || keyed !== lastKey || (keyed && (a !== lastA || b !== lastB))) {
        lastQ = scratch.of(u, rank, keyed, a, b);
        lastU = u; lastA = a; lastB = b; lastKey = keyed;
      }
      scratch.push(lastQ, i, a, b, lists[i]);
    }

    const store = partStore(n + ni);
    let at = n;
    if (ni) {
      let cells = cellSets.get(cell);
      if (!cells) cellSets.set(cell, (cells = new Set([cell])));
      let users = c ? ofCell[cell] : null;
      for (let i = 0; i < ni; i++) {
        const t = i * 16, m = inst[t + 12], M = modelOf(m);
        if (!M || !M.n) continue;
        const x = g[t + 3], y = g[t + 7], z = g[t + 11], ra = g[t + 14], rb = g[t + 15];
        const a = Math.max(ra, M.near), b = Math.min(rb, M.far);
        if (!(b > a)) continue;
        const shade = shadeKey || !!M.owner;
        const u = spotUnit(L, x, y, z, M.stem, shade);
        if (shade) follow(u, spotUnit(L, x, y, z, M.owner || M.stem, false));
        else if (!u.owner) follow(u, (tagI[i] ? ownerUnit(tagI[i], x, z) : null) ?? depOwner(ref, L, x, z));
        if (ownI[i]) name(ownI[i], u);
        if (!stand && u.mark === P) {
          const q = twinOf(u, cell, m, a, b, P);
          if (q) { addTwin(q.parts[0], i, a, b, ra, rb); continue; }
        }
        P.parts.push(instLevel(u, cell, a, b, stand, m, store, at++, i, ra, rb, P, cells));
        let mu = m < nModels ? M.users : modelUsers.get(m);
        if (!mu) {
          mu = modelUsers.get(m);
          if (!mu) modelUsers.set(m, (mu = new Set()));
          if (m < nModels) M.users = mu;
        }
        mu.add(u);
        if (u.mark !== P) {
          u.mark = P;
          if (c) (users ??= ofCell[cell] = new Set()).add(u);
          touch(u);
        }
      }
    }

    at = 0;
    for (let i = 0; i < scratch.n; i++) {
      const q = scratch.groups[i], u = q.u;
      const l = staticLevel(u, q.rank, cell, q.a, q.b, stand);
      if (u.want) { l.near = Math.max(l.near, q.a); l.far = Math.max(l.far, q.b); }
      const p = staticPart(scratch, q, f, store, at, P, l);
      at += q.n;
      l.parts.push(p);
      l.cells.add(cell);
      if (q.lists !== NONE) for (const x of q.lists) l.lists = joined(l.lists, x);
      else if (q.list >= 0) l.lists = joined(l.lists, q.list);
      P.parts.push(p);
      if (c) (ofCell[cell] ??= new Set()).add(q.u);
      touch(q.u);
    }
    scratch.end();
  }

  function dropped(id) {
    const P = pieces.get(id);
    if (!P) return;
    pieces.delete(id); owed.delete(id);
    const ps = P.parts, users = P.cell >= 0 ? ofCell[P.cell] : null;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], l = p.l, u = p.u, ls = u.levels;
      if (u.mark === P) u.mark = null;
      if (!dropPart(p, p.inst)) {
        const k = ls.indexOf(l);
        if (ls.length === 1) ls.length = 0; else ls.splice(k, 1);
        if (l.band) u.lost = true;
        if (u.fade && (u.fade.from === l || u.fade.to === l)) { stopFade(u); u.lost = true; }
        if (l.model >= 0) {
          let left = false;
          for (let j = 0; j < ls.length && !left; j++) left = ls[j].model === l.model;
          if (!left) modelUsers.get(l.model)?.delete(u);
        }
      }
      touch(u);
      swept.add(u);
      if (!users || u.want) continue;
      let left = false;
      for (let j = 0; j < ls.length && !left; j++) left = ls[j].cells.has(P.cell);
      if (!left) users.delete(u);
    }
  }

  function forget(u) {
    if (u.gone || u.want || u.levels.length || u.deps.size) return;
    u.gone = true;
    if (u.sid) { const l = spots.get(u.key); l.splice(l.indexOf(u), 1); if (!l.length) spots.delete(u.key); } else { units.delete(u.key); anchorAt.del(u); }
    dirty.delete(u); late.delete(u);
    if (u.owner) { u.owner.deps.delete(u); if (!u.owner.levels.length) forget(u.owner); }
    if (u.held) { u.held = false; per[u.L.j].held--; }
    if (u.wait) { u.wait = false; per[u.L.j].waiting--; }
    if (u.hid) { u.hid = false; per[u.L.j].orphans--; }
    endFade(u);
    for (const k of u.keys ?? []) if (keyUnits.get(k) === u) keyUnits.set(k, null);
  }

  R.changed = (id) => {
    for (const u of ofCell[id] ?? []) touch(u);
    for (const k of I.fine(id)) for (const u of ofCell[k] ?? []) if (!u.want || u.levels.length) touch(u);
  };

  /** The landmarks the next settleAll() will draw. */
  const landmarksToSettle = () => {
    const names = new Set();
    for (const u of dirty) if (u.L.named) {
      if (u.ownerKey) names.add(u.ownerKey.slice(2));
      else for (const l of u.levels) for (const c of l.cells) names.add(I.cells[c]?.name ?? '');
    }
    return [...names];
  };
  settleAll.landmarksToSettle = landmarksToSettle;
  const paintForLandmarks = paint;
  paint = function (u, ...a) {
    if (u.L.named) app.steadyExit?.joining?.(u);
    return paintForLandmarks(u, ...a);
  };
  const flushForLandmarks = flush;
  flush = function () {
    const was = api.settlingLandmarks;
    api.settlingLandmarks = [];
    try { return flushForLandmarks(); } finally { api.settlingLandmarks = was; }
  };
  // ---- models
  function modelBands(m) {
    const M = modelOf(m);
    if (!M?.res.length) return;
    const ls = M.res.map((r) => ({ near: r.near, far: r.far, ready: true }));
    const b = coverBands(ls, 0, OPEN);
    M.res.forEach((r, i) => { if (b[i]) G.model(r.h, b[i][0], b[i][1]); });
  }
  // A cover that tells of cells looked at again settles all below them, so it keeps its own settles.
  let failed = null;
  if (!R.again) {
    const changes = coverChanges(I, R, ofCell, fading, touch, dirty, nModels, reachOf, G);
    R.changed = (id, ...a) => changes.changed(id, ...a);
    settle = changes.wrap(settle);
    // What the guard below gives back hangs on what is hidden, which no cell tells.
    changes.keeps();
    failed = changes.failed;
  }

  // ---- buildings whose switch stopped
  const distOf = (u) => Math.hypot((u.ax ?? u.x) - ex, (u.az ?? u.z) - ez) * lod();
  /** Whether a cell of l failed or is being loaded again. l.ready may be from before that. */
  const retrying = (u, l) => {
    if (!l || l.stand) return false;
    if (u.want && l.rank >= 0) { for (const c of u.want.get(l.rank) ?? []) if (!R.whole(c) && (l.ready || R.why(c) !== 'missing')) return true; }
    else if (l.cell >= 0 && !R.whole(l.cell) && (l.ready || R.why(l.cell) !== 'missing')) return true;
    return l.model >= 0 && R.why(l.cell) === 'failed';
  };
  const dueOf = (u, d) => {
    let best = null;
    for (const l of u.levels) if (l.ready && !retrying(u, l) && l.band && d >= l.band[0] && d < l.band[1] && (!best || (l.rank >= 0 && l.rank < best.rank))) best = l;
    return best;
  };
  const keptOf = (id) => app.renderer?.hide?.kept?.(id) ?? null;
  const drawsNow = (l, d, u = null, band = l?.band) => {
    if (!l?.ready || !band || (u && retrying(u, l)) || !solidLevel(app, l) || !modelAt(app, l, d)) return false;
    if (shadeOnly(l, keptOf)) return d >= band[0] && d < band[1];
    return guardDrawsAt(l, d, keptOf, band, u?.olo ?? 0, u?.ohi ?? OPEN);
  };
  const guardUnion = (a, b) => (a && b ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : a ?? b);
  const fromBand = (f, due) => guardUnion(guardUnion(f.from.band, f.was), due?.band);
  /** Whether the level drawn in the handover of u has to stay because `due` cannot draw or is hidden. */
  const keepsDrawn = (u, due, d) => {
    const f = u.fade;
    if (!f?.id || !f.from || !due || due === f.from || !guardBuilding(u)) return false;
    if (!u.levels.includes(f.from) || !f.from.ready || u.olo > d || u.ohi <= d) return false;
    if (drawsNow(due, d, u) && (!app.coverFade?.draws || app.coverFade.draws(listOf(due, [])))) return false;
    return drawsNow(f.from, d, u, fromBand(f, due));
  };
  const running = (f) => !!f?.id && !f.held && phaseOf(app.coverFade, f.id) === 'run';
  /** Whether the walls of building u are drawn from here. */
  const wallsDrawn = (u) => {
    const d = distOf(u), H = app.renderer?.hide, kept = u.fade ? (u.fade.held || phaseOf(app.coverFade, u.fade.id) === 'wait' ? u.fade.from : null) : null;
    if (u.fade && !kept) return false;
    for (const l of u.levels) {
      if (!l.ready || (kept && l !== kept) || !solidLevel(app, l)) continue;
      for (const p of l.parts) {
        if (!p.inst) readsBands(app, p.P.id);
        const P = H?.kept?.(p.P.id);
        if (!P?.cf || p.inst) continue;
        for (let j = 0; j < p.k.length; j++) {
          const k = p.k[j], t = k * 16, a = P.cf[t + 8], b = P.cf[t + 9];
          if (b > a && d >= a && d < b && (P.info[k] & 3) !== 3 && P.count[k] && !P.isC?.[k] && P.rec[t + 5]) return true;
        }
      }
    }
    return false;
  };
  const safeOne = (u) => {
    const f = u.fade;
    if (!f) return true;
    // The next settle moves the switch off a level that is being retried.
    if (f.to.ready && retrying(u, f.to)) return false;
    const d = distOf(u), due = dueOf(u, d);
    if (keepsDrawn(u, due, d)) {
      if (d < f.was[0] || d >= f.was[1]) { f.was = guardUnion(f.was, due.band); paint(u); }
      return false;
    }
    if (u.owner?.kind === 'owner') {
      const o = distOf(u.owner);
      if (u.owner.lo <= o && o < u.owner.hi && !wallsDrawn(u.owner)) return false;
    }
    if (u.olo > d || u.ohi <= d) return true;
    const from = f.from && u.levels.includes(f.from) && f.from.ready;
    if (!due) return !from || !(d >= f.was[0] && d < f.was[1]);
    // With both levels hidden there is nothing to keep.
    if (hiddenAt(due, d, keptOf)) return true;
    if (!drawsNow(due, d, u)) return false;
    return !app.coverFade?.draws || app.coverFade.draws(listOf(due, []));
  };
  const safeAll = (u, id) => safeOne(u) && (hands.get(id) ?? []).every((v) => v === u || v.fade?.id !== id || safeOne(v));
  const keepDrawn = (u, f, due) => {
    f.was = guardUnion(f.was, due.band);
    if (!u.levels.includes(f.to) || !f.to.ready) f.to = due;
    guard.st.kept++;
  };
  const handAll = hand;
  hand = function (u, ...a) {
    const f = u.fade, d = distOf(u), due = f ? shown(u, d) : null;
    if (f && due && due !== f.to && !retrying(u, f.to) && guardBuilding(u) && running(f) && u.levels.includes(f.to) && f.to.ready && (!f.from || (u.levels.includes(f.from) && f.from.ready)) && drawsNow(f.to, d, u, guardUnion(f.to.band, due.band))) {
      f.keep = guardUnion(guardUnion(f.keep, f.to.band), due.band);
      if (f.from) f.was = guardUnion(f.was, due.band);
      return;
    }
    if (f && keepsDrawn(u, due, d)) { keepDrawn(u, f, due); return; }
    return handAll(u, ...a);
  };
  const paintKept = paint;
  paint = function (u, ...a) {
    if (u.fade?.id) guard.saw(u, u.fade);
    else if (!u.fade && !u.gone && u.levels.length) guard.ended(u);
    const f = u.fade;
    if (!f?.keep || !u.levels.includes(f.to)) return paintKept(u, ...a);
    const b = f.to.band;
    f.to.band = guardUnion(b, f.keep);
    try { return paintKept(u, ...a); } finally { f.to.band = b; }
  };
  const guardReads = (us) => { for (const v of us) for (const l of v.levels) for (const p of l.parts) if (!p.inst) readsBands(app, p.P.id); };
  const guard = handoverGuard({
    drawnKept: (u, f) => {
      const d = distOf(u), due = shown(u, d);
      if (f.ran && u.levels.includes(f.to) && f.to.ready && !retrying(u, f.to) && f.to !== due && drawsNow(f.to, d, u, guardUnion(f.keep, guardUnion(f.was, f.to.band)))) {
        const from = f.from, was = f.was;
        f.from = f.to; f.was = guardUnion(f.keep, guardUnion(f.was, f.to.band));
        if (!keepsDrawn(u, due, d)) { f.from = from; f.was = was; return false; }
        f.keep = null; f.ran = false;
      }
      if (!keepsDrawn(u, due, d)) return false;
      keepDrawn(u, f, due);
      return true;
    },
    fade: () => app.coverFade, hands, dist: distOf, due: dueOf, safe: safeAll, alone: safeOne,
    follow(u) {
      const f = u.fade, d = distOf(u), due = dueOf(u, d), b = guardUnion(f.keep, f.to.band);
      if (retrying(u, f.to)) return;
      if (!due || (b && d >= b[0] && d < b[1]) || !drawsNow(f.to, d, u, guardUnion(b, due.band))) return;
      f.keep = guardUnion(b, due.band);
      if (f.from) f.was = guardUnion(f.was, due.band);
      paint(u);
    },
    leave(u, id) {
      const us = hands.get(id) ?? [];
      const rest = us.filter((v) => v !== u && v.fade?.id === id);
      if (rest.length) hands.set(id, rest); else hands.delete(id);
      guardReads(us);
      endFade(u);
      if (u.levels.length) paint(u);
      if (!rest.length) app.coverFade?.end(id);
    },
    hold(u, id) {
      const f = u.fade, d = distOf(u), F = app.coverFade, due = dueOf(u, d);
      if (!due || !hiddenAt(due, d, keptOf) || !keepsDrawn(u, due, d) || phaseOf(F, id) === 'wait' || F?.waits?.(id)) return false;
      const kept = (hands.get(id) ?? [u]).filter((v) => v.fade?.id === id), fades = kept.map((v) => v.fade);
      if (!kept.every((v) => v === u || keepsDrawn(v, dueOf(v, distOf(v)), distOf(v)))) return false;
      guardReads(kept);
      for (const g of fades) { g.held = true; g.ran = false; }
      try { F.end(id); } catch { guard.st.faults++; }
      kept.forEach((v, i) => {
        v.fade = fades[i];
        fading.add(v);
        paint(v);
      });
      hands.set(id, kept);
      return true;
    },
    restore(u, id, bare) {
      fading.add(u);
      if (!hands.has(id)) hands.set(id, []);
      if (!hands.get(id).includes(u)) hands.get(id).push(u);
      if (!bare) paint(u);
    },
    end(u, id, stuck) {
      const us = hands.get(id) ?? [u], to = u.fade?.to;
      guardReads(us);
      hands.delete(id);
      for (const v of us) {
        if (v !== u && v.fade?.id !== id) continue;
        endFade(v);
        if (v.levels.length) paint(v);
      }
      try {
        const F = app.coverFade;
        F?.end(id);
        // A handover that cannot end now must not keep the finer level hidden.
        if (stuck && (F?.has ? F.has(id) : F?.busy && to?.parts.some((p) => F.busy(p.P.id)))) for (const p of to.parts) {
          let shared = false;
          for (const o of hands.values()) for (const v of o) if (v.fade && [v.fade.to, v.fade.from].some((l) => l?.parts.some((q) => q.P.id === p.P.id))) shared = true;
          if (!shared) F.cancel?.(p.P.id);
        }
      } catch { guard.st.faults++; }
    },
  });
  const handsSet = hands.set.bind(hands);
  hands.set = (id, us) => {
    const F = app.coverFade;
    if (F && !F.guardHold) F.guardHold = (k) => {
      for (const u of hands.get(k) ?? []) {
        const f = u.fade;
        if (f?.id !== k || !guardBuilding(u) || !f.from || !u.levels.includes(f.from) || !f.from.ready) continue;
        const d = distOf(u), b = guardUnion(f.to.band, f.was);
        if (u.olo > d || u.ohi <= d || !u.levels.includes(f.to)) continue;
        const to = f.to.band && d >= f.to.band[0] && d < f.to.band[1] ? f.to.band : b;
        if (!drawsNow(f.to, d, u, to) && drawsNow(f.from, d, u, b)) return true;
      }
      return false;
    };
    handsSet(id, us);
    for (const u of us) if (u.fade?.id === id) guard.saw(u, u.fade);
    return hands;
  };
  const buildings = [...I.ownerKeys.keys()].map((k) => keyUnits.get(k)).filter((u) => !u.L.named);
  let lookAt = 0, lookFrom = 0;
  const drifted = (u) => {
    const H = app.renderer?.hide;
    if (!H?.kept || u.fade) return false;
    let n = false;
    for (const l of u.levels) for (const p of l.parts) {
      const P = H.kept(p.P.id);
      if (!P?.cf || p.inst) continue;
      for (let j = 0; j < p.k.length; j++) {
        const t = p.k[j] * 16;
        if (Math.abs(P.cf[t + 8] - p.now[j * 2]) < 0.5 && Math.abs(P.cf[t + 9] - p.now[j * 2 + 1]) < 0.5) continue;
        p.now[j * 2] = p.now[j * 2 + 1] = NaN;
        n = true;
      }
    }
    return n;
  };
  const retry = new Set();
  const settleOne = (u) => {
    try { settle(u); if (u.tries) u.tries = 0; } catch (e) {
      if (guard.st.faults++ < 3) console.warn(`steady-cover: ${e?.message ?? e}`);
      if (!(u.tries > 3)) { u.tries = (u.tries ?? 0) + 1; retry.add(u); }
      failed?.(u);
    }
  };
  function look(dt, jump) {
    if (retry.size) { for (const u of retry) dirty.add(u); retry.clear(); }
    guard.frame(dt, jump);
    lookAt -= guardStep(dt);
    if (lookAt <= 0 || jump) {
      lookAt = LOOK / 5;
      for (let k = 0, n = 0; k < buildings.length && n < TURN; k++) {
        const u = buildings[lookFrom = (lookFrom + 1) % buildings.length];
        if (!u.levels.length || u.shop || u.statue || dirty.has(u) || distOf(u) > AROUND) continue;
        n++;
        if (drifted(u)) { paint(u); guard.st.drawn++; }
      }
    }
    send();
    if (moved) { moved = false; G.stir?.(); }
  }

  function settleAll() {
    const t0 = performance.now();
    guard.keep();
    const now = [...dirty];
    dirty.clear();
    for (const u of now) if (u.gone) continue; else if (!u.owner) settleOne(u); else late.add(u);
    for (let n = 0; late.size && n < 8; n++) {
      const list = [...late];
      late.clear();
      for (const u of list) if (!u.gone && !nested(u)) settleOne(u);
      for (const u of list) if (!u.gone && nested(u)) settleOne(u);
    }
    for (const u of swept) if (!u.levels.length) forget(u);
    swept.clear();
    send();
    startFades();
    const ms = performance.now() - t0;
    st.ms += ms; st.maxMs = Math.max(st.maxMs, ms);
    const was = moved;
    moved = false;
    return was;
  }
  settleAll.tells = true;
  function flush() {
    R.poll();
    followKept();
    watchDrawing();
    watchWalls();
    if (!dirty.size && !late.size && !owed.size) return false;
    if (app.steadyExit?.around) for (const u of dirty) if (u.L.named) return app.steadyExit.around(settleAll);
    return settleAll();
  }

  // ---- for others
  const drawnAt = (u) => {
    if (!(u.hi > u.lo)) return false;
    const d = Math.hypot(u.x - app.frame.eye[0], u.z - app.frame.eye[2]) * lod();
    return d >= u.lo && d < u.hi;
  };
  const layerList = (n) => { const l = I.byName.get(n); return l ? (l.empty ? [] : [l]) : I.layers.filter((q) => q.kind === n && !q.empty); };
  const cellDrawn = (id) => {
    for (const u of ofCell[id] ?? []) for (const l of u.levels) if (l.band && l.cells.has(id) && u.hi > u.lo) return true;
    return false;
  };
  const layerAt = (L, x, z) => {
    if (L.ground) { const u = groundAt(x, z); return u ? u.hi > u.lo : true; }
    let any = false;
    for (const c of L.grid.at(x, z)) {
      const d = Math.hypot(Math.max(Math.abs(x - c.x) - c.h, 0), Math.max(Math.abs(z - c.z) - c.h, 0)) * lod();
      if (d >= c.reach) continue;
      any = true;
      if (R.ready(c.id) || cellDrawn(c.id)) return true;
      for (const k of I.coarse(c.id)) if (R.ready(k)) return true;
      for (const k of I.root(c.id)) if (R.ready(k)) return true;
    }
    return !any;
  };

  const api = {
    index: I,
    landmarksToSettle,
    layers: I.layers.filter((L) => !L.empty).map((L) => L.name),
    ready: (id) => R.ready(id),
    why: (id) => R.why(id),
    drawn: cellDrawn,
    guard: () => ({ ...guard.st }),
    keptJoin: STUCK_SWITCH_KEPT_JOIN,
    keptFadeJoin: STUCK_SWITCH_KEPT_FADE_JOIN,
    climbLate,
    solid: (id, ks) => solidPiece(app, id, ks),
    at(layer, x, z) { return layerList(layer).every((L) => layerAt(L, x, z)); },
    ground(x, z) { const u = groundAt(x, z); return u ? u.hi > u.lo : true; },
    owner(key) {
      const u = keyUnits.get(key) ?? ownerUnit(key);
      if (!u) return keyUnits.has(key) ? false : null;
      if (app.renderer?.hide?.isHidden?.(key)) return false;
      return u.kind === 'owner' ? u.hi > u.lo : drawnAt(u);
    },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    stats() {
      const layers = {};
      I.layers.forEach((L, j) => {
        if (L.empty) return;
        let ready = 0, waiting = 0;
        const why = {};
        for (const c of L.cells) {
          if (R.ready(c.id)) { ready++; continue; }
          const w = R.why(c.id);
          if (w !== 'missing') { waiting++; why[w] = (why[w] ?? 0) + 1; }
        }
        layers[L.name] = { ready, waiting, why, held: per[j].held, holds: per[j].holds, handed: per[j].handed, orphansHeld: per[j].orphans };
      });
      return { ...st, ...R.stats(), fading: fading.size, fade: app.coverFade?.stats?.(), layers };
    },
    /** The bands in force for one owner key, for checks. */
    of(key) { const u = keyUnits.get(key); return u ? u.levels.map((l) => ({ near: l.near, far: l.far, band: l.band, ready: l.ready })) : []; },
  };
  app.cover = api;
  app.levelReady = api.ready;
  app.walls = {
    get version() { return version; },
    drawn(key, x, z) {
      const u = ownerUnit(key, x, z);
      if (!u) return true;
      if (!(u.hi > u.lo)) return false;
      if (u.lo <= 0 && (u.hi > 1e8 || x === undefined)) return true;
      const d = x === undefined ? 0 : Math.hypot(x - app.frame.eye[0], z - app.frame.eye[2]) * lod();
      return d >= u.lo && d < u.hi;
    },
    of: (k) => I.ownerOf(k) ?? k,
    onChange(f) { wallSubs.add((k) => { readsBands(app); f(k); }); },
    stats: api.stats,
  };

  const tell = (post) => {
    const o = R.take();
    if (!o) return;
    post({ op: 'cover', gone: o.gone, ready: o.ready, ...(o.refused && { refused: o.refused }) });
    if (!subs.size) return;
    const e = { ready: o.ids, gone: o.was };
    for (const f of subs) f(e);
  };

  const inner = {
    api, R,
    tellsWrites: true,
    follows: (cell, matBase, stand) => cell !== undefined || (!!stand && bases.has(matBase)),
    added, dropped,
    opens: (m) => m < nModels,
    modelAdded(h, m, near, far, of) {
      if (m >= nModels) {
        const o = models[of];
        ghosts.set(m, { stem: o?.stem ?? stemId(-1, m), owner: o?.owner ?? 0, near, far, n: 1, res: [], L: o?.L });
        R.model(m, 1, [], []);
      }
      const M = modelOf(m);
      M.res.push({ h, near, far });
      modelBands(m);
      for (const u of modelUsers.get(m) ?? []) touch(u);
    },
    modelDropped(h, m) {
      const M = modelOf(m);
      if (!M) return;
      M.res = M.res.filter((r) => r.h !== h);
      if (m >= nModels) { ghosts.delete(m); R.modelGone(m); } else modelBands(m);
      for (const u of modelUsers.get(m) ?? []) touch(u);
    },
    modelMoved(m) { for (const u of modelUsers.get(m) ?? []) touch(u); },
    unbuilt(set) {
      if (set) st.unbuiltTimes++;
      R.unbuilt(set);
      for (const P of pieces.values()) for (const p of P.parts) touch(p.u);
    },
    flush,
    frame(f) {
      const dt = Math.min(Math.max(f.dt || 0, 0), 0.1), jump = !(Math.hypot(f.eye[0] - ex, f.eye[2] - ez) < JUMP + 80 * dt);
      ex = f.eye[0]; ez = f.eye[2];
      look(dt, jump);
      app.steadyExit?.tick?.(f);
      if (dt > 0 && !app.bootSide?.holding) started = true;
      ease = started && !jump;
      const was = flush();
      app.coverFade?.step(dt);
      return was;
    },
    /** Wraps the loader's apply. Only what it has applied counts. */
    wrap(apply, { slots, modelH, handles, send: post }) {
      R.attach(slots);
      const model = (c, had) => {
        const m = modelH.get(c.id);
        if (!m) return;
        if (m.h.length - had < c.levels.length) { R.modelFailed(c.id); return; }
        const lists = new Set();
        for (const h of m.h) for (const l of G.modelLists?.(h) ?? []) lists.add(l);
        R.model(c.id, m.h.length, c.tex, lists);
      };
      const run = (c) => {
        switch (c.op) {
          case 'cell': {
            R.began(c.id);
            const had = handles[c.id]?.length ?? 0;
            apply(c);
            if ((handles[c.id]?.length ?? 0) === had) R.refused(c.id);
            if (!c.more) R.ended(c.id, c.tex, c.gen);
            return;
          }
          case 'uncell': if (handles[c.id]) apply(c); R.gone(c.id); return;
          case 'model': apply(c); model(c, 0); return;
          case 'boot-levels': { const had = modelH.get(c.id)?.h.length ?? 0; apply(c); model(c, had); return; }
          case 'unmodel': apply(c); R.modelGone(c.id); return;
          case 'tex': case 'untex': apply(c); R.tex(c.id); return;
          case 'reach': apply(c); if (I.cells[c.id]) I.cells[c.id].reach = c.r; reachOf.clear(); return;
          case 'cover-fail': if (c.model !== undefined) R.modelFailed(c.model); else R.failed(c.id); return;
          default: apply(c);
        }
      };
      run.failed = apply.failed;
      inner.tell = () => tell(post);
      return run;
    },
    tell: () => {},
  };
  return inner;
}
