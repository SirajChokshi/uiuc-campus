// Forecasts the peak of packed geometry along the recorded path, following the residency rules of load-plan.js.

export const CODEC = 1; // bump when geopack-codec.js changes sizes

/** Identifies a layer's geometry, so a table made for other data is ignored. */
export function stamp(L) {
  let h = 2166136261;
  const mix = (v) => { h = Math.imul(h ^ (v | 0), 16777619); };
  const one = (p) => { mix(p.off); mix(p.len); mix(p.verts); };
  for (const c of L.cells ?? []) one(c);
  for (const m of L.models ?? []) for (const l of m.levels ?? []) one(l);
  return (h >>> 0).toString(36);
}

export const UNIT = 8; // table sizes are in units of 8 records

const dist = (c, x, z) => { const dx = Math.max(Math.abs(x - c.x) - c.h, 0), dz = Math.max(Math.abs(z - c.z) - c.h, 0); return Math.sqrt(dx * dx + dz * dz); };

/**
 * table: what bake/geopack-prep.mjs wrote, or null. guess: bytes per vertex for layers the table lacks.
 * Returns { verts, idx, clusters } in arena units (32, 4 and 64 bytes) and `exact`, the share of vertices the table knew.
 */
export function forecast(layers, path, table, { guess = 20, lead = 8, cost = 8, rate = 6e6, margin = 16, keep = 48, behind = 8, every = 0.5 } = {}) {
  const cells = [], models = [], now = [0, 0, 0], peak = [0, 0, 0];
  let all = 0, known = 0;
  const add = (g, s) => { for (let k = 0; k < 3; k++) now[k] += s * g[k]; };
  for (const L of layers) {
    const D = table?.codec === CODEC ? table.layers?.[stamp(L)] : null;
    const size = (p, v, i) => {
      const nv = p.verts ?? (p.raw ?? p.len) / 40; all += nv; if (D) known += nv;
      return [D ? v * UNIT : (nv * guess) / 32, D ? i * UNIT : ((p.tris ?? nv * 0.7) * 3) / 4, p.clusters ?? nv / 140];
    };
    const base = models.length;
    (L.models ?? []).forEach((m, i) => {
      const g = [0, 0, 0];
      for (const l of m.levels ?? []) if (l.len > 0) { const s = size(l, 0, 0); for (let k = 0; k < 3; k++) g[k] += s[k]; }
      if (D) { g[0] = D.models[i * 2] * UNIT; g[1] = D.models[i * 2 + 1] * UNIT; } else add(g, 1); // unknown users: assume always resident
      models.push({ g, refs: 0 });
    });
    let u = 0;
    (L.cells ?? []).forEach((c, i) => {
      const uses = [];
      if (D?.uses) { const n = D.uses[u++]; let m = 0; for (let k = 0; k < n; k++) uses.push(base + (m += D.uses[u++])); }
      if (!(c.len > 0)) return;
      let w = c.len;
      for (const t of c.tex ?? []) w += Math.max(0, L.textures?.[t]?.len ?? 0);
      cells.push({ x: c.x, z: c.cz ?? c.z, h: (c.size ?? 128) / 2, r: c.reach ?? 400, w, uses, on: false, g: size(c, D?.cells[i * 2], D?.cells[i * 2 + 1]) });
    });
  }
  const flip = (c, s) => {
    c.on = s > 0; add(c.g, s);
    for (const i of c.uses) { const m = models[i]; if (s > 0 ? m.refs++ === 0 : --m.refs === 0) add(m.g, s); }
  };
  let px = 0, pz = 0, pt = -1, vx = 0, vz = 0;
  for (let n = 0; n < path.length; n++) {
    const [t, x, , z] = path[n];
    if (pt >= 0 && t - pt < every && n < path.length - 1) continue;
    if (pt >= 0 && t > pt) { const k = 1 - Math.exp(-(t - pt) / 0.4); vx += ((x - px) / (t - pt) - vx) * k; vz += ((z - pz) / (t - pt) - vz) * k; }
    px = x; pz = z; pt = t;
    const sp = Math.hypot(vx, vz), moving = sp > 1 && lead > 0, ahead = moving ? Math.min(sp * lead, 300) : 0, most = moving ? Math.min(sp * (lead + 8), 400) : 0;
    const ux = moving ? vx / sp : 0, uz = moving ? vz / sp : 0;
    for (const c of cells) {
      const d = dist(c, x, z), edge = c.r + margin;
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
      else if (c.on && near >= edge + (moving && (c.x - x) * ux + (c.z - z) * uz < 0 ? behind : keep)) flip(c, -1);
    }
    for (let k = 0; k < 3; k++) if (now[k] > peak[k]) peak[k] = now[k];
  }
  return { verts: peak[0], idx: peak[1], clusters: peak[2], exact: all ? known / all : 1 };
}
