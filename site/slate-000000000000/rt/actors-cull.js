// GPU culling, level choice, pose evaluation and index expansion for actors.
import { BONES, CF, VBITS } from './actors-format.js';

export const VIEWS = 8;          // main + 7 shadow views
export const BUCKETS = 3 + VIEWS - 1; // opaque, cutout, glass, then one per shadow view
export const STEPS = 5;
export const REC = 6 + BONES * 3; // vec4 rows per drawn actor
export const MODEL = 4 + STEPS;   // vec4 rows per model
export const C_G = BUCKETS * 8;
export const G = { drawn: 0, cand: 1, slices: 2, ents: 3, over: 4, idx: 5, close: 6, steps: 8, cast: 16, cut0: 17, cut1: 18, cut2: 19, cut3: 20, short: 21, wantTris: 22 };
export const C_H = C_G + 32;
export const HB = 128, NH = 4;    // histograms: mass 0, mass 1, people casters, vehicle casters
export const C_D = C_H + HB * NH; // demand per model
export const CLOSE = 256;

export const cullWGSL = (L) => /* wgsl */`
const NONE = 0xffffffffu;
const VIEWS = ${VIEWS}u; const NB = ${BUCKETS}u; const CG = ${C_G}u; const CH = ${C_H}u; const HB = ${HB}u; const CD = ${C_D}u;
const REC = ${REC}u; const BONES = ${BONES}u; const CLOSE = ${CLOSE}u;

struct View { p: array<vec4f, 6>, h: vec4f }; // h: near, far, smallest caster
struct U { eye: vec4f, n: vec4u, cap: vec4u, misc: vec4f, views: array<View, ${VIEWS}> };
// n: actors, views, slots, models. cap: drawn, entries, indices, 0. eye.w: dt. misc: view direction.
struct A { a: vec4f, b: vec4f, c: vec4f, m: vec4u };
struct E { base: u32, rec: u32, mat: u32, first: u32, count: u32, out: u32, bucket: u32, grp: u32 };

@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> actors: array<A>;
@group(0) @binding(2) var<storage, read> tab: array<vec4u>;
@group(0) @binding(3) var<storage, read> topo: array<u32>;
@group(0) @binding(4) var<storage, read_write> ctr: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> st: array<vec4u>;
@group(0) @binding(6) var<storage, read_write> dyn: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> ent: array<E>;
@group(0) @binding(8) var<storage, read_write> dst: array<u32>;

const T_SLOT = ${L.slot}u; const T_MODEL = ${L.model}u; const T_GROUP = ${L.group}u; const T_CLIP = ${L.clip}u; const T_VAR = ${L.variant}u; const T_POSE = ${L.pose}u;
const S_CAND = 0u; const S_CLOSE = ${L.actors}u; const S_MEM = ${L.actors + CLOSE}u; const S_FADE = ${2 * L.actors + CLOSE}u; const S_SLICE = ${3 * L.actors + CLOSE}u; const SLICE = 3072u;

fn tf(i: u32) -> vec4f { return bitcast<vec4f>(tab[i]); }
fn inc(i: u32, v: u32) -> u32 { return atomicAdd(&ctr[CG + i], v); }
fn cnt(i: u32) -> u32 { return atomicLoad(&ctr[CG + i]); }
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn hash(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }

fn sees(v: u32, c: vec3f, r: f32) -> bool {
  for (var i = 0u; i < 6u; i++) {
    if (v > 0u && i == 4u) { continue; }
    let p = u.views[v].p[i];
    if (dot(p.xyz, c) + p.w < -r) { return false; }
  }
  return true;
}
fn apply(a: A, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); return vec3f(dot(a.a, q), dot(a.b, q), dot(a.c, q)); }

// Model rows: 0 sphere; 1 kind, shadow group, shadow level, wheels; 2 far, cast, ahead, scale; 3 wheel table, flags, length, 0;
// 4..: per step group, level, far, tris.

@compute @workgroup_size(64) fn clear(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i < ${C_D + L.models}u) { atomicStore(&ctr[i], select(0u, NONE, i >= CD)); }
}

fn hbin(d: f32, span: f32) -> u32 { return min(u32(max(d, 0.0) / span * f32(HB)), HB - 1u); }
fn hist(h: u32, b: u32, v: u32) { atomicAdd(&ctr[CH + h * HB + b], v); }

fn clipOf(slot: vec4u, a: A, i: u32) -> u32 {
  let c = min(a.m.w & 0xffffu, max(slot.z, 1u) - 1u);
  let v = tab[T_VAR + slot.y + c];
  let k = hash(i * 31u + a.m.x + (a.m.y & 0xffffffu)) % max(v.y, 1u);
  let w = tab[T_VAR + v.x + (k >> 2u)];
  return w[k & 3u];
}

@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= u.n.x) { return; }
  let a = actors[i];
  let mem = S_MEM + i;
  if (all(a.a.xyz == vec3f(0.0)) && all(a.b.xyz == vec3f(0.0))) { st[mem] = vec4u(NONE); st[S_FADE + i] = vec4u(NONE); return; }
  let slot = tab[T_SLOT + min(a.m.x, u.n.z - 1u)];
  let mo = T_MODEL + slot.x * ${MODEL}u;
  let sph = tf(mo); let info = tab[mo + 1u]; let rng = tf(mo + 2u); let ex = tab[mo + 3u];
  let person = info.x == 1u;
  let at = vec3f(a.a.w, a.b.w, a.c.w);
  let c = apply(a, sph.xyz);
  let k = length(vec3f(a.a.y, a.b.y, a.c.y));
  let r = sph.w * k;
  var d = distance(at, u.eye.xyz);
  if (person) { d = distance(c, u.eye.xyz); }
  let mine = i == 0u && !person;
  if (d >= rng.x && !mine) { st[mem] = vec4u(NONE); st[S_FADE + i] = vec4u(NONE); return; }
  let flags = a.m.w >> 16u;
  var clip = NONE; var e = d;
  if (person) { clip = clipOf(slot, a, i); if ((tab[T_CLIP + clip * 2u].z & 8u) != 0u) { e = d * 2.0; } }
  // Demand for streamed levels: distance in decimetres, later for what lies behind the camera.
  let ahead = mine || sees(0u, c, r + 6.0 + d * 0.2);
  // Anonymous passers-by reach full detail only up close.
  if (!person || (flags & 3u) != 0u || e < 16.0) {
    atomicMin(&ctr[CD + slot.x], select(u32(select(e * 1.5 + select(30.0, 10.0, person), e, ahead) * 10.0) + 1u, 0u, mine));
  }

  var mask = 0u;
  if (mine || sees(0u, c, r)) { mask = 1u; }
  if (d < rng.y || mine) {
    if (!person || mask != 0u || d < 30.0 || (flags & 3u) != 0u) {
      let depth = dot(c - u.eye.xyz, u.misc.xyz);
      for (var v = 1u; v < u.n.y; v++) {
        let h = u.views[v].h;
        // A cascade needs casters whose shadow can reach the slice it serves.
        if (r * 2.0 < h.z || depth - r - 8.0 > h.y || depth + r + 8.0 < h.x) { continue; }
        if (sees(v, c, r + 1.0)) { mask |= 1u << v; }
      }
    }
  }
  if (mask == 0u) { st[mem] = vec4u(NONE); st[S_FADE + i] = vec4u(NONE); return; }
  let n = inc(${G.cand}u, 1u);
  st[S_CAND + n] = vec4u(i, mask, bitcast<u32>(d), clip);
  if (person) {
    if ((mask & 1u) != 0u) {
      let single = (flags & 3u) != 0u;
      if (e <= 23.0 && (single || e <= 13.8)) {
        let q = inc(${G.close}u, 1u);
        if (q < CLOSE) { st[S_CLOSE + q] = vec4u(n, bitcast<u32>(e + select(100.0, 0.0, single)), 0u, 0u); }
      }
      if (d <= 40.0) { hist(0u, hbin(d, 40.0), 1u); }
      if (d <= 80.0) { hist(1u, hbin(d, 80.0), 1u); }
    }
    if (mask > 1u && d >= 15.0) { hist(2u, hbin(d, 70.0), 1u); }
  } else if (mask > 1u && !mine) {
    hist(3u, hbin(d / bitcast<f32>(ex.z), 40.0), tab[T_GROUP + info.y * 4u + 3u][info.z]);
  }
}

fn cutoff(h: u32, cap: u32, span: f32) -> f32 {
  var s = 0u;
  for (var b = 0u; b < HB; b++) {
    s += atomicLoad(&ctr[CH + h * HB + b]);
    if (s > cap) { return f32(b) / f32(HB) * span; }
  }
  return 1e9;
}
fn resident(mo: u32, s: u32) -> bool { let l = tab[mo + 4u + s]; return l.x != NONE && tab[T_GROUP + l.x * 4u + 2u].w != 0u; }

var<workgroup> order: array<u32, ${CLOSE}>;

// Shares out the few full bodies nearest first, as the game's Close does.
@compute @workgroup_size(${CLOSE}) fn rank(@builtin(local_invocation_index) t: u32) {
  let n = min(cnt(${G.close}u), CLOSE);
  if (t < n) {
    let me = bitcast<f32>(st[S_CLOSE + t].y);
    var r = 0u;
    for (var j = 0u; j < n; j++) { let o = bitcast<f32>(st[S_CLOSE + j].y); if (o < me || (o == me && j < t)) { r++; } }
    order[r] = t;
  }
  workgroupBarrier();
  if (t != 0u) { return; }
  atomicStore(&ctr[CG + ${G.cut0}u], bitcast<u32>(cutoff(0u, 100u, 40.0)));
  atomicStore(&ctr[CG + ${G.cut1}u], bitcast<u32>(cutoff(1u, 260u, 80.0)));
  atomicStore(&ctr[CG + ${G.cut2}u], bitcast<u32>(cutoff(2u, 160u, 70.0)));
  atomicStore(&ctr[CG + ${G.cut3}u], bitcast<u32>(cutoff(3u, 60000u, 40.0)));
  var used = vec2u(0u); var promoted = 0u;
  for (var r = 0u; r < n; r++) {
    let q = st[S_CLOSE + order[r]];
    var e = bitcast<f32>(q.y); let anon = e >= 100.0; if (anon) { e -= 100.0; }
    let i = st[S_CAND + q.x].x; let a = actors[i];
    let was = st[S_MEM + i].x;
    let held = was < 2u;
    if (anon && (promoted >= 6u || e > 12.0 * select(1.0, 1.15, held))) { continue; }
    let mo = T_MODEL + tab[T_SLOT + min(a.m.x, u.n.z - 1u)].x * ${MODEL}u;
    for (var s = 0u; s < 2u; s++) {
      let l = tab[mo + 4u + s];
      if (l.x == NONE || e > bitcast<f32>(l.z) * select(1.0, 1.15, was <= s) || used[s] >= select(16u, 8u, s == 0u)) { continue; }
      used[s]++; if (anon) { promoted++; }
      var pick = NONE;
      if (resident(mo, s)) { pick = s; } else if (s == 0u && resident(mo, 1u)) { pick = 1u; }
      st[S_CAND + q.x].y |= (pick + 1u) << 16u;
      if (pick != s) { inc(${G.short}u, 1u); }
      inc(${G.wantTris}u, l.w);
      break;
    }
  }
}

fn emit(rec: u32, grp: u32, lvl: u32, mask: u32, held: bool) {
  let g = T_GROUP + grp * 4u;
  let base = tab[g + 2u]; let span = tab[${L.level}u + base.z + lvl]; let rigid = tab[g + 1u].w;
  for (var k = 0u; k < span.y; k++) {
    let c = base.y + (span.x + k) * 8u;
    if ((topo[c + 7u] & ${CF.held}u) != 0u && !held) { continue; }
    let cw = topo[c + 6u]; let count = cw & 0xfffffffu;
    for (var v = 0u; v < u.n.y; v++) {
      if ((mask & (1u << v)) == 0u) { continue; }
      let i = inc(${G.ents}u, 1u);
      if (i >= u.cap.y) { inc(${G.over}u, 1u); return; }
      let b = select(2u + v, cw >> 28u, v == 0u);
      let out = atomicAdd(&ctr[b * 8u + 6u], count);
      ent[i] = E(base.x + topo[c + 5u] * select(8u, 6u, rigid != 0u), rec, tab[g].w, base.y * 2u + topo[c + 4u], count, out, b, grp | (rigid << 31u));
      let ns = (count + SLICE - 1u) / SLICE; let at = inc(${G.slices}u, ns);
      for (var q = 0u; q < ns && at + q < ${L.slices}u; q++) { st[S_SLICE + at + q] = vec4u(i, q * SLICE, 0u, 0u); }
    }
  }
}

@compute @workgroup_size(64) fn choose(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= cnt(${G.cand}u)) { return; }
  let q = st[S_CAND + g.x];
  let i = q.x; let a = actors[i]; let d = bitcast<f32>(q.z);
  var mask = q.y & 0xffffu; let full = q.y >> 16u;
  let slot = tab[T_SLOT + min(a.m.x, u.n.z - 1u)];
  let mo = T_MODEL + slot.x * ${MODEL}u;
  let info = tab[mo + 1u]; let ex = tab[mo + 3u];
  let person = info.x == 1u;
  let mine = i == 0u && !person;
  var s = 4u;
  if (person) {
    if (full != 0u) { s = full - 1u; }
    else if (d <= 40.0 && d < bitcast<f32>(cnt(${G.cut0}u))) { s = 2u; }
    else if (d <= 80.0 && d < bitcast<f32>(cnt(${G.cut1}u))) { s = 3u; }
    if (d >= 15.0 && d >= bitcast<f32>(cnt(${G.cut2}u))) { mask &= 1u; }
  } else {
    var want = 2u;
    if (mine || d < tf(mo + 4u).z) { want = 0u; } else if (d < tf(mo + 5u).z) { want = 1u; }
    if (want == 2u || d / bitcast<f32>(ex.z) >= bitcast<f32>(cnt(${G.cut3}u))) { if (!mine) { mask &= 1u; } }
    s = want;
    while (s < 2u && !resident(mo, s)) { s++; }
    if ((mask & 1u) != 0u) { inc(${G.wantTris}u, tab[mo + 4u + want].w); if (s != want) { inc(${G.short}u, 1u); } }
  }
  st[S_MEM + i] = vec4u(s, 0u, 0u, 0u);
  if (mask == 0u) { return; }
  let rec = inc(${G.drawn}u, 1u);
  if (rec >= u.cap.x) { inc(${G.over}u, 1u); return; }
  let l = tab[mo + 4u + s];
  let o = rec * REC;
  var x = a.a; var y = a.b; var z = a.c;
  var flags = a.m.w >> 16u;
  var row = 0.0; var bits = 0u; var fade = vec4f(d, 0.0, 0.0, 0.0);
  let ph = bitcast<f32>(a.m.z);
  if (person) {
    let c0 = tab[T_CLIP + q.w * 2u]; let c1 = tf(T_CLIP + q.w * 2u + 1u);
    let p = select(clamp(ph, 0.0, 1.0), fract(ph), (c0.z & 1u) != 0u);
    row = f32(c0.x) + min(p * f32(c0.y), f32(c0.y) - 0.001);
    // A change of clip fades out of the pose last shown.
    let was = st[S_FADE + i];
    var src = bitcast<f32>(was.z); var left = bitcast<f32>(was.w);
    if (was.x == NONE || d > 45.0) { src = row; left = 0.0; }
    else if (was.x != q.w) { if (left < 0.5) { src = bitcast<f32>(was.y); } left = 1.0; }
    else { left = max(left - u.eye.w * 4.0, 0.0); }
    st[S_FADE + i] = vec4u(q.w, bitcast<u32>(row), bitcast<u32>(src), bitcast<u32>(left));
    fade = vec4f(d, src, left * left * (3.0 - 2.0 * left), 0.0);
    if (d > 45.0) { row = round(row); }
    let k = length(vec3f(x.y, y.y, z.y));
    if ((c0.z & 2u) != 0u) { x = vec4f(x.xyz / k, x.w); y = vec4f(y.xyz / k, y.w); z = vec4f(z.xyz / k, z.w); }
    else { let up = vec3f(x.y, y.y, z.y) / k * c1.x * (1.0 - k); x.w += up.x; y.w += up.y; z.w += up.z; }
    bits = 1u | select(0u, 2u, (c0.z & 4u) != 0u);
    flags = 0u;
  } else {
    row = select(-ph * 6.2831853, 0.0, slot.w != 0u);
    if ((ex.y & 1u) != 0u) { flags &= ~4u; }
  }
  let t = unpack4x8unorm(a.m.y);
  dyn[o] = x; dyn[o + 1u] = y; dyn[o + 2u] = z;
  dyn[o + 3u] = vec4f(lin(t.rgb), t.a);
  dyn[o + 4u] = vec4f(f32(flags), f32(bits | (s << 8u)), f32(slot.x), row);
  dyn[o + 5u] = fade;
  if ((mask & 1u) != 0u) { if (person && s >= 2u) { inc(${G.wantTris}u, l.w); } emit(rec, l.x, l.y, 1u, (bits & 2u) != 0u); inc(${G.steps}u + select(0u, 3u, person) + s, 1u); }
  if (mask > 1u) { emit(rec, info.y, info.z, mask & ~1u, false); inc(${G.cast}u, 1u); }
}

fn qmat(q: vec4f, t: vec3f) -> mat3x4f {
  let x2 = q.x + q.x; let y2 = q.y + q.y; let z2 = q.z + q.z;
  let xx = q.x * x2; let xy = q.x * y2; let xz = q.x * z2; let yy = q.y * y2; let yz = q.y * z2; let zz = q.z * z2;
  let wx = q.w * x2; let wy = q.w * y2; let wz = q.w * z2;
  return mat3x4f(vec4f(1.0 - yy - zz, xy - wz, xz + wy, t.x), vec4f(xy + wz, 1.0 - xx - zz, yz - wx, t.y), vec4f(xz - wy, yz + wx, 1.0 - xx - yy, t.z));
}
fn cat(r: vec4f, m: mat3x4f) -> vec4f { return r.x * m[0] + r.y * m[1] + r.z * m[2] + vec4f(0.0, 0.0, 0.0, r.w); }

struct B { q: vec4f, t: vec3f };
fn blend(a: B, b: B, k: f32) -> B { return B(normalize(mix(a.q, select(b.q, -b.q, dot(a.q, b.q) < 0.0), k)), mix(a.t, b.t, k)); }
fn bone(row: f32, b: u32) -> B {
  let f = u32(row); let p = T_POSE + (f * BONES + b) * 2u; let n = p + BONES * 2u;
  return blend(B(tf(p), tf(p + 1u).xyz), B(tf(n), tf(n + 1u).xyz), row - f32(f));
}

@compute @workgroup_size(32) fn pose(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) b: u32) {
  if (w.x >= min(cnt(${G.drawn}u), u.cap.x) || b >= BONES) { return; }
  let o = w.x * REC;
  let h = vec4u(vec3u(dyn[o + 4u].xyz), 0u);
  let row = dyn[o + 4u].w;
  var m = mat3x4f(vec4f(1.0, 0.0, 0.0, 0.0), vec4f(0.0, 1.0, 0.0, 0.0), vec4f(0.0, 0.0, 1.0, 0.0));
  if ((h.y & 1u) != 0u) {
    var now = bone(row, b);
    let fd = dyn[o + 5u];
    if (fd.z > 0.0) { now = blend(now, bone(fd.y, b), fd.z); }
    m = qmat(now.q, now.t);
  } else if (b > 0u) {
    let mo = T_MODEL + h.z * ${MODEL}u;
    if (b > tab[mo + 1u].w) { return; }
    let c = tf(tab[mo + 3u].x + b - 1u).xyz;
    let cs = cos(row); let sn = sin(row);
    m = mat3x4f(vec4f(1.0, 0.0, 0.0, 0.0), vec4f(0.0, cs, -sn, c.y - (cs * c.y - sn * c.z)), vec4f(0.0, sn, cs, c.z - (sn * c.y + cs * c.z)));
  }
  let r = o + 6u + b * 3u;
  dyn[r] = cat(dyn[o], m); dyn[r + 1u] = cat(dyn[o + 1u], m); dyn[r + 2u] = cat(dyn[o + 2u], m);
}

@compute @workgroup_size(1) fn finish() {
  var at = 0u;
  for (var b = 0u; b < NB; b++) {
    let o = b * 8u; var n = atomicLoad(&ctr[o + 6u]);
    inc(${G.idx}u, n);
    if (at + n > u.cap.z) { n = 0u; inc(${G.over}u, 1u); }
    atomicStore(&ctr[o], n); atomicStore(&ctr[o + 1u], 1u); atomicStore(&ctr[o + 2u], at);
    at += n;
  }
}

// One workgroup per slice of an entry's indices.
@compute @workgroup_size(64) fn fill(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) lane: u32, @builtin(num_workgroups) nw: vec3u) {
  let total = min(cnt(${G.slices}u), ${L.slices}u);
  for (var i = w.x; i < total; i += nw.x) {
    let sl = st[S_SLICE + i]; let e = ent[sl.x];
    if (atomicLoad(&ctr[e.bucket * 8u]) == 0u) { continue; }
    let o = e.out + atomicLoad(&ctr[e.bucket * 8u + 2u]); let tag = sl.x << ${VBITS}u;
    let end = min(sl.y + SLICE, e.count);
    for (var t = sl.y + lane; t < end; t += 64u) { let q = e.first + t; dst[o + t] = tag | ((topo[q >> 1u] >> ((q & 1u) * 16u)) & 0xffffu); }
  }
}
`;
