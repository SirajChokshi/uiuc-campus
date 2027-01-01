// Chains captured stretches along every lane of every street.
const BUCKET = 8, OVER = 2.5;

function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Cuts piece q into a list of pieces. */
function splice(list, q) {
  const out = [];
  const part = (p, a, b) => { const s0 = p.flipV ? p.b - b : a - p.a; return { ...p, a, b, t0: p.t0 + s0, t1: p.t0 + s0 + (b - a) }; };
  let put = false;
  for (const p of list) {
    if (p.b <= q.a) { out.push(p); continue; }
    if (p.a < q.a) out.push(part(p, p.a, q.a));
    if (!put) { out.push(q); put = true; }
    if (p.b > q.b) out.push(part(p, Math.max(p.a, q.b), p.b));
  }
  return out;
}

/** Builds the rows drGround reads. */
export function chain(L, lib, lines = null) {
  const S = lib.strips.map((s, i) => ({ ...s, i }));
  const pool = (mat, role) => { const p = S.filter((s) => s.mat === mat && s.role === role); return p.length ? p : S.filter((s) => s.mat === mat && s.role === 'lane'); };
  const pools = [0, 1].map((m) => ({ lane: pool(m, 'lane'), kerb: S.filter((s) => s.mat === m && s.role === 'kerb'), stop: S.filter((s) => s.mat === m && s.role === 'stop'), box: S.filter((s) => s.mat === m && s.role === 'box') }));
  const rows = [];
  const push = (...a) => { rows.push(...a); return rows.length / 4 - 1; };
  // Strip table.
  for (const s of S) push(s.x / lib.w, s.y / lib.h, s.w / lib.w, s.layer, 1 / s.len, s.rows, s.wid ?? 2.8, 0);
  const headAt = rows.length / 4;
  const streets = L.streets ?? [];
  for (let i = 0; i < streets.length; i++) push(0, 0, 0, 0, 0, 0, 0, 0);
  const used = new Map();

  const choose = (list, age, R, avoid, want = 1) => {
    let best = null, bs = -1e9;
    for (const s of list) {
      const sc = -Math.abs(s.age - age) * 6 + R() * 1.6 - (used.get(s.i) ?? 0) * 0.25 - (avoid.includes(s.i) ? 10 : 0) + (s.rows >= want ? 2.5 : 0) + Math.min(s.trans ?? 0, 0.08) * 30;
      if (sc > bs) { bs = sc; best = s; }
    }
    used.set(best.i, (used.get(best.i) ?? 0) + 1);
    return best;
  };
  /** Nearest good place to cut a strip at or before `t`. */
  const cutAt = (s, t, lo) => { let c = t; for (const k of s.cuts) if (k <= t && k >= lo) c = k; return c; };

  streets.forEach((st, si) => {
    const R = rng((st.seed ?? si) + 17), mat = st.kind === 1 ? 1 : 0, P = pools[mat];
    const n = Math.max(1, Math.round(st.lanes ?? 1)), back = st.back ?? 0;
    const v0 = st.line[0][2] - 6, v1 = st.line.at(-1)[2] + 6;
    // Each street leans a little younger or older than its record, and busy streets wear faster.
    // Every street is moderately worn, so neighbours look alike.
    const age = (mat ? 0.3 : 0.62) + Math.min(1, Math.max(0, st.age ?? 0.5)) * (mat ? 0.25 : 0.2) + (R() - 0.5) * 0.1;
    const lanes = Array.from({ length: n + 2 }, () => []);

    /** Lays stretches over [a, b] for a group of lanes that travel together. */
    const lay = (group, a, b, list, dir, recent) => {
      let v = a;
      while (v < b - 0.01) {
        const s = choose(list, age, R, recent, group.length);
        recent.push(s.i); if (recent.length > 3) recent.shift();
        const left = b - v, most = s.len - 2 * OVER;
        let t0 = OVER, t1 = OVER + most;
        if (most >= left) {
          // Fit the remainder, starting on a joint.
          const room = most - left, c = s.cuts.filter((k) => k >= OVER && k <= OVER + room);
          t0 = c.length && R() < 0.7 ? c[Math.floor(R() * c.length)] : OVER + R() * room; t1 = t0 + left;
        } else {
          let len = most;
          if (left - len < 6) len = Math.max(left - 6, left / 2, 3);
          t1 = t0 + Math.min(len, most);
        }
        const flipV = dir < 0, flipU = R() < 0.5;
        const off = Math.floor(R() * Math.max(1, s.rows - group.length + 1));
        group.forEach((g, k) => {
          let row = (off + k) % s.rows; if (flipU) row = s.rows - 1 - row;
          lanes[g].push({ a: v, b: v + (t1 - t0), s, row, t0, t1, flipV, flipU });
        });
        v += t1 - t0;
      }
    };

    // Neighbouring lanes share one captured stretch, so tone and cross features carry over the lane line.
    const recent = [];
    for (let k = 0; k < n; k += 2) lay([k, k + 1].filter((q) => q < n).map((q) => q + 1), v0, v1, P.lane, k < back ? -1 : 1, recent);
    // Approaches to stop lines take their own capture on some lanes.
    if (P.stop.length) for (let k = 0; k < n; k++) {
      const dir = k < back ? -1 : 1;
      for (const [sv, d] of st.stops ?? []) {
        if (Math.sign(d) !== dir || R() < 0.4) continue;
        const s = choose(P.stop, age, R, []), len = Math.min(s.len - 2 * OVER, 22);
        const a = Math.max(v0, dir > 0 ? sv - len : sv), b = Math.min(v1, dir > 0 ? sv : sv + len);
        if (b - a < 6) continue;
        const t1 = s.len - OVER;
        lanes[k + 1] = splice(lanes[k + 1], { a, b, s, row: 0, t0: t1 - (b - a), t1, flipV: dir < 0, flipU: R() < 0.5 });
      }
    }
    if (P.kerb.length) {
      lay([0], v0, v1, P.kerb, 1, []); lay([n + 1], v0, v1, P.kerb, -1, []);
      for (const p of lanes[0]) p.flipU = true;
      for (const p of lanes[n + 1]) p.flipU = false;
    } else {
      // Without kerbside captures the outer lane's surface carries on to the curb.
      const side = (p) => ({ ...p, row: p.s.rows > 1 ? 1 - p.row : p.row, flipU: p.s.rows > 1 ? p.flipU : !p.flipU });
      lanes[0] = lanes[1].map(side); lanes[n + 1] = lanes[n].map(side);
    }

    const nb = Math.ceil((v1 - v0) / BUCKET);
    const idx = [];
    for (let g = 0; g < n + 2; g++) {
      const base = rows.length / 4;
      for (const [j, p] of lanes[g].entries()) {
        // t = (v - a) * dir + start
        const start = p.flipV ? p.t1 : p.t0;
        // B.w: 1 on the last piece.
        push(p.a, p.b, start, p.flipV ? -1 : 1, p.s.i, p.row, p.flipU ? -1 : 1, j === lanes[g].length - 1 ? 1 : 0);
      }
      idx.push(base);
    }
    const bAt = rows.length / 4;
    for (let g = 0; g < n + 2; g++) {
      let k = 0; const list = [];
      for (let b = 0; b < nb; b++) { const v = v0 + b * BUCKET; while (k < lanes[g].length - 1 && lanes[g][k].b <= v) k++; list.push(idx[g] + k * 2); }
      while (list.length % 4) list.push(list.at(-1));
      rows.push(...list);
    }
    // Longitudinal joints left out beside painted lines: one bit mask per step along the street.
    const ln = lines?.streets?.[si];
    let hAt = 0, hn = 0;
    if (ln && ln.seed === (st.seed ?? 0)) {
      hAt = rows.length / 4; hn = ln.hide.length;
      const list = ln.hide.slice(); while (list.length % 4) list.push(0);
      rows.push(...list);
    }
    // The lane count is negative on concrete.
    rows.splice((headAt + si * 2) * 4, 8, v0, nb, bAt, Math.ceil(nb / 4), mat ? -n : n, hAt, hn, ln?.v0 ?? 0);
  });
  const spare = pools.map((p) => (p.box[0] ?? p.lane.slice().sort((a, b) => b.rows * b.len - a.rows * a.len)[0] ?? S[0]).i);
  return { spare, rows: Float32Array.from(rows), headAt, BUCKET, OVER, step: lines?.step ?? 8, lo: lines?.lo ?? -2 };
}
