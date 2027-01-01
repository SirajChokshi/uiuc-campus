// r-dayroad look "strips": whole stretches of real road, cut from drone orthophotos, chained along every lane.
import { fl } from '../shade-gpu.js';
import { chain } from './r-dayroad-look-plan.js';
import { detail } from './r-dayroad-look-detail.js';

export const switches = ['grain', 'relief'];

export async function look(K) {
  let lib;
  try { lib = await K.json('strips.json'); } catch (e) { console.warn('r-dayroad: no strips', e?.message ?? e); return null; }
  const list = Array.from({ length: lib.layers }, (_, i) => ({ rgb: `d${i}.webp`, a: `s${i}.webp` }));
  const [T, D] = await Promise.all([K.layers({ w: lib.w, h: lib.h, list, label: 'dayroad.strips' }), detail(K)]);
  let lines = null;
  try { lines = await K.json('slines.json'); } catch { lines = null; }
  const P = chain(K.layout, lib, lines);
  const wgsl = /* wgsl */`
const drLSIZE = vec2f(${fl(lib.w)}, ${fl(lib.h)});
const drLLANE = ${fl(lib.lane / lib.h)};
const drLRANGE = ${fl(lib.range * 2)};

struct drLPiece { uv: vec2f, k: vec2f, layer: i32, lim: vec4f };

/** Where point (u across the lane 0..1, v along) falls in piece i. */
fn drLAt(i: u32, u: f32, v: f32, pitch: f32) -> drLPiece {
  let A = drRow(i); let B = drRow(i + 1u);
  let S = drRow(u32(B.x) * 2u); let Q = drRow(u32(B.x) * 2u + 1u);
  let t = A.z + (v - A.x) * A.w;
  let uu = select(u, 1.0 - u, B.z < 0.0);
  var o: drLPiece;
  let y0 = S.y + B.y * drLLANE;
  o.uv = vec2f(S.x + t * Q.x * S.z, y0 + uu * drLLANE);
  o.k = vec2f(S.z * Q.x * A.w, drLLANE / pitch * B.z);
  o.layer = i32(S.w);
  o.lim = vec4f(S.x, y0, S.x + S.z, y0 + drLLANE);
  return o;
}

/** x luminance ratio, y warmth, z polish, w cracks. */
fn drLTap(o: drLPiece, F: drF) -> vec4f {
  let gx = o.k * F.gx.yx * 0.75; let gy = o.k * F.gy.yx * 0.75;
  let pad = min(abs(gx) + abs(gy) + 1.0 / drLSIZE, (o.lim.zw - o.lim.xy) * 0.5);
  let uv = clamp(o.uv, o.lim.xy + pad, o.lim.zw - pad);
  var t: vec4f;
  if (F.hi) { t = textureSampleGrad(drLTex, drSmp, uv, o.layer, gx, gy); }
  else { t = textureSampleLevel(drLTex, drSmp, uv, o.layer, max(log2(F.px * length(o.k * drLSIZE) * 0.7) + 0.5, 0.0)); }
  return vec4f(exp((t.a - 0.5) * drLRANGE), (t.r - 0.5) * 0.5, t.g, t.b);
}

fn drLFind(H: vec4f, g: u32, v: f32) -> u32 {
  let b = u32(clamp((v - H.x) / ${fl(P.BUCKET)}, 0.0, H.y - 1.0));
  var i = u32(drRow(u32(H.z) + g * u32(H.w) + b / 4u)[b % 4u]);
  for (var k = 0; k < 3; k++) { if (v < drRow(i).y || drRow(i + 1u).w > 0.5) { break; } i += 2u; }
  return i;
}


/** Mean tone of each surface. */
fn drLTone(conc: bool) -> vec3f { return select(vec3f(0.1, 0.098, 0.095), vec3f(0.222, 0.21, 0.194), conc); }

const drLSLAB = 4.57;
/** Coverage of a joint of half width w. Far off it widens to about a pixel and fades slowly, so the grid stays readable. */
fn drLJoint(d: vec2f, w: vec2f, px: vec2f) -> vec2f {
  let ww = max(w, px * 0.45); let f = max(px * 1.1, vec2f(0.0008));
  let c = saturate((min(d + f * 0.5, ww) - max(d - f * 0.5, -ww)) / f);
  return c * pow(w / ww, vec2f(0.22)) * (1.0 - smoothstep(vec2f(1.1), vec2f(2.4), px));
}
/** 1 where longitudinal joint j is left out at v. */
fn drLHid(H2: vec4f, j: f32, v: f32) -> f32 {
  let bit = j - ${fl(P.lo)}; let b = floor((v - H2.w) / ${fl(P.step)});
  if (bit < 0.0 || bit > 11.0 || b < 0.0 || b >= H2.z) { return 0.0; }
  let i = u32(b);
  return f32((u32(drRow(u32(H2.y) + i / 4u)[i % 4u]) >> u32(bit)) & 1u);
}

fn drGround(F0: drF) -> drS {
  var F = F0;
  var r = drBase(F);
  let conc = F.kind == 1u;
  // Where one surface runs on into the frame of a street of the other kind, it keeps the frame of its own street.
  var own = true;
  if (F.known > 0.5 && (drRow(${P.headAt + 1}u + F.street * 2u).x < 0.0) != conc) {
    if (F.xin > -4.0 && (drRow(${P.headAt + 1}u + F.xstreet * 2u).x < 0.0) == conc) {
      let E = drB[${K.layout.streetAt}u + F.xstreet * 4u + 1u];
      F.street = F.xstreet; F.q = F.xq; F.lane = F.xlane; F.pitch = F.xpitch; F.seed = F.xseed;
      F.across = F.xacross; F.along = F.xalong; F.left = E.x; F.right = E.y;
      F.span = drB[${K.layout.streetAt}u + F.xstreet * 4u + 3u].zw;
      F.gx = vec2f(dot(F.wx, F.across), dot(F.wx, F.along)); F.gy = vec2f(dot(F.wy, F.across), dot(F.wy, F.along));
      F.xin = 9.0; F.xload = 0.0;
    } else { own = false; }
  }
  r.col = drLTone(conc);
  var t = vec4f(1.0, 0.0, 0.0, 0.0);
  let H = drRow(${P.headAt}u + F.street * 2u); let H2 = drRow(${P.headAt + 1}u + F.street * 2u);
  let n = max(abs(H2.x), 1.0);
  let jx = smoothstep(-3.0, 3.0, F.xin);
  // Lanes carry on through junctions and out to the curb, so no edge shows across the road.
  // Mirrored at the outer lane edges, which keeps the surface continuous.
  let q = (1.0 - abs(fract(F.lane / n * 0.5) * 2.0 - 1.0)) * n;
  let k = min(floor(q), n - 1.0);
  var o: drLPiece; var o2: drLPiece; var mixw = 0.0;
  if (F.known > 0.5 && own) {
    // Beyond the outer lanes the surface soon comes from further along, so the mirror doesn't show.
    let outside = max(-F.lane, F.lane - n) * F.pitch;
    let sl = max(F.span.y - F.span.x, 1.0);
    let v = select(F.q.y, F.span.x + (1.0 - abs(fract((F.q.y - F.span.x + 31.0) / sl * 0.5) * 2.0 - 1.0)) * sl, outside > 0.0);
    let i = drLFind(H, u32(k) + 1u, v);
    let A = drRow(i);
    o = drLAt(i, q - k, v, F.pitch);
    let d = A.y - v;
    if (outside > 0.0 && outside < 1.2) {
      o2 = drLAt(drLFind(H, u32(k) + 1u, F.q.y), q - k, F.q.y, F.pitch);
      mixw = 1.0 - smoothstep(0.0, 1.2, outside + 0.2 * sin(F.q.y * 2.1) * saturate(outside * 3.0));
    } else if (d < ${fl(P.OVER)} && drRow(i + 1u).w < 0.5) {
      o2 = drLAt(i + 2u, q - k, v, F.pitch);
      // A long, wandering blend hides the join.
      let wob = 0.5 * sin(F.q.x * 1.7 + A.y * 1.3) + 0.25 * sin(F.q.x * 4.3 + A.y);
      let x = saturate(1.0 - d / ${fl(P.OVER)});
      mixw = smoothstep(0.0, 1.0, x + wob * 0.6 * x * (1.0 - x));
    }
  } else {
    let si = select(${P.spare[0]}u, ${P.spare[1]}u, conc) * 2u; let S = drRow(si); let Q = drRow(si + 1u);
    let ext = vec2f(S.z, Q.y * drLLANE); let kk = S.z * Q.x;
    o.uv = S.xy + abs(fract(F.q.yx * kk / ext * 0.5) * 2.0 - 1.0) * ext; o.k = vec2f(kk); o.layer = i32(S.w); o.lim = vec4f(S.xy, S.xy + ext);
  }
  t = drLTap(o, F);
  if (mixw > 0.0) { t = mix(t, drLTap(o2, F), mixw); }
  // Broad captured tone and a few cracks.
  var l = clamp(1.0 + (t.x - 1.0) * select(1.1, 0.9, conc), 0.7, 1.3);
  let ck = saturate(t.w * 1.2);
  l *= 1.0 - ck * select(0.4, 0.2, conc);
  let warm = clamp(t.y, -0.1, 0.1) * select(0.3, 0.0, conc);
  // Outside the lanes the polish of the wheel tracks fades.
  let off = saturate(max(-F.lane, F.lane - n) * F.pitch / 1.5) * F.known;
  t.z *= 1.0 - off * 0.7;
  // Wear of the crossing street.
  let xw = drPath(F.xlane, F.xpitch) * F.xload * jx;
  t.z = max(t.z, xw * 0.6);
  // A faint, broad trace of traffic.
  l *= 1.0 + select(0.05, -0.05, conc) * (t.z - 0.3 * F.known);
  // Sawn joints on concrete, carried across the whole width and through junctions.
  var j = 0.0;
  if (conc) {
    let fp = abs(F.gx) + abs(F.gy);
    let g = vec2f(F.lane, F.q.y / drLSLAB); let jj = round(g); let sz = vec2f(F.pitch, drLSLAB);
    let dj = (g - jj) * sz;
    l *= 1.0 + (drHash(floor(g) + F.seed * 0.37).x - 0.5) * 0.03 * (1.0 - smoothstep(0.5, 1.5, fp.y));
    if (min(abs(dj.x) - fp.x * 1.1, abs(dj.y) - fp.y * 1.1) < 0.02) {
      // None within a metre of the curb, nor beside a painted line.
      let uj = F.q.x - dj.x;
      let curb = max(step(1.0, min(uj + F.left, F.right - uj)), smoothstep(-1.0, 0.5, F.xin));
      let keep = curb * (1.0 - drLHid(H2, jj.x, F.q.y));
      // Each joint has its own darkness, drifting along its run.
      let run = 0.82 + 0.18 * sin(F.q.yx * vec2f(0.9, 1.1) + jj * 2.4 + sin(F.q.yx * 0.37 + jj));
      let c = drLJoint(dj, vec2f(0.006, 0.01), fp) * vec2f(keep * 0.9, 1.0) * run;
      j = max(c.x, c.y);
    }
  }
  let D = drDDetail(F0, conc);
  l *= D.k;
  var nrm = D.n;
  let near = 1.0 - smoothstep(14.0, 30.0, F.dist);
  if (near > 0.0 && F.hi && ${K.on('relief')} && !conc) {
    let c0 = textureSampleLevel(drLTex, drSmp, o.uv, o.layer, 1.0).b;
    let cu = textureSampleLevel(drLTex, drSmp, o.uv + vec2f(0.0, 2.0 / drLSIZE.y), o.layer, 1.0).b - c0;
    let cv = textureSampleLevel(drLTex, drSmp, o.uv + vec2f(2.0 / drLSIZE.x, 0.0), o.layer, 1.0).b - c0;
    nrm += vec2f(cu * sign(o.k.y), cv * sign(o.k.x)) * 0.15 * near;
  }
  r.col = r.col * l * vec3f(1.0 + warm * 0.5, 1.0, 1.0 - warm * 0.6);
  r.col = mix(r.col, vec3f(0.03, 0.03, 0.03), j * 0.75);
  r.n = drTilt(F, nrm);
  // Polish lives mostly in albedo; broad gloss would glare toward the sun.
  r.rough = mix(0.88, 0.83, t.z) - t.w * 0.05;
  r.cav = (1.0 - t.w * 0.15) * D.cav * (1.0 - j * 0.3);
  r.ao = (1.0 - t.w * 0.1) * (1.0 - j * 0.3);
  r.rub = t.z;
  r.cut = max(t.w, j * 0.6);
  return r;
}

${D.wgsl}
`;
  return { bindings: [T.bind('drLTex'), ...D.bindings], rows: P.rows, wgsl, paint: true, stats: () => ({ strips: lib.strips.length }) };
}
