



const NONE = 0, HEDGE = 1, SHRUB = 2, BED = 3, LOW = 4;
const SPOT = 0.2, MATES = 1.2, RISE = 0.8;
const NEARBY = 0.5;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const chance = (x, z, k) => { const h = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return h - Math.floor(h); };

export function kindOf(name) {
  const n = String(name ?? '').split(':')[0];
  if (!n || /^u_|^urn$|crop|:cast|:impostor|:block/.test(String(name)) || /^(ivy|trail)/.test(n)) return NONE;
  if (/hedge/.test(n)) return HEDGE;
  if (/^bed_mix/.test(n)) return BED;
  if (/yew|boxwood|privet|viburnum|hydrangea|shrub|bush|juniper|arborvitae|holly/.test(n)) return SHRUB;
  return LOW;
}

export const plantKey = (x, z) => `n:${Math.round(x * 10)},${Math.round(z * 10)}`;

export function kinds(layers) {
  const kind = [], set = [];
  for (const L of layers ?? []) {
    const planted = !!(L.plants || /(^|-)(trees|veg)$/.test(L.name ?? ''));
    for (const m of L.models ?? []) {
      const k = planted ? kindOf(m.name) : NONE;
      kind.push(k); set.push(k === BED ? String(m.name).replace(/_[a-z]+(:.*)?$/, '') : '');
    }
  }
  return { kind: Uint8Array.from(kind), set };
}

export function makePress(s) {
  const c = Math.cos(s.yaw ?? 0), n = Math.sin(s.yaw ?? 0), hx = s.sx / 2, hz = s.sz / 2;
  const r = s.round ? Math.max(hx, MATES) : Math.hypot(hx, hz);
  return { x: s.x, y: s.y, z: s.z, c, n, hx, hz, h: s.sy, round: !!s.round, dx: s.dx ?? 0, dz: s.dz ?? 0, r, key: plantKey(s.x, s.z),
    left: clamp(0.3 / Math.max(0.3, s.sy), 0.16, 0.45), lo: [s.x - r, s.y - RISE, s.z - r], hi: [s.x + r, s.y + RISE, s.z + r] };
}

export function lay(S, x, y, z, kind) {
  const a = chance(x, z, 1), b = chance(x, z, 2);
  let k, wide, turn, push, lean = 0;
  if (kind === BED) { k = 0.3; wide = 1; turn = 0; push = 0.2; }
  else if (kind === HEDGE) { k = S.left * (0.7 + 0.4 * a); wide = 1.1; turn = (a - 0.5) * 0.3; push = 0.1 + 0.2 * b; lean = 0.12; }
  else { k = S.left * (0.65 + 0.75 * a); wide = 1.15 + 0.3 * b; turn = (a - 0.5) * 0.9; push = 0.1 + 0.3 * b; lean = 0.1; }
  const c = Math.cos(turn) * wide, s = Math.sin(turn) * wide;
  const gx = -S.dx * lean, gz = -S.dz * lean, bx = S.dx * lean * 6, bz = S.dz * lean * 6;
  const m = [c, bx * k, s, 0, gx, k, gz, 0, -s, bz * k, c, 0];
  for (let r = 0; r < 3; r++) m[r * 4 + 3] = [x + S.dx * push, y, z + S.dz * push][r] - (m[r * 4] * x + m[r * 4 + 1] * y + m[r * 4 + 2] * z);
  return Float64Array.from(m);
}

export function bedKeys(keys) {
  const grid = new Map(), at = (i, j) => (i + 32768) * 65536 + j + 32768;
  for (const k of keys) {
    if (!k.startsWith('n:')) continue;
    const [x, z] = k.slice(2).split(',').map((v) => +v / 10);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const c = at(Math.floor(x), Math.floor(z));
    let l = grid.get(c); if (!l) grid.set(c, (l = []));
    l.push([k, x, z]);
  }
  return (x, z) => {
    if (!grid.size) return null;
    let best = null, d = NEARBY;
    for (let i = Math.floor(x - NEARBY); i <= Math.floor(x + NEARBY); i++) for (let j = Math.floor(z - NEARBY); j <= Math.floor(z + NEARBY); j++) {
      for (const [k, kx, kz] of grid.get(at(i, j)) ?? []) { const e = Math.hypot(kx - x, kz - z); if (e <= d) { d = e; best = k; } }
    }
    return best;
  };
}

export function take(S, K, f, u, count, M, named, owned) {
  let got = 0;
  const put = (i, kind) => { const t = i * 16; if (!M.has(i)) M.set(i, lay(S, f[t + 3], f[t + 7], f[t + 11], kind || SHRUB)); got++; };
  if (named) { for (let e = 0; e < named.length; e += 2) for (let i = named[e]; i < named[e] + named[e + 1]; i++) put(i, K.kind[u[i * 16 + 12]]); return got; }
  const near = [];
  let own = -1, best = SPOT, hedge = false;
  for (let i = 0, t = 0; i < count; i++, t += 16) {
    const dx = f[t + 3] - S.x, dz = f[t + 11] - S.z;
    if (dx > S.r || dx < -S.r || dz > S.r || dz < -S.r || Math.abs(f[t + 7] - S.y) > RISE) continue;
    const kind = K.kind[u[t + 12]];
    if (!kind || owned?.(i)) continue;
    const d = Math.hypot(dx, dz);
    if (S.round) {
      if (d > S.r) continue;
      near.push(i, d);
      const rank = d + (kind === LOW ? SPOT : 0);
      if (d <= SPOT && (own < 0 ? true : rank < best)) { own = i; best = rank; }
    } else {
      const across = Math.abs(dx * S.c - dz * S.n), along = Math.abs(dx * S.n + dz * S.c);
      if (across > S.hx || along > S.hz - 0.02) continue;
      near.push(i, d);
      if (kind === HEDGE) hedge = true;
    }
  }
  if (!S.round) {
    for (let j = 0; j < near.length; j += 2) { const kind = K.kind[u[near[j] * 16 + 12]]; if (!hedge || kind === HEDGE) put(near[j], kind); }
    return got;
  }
  if (own < 0) {
    for (let j = 0; j < near.length; j += 2) { const kind = K.kind[u[near[j] * 16 + 12]]; if (near[j + 1] <= S.hx && kind !== HEDGE) put(near[j], kind); }
    return got;
  }
  const o = own * 16, lead = K.kind[u[o + 12]];
  for (let j = 0; j < near.length; j += 2) {
    const i = near[j], t = i * 16, kind = K.kind[u[t + 12]];
    const same = Math.abs(f[t + 3] - f[o + 3]) < 0.05 && Math.abs(f[t + 11] - f[o + 11]) < 0.05;
    const mate = lead === BED && kind === BED && near[j + 1] <= MATES && Math.abs(f[t + 7] - f[o + 7]) < 0.004 && K.set[u[t + 12]] === K.set[u[o + 12]];
    if (same || mate) put(i, kind);
  }
  return got;
}

function ownedIn(P) {
  if (P.owned !== undefined) return P.owned;
  let o = null;
  for (const e of P.keys.values()) for (let k = 0; k < e.i.length; k += 2) (o ??= new Uint8Array(P.ni)).fill(1, e.i[k], e.i[k] + e.i[k + 1]);
  return (P.owned = o && ((i) => o[i] === 1));
}

export function createPress(layers, keys = () => []) {
  const all = new Map();
  let K = null, find = null;
  return {
    all,
    get size() { return all.size; },
    make(spec) {
      const S = makePress(spec);
      S.key = S.round ? (find ??= bedKeys(keys()))(S.x, S.z) : null;
      return S;
    },
    holds(u, count) {
      K ??= kinds(layers);
      for (let i = 0; i < count; i++) if (K.kind[u[i * 16 + 12]]) return true;
      return false;
    },
    meets: (S, P) => (S.key ? P.keys.has(S.key) : P.planted && S.lo[0] <= P.hi[0] && S.hi[0] >= P.lo[0] && S.lo[2] <= P.hi[2] && S.hi[2] >= P.lo[2] && S.lo[1] <= P.hi[1] && S.hi[1] >= P.lo[1]),
    one: (S, P, M) => take(S, (K ??= kinds(layers)), P.if_, P.iu, P.ni, M, S.key ? P.keys.get(S.key)?.i ?? [] : null, S.key ? null : ownedIn(P)),
    apply(P, M) {
      if (P.ni) for (const S of all.values()) if (this.meets(S, P)) this.one(S, P, (M ??= new Map()));
      return M;
    },
  };
}

export function createParts() {
  const parts = new Map();
  return {
    add(key, x, z, r) {
      let l = parts.get(key);
      if (!l) parts.set(key, (l = []));
      let p = l.find((q) => Math.hypot(q.x - x, q.z - z) < 0.5);
      if (!p) l.push((p = { key, own: `${key}@${x.toFixed(1)},${z.toFixed(1)}`, x, z, r }));
      return p;
    },
    of: (key) => parts.get(key),
    runs(p, runs, f) {
      const out = [];
      for (let e = 0; e < runs.length; e += 2) for (let i = runs[e]; i < runs[e] + runs[e + 1]; i++) {
        if (Math.hypot(f[i * 16 + 3] - p.x, f[i * 16 + 11] - p.z) > p.r) continue;
        const n = out.length;
        if (n && out[n - 2] + out[n - 1] === i) out[n - 1]++; else out.push(i, 1);
      }
      return out;
    },
  };
}
