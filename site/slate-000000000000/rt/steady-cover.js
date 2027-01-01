// Nothing is hidden until its replacement is ready, in every layer of the scenery.
//
// Each level of a road, tree, prop, sign or building is baked to draw inside its own band of distances, and each
// level is a cell of its own. When one was late, the others stopped at their edges and left a hole. Here the ready
// levels of each object cover those holes, inward and outward, and return to their baked edges once the others are
// ready. What hangs on an object, casts from it or lies on it is drawn only where that object is drawn.
//
// Only the bands of resident records change, when a cell arrives, leaves or becomes ready.
// ?steadycover=0 leaves the engine untouched.
import { coverIndex, ownerStem, stemOf } from './steady-cover-index.js';
import { OFF, OPEN, coverBands, within } from './steady-cover-bands.js';
import { coverReady } from './steady-cover-ready.js';
import { reads as readsBands, writes as writesBands } from './steady-exit-kept.js';
import { hungTies } from './steady-shops-hang.js';

const IOFF = 1e9, REACH = 900, JUMP = 40;
export const coverOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadycover') !== '0';

const q20 = (v) => Math.round(v * 20);
const spotOf = (x, z) => (q20(x) + 100000) * 200000 + q20(z) + 100000;
const nested = (u) => !!u.owner?.owner;

/** G: { write(id, k, near, far), send(id, k, n), inst(id, k, near, far), sendInst(id, k, n), model(id, near, far) } */
export function steadyCover(app, G) {
  if (!app.embedded || !coverOn() || app.Q?.get?.('steadycover') === '0') return null;
  const I = coverIndex(app.layers);
  if (!I.cells.length) return null;
  const R = coverReady(I.cells.length), ties = hungTies(app.layers);
  const units = new Map(), pieces = new Map(), dirty = new Set(), late = new Set(), swept = new Set(), subs = new Set(), wallSubs = new Set();
  const ofCell = I.cells.map(() => null), fading = new Set(), owed = new Set();
  const bases = new Map(), models = [], modelUsers = new Map(), keyUnits = new Map();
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
      models.push({ stem: stemId(j, stemOf(m)), owner: ownerStem(m) ? stemId(j, ownerStem(m)) : 0, near: ls.length ? near : 0, far: ls.length ? far : 0, n: ls.length, res: [], L });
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
  const make = (key, L, x, z) => ({ key, L, x, z, levels: [], deps: new Set(), owner: null, lo: 1e30, hi: 0, olo: 0, ohi: OPEN, fade: null, held: false, kind: '', cell: -1, keys: null, lost: false, want: null });
  const spotUnit = (L, x, y, z, stem, shade) => {
    const k = spotOf(x, z);
    let l = spots.get(k);
    if (!l) spots.set(k, (l = []));
    const id = shade ? -stem : stem;
    for (let i = 0; i < l.length; i++) if (l[i].sid === id && Math.abs(l[i].y - y) < 0.05) return l[i];
    const u = make(k, L, x, z);
    u.sid = id; u.y = y; u.kind = 'inst';
    l.push(u);
    return u;
  };
  const touch = (u) => { dirty.add(u); };
  const follow = (u, owner) => {
    if (u.owner === owner || !owner || owner === u) return;
    u.owner?.deps.delete(u);
    u.owner = owner;
    owner.deps.add(u);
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
  const ownerUnit = (k, x, z) => { const o = I.ownerOf(k, x, z); return o ? keyUnits.get(o) : null; };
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
  const groundAt = (x, z) => {
    if (!I.ground) return null;
    if (lastGround) { const f = I.cells[lastGround.cell]; if (Math.abs(f.x - x) < f.h && Math.abs(f.z - z) < f.h) return lastGround; }
    for (const c of I.ground.grid.at(x, z)) { const u = groundOf.get(c.id); if (u) return (lastGround = u); }
    return null;
  };
  const anchors = new Map();
  const anchored = (c, x, z) => {
    if (Math.abs(c.x - x) < 0.5 && Math.abs(c.z - z) < 0.5) return true;
    let l = anchors.get(c.id);
    if (!l) anchors.set(c.id, (l = I.root(c.id).concat(c.coarse).map((k) => I.cells[k])));
    for (let j = 0; j < l.length; j++) if (Math.abs(l[j].x - x) < 0.5 && Math.abs(l[j].z - z) < 0.5) return true;
    return false;
  };
  const leafOf = (c, x, z) => {
    const u = groundOf.get(c.id);
    if (u) return u;
    let best = null, d = Infinity;
    for (const k of ofCell[c.id] ?? []) {
      if (k.kind !== 'ground') continue;
      const f = I.cells[k.cell], e = Math.hypot(Math.max(Math.abs(f.x - x) - f.h, 0), Math.max(Math.abs(f.z - z) - f.h, 0));
      if (e < d) { d = e; best = k; }
    }
    return best;
  };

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
    for (const c of u.want.get(l.rank) ?? []) if (!l.cells.has(c) || !test(l, c)) return false;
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

  // ---- adding
  const levelOf = (u, rank, cell, near, far, stand, model) => {
    let l = null;
    if (!stand && model < 0) l = u.levels.find((q) => !q.stand && (u.want && rank >= 0 ? q.rank === rank : q.cell === cell && Math.abs(q.near - near) < 0.5 && Math.abs(q.far - far) < 0.5));
    if (!l) {
      l = { rank, cell, near, far, stand, model, ready: false, parts: [], cells: new Set(), lists: new Set(), band: null };
      u.levels.push(l);
    }
    return l;
  };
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
    const P = { id, cell, parts: [], lo: Infinity, hi: -1, ilo: Infinity, ihi: -1, models: new Set(), lists: new Set() };
    pieces.set(id, P);
    for (let i = 0; i < n; i++) { const x = G.listOf?.(rec[i * 16 + 13], rec[i * 16 + 7]) ?? -1; if (x >= 0) P.lists.add(x); }
    for (let i = 0; i < ni; i++) if (inst[i * 16 + 12] < nModels) P.models.add(inst[i * 16 + 12]);
    if (c) R.piece(cell, P.lists, P.models);
    if (!L || (!c && !stand)) return;
    const first = o.first ?? 0, ref = c ?? I.cells[o.coarse] ?? null;
    const tagC = n ? new Array(n) : [], tagI = new Array(ni);
    const tag = (t, over) => {
      if (t?.objects?.length && n) {
        const order = t.objects.slice().sort((a, b) => a[1] - b[1]);
        let j = 0;
        for (const [k, a, cnt] of order) {
          const lo = Math.max(a, first), hi = Math.min(a + cnt, first + src);
          if (hi <= lo) continue;
          while (j < n && from[j] + first < lo) j++;
          for (let i = j; i < n && from[i] + first < hi; i++) if (over || tagC[i] === undefined) tagC[i] = k;
        }
      }
      for (const [k, a, cnt] of t?.iobjects ?? []) for (let i = a; i < Math.min(ni, a + cnt); i++) if (over || tagI[i] === undefined) tagI[i] = k;
    };
    tag(o.tagged, true);
    const tie = ties(c ? cell : undefined, inst, L.j), own = tie ? tagC.slice() : tagC, ownI = tie ? tagI.slice() : tagI;
    tag(tie, false);

    const groups = new Map();
    let lastU = null, lastK = '', lastQ = null;
    const group = (u, rank, key) => {
      if (u === lastU && key === lastK) return lastQ;
      const k = `${u.key}|${key}`;
      let q = groups.get(k);
      if (!q) groups.set(k, (q = { u, rank, k: [], b: [], lists: new Set() }));
      lastU = u; lastK = key; lastQ = q;
      return q;
    };
    const isOwnerLevel = L.owns && (!ref || (!ref.part && ref.chain !== null));
    const isGroundLevel = L.ground && !!ref && !ref.part && !ref.side && ref.chain !== null;

    for (let i = 0; i < n; i++) {
      const t = i * 16, a = f[t + 8], b = f[t + 9], x = f[t], z = f[t + 2], gx = f[t + 10], gz = f[t + 11];
      let u = null, rank = -1, key = '';
      if (isOwnerLevel) {
        u = L.named && ref ? keyUnits.get(`L:${ref.name}`) : ownerUnit(own[i] ?? '', x, z);
        if (u && u.L !== L) u = null;
      } else if (isGroundLevel) {
        const r = cover ? cover.of[from[i]] : -1;
        if (r >= 0 && cover.ids) u = groundOf.get(cover.ids[r]) ?? leafOf(ref, x, z);
        else if (anchored(ref, gx, gz)) u = leafOf(ref, x, z);
      }
      if (u) {
        u.ax = gx; u.az = gz;
        rank = stand ? -1 : c.rank;
        if (stand) key = `s${id}`;
      } else {
        const ow = L.named && ref?.part ? keyUnits.get(`L:${ref.name}`) : tagC[i] ? ownerUnit(tagC[i], x, z) : null;
        u = unit(`${L.j}|${gx}|${gz}|${tagC[i] ?? ''}|${ref?.shade ? 's' : ''}`, L, gx, gz);
        u.kind = 'static';
        if (ow) follow(u, ow);
        else if (!u.owner) follow(u, depOwner(ref, L, gx, gz));
        key = stand ? `s${id}` : `${a},${b}`;
        if (own[i]) name(own[i], u);
      }
      const q = group(u, rank, key);
      q.k.push(i); q.b.push(a, b);
      const l = G.listOf?.(rec[t + 13], rec[t + 7]) ?? -1;
      if (l >= 0) q.lists.add(l);
    }

    for (let i = 0; i < ni; i++) {
      const t = i * 16, m = inst[t + 12], M = modelOf(m);
      if (!M || !M.n) continue;
      const x = g[t + 3], y = g[t + 7], z = g[t + 11], ra = g[t + 14], rb = g[t + 15];
      const a = Math.max(ra, M.near), b = Math.min(rb, M.far);
      if (!(b > a)) continue;
      const shade = !!ref?.shade || !!M.owner;
      const u = spotUnit(L, x, y, z, M.stem, shade);
      if (shade) follow(u, spotUnit(L, x, y, z, M.owner || M.stem, false));
      else if (!u.owner) follow(u, (tagI[i] ? ownerUnit(tagI[i], x, z) : null) ?? depOwner(ref, L, x, z));
      if (ownI[i]) name(ownI[i], u);
      let q = null;
      for (const l of u.levels) if (!stand && l.cell === cell && l.model === m && l.near === a && l.far === b && l.parts[0]?.P === P) { q = l; break; }
      if (q) {
        const o = q.parts[0];
        o.k = Int32Array.from([...o.k, i]);
        o.b = Float32Array.from([...o.b, a, b]);
        o.now = Float32Array.from([...o.now, ra, rb]);
        continue;
      }
      const l = levelOf(u, -1, cell, a, b, stand, m);
      const p = { k: Int32Array.of(i), b: Float32Array.of(a, b), now: Float32Array.of(ra, rb), inst: true, P, l, u };
      l.parts.push(p); l.cells.add(cell); P.parts.push(p);
      let s = modelUsers.get(m);
      if (!s) modelUsers.set(m, (s = new Set()));
      s.add(u);
      if (c) (ofCell[cell] ??= new Set()).add(u);
      touch(u);
    }

    for (const q of groups.values()) {
      let a = 0, b = 0;
      for (let j = 0; j < q.b.length; j += 2) { a = Math.max(a, q.b[j]); b = Math.max(b, q.b[j + 1]); }
      const l = levelOf(q.u, q.rank, cell, a, b, stand, -1);
      if (q.u.want) { l.near = Math.max(l.near, a); l.far = Math.max(l.far, b); }
      const p = { k: Int32Array.from(q.k), b: Float32Array.from(q.b), now: Float32Array.from(q.b), inst: false, P, l, u: q.u };
      l.parts.push(p);
      l.cells.add(cell);
      for (const x of q.lists) l.lists.add(x);
      P.parts.push(p);
      if (c) (ofCell[cell] ??= new Set()).add(q.u);
      touch(q.u);
    }
  }

  function dropped(id) {
    const P = pieces.get(id);
    if (!P) return;
    pieces.delete(id); owed.delete(id);
    for (const p of P.parts) {
      const l = p.l, u = p.u;
      l.parts.splice(l.parts.indexOf(p), 1);
      l.cells = new Set(l.parts.map((q) => q.P.cell));
      if (l.parts.length && u.want) {
        l.near = l.far = 0;
        for (const q of l.parts) for (let j = 0; j < q.b.length; j += 2) { l.near = Math.max(l.near, q.b[j]); l.far = Math.max(l.far, q.b[j + 1]); }
      }
      if (!l.parts.length) {
        u.levels.splice(u.levels.indexOf(l), 1);
        if (l.band) u.lost = true;
        if (u.fade && (u.fade.from === l || u.fade.to === l)) { stopFade(u); u.lost = true; }
        if (l.model >= 0 && !u.levels.some((q) => q.model === l.model)) modelUsers.get(l.model)?.delete(u);
      }
      touch(u);
      swept.add(u);
      if (P.cell >= 0 && !u.want && !u.levels.some((q) => q.cells.has(P.cell))) ofCell[P.cell]?.delete(u);
    }
  }

  function forget(u) {
    if (u.gone || u.want || u.levels.length || u.deps.size) return;
    u.gone = true;
    if (u.sid) { const l = spots.get(u.key); l.splice(l.indexOf(u), 1); if (!l.length) spots.delete(u.key); } else units.delete(u.key);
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

  // ---- models
  function modelBands(m) {
    const M = modelOf(m);
    if (!M?.res.length) return;
    const ls = M.res.map((r) => ({ near: r.near, far: r.far, ready: true }));
    const b = coverBands(ls, 0, OPEN);
    M.res.forEach((r, i) => { if (b[i]) G.model(r.h, b[i][0], b[i][1]); });
  }

  function settleAll() {
    const t0 = performance.now();
    for (const u of dirty) if (u.gone) continue; else if (!u.owner) settle(u); else late.add(u);
    dirty.clear();
    for (let n = 0; late.size && n < 8; n++) {
      const list = [...late];
      late.clear();
      for (const u of list) if (!u.gone && !nested(u)) settle(u);
      for (const u of list) if (!u.gone && nested(u)) settle(u);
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
    layers: I.layers.filter((L) => !L.empty).map((L) => L.name),
    ready: (id) => R.ready(id),
    why: (id) => R.why(id),
    drawn: cellDrawn,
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
    onChange(f) { wallSubs.add(f); },
    stats: api.stats,
  };

  const tell = (post) => {
    const o = R.take();
    if (!o) return;
    post({ op: 'cover', gone: o.gone, ready: o.ready });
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
            const had = handles[c.id]?.length ?? 0;
            apply(c);
            if ((handles[c.id]?.length ?? 0) === had) R.refused(c.id);
            else if (!c.more) R.ended(c.id, c.tex, c.gen);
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
