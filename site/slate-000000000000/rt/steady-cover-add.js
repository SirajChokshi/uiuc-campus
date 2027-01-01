// The records of the cover when a cell is added or removed. Their fields stay as they were, so that whatever reads
// them sees the same thing. Parts of one cell share their arrays, and sets nobody writes to are shared.

import { OPEN } from './steady-cover-bands.js';

export const NONE = new Set();
const NO_TAGS = [];
const byStart = (a, b) => a[1] - b[1];

export const makeUnit = (key, L, x, z) => ({
  key, L, x, z, levels: [], deps: NONE, owner: null, lo: 1e30, hi: 0, olo: 0, ohi: OPEN, fade: null, held: false, kind: '', cell: -1, keys: null, lost: false, want: null,
  sid: 0, y: 0, ax: undefined, az: undefined, wait: false, hid: false, gone: false, ownerKey: undefined, grp: null, mark: null,
});

/** Adds to a set that may be the shared empty one. */
export const joined = (s, v) => { if (s === NONE) { const t = new Set(); t.add(v); return t; } s.add(v); return s; };

const level = (rank, cell, near, far, stand, model, cells, lists) => ({ rank, cell, near, far, stand, model, ready: false, parts: [], cells, lists, band: null, lent: false });

/** The static level of `u` that takes these bands, made when it has none. */
export function staticLevel(u, rank, cell, near, far, stand) {
  const ls = u.levels, n = ls.length;
  if (!stand) {
    if (u.want && rank >= 0) { for (let i = 0; i < n; i++) { const q = ls[i]; if (!q.stand && q.rank === rank) return q; } } else {
      for (let i = 0; i < n; i++) { const q = ls[i]; if (!q.stand && q.cell === cell && Math.abs(q.near - near) < 0.5 && Math.abs(q.far - far) < 0.5) return q; }
    }
  }
  const l = level(rank, cell, near, far, stand, -1, new Set(), NONE);
  l.cells.add(cell);
  ls.push(l);
  return l;
}

/** The instanced level of `u` in piece `P` that these bands repeat, or null. */
export function twinOf(u, cell, model, near, far, P) {
  const ls = u.levels;
  for (let i = ls.length - 1; i >= 0; i--) {
    const q = ls[i];
    if (!q.stand && q.cell === cell && q.model === model && q.near === near && q.far === far && q.parts[0]?.P === P) return q;
  }
  return null;
}

const ordered = (list) => {
  for (let i = 1; i < list.length; i++) if (list[i][1] < list[i - 1][1] || list[i][1] !== list[i][1]) return false;
  return true;
};

function tag(t, over, tagC, tagI, n, ni, from, first, src) {
  if (t?.objects?.length && n) {
    const order = ordered(t.objects) ? t.objects : t.objects.slice().sort(byStart);
    let j = 0;
    for (let o = 0; o < order.length; o++) {
      const e = order[o], a = e[1], lo = Math.max(a, first), hi = Math.min(a + e[2], first + src);
      if (hi <= lo) continue;
      while (j < n && from[j] + first < lo) j++;
      for (let i = j; i < n && from[i] + first < hi; i++) if (over || tagC[i] === undefined) tagC[i] = e[0];
    }
  }
  const io = t?.iobjects;
  if (io) for (let o = 0; o < io.length; o++) {
    const e = io[o], end = Math.min(ni, e[1] + e[2]);
    for (let i = e[1]; i < end; i++) if (over || tagI[i] === undefined) tagI[i] = e[0];
  }
}

/** Tags of clusters and instances. `own` leaves out the ties. */
export function tagsOf(tagged, tie, n, ni, from, first, src) {
  const c = n > 0 && !!tagged?.objects?.length, i = ni > 0 && !!tagged?.iobjects?.length;
  const tc = n > 0 && !!tie?.objects?.length, ti = ni > 0 && !!tie?.iobjects?.length;
  const own = c ? new Array(n) : NO_TAGS, ownI = i ? new Array(ni) : NO_TAGS;
  if (c || i) tag(tagged, true, own, ownI, c ? n : 0, i ? ni : 0, from, first, src);
  if (!tc && !ti) return { own, ownI, tagC: own, tagI: ownI };
  const tagC = tc ? (c ? own.slice() : new Array(n)) : own, tagI = ti ? (i ? ownI.slice() : new Array(ni)) : ownI;
  tag(tie, false, tagC, tagI, tc ? n : 0, ti ? ni : 0, from, first, src);
  return { own, ownI, tagC, tagI };
}

const same = (a, b) => a === b || (a !== a && b !== b);

/** Scratch reused by every added cell. */
export function addScratch() {
  const s = { lists: new Int32Array(256), next: new Int32Array(256), groups: [], n: 0, of, push, end, begin };
  function begin(n) {
    if (s.lists.length < n) {
      const m = Math.max(n, s.lists.length * 2);
      s.lists = new Int32Array(m); s.next = new Int32Array(m);
    }
    s.n = 0;
  }
  /** The group of `u`. With `keyed`, the one of the band a, b. */
  function of(u, rank, keyed, a, b) {
    const q = u.grp;
    if (q) {
      if (!keyed) return q;
      for (let r = q; r; r = r.other) if (same(r.ka, a) && same(r.kb, b)) return r;
    }
    const r = s.groups[s.n] ?? (s.groups[s.n] = { u: null, rank: 0, ka: 0, kb: 0, n: 0, head: 0, tail: 0, a: 0, b: 0, list: -1, lists: NONE, other: null });
    s.n++;
    r.u = u; r.rank = rank; r.ka = a; r.kb = b; r.n = 0; r.a = 0; r.b = 0; r.list = -1; r.lists = NONE; r.head = r.tail = -1;
    r.other = q;
    u.grp = r;
    return r;
  }
  function push(r, i, a, b, l) {
    if (r.tail < 0) r.head = i; else s.next[r.tail] = i;
    r.tail = i; s.next[i] = -1; r.n++;
    r.a = Math.max(r.a, a); r.b = Math.max(r.b, b);
    if (l < 0 || l === r.list) return;
    if (r.list < 0) r.list = l; else {
      if (r.lists === NONE) { r.lists = new Set(); r.lists.add(r.list); }
      r.lists.add(l);
    }
  }
  function end() {
    for (let i = 0; i < s.n; i++) { const r = s.groups[i]; r.u.grp = null; r.u = null; r.other = null; r.lists = NONE; }
    s.n = 0;
  }
  return s;
}

/** Arrays that the parts of one cell share. */
export function partStore(n) {
  const buf = new ArrayBuffer(n * 20);
  return { k: new Int32Array(buf, 0, n), b: new Float32Array(buf, n * 4, n * 2), now: new Float32Array(buf, n * 12, n * 2) };
}

export function staticPart(s, r, f, store, at, P, l) {
  const { k, b, now } = store, n = r.n;
  for (let i = r.head, j = at; i >= 0; i = s.next[i], j++) {
    k[j] = i;
    b[j * 2] = now[j * 2] = f[i * 16 + 8];
    b[j * 2 + 1] = now[j * 2 + 1] = f[i * 16 + 9];
  }
  return { k: k.subarray(at, at + n), b: b.subarray(at * 2, (at + n) * 2), now: now.subarray(at * 2, (at + n) * 2), inst: false, P, l, u: r.u };
}

export function instLevel(u, cell, near, far, stand, model, store, at, i, ra, rb, P, cells) {
  const l = level(-1, cell, near, far, stand, model, cells, NONE);
  store.k[at] = i;
  store.b[at * 2] = near; store.b[at * 2 + 1] = far;
  store.now[at * 2] = ra; store.now[at * 2 + 1] = rb;
  const p = { k: store.k.subarray(at, at + 1), b: store.b.subarray(at * 2, at * 2 + 2), now: store.now.subarray(at * 2, at * 2 + 2), inst: true, P, l, u };
  l.parts = [p];
  u.levels.push(l);
  return p;
}

export function addTwin(p, i, a, b, ra, rb) {
  const n = p.k.length, k = new Int32Array(n + 1), bb = new Float32Array(n * 2 + 2), now = new Float32Array(n * 2 + 2);
  k.set(p.k); bb.set(p.b); now.set(p.now);
  k[n] = i; bb[n * 2] = a; bb[n * 2 + 1] = b; now[n * 2] = ra; now[n * 2 + 1] = rb;
  p.k = k; p.b = bb; p.now = now;
}

/** Takes part `p` out of its level. */
export function dropPart(p, shared) {
  const l = p.l, ls = l.parts;
  if (ls.length === 1) ls.length = 0; else ls.splice(ls.indexOf(p), 1);
  if (shared) l.cells = NONE; else {
    l.cells.clear();
    for (let i = 0; i < ls.length; i++) l.cells.add(ls[i].P.cell);
  }
  if (ls.length && p.u.want) {
    let a = 0, b = 0;
    for (let i = 0; i < ls.length; i++) { const q = ls[i].b; for (let j = 0; j < q.length; j += 2) { a = Math.max(a, q[j]); b = Math.max(b, q[j + 1]); } }
    l.near = a; l.far = b;
  }
  return ls.length;
}

/** The finest ground cells, looked up in the order of the grid. */
export function groundLeaves(I, groundOf) {
  const leaves = I.ground ? I.ground.cells.filter((c) => groundOf.has(c.id)) : [];
  const g = new Map(), wide = [], GRID = 128;
  const key = (i, j) => (i + 4096) * 8192 + j + 4096;
  for (const c of leaves) {
    if (c.h > 512) { wide.push(c); continue; }
    for (let i = Math.floor((c.x - c.h) / GRID); i <= Math.floor((c.x + c.h) / GRID); i++) for (let j = Math.floor((c.z - c.h) / GRID); j <= Math.floor((c.z + c.h) / GRID); j++) {
      const k = key(i, j), l = g.get(k);
      if (l) l.push(c); else g.set(k, [c]);
    }
  }
  const hit = (l, x, z) => {
    for (let i = 0; i < l.length; i++) { const c = l[i]; if (Math.abs(c.x - x) <= c.h && Math.abs(c.z - z) <= c.h) return groundOf.get(c.id); }
    return null;
  };
  return (x, z) => {
    const l = g.get(key(Math.floor(x / GRID), Math.floor(z / GRID)));
    return (l && hit(l, x, z)) || hit(wide, x, z);
  };
}

/** The finest ground cell under `c` nearest to x, z. */
export function leafFinder(I, ofCell) {
  const under = new Map();
  return (c, x, z) => {
    let l = under.get(c.id);
    if (!l) {
      l = [];
      for (const k of ofCell[c.id] ?? []) if (k.kind === 'ground') l.push(k);
      under.set(c.id, l);
    }
    let best = null, d = Infinity;
    for (let i = 0; i < l.length; i++) {
      const f = I.cells[l[i].cell], e = Math.hypot(Math.max(Math.abs(f.x - x) - f.h, 0), Math.max(Math.abs(f.z - z) - f.h, 0));
      if (e < d) { d = e; best = l[i]; if (e === 0) break; }
    }
    return best;
  };
}

/** Static units by anchor, without building a key for each cluster. */
export function anchorIndex() {
  const at = new Map();
  return {
    get(j, x, z, tag, shade) {
      const l = at.get(keyOf(x, z));
      if (!l) return undefined;
      for (let i = 0; i < l.length; i++) { const e = l[i]; if (e.j === j && e.tag === tag && e.shade === shade && same(e.x, x) && same(e.z, z)) return e.u; }
      return undefined;
    },
    set(j, x, z, tag, shade, u) {
      const k = keyOf(x, z), e = { j, x, z, tag, shade, u }, l = at.get(k);
      if (l) l.push(e); else at.set(k, [e]);
    },
    del(u) {
      const k = keyOf(u.x, u.z), l = at.get(k);
      if (!l) return;
      for (let i = 0; i < l.length; i++) if (l[i].u === u) { l.splice(i, 1); break; }
      if (!l.length) at.delete(k);
    },
  };
}
const keyOf = (x, z) => (Math.round(x * 20) + 100000) * 200000 + Math.round(z * 20) + 100000;
