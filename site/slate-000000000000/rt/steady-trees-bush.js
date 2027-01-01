// Shrubs and hedges cross-fade over time, as trees do.
// Their fade spanned ±8% of the switch distance, 3.5 m at 22 m, which a fast car crosses in 0.13 s. They now take
// gc-wcrown's timed fade and its records. While driving fast the band widens inward so that the fade fits, inside
// the overlap of the levels. On foot the band stays as it was, and fewer shrubs draw both levels at once.
// A resident level of a plant stays drawn while its other levels are absent. Where both levels are absent, the
// plant is drawn at its baked spot with a resident level of the same plant, until its own cell is ready.
// ?steadytrees=0 leaves shrubs as they were.

import { CU_VIEW } from './render-cull.js';
import { ownerStem, stemOf } from './steady-cover-index.js';
import { readPiece, writePiece } from './format.js';
import { codecOf, codecUrls } from './load-codec.js';
import { layoutOf } from './boot-layout.js';

export const OVERLAP = 0.2, SLACK = 5, HOLD = 0.5, NARROW = 4;

export const steadyTreesOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadytrees') !== '0';

/** Runs [from, to) of shrub and hedge model ids, numbered across layers. */
export function bushModels(layers) {
  const out = [];
  let at = 0;
  for (const L of layers ?? []) {
    if (L.name === 'u-trees') (L.models ?? []).forEach((m, i) => {
      if (!m?.key || m.levels?.length !== 1 || /^(u_|veg_|urn)|crop|grass|reed|fountain/.test(m.key)) return;
      const last = out.at(-1);
      if (last && last[1] === at + i) last[1]++; else out.push([at + i, at + i + 1]);
    });
    at += L.models?.length ?? 0;
  }
  return out;
}

/** How far the band reaches inside and outside switch e. */
export function band(e, base, wide) {
  const h = e > 0 && e < 1e8 ? e * base : 0;
  if (!(h > 0)) return [0, 0];
  const most = Math.max(h, Math.min(Math.max(h, e * OVERLAP), h + SLACK));
  const inside = Math.max(h, Math.min(2 * wide - h, most));
  return [inside, Math.max(h, Math.min(2 * wide - inside, most))];
}

/** Widens at once and narrows after fades under way have ended. */
export function widener(secs) {
  let wide = 0, hold = 0;
  return (speed, dt, reset) => {
    const want = speed * secs * 0.4;
    if (reset || want >= wide) { wide = want; hold = HOLD; }
    else if (hold > 0) hold -= dt;
    else wide = Math.max(want, wide - NARROW * dt);
    return wide;
  };
}

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`steady-trees-bush: anchor missing: ${a.slice(0, 60)}`); return s.replace(a, () => b); };
const resub = (s, a, b) => { if (!a.test(s)) throw new Error(`steady-trees-bush: anchor missing: ${a}`); return s.replace(a, b); };

/** Settings ride in the spare limits y and z of the fifth culling view. */
export function cullWGSL(src, runs) {
  const mine = runs.map(([a, b]) => `(m >= ${a}u && m < ${b}u)`).join(' || ') || 'false';
  // steady-trees-fade.js may already have widened the band of trees.
  const shared = src.includes('fn stBand(');
  let s = swap(src, 'fn wcNear(d: f32, e: f32) -> bool {', /* wgsl */`var<private> sbOn: bool;
fn sbBush(m: u32) -> bool { return U.views[4].lim.z > 0.0 && knob().z > 0.0 && (${mine}); }
fn sbBand(e: f32) -> vec2f {
  let h = uHalf(e);
  if (h <= 0.0) { return vec2f(0.0); }
  let w = 2.0 * U.views[4].lim.y;
  let most = max(h, min(max(h, e * ${OVERLAP.toFixed(2)}), h + ${SLACK.toFixed(1)}));
  let inside = max(h, min(w - h, most));
  return vec2f(inside, max(h, min(w - inside, most)));
}
fn sbIn(d: f32, b: vec2f) -> bool { return d >= b.x - sbBand(b.x).x && d < b.y + sbBand(b.y).y; }
fn wcNear(d: f32, e: f32) -> bool {
  if (sbOn) { let b = sbBand(e); return b.x > 0.0 && d - e > -b.x && d - e < b.y; }`);
  if (shared) {
    s = swap(s, 'let stB = stBand(e); let h = (stB.x + stB.y) * 0.5;', 'let stB = select(stBand(e), sbBand(e), sbOn); let h = (stB.x + stB.y) * 0.5;');
    s = swap(s, 'let span = clamp(2.0 * U.views[3].lim.z / h, 1.0, 2.0);', 'let span = clamp(2.0 * select(U.views[3].lim.z, U.views[4].lim.y, sbOn) / h, 1.0, 2.0);');
  } else {
    s = swap(s, '  let h = uHalf(e);\n  let u = (d - e) / h;', '  let sbB = select(vec2f(uHalf(e)), sbBand(e), sbOn); let h = (sbB.x + sbB.y) * 0.5;\n  let u = select((d - e) / h, (d - e + sbB.x) / h - 1.0, sbOn);');
    s = swap(s, `  var p: f32; var goal: bool;
  if (!held) {
    goal = u >= 0.0; p = select(0.0, 1.0, goal);
  } else {
    p = f32(st & 0x7fffu) / 32767.0; goal = (st & 0x8000u) != 0u;
    // Speed away from the trunk, in half bands a second.
    let away = -dot(normalize(root - U.eye.xz + vec2f(1e-4, 0.0)), U.views[2].lim.zw) * knob().x * wcLod() / h;
    let lead = clamp(away * U.views[3].lim.y * 0.5, -0.9, 0.9);
    // An early switch is undone only by moving back, or once the eye is well past the switch.
    if (!goal) { goal = u > 0.25 || (away > 0.1 && u > -max(lead, 0.0)); }
    else { goal = !(u < -0.25 || (away < -0.1 && u < -min(lead, 0.0))); }
    let step = U.views[1].lim.w;
    p = select(max(p - step, 0.0), min(p + step, 1.0), goal);
  }
  p = clamp(p, saturate(u), saturate(u + 1.0));`, `  var p: f32; var goal: bool;
  let secs = U.views[3].lim.y;
  // Speed away from the trunk, in half bands a second.
  let away = -dot(normalize(root - U.eye.xz + vec2f(1e-4, 0.0)), U.views[2].lim.zw) * knob().x * wcLod() / h;
  let span = select(1.0, clamp(2.0 * U.views[4].lim.y / h, 1.0, 2.0), sbOn);
  let most = select(0.9, 1.0, span > 1.0);
  let lead = clamp(away * secs * 0.5, -most, most);
  let moved = abs(away) * U.views[1].lim.w * secs;
  let enters = !held && span > 1.0 && 1.0 - abs(u) <= moved * 1.5 && away * u < 0.0;
  if (!held && !enters) {
    goal = select(u >= 0.0, d >= e, sbOn); p = select(0.0, 1.0, goal);
  } else {
    if (held) { p = f32(st & 0x7fffu) / 32767.0; goal = (st & 0x8000u) != 0u; }
    else { goal = d >= e; p = select(0.0, 1.0, goal); }
    // An early switch is undone only by moving back, or once the eye is well past the switch.
    if (!goal) { goal = u > 0.25 || (away > 0.1 && u > -max(lead, 0.0)); }
    else { goal = !(u < -0.25 || (away < -0.1 && u < -min(lead, 0.0))); }
    var step = U.views[1].lim.w;
    if (span > 1.0 && (away > 0.0) == goal) {
      let left = select(p, 1.0 - p, goal);
      step = max(step, left * moved / max(1.0 - select(-u, u, goal) + moved, 1e-3));
    }
    p = select(max(p - step, 0.0), min(p + step, 1.0), goal);
  }
  p = clamp(p, saturate((u - 1.0 + span) / span), saturate((u + 1.0) / span));`);
  }
  s = swap(s, '  let x = xf(i);\n', '  let x = xf(i);\n  sbOn = sbBush(m.x);\n');
  s = resub(s, /if \((!stT && )?!uIn\(d, band\)\) \{ return; \}/, (_, t = '') => `if (${t}!uIn(d, band) && !(sbOn && sbIn(d, band))) { return; }`);
  s = resub(s, /if \(!uIn\(d, hb\)( && !\(stT && stIn\(d, hb\)\))?\) \{ return; \}/, (_, t = '') => `if (!uIn(d, hb)${t} && !(sbOn && sbIn(d, hb))) { return; }`);
  s = resub(s, /if \(!uIn\(d, lb\)( && !\(stT && stIn\(d, lb\)\))?\) \{ continue; \}/, (_, t = '') => `if (!uIn(d, lb)${t} && !(sbOn && sbIn(d, lb))) { continue; }`);
  return swap(s, 'wcT = (cl[wcF].info & 16u) != 0u && wcTree(wcF);', 'wcT = (cl[wcF].info & 16u) != 0u && (sbOn || wcTree(wcF));');
}

/** Called by the renderer after gc-wcrown, before culling is built. */
export function steadyTreesBush(app, E) {
  if (!E.wcrown || !steadyTreesOn()) return;
  const runs = bushModels(app.layers);
  if (!runs.length) return;
  const state = (app.steadyTreesBush = { on: false, why: '', wide: 0 });
  let built = false, frame = -1, follow = null;
  const cull0 = E.cull, knobs0 = E.knobs, keep = keepPlants(app, state);
  E.cull = (src) => {
    const out = cull0(src);
    keep.table(out);
    if (!out.includes('fn wcPhase(')) { state.why = 'no timed fade'; return out; }
    try {
      const r = cullWGSL(out, runs);
      built = state.on = true;
      return r;
    } catch (e) { state.why = String(e?.message ?? e); console.warn(state.why); return out; }
  };
  E.knobs = (cu, i, f, cap) => {
    knobs0(cu, i, f, cap);
    const o = i + 4 * CU_VIEW;
    if (!cap) keep.frame(f);
    if (!built || cap || (cu[i + CU_VIEW + 1] & 1) === 0) { cu[o + 1] = 0; cu[o + 2] = 0; return; }
    const now = cu[i + CU_VIEW + 2] & 0xffff, reset = frame < 0 || ((now - frame) & 0xffff) !== 1;
    frame = now;
    follow ??= widener(cu[i + 3 * CU_VIEW + 1]);
    const speed = Math.hypot(cu[i + 2 * CU_VIEW + 2], cu[i + 2 * CU_VIEW + 3]) * cu[i];
    cu[o + 1] = state.wide = follow(speed, Math.min(Math.max(f.dt || 0, 0), 0.1), reset);
    cu[o + 2] = 1;
  };
}

const PLANT = /plant|flora|shrub|bush|hedge|flower/;
const HUNG = /^u_|^urn|ivy|drape|trail|spill|crop|:cast|:shadow/;
/** Metres around the player that stand-ins cover, metres of slack, and seconds between looks. */
const COVER = 140, COVER_SLACK = 50, LOOK = 0.4;
/** Seconds a stand-in stays over the plant that replaced it, so that the plant's fade in is over. */
const HAND = 0.6;
/** Plants remembered from cells left behind. */
const KEPT = 40000;
/** Seconds reads of plant cells wait at most for landmarks with nothing drawn. */
const YIELD = 8;
const OFF = 1e9;
const SHRUB = /(^|[-_.:])(plants?|shrubs?|bush(es)?|hedges?|flora|growth|crops?|flowerbeds?|grass|mulch|weeds?|ivy)($|[-_.:])/i;

const plantCell = (c) => !!c && c.layer.kind === 'trees' && !c.part && !c.shade && !c.side && (PLANT.test(c.tier) || PLANT.test(String(c.chain ?? '')));
const spotKey = (x, z) => (Math.round(x * 4) + 100000) * 200000 + Math.round(z * 4) + 100000;
const cellGap = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.h, 0), Math.max(Math.abs(z - c.z) - c.h, 0));

/** Reads the instances of plant cells alone, a few kilobytes each, without waiting for their models. */
function cellReader(app) {
  let w = null, n = 0, Y;
  const jobs = new Map(), codecs = new Map();
  const open = () => {
    if (w) return w;
    w = new Worker(new URL('./load-work.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { const j = jobs.get(data.id); jobs.delete(data.id); if (data.error) j?.no(new Error(data.error)); else j?.ok(data); };
    w.onerror = () => { for (const j of jobs.values()) j.no(new Error('decoder')); jobs.clear(); };
    return w;
  };
  return async (L, e) => {
    const src = e.src ?? L.pack ?? 'pack.bin', len = e.len;
    const m = app.moved && src[0] === '/' ? app.moved.at[`${src}:${e.off ?? 0}:${len}`] : null;
    let url = m ? app.moved.url : new URL(src, L.dir).href, off = m ? m.at : e.off ?? 0;
    const T = app.bootStart?.layout ?? app.bootLayout;
    if (Y === undefined) Y = T ? layoutOf(T, app.base) : null;
    const to = Y?.find(url, off, len);
    if (to !== undefined) ({ url, off } = Y.place(to));
    const q = globalThis.__shipped?.place(url, off, len);
    if (q) [url, off] = q;
    const r = await fetch(url, { headers: { range: `bytes=${off}-${off + len - 1}` } });
    if (!r.ok) throw new Error(`plant cell: ${r.status}`);
    let bytes = await r.arrayBuffer();
    if (r.status === 200) bytes = bytes.slice(off, off + len);
    if (bytes.byteLength !== len) throw new Error('plant cell: short read');
    const W = open(), job = { type: 'piece', bytes, raw: e.raw, id: ++n }, name = codecOf(L, e);
    if (name) {
      if (!codecs.has(L.name)) {
        codecs.set(L.name, codecs.size);
        W.postMessage({ type: 'codec', codec: codecs.get(L.name), spec: { name, urls: codecUrls(app.world, name, app.base), layer: L.name, shared: L.shared ? new URL(L.shared, L.dir).href : undefined } });
      }
      job.codec = codecs.get(L.name); job.meta = e;
    }
    const got = await new Promise((ok, no) => { jobs.set(n, { ok, no }); W.postMessage(job, [bytes]); });
    const p = got.parts[0];
    return new Uint32Array(p.buf, p.inst.off, p.inst.count * 16).slice();
  };
}

export function keepPlants(app, state, read = app.get ? cellReader(app) : null) {
  const st = (state.cover = { held: 0, stands: 0, made: 0, covered: 0, handed: 0, read: 0, unread: 0, ms: 0 });
  let registered = null, probe = -1, unowned = false, travels = 0, loader = null, C = null, R = null, I = null, table = -1, handles = null, send = null, told = false;
  let models = [], stems = new Map(), roots = [], all = new Set(), up = new Map(), down = new Map();
  const maps = new Map(), known = new Map(), live = new Map(), stands = new Map(), held = new Set();
  let rootSet = new Set(), epoch = 0, off = null, lx = 0, lz = 0, marks = [], yielding = -1, yields = false;
  let dirty = true, handing = false, wait = 0, ex = NaN, ez = NaN, clock = 0;
  state.stands = () => [...stands.values()].flatMap((l) => l.map((s) => s.h));

  const ready = (m) => C.R.modelReady(m) && (R.hide?.levels?.(m)?.length ?? 1) > 0;
  const lent = (m) => !ready(m) && (R.hide?.levels?.(m)?.length ?? 0) > 0;
  const whole = (id) => C.R.whole(id);
  const resident = (m) => {
    if (ready(m)) return m;
    let best = -1;
    for (const o of stems.get(models[m].stem) ?? []) if (ready(o) && (best < 0 || models[o].near > models[best].near)) best = o;
    return best;
  };

  function write(h, k, a, b) {
    const P = R.hide?.kept?.(h);
    if (!P || table < 0) return;
    const t = k * 16, bit = P.iout[t + 15] & 1;
    P.of[t + 14] = a; P.of[t + 15] = b;
    P.iout[t + 15] = (P.iout[t + 15] & ~1) | bit;
    P.if_[t + 14] = a; P.if_[t + 15] = b;
    P.iu[t + 15] &= ~1;
  }
  function flush(h, lo, hi) {
    const P = R.hide?.kept?.(h), G = app.coverFadeSetup?.R;
    if (!P || !G || table < 0 || hi < lo) return;
    G.write(table + (P.ia + lo) * 4, P.iout.subarray(lo * 16, (hi + 1) * 16), (hi - lo + 1) * 4);
    G.stir?.();
  }

  function index() {
    I = C.api.index;
    models = []; stems = new Map();
    for (const L of I.layers) for (const m of L.L.models ?? []) {
      const ls = (m.levels ?? []).filter((l) => l.len > 0), id = models.length;
      const plant = L.kind === 'trees' && ls.length > 0 && !!m.key && !ownerStem(m) && !/^u_/.test(m.key);
      const e = { id, plant, stem: `${L.name}|${stemOf(m)}`, near: ls.length ? Math.min(...ls.map((l) => l.near ?? 0)) : 0, far: Math.max(0, ...ls.map((l) => (l.far > 0 ? l.far : OFF))), free: plant && !HUNG.test(m.key) };
      models.push(e);
      if (plant) (stems.get(e.stem) ?? stems.set(e.stem, []).get(e.stem)).push(id);
    }
    all = new Set(I.cells.filter(plantCell).map((c) => c.id));
    const walk = (id, next) => {
      const seen = new Set(), todo = [...next(id)];
      while (todo.length) { const k = todo.pop(); if (k !== id && all.has(k) && !seen.has(k)) { seen.add(k); todo.push(...next(k)); } }
      return [...seen];
    };
    up = new Map(); down = new Map(); roots = [];
    for (const id of all) {
      up.set(id, walk(id, I.coarse)); down.set(id, walk(id, I.fine));
      if (!up.get(id).length && I.cells[id].e.insts !== 0) roots.push(id);
    }
    rootSet = new Set(roots);
    const by = new Map();
    for (const c of I.cells) {
      if (c.part || c.side || !/hero|landmark/.test(c.layer.name ?? '') || !(c.e.len > 0)) continue;
      const rs = I.root(c.id), k = Math.min(...rs), rank = rs.includes(c.id) ? 1e3 : c.rank;
      const b = by.get(k) ?? by.set(k, new Map()).get(k);
      (b.get(rank) ?? b.set(rank, []).get(rank)).push(c.id);
    }
    marks = [...by.values()].map((b) => [...b.keys()].sort((p, q) => q - p).map((k) => b.get(k)));
    yielding = -1; yields = false;
    probe = roots.find((id) => SHRUB.test(I.cells[id].tier) && !I.cells[id].layer.empty && !/indoor|interior|inside|shadow|shade|cast|glow|sign|relief/i.test(`${I.cells[id].layer.name} ${I.cells[id].tier}`)) ?? -1;
    unowned = false;
  }

  /** Opts shrubs in where they are not. The keeper replaces a registration with the next, so one already there stays. */
  function register(K) {
    if (!K?.register || (K.owned === 0 && K.stats && K.stats.refused === undefined)) return;
    if (probe < 0 || !K.owns) {
      if (registered === K) return;
      if (!globalThis.__steadyShrubs) { K.register('shrub'); globalThis.__steadyShrubs = true; }
      registered = K;
      return;
    }
    if (K.owns(probe)) { registered = K; return; }
    if (registered === K && unowned) return;
    K.register('shrub');
    globalThis.__steadyShrubs = true;
    registered = K;
    unowned = !K.owns(probe);
  }

  function listOf(inst) {
    const f = new Float32Array(inst.buffer, inst.byteOffset, inst.length), list = [];
    for (let t = 0; t < inst.length; t += 16) {
      const m = models[inst[t + 12]];
      if (!m?.plant) continue;
      const a = Math.max(f[t + 14], m.near), b = Math.min(f[t + 15] > 0 ? f[t + 15] : OFF, m.far);
      if (!(b > a)) continue;
      list.push({ k: t >> 4, m: m.id, a, b, key: `${spotKey(f[t + 3], f[t + 11])}:${m.stem}` });
    }
    return list;
  }
  function added(id, o, inst) {
    if (!inst) return;
    (live.get(o.cell) ?? live.set(o.cell, []).get(o.cell)).push({ id, list: listOf(inst), raw: inst.slice() });
    dirty = true;
  }
  function exact(ps) {
    const rows = [], seen = new Map();
    for (const p of ps) for (const l of p.list) {
      if (!models[l.m].free) continue;
      const was = seen.get(l.key);
      if (was) { if (l.b > was.far) { was.far = l.b; was.m = l.m; was.raw = p.raw.slice(l.k * 16, l.k * 16 + 16); } continue; }
      const r = { m: l.m, key: l.key, far: l.b, raw: p.raw.slice(l.k * 16, l.k * 16 + 16) };
      seen.set(l.key, r); rows.push(r);
    }
    return { rows, exact: true };
  }
  /** The exact plants of a cell that was loaded, kept for a return. */
  function remember(cell) {
    const ps = live.get(cell);
    if (ps && rootSet.has(cell) && whole(cell)) known.set(cell, exact(ps));
  }
  const asked = new Set();
  let reading = 0;
  function ask(id) {
    if (!read || yields || reading >= 2 || asked.has(id) || known.get(id)?.exact || I.cells[id].e.len > 200000) return;
    asked.add(id); reading++;
    const c = I.cells[id], base = c.layer.model, was = epoch;
    read(c.layer.L, c.e).then((raw) => {
      if (was !== epoch) return;
      for (let t = 12; t < raw.length; t += 16) raw[t] += base;
      known.set(id, exact([{ raw, list: listOf(raw) }]));
      st.read++;
    }).catch(() => { st.unread++; }).finally(() => { if (was !== epoch) return; reading--; dirty = true; });
  }
  /** These reads pass by the planner, so they wait while a landmark has nothing drawn. */
  function yieldTo(x, z) {
    const bare = marks.some((l) => l[0].some((id) => cellGap(I.cells[id], x, z) < I.cells[id].reach) && !l.some((ids) => ids.every((id) => C.R.ready(id))));
    if (!bare) { yielding = -1; yields = false; return; }
    if (yielding < 0) yielding = clock;
    yields = clock - yielding < YIELD;
    if (yields) dirty = true;
  }
  /** Forgets the plants furthest off once too many are remembered. */
  function forget(x, z) {
    let n = 0;
    for (const k of known.values()) n += k.rows.length;
    if (n <= KEPT) return;
    const far = [];
    for (const id of known.keys()) {
      const d = cellGap(I.cells[id], x, z);
      if (d >= 2 * COVER && !stands.has(id)) far.push([d, id]);
    }
    far.sort((a, b) => b[0] - a[0]);
    for (const [, id] of far) {
      if (n <= KEPT) break;
      n -= known.get(id).rows.length;
      known.delete(id); asked.delete(id);
    }
  }

  /** Plants that a resident level draws now. */
  function drawnOf(ids) {
    if (maps.has(ids[0])) return maps.get(ids[0]);
    const out = new Map();
    maps.set(ids[0], out);
    for (const id of ids) for (const p of live.get(id) ?? []) {
      const P = R.hide?.kept?.(p.id);
      if (!P || !whole(id)) continue;
      for (const l of p.list) {
        if (!(ready(l.m) || lent(l.m)) || P.of[l.k * 16 + 14] >= OFF) continue;
        const k = l.key, o = out.get(k);
        if (o) { o.a = Math.min(o.a, P.of[l.k * 16 + 14]); o.b = Math.max(o.b, P.of[l.k * 16 + 15]); o.list.push([p.id, l]); }
        else out.set(k, { a: P.of[l.k * 16 + 14], b: P.of[l.k * 16 + 15], list: [[p.id, l]] });
      }
    }
    return out;
  }
  const near = (map, r) => map.get(r.key);

  /** A resident plant level reaches over the level of the same plant that a cell otherwise ready lacks. */
  function hold(root) {
    const ids = [root, ...down.get(root)].filter(whole);
    if (!ids.length) return;
    if (ids.every((id) => C.R.ready(id))) return;
    const lack = new Map();
    for (const id of ids) for (const p of live.get(id) ?? []) for (const l of p.list) {
      if (ready(l.m) || lent(l.m)) continue;
      const o = lack.get(l.key);
      if (o) { o.a = Math.min(o.a, l.a); o.b = Math.max(o.b, l.b); } else lack.set(l.key, { a: l.a, b: l.b });
    }
    if (!lack.size) return;
    const map = drawnOf([root, ...down.get(root)]);
    for (const [k, l] of lack) {
      const o = map.get(k);
      if (!o) continue;
      let inner = o.list[0], outer = o.list[0];
      for (const q of o.list) { if (q[1].a < inner[1].a) inner = q; if (q[1].b > outer[1].b) outer = q; }
      const a = Math.min(o.a, l.a), b = Math.max(o.b, l.b);
      if (a > o.a - 0.5 && b < o.b + 0.5) continue;
      for (const q of inner === outer ? [inner] : [inner, outer]) {
        const P = R.hide?.kept?.(q[0]), t = q[1].k * 16;
        write(q[0], q[1].k, q === inner ? a : P.of[t + 14], q === outer ? b : P.of[t + 15]);
        flush(q[0], q[1].k, q[1].k);
      }
      o.a = a; o.b = b;
      if (!held.has(k)) { held.add(k); st.held++; }
    }
  }

  function make(root, rows) {
    const c = I.cells[root], base = c.layer.model, u = new Uint32Array(rows.length * 16), f = new Float32Array(u.buffer);
    rows.forEach((r, i) => {
      const t = i * 16;
      u.set(r.raw, t);
      u[t + 12] = r.use - base;
      f[t + 14] = 0; f[t + 15] = r.far;
    });
    const h = R.addPiece(readPiece(writePiece({ inst: u })), { matBase: c.layer.base, modelBase: base, stand: true, fine: root, coarse: root });
    if (h == null) return;
    const l = stands.get(root) ?? stands.set(root, []).get(root);
    l.push({ h, rows, gone: new Float32Array(rows.length).fill(-1), off: new Uint8Array(rows.length), left: rows.length });
    st.made++; st.covered += rows.length;
  }

  function end(root) {
    for (const s of stands.get(root) ?? []) R.dropPiece(s.h);
    stands.delete(root);
  }

  function cover(root, x, z) {
    const c = I.cells[root], d = cellGap(c, x, z), l = stands.get(root), ids = [root, ...down.get(root)];
    if (d > COVER + (l ? COVER_SLACK : 0)) {
      if (l && (app.keep ?? globalThis.__steadyKeepOf?.())?.mayDrop?.(root, 'stand') !== false) end(root);
      return;
    }
    const done = whole(root) && C.R.ready(root);
    if (done && !l) return;
    if (!l) { ask(root); if (!known.has(root)) return; }
    const map = drawnOf(ids), kept = new Set();
    if (l) {
      const busy = ids.some((k) => (handles?.[k] ?? []).some((h) => app.coverFade?.busy?.(h)));
      for (const s of [...l]) {
        const P = R.hide?.kept?.(s.h);
        let lo = Infinity, hi = -1;
        s.rows.forEach((r, i) => {
          const hidden = P && P.of[i * 16 + 14] >= OFF;
          if (s.off[i]) {
            if (!hidden) { write(s.h, i, OFF, OFF * 2); lo = Math.min(lo, i); hi = Math.max(hi, i); }
            return;
          }
          const o = map.get(r.key), lost = !ready(r.use) && !lent(r.use);
          if (!lost && (!o || o.b < r.far - 1) && !done) { s.gone[i] = -1; kept.add(r.key); return; }
          if (s.gone[i] < 0) s.gone[i] = clock;
          handing = true;
          if (!lost && !hidden && (clock - s.gone[i] < HAND || busy) && clock - s.gone[i] < 2) { kept.add(r.key); return; }
          write(s.h, i, OFF, OFF * 2);
          s.off[i] = 1; s.left--; st.handed++;
          lo = Math.min(lo, i); hi = Math.max(hi, i);
        });
        flush(s.h, lo, hi);
        if (!s.left) { R.dropPiece(s.h); l.splice(l.indexOf(s), 1); }
      }
      if (!l.length) stands.delete(root);
      else if (l.length >= 3) return;
    }
    if (done || d > COVER) return;
    const out = [];
    for (const r of known.get(root).rows) {
      if (kept.has(r.key) || map.has(r.key)) continue;
      const use = resident(r.m);
      if (use >= 0) out.push({ ...r, use });
    }
    if (out.length) make(root, out);
  }

  function attach(inner) {
    if (C) detach();
    C = inner;
    const was = ++epoch, mine = () => was === epoch;
    index();
    const wrap = C.wrap, a0 = C.added, d0 = C.dropped, f0 = C.frame, m0 = C.modelAdded, g0 = C.modelDropped;
    off = C.api.on?.((e) => { if (mine() && !dirty && (e.ready.some((id) => all.has(id)) || e.gone.some((id) => all.has(id)))) dirty = true; });
    const owner = new Map();
    C.added = function (id, o, rec, from, src, inst, ...rest) {
      const r = a0.call(this, id, o, rec, from, src, inst, ...rest);
      if (mine() && o.cell !== undefined && all.has(o.cell)) { added(id, o, inst); owner.set(id, o.cell); }
      return r;
    };
    C.dropped = function (id) {
      const cell = owner.get(id);
      if (mine() && cell !== undefined) {
        remember(cell);
        owner.delete(id);
        const l = (live.get(cell) ?? []).filter((p) => p.id !== id);
        if (l.length) live.set(cell, l); else live.delete(cell);
        dirty = true; wait = 0;
      }
      return d0.call(this, id);
    };
    C.modelAdded = function (h, m, ...rest) { if (mine() && models[m]?.plant) dirty = true; return m0.call(this, h, m, ...rest); };
    C.modelDropped = function (h, m, ...rest) { if (mine() && models[m]?.plant) { dirty = true; wait = 0; } return g0.call(this, h, m, ...rest); };
    C.wrap = function (apply, L) {
      if (mine()) { handles = L.handles; send = L.send; R = app.renderer; told = false; }
      const run = wrap.call(this, apply, L);
      const then = (c) => { const r = run(c); if (mine() && c.op === 'cell' && all.has(c.id)) { dirty = true; if (!c.more) remember(c.id); } return r; };
      then.failed = run.failed;
      return then;
    };
    C.frame = function (f) {
      const changed = mine() && step(f);
      return f0.call(this, f) || changed;
    };
  }

  function detach() {
    for (const root of [...stands.keys()]) end(root);
    if (typeof off === 'function') off();
    off = null;
    for (const m of [maps, known, live, held, asked]) m.clear();
    handles = send = null; told = false; reading = 0;
    dirty = true; handing = false; wait = 0; ex = ez = NaN;
    st.stands = 0;
  }

  /** Tells a planner outside a worker of the car and of travels. */
  function lead(x, z) {
    const follow = globalThis.__steadyPlantsFollow;
    if (!follow) return;
    if (app.loader?.ready && loader !== app.loader) {
      const L = (loader = app.loader), ready0 = L.ready;
      L.ready = function (...a) {
        travels++;
        follow(lx, lz, clock, false);
        const r = ready0.apply(this, a);
        const end = () => { travels--; };
        Promise.resolve(r).then(end, end);
        return r;
      };
    }
    lx = x; lz = z;
    follow(x, z, clock, (!travels || !!loader?.away) && !app.bootSide?.holding);
  }

  function step(f) {
    if (!R || !handles) return false;
    if (app.bootSide?.holding) {
      if (told) lead(f.car?.[0] ?? f.eye[0], f.car?.[2] ?? f.eye[2]);
      return false;
    }
    const K = app.keep ?? globalThis.__steadyKeepOf?.();
    register(K);
    if (!told && send) { told = true; send({ op: 'cover', play: true, scaled: !!app.preset?.load }); }
    const dt = Math.min(Math.max(f.dt || 0, 0), 0.1);
    clock += dt; wait -= dt;
    const x = f.car?.[0] ?? f.eye[0], z = f.car?.[2] ?? f.eye[2];
    if (told) lead(x, z);
    const moved = !(Math.hypot(x - ex, z - ez) < 8);
    if (wait > 0 && !(moved && wait < LOOK - 0.1)) return false;
    if (!dirty && !moved && !handing) return false;
    const flushed = C.flush();
    handing = false;
    dirty = false; wait = LOOK; ex = x; ez = z; maps.clear();
    const t0 = performance.now(), made = st.made;
    const todo = [];
    for (const root of roots) {
      const d = cellGap(I.cells[root], x, z);
      if (d <= 2 * COVER || stands.has(root)) todo.push([d, root]);
    }
    todo.sort((a, b) => a[0] - b[0]);
    yieldTo(x, z);
    for (const [d, root] of todo) {
      if (d < 2 * COVER && !whole(root)) ask(root);
      if (d < COVER + COVER_SLACK) {
        hold(root);
        if (registered && whole(root)) app.keep?.shown?.(root);
      }
      cover(root, x, z);
    }
    forget(x, z);
    if (held.size > KEPT) held.clear();
    st.stands = stands.size;
    st.ms += performance.now() - t0;
    return flushed || st.made !== made;
  }

  let inner = app.coverInner;
  if (inner) attach(inner);
  // The loader reads the cover before the first frame, so this joins at once, also behind an earlier setter.
  const was = Object.getOwnPropertyDescriptor(app, 'coverInner');
  const get = () => (was?.get ? was.get.call(app) : inner);
  if (!was || (was.configurable && ('value' in was || was.set))) Object.defineProperty(app, 'coverInner', { configurable: true, enumerable: true, get, set: (v) => {
    inner = v;
    was?.set?.call(app, v);
    const c = get();
    if (c && c !== C) attach(c);
  } });

  return {
    table(src) { const m = /const T_INST = (\d+)u;/.exec(src); if (m) table = +m[1]; },
    frame() { if (app.coverInner && app.coverInner !== C) attach(app.coverInner); },
  };
}
