// The coordinator's side of the opening load. boot-hook.js joins it to load-plan.js.
// While holding, only what boot-pick.js chose is loaded. After `release` the rest follows, nearest first, and
// then, beside a roaming governor, only the shared reader (boot-read.js, boot-keep.js) stays in use.
//
// H lends the coordinator's records and functions. For textures:
//   kept(t)            class the loader wants of t now
//   moves(t)           whether the loader changes the class of t while it is live
//   startTex(t, done)  reloads t at kept(t)
//   resettle(t)        asks the loader to look at t's class again
//   t.bfrom            [[layer, entry], ...] the texture was built from (optional)
import { readPiece } from './format.js';
import { SAME, lookahead } from './boot-keep.js';
import { nearReads } from './mqtier.js';
import { FILL, FILL_LAID, JUMP, reader } from './boot-read.js';
import { wallsWhole } from './steady-latefade-walls-first.js';
import { relocate } from './boot-layout.js';
import { borrowers } from './steady-gi-borrow.js';
import { hookPlan as hook } from './boot-hook.js';
import { coarseOf, I, keyer, pick, sceneOf } from './boot-pick.js';
import { nearPlan } from './mqnear.js';
import { bootGap } from './near-boot.js';
import { closeBoot } from './near-boot-plan.js';
import { cut, instances, matsIn, tagsOf } from './boot-piece.js';
import { coverCut, coverDone, coverTags } from './steady-cover-split-plan.js';
import { withDeps } from './scale-survey.js';

const IDLE = 0, LOADING = 1, LIVE = 2;
const TEX_FLY = 64, GEO_FLY = 16, CELL_FLY = 64;
const farOf = (v) => (v > 0 && v < 1e8 ? v : 1e9);

export function bootPlan(cfg, H) {
  if (!cfg) return null;
  const { index, base, view } = cfg, K = keyer(base, cfg.moved);
  const wide = !!index.wide, texFile = H.file(new URL(index.layout?.file ?? 'boot/tex.bin', base).href);
  let roaming = null, expected = null;
  let phase = 'hold', R = null, scene = null, eyes = view.eyes.slice();
  const coarse = new Set(), rising = new Map(), partial = new Set(), trimmed = new Set();
  const copies = new Map(); // level -> decoded piece kept for stand-ins
  const stands = new Map(); // key -> stand
  const waiting = []; // stands whose coarse geometry has not arrived
  let raised = false;
  let spareNext = 0, spareEnd = 0, sid = 0, busy = 0, queue = [], fly = { tex: 0, geo: 0, cell: 0 };
  const stat = { coarse: 0, filled: 0, stands: 0, held: 0, ahead: 0 };
  const close = closeBoot(H, view.lod || 1);
  stat.close = close.st;
  const borrow = cfg.steadygi ? borrowers(H.acquire, (c) => trimmed.has(c)) : null;
  if (borrow) stat.borrowed = borrow.stats;

  const keyOf = (s) => { const src = s.was ?? s; return K.key(H.files[src.f], src.off, src.len); };
  const fill = reader(H, base);
  fill.store(texFile);
  H.landmarkCut = () => !!H.gov?.landmarkKeeps;
  if (globalThis.__shipped) fill.store((f) => f === texFile || globalThis.__shipped.apart(H.files[f]));
  fill.hold(() => H.S.held > 96 << 20 || !!H.backed?.());

  // ---- bytes fetched ahead
  const ahead = new Map();
  let planned = !cfg.port, parked = [], hurried = [];
  const open = () => { if (planned) return; planned = true; const p = parked; parked = []; for (const f of p) f(); };
  const forget = (id) => { const s = ahead.get(id); if (s) { ahead.delete(id); fill.forget(s); } };
  if (cfg.port) {
    let counted = 0, reqs = 0, heard = performance.now(), ended = false;
    const hurry = (id) => { if (hurried.push(id) === 1) setTimeout(() => { cfg.port.postMessage({ want: hurried }); hurried = []; }, 0); };
    const over = () => { open(); for (const id of [...ahead.keys()]) forget(id); };
    cfg.port.onmessage = ({ data: m }) => {
      heard = performance.now();
      if (m.plan && !planned) {
        for (const [id, url, lo, hi] of m.plan) { const s = fill.expect(H.file(url), lo, hi); s.onWant = () => { s.onWant = null; hurry(id); }; ahead.set(id, s); }
        open();
      }
      if (m.buf) { const s = ahead.get(m.id); if (s) { ahead.delete(m.id); s.onWant = null; stat.ahead++; fill.arrive(s, m.buf); } }
      if (m.drop) for (const id of m.drop) forget(id);
      if (m.fetched !== undefined) { H.S.fetched += m.fetched - counted; H.S.requests += m.requests - reqs; fill.count(m.requests - reqs); counted = m.fetched; reqs = m.requests; }
      if (m.end) { ended = true; over(); cfg.port.close(); }
    };
    cfg.port.postMessage({ go: true });
    // A worker that died or stalled must not hold anything up.
    const giveUp = () => { cfg.port.postMessage({ stop: true }); over(); };
    setTimeout(() => { if (!planned) giveUp(); }, 10000);
    const dog = setInterval(() => { if (phase !== 'hold' || ended) clearInterval(dog); else if (performance.now() - heard > 15000) { clearInterval(dog); giveUp(); } }, 3000);
  }

  // ---- reads of the fill
  /** Everything the fill is expected to read, so that neighbours in a file share one request. */
  function foresee(ranked) {
    const list = [], models = new Set(), texs = new Set();
    const add = (src, rank) => list.push({ src, rank });
    const tex = (g, rank) => { const t = H.texs[g]; if (t && (t.state === IDLE || fill.waits(t)) && !texs.has(t)) { texs.add(t); add(t.bsame ?? t, rank); } };
    const mats = (owner, m, rank) => { if (m) for (const g of H.texOf(owner, m, new Set())) tex(g, rank); };
    const model = (id, rank) => {
      const m = H.models[id];
      if (!m || models.has(m) || (m.state !== IDLE && !partial.has(m))) return;
      models.add(m);
      m.levels.forEach((l, k) => { if (!m.bgot?.has(k)) { add(l, rank); mats(m, m.sc?.levels[k]?.s?.[8], rank); } });
    };
    for (const [r, rank] of ranked) {
      if (r.type === 'tex') { if (!(H.governed && r.bgoal === 0)) add(r, rank); }
      else if (r.levels) model(r.id, rank);
      else {
        if (r.state === IDLE || (H.governed && r.state === LOADING)) { add(r, rank); mats(r, r.sc?.s?.m, rank); }
        for (const g of r.list) tex(g, rank);
        const a = r.sc?.s?.i ?? [];
        if (r.allModels) for (const id of r.allModels) model(id, rank);
        else for (let i = 0; i < a.length; i += I) if (a[i] < r.nModel) model(r.modelBase + a[i], rank);
      }
    }
    if (!roaming) return fill.plan(list, FILL);
    // Everything in reach, also what the governor starts later or holds back for its geometry.
    for (const e of roaming.around()) if (!coarse.has(e.src)) list.push({ src: e.src, rank: e.rank + 200 });
    // Small originals left behind now would each cost a request when raised later.
    const sharp = close.textures();
    for (const t of coarse) if (t.bgoal !== 0 || t.kind !== 'color' || t.len <= 96 * 1024) add(t, sharp.get(t) ?? 600);
    for (const m of partial) m.levels.forEach((l, k) => { if (!m.bgot?.has(k)) add(l, 100); });
    fill.plan(list, FILL_LAID);
  }

  // ---- choosing
  const byCell = new Map(), byModel = new Map();
  function choose() {
    const had = R && { cells: new Set([...R.cells.keys()].map((c) => c.key)), levels: new Set([...R.levels].flatMap(([m, ks]) => [...ks].map((k) => m.levels[k].key))) };
    const next = pick(scene, { ...view, eyes, had, close: closeAt() });
    // Union with what was chosen before.
    if (R) {
      for (const [c, v] of R.cells) { const n = next.cells.get(c); if (!n) next.cells.set(c, v); else for (const m of v.models) n.models.add(m); }
      for (const [m, ks] of R.levels) { const n = next.levels.get(m); if (!n) next.levels.set(m, ks); else for (const k of ks) n.add(k); }
    }
    R = next;
    byCell.clear(); byModel.clear();
    for (const [c, v] of R.cells) byCell.set(c.real, new Set([...v.models].map((m) => m.real.id)));
    for (const [m, ks] of R.levels) byModel.set(m.real, ks);
    for (const s of next.stands) addStand(s);
    for (const s of [...stands.values()]) if (covered(s)) dropStand(s);
  }
  const covered = (s) => (s.kind === 'group' ? s.fine.state === LIVE && wallsWhole(s.fine, LIVE, s.wallKeys) : !!s.fine.m.bgot?.has(s.fine.k) || (s.fine.m.state === LIVE && !partial.has(s.fine.m)));

  // ---- stand-ins
  function addStand(s) {
    const key = s.kind === 'group' ? `g${s.id}:${s.near}` : `i${s.c.real.id}:${s.i}`;
    if (stands.has(key)) return;
    const t = s.kind === 'group'
      ? { key, id: sid++, kind: 'group', fine: s.fine.real, coarse: s.coarse.real, exact: index.exact[s.id], seen: s.seen, near: s.near }
      : { key, id: sid++, kind: 'inst', c: s.c.real, i: s.i, fine: { m: s.fine.m.real, k: s.fine.k, near: s.fine.near, far: s.fine.far }, coarse: { m: s.coarse.m.real, k: s.coarse.k, near: s.coarse.near, far: s.coarse.far } };
    if (covered(t)) return;
    stands.set(key, t); stat.stands++;
    if (t.kind === 'group') {
      t.coarse.stands = [...(t.coarse.stands ?? []), t];
      t.coarse.lends = (t.coarse.lends ?? 0) + 1;
      if (t.coarse.state === LIVE || t.coarse.piece) {
        // Its geometry has gone to the renderer already; read it once more.
        busy++;
        H.loadPiece(t.coarse, { prio: -20 }, (r) => { if (r) { coverDone(t.coarse, r); cutGroup(t, r.parts); } busy--; H.changed(); });
      }
    } else {
      t.coarse.m.bkeep = true;
      waiting.push(t);
    }
  }
  function cutGroup(t, parts) {
    const [gx, gz, n0, f0] = t.exact;
    let first = 0;
    const out = parts.map((p) => { const choose = (F, C, o) => (F[o + 10] === Math.fround(gx) && F[o + 11] === Math.fround(gz) && F[o + 8] === Math.fround(n0) && F[o + 9] === Math.fround(f0) && ((C[o + 7] & 3) < 3) === t.seen ? [t.near, n0] : null); const q = cut(p, choose, coverTags(t.coarse)?.objects, first); if (q && p.cover) q.cover = coverCut(p, choose); first += p.cluster.count; return q; }).filter(Boolean);
    if (!out.length || !stands.has(t.key)) return;
    const tex = [...H.texOf(t.coarse, out.flatMap(matsIn), new Set())];
    t.tex = tex; busy++;
    let left = tex.length + 1;
    const one = () => {
      if (--left) return;
      busy--;
      if (stands.has(t.key)) { t.shown = true; if (t.fine.wallOf) t.wallKeys = new Set(out.flatMap((p) => (p.tagged?.objects ?? []).map((o) => o[0]))); for (const p of out) H.emit({ op: 'boot-add', id: t.id, piece: p, tagged: p.tagged, matBase: t.coarse.matBase, size: p.buf.byteLength, fine: t.fine.id, coarse: t.coarse.id }, p.buf); }
      H.changed();
    };
    for (const g of tex) H.acquire(H.texs[g], -19, one);
    one();
  }
  const ghosts = new Map(); // coarse level + band -> spare model id
  function placeInsts() {
    for (let i = waiting.length - 1; i >= 0; i--) {
      const t = waiting[i];
      if (!stands.has(t.key)) { waiting.splice(i, 1); continue; }
      const src = t.c.binst, m = t.coarse.m, l = m.levels[t.coarse.k];
      if (!src || m.state !== LIVE) continue;
      const copy = copies.get(l);
      if (!copy) {
        if (!l.breading) { l.breading = true; busy++; H.loadPiece(l, { prio: -20, ghost: true }, (r) => { l.breading = false; busy--; if (r) { copies.set(l, r.parts[0]); placeInsts(); } H.changed(); }); }
        continue;
      }
      waiting.splice(i, 1);
      const gk = `${m.id}:${t.coarse.k}:${t.fine.near}:${t.fine.far}`;
      let g = ghosts.get(gk);
      if (!g) {
        if (spareNext >= spareEnd) { stands.delete(t.key); continue; }
        // Clusters with bands of their own inside the coarse level are mapped onto the fine band.
        const a = l.near, b = farOf(l.far), span = t.fine.far - t.fine.near;
        const to = (v) => t.fine.near + (Math.min(1, Math.max(0, (v - a) / Math.max(1e-3, Math.min(b, a + 1e4) - a))) * span);
        const p = cut(copy, (F, _, o) => [F[o + 8] <= a + 0.01 ? t.fine.near : to(F[o + 8]), farOf(F[o + 9]) >= b - 0.01 ? t.fine.far : to(F[o + 9])]);
        if (!p) { stands.delete(t.key); continue; }
        g = { id: spareNext++, n: 0 };
        ghosts.set(gk, g);
        H.emit({ op: 'boot-model', model: g.id, piece: p, matBase: m.matBase, of: m.id, near: t.fine.near, far: t.fine.far, size: p.buf.byteLength }, p.buf);
      }
      g.n++; t.ghost = [gk, g];
      const u = src.slice(t.i * 16, t.i * 16 + 16), f = new Float32Array(u.buffer);
      u[12] = g.id; f[14] = t.fine.near; f[15] = t.fine.far;
      const p = instances(u);
      t.shown = true;
      H.emit({ op: 'boot-add', id: t.id, piece: p, tagged: tagsOf(t.c.tagged?.iobjects, t.i), matBase: t.c.matBase, size: 0, fine: t.c.id, coarse: t.c.id }, p.buf);
    }
  }
  function dropStand(t) {
    stands.delete(t.key);
    if (t.kind === 'group') t.coarse.lends--;
    if (t.shown) H.emit({ op: 'boot-drop', id: t.id });
    if (t.ghost && !--t.ghost[1].n) { ghosts.delete(t.ghost[0]); H.emit({ op: 'boot-unmodel', model: t.ghost[1].id }); }
    if (t.tex) { for (const g of t.tex) H.release(H.texs[g]); t.tex = null; }
  }
  const sweep = () => { for (const t of [...stands.values()]) if (covered(t)) dropStand(t); };

  // ---- fill
  const dist = (x, z) => { const [ex, ez] = H.eye(); return Math.hypot(x - ex, z - ez); };
  const wallDist = (c) => (c.walls || c.wallBoxes ? bootGap(c, ...H.eye()) : Math.max(0, dist(c.x, c.z0) - c.half));
  let landTimer = 0;
  function later(kind, rank, run, at) { queue.push({ kind, rank, run, at }); }
  function pump() {
    if (phase !== 'fill') return;
    if (H.land?.on && !H.land.urgent) { clearTimeout(landTimer); landTimer = setTimeout(pump, 200); return; }
    const most = { tex: TEX_FLY, geo: GEO_FLY, cell: CELL_FLY };
    let cells = false;
    queue = queue.filter((q) => {
      if (fly[q.kind] >= most[q.kind]) return true;
      fly[q.kind]++;
      let over = false;
      const end = () => { if (over) return; over = true; fly[q.kind]--; stat.filled++; setTimeout(pump, 0); };
      if (q.kind === 'cell') cells = true;
      q.run(end);
      return false;
    });
    if (cells) H.plan();
    if (!queue.length && !fly.tex && !fly.geo && !fly.cell && !busy) {
      if (H.governed && !raised) {
        // Counted as pending, so that a settle does not end in the gap before the textures are raised.
        if (H.cells.some((c) => c.state === LOADING)) { if (!pump.gap) { pump.gap = true; busy++; setTimeout(() => { pump.gap = false; busy--; pump(); }, 100); } return; }
        if (restoring) { if (!pump.gap) { pump.gap = true; busy++; setTimeout(() => { pump.gap = false; busy--; pump(); }, 100); } return; }
        raised = true; busy++;
        const list = [...coarse].filter((t) => t.state === LIVE && H.moves(t));
        for (const t of list) { coarse.delete(t); roaming?.low.add(t); }
        H.raise(list, () => {
          // Copies of data maps are smaller than the smallest class.
          for (const t of list) if (t.kind !== 'color' && t.state === LIVE && t.had === 0 && !t.mp.busy) { coarse.add(t); later('tex', 0, (end) => fillTex(t, end)); }
          busy--; pump();
        });
      } else finish();
    }
    H.changed();
  }
  /** Coarse copies the fill left behind go to the governor. */
  function free(t) {
    if (!coarse.delete(t)) return;
    H.unplace?.(t);
    if (t.mp) delete t.mp.bheld;
    if (t.state !== LIVE) return;
    if (t.kind !== 'color' && t.had === 0 && !t.mp?.busy && !t.texLost) H.startTex(t, () => H.resettle?.(t));
    else H.resettle?.(t);
  }
  function finish() {
    for (const t of [...stands.values()]) dropStand(t);
    for (const t of [...coarse]) free(t);
    phase = 'done'; copies.clear(); for (const id of [...ahead.keys()]) forget(id); fill.phase(H.governed ? 'play' : 'off');
    for (const c of H.cells) { c.binst = c.stands = c.allModels = c.sc = null; c.bqueued = false; }
    for (const t of H.texs) { t.blow = null; t.bspots = t.bfrom = null; }
    close.end(); borrow?.clear(); scene = R = null; byCell.clear(); byModel.clear();
    for (const m of H.models) { m.bgot = m.sc = m.bseen = null; m.bkeep = false; }
    H.emit({ op: 'boot-done' });
    H.ended();
    H.plan();
  }
  let restoring = 0;
  /** Replaces a coarse copy by what the loader wants now. */
  function fillTex(t, end) {
    if (rising.has(t)) { rising.get(t).push(rising.get(t).restoring ? () => fillTex(t, end) : end); return; }
    if (!coarse.has(t) || t.state !== LIVE) return end();
    H.unplace?.(t);
    coarse.delete(t);
    if (t.mp) delete t.mp.bheld;
    rising.set(t, [end]);
    H.startTex(t, () => {
      const w = rising.get(t) ?? [];
      rising.delete(t);
      if (t.state === LIVE) H.resettle?.(t);
      for (const f of w) f();
      if (t.state === LIVE) H.resettle?.(t);
    });
  }
  /** Texels across that the spots of a texture ask for from the eye. */
  function demand(t) {
    const [ex, ez] = H.eye(), ey = eyes[0][1];
    let most = 0;
    for (const s of t.bspots ?? []) {
      const d = Math.max(1, Math.hypot(s[0] - ex, s[1] - ey, s[2] - ez) - s[3]);
      if (d <= s[5]) most = Math.max(most, s[4] / Math.max(s[6] ?? 0, d));
    }
    return most;
  }
  function fillModel(m, end) {
    if (partial.has(m) && (m.state === LOADING || m.bmore)) { const was = m.bafter; m.bafter = () => { was?.(); fillModel(m, end); }; return; }
    if (!partial.has(m) || m.state !== LIVE) return end();
    const miss = m.levels.map((_, k) => k).filter((k) => !m.bgot.has(k));
    loadLevels(m, miss, () => { partial.delete(m); sweep(); end(); });
  }
  function fillCell(c, end) {
    if (trimmed.has(c) && c.state === LOADING) { c.bafter = () => fillCell(c, end); return; }
    if (!trimmed.has(c) || c.state !== LIVE) return end();
    trimmed.delete(c);
    if (H.governed && !H.room()) {
      // Short of room, the governor decides afresh whether the whole cell fits.
      const have = new Set(c.models);
      if (c.allModels.some((g) => !have.has(g))) { H.stop(c); H.plan(); return end(); }
    }
    const have = new Set(c.tex), haveM = new Set(c.models);
    const tex = c.list.filter((g) => !have.has(g)), mods = c.allModels.filter((g) => !haveM.has(g));
    c.tex = c.tex.concat(tex); c.models = c.models.concat(mods);
    let left;
    c.freedEnd = end;
    const done = () => { if (c.freedEnd === end) c.freedEnd = null; if (H.filled && c.state === LIVE && c.models === now) H.filled(c); end(); };
    const now = c.models;
    left = tex.length + mods.length + 1;
    const fin = () => { if (!--left) done(); };
    for (const g of tex) H.acquire(H.texs[g], 3, fin);
    for (const g of mods) { H.uses?.(c, H.models[g]); H.acquire(H.models[g], 3, fin); }
    fin();
  }

  /** Loads levels `ks` of a live or loading model and sends them. */
  function loadLevels(m, ks, done, first = false, w = { prio: 3 }) {
    const got = [];
    let left = ks.length;
    const gen = m.bgen;
    const land = () => {
      if (H.model && gen === m.bgen) {
        const all = (m.bseen ??= new Array(m.levels.length));
        for (const [k, r] of got) all[k] = { g: r.g, rows: r.rows };
        H.model(m, all, m.bgot.size + got.length >= m.levels.length);
      }
      const tex = [...got.reduce((s, [, r]) => H.texOf(m, r.mats, s), new Set())].filter((g) => !m.tex.includes(g));
      let n = tex.length + 1;
      const one = () => {
        if (--n) return;
        if (gen !== m.bgen || (first ? !m.refs : m.state !== LIVE)) {
          for (const g of tex) H.release(H.texs[g]);
          if (first) { m.tex = []; m.state = IDLE; m.wait = []; m.bgot = null; partial.delete(m); }
          return done();
        }
        m.tex = m.tex.concat(tex);
        const levels = got.map(([k, r]) => {
          m.bgot.add(k);
          const l = m.levels[k];
          if (m.bkeep && phase === 'hold') copies.set(l, readPiece(r.parts[0].buf.slice(0)));
          return { piece: r.parts[0], near: l.near, far: l.far };
        });
        H.emit({ op: first ? 'model' : 'boot-levels', id: m.id, matBase: m.matBase, levels, size: levels.reduce((s, l) => s + l.piece.buf.byteLength, 0), tex: m.tex.slice() }, ...levels.map((l) => l.piece.buf));
        if (first) H.settle(m, LIVE);
        done();
      };
      for (const g of tex) H.acquire(H.texs[g], first ? m.prio : w.prio, one);
      one();
    };
    if (!left) return land();
    for (const k of ks) H.loadPiece(m.levels[k], first ? m : w, (r, e) => { if (r) got.push([k, r]); else H.fail(`model ${m.id}`, e); if (!--left) land(); });
  }

  /** Adds what a later look chose to things already loaded. */
  function topCell(c) {
    const w = byCell.get(c);
    if (!w || !trimmed.has(c) || c.state !== LIVE) return;
    for (const id of w) if (!c.models.includes(id)) {
      c.models = c.models.concat(id); busy++;
      H.acquire(H.models[id], -19, () => { busy--; H.changed(); });
    }
  }
  function topModel(m) {
    if (m.bafter && m.state !== LOADING && !m.bmore) { const f = m.bafter; m.bafter = null; return f(); }
    if (phase !== 'hold' || !partial.has(m) || m.state !== LIVE || m.bmore) return;
    const ks = [...(byModel.get(m) ?? [])].filter((k) => !m.bgot.has(k));
    if (!ks.length) return;
    busy++; m.bmore = true;
    loadLevels(m, ks, () => { busy--; m.bmore = false; if (m.bgot?.size === m.levels.length) partial.delete(m); placeInsts(); sweep(); topModel(m); H.changed(); });
  }

  let early = false, nearAt = null;
  const closeAt = () => nearAt ?? view.near ?? view.close ?? [eyes[0][0], eyes[0][2]];
  const near = nearPlan(H, {
    trimmed, partial, lod: view.lod, close,
    reads: cfg.near && nearReads(H, { scene: () => scene, eyes: () => eyes, view, partial, reads: (list, o) => { if (planned) fill.plan(list, o); else parked.push(() => { if (phase === 'hold') fill.plan(list, o); }); } }),
    top(c, ids, done) {
      if (!trimmed.has(c) || !c.allModels) return done();
      const have = new Set(c.tex), had = new Set(c.models);
      const tex = c.list.filter((g) => !have.has(g)), mods = ids.filter((g) => !had.has(g));
      // Short of room, the governor decides afresh whether the whole cell fits, as in fillCell.
      if (H.governed && !H.room() && mods.length && !c.bafresh) {
        c.bafresh = true; H.stop(c); H.plan(); return done();
      }
      c.tex = c.tex.concat(tex); c.models = c.models.concat(mods);
      if (c.allModels.every((g) => had.has(g) || mods.includes(g))) trimmed.delete(c);
      let left = tex.length + mods.length + 1;
      const gen = c.gen;
      const fin = () => {
        if (--left) return;
        if (H.filled && c.state === LIVE && gen === c.gen && !c.freedEnd) H.filled(c);
        if (phase !== 'done' && stands.size) sweep();
        done();
      };
      for (const g of tex) H.acquire(H.texs[g], -18, fin);
      for (const g of mods) { H.uses?.(c, H.models[g]); H.acquire(H.models[g], -18, fin); }
      fin();
    },
    whole(m, done, want) {
      if (m.bnear && [...(want ?? m.levels.keys())].every((k) => m.bnearKs.has(k) || m.bgot?.has(k))) { m.bnear.push(done); return; }
      if (m.bmore || m.state === LOADING) {
        const was = m.bafter, first = m.state === LOADING;
        m.bafter = () => {
          was?.();
          // The hold ended while the model loaded, so nothing else fills it.
          if (first && !was && phase === 'fill' && partial.has(m) && m.state === LIVE) { later('geo', 0, (end) => fillModel(m, end)); pump(); }
          this.whole(m, done, want);
        };
        return;
      }
      if (!partial.has(m) || m.state !== LIVE) return done();
      const ks = m.levels.map((_, k) => k).filter((k) => !m.bgot.has(k) && (!want || want.has(k)));
      if (!ks.length) return done();
      m.bnearKs = new Set(ks);
      m.bmore = true; m.bnear = [done];
      loadLevels(m, ks, () => { const l = m.bnear; m.bmore = false; m.bnear = null; if (m.bgot?.size === m.levels.length) partial.delete(m); placeInsts(); sweep(); topModel(m); for (const d of l) d(); H.changed(); }, false, { prio: -18 });
    },
  });

  const B = {
    get holding() { return phase === 'hold'; },
    get active() { return phase !== 'done'; },
    stats: () => ({ phase, ...stat, close: { ...close.st, left: close.left(), gone: close.gone() }, left: queue.length, near: { ...near.st, left: near.on ? near.left : near.st.left ?? 0, layers: near.on ? near.layers() : near.st.layers ?? {} } }),
    allow: (ms) => near.allow(ms),
    near(x, z, id, ms) {
      if (phase === 'hold' && H.governed) { nearAt = [x, z]; close.choose(x, z); near.begin(x, z, id, ms); } else near.st.seq = id;
    },
    init(layers) {
      scene = sceneOf(layers, index, K);
      // Records usually follow the layers' order; a loader that orders them otherwise is matched by range.
      const same = (a, b) => a && a.len === b.len;
      let byKey = null;
      scene.cells.forEach((c, i) => {
        let real = H.cells[i];
        if (!same(real, c) || real.x !== c.x) {
          byKey ??= new Map(H.cells.map((q) => [keyOf(q), q]));
          real = byKey.get(c.key);
        }
        if (real) { c.real = real; real.sc = c; if (c.walls) { real.walls = c.walls; real.wallsRank = c.wallsRank; } if (c.wallBoxes) real.wallBoxes = c.wallBoxes; }
      });
      scene.models.forEach((m, i) => { const real = H.models[i]; if (real && real.levels.length === m.levels.length) { m.real = real; real.sc = m; } });
      scene.cells = scene.cells.filter((c) => c.real);
      for (const m of scene.models) if (!m.real) m.levels = [];
      for (const t of H.texs) {
        let r = index.tex[keyOf(t)];
        for (const [L, e] of t.bfrom ?? []) {
          r ??= coarseOf(index, K, L, e);
          if (Array.isArray(e.where) && Array.isArray(e.where[0])) (t.bspots ??= []).push(...e.where);
        }
        t.bfrom = null;
        if (!r) continue;
        const q = K.at(H.files[texFile], r[0], r[1]), at = { f: H.file(q.url), off: q.off, len: r[1] };
        if (r[2] & SAME) { t.bsame = at; continue; }
        t.blow = t.llow = at;
      }
      if (H.governed) { const L = lookahead(H, withDeps(scene, index), I); fill.expectSoon(L.soon); if (wide) { roaming = L; L.within(index.box, cfg.focal); fill.foresee(L.likely, L.keep); } else fill.widen(L.near); }
      spareNext = H.models.length; spareEnd = H.models.length + 1024; // hiding takes spare ids from the top
      close.init(scene);
      close.choose(...closeAt().slice(0, 2));
      choose();
    },
    hurry: () => { close.lift(); fill.hurry(); },
    uses: (c) => roaming?.uses(c) ?? null,
    escape: () => fill.escape?.(),
    /** What a landing (mqlod-land.js) needs of the fill. */
    land: {
      low: (t) => roaming?.low.add(t),
      tight: (on) => { fill.tight(on); if (on) fill.narrow(); },
      plan: (list, o) => { if (roaming && phase === 'fill') fill.plan(list, o, true); },
      around: (at, only) => roaming?.around(at, only) ?? [],
      wake: () => fill.wake(),
      owes: (c) => phase === 'fill' && (c.levels ? partial.has(c) : trimmed.has(c) || !!c.freedEnd || !!c.bafter),
      /** Starts the queued fill of `o` now. False when none is queued. */
      start(o, done) {
        const q = phase === 'fill' && queue.find((e) => e.at === o);
        if (!q) return false;
        queue = queue.filter((e) => e !== q);
        fly.geo++;
        q.run(() => { fly.geo--; stat.filled++; setTimeout(pump, 0); done(); });
        return true;
      },
    },
    /** Fetches ahead what a jump to (x, z) will read. The jump itself then plans no further reads. */
    expect(x, z) {
      if (!roaming || (phase !== 'done' && !(phase === 'fill' && H.land?.takes(x, z)))) return false;
      if (phase === 'fill') { fill.tight(true); fill.narrow(); setTimeout(() => { if (!H.land?.on) fill.tight(false); }, 5000); }
      if (H.land) fill.plan(...H.land.ahead(roaming.around, x, z, JUMP), true); else fill.plan(roaming.around([x, z]), JUMP, true);
      expected = { x, z, until: performance.now() + 12000 };
      return true;
    },
    /** Around the governor's planning. After a jump everything in reach is planned at once. */
    before() { if (phase !== 'hold') { near.follow(...H.eye()); close.follow(...H.eye()); } if (roaming && phase === 'done' && roaming.moved() > 30) fill.defer(); },
    after(jump) {
      close.lift();
      if (cfg.near && H.governed && phase === 'hold' && !early) { early = true; near.early(...H.eye()); }
      if (!roaming) return;
      roaming.track(jump);
      const E = jump && expected, [x, z] = H.eye();
      if (jump) { expected = null; if (phase === 'fill' && !H.land?.on) fill.tight(false); }
      if (jump && phase === 'done' && !(E && performance.now() < E.until && Math.hypot(x - E.x, z - E.z) < 80)) fill.plan(...(H.land?.on ? H.land.ahead(roaming.around, x, z, JUMP) : [roaming.around(), JUMP]), true);
      else fill.resume();
    },
    /** Serves a read, from bytes fetched ahead where there are any. */
    take(src, owner, done) {
      if (src.afterLand && owner !== src) owner.afterLand = true;
      fill.tight(!!H.land?.on);
      if (phase === 'done' && !H.governed) return null;
      if (src.bsame) src = src.bsame;
      if (planned) return fill.take(src, owner, done);
      const h = { dead: false };
      parked.push(() => {
        if (h.dead) return;
        const give = (b, e) => { if (!h.dead) done(b, e); };
        const inner = fill.take(src, owner, give) ?? H.plainRead(src, owner, give);
        Object.defineProperty(h, 'dead', { get: () => !!inner?.dead, set: (v) => { if (inner) inner.dead = v; } });
      });
      return h;
    },
    /** Cells out of their own reach that stand in for something nearer. */
    wants: (c) => close.has(c) || (phase === 'hold' && byCell.has(c) && !!c.stands),
    keeps: (c) => close.has(c) || (phase !== 'done' && !!c.lends),
    prio: (c) => close.prio(c),
    close,

    ahead: (c) => near.ahead(c),
    rank: (c) => (phase === 'hold' ? near.rank(c) : -1),
    holds(c) { return c.state === IDLE && (phase === 'hold' ? !byCell.has(c) && !near.has(c) : phase === 'fill' && !!c.bqueued); },
    cellTex: (c) => (phase === 'hold' && c.sc?.s && !near.has(c) ? [] : c.list),
    /** Called once a cell's geometry is decoded. Returns the models to wait for. */
    cellModels(c, parts) {
      if (phase === 'done') return c.models;
      c.allModels = c.models;
      for (const t of c.stands ?? []) if (stands.has(t.key) && !t.tex) cutGroup(t, parts);
      c.stands = null;
      if (phase !== 'hold' || !c.sc?.s) return c.models;
      const n = parts.reduce((s, p) => s + p.inst.count, 0);
      if (n) { c.binst = new Uint32Array(n * 16); let o = 0; for (const p of parts) { c.binst.set(new Uint32Array(p.buf, p.inst.off, p.inst.count * 16), o); o += p.inst.count * 16; } }
      trimmed.add(c);
      const all = near.choose(c);
      if (all) {
        c.bafresh = true;
        return [...new Set([...(byCell.get(c) ?? []), ...all])];
      }
      // The coarse model standing in for one of this cell's may belong to another cell.
      borrow?.note(c, c.allModels, byCell.get(c));
      return [...(byCell.get(c) ?? [])];
    },
    landed(c) {
      if (phase === 'done') return;
      c.freedEnd?.(); c.freedEnd = null;
      if (c.bafter) { const f = c.bafter; c.bafter = null; f(); } else if (phase === 'hold') { topCell(c); near.landed(c); }
      if (waiting.length) placeInsts();
      if (stands.size) sweep();
    },
    /** Whether t shows its coarse copy. The loader leaves such textures' classes alone until they are filled. */
    coarse: (t) => coarse.has(t) || rising.has(t),
    startTex(t) {
      if (phase !== 'hold') return false;
      if (!t.blow) return false;
      t.state = LOADING; t.gen = (t.gen ?? 0) + 1;
      H.read(t.blow, t, (bytes) => {
        const whole = () => { t.blow = null; if (!t.refs) { t.state = IDLE; t.wait = []; return; } H.startTex(t); };
        if (!bytes) return whole();
        const how = { mode: H.mode, mask: t.mask || 15, cut: t.cut, want: t.want === 'rgba' ? 'rgba' : 'bc7', plain: false };
        H.decode({ type: 'tex', bytes, cls: 0, kind: t.kind, how }, t, (r) => {
          if (!r || r.bitmap) { r?.bitmap?.close(); return whole(); }
          if (!t.refs) { t.state = IDLE; t.wait = []; return; }
          // A loader that moves live textures between classes takes the copy at its own size. One that cannot
          // gets it in the lower mips of the class it asks for now.
          const cls = H.moves(t) ? 0 : Math.max(0, H.kept(t));
          if (H.moves(t) || t.mp) t.had = cls;
          H.placed?.(t);
          coarse.add(t); stat.coarse++;
          H.emit({ op: 'tex', id: t.id, cls, low: true, kind: t.kind, users: (t.packed ??= Int32Array.from(t.users)), size: r.size, format: r.format, buf: r.buf, offs: r.offs }, r.buf);
          H.settle(t, LIVE);
          if (phase === 'fill' && !(H.governed && !raised && H.moves(t))) { later('tex', 0, (end) => fillTex(t, end)); pump(); }
          else if (phase === 'done') free(t);
        });
      });
      return true;
    },
    /** Sends the coarse copy of `t` again where the renderer lost it. False when `t` is not held coarse. */
    restore(t, done) {
      if (rising.has(t)) { rising.get(t).push(done); return true; }
      if (!coarse.has(t) || !t.blow) return false;
      const gen = (t.gen = (t.gen ?? 0) + 1);
      rising.set(t, Object.assign([done], { begun: true, restoring: true }));
      restoring++;
      const end = (ok) => {
        const w = rising.get(t) ?? [];
        rising.delete(t);
        restoring--;
        if (!ok && t.gen === gen && t.state === LIVE) { coarse.delete(t); H.unplace?.(t); if (t.mp) delete t.mp.bheld; }
        for (const f of w) f(ok);
        if (phase === 'fill') pump();
      };
      H.read(t.blow, t, (bytes) => {
        if (!bytes) return end(false);
        const how = { mode: H.mode, mask: t.mask || 15, cut: t.cut, want: t.want === 'rgba' ? 'rgba' : 'bc7', plain: false };
        H.decode({ type: 'tex', bytes, cls: 0, kind: t.kind, how }, t, (r) => {
          if (!r || r.bitmap) { r?.bitmap?.close(); return end(false); }
          if (t.gen !== gen || t.state !== LIVE) return end(false);
          const cls = H.moves(t) ? 0 : Math.max(0, H.kept(t));
          if (H.moves(t) || t.mp) t.had = cls;
          t.raw = undefined;
          H.emit({ op: 'tex', id: t.id, cls, low: true, kind: t.kind, users: (t.packed ??= Int32Array.from(t.users)), size: r.size, format: r.format, buf: r.buf, offs: r.offs }, r.buf);
          end(true);
        });
      });
      return true;
    },
    /** The loader wants to reload t. Returns true when that is taken over here. */
    reloading(t, done) {
      if (rising.has(t)) {
        if (rising.get(t).begun) { rising.get(t).push(done); return true; }
        rising.get(t).begun = true;
        return false;
      }
      if (!coarse.has(t)) return false;
      if (phase === 'hold' && !t.texLost) {
        // Held back until the fill, which replaces the copy.
        if (t.mp) t.mp.bheld = true;
        queueMicrotask(done);
        return true;
      }
      fillTex(t, done);
      return true;
    },
    startModel(m) {
      if (phase !== 'hold') { m.bgot = null; return false; }
      const ks = near.model(m.id) ? new Set(near.some(m.id) ? [...(byModel.get(m) ?? []), ...near.some(m.id)] : m.levels.keys()) : byModel.get(m);
      if (!ks) return false;
      m.state = LOADING; m.tex = []; m.bgot = new Set(); m.bseen = null; m.bgen = (m.bgen ?? 0) + 1;
      if (ks.size < m.levels.length) partial.add(m);
      loadLevels(m, [...ks], () => {
        if (waiting.length) placeInsts();
        if (phase === 'fill' && partial.has(m) && !m.bafter) { later('geo', 0, (end) => fillModel(m, end)); pump(); }
        topModel(m);
      }, true);
      return true;
    },
    borrow: (r) => borrow?.before(r),
    gone(r) {
      if (coarse.delete(r)) { H.unplace?.(r); r.bgoal = undefined; if (r.mp) delete r.mp.bheld; }
      if (partial.delete(r) || r.bgot) { r.bgot = null; r.bgen = (r.bgen ?? 0) + 1; }
    },
    owesModel: (m, k) => !!m.bmore || (partial.has(m) && (!m.bgot?.has(k) || !queue.some((q) => q.at === m))),
    stopped(c) {
      trimmed.delete(c); c.binst = null;
      if (c.bafter) { const f = c.bafter; c.bafter = null; f(); }
      c.freedEnd?.(); c.freedEnd = null; near.stopped(c);
      for (const t of [...stands.values()]) if (t.c === c || t.coarse === c || t.fine === c) dropStand(t);
    },
    capped: (c) => phase === 'hold' && !byCell.has(c) && !close.has(c) && near.capped(c),
    pending() {
      if (phase === 'done') return 0;
      return busy + (phase === 'fill' ? queue.length + fly.tex + fly.geo + fly.cell : Math.max(near.owed(), near.on && close.left() ? 1 : 0));
    },
    /** The real opening cameras. */
    look(more) {
      if (phase !== 'hold') return;
      eyes = eyes.concat(more);
      choose();
      for (const c of trimmed) topCell(c);
      for (const m of [...partial]) topModel(m);
      placeInsts();
      H.plan();
    },
    release() {
      if (phase !== 'hold') return;
      near.end();
      close.release();
      phase = 'fill';
      fill.phase('fill');
      // Rank by nearness to the eye; what stands in for something in view goes first.
      const rank = new Map();
      const mark = (o, d) => rank.set(o, Math.min(rank.get(o) ?? Infinity, d));
      const where = new Map();
      for (const c of H.cells) {
        const d = wallDist(c);
        for (const g of c.list) mark(H.texs[g], d);
        for (const id of c.allModels ?? []) { const m = H.models[id]; where.set(m, Math.min(where.get(m) ?? Infinity, d)); for (const g of m.tex) mark(H.texs[g], d); }
      }
      for (const t of stands.values()) {
        if (t.kind === 'group') mark(t.fine, -1000 + (t.fine.walls || t.fine.wallBoxes ? wallDist(t.fine) : dist(t.exact[0], t.exact[1])));
        else mark(t.fine.m, -1000 + wallDist(t.c));
      }
      // A governor admits cells in its own order and within its budget.
      if (H.governed) { for (const c of H.cells) if (c.state === IDLE && !byCell.has(c) && (near.ahead(c) || dist(c.x, c.z0) - c.half * 1.5 < c.reach + cfg.margin)) { stat.held++; later('none', close.has(c) ? -1000 + wallDist(c) : wallDist(c) + 200, (end) => end(), c); } }
      else for (const c of H.cells) {
        if (c.state !== IDLE || byCell.has(c)) continue;
        const d = Math.max(0, dist(c.x, c.z0) - c.half);
        if (d >= c.reach + cfg.margin) continue;
        stat.held++; c.bqueued = true;
        later('cell', rank.get(c) ?? d + 200, (end) => {
          c.bqueued = false; c.freedEnd = end;
          queueMicrotask(() => { if (c.state !== LOADING) { c.freedEnd = null; end(); } });
        }, c);
      }
      for (const m of partial) later('geo', rank.get(m) ?? (where.get(m) ?? 500) + 100, (end) => fillModel(m, end), m);
      for (const c of trimmed) later('geo', wallDist(c) + 300, (end) => fillCell(c, end), c);
      // Textures that gain the most go first; those the loader keeps at the coarse size go last.
      for (const t of coarse) {
        if (H.governed && H.moves(t)) { later('none', 300, (end) => end(), t); continue; }
        const gain = t.bgoal ?? H.kept(t), d = t.bspots ? 2000 / (1 + demand(t) * 20) : rank.get(t) ?? 400;
        later('tex', gain > 0 ? d / (1 + gain * 0.5) : 1e5 + d, (end) => fillTex(t, end), t);
      }
      queue.sort((a, b) => a.rank - b.rank);
      const known = queue.filter((q) => q.at).map((q) => [q.at, q.rank]);
      if (H.governed) {
        queue = queue.filter((q) => q.kind !== 'none');
        // Reads made while the governor chooses wait here for a moment, to be planned with the rest.
        fill.defer();
        H.plan();
        foresee(known.filter(([r]) => r.type === 'tex' || r.levels || r.state !== IDLE));
      } else foresee(known);
      pump();
    },
  };
  return B;
}

/** hookPlan, with the records first pointed at their places in a laid-out build. */
export function hookPlan(make, cfg, F, H) {
  if (cfg.only) return { W: F, begin(layers) { relocate(cfg.only, cfg.only.base, H, layers); return null; }, message: () => false };
  const K = hook(make, cfg, F, H), begin = K.begin;
  if (cfg.index.layout) K.begin = (layers) => { relocate(cfg.index.layout, cfg.base, H, layers); return begin(layers); };
  return K;
}
