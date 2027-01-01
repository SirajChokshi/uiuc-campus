// Lays a bank of turf behind the curb before Grainger's west door, in place, before its piece is uploaded.
//
// Where a street narrows to meet its neighbour, its curb eases inward. The kerb builder
// (src/modules/world/realism/curbs-plan.ts, `under`) still measures that street at its full width, takes the lawn
// behind the eased curb for carriageway and closes the curb's back with an upright concrete skirt 0.3 m deep.
// Seen from Grainger's west door (x1) toward Springfield Avenue, that skirt is a pale wall in the grass.
// Each stretch of it becomes what the builder lays elsewhere behind a curb: a bank of the ground's own soil that
// runs out under the lawn. Vertices are moved and recoloured, never added, and copies of one point move together.
// Only this one curb is mended. Elsewhere on the map the same bank would cover parts of walks and cycle tracks.

import { dropAhead } from '../big-cells-records.js';
import { octEncode, readPiece } from '../format.js';

export const BANK = {
  drop: 0.3,     // depth of the skirts the builder writes behind a curb
  tag: 32,       // their depth bias, as baked into the vertex
  soft: 8,       // depth bias of the builder's own banks
  reach: 0.9,    // metres a bank runs out, as the builder's do
  least: 0.3,    // shorter banks are not worth laying
  show: 0.02,    // metres of skirt above the ground from which it shows
  sink: 0.015,   // metres the foot lies under the ground
  probe: 0.1,    // metres behind the curb where the ground is read
  curb: 0.6,     // metres before the skirt where the carriageway is read
  bare: 0.12,    // how far inside its street's full width the skirt may lie before the builder gives up the bank
  cell: 4,       // metres per bucket of the search
};

/** The curb on the south side of Springfield Avenue before Grainger x1: [x0, z0, x1, z1]. */
export const SITE = [-17, -579, -7.5, -576];
const within = (S, x, z) => x >= S[0] && x <= S[2] && z >= S[1] && z <= S[3];

const NONE = 0, SKIRT = 1, SOIL = 2, HARD = 3, SOLID = 4, ROAD = 5;
const SOILS = /^ground\.(grass|dirt|mulch|gravel|sand|woods)$/;

/** What each material of a layer is to the banks. */
export function bankRoles(materials) {
  return Uint8Array.from(materials, (m) => {
    const n = m?.name ?? '', f = m?.family;
    if (n === 'ground.concrete') return SKIRT;
    if (SOILS.test(n)) return SOIL;
    if (f === 19 || f === 'decal' || f === 'foliage' || /^ground\.rim|^wire\./.test(n)) return NONE;
    if (f === 16) return ROAD;
    if ((f >= 16 && f <= 18) || f === 'ground') return HARD;
    return f === 'standard' ? SOLID : NONE;
  });
}

/** Half widths of the streets beside `site`, copied out of the road plan `rows`, `P`. `grid` is the plan's lookup of
 * frame + 1 per cell. Returns (id) => half width or 0, or null. */
export function halfWidths(rows, P, grid = null, site = SITE) {
  const D = P?.droad;
  if (!D || D.rows !== 6 || rows.length < (D.frameAt + D.streets * 6) * 4) return null;
  const at = (k) => (D.frameAt + k * 6) * 4;
  // Junctions and frames laid out anew carry no measure across the street.
  const width = (k) => { const o = at(k); return rows[o + 6] > 0 && !(rows[o + 14] & 33) ? rows[o + 12] : 0; };
  const kept = new Map(), keep = (k) => { const w = width(k); if (w > 0) kept.set(k + 2, w); };
  const F = P.field, frames = Math.max(D.frames ?? 0, D.streets);
  if (!grid || !F || !(D.cell > 0) || grid.length < D.gw * D.gh || rows.length < (D.frameAt + frames * 6) * 4) {
    for (let k = 0; k < D.streets; k++) keep(k);
  } else {
    const pad = 2 * D.cell + 2, bent = new Set(), of = (o) => `${rows[o + 11]}|${rows[o + 10]}|${rows[o + 9]}|${rows[o + 8]}`;
    const i0 = Math.max(0, Math.floor((site[0] - pad - F.x0) / D.cell)), i1 = Math.min(D.gw - 1, Math.floor((site[2] + pad - F.x0) / D.cell));
    const j0 = Math.max(0, Math.floor((site[1] - pad - F.z0) / D.cell)), j1 = Math.min(D.gh - 1, Math.floor((site[3] + pad - F.z0) / D.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = grid[j * D.gw + i] - 1;
      if (k < 0 || k >= frames) continue;
      if (k < D.streets) keep(k);
      else if (!(rows[at(k) + 14] & 1)) bent.add(of(at(k)));
    }
    const cx = (site[0] + site[2]) / 2, cz = (site[1] + site[3]) / 2, r = Math.hypot(site[2] - site[0], site[3] - site[1]) / 2 + pad;
    for (let k = 0; k < D.streets; k++) {
      const w = width(k);
      if (!(w > 0) || kept.has(k + 2)) continue;
      const o = at(k);
      // A bent street is looked up through its stretches. Another frame may cover the grid over a straight one.
      if (bent.has(of(o))) { keep(k); continue; }
      const l = Math.hypot(rows[o + 2], rows[o + 3]);
      if (!(l > 1e-4)) continue;
      const ux = rows[o + 2] / l, uz = rows[o + 3] / l, dx = cx - rows[o], dz = cz - rows[o + 1];
      const along = (dx * ux + dz * uz) * l, across = Math.abs(dz * ux - dx * uz) * Math.abs(rows[o + 7] || 1);
      const reach = r * Math.max(1, l, Math.abs(rows[o + 7] || 1));
      if (across <= w + reach && along >= Math.min(rows[o + 20], rows[o + 21]) - reach && along <= Math.max(rows[o + 20], rows[o + 21]) + reach) keep(k);
    }
  }
  return (id) => kept.get(id) ?? 0;
}

const key = (x, y, z) => `${Math.round(x * 200)},${Math.round(y * 200)},${Math.round(z * 200)}`;

/** Whether piece `p` has a skirt inside `site`. Reads no vertex of a cluster whose bounds are elsewhere. */
export function skirtsAt(p, roles, site = SITE) {
  const nv = p.vert?.count ?? 0, nc = p.cluster?.count ?? 0;
  if (!nv || !nc) return false;
  const f = new Float32Array(p.buf, p.vert.off, nv * 8), u = new Uint32Array(p.buf, p.vert.off, nv * 8);
  const I = new Uint32Array(p.buf, p.index.off, p.index.count), C = new Uint32Array(p.buf, p.cluster.off, nc * 12), F = new Float32Array(p.buf, p.cluster.off, nc * 12);
  for (let c = 0; c < nc * 12; c += 12) {
    const r = F[c + 3];
    if (r > 0 && (F[c] + r < site[0] || F[c] - r > site[2] || F[c + 2] + r < site[1] || F[c + 2] - r > site[3])) continue;
    for (let i = C[c + 4], e = i + C[c + 5]; i < e; i++) {
      const v = (C[c + 6] + I[i]) * 8;
      if (u[v + 7] >>> 16 === BANK.tag && roles[u[v + 7] & 0xffff] === SKIRT && Math.abs(f[v + 5] + BANK.drop) < 0.002 && within(site, f[v], f[v + 2])) return true;
    }
  }
  return false;
}

/** Widens the culling sphere of every cluster that holds one of `moved`. */
function widen(f, I, C, F, moved) {
  for (let c = 0; c < C.length; c += 12) {
    let r = F[c + 3];
    if (!(r > 0)) continue;
    for (let i = C[c + 4], e = i + C[c + 5]; i < e; i++) {
      const v = (C[c + 6] + I[i]) * 8;
      if (moved.has(v)) r = Math.max(r, Math.hypot(f[v] - F[c], f[v + 1] - F[c + 1], f[v + 2] - F[c + 2]));
    }
    if (r > F[c + 3]) F[c + 3] = r + 0.01;
  }
}

/** Lays the skirts of piece `p` inside `site` down in place. `half` is from halfWidths. Returns how many. */
export function layBanks(p, roles, half, site = SITE) {
  const nv = p.vert?.count ?? 0, nc = p.cluster?.count ?? 0;
  if (!nv || !nc) return 0;
  if (!skirtsAt(p, roles, site)) return 0;
  const f = new Float32Array(p.buf, p.vert.off, nv * 8), u = new Uint32Array(p.buf, p.vert.off, nv * 8);
  const role = (v) => roles[u[v + 7] & 0xffff] ?? NONE;
  const skirt = (v) => u[v + 7] >>> 16 === BANK.tag && role(v) === SKIRT;
  const foot = (v) => Math.abs(f[v + 5] + BANK.drop) < 0.002, head = (v) => Math.abs(f[v + 5]) < 0.002;
  const I = new Uint32Array(p.buf, p.index.off, p.index.count), C = new Uint32Array(p.buf, p.cluster.off, nc * 12), F = new Float32Array(p.buf, p.cluster.off, nc * 12);

  // The skirts' triangles, gathered into quads between two upright edges.
  const quads = new Map(), cols = new Map(), colOf = new Map(), users = new Map(), ground = [];
  const STAYS = { soil: -1 };
  const use = (v, q) => { const w = users.get(v); if (!w) users.set(v, [q]); else if (!w.includes(q)) w.push(q); };
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const col = (v) => {
    let o = colOf.get(v);
    if (o) return o;
    const top = foot(v) ? f[v + 1] + BANK.drop : f[v + 1], k = key(f[v], top, f[v + 2]);
    o = cols.get(k);
    if (!o) { o = { k, x: f[v], y: top, z: f[v + 2], quads: [], out: 0, dx: 0, dz: 0, low: top - BANK.drop, soil: -1, held: false }; cols.set(k, o); }
    colOf.set(v, o);
    return o;
  };
  const whole = (v) => foot(v) || head(v);
  for (let c = 0; c < nc * 12; c += 12) {
    if ((C[c + 7] & 3) !== 0 || F[c + 8] > 1) continue;
    const b = C[c + 6];
    for (let i = C[c + 4], e = i + C[c + 5] - 2; i < e; i += 3) {
      const a = (b + I[i]) * 8, r = role(a);
      if (r === NONE) continue;
      const d = (b + I[i + 1]) * 8, g = (b + I[i + 2]) * 8;
      if (r !== SKIRT || !skirt(a)) { ground.push(a, d, g); continue; }
      if (!(foot(a) || foot(d) || foot(g)) || !whole(a) || !whole(d) || !whole(g)) { ground.push(a, d, g); use(a, STAYS); use(d, STAYS); use(g, STAYS); continue; }
      const ca = col(a), cd = col(d), cg = col(g), o = ca !== cd ? cd : cg;
      if (o === ca || (cg !== ca && cg !== o)) { ca.held = cd.held = cg.held = true; use(a, STAYS); use(d, STAYS); use(g, STAYS); continue; }
      const A = ca.k < o.k ? ca : o, B = A === ca ? o : ca, qk = `${A.k}|${B.k}`;
      let q = quads.get(qk);
      if (!q) {
        // Front faces wind counter-clockwise, so the winding tells which way the skirt looks.
        const ux = f[d] - f[a], uy = f[d + 1] - f[a + 1], uz = f[d + 2] - f[a + 2], vx = f[g] - f[a], vy = f[g + 1] - f[a + 1], vz = f[g + 2] - f[a + 2];
        const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx, l = Math.hypot(nx, nz) || 1;
        q = { A, B, nx: nx / l, nz: nz / l, v: [], tris: 0, soil: -1, reach: 0 };
        quads.set(qk, q);
        for (const e of [A, B]) { e.quads.push(q); x0 = Math.min(x0, e.x); x1 = Math.max(x1, e.x); z0 = Math.min(z0, e.z); z1 = Math.max(z1, e.z); }
      }
      q.tris++;
      for (const v of [a, d, g]) if (!q.v.includes(v)) { q.v.push(v); use(v, q); }
    }
  }
  if (!quads.size) return 0;

  const S = BANK.cell, pad = BANK.reach * 1.5 + 0.5;
  x0 -= pad; z0 -= pad; x1 += pad; z1 += pad;
  const gw = Math.floor((x1 - x0) / S) + 1, gh = Math.floor((z1 - z0) / S) + 1;
  if (gw * gh > 1 << 16) return 0;
  const bins = new Array(gw * gh);
  for (let i = 0; i < ground.length; i += 3) {
    const a = ground[i], d = ground[i + 1], g = ground[i + 2];
    const lo = Math.min(f[a], f[d], f[g]), hi = Math.max(f[a], f[d], f[g]), lz = Math.min(f[a + 2], f[d + 2], f[g + 2]), hz = Math.max(f[a + 2], f[d + 2], f[g + 2]);
    if (hi < x0 || lo > x1 || hz < z0 || lz > z1) continue;
    const i0 = Math.max(0, Math.floor((lo - x0) / S)), i1 = Math.min(gw - 1, Math.floor((hi - x0) / S)), j0 = Math.max(0, Math.floor((lz - z0) / S)), j1 = Math.min(gh - 1, Math.floor((hz - z0) / S));
    for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) (bins[j * gw + q] ??= []).push(a, d, g);
  }
  const hit = { h: 0, v: -1, across: 0 };
  /** The highest surface at (x, z) below `top`, of role `only` when given, in `hit`. False where there is none. */
  const under = (x, z, top, only = NONE) => {
    const i = Math.floor((x - x0) / S), j = Math.floor((z - z0) / S);
    hit.v = -1; hit.h = -Infinity;
    const T = i >= 0 && j >= 0 && i < gw && j < gh ? bins[j * gw + i] : null;
    if (T) for (let t = 0; t < T.length; t += 3) {
      const a = T[t], d = T[t + 1], g = T[t + 2];
      if (only && role(a) !== only) continue;
      const ux = f[d] - f[a], uz = f[d + 2] - f[a + 2], vx = f[g] - f[a], vz = f[g + 2] - f[a + 2], det = ux * vz - vx * uz;
      if (Math.abs(det) < 1e-8) continue;
      const px = x - f[a], pz = z - f[a + 2], s = (px * vz - vx * pz) / det, r = (ux * pz - px * uz) / det;
      if (s < -1e-4 || r < -1e-4 || s + r > 1.0001) continue;
      const h = f[a + 1] + s * (f[d + 1] - f[a + 1]) + r * (f[g + 1] - f[a + 1]);
      if (h <= top && h > hit.h) { hit.h = h; hit.v = a; hit.across = f[a + 4] + s * (f[d + 4] - f[a + 4]) + r * (f[g + 4] - f[a + 4]); }
    }
    return hit.v >= 0;
  };
  /** How far soil runs out from (x, y, z) along (dx, dz), up to BANK.reach. */
  const room = (x, y, z, dx, dz) => {
    let far = 0;
    for (let o = BANK.probe; o < BANK.reach + 0.15; o += 0.2) {
      const r = Math.min(o, BANK.reach);
      if (!under(x + dx * r, z + dz * r, y + 0.5) || role(hit.v) !== SOIL || y - hit.h > BANK.drop + 0.05 || hit.h > y + 0.05) break;
      far = r;
    }
    return far;
  };

  /** Whether the builder took the ground behind this skirt for the street's own carriageway. */
  const eased = (x, y, z, q) => {
    if (!under(x - q.nx * BANK.curb, z - q.nz * BANK.curb, y + 0.1, ROAD) || y - hit.h > 0.6) return false;
    const hw = half(u[hit.v + 7] >>> 16);
    return hw > 0 && Math.abs(hit.across) + BANK.curb - BANK.bare < hw;
  };

  const laid = [];
  for (const q of quads.values()) {
    const x = (q.A.x + q.B.x) / 2, y = (q.A.y + q.B.y) / 2, z = (q.A.z + q.B.z) / 2;
    if (!within(site, x, z) || q.tris !== 2 || q.A.held || q.B.held || !eased(x, y, z, q) || !under(x + q.nx * BANK.probe, z + q.nz * BANK.probe, y + 0.5) || role(hit.v) !== SOIL) continue;
    if (y - hit.h < BANK.show || y - hit.h > BANK.drop + 0.02) continue;
    const soil = hit.v, far = room(x, y, z, q.nx, q.nz);
    if (far < BANK.least - 1e-6) continue;
    q.soil = soil; q.reach = far; laid.push(q);
  }
  if (!laid.length) return 0;

  for (const c of cols.values()) {
    const mine = c.quads.filter((q) => q.soil >= 0);
    if (!mine.length) continue;
    c.soil = mine[0].soil;
    // Where a skirt that stays upright meets the bank, or the run ends in the open, the foot stays under the edge.
    if (mine.length !== 2 || c.quads.length !== 2) continue;
    const nx = mine[0].nx + mine[1].nx, nz = mine[0].nz + mine[1].nz, l = Math.hypot(nx, nz);
    if (l < 1) continue;
    c.dx = nx / l; c.dz = nz / l;
    const mitre = 1 / Math.max(0.7, Math.min(mine[0].nx * c.dx + mine[0].nz * c.dz, mine[1].nx * c.dx + mine[1].nz * c.dz));
    const out = Math.min(room(c.x, c.y, c.z, c.dx, c.dz), Math.min(mine[0].reach, mine[1].reach) * mitre);
    if (out < BANK.least - 1e-6 || !under(c.x + c.dx * out, c.z + c.dz * out, c.y + 0.5)) continue;
    c.out = out; c.low = Math.min(c.y, hit.h - BANK.sink); c.soil = hit.v;
  }
  // A stretch with both feet held would only turn green. Neighbouring skirts may share vertices, and one that
  // shares with a skirt left standing stays standing too.
  for (let again = true; again;) {
    again = false;
    for (const q of laid) {
      if (q.soil < 0 || ((q.A.out || q.B.out) && !q.v.some((v) => users.get(v).some((o) => o.soil < 0)))) continue;
      q.soil = -1; again = true;
      for (const e of [q.A, q.B]) { e.out = 0; e.low = e.y - BANK.drop; }
    }
  }

  let n = 0;
  const moved = new Set();
  for (const q of laid) {
    if (q.soil < 0) continue;
    n++;
    for (const v of q.v) {
      if (role(v) !== SKIRT) continue;
      const c = colOf.get(v);
      if (foot(v)) { f[v] = c.x + c.dx * c.out; f[v + 1] = c.low; f[v + 2] = c.z + c.dz * c.out; moved.add(v); }
      // Shaded as the builder shades its banks.
      const o = c.out ? c : q.A.out ? q.A : q.B, slope = (Math.max(0, o.y - o.low) / o.out) * 0.7, l = Math.hypot(1, slope);
      u[v + 3] = octEncode((o.dx * slope) / l, 1 / l, (o.dz * slope) / l);
      f[v + 4] = f[v]; f[v + 5] = -f[v + 2];
      u[v + 6] = u[c.soil + 6];
      u[v + 7] = ((u[c.soil + 7] & 0xffff) | (BANK.soft << 16)) >>> 0;
    }
  }
  if (moved.size) widen(f, I, C, F, moved);
  return n;
}

const done = new WeakSet();
const has = (l) => { const M = l.materials ?? []; return M.some((m) => m?.name === 'ground.concrete') && M.some((m) => m?.family === 18); };
const copyOf = (p) => ({ ...p, buf: p.buf.slice(0) });

function rolesOf(app) {
  let layers = null, based = null;
  return (base) => {
    const bases = app.loader?.bases ?? null;
    if (!layers || bases !== based) {
      layers = new Map();
      based = bases;
      let row = 0;
      (app.layers ?? []).forEach((l, k) => {
        const M = l.materials ?? [];
        if (has(l)) layers.set(bases?.[k]?.[0] ?? row, bankRoles(M));
        row += M.length;
      });
    }
    return layers.get(base);
  };
}

/** Keeps the pieces with skirts at the site that arrive before settleBanks. `replace(id, piece, o, was)` draws another in
 * place of `id` under that id, or `was` where it has no room. */
export function earlyBanks(app, replace) {
  const kept = new Map(), roles = rolesOf(app);
  let on = !app.banksSettled && (app.layers ?? []).some(has), timer = null;
  const end = () => { on = false; kept.clear(); clearTimeout(timer); if (app.banksEarly === early) app.banksEarly = null; };
  const early = {
    /** A copy to keep, taken before the upload. */
    before(p, base) {
      if (!on) return null;
      const r = roles(base);
      try { return r && skirtsAt(p, r) ? copyOf(p) : null; } catch (e) { console.warn('curb banks left as baked', e); return null; }
    },
    added(id, p, o) {
      if (!on || !p) return;
      kept.set(id, [p, o]);
      // Should the road plugin never start, the copies kept for it are let go.
      if (!timer) { timer = setTimeout(end, 120000); timer.unref?.(); }
    },
    dropped(id) { if (on) kept.delete(id); },
    mend(lay) {
      for (const [id, [p, o]] of kept) lay(p, o?.matBase ?? 0, (q, was) => replace(id, q, o, was));
      end();
    },
    end,
  };
  if (on) app.banksEarly = early;
  return early;
}

/** Lays banks in the pieces the renderer takes, after `app.xgasPiece`, and in those it took before. `half` is from
 * halfWidths. Returns counters, or null. */
export function settleBanks(app, half) {
  const early = app?.banksEarly;
  if (!half || !(app?.layers ?? []).some(has)) { early?.end(); return null; }
  const stats = { pieces: 0, banks: 0, early: 0, ms: 0 }, before = app.xgasPiece, roles = rolesOf(app);
  const lay = (piece, r) => {
    const t = performance.now();
    let m = 0;
    try {
      m = layBanks(piece, r, half);
      // A layout packed ahead holds the old vertices.
      if (m) { piece.geopack = piece.repack = undefined; dropAhead(piece); }
    } catch (e) { console.warn('curb banks left as baked', e); }
    stats.ms += performance.now() - t;
    return m;
  };
  app.banksSettled = true;
  app.xgasPiece = (piece, base) => {
    if (before) piece = before(piece, base);
    const r = roles(base);
    if (!r) return piece;
    if (piece instanceof ArrayBuffer) piece = readPiece(piece);
    if (done.has(piece.buf)) return piece;
    done.add(piece.buf);
    const m = lay(piece, r);
    if (m) { stats.pieces++; stats.banks += m; }
    return piece;
  };
  early?.mend((piece, base, replace) => {
    const r = roles(base);
    if (!r) return;
    const was = copyOf(piece), q = before ? before(piece, base) : piece, m = lay(q, r);
    if (!m) return;
    done.add(q.buf);
    if (replace(q, was)) { stats.pieces++; stats.early++; stats.banks += m; }
  });
  return stats;
}
