
import { classOf } from './format.js';
import { SPOT } from './roam-demand.js';
import { keeper } from './homehop-keep.js';
import { retries } from './mqpool-retry.js';
import { steadyRetry } from './steady-retry.js';
import { kindOf, sight } from './homehop-sight.js';

const IDLE = 0, LOADING = 1, LIVE = 2;
const SAME = 40;
const INSIDE = { cells: 16, bytes: 1.2e6, every: 900 }, OUTSIDE = { cells: 24, bytes: 2e6, every: 600 };
const TICK = 100, PATIENCE = 30000;
const LATER = 1.5;

const dist = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0));

export function homehop(make, H, B, cfg, opening, K) {
  let kinds = null;
  const kind = (c) => {
    if (!kinds) { kinds = []; for (const L of K.layers) for (const e of L.cells ?? []) if (e.len > 0) kinds.push(kindOf(L.name, e.tier, (e.size ?? 128) / 2)); }
    return kinds[c.id] ?? kindOf('', '', c.half);
  };
  const st = { trips: 0, first: 0, later: 0, left: 0, soft: 0, phase: '' };
  let next = null, S = null, at = null, phase = '', out = false, landed = false, eager = false, timer = 0, wave = -1e9, patience = PATIENCE, eye = [0, 0, 0];
  let later = new Set(), going = new Set(), open = new Set(), soft = new Set(), seenTex = new Map();
  const to = (p) => { phase = st.phase = p; };

  function unseen(t) {
    let v = seenTex.get(t);
    if (v !== undefined) return v;
    v = false;
    if (t.spots && !t.whole && t.cls > 0) {
      const P = t.spots, [x, y, z] = at;
      v = true;
      for (let i = 0; i < P.length; i += SPOT) {
        const d = Math.max(1, Math.hypot(P[i] - x, P[i + 1] - y, P[i + 2] - z) - P[i + 3]);
        if (d > P[i + 5] || classOf((P[i + 4] / Math.max(P[i + 6], d)) * B.focal) === 0) continue;
        if (S.spot(P[i], P[i + 1], P[i + 2], P[i + 3])) { v = false; break; }
      }
    }
    seenTex.set(t, v);
    return v;
  }
  const waits = (t) => {
    if ((phase !== 'hold' && phase !== 'wait') || !(t.had >= 0) || !unseen(t)) return false;
    soft.add(t);
    return true;
  };

  const O = {
    get holding() { return !!opening()?.holding; },
    get active() { return !!opening()?.active; },
    holds: (c) => (later.has(c) && !open.has(c)) || !!opening()?.holds?.(c),
    wants: (c) => !!opening()?.wants?.(c),
    keeps: (c) => !!opening()?.keeps?.(c),
    ahead: (c) => !later.has(c) && !!opening()?.ahead?.(c),
    rank: (c) => opening()?.rank?.(c) ?? -1,
    prio: (c) => opening()?.prio?.(c) ?? null,
    coarse: (t) => !!opening()?.coarse?.(t) || waits(t),
  };
  const start = (c) => {
    if (open.delete(c)) { c.prio = LATER + Math.min(0.9, c.d / 1000); going.add(c); }
    later.delete(c);
    H.start(c);
  };
  const G = make({ ...H, start }, B, cfg, () => (phase ? O : opening()));
  const { plan, admit, finish, survey, cramp, kept, again } = G;
  G.stats.homehop = st;
  const keep = K.acquire && !B.fixed && B.retain ? keeper(G, H, B, cfg, { ...K, opening }) : null;
  if (keep) {
    st.keep = keep.stats;
    G.survey = () => { survey(); keep.opened(); };
    G.cramp = () => { keep.clear(); cramp(); };
    G.kept = (t, c) => { keep.clear(); kept(t, c); };
    G.again = (t) => { if (t.parked) keep.drop(t); else again(t); };
  }
  const retry = retries((t) => G.again(t), () => G.stats, !B.plain);
  G.lost = (t) => { keep?.clear(); retry.lost(t); };

  const retryLost = retry.lost;
  retry.lost = (t) => {
    if (t.parked || !K.lost) return retryLost(t);
    G.stats.lost = (G.stats.lost ?? 0) + 1;
    if (!B.plain && t.raw) { t.want = 'bc7'; t.raw = false; }
    K.lost(t);
  };
  function end() {
    clearTimeout(timer); timer = 0;
    to(''); st.left = 0; S = null; out = landed = eager = false;
    later = new Set(); going = new Set(); open = new Set(); soft = new Set(); seenTex = new Map();
  }
  function begin(view) {
    end();
    at = view.at; S = sight(view); patience = view.patience ?? PATIENCE;
    let first = 0;
    for (const c of H.cells) {
      if (dist(c, at[0], at[2]) >= c.reach + cfg.margin) continue;
      if (S.cell(c, kind(c)) >= 0) first++; else later.add(c);
    }
    to('hold'); st.trips++; st.first = first; st.later = st.left = later.size;
  }

  function feed() {
    clearTimeout(timer); timer = 0;
    if (phase === 'wait') {
      to('fill');
      for (const t of soft) if (t.state === LIVE) { t.mp.late = true; G.settle(t); }
      soft.clear();
    }
    if (phase !== 'fill') return;
    let n = 0, bytes = 0;
    for (const c of going) if (c.state === LOADING) { n++; bytes += c.len; } else going.delete(c);
    const due = [];
    for (const c of later) {
      if (c.state !== IDLE) { later.delete(c); continue; }
      const d = dist(c, eye[0], eye[2]);
      if (d < c.reach + cfg.margin) due.push([d / Math.max(c.reach, 1), c]);
    }
    st.left = due.length + n;
    if (!st.left) { end(); H.changed(); return; }
    const most = out ? OUTSIDE : INSIDE, now = performance.now();
    if (n <= most.cells / 4 && bytes < most.bytes / 2 && now - wave >= most.every && due.length) {
      wave = now;
      due.sort((a, b) => a[0] - b[0]);
      for (const [, c] of due) { if (n >= most.cells || bytes >= most.bytes) break; open.add(c); n++; bytes += c.len; }
      K.plan();
      for (const c of open) later.delete(c);
      open.clear();
    }
    if (phase === 'fill') timer = setTimeout(feed, TICK);
  }
  function rest() {
    if (phase !== 'hold') return;
    to('wait');
    timer = setTimeout(feed, eager || out ? 0 : patience);
  }

  G.plan = (x, y, z, vx, vz, t, o) => {
    eye = [x, y, z];
    keep?.before(x, y, z, o.jump);
    if (next) {
      const v = next; next = null;
      if (Math.hypot(v.at[0] - x, v.at[2] - z) < SAME && !opening()?.holding) begin(v); else end();
    } else if (phase && (o.jump || (landed && H.booting()))) end();
    const r = plan(x, y, z, vx, vz, t, o);
    keep?.after(o.jump);
    return r;
  };
  G.admit = (t) => {
    admit(t);
    if (phase !== 'hold' || !G.moves(t)) return;
    if (t.mp.to > 0 && unseen(t)) { t.mp.to = 0; soft.add(t); st.soft++; }
  };
  G.finish = () => { finish(); keep?.landed(); rest(); };
  G.homehop = {
    tell(m) {
      if (m.view) next = m.view;
      if (m.landed) { next = null; if (phase) { rest(); landed = true; } }
      if (m.out !== undefined && phase) { out = !!m.out; if (out && phase !== 'hold') feed(); }
      if (m.go && phase) { eager = true; if (phase === 'wait') feed(); }
      if (m.end) { next = null; if (phase) { end(); K.plan(); } }
      H.changed();
    },
    owed: (booting) => (booting ? keep?.pending() ?? 0 : phase === 'wait' || phase === 'fill' ? Math.max(1, st.left - going.size) : 0),
    claimed: () => keep?.claimed(),
    acquire: (r, prio, then) => !!keep?.acquire(r, prio, then),
    release: (r) => !!keep?.release(r),
    rests: (pool, w) => phase === 'fill' && !w.n && pool.length > 2 && pool.indexOf(w) >= (out ? Math.max(2, pool.length >> 1) : 2),
  };
  steadyRetry(G, H, K, cfg, opening);
  return G;
}
