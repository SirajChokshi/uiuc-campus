// Moderate wear on the asphalt of town streets, beside xcrack.js, which covers rural roads.
// Modelled on the game's road wear: cracks across the road, the opened seam between paving passes, fatigue in the
// wheel paths, faint sawn repairs, polished wheel paths and light oil. Streets of three lanes or more get a
// restrained share. Levels are settled once at load and ride in spare bits of each frame's flags.
// `?off=ystreet` turns it off.
import { fl } from '../shade-gpu.js';

export const TUNE = {
  town: 0.35,             // xcrack's town share from which a street is worn here
  stub: 12,               // pieces shorter than this get no cracks
  gap: 8,                 // metres between chances of a crack across the road
  run: 16,                // metres per stretch of seam
  lot: 20,                // metres between chances of a repair
  cell: 10,               // metres per chance of fatigue or an oil mark in a lane
  wheel: 0.22,            // lightening of polished wheel paths
  oil: 0.22,              // darkening of the drip strip
  spot: 0.4,              // darkening of single oil marks
  far: 80,
};

const SHIFT = 12, LEVELS = 15, WIDE = 1 << 20;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const on = (Q) => !String(Q.get('off') ?? '').split(/[+.,\s]+/).includes('ystreet');

/** Writes each town street's levels into its frame. `share` is how town-like xcrack found each frame. */
export function grade(rows, P, grid, share) {
  const D = P.droad;
  if (!D || D.rows !== 6 || !grid || !share) return false;
  const at = (k) => (D.frameAt + k * 6) * 4, n = D.frames;
  const cnt = new Float32Array(n);
  for (let i = 0, m = D.gw * D.gh; i < m; i++) { const k = grid[i] - 1; if (k >= 0 && k < n) cnt[k]++; }
  // Pieces of one street share seed, age and traffic, and so take one level.
  const key = (o) => `${rows[o + 11]}|${rows[o + 10]}|${rows[o + 9]}`, chains = new Map(), ids = new Array(n);
  for (let k = 0; k < n; k++) {
    const o = at(k);
    if (!(rows[o + 6] > 0) || (rows[o + 14] & 32) || rows[o + 12] < 2.4) continue;
    const id = (ids[k] = key(o));
    let c = chains.get(id); if (!c) chains.set(id, (c = { t: 0, w: 0, lanes: 0, any: 0 }));
    if (rows[o + 14] & 1) continue;
    const w = Math.max(cnt[k], 0.01);
    c.t += share[k] * w; c.w += w; c.lanes += rows[o + 6] * w; c.any++;
  }
  for (let k = 0; k < n; k++) {
    const c = chains.get(ids[k]); if (!c?.any) continue;
    const o = at(k), age = rows[o + 10], use = smooth(0.6, 0.95, rows[o + 9]);
    const wide = c.lanes / c.w > 2.5;
    if (!wide && c.t / c.w < TUNE.town) continue;
    const worn = smooth(0.25, 0.8, age), fresh = smooth(0.08, 0.3, age);
    const crack = wide ? 0.2 + fresh * (0.15 + 0.25 * worn) : (0.2 + fresh * (0.4 + 0.4 * worn)) * (1 - 0.15 * use);
    const lane = wide ? 0.5 : 0.75 + 0.25 * use;
    // Short stubs and pieces whose frame is badly stretched keep the wheel paths alone.
    const scale = Math.hypot(rows[o + 2], rows[o + 3]) || 1, stub = ((rows[o + 14] & 12) === 12 && rows[o + 21] - rows[o + 20] < TUNE.stub) || scale < 0.8 || scale > 1.25;
    const bits = ((stub ? 0 : Math.max(1, Math.round(crack * LEVELS))) << SHIFT) | (Math.max(1, Math.round(lane * LEVELS)) << (SHIFT + 4)) | (wide ? WIDE : 0);
    rows[o + 14] = (rows[o + 14] & 4095) | bits;
  }
  return true;
}

const help = (S) => {
  const inner = (S.cell - 2 * S.pad) / S.size;
  return /* wgsl */`
var<private> ystreetK: f32 = 0.0;
var<private> ystreetL: f32 = 0.0;
var<private> ystreetWide: bool = false;
var<private> ystreetEnds: f32 = 0.0;
var<private> ystreetPaint: bool = false;
var<private> ystreetRoom: vec2f = vec2f(1e4); // metres to the open ends behind and ahead, along q.y

/** The last mark of one cell of the stamp atlas, stretched over the given size in metres. */
fn ystreetMask(cell: f32, uv: vec2f, size: vec2f, F: matRoadF) -> f32 {
  let row = floor(cell * 0.25);
  let o = (vec2f(cell - row * 4.0, row) * ${fl(S.cell)} + ${fl(S.pad)}) / ${fl(S.size)};
  let k = ${fl(inner)} / size;
  let lim = ${fl(16 / S.size)};
  let gx = F.qx * k; let gy = F.qy * k;
  let s = min(1.0, lim / max(max(length(gx), length(gy)), 1e-6));
  return textureSampleGrad(roadTex, roadSmp, o + clamp(uv, vec2f(0.0), vec2f(1.0)) * ${fl(inner)}, roadL_MASK, gx * s, gy * s).a;
}

/** Darkening of a crack at offset d, running along t: an open crack with a faint worn margin, or a bead of sealant. */
fn ystreetStroke(d: f32, t: f32, k: f32, fp: f32, seal: bool, size: f32, h: f32) -> f32 {
  let f = max(fp, 0.002);
  let swell = xcrackW(t * 1.9, k + 3.0) * 0.7 + xcrackW(t * 9.0, k + 8.0) * 0.3;
  let w = select(0.014 + 0.007 * swell, 0.022 + 0.006 * swell, seal) * size;
  let ww = max(w, f * 0.6);
  let dd = d + (h - 0.5) * 0.016;
  let core = saturate((min(dd + f * 0.5, ww) - max(dd - f * 0.5, -ww)) / f) * pow(w / ww, 0.25);
  let left = select(0.82, 0.66 + 0.12 * xcrackW(t * 0.7, k + 4.0), seal);
  let halo = select((1.0 - smoothstep(0.0, 0.08 + f, abs(d))) * 0.14 * saturate(0.1 / (0.05 + f)), 0.0, seal);
  return max(core * left, halo) * (1.0 - smoothstep(0.2, 0.6, f));
}

/** The slow part of that wander, enough to tell whether a pixel is near. */
fn ystreetNear(d: f32, t: f32, k: f32, amp: f32, fp: f32) -> bool {
  return abs(d - xcrackW(t * 0.4, k) * 0.18 * amp) < 0.11 * amp + 0.12 + fp * 1.5;
}

/** Wander of a crack along t. */
fn ystreetPath(t: f32, k: f32, amp: f32) -> f32 {
  return (xcrackW(t * 0.4, k) * 0.18 + xcrackW(t * 1.8, k + 1.0) * 0.07 + xcrackW(t * 6.5, k + 2.0) * 0.025 + xcrackW(t * 19.0, k + 9.0) * 0.008) * amp;
}

fn ystreetHair(d: f32, w: f32, fp: f32) -> f32 {
  let f = max(fp, 0.002); let ww = max(w, f * 0.6);
  return saturate((ww - abs(d)) / f + 0.5) * pow(w / ww, 0.35);
}

/** Fatigue in a wheel path: a leading crack with strands that split from it and rejoin, tied by slanted links. */
fn ystreetWeb(q: vec2f, len: f32, k: f32, fp: vec2f, h: f32) -> f32 {
  let t = q.y; let x = q.x + (h - 0.5) * 0.012;
  let env = saturate(1.0 - abs(t) / len);
  let jag = xcrackW(t * 7.0, k + 1.0) * 0.018;
  let spine = xcrackW(t * 0.9, k) * 0.14 + xcrackW(t * 2.6, k + 2.0) * 0.05 + jag;
  var m = ystreetHair(x - spine, 0.008, fp.x) * smoothstep(0.0, 0.25, env);
  let sg = select(-1.0, 1.0, x > spine);
  let ks = k + sg * 11.0;
  // The strand leaves the spine and comes back to it.
  let open = smoothstep(-0.1, 0.6, xcrackW(t * 1.1, ks)) * smoothstep(0.15, 0.6, env);
  let gapw = open * (0.17 + 0.1 * xcrackW(t * 2.2, ks + 1.0));
  let strand = spine + sg * gapw + (xcrackW(t * 6.0, ks + 2.0) * 0.02) * open;
  let on = smoothstep(0.02, 0.2, open);
  m = max(m, ystreetHair(x - strand, 0.006, fp.x) * on * 0.85);
  let s = (x - spine) * sg / max(gapw, 0.02);
  if (s > 0.0 && s < 1.0 && open > 0.3) {
    let pr = 0.7;
    let ri = floor(t / pr);
    let rh = xcrackH(ri, ks * 8.0);
    if (rh.x < 0.75) {
      let y = (ri + 0.5) * pr + (rh.y - 0.5) * 0.15 + (s - 0.5) * (rh.z - 0.5) * 0.5 + xcrackW(s * 3.0, ri + ks) * 0.03;
      m = max(m, ystreetHair(t - y, 0.006, fp.y + fp.x * 0.5) * smoothstep(0.3, 0.5, open));
    }
  }
  return m * (1.0 - smoothstep(0.15, 0.4, fp.y));
}

/** x: multiplier of tone. y: darkening by cracks. z: polish of the wheel path. w: share under a repair. */
fn ystreetAt(F: matRoadF, h: f32, paint: bool) -> vec4f {
  let K = ystreetK;
  let u = F.q.x + droadLeft; let v = F.q.y;
  let fp = abs(F.qx) + abs(F.qy);
  let seed = F.seed * 13.0 + 101.0;
  let lanes = xcrackLanes;
  let ln = floor(F.lane);
  let inLane = ln >= 0.0 && ln < lanes && F.load > 0.0;
  let mid = (F.lane - ln - 0.5) * F.pitch;
  let gauge = min(0.82, F.pitch * 0.26);
  let fade = 1.0 - smoothstep(${fl(TUNE.far * 0.6)}, ${fl(TUNE.far)}, F.c.dist);
  var tone = 1.0; var polish = 0.0; var dark = 0.0; var mend = 0.0;

  // Wheel paths and the drip strip between them, broken up along the lane.
  if (inLane && !paint) {
    let nk = vec2f(0.16, 0.045);
    let lod = max(log2(max(fp.x * nk.x, fp.y * nk.y * 0.5) * 256.0), 0.0);
    let n = shNoise(vec2f(u, v) * nk + F.seed * 0.173, lod) - 0.5;
    let x = mid + n.x * 0.35;
    let wd = abs(x) - gauge;
    let band = exp(-wd * wd * 8.0);
    let drip = exp(-x * x * 7.0);
    let amt = ystreetL * fade;
    let wheel = band * saturate(0.7 + n.x * 1.1 + n.w * 0.8 + n.y * 0.5) * amt;
    let oil = drip * smoothstep(-0.1, 0.3, n.y + n.z * 0.7 + n.w * 0.4 + n.x * 0.4) * (0.75 + F.wait * 0.5) * amt;
    // Tyres polish the stones that stand proud; oil gathers between them.
    let crest = h - 0.5;
    tone = (1.0 + wheel * ${fl(TUNE.wheel)} * (1.0 + crest)) * (1.0 - oil * ${fl(TUNE.oil)} * (1.0 - crest));
    polish = wheel;
  }
  let ends = select(0.0, ystreetEnds, K > 0.0) * fade * (1.0 - smoothstep(droadHalf + 0.5, droadHalf + 1.5, abs(u)));
  if (ends <= 0.0) { return vec4f(tone, 0.0, polish, 0.0); }

  let crew = xcrackH(F.seed, 57.0);
  let sealed = crew.x < 0.5;

  // A faint sawn repair, known mostly by its cut edge.
  let pc = floor(v / ${fl(TUNE.lot)});
  if (!ystreetWide && fract(pc * 0.618 + crew.y) < 0.6 * K) {
    let ph = xcrackH(pc, seed + 5.0);
    let cv = (pc + 0.5) * ${fl(TUNE.lot)} + (ph.z - 0.5) * ${fl(TUNE.lot - 6)};
    if (abs(v - cv) < 2.3 + max(fp.x, fp.y)) {
      let pg = xcrackH(pc, seed + 6.0);
      let trench = ph.x < 0.2;
      let lane = min(floor(ph.y * lanes), lanes - 1.0);
      let hw = select(0.4 + pg.x * 0.5, droadHalf + 1.0, trench);
      let hl = select(0.6 + pg.y * 1.6, 0.45 + pg.y * 0.4, trench);
      let cu = select(droadLeft + (lane + 0.5) * F.pitch + (floor(pg.z * 2.999) - 1.0) * gauge * 0.8, 0.0, trench);
      let e = abs(vec2f(u - cu, v - cv)) - vec2f(hw, hl);
      let d = max(e.x, e.y);
      // Whole repairs only: none cut off by a junction.
      let fits = ystreetRoom.x + (cv - v) > hl + 3.0 && ystreetRoom.y - (cv - v) > hl + 3.0;
      if (fits && d < 0.1 + max(fp.x, fp.y)) {
        let f = max(select(fp.y, fp.x, e.x > e.y), 0.003);
        mend = saturate(0.5 - d / f) * ends;
        if (!paint) { tone *= 1.0 - mend * (0.08 + pg.w * 0.1); }
        dark = ystreetStroke(d, u + v, pc + seed, f, sealed || ph.w > 0.5, 0.8, h) * 0.8;
      }
    }
  }
  let keep = 1.0 - mend;

  // Thermal cracks across the road.
  let cc = floor(v / ${fl(TUNE.gap)});
  if (fract(cc * 0.618 + crew.w) < 0.95 * K) {
    let ch = xcrackH(cc, seed + 1.0);
    let c0 = (cc + 0.32 + ch.x * 0.36) * ${fl(TUNE.gap)};
    if (abs(v - c0) < 2.6) {
      let cg = xcrackH(cc, seed + 2.0);
      let k = cc * 1.71 + seed;
      let seal = select(!sealed, sealed, cg.w < 0.85);
      let side = select(-1.0, 1.0, cg.x < 0.5);
      let full = ch.y < select(0.7, 0.25, ystreetWide);
      let start = select(-droadHalf - 2.0, mix(-droadHalf, 0.0, ch.z), ystreetWide || ch.z > 0.75);
      let reach = select(min(max(start, -droadHalf) + mix(select(droadHalf * 0.8, 3.0, ystreetWide), droadHalf * select(1.8, 1.2, ystreetWide), cg.y), droadHalf + 2.0), droadHalf + 2.0, full);
      let along = u * side;
      let tip = saturate(min(reach - along, along - start) / 1.0);
      let slope = (ch.w - 0.5) * min(0.16, 1.2 / droadHalf);
      let amp = select(1.1, 0.8, seal);
      if (tip > 0.0 && ystreetNear(v - c0 - slope * u, u, k, amp, fp.y)) {
        let d = v - (c0 + slope * u + ystreetPath(u, k, amp));
        if (abs(d) < 0.12 + fp.y * 1.5) { dark = max(dark, ystreetStroke(d, u, k, fp.y, seal, 0.4 + 0.6 * tip, h) * smoothstep(0.0, 0.3, tip) * keep); }
      }
      if (cg.z < 0.45) {
        let bu = mix(max(start, -droadHalf), min(reach, droadHalf), 0.25 + fract(cg.z * 7.0) * 0.5) * side;
        if (abs(u - bu) < 1.0) {
          let bp = c0 + slope * bu + ystreetPath(bu, k, amp);
          let dir = select(-1.0, 1.0, fract(cg.z * 13.0) < 0.5);
          let t = (v - bp) * dir; let len = min(0.6 + fract(cg.z * 29.0) * 1.0, select(bp - cc * ${fl(TUNE.gap)}, (cc + 1.0) * ${fl(TUNE.gap)} - bp, dir > 0.0) - 0.05);
          if (t > 0.0 && t < len) {
            let bd = u - (bu + t * (fract(cg.z * 3.0) - 0.5) * 0.7 + (xcrackW(t * 2.5, k + 5.0) * 0.06 + xcrackW(t * 7.0, k + 6.0) * 0.015) * saturate(t * 2.0));
            dark = max(dark, ystreetStroke(bd, t, k + 7.0, fp.x, seal, 0.75 * (1.0 - t / len) + 0.25, h) * keep);
          }
        }
      }
    }
  }

  // The cold joint between paving passes.
  let joint = select(0.5, 1.0 + floor(crew.y * 0.999 * max(lanes - 1.0, 0.0)), lanes > 1.5);
  // Kept off the centre line, where paint would hide it.
  let su = droadLeft + joint * F.pitch + select(-1.0, 1.0, crew.z < 0.5) * (0.3 + fract(crew.z * 2.0) * 0.25);
  if (abs(u - su) < 0.4) {
    let rc = floor(v / ${fl(TUNE.run)});
    let rh = xcrackH(rc, seed + 3.0);
    if (rh.x < 0.85 * K) {
      let len = 6.0 + rh.z * ${fl(TUNE.run - 7)};
      let t = v - rc * ${fl(TUNE.run)} - 0.3 - rh.y * (${fl(TUNE.run - 0.6)} - len);
      let tip = saturate(min(t, len - t) / 1.2);
      let k = rc * 2.31 + seed;
      if (tip > 0.0 && ystreetNear(u - su, v, k, 0.6, fp.x)) {
        let seal = select(!sealed, sealed, rh.w < 0.85);
        let d = u - (su + ystreetPath(v, k, 0.6));
        dark = max(dark, ystreetStroke(d, v, k, fp.x, seal, 0.4 + 0.6 * tip, h) * smoothstep(0.0, 0.3, tip) * keep);
      }
    }
  }

  // Now and then fatigue in a wheel path, or a mark of oil in a lane or where cars park beside them.
  let edge = select(droadLeft + lanes * F.pitch, droadLeft, F.lane < 0.0);
  let park = !ystreetWide && (F.lane < 0.0 || F.lane >= lanes) && droadHalf - abs(edge) > 1.9;
  if ((inLane || park) && F.c.dist < 50.0 && ystreetRoom.x + ystreetRoom.y > 16.0) {
    let slot = clamp(ln, -1.0, lanes);
    let off = slot * 5.3;
    let fc = floor((v + off) / ${fl(TUNE.cell)});
    let fh = xcrackH(fc, seed + 11.0 + slot * 3.0);
    let near = (1.0 - smoothstep(35.0, 50.0, F.c.dist)) * keep;
    let t = v + off - fc * ${fl(TUNE.cell)};
    let flip = select(1.0, -1.0, fh.w < 0.5);
    let oily = select(0.45 + F.wait * 0.25, 0.15 + F.wait * 0.3, ystreetWide) * ystreetL;
    if (inLane && fh.x < 0.42 * K) {
      let len = 1.5 + fh.z * 1.8;
      let q = vec2f(mid - select(-gauge, gauge, fract(fh.y * 7.0) < 0.5) * 0.9, t - len - 0.2 - fh.w * (${fl(TUNE.cell - 0.4)} - 2.0 * len));
      if (abs(q.x) < 0.6 && abs(q.y) < len) {
        let k = fc * 3.1 + seed + slot * 17.0;
        if (sealed && fh.y < 0.5) {
          let tip = saturate((len - abs(q.y)) / 1.0);
          dark = max(dark, ystreetStroke(q.x - ystreetPath(q.y, k, 1.2), q.y, k, fp.x, true, 0.4 + 0.6 * tip, h) * smoothstep(0.0, 0.3, tip) * near);
        } else {
          dark = max(dark, ystreetWeb(q, len, k, fp, h) * 0.65 * near);
        }
      }
    } else if (!paint && fh.x > 1.0 - oily) {
      let x = select(mid, u - sign(edge) * (droadHalf - 1.3), park) + (fh.y - 0.5) * 0.3;
      let size = vec2f(0.8 + fh.y * 0.4, 1.8 + fh.z * 1.6);
      let q = vec2f(x, t - 2.0 - fract(fh.w * 3.0) * ${fl(TUNE.cell - 4)}) / size;
      if (all(abs(q) < vec2f(0.5))) {
        let blot = fract(fh.z * 9.0) < 0.35;
        let m = ystreetMask(select(5.0, 4.0, blot), q * flip + 0.5, size, F);
        tone *= 1.0 - saturate(m * select(1.6, 0.8, blot)) * ${fl(TUNE.spot)} * near * ends;
      }
    }
  }
  return vec4f(tone, dark * ends, polish, mend);
}
`;
};

/** Edits the road shading after xcrack.js. */
export function wear(code, S) {
  const lay = /  xcrackEnds = [^\n]*\n/;
  const head = 'fn matRoadGround(';
  const gate = 'if (xcrackK > 0.0 && ';
  const put = /    r\.joint = max\(r\.joint, xc\.x[^\n]*\n  \}\n/;
  const mark = 'let isPaint = fam == 19u;';
  if (!code.includes(mark) || !lay.test(code) || !code.includes(head) || !code.includes(gate) || !put.test(code) || !/var a\b/.test(code)) { console.warn('ystreet: unfamiliar road shader'); return code; }
  return code
    .replace(lay, (m) => `${m}  ystreetK = f32((fl >> ${SHIFT}u) & 15u) / ${fl(LEVELS)}; ystreetL = f32((fl >> ${SHIFT + 4}u) & 15u) / ${fl(LEVELS)}; ystreetWide = (fl & ${WIDE}u) != 0u;
  if (ystreetL > 0.0) {
    ystreetEnds = select(xcrackEnds * smoothstep(Q.x - 3.0, Q.x - 1.0, uv.y) * (1.0 - smoothstep(Q.y + 1.0, Q.y + 3.0, uv.y)), 0.0, (fl & 1u) != 0u);
    let room = vec2f(select(1e4, uv.y - Q.x, (fl & 4u) != 0u), select(1e4, Q.y - uv.y, (fl & 8u) != 0u));
    ystreetRoom = select(room, room.yx, flip < 0.0);
  }
`)
    .replace(head, () => help(S) + head)
    .replace(mark, () => `${mark} ystreetPaint = isPaint;`)
    // The low tier and pieces without cracks of their own keep xcrack's.
    .replace(gate, () => `${gate}!(ystreetK > 0.0 && F.hi) && `)
    .replace(put, (m) => `${m}  if (ystreetL > 0.0 && kind == 0u && F.hi && F.det && F.wear && F.c.dist < ${fl(TUNE.far)}) {
    let ys = ystreetAt(F, a.h, ystreetPaint);
    col *= ys.x * (1.0 - ys.y);
    a.n *= 1.0 - ys.z * 0.35 - ys.w * 0.3;
    r.joint = max(r.joint, ys.y * 0.8);
  }
`);
}
