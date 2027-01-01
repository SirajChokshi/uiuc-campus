// Models and textures that no cell uses any more stay on the GPU for a while, so that a jump does not decode and
// compress again what both places share. Runs inside load-plan.js beside the roaming governor.
//
// What is kept has no references and stays LIVE. The governor leaves it out of its counts, and it gives way
// whenever the scenery in use needs the room.

import { CLASSES, classOf } from './format.js';
import { hurryWaking } from './land-wake.js';
import { SPOT, spotDemand } from './roam-demand.js';

const IDLE = 0, LIVE = 2;
const chain = (c, plain) => { let n = 0; for (let e = CLASSES[c]; e >= 1; e >>= 1) n += plain ? e * e * 4 : Math.max(1, e >> 2) ** 2 * 16; return n; };
export const BC = CLASSES.map((_, c) => chain(c, false));
const RAW = CLASSES.map((_, c) => chain(c, true));
export const geoBytes = (g) => (g ? g[0] * 32 + g[1] * 4 + g[2] * 64 : 0);

/**
 * Shares of each budget. `keep`: held between jumps. `rest`: in use and kept together between jumps.
 * `pass`: the same while a jump finds out what the new place wants.
 */
export const LIMITS = { tex: { keep: 0.08, rest: 0.5, pass: 0.75 }, geo: { keep: 0.1, rest: 0.6, pass: 0.75 } };
/** Milliseconds a jump may hold on to everything should it never finish, and the same for a placement nobody waits for. */
const PASSING = 10000, LOOSE = 2000;
/** Milliseconds between looks at what is kept in play. */
const EVERY = 1000;

/** How widely a texture is used over the map: the ground its spots cover. */
function spread(t) {
  const S = t.spots;
  if (!S) return 1;
  let a = 0;
  for (let i = 0; i < S.length; i += SPOT) a += S[i + 3] * S[i + 3];
  return Math.sqrt(a);
}

/**
 * G: the governor. H: its host. B: its config.
 * K: { emit(c), acquire(r, prio, then), release(r), reload(t, done), gated(), opening() }.
 */
export function keeper(G, H, B, cfg, K) {
  const L = cfg.homehopKeep ?? LIMITS;
  const texCap = B.tex, geoCap = B.space ?? geoBytes(B.geo);
  const texs = new Map(), models = new Map(); // resource -> bytes
  let texHeld = 0, geoHeld = 0, saved = 0, passing = false, passTimer = 0, looked = 0, turn = 0, eye = [0, 0, 0], owed = 0;
  let later = [], ahead = null;
  const st = { reused: 0, raised: 0, savedMB: 0, texMB: 0, geoMB: 0 };
  const got = [0, 0, 0];

  const sizeOf = (t, c) => (B.plain || t.raw ? RAW : BC)[c];
  const on = () => !K.opening()?.active;
  const mb = (b) => Math.round(b / 1e5) / 10;
  const report = () => { st.texMB = mb(texHeld); st.geoMB = mb(geoHeld); st.savedMB = mb(saved); };
  const demand = (t) => spotDemand(t.spots, eye[0], eye[1], eye[2], B.lead ?? 6, 0, -1, got)[0];

  function unpark(r) {
    if (r.type === 'tex') { texHeld -= texs.get(r); texs.delete(r); } else { geoHeld -= models.get(r); models.delete(r); }
    r.parked = false;
  }
  function evict(r) {
    unpark(r); r.state = IDLE; r.parkTex = null;
    K.emit({ op: r.type === 'tex' ? 'untex' : 'unmodel', id: r.id });
  }

  /** Work saved per byte kept, favouring what is used widely, came back before and went lately. */
  function worth(r, bytes) {
    const back = 1 + Math.min(3, r.backs ?? 0), age = 0.6 ** Math.min(6, turn - r.left);
    if (r.type !== 'tex') return back * age;
    r.spread ??= spread(r);
    // While a jump is under way, what shows from the new place matters most.
    const near = passing && r.spots && demand(r) > 0 ? 100 : 1;
    return (near * back * age * Math.log2(2 + r.spread) * Math.sqrt(BC[r.cls])) / Math.sqrt(bytes);
  }
  function trim(map, held, most) {
    if (held <= most) return;
    const list = [...map].map(([r, b]) => [worth(r, b), r, b]).sort((a, b) => a[0] - b[0]);
    for (const [, r, b] of list) { if (held <= most) break; evict(r); held -= b; }
  }
  /** Bytes the textures waiting at the gate will take. */
  function expected() {
    let n = 0;
    for (const t of H.texs) {
      if (!t.mp?.waiting || t.cls < 0) continue;
      n += BC[t.whole ? t.cls : t.spots && t.cls > 0 ? Math.min(t.cls, classOf(demand(t) * B.focal)) : 0];
    }
    return n;
  }
  /** What is held now, which the governor counts only later. */
  function held() {
    let tex = 0, geo = G.stats.geo, tight = false;
    for (const t of H.texs) if (t.refs > 0 && t.cls >= 0 && !t.mp.waiting) { tex += sizeOf(t, Math.min(t.cls, t.mp.to)); if (t.mp.cut > 0) tight = true; }
    for (const m of H.models) if (m.refs > 0 && !m.in) geo += geoBytes(m.g);
    return { tex, geo, tight };
  }
  function fit() {
    const s = G.stats, tight = s.scale < 1 || s.reach < 1 || s.lod > 1 || s.held > 0 || !!ahead?.tight;
    const used = (ahead ? ahead.tex : s.tex) + (K.gated() && (passing || ahead) ? expected() : 0);
    const most = (o, cap, u) => (tight ? 0 : passing ? cap * o.pass - u : Math.min(cap * o.keep, cap * o.rest - u));
    trim(texs, texHeld, Math.max(0, most(L.tex, texCap, used)));
    trim(models, geoHeld, Math.max(0, most(L.geo, geoCap, ahead ? ahead.geo : s.geo)));
    report();
  }
  function pass(ms) {
    passing = true;
    clearTimeout(passTimer);
    passTimer = setTimeout(() => { rest(); H.changed(); }, ms);
    passTimer.unref?.();
  }
  function rest() {
    clearTimeout(passTimer); passTimer = 0; passing = false;
    wakeLater();
    fit();
  }

  // `t.raw` is unset for a coarse copy left from the opening load.
  const keepable = (t) => t.cls >= 0 && t.had >= 0 && t.had === Math.min(t.cls, t.mp.to) && t.raw !== undefined && !t.mp.busy && !t.mp.hold && !t.mp.owed && !K.opening()?.coarse?.(t);

  /** The last reference to live `r` goes. True when it is kept. */
  function park(r) {
    if (!on()) return false;
    r.parked = true; r.left = turn;
    if (r.type === 'tex') {
      if (!keepable(r)) { r.parked = false; return false; }
      const b = sizeOf(r, r.had);
      texs.set(r, b); texHeld += b;
    } else {
      if (!r.got || !r.real || !r.levels.length) { r.parked = false; return false; }
      const b = geoBytes(r.g);
      models.set(r, b); geoHeld += b;
      // Its textures wait on their own, so that the governor counts none of them.
      const list = (r.parkTex = r.tex); r.tex = [];
      for (const g of list) K.release(H.texs[g]);
    }
    if (!passing && (texHeld > texCap * L.tex.keep * 1.25 + 8e6 || geoHeld > geoCap * L.geo.keep * 1.25 + 4e6)) fit();
    return true;
  }

  function done(t) {
    const w = t.waking; t.waking = null;
    if (!t.refs) { t.refs = 1; K.release(t); return; }
    for (const f of w) f();
  }
  /** Brings a woken texture to the class a fresh load would have. */
  function settleTex(t, chosen) {
    const had = t.had;
    t.mp.surveyed = !!chosen;
    G.admit(t);
    const want = Math.min(t.cls, t.mp.to);
    if (want <= had) {
      if (want < had) {
        if (H.lower) { if (!t.texLost) t.had = want; H.lower(t, want); } else t.mp.to = had;
      }
      return done(t);
    }
    t.mp.busy = true; owed++; st.raised++;
    K.reload(t, () => { t.mp.busy = false; owed--; done(t); H.changed(); });
  }
  function wakeLater() {
    if (!later.length) return;
    const l = later; later = [];
    for (const t of l) settleTex(t, false);
  }

  /** `r` is wanted again. */
  function wake(r, prio, then) {
    saved += (r.type === 'tex' ? texs : models).get(r);
    unpark(r);
    r.refs = 1; r.prio = prio; r.backs = (r.backs ?? 0) + 1;
    G.note?.(r);
    st.reused++;
    r.waking = [then];
    if (r.type === 'tex') {
      // Until the geometry is in, only textures with spots of their own know their class.
      if (K.gated() && !r.spots && !r.whole) { r.mp.to = r.had; r.mp.surveyed = false; later.push(r); return; }
      return settleTex(r, K.gated() && r.mp.surveyed);
    }
    const list = (r.tex = r.parkTex); r.parkTex = null;
    // As for a fresh load, the governor learns what its textures are wanted for.
    G.model?.(r, []);
    let n = list.length + 1;
    const one = () => { if (!--n) done(r); };
    for (const g of list) K.acquire(H.texs[g], prio, one);
    one();
  }

  return {
    stats: st,
    /** True when the acquisition was handled here. */
    acquire(r, prio, then) {
      if (r.parked) { wake(r, prio, then); return true; }
      if (r.waking) { r.refs++; hurryWaking(r, prio, H.texs); r.waking.push(then); return true; }
      return false;
    },
    /** True when the release was handled here. */
    release(r) {
      if (r.waking) { r.refs--; return true; }
      if (r.refs !== 1 || r.state !== LIVE) return false;
      r.refs = 0;
      if (park(r)) return true;
      r.refs = 1;
      return false;
    },
    pending: () => owed + later.length,
    /** Before the governor plans. */
    before(x, y, z, jump) {
      eye = [x, y, z];
      if (jump) ahead = null;
      if (!jump || !on()) return;
      turn++;
      pass(H.booting() ? PASSING : LOOSE);
    },
    after(jump) {
      const now = performance.now();
      if (jump || now - looked > EVERY) { looked = now; fit(); }
    },
    /** The gate opened: everything the new place wants has been claimed. */
    opened() { ahead = null; wakeLater(); if (passing) rest(); },
    /** Nearly everything the new place wants has been claimed early and is loading. */
    claimed() { if (!passing) return; passing = false; clearTimeout(passTimer); passTimer = 0; ahead = held(); fit(); },
    /** A settle is over. */
    landed() { ahead = null; if (passing) rest(); else fit(); },
    /** The renderer ran short. */
    drop(r) { evict(r); report(); },
    clear() { for (const r of [...texs.keys(), ...models.keys()]) evict(r); report(); },
  };
}
