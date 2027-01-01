// Sizes the renderer's texture arrays by the class the loader will really store each texture in.
// With a mip plan (rt/mips.js) that class is often smaller than the image, identical textures share one copy and
// folded ones are gone from the cells. Without a plan, or with ?room2=0, nothing here runs.
// ?room2spare=x sets the share of each array kept free for textures raised off the route (default 0.05).
import { CLASSES, classOf } from './format.js';

const KIND = { color: 'color', colour: 'color', srgb: 'color', albedo: 'color', basecolor: 'color', emissive: 'color', normal: 'normal', orm: 'orm', data: 'orm', linear: 'orm' };
const SLOTS = ['color', 'normal', 'orm', 'emissive'], USE = ['color', 'normal', 'orm', 'color'];
const SPARE = 0.05;
/** Arrays holding more than this are extended beside themselves, by a neighbour of about SIDE bytes. */
const BIG = 16e6, SIDE = 48e6;
/** Neighbours one size and format may have before they start to double. */
const MANY = 3;
/** Bytes moved back out of neighbours per frame. */
const BACK = 6e6;
/** Spare bindings left for formats and sizes not seen yet. */
const KEEP = 2;

let ctx = null;
/** Called once the app exists. */
export function room2For(app) {
  const Q = app.Q ?? new URLSearchParams();
  ctx = Q.get('room2') === '0' ? null : app;
}

/** The loader's textures: one per source or shared content, at the class it keeps. Mirrors load-plan.js and mips-plan.js. */
export function table(layers) {
  const alias = new Map(), ids = new Map(), texs = [], cells = [];
  for (const L of layers) {
    const guess = [], dir = L.dir ?? `http://x/${L.name}/`, pack = L.pack ?? 'pack.bin';
    for (const m of L.materials ?? []) SLOTS.forEach((k, s) => { const l = m.tex?.[k]; if (l >= 0) guess[l] ??= USE[s]; });
    const map = (L.textures ?? []).map((t, i) => {
      const kind = KIND[t.kind] ?? guess[i] ?? 'color', src = `${new URL(t.src ?? pack, dir).href}:${t.off ?? 0}:${t.len ?? -1}:${kind}`;
      let key = alias.get(src);
      if (key === undefined) alias.set(src, (key = t.mips?.same ? `=${t.mips.same}:${kind}` : src));
      const e = Math.max(t.w ?? 0, t.h ?? 0);
      let g = ids.get(key);
      if (!g) { ids.set(key, (g = { id: texs.length, full: e ? classOf(e) : -1, to: 0, need: 0, where: [], len: Math.max(0, t.len ?? 0) })); texs.push(g); }
      else if (g.full >= 0) g.full = Math.max(g.full, classOf(e));
      if (g.full >= 0) {
        if (!t.mips) { g.need = Infinity; g.to = 3; }
        else { g.need = Math.max(g.need, t.mips.need); g.to = Math.max(g.to, t.mips.cls); for (const v of t.mips.where ?? []) g.where.push(v); }
      }
      return g.id;
    });
    // Folded textures have already left the cells' lists.
    for (const c of L.cells ?? []) if (c.len > 0) {
      const list = (c.tex ?? []).map((l) => map[l]).filter((g) => g !== undefined);
      cells.push({ x: c.x, z: c.cz ?? c.z, h: (c.size ?? 128) / 2, r: c.reach ?? 400, list, w: c.len + list.reduce((s, g) => s + texs[g].len, 0), on: false });
    }
  }
  for (const g of texs) g.cls = g.full < 0 ? -1 : Math.min(g.full, g.to);
  return { texs, cells };
}

/** Peak resident textures per class along the path, following the residency rules of load-plan.js. */
export function along({ texs, cells }, path, { lead = 8, cost = 3, rate = 6e6, margin = 16, keep = 48, behind = 8, every = 1 } = {}) {
  const refs = new Int32Array(texs.length), now = CLASSES.map(() => 0), peak = CLASSES.map(() => 0);
  const dist = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.h, 0), Math.max(Math.abs(z - c.z) - c.h, 0));
  const flip = (c, s) => {
    c.on = s > 0;
    for (const g of c.list) if ((s > 0 ? refs[g]++ === 0 : --refs[g] === 0) && texs[g].cls >= 0) now[texs[g].cls] += s;
  };
  let px = 0, pz = 0, pt = -1, vx = 0, vz = 0;
  for (let n = 0; n < path.length; n++) {
    const [t, x, , z] = path[n];
    if (pt >= 0 && t - pt < every && n < path.length - 1) continue;
    if (pt >= 0 && t > pt) { const k = 1 - Math.exp(-(t - pt) / 0.4); vx += ((x - px) / (t - pt) - vx) * k; vz += ((z - pz) / (t - pt) - vz) * k; }
    px = x; pz = z; pt = t;
    const sp = Math.hypot(vx, vz), moving = sp > 1 && lead > 0, ahead = moving ? Math.min(sp * lead, 300) : 0, most = moving ? Math.min(sp * (lead + 8), 400) : 0;
    const ux = moving ? vx / sp : 0, uz = moving ? vz / sp : 0;
    for (let j = 0; j < cells.length; j++) {
      const c = cells[j], d = dist(c, x, z), edge = c.r + margin;
      if (!c.on && d >= edge + most) continue;
      let near = d, hit = d < edge;
      if (moving && d < edge + most && !(hit && c.on)) {
        const far = Math.min(most, ahead + sp * Math.min(cost, (2 * c.w) / rate)), steps = Math.ceil(far / 16);
        for (let s = 1; s <= steps; s++) {
          const a = (far * s) / steps, q = dist(c, x + ux * a, z + uz * a);
          if (q < near) near = q;
          if (q < edge) { hit = true; break; }
        }
      }
      if (hit) { if (!c.on) flip(c, 1); }
      else if (c.on && near >= c.r + margin + (moving && (c.x - x) * ux + (c.z - z) * uz < 0 ? behind : keep)) flip(c, -1);
    }
    for (let k = 0; k < now.length; k++) if (now[k] > peak[k]) peak[k] = now[k];
  }
  for (const c of cells) c.on = false;
  return peak;
}

/** Textures that could ever land in each class once raised. */
const reachable = (texs) => CLASSES.map((_, c) => texs.reduce((n, g) => n + (g.cls >= 0 && g.cls <= c && g.full >= c ? 1 : 0), 0));

/** Runs at the end of the Textures constructor. ?room2log exposes the pool to bake/room2-check.mjs. Takes over on first use, outside any wrapper added after construction. */
export function room2(T, Kind, o = {}) {
  const app = ctx;
  if (app?.Q?.has('room2log') && !T.share) app.room2pool = T;
  if (!app?.mips || T.share || T.constructor !== Kind || (app.world?.path?.length ?? 0) < 2) return;
  const first = (k) => function (...a) {
    for (const m of ['fits', 'slot', 'place']) if (T[m] === mine[m]) delete T[m];
    if (!T.banked) take(app, T, o);
    return T[k](...a);
  };
  const mine = {};
  for (const k of ['fits', 'slot']) T[k] = mine[k] = first(k);
}

function take(app, T, { big = BIG, side = SIDE }) {
  const Q = app.Q, t0 = performance.now(), tab = table(app.layers ?? []);
  if (tab.texs.some((g) => g.cls < 0)) return;
  const num = (k, d) => (Q.has(k) && Q.get(k) !== '' ? +Q.get(k) : d);
  const lead = num('lead', 4), spare = Math.max(0, num('room2spare', SPARE));
  const peak = along(tab, app.world.path, { lead: lead > 0 ? Math.max(8, lead) : 0, margin: num('margin', 16) });
  const most = reachable(tab.texs);
  const want = peak.map((n, c) => Math.min(most[c], Math.ceil(n * (1 + spare)) + (n ? 2 : 0)));
  const info = { peak: peak.join('/'), now: want.join('/'), beside: 0, grown: 0, backMB: 0, ms: Math.round(performance.now() - t0) };
  T.room2 = info;
  T.room2Stats = (st) => room2Stats(T, st);

  T.cls.forEach((c, i) => { c.expect = want[i] ?? 0; });
  const need = new Map();
  for (const c of T.cls) if (c.used) need.set(c.home, (need.get(c.home) ?? 0) + c.expect);
  T.need = new Map(); T.extra = 0;
  for (const [e, k] of need) { const n = Math.max(1, Math.ceil(k / T.capOf(e, T.main))); T.need.set(e, n); T.extra += n - 1; }

  const P = Object.getPrototypeOf(T);
  const kinOf = (edge, f) => T.arrays.filter((x) => x && x.edge === edge && x.f === f);
  const put = (a) => {
    const l = a.free.length ? a.free.pop() : a.next++;
    a.live++; T.usedBytes += a.per;
    return { a, l };
  };
  const open = (at, edge, f, n) => {
    const per = T.arrays.find((x) => x && x.edge === edge && x.f === f).per;
    const b = { id: at, edge, f, cap: T.capOf(edge, f), n, per, live: 0, next: 0, free: [], tex: T.make(edge, f, n), side: true };
    b.view = b.tex.createView({ dimension: '2d-array' });
    T.arrays[at] = b; T.bytes += per * n; T.version++;
    info.beside++;
    return b;
  };
  // Who holds each layer of a neighbour.
  const own = new Map();
  const claim = (c, l) => { const s = c.map[l], a = s && s.a >= 0 ? T.arrays[s.a] : null; if (a?.side) (own.get(a) ?? own.set(a, new Map()).get(a)).set(s.l, { c, l, s }); };
  T.store = (ci, l, data) => { const ok = P.store.call(T, ci, l, data); if (ok && info.beside) claim(T.cls[ci], l); return ok; };
  let tick = 0, going = null;
  T.flush = () => {
    P.flush.call(T);
    if (own.size && (++tick % 15 === 0 || going)) home();
  };
  /** Moves textures out of a neighbour once the sized arrays have room for all of them, a few at a time. */
  const home = () => {
    const was = going; going = null;
    for (const [a, m] of own) {
      if (T.arrays[a.id] !== a) { own.delete(a); continue; }
      if (was && was !== a && own.has(was)) continue;
      const to = kinOf(a.edge, a.f).filter((x) => !x.side);
      // Start only with some room to spare, so that a brief dip moves nothing.
      if (to.reduce((n, x) => n + x.n - x.live, 0) < a.live + (was === a ? 0 : 2)) continue;
      const e = T.encoder(), b = a.f.startsWith('bc') ? 4 : 1;
      let moved = 0;
      for (const [l, o] of m) {
        if (moved >= BACK) break;
        m.delete(l);
        const { c, s } = o;
        if (s.dead || s.a !== a.id || s.l !== l) continue;
        const x = to.find((y) => y.live < y.n), at = put(x).l, sh = Math.log2(a.edge / c.edge);
        for (let k = s.lo; k <= s.hi; k++) {
          const w = Math.ceil(Math.max(1, c.edge >> k) / b) * b;
          e.copyTextureToTexture({ texture: a.tex, mipLevel: k + sh, origin: [0, 0, l] }, { texture: x.tex, mipLevel: k + sh, origin: [0, 0, at] }, [w, w]);
        }
        s.a = x.id; s.l = at;
        T.mark(c, o.l, s, s.lo, s.hi);
        a.free.push(l); a.live--; T.usedBytes -= a.per;
        moved += a.per;
      }
      T.submit();
      info.backMB = Math.round((info.backMB + moved / 1e6) * 10) / 10;
      if (!a.live) { own.delete(a); T.release(a); } else if (moved) going = a;
      return;
    }
  };
  T.unplace = (s) => {
    const a = s.a >= 0 ? T.arrays[s.a] : null;
    // The sized array stays while neighbours live on, so it need not be built again.
    if (a && !a.side && a.live === 1 && kinOf(a.edge, a.f).every((x) => x === a || x.side)) {
      a.free.push(s.l); a.live--; T.usedBytes -= a.per; s.a = -1;
      return;
    }
    P.unplace.call(T, s);
  };
  T.place = (c, f) => {
    const kin = kinOf(c.home, f);
    if (!kin.length) return P.place.call(T, c, f);
    // The first arrays fill first, so that neighbours empty again once the extra textures go.
    kin.sort((x, y) => (x.side ? 1 : 0) - (y.side ? 1 : 0) || y.n - x.n);
    const a = kin.find((x) => x.live < x.n);
    if (a) return put(a);
    const g = kin.filter((x) => x.n < x.cap).sort((x, y) => x.n - y.n)[0];
    // While the first view loads a copy costs no frame.
    if (g && (!app.loadMs || g.per * g.n < big)) { if (app.loadMs) info.grown++; P.grow.call(T, g); return put(g); }
    let free = 0, at = -1;
    for (let i = 0; i < T.n; i++) if (!T.arrays[i]) { free++; if (at < 0) at = i; }
    if (at >= 0 && free > KEEP) {
      const per = kin[0].per, k = kin.length, held = kin.reduce((s, x) => s + x.n, 0);
      // Past a few neighbours the next is as large as half of all, so that bindings last.
      const n = Math.min(T.capOf(c.home, f), Math.max(2, k > MANY || free < 6 ? Math.max(held >> 1, Math.floor(side / per)) : Math.floor((side * Math.min(2, k)) / per)));
      return put(open(at, c.home, f, n));
    }
    if (!g) return P.place.call(T, c, f);
    info.grown++; P.grow.call(T, g);
    return put(g);
  };
}

/** Adds the sizing to the renderer's stats and corrects the figures hitch-room reports. */
export function room2Stats(T, st) {
  const i = T.room2;
  if (!i) return;
  st.room2 = i;
  if (st.room) Object.assign(st.room, { now: i.now, beside: i.beside, grown: i.grown });
}
