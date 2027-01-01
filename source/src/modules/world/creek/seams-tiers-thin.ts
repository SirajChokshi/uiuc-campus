
export interface Sheet { pos: ArrayLike<number>; idx: ArrayLike<number>; mat?: ArrayLike<number> }
export interface ThinOpts {
  rise?: number;
  aside?: number;
  longest?: number;
  agree?: (c: number, d: number) => boolean;
  hold?: (c: number, d: number) => boolean;
}

const HELD = 0.01;

export function thinSheet(S: Sheet, o: ThinOpts = {}): number[] {
  const rise = o.rise ?? 0.2, aside = o.aside ?? 0.12, far2 = (o.longest ?? 24) ** 2, P = S.pos, I = S.idx, T = Math.floor(I.length / 3);
  const weld = new Map<number, number>(), X: number[] = [], Y: number[] = [], Z: number[] = [];
  const corner = new Int32Array(T * 3);
  for (let c = 0; c < T * 3; c++) {
    const v = I[c] * 3, k = (Math.round(P[v] * 500) + 4194304) * 1073741824 + (Math.round(P[v + 2] * 500) + 4194304) * 128 + (Math.round(P[v + 1] * 500) & 127);
    let w = weld.get(k);
    if (w !== undefined && Math.abs(Y[w] - P[v + 1]) > 0.003) w = undefined;
    if (w === undefined) { w = X.length; weld.set(k, w); X.push(P[v]); Y.push(P[v + 1]); Z.push(P[v + 2]); }
    corner[c] = w;
  }
  const N = X.length, tv = new Int32Array(T * 3), tc = new Int32Array(T * 3), alive = new Uint8Array(T), mat = new Int32Array(T);
  const around: number[][] = Array.from({ length: N }, () => []);
  const cross = (a: number, b: number, c: number) => (X[b] - X[a]) * (Z[c] - Z[a]) - (Z[b] - Z[a]) * (X[c] - X[a]);
  const locked = new Uint8Array(N), keep: number[] = [];
  for (let t = 0; t < T; t++) {
    const a = corner[t * 3], b = corner[t * 3 + 1], c = corner[t * 3 + 2], cr = cross(a, b, c);
    mat[t] = S.mat ? S.mat[t] : 0;
    if (a === b || b === c || a === c || Math.abs(cr) < 1e-5) { keep.push(t * 3, t * 3 + 1, t * 3 + 2); locked[a] = locked[b] = locked[c] = 1; continue; }
    const flip = cr > 0;
    tv[t * 3] = a; tv[t * 3 + 1] = flip ? c : b; tv[t * 3 + 2] = flip ? b : c;
    tc[t * 3] = t * 3; tc[t * 3 + 1] = t * 3 + (flip ? 2 : 1); tc[t * 3 + 2] = t * 3 + (flip ? 1 : 2);
    alive[t] = 1; around[a].push(t); around[b].push(t); around[c].push(t);
  }
  const tight = new Map<number, number[]>(), pair = (a: number, b: number) => (a < b ? a * N + b : b * N + a);
  if (o.hold) for (let t = 0; t < T; t++) if (alive[t]) for (let e = 0; e < 3; e++) {
    const a = t * 3 + e, b = t * 3 + ((e + 1) % 3);
    if (o.hold(tc[a], tc[b])) tight.set(pair(tv[a], tv[b]), []);
  }
  const held: (number[] | undefined)[] = new Array(T);
  const at = (t: number, v: number) => (tv[t * 3] === v ? 0 : tv[t * 3 + 1] === v ? 1 : 2);
  const height = (a: number, b: number, c: number, x: number, z: number) => {
    const bx = X[b] - X[a], bz = Z[b] - Z[a], cx = X[c] - X[a], cz = Z[c] - Z[a], cr = bx * cz - bz * cx;
    const u = ((x - X[a]) * cz - (z - Z[a]) * cx) / cr, w = (bx * (z - Z[a]) - bz * (x - X[a])) / cr;
    return u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6 ? NaN : Y[a] + (Y[b] - Y[a]) * u + (Y[c] - Y[a]) * w;
  };

  const heap: [number, number, number, number][] = [], stamp = new Int32Array(N);
  const push = (e: [number, number, number, number]) => {
    let i = heap.push(e) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; }
    heap[i] = e;
  };
  const pop = () => {
    const [top, last] = [heap[0], heap.pop()!];
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1; if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c]; i = c;
      }
      heap[i] = last;
    }
    return top;
  };

  const ring = (v: number) => {
    const nb = new Map<number, { n: number; t: number; seam: boolean; out: number }>();
    for (const t of around[v]) {
      const k = at(t, v);
      for (const d of [1, 2]) {
        const u = tv[t * 3 + ((k + d) % 3)], e = nb.get(u);
        if (!e) { nb.set(u, { n: 1, t, seam: false, out: d }); continue; }
        e.n++;
        if (e.out === d) e.n = 9;
        if (mat[e.t] !== mat[t] || (o.agree && (!o.agree(tc[e.t * 3 + at(e.t, v)], tc[t * 3 + k]) || !o.agree(tc[e.t * 3 + at(e.t, u)], tc[t * 3 + ((k + d) % 3)])))) e.seam = true;
      }
    }
    return nb;
  };

  const moved: number[] = [], owner: number[] = [], stay: number[] = [], seen = new Int32Array(N);
  let tick = 0;
  const cost = (v: number, u: number, nb: ReturnType<typeof ring>, limit: number) => {
    const F = around[v];
    let shared = 0, worst = 0;
    stay.length = 0;
    for (const t of F) {
      const k = at(t, v), b = tv[t * 3 + ((k + 1) % 3)], c = tv[t * 3 + ((k + 2) % 3)];
      if (b === u || c === u) { shared++; continue; }
      const before = cross(v, b, c), after = cross(u, b, c);
      if (after > -1e-5) return Infinity;
      const l1 = (X[b] - X[u]) ** 2 + (Z[b] - Z[u]) ** 2, l2 = (X[c] - X[u]) ** 2 + (Z[c] - Z[u]) ** 2, l3 = (X[c] - X[b]) ** 2 + (Z[c] - Z[b]) ** 2;
      if (l1 > far2 || l2 > far2) return Infinity;
      const q = -after / (l1 + l2 + l3);
      if (q < 0.02 && q < -before / ((X[b] - X[v]) ** 2 + (Z[b] - Z[v]) ** 2 + (X[c] - X[v]) ** 2 + (Z[c] - Z[v]) ** 2 + l3)) return Infinity;
      stay.push(t, b, c);
    }
    if (!shared || !stay.length) return Infinity;
    let common = 0;
    tick++;
    for (const t of around[u]) for (let e = 0; e < 3; e++) { const w = tv[t * 3 + e]; if (w !== u && w !== v && seen[w] !== tick && nb.has(w)) { seen[w] = tick; common++; } }
    if (common !== shared) return Infinity;
    moved.length = owner.length = 0;
    let edge: number | undefined;
    if (shared === 1) for (const [w, e] of nb) if (e.n === 1 && w !== u) { edge = w; break; }
    if (edge !== undefined && tight.size) {
      const p = tight.get(pair(v, u)), q = tight.get(pair(v, edge));
      if (p || q) {
        if (!p || !q) return Infinity;
        const w = edge, dx = X[w] - X[u], dz = Z[w] - Z[u], l2 = dx * dx + dz * dz || 1;
        const strays = (s: number) => {
          const f = Math.max(0, Math.min(1, ((X[s] - X[u]) * dx + (Z[s] - Z[u]) * dz) / l2));
          return Math.hypot(X[s] - X[u] - dx * f, Z[s] - Z[u] - dz * f) > HELD || Math.abs(Y[s] - (Y[u] + (Y[w] - Y[u]) * f)) > HELD;
        };
        if (strays(v) || p.some(strays) || q.some(strays)) return Infinity;
      }
    }
    const test = (s: number) => {
      for (let i = 0; i < stay.length; i += 3) {
        const y = height(u, stay[i + 1], stay[i + 2], X[s], Z[s]);
        if (y !== y) continue;
        const e = Math.abs(y - Y[s]) / rise;
        if (e > worst) worst = e;
        moved.push(s); owner.push(stay[i]);
        return worst <= limit;
      }
      if (edge === undefined) return false;
      const dx = X[edge] - X[u], dz = Z[edge] - Z[u], f = Math.max(0, Math.min(1, ((X[s] - X[u]) * dx + (Z[s] - Z[u]) * dz) / (dx * dx + dz * dz || 1)));
      const e = Math.max(Math.hypot(X[s] - X[u] - dx * f, Z[s] - Z[u] - dz * f) / aside, Math.abs(Y[s] - (Y[u] + (Y[edge] - Y[u]) * f)) / rise);
      if (e > worst) worst = e;
      let best = stay[0];
      for (let i = 0; i < stay.length; i += 3) if (stay[i + 1] === edge || stay[i + 2] === edge) { best = stay[i]; break; }
      moved.push(s); owner.push(best);
      return worst <= limit;
    };
    if (!test(v)) return Infinity;
    for (const t of F) { const h = held[t]; if (h) for (const s of h) if (!test(s)) return Infinity; }
    return worst + Math.sqrt((X[u] - X[v]) ** 2 + (Z[u] - Z[v]) ** 2) * 1e-3;
  };

  const offer = (v: number) => {
    stamp[v]++;
    if (locked[v] || !around[v].length) return;
    const nb = ring(v), edges: number[] = [], seams: number[] = [];
    for (const [u, e] of nb) { if (e.n > 2) return; if (e.n === 1) edges.push(u); else if (e.seam) seams.push(u); }
    let to: number[];
    if (edges.length) { if (edges.length !== 2 || seams.length) return; to = edges; }
    else if (seams.length) { if (seams.length !== 2) return; to = seams; }
    else {
      to = [...nb.keys()];
      if (to.length > 4) to = to.sort((a, b) => (X[a] - X[v]) ** 2 + (Z[a] - Z[v]) ** 2 + (Y[a] - Y[v]) ** 2 * 16 - ((X[b] - X[v]) ** 2 + (Z[b] - Z[v]) ** 2 + (Y[b] - Y[v]) ** 2 * 16)).slice(0, 4);
    }
    if (edges.length || seams.length) {
      const [a, b] = to, dx = X[b] - X[a], dz = Z[b] - Z[a], l2 = dx * dx + dz * dz;
      const f = ((X[v] - X[a]) * dx + (Z[v] - Z[a]) * dz) / (l2 || 1);
      if (f <= 0 || f >= 1) return;
      if (Math.hypot(X[v] - X[a] - dx * f, Z[v] - Z[a] - dz * f) > aside * (seams.length ? 2 : 1)) return;
    }
    let best = 1.05, pick = -1;
    for (const u of to) { const c = cost(v, u, nb, Math.min(1, best)); if (c < best) { best = c; pick = u; } }
    if (pick >= 0) push([best, v, pick, stamp[v]]);
  };

  for (let v = 0; v < N; v++) offer(v);
  while (heap.length) {
    const [, v, u, s] = pop();
    if (s !== stamp[v]) continue;
    const nb = ring(v);
    if (cost(v, u, nb, 1) === Infinity) { offer(v); continue; }
    if (tight.size) for (const [w, e] of nb) if (e.n === 1 && w !== u) {
      const p = tight.get(pair(v, u)), q = tight.get(pair(v, w));
      if (p && q && nb.get(u)!.n === 1) { tight.delete(pair(v, u)); tight.delete(pair(v, w)); tight.set(pair(u, w), [...p, v, ...q]); }
    }
    const F = around[v], got = new Map<number, number>(), gone = (t: number) => tv[t * 3] === u || tv[t * 3 + 1] === u || tv[t * 3 + 2] === u;
    const others = (t: number) => { const k = at(t, v); return [tv[t * 3 + ((k + 1) % 3)], tv[t * 3 + ((k + 2) % 3)]]; };
    const todo: [number, number, number][] = [];
    for (const t of F) if (gone(t)) { const [b, c] = others(t); todo.push([t, b === u ? c : b, tc[t * 3 + at(t, u)]]); }
    while (todo.length) {
      const [from, w, c] = todo.pop()!;
      if (nb.get(w)!.seam) continue;
      for (const t of F) {
        if (t === from || gone(t) || got.has(t)) continue;
        const [b, d] = others(t);
        if (b !== w && d !== w) continue;
        got.set(t, c); todo.push([t, b === w ? d : b, c]);
      }
    }
    for (const t of F) {
      held[t] = undefined;
      if (gone(t)) {
        alive[t] = 0;
        for (const w of others(t)) { const L = around[w]; L.splice(L.indexOf(t), 1); }
      } else {
        const k = at(t, v);
        tv[t * 3 + k] = u; tc[t * 3 + k] = got.get(t) ?? tc[t * 3 + k];
        around[u].push(t);
      }
    }
    around[v] = [];
    for (let i = 0; i < moved.length; i++) (held[owner[i]] ??= []).push(moved[i]);
    for (const w of nb.keys()) offer(w);
  }
  for (let t = 0; t < T; t++) if (alive[t]) keep.push(tc[t * 3], tc[t * 3 + 1], tc[t * 3 + 2]);
  return keep;
}
