// What a settle after a jump waits for. Runs inside load-plan.js beside the roaming governor.
//
// A settle used to wait for all scenery in reach, kilometres of it, and during the opening fill for the whole
// fill. On a slow link that outlasted the cover. Here only the cells around the landing load while the settle
// waits, nearest first, with their models and textures. The rest follows once the settle is over, and the wait
// ends early when loading stalls.

import { isLandMid } from './near-land-mid.js';
import { WIDE, gap, landingIndex, landingSet, midLevel, nearGap } from './mqlod-cover.js';
import { hurryCell } from './land-wake.js';
import { coverReady } from './steady-cover-plan.js';
import { nearestLandmark, sharpFirst } from './near-land-sharp.js';

/** Longest wait in ms, and the wait after which the nearest detail is no longer waited for once the coarse level is in. */
export const LONGEST = 11000, SOON = 6000;
/** Metres from the opening point beyond which a settle leaves the opening load (boot-side.js). */
const AWAY = 80;
/** Milliseconds after a wait, and metres, within which another move shares its limit. */
const SAME = 5000, AREA = 150;

/** Seconds of downloading a landing may plan for. Beyond that textures come as their small copies first. */
const ROOM = 3, RATE = 6e6;
/** Metres within which the coarse level of every layer comes before all else. */
const STREET = 70;
/** Small copies replaced by their originals at once after a landing. */
const SHARPEN = 12;

/** Reads of a lean landing bridge short gaps only, so that the link carries what is needed. */
export const TIGHT = { gap: 512 << 10, most: 4e6, span: 2 << 20 };
/** Longest the neighbourhood keeps the link to itself after a capped wait, in ms. */
const TAIL = 10000;

const IDLE = 0, LOADING = 1, LIVE = 2;

/**
 * H: { cells, models, texs, active, stop, hurry, changed, plan(), opening(), openGate(), margin, eye(), layers,
 *      rate(), gov, read, decode, emit, settle, reload, mode, cached(t) }
 */
export function landing(H) {
  const st = { landings: 0, capped: 0, ms: 0, left: 0, most: 0, held: 0, lean: 0, copies: 0, coarse: 0, close: 0, coarseLeft: 0, ids: [] };
  let armed = false, home = null, at = null, over = false, t0 = 0, timer = 0, owed = 0, turn = 0, gave = 0, tail = false, planned = 0;
  let index = null, opened = false;
  const names = [];
  for (const L of H.layers ?? []) for (const c of L.cells ?? []) if (c.len > 0) names.push(L.name ?? '');
  let coarse = new Set(), close = new Set(), set = [], ended = -1e9, began = -1e9, fills = new Set(), asked = false, root = [0, 0];
  const near = (c) => coarse.has(c) || close.has(c);
  const pick = (x, z) => landingSet(H.cells, (index ??= landingIndex(H.layers, H.cells)), x, z, (c) => gap(c, x, z) < c.reach + H.margin);
  const order = (c, x, z, first = coarse) => {
    const d = nearGap(c, x, z), kind = index.ground(c.id) ? 0 : /facade|hero/.test(names[c.id]) ? 0.5 : /trees/.test(names[c.id]) ? 1 : 1.5;
    return (first.has(c) ? (d <= STREET ? -40 : -34) : d <= 20 ? -37 : -30) + kind + Math.min(0.9, d / WIDE);
  };

  // What the governor sees of the opening load while a landing is under way.
  let inner = null, full = false;
  const view = {
    get holding() { return !!inner?.holding; },
    get active() { return !!inner?.active; },
    holds: (c) => (c.state === IDLE && (!near(c) || (!opened && close.has(c) && nearGap(c, at[0], at[1]) > 20 && !midLevel(c) && !isLandMid(c)))) || !!inner?.holds?.(c),
    wants: (c) => !!inner?.wants?.(c),
    keeps: (c) => !!inner?.keeps?.(c),
    ahead: (c) => !!inner?.ahead?.(c),
    rank: (c) => inner?.rank?.(c) ?? -1,
    prio: (c) => (near(c) ? order(c, at[0], at[1]) : null),
    coarse: (t) => soft.has(t) || !!inner?.coarse?.(t),
  };

  // ---- small copies of textures, for landings too heavy for the link
  let lean = false, sharpening = 0, fresh = false;
  const soft = new Set(), later = [];
  /** Whether the neighbourhood of (x, z) would take too long to download whole. */
  function heavy(x, z) {
    const uses = H.opening()?.uses;
    if (!uses || !H.gov?.moves) return false;
    const seen = new Set();
    let n = 0;
    const add = (r) => {
      if (seen.has(r) || r.state !== IDLE || r.parked) return;
      seen.add(r);
      if (r.type === 'tex') { if (!H.cached(r)) n += Math.max(0, r.len); } else for (const l of r.levels) n += l.len;
    };
    const want = pick(x, z);
    for (const c of [...want.coarse, ...want.close]) {
      if (c.state !== IDLE) continue;
      n += c.len;
      for (const g of c.list) add(H.texs[g]);
      for (const r of uses(c) ?? []) add(r);
    }
    return n > Math.min(H.rate(), RATE) * ROOM;
  }
  const copies = (t) => !!t.llow && t.cls > 0 && H.gov.moves(t) && !H.cached(t);
  function sharpen() {
    while (sharpening < SHARPEN && later.length && !at) {
      const t = later.shift();
      if (t.state !== LIVE || t.raw !== undefined || t.mp.busy) continue;
      t.mp.busy = true; sharpening++;
      H.reload(t, () => { sharpening--; t.mp.busy = false; if (t.state === LIVE) H.gov.settle(t); sharpen(); H.changed(); });
    }
  }
  const sharp = sharpFirst(H, { soft, back: (t) => { if (!later.includes(t)) later.push(t); if (!at) sharpen(); }, uses: () => H.opening()?.uses, waits: (c) => !!at && !over && wanted(c) });
  function hand() {
    for (const t of soft) {
      if (t.state !== LIVE || t.raw !== undefined) continue;
      H.opening()?.land?.low(t);
      // Copies of data maps are smaller than the smallest class.
      if (t.kind !== 'color') later.push(t);
      fresh = true;
    }
    soft.clear();
    sharp.lead(later);
  }

  const wanted = (c) => (H.gov?.wants ? H.gov.wants(c, at[0], at[1]) : gap(c, at[0], at[1]) < c.reach);
  const owes = (c) => c.state === LOADING || fills.has(c) || (c.state === LIVE && !!c.models?.some((id) => fills.has(H.models[id])));
  /** Cells due here that are still idle: held back by the opening fill, or not yet asked for. */
  function idle() {
    const O = H.opening(), g = H.gov?.stats, short = !!g && (g.held > 0 || g.reach < 1);
    let held = 0, due = 0;
    for (const c of set) {
      if (c.state !== IDLE || !wanted(c)) continue;
      if (!opened && close.has(c) && nearGap(c, at[0], at[1]) > 20 && !midLevel(c) && !isLandMid(c)) { held++; continue; }
      if (O?.holds?.(c)) held++; else if (!short) due++;
    }
    return [held, due];
  }
  const loading = () => { let n = 0; for (const c of set) if (c.state === LOADING) n++; return n; };
  function left() {
    let n = owed + loading();
    st.coarseLeft = 0;
    for (const c of coarse) if (owes(c)) st.coarseLeft++;
    if (!n) {
      if (!opened && at) { opened = true; H.plan(); if (loading()) return loading(); }
      const [held, due] = idle();
      n = held;
      // Ask once more. What the governor still leaves idle it has refused.
      if (due && !asked) { asked = true; H.plan(); n += loading(); }
    }
    return n;
  }
  const mids = () => { if (at && index.mids?.follow(close, set, st)) { asked = false; H.plan(); } };
  const done = () => { owed--; H.changed(); };
  function hurry(c) {
    const p = Math.min(-25, c.prio);
    const raise = (r) => { if (r.state === LOADING && r.prio > p) r.prio = p; };
    for (const g of c.tex) raise(H.texs[g]);
    for (const id of c.models) { const m = H.models[id]; if (m.state === LOADING) { raise(m); for (const g of m.tex) raise(H.texs[g]); } }
    hurryCell(c, p, H.texs, H.models);
  }
  /** Has the opening fill complete `o` now, under the fill's own rules. */
  function start(F, o) {
    if (!F.owes(o) || fills.has(o)) return;
    fills.add(o);
    owed++;
    const mine = turn, end = () => { if (mine !== turn) return; fills.delete(o); done(); };
    L.urgent = true;
    const began = F.start(o, end);
    L.urgent = false;
    if (began) return;
    const poll = () => { if (mine === turn && F.owes(o) && (o.levels || o.state === LIVE || o.state === LOADING)) { if (!o.levels && o.state === LIVE) hurry(o); const t = setTimeout(poll, 100); t.unref?.(); } else end(); };
    poll();
  }
  function fill(F, c) {
    start(F, c);
    if (c.state === LIVE) hurry(c);
    for (const id of c.allModels) start(F, H.models[id]);
  }

  const L = {
    st, urgent: false,
    /** Play has begun: every settle from now on is a landing. */
    arm() { armed = true; },
    /** `on` while a settle asks for everything in reach, as settleFull does. */
    full(on) { full = on; if (on && at) finish(); },
    /** Whoever waited has given up. */
    give() { if (at && !tail && !over) { clearTimeout(timer); over = true; gave = performance.now(); st.capped++; H.openGate(); H.changed(); } },
    /** Whether a settle now waits only for its neighbourhood. */
    get on() { return !!at; },
    get lean() { return !!at && lean; },
    booting: () => !!H.booting?.(),
    settleAll: () => H.settleAll?.(),
    /** The reads to plan ahead for a landing at (x, z), from `around` of boot-keep.js. */
    ahead(around, x, z, usual) {
      if (!at && !this.takes(x, z)) return [around([x, z]), usual];
      const want = at ? { coarse, close } : pick(x, z);
      const list = around([x, z], (c) => want.coarse.has(c) || (want.close.has(c) && (nearGap(c, x, z) <= 20 || midLevel(c) || isLandMid(c)))).map((e) => (e.of ? { src: e.src, rank: order(e.of, x, z, want.coarse) + e.rank * 0.001 } : e));
      return this.leanAt(x, z) ? [list.map((e) => ({ src: this.source(e.src), rank: e.rank })), TIGHT] : [list, TIGHT];
    },
    /** The opening load as the governor should see it. */
    view(O) { if (!at) return O; inner = O; return view; },
    /** Whether what lies around (x, z) is being fetched for a landing. */
    takes: (x, z) => !full && (armed || (!!home && Math.hypot(x - home[0], z - home[1]) > AWAY)),

    /** Whether a landing at (x, z) takes small copies of textures. */
    leanAt: (x, z) => (at ? lean : heavy(x, z)),
    /** What to fetch ahead for `src`. */
    source: (src) => (src.type === 'tex' && copies(src) ? src.llow : src),
    /** Loads `t` as its small copy when the landing is lean. */
    copy(t, whole) {
      if (!at || !lean || !copies(t)) return false;
      t.state = LOADING; t.gen = (t.gen ?? 0) + 1;
      const back = () => { if (!t.refs) { t.state = IDLE; t.wait = []; return; } whole(); };
      H.read(t.llow, t, (bytes) => {
        if (!bytes) return back();
        const how = { mode: H.mode, mask: t.mask || 15, cut: t.cut, want: t.want === 'rgba' ? 'rgba' : 'bc7', plain: false };
        H.decode({ type: 'tex', bytes, cls: 0, kind: t.kind, how }, t, (r) => {
          if (!r || r.bitmap) { r?.bitmap?.close(); return back(); }
          if (!t.refs) { t.state = IDLE; t.wait = []; return; }
          H.gov.admit(t); t.mp.to = 0; t.had = 0; t.raw = undefined; t.lsoft = true;
          soft.add(t); st.copies++;
          H.emit({ op: 'tex', id: t.id, cls: 0, low: true, kind: t.kind, users: (t.packed ??= Int32Array.from(t.users)), size: r.size, format: r.format, buf: r.buf, offs: r.offs }, r.buf);
          H.settle(t, LIVE);
          if (!at || tail) { hand(); fresh = false; H.gov.refresh(); sharpen(); }
          sharp.soon();
        });
      });
      return true;
    },
    /** Before the governor plans a settle at (x, z). */
    begin(x, z) {
      home ??= [x, z];
      const O = H.opening();
      if (O?.holding || full) return;
      // Before play, only a jump out of the opening load.
      if (!armed && !(O?.active && Math.hypot(x - home[0], z - home[1]) > AWAY)) return;
      const again = at && Math.hypot(x - at[0], z - at[1]) < 30;
      // Moves that follow one another closely share one limit.
      const now0 = performance.now(), shared = ((at && !tail) || now0 - ended < SAME) && Math.hypot(x - root[0], z - root[1]) < AREA;
      at = [x, z];
      ({ coarse, close } = pick(x, z));
      sharp.set(nearestLandmark(close, x, z), x, z);
      opened = [...coarse].filter((c) => c.state !== LIVE || (index.on && !coverReady(c.id))).length <= coarse.size * 0.15;
      set = [...coarse, ...close];
      st.coarse = coarse.size; st.close = close.size;
      st.ids = [...coarse, ...[...close].filter((c) => c.wallsRank >= 0)].map((c) => c.id);
      index.mids?.begin(close, st);
      asked = false;
      if (again && !tail) return;
      if (again && now0 - ended < SAME) { tail = false; over = true; clearTimeout(timer); return; }
      turn++; over = tail = false; t0 = now0; st.landings++; st.gave = ''; st.most = st.left = 0; fills = new Set(); owed = 0;
      if (!shared) { began = t0; gave = 0; root = [x, z]; }
      hand(); lean = heavy(x, z); if (lean) st.lean++;
      for (const c of [...H.active]) if (c.state === LOADING && !near(c)) { H.stop(c); st.held++; }
      clearTimeout(timer);
      if (shared && gave) { over = true; return; }
      setTimeout(() => { if (at && !over) H.openGate(); }, 2000).unref?.();
      const soon = H.soon ?? SOON, longest = H.longest ?? LONGEST;
      const watch = () => {
        mids();
        const now = performance.now(), n = left(), spent = now - began;
        if (n) { for (const c of set) if (c.state === LOADING) { c.prio = Math.min(c.prio, order(c, at[0], at[1])); hurry(c); } H.opening()?.land?.wake?.(); }
        for (const c of fills) if (c.state === LIVE && !c.levels) hurry(c);
        const bare = st.coarseLeft > 0 || [...coarse].some((c) => c.state === IDLE && wanted(c));
        if (!opened && (st.coarseLeft <= coarse.size * 0.3 || spent > 1500)) { opened = true; H.plan(); return watch(); }
        if (!n || spent < soon || (bare && spent < longest)) { timer = setTimeout(watch, Math.min(200, soon)); timer.unref?.(); return; }
        over = true; gave = now; st.capped++; st.left = n; st.gave = bare ? 'coarse' : 'detail'; st.ms = Math.round(now - t0); H.openGate(); H.changed();
      };
      timer = setTimeout(watch, Math.min(200, soon));
      timer.unref?.();
    },
    /** After the governor planned. */
    planned() {
      sharp.soon();
      if (!at) return;
      if (at && index.mids?.follow(close, set, st)) { asked = false; setTimeout(() => H.plan(), 0); }
      if (tail) {
        const [x, z] = H.eye();
        if (Math.hypot(x - at[0], z - at[1]) > 60) { clearTimeout(timer); finish(); return; }
        for (const c of set) if (c.state === LOADING) { c.prio = order(c, at[0], at[1]); H.hurry(c); }
        return;
      }
      for (const c of set) {
        if (c.state !== LOADING) continue;
        // The coarse level before the detail, roads before the rest.
        c.prio = order(c, at[0], at[1]);
        H.hurry(c);
        hurryCell(c, Math.min(-25, c.prio), H.texs, H.models);
      }
      H.opening()?.land?.wake?.();
      const O = H.opening(), F = O?.active && O.land;
      if (F) {
        if (planned !== turn) { planned = turn; F.tight(true); F.plan(...L.ahead(F.around, at[0], at[1], TIGHT)); }
        for (const c of set) if (c.allModels && (c.state === LIVE || c.state === LOADING)) fill(F, c);
      }
    },
    /** Textures of the cells held back, so that the budget is shared out with them in mind. */
    later(uses) {
      const out = [];
      if (!at || !uses) return out;
      for (const c of H.cells) {
        if (c.state !== IDLE || near(c) || gap(c, at[0], at[1]) >= c.reach + H.margin) continue;
        for (const g of c.list) out.push(H.texs[g]);
        for (const r of uses(c) ?? []) if (r.type === 'tex') out.push(r);
      }
      return out;
    },
    /** What the settle still waits for. */
    pending() {
      if (over) return 0;
      mids();
      const n = left();
      st.left = n; st.most = Math.max(st.most, n);
      if (!n) st.ms = Math.round(performance.now() - t0);
      return n;
    },
    /** The settle is over: the rest follows, after what a capped wait left owing nearby. */
    end() {
      if (!at || tail) return;
      clearTimeout(timer);
      ended = performance.now();
      opened = true;
      sharp.soon();
      if (over && left()) {
        tail = true;
        const until = performance.now() + TAIL;
        const look = () => { if (performance.now() < until && left()) { timer = setTimeout(look, 200); timer.unref?.(); } else finish(); };
        look();
        return;
      }
      finish();
    },
  };
  function finish() {
    at = null; over = tail = lean = false; owed = 0; turn++; coarse = new Set(); close = new Set(); set = [];
    hand(); H.opening()?.land?.tight(false); fills = new Set();
    const k = turn;
    setTimeout(() => { if (k === turn) { H.plan(); if (fresh) { fresh = false; H.gov.refresh(); } sharpen(); } }, 0);
  }
  return L;
}
