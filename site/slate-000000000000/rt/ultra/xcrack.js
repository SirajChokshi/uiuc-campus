// Cracks, sealed seams and occasional repairs on the asphalt of rural and secondary roads.
// Drawn in each street's own frame from arithmetic alone, with no texture reads. How much a street gets is settled
// once at load from the plan: few lanes, a sparse street network around it and some age. The level rides in spare
// bits of the frame's flags. Junctions, car parks and concrete get none. `?xcrack=0` turns it off.
import { fl } from '../shade-gpu.js';

const TUNE = {
  reach: 150,             // metres around a street over which the network's density is taken
  open: 0.14, dense: 0.26, // share of ground under paving: full wear below, `town` above
  town: 0.2,
  gap: 9,                // metres between chances of a crack across the road
  run: 16,                // metres per stretch of seam along it
  lot: 30,                // metres between chances of a repair
  far: 90,
};
const SHIFT = 8, LEVELS = 15;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Writes each street's level into its frame. `grid` is the lookup of frame + 1 per cell.
 * The density is taken over a wide area, so neighbouring pieces of one street differ little.
 */
export function grade(rows, P, grid, share = null) {
  const D = P.droad;
  if (!D || D.rows !== 6 || !grid || grid.length < D.gw * D.gh) return false;
  const at = (k) => (D.frameAt + k * 6) * 4, n = D.frames;
  // Summed table of street cover on a coarser lattice.
  const s = Math.max(1, Math.round(32 / D.cell)), W = Math.ceil(D.gw / s), H = Math.ceil(D.gh / s);
  const sum = new Float64Array((W + 1) * (H + 1)), street = new Uint8Array(n);
  for (let k = 0; k < n; k++) street[k] = rows[at(k) + 6] > 0 ? 1 : 0;
  for (let j = 0; j < D.gh; j++) {
    const r = (((j / s) | 0) + 1) * (W + 1) + 1;
    for (let i = 0; i < D.gw; i++) { const k = grid[j * D.gw + i] - 1; if (k >= 0 && k < n) sum[r + ((i / s) | 0)]++; }
  }
  for (let j = 1; j <= H; j++) for (let i = 1; i <= W; i++) sum[j * (W + 1) + i] += sum[j * (W + 1) + i - 1] + sum[(j - 1) * (W + 1) + i] - sum[(j - 1) * (W + 1) + i - 1];
  const R = Math.max(1, Math.round(TUNE.reach / (s * D.cell))), dens = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const a = Math.max(0, i - R), b = Math.max(0, j - R), c = Math.min(W, i + R + 1), d = Math.min(H, j + R + 1);
    dens[j * W + i] = (sum[d * (W + 1) + c] - sum[b * (W + 1) + c] - sum[d * (W + 1) + a] + sum[b * (W + 1) + a]) / ((c - a) * (d - b) * s * s);
  }
  const acc = new Float64Array(n), cnt = new Float64Array(n);
  for (let j = 0; j < D.gh; j++) for (let i = 0; i < D.gw; i++) {
    const k = grid[j * D.gw + i] - 1;
    if (k >= 0 && k < n && street[k]) { acc[k] += dens[((j / s) | 0) * W + ((i / s) | 0)]; cnt[k]++; }
  }
  // A bent street is looked up through its stretches; its own frame takes their mean.
  const key = (o) => `${rows[o + 11]}|${rows[o + 10]}|${rows[o + 9]}|${rows[o + 8]}`, bent = new Map();
  for (let k = D.streets; k < n; k++) {
    const o = at(k); if (!cnt[k] || (rows[o + 14] & 1)) continue;
    const id = key(o), b = bent.get(id) ?? [0, 0]; b[0] += acc[k]; b[1] += cnt[k]; bent.set(id, b);
  }
  const own = new Map();
  for (let k = 0; k < D.streets; k++) {
    const o = at(k); if (cnt[k] || !street[k]) continue;
    const b = bent.get(key(o)); if (b) { [acc[k], cnt[k]] = b; own.set(key(o), k); }
  }
  for (let k = D.streets; k < n; k++) { const m = own.get(key(at(k))); if (m !== undefined) { acc[k] = acc[m]; cnt[k] = cnt[m]; } }
  for (let k = 0; k < n; k++) {
    const o = at(k), lanes = rows[o + 6], age = rows[o + 10], hw = rows[o + 12];
    if (!cnt[k] || (rows[o + 14] & 33) || lanes > 2 || hw < 2.4) continue;
    // Wide streets with parking down both sides and short blocks between junctions belong to town.
    const side = hw - Math.max(-rows[o + 4], rows[o + 4] + rows[o + 5] * lanes), block = rows[o + 22] > 0 && rows[o + 23] > 0 ? 1 - smooth(80, 160, rows[o + 21] - rows[o + 20]) : 0;
    const town = Math.max(smooth(TUNE.open, TUNE.dense, acc[k] / cnt[k]), 0.8 * smooth(2, 3, side), 0.6 * block);
    if (share) share[k] = town;
    const place = 1 - (1 - TUNE.town) * town;
    const worn = smooth(0.12, 0.4, age) * (0.85 + 0.15 * smooth(0.4, 0.9, age));
    rows[o + 14] = (rows[o + 14] & 255) | (Math.round(place * worn * LEVELS) << SHIFT);
  }
  return true;
}

const HELP = /* wgsl */`
var<private> xcrackK: f32 = 0.0;
var<private> xcrackLanes: f32 = 0.0;
var<private> xcrackEnds: f32 = 0.0;

fn xcrackH(a: f32, b: f32) -> vec4f {
  var h = (bitcast<u32>(i32(a)) * 0x8da6b343u) ^ (bitcast<u32>(i32(b)) * 0xd8163841u);
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; h ^= h >> 15u;
  var g = (h ^ 0x68e31da4u) * 0x1b873593u; g ^= g >> 13u; g *= 0x85ebca6bu; g ^= g >> 16u;
  return vec4f(f32(h & 0xffffu), f32(h >> 16u), f32(g & 0xffffu), f32(g >> 16u)) / 65535.0;
}
/** Kinked wander in -1..1 along a line. */
fn xcrackW(x: f32, k: f32) -> f32 {
  let i = floor(x); let f = x - i;
  let s = bitcast<u32>(i32(k * 8.0)) * 0x9e3779b1u;
  var a = (bitcast<u32>(i32(i)) * 0x85ebca6bu) ^ s; var b = (bitcast<u32>(i32(i) + 1) * 0x85ebca6bu) ^ s;
  a ^= a >> 15u; a *= 0x2c1b3c6du; a ^= a >> 13u; b ^= b >> 15u; b *= 0x2c1b3c6du; b ^= b >> 13u;
  return mix(f32(a & 0xffffu), f32(b & 0xffffu), f) / 32767.5 - 1.0;
}
/** Coverage of a line of half width w at distance d under a footprint fp. Thin far lines hold on a little. */
fn xcrackLine(d: f32, w: f32, fp: f32) -> f32 {
  let f = max(fp, 0.002); let ww = max(w, f * 0.6);
  return saturate((min(d + f * 0.5, ww) - max(d - f * 0.5, -ww)) / f) * pow(w / ww, 0.25) * (1.0 - smoothstep(0.25, 0.7, f));
}
/** Darkening of one crack or bead of sealant running along t, at offset d from it. */
fn xcrackStroke(d: f32, t: f32, k: f32, fp: f32, seal: bool, size: f32) -> f32 {
  let swell = 0.8 + 0.4 * xcrackW(t * 1.7, k + 3.0);
  let w = select(0.012, 0.024, seal) * swell * size;
  return xcrackLine(d, w, fp) * select(0.72, 0.6, seal);
}

/** Darkening of asphalt at this point, 0..1, and in y the share covered by a repair. */
fn xcrackAt(F: matRoadF) -> vec2f {
  let K = xcrackK;
  let u = F.q.x + droadLeft; let v = F.q.y;
  let fp = abs(F.qx) + abs(F.qy);
  let seed = F.seed * 17.0;
  let half = droadHalf;
  let crew = xcrackH(F.seed, 91.0);
  let sealed = crew.x < 0.55;
  var dark = 0.0; var mend = 0.0;

  // A repair: a sawn rectangle in a lane, or now and then a trench across the road.
  let pc = floor(v / ${fl(TUNE.lot)});
  let ph = xcrackH(pc, seed + 5.0);
  if (fract(pc * 0.618 + crew.y) < 0.55 * K) {
    let pg = xcrackH(pc, seed + 6.0);
    let trench = ph.y < 0.25;
    let lane = floor(ph.z * xcrackLanes);
    let hw = select(0.45 + pg.x * 0.75, half + 1.0, trench);
    let hl = select(0.8 + pg.y * pg.y * 4.0, 0.5 + pg.y * 0.5, trench);
    let cu = select(droadLeft + (lane + 0.5 + (pg.z - 0.5) * 0.3) * F.pitch, 0.0, trench);
    let cv = (pc + 0.5) * ${fl(TUNE.lot)} + (ph.w - 0.5) * (${fl(TUNE.lot)} - 12.0);
    let e = abs(vec2f(u - cu, v - cv)) - vec2f(hw, hl);
    let d = max(e.x, e.y);
    if (d < 0.3 + max(fp.x, fp.y)) {
      let f = max(select(fp.y, fp.x, e.x > e.y), 0.003);
      mend = saturate(0.5 - d / f);
      let tone = select(0.2 + pg.w * 0.15, 0.12 + pg.w * 0.08, trench);
      dark = mend * tone;
      // The cut edge, sealed or simply open.
      dark = max(dark, xcrackLine(d, select(0.008, 0.016, sealed || pg.w > 0.5), f) * 0.5);
    }
  }
  let keep = 1.0 - mend;

  // Thermal cracks across the road.
  let cc = floor(v / ${fl(TUNE.gap)});
  let ch = xcrackH(cc, seed + 1.0);
  if (fract(cc * 0.618 + crew.w) < 0.9 * K) {
    let cg = xcrackH(cc, seed + 2.0);
    let c0 = (cc + 0.3 + ch.y * 0.4) * ${fl(TUNE.gap)};
    if (abs(v - c0) < 3.2) {
      let k = cc * 1.37 + seed;
      let seal = select(!sealed, sealed, cg.w < 0.85);
      let full = ch.z < 0.6;
      let side = select(-1.0, 1.0, cg.x < 0.5);
      let reach = select(mix(-half * 0.2, half * 0.7, cg.y), half + 2.0, full);
      let along = u * side;
      let tip = saturate((reach - along) / 1.2);
      let path = c0 + (ch.w - 0.5) * 0.24 * u + xcrackW(u * 0.45, k) * 0.22 + xcrackW(u * 2.3, k + 1.0) * 0.06 + xcrackW(u * 7.0, k + 2.0) * 0.025;
      var c = xcrackStroke(v - path, u, k, fp.y, seal, 0.4 + 0.6 * tip) * step(0.001, tip) * smoothstep(0.0, 0.3, tip);
      // A short branch.
      if (cg.z < 0.5) {
        let bu = (fract(cg.z * 7.0) - 0.5) * half * 1.4;
        let bp = c0 + (ch.w - 0.5) * 0.24 * bu + xcrackW(bu * 0.45, k) * 0.22 + xcrackW(bu * 2.3, k + 1.0) * 0.06;
        let dir = select(-1.0, 1.0, fract(cg.z * 13.0) < 0.5);
        let t = (v - bp) * dir; let len = 0.7 + fract(cg.z * 29.0) * 1.0;
        if (t > 0.0 && t < len && bu * side < reach) {
          let bd = u - (bu + t * (fract(cg.z * 3.0) - 0.5) * 0.8 + xcrackW(t * 2.5, k + 5.0) * 0.07 * saturate(t * 2.0));
          c = max(c, xcrackStroke(bd, t, k + 7.0, fp.x, seal, 0.8 * (1.0 - t / len) + 0.2));
        }
      }
      dark = max(dark, c * keep);
    }
  }

  // The seam between paving passes, and cracks in the wheel paths of each lane.
  let rc = floor(v / ${fl(TUNE.run)});
  let t = v - rc * ${fl(TUNE.run)};
  let lane = clamp(floor(F.lane), 0.0, xcrackLanes - 1.0);
  for (var e = 0; e < 2; e++) {
    let wheel = e == 1;
    let rh = xcrackH(rc, seed + select(3.0, 8.0 + lane, wheel));
    if (rh.x >= select(0.7, 0.6, wheel) * K) { continue; }
    let joint = select(0.5, 1.0 + floor(crew.y * max(xcrackLanes - 1.0, 0.0)), xcrackLanes > 1.5);
    let su = select(droadLeft + joint * F.pitch + (crew.z - 0.5) * 0.9, droadLeft + (lane + 0.5) * F.pitch + select(-0.8, 0.8, rh.y < 0.5) + (rh.w - 0.5) * 0.3, wheel);
    if (abs(u - su) > 0.8) { continue; }
    let len = select(7.0 + rh.z * 7.0, 3.0 + rh.z * 6.0, wheel);
    let t0 = 0.3 + fract(rh.w * 3.7 + rh.y) * (${fl(TUNE.run)} - 0.6 - len);
    let tip = saturate(min(t - t0, t0 + len - t) / 1.5);
    if (tip <= 0.0) { continue; }
    let k = rc * 2.11 + seed + f32(e) * 31.0 + lane * 7.0 * f32(e);
    let seal = select(!sealed, sealed, fract(rh.z * 5.0) < 0.85);
    let amp = select(0.7, 1.5, wheel);
    let d = u - (su + (xcrackW(v * 0.5, k) * 0.12 + xcrackW(v * 2.2, k + 1.0) * 0.07) * amp + xcrackW(v * 7.0, k + 2.0) * 0.025);
    dark = max(dark, xcrackStroke(d, v, k, fp.x, seal, 0.4 + 0.6 * tip) * smoothstep(0.0, 0.3, tip) * keep);
  }
  return vec2f(dark * xcrackEnds * (1.0 - smoothstep(${fl(TUNE.far * 0.6)}, ${fl(TUNE.far)}, F.c.dist)), mend);
}
`;

/** Edits the district road shading. */
export function cracks(code) {
  const lay = '  droadHalf = H.x; droadLeft = A.x;\n';
  const head = 'fn matRoadGround(';
  const put = /  r\.s\.col = col; r\.s\.rough = rough; r\.s\.n = a\.n \* [^\n]*\n/;
  if (!code.includes(lay) || !code.includes(head) || !put.test(code)) { console.warn('xcrack: unfamiliar road shader'); return code; }
  return code
    .replace(lay, () => `${lay}  xcrackK = f32((fl >> ${SHIFT}u) & 15u) / ${fl(LEVELS)}; xcrackLanes = A.z;
  xcrackEnds = select(1.0, smoothstep(Q.x, Q.x + 3.0, uv.y), (fl & 4u) != 0u) * select(1.0, 1.0 - smoothstep(Q.y - 3.0, Q.y, uv.y), (fl & 8u) != 0u);
`)
    .replace(head, () => HELP + head)
    .replace(put, (m) => `  if (xcrackK > 0.0 && kind == 0u && F.det && F.wear && F.c.dist < ${fl(TUNE.far)}) {
    let xc = xcrackAt(F);
    // Fresh fill is smoother than the road around it.
    col *= (1.0 - xc.x) * mix(1.0, 1.0 / max(a.a, 0.5), xc.y * 0.3);
    r.joint = max(r.joint, xc.x * (1.0 - xc.y) * 0.8);
  }
${m}`);
}
