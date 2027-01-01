

export const BODIES = 12;
export const HEAD = 17, BODY = 8;

const LOOKUP = (gbuf: boolean) =>   `
struct Body { lo: vec4f, hi: vec4f, a: vec4f, b: vec4f, c: vec4f, e: vec4f, f: vec4f, g: vec4f };
// now: 1/P0, 1/P5, P10, P14 of this view. was: P0, P5, P10, P14 of the kept one.
// k: bodies, 1 when the eye moved, lift of fine detail, 1 when the views coincide.
// pad: 1 when walls cover part of the kept frame, scale into the compressed range, kernel sharpness, most lift.
// fade.x: how far resampling gives way to the plain picture.
// toWas, toNow: between the two views' spaces.
struct R { toWas: mat4x4f, toNow: mat4x4f, toWorld: mat4x4f, now: vec4f, was: vec4f, k: vec4f, pad: vec4f, fade: vec4f, body: array<Body, ${BODIES}> };
@group(0) @binding(7) var<uniform> r: R;
@group(0) @binding(8) var lin: sampler;

const FAR = 8000.0;
fn depthOf(d: f32) -> f32 { return select(r.was.w / (d + r.was.z), FAR, d >= 1.0); }
fn uvOf(v: vec3f) -> vec2f { let w = max(-v.z, 1e-3); return vec2f(v.x * r.was.x, -v.y * r.was.y) / w * 0.5 + 0.5; }
fn rayOf(uv: vec2f) -> vec3f { return vec3f((uv.x * 2.0 - 1.0) / r.was.x, (1.0 - uv.y * 2.0) / r.was.y, -1.0); }
fn texel(uv: vec2f) -> vec2i { let n = vec2f(textureDimensions(z)); return vec2i(clamp(uv * n, vec2f(0.0), n - 1.0)); }
// The cover that keeps the engine from drawing behind walls has depth but no surface.
fn covered(q: vec2i, d: f32) -> bool { ${gbuf ? 'return r.pad.x > 0.5 && d < 1.0 && textureLoad(g0, q, 0).w == 0.0;' : 'return false;'} }
// Depth for the search: cover stands for whatever lies far behind it.
fn zAt(uv: vec2f) -> f32 { let q = texel(uv); let d = textureLoad(z, q, 0); return select(d, 1.0, covered(q, d)); }
fn wasAt(uv: vec2f) -> vec3f { return rayOf(uv) * depthOf(zAt(uv)); }

// Where along the ray from o through dir (kept view's space, z = -1) the kept frame shows a surface.
fn seek(o: vec3f, dir: vec3f, t0: f32) -> vec2f {
  var t = t0;
  var uv = uvOf(o + dir * t);
  for (var i = 0; i < 3; i++) {
    t = clamp(dot(wasAt(uv) - o, dir) / dot(dir, dir), 0.2, FAR);
    uv = uvOf(o + dir * t);
  }
  return uv;
}
// Pixels between where uv lies and where the surface found there belongs on the ray.
fn miss(o: vec3f, dir: vec3f, uv: vec2f, n: vec2f) -> f32 {
  let w = wasAt(uv);
  let t = max(dot(w - o, dir) / dot(dir, dir), 0.2);
  return length((uvOf(o + dir * t) - uvOf(w)) * n);
}
fn behind(o: vec3f, dir: vec3f, inv: f32) -> bool { let p = o + dir / inv; return depthOf(zAt(uvOf(p))) <= -p.z; }
// The same for still scenery. The ray is walked from near to far so that the nearest surface wins. Where it slips
// behind an edge into what the kept frame never saw, the background just beyond that edge stands in.
fn find(o: vec3f, dir: vec3f) -> vec2f {
  let n = vec2f(textureDimensions(z));
  let near = uvOf(o + dir * 2.0); let far = uvOf(o + dir * 400.0);
  let way = (far - near) * n;
  let span = length(way);
  if (span < 2.0) { return seek(o, dir, 40.0); }
  let steps = i32(clamp(ceil(span / 4.0), 2.0, 10.0));
  // Even steps on screen are even steps in 1/t.
  var lo = 1.0; var hi = 1.0; var hit = false;
  for (var i = 0; i <= steps; i++) {
    hi = mix(1.0, 0.0005, f32(i) / f32(steps));
    if (behind(o, dir, hi)) { hit = true; break; }
    lo = hi;
  }
  if (!hit) { return seek(o, dir, 40.0); }
  for (var i = 0; i < 4; i++) {
    let m = 0.5 * (lo + hi);
    if (behind(o, dir, m)) { hi = m; } else { lo = m; }
  }
  let g = seek(o, dir, 1.0 / hi);
  if (miss(o, dir, g, n) < 2.0) { return g; }
  let k = way / span * 2.0 / n;
  let a = uvOf(o + dir / lo) - k; let b = uvOf(o + dir / hi) + k;
  return select(b, a, depthOf(zAt(a)) > depthOf(zAt(b)));
}
// Where the search ends on cover, the scenery the wall has just uncovered is drawn out from the nearest open edge.
// That edge lies back along the ray, toward where the ray crossed the wall. Deep under a wall nothing is looked for.
fn uncover(uv: vec2f, o: vec3f, dir: vec3f) -> vec2f {
  let q = texel(uv);
  let d = textureLoad(z, q, 0);
  if (!covered(q, d)) { return uv; }
  let n = vec2f(textureDimensions(z));
  let t = max((depthOf(d) + o.z) / max(-dir.z, 1e-3), 0.05);
  let way = (uvOf(o + dir * t) - uv) * n;
  let len = length(way);
  if (len < 0.5) { return uv; }
  let k = way / len / n;
  let most = min(len * 1.5 + 8.0, n.y * 0.08);
  let stp = max(most / 8.0, 2.0);
  var lo = 0.0;
  for (var i = 1; i <= 8; i++) {
    var hi = stp * f32(i);
    let e = texel(uv + k * hi);
    if (!covered(e, textureLoad(z, e, 0))) {
      for (var j = 0; j < 3; j++) {
        let m = 0.5 * (lo + hi);
        let g = texel(uv + k * m);
        if (covered(g, textureLoad(z, g, 0))) { lo = m; } else { hi = m; }
      }
      // Mirrored about the edge, clear of the texels the resolve blended with the cover.
      let c = uv + k * (hi * 1.5 + 4.0);
      let g = texel(c);
      return select(c, uv + k * (hi + 1.0), covered(g, textureLoad(z, g, 0)));
    }
    lo = hi;
  }
  return uv;
}
// Resampling happens in a compressed range, so that bright points don't ring.
fn squeeze(c: vec3f) -> vec3f { let x = max(c, vec3f(0.0)) * r.pad.y; return x / (1.0 + max(x.x, max(x.y, x.z))); }
fn expand(c: vec3f) -> vec3f { let x = max(c, vec3f(0.0)); return x / max(1.0 - max(x.x, max(x.y, x.z)), 2e-3) / r.pad.y; }
fn tap(uv: vec2f) -> vec3f { return squeeze(textureSampleLevel(src, lin, uv, 0.0).rgb); }
// A cubic kernel in five taps, then a lift of fine detail held within the neighbourhood.
fn resample(uv: vec2f) -> vec3f {
  let n = vec2f(textureDimensions(src));
  let inv = 1.0 / n;
  let s = uv * n; let t = floor(s - 0.5) + 0.5; let f = s - t;
  let k = r.pad.z; let f2 = f * f; let f3 = f2 * f;
  let w0 = k * (-f + 2.0 * f2 - f3); let w1 = 1.0 + (k - 3.0) * f2 + (2.0 - k) * f3;
  let w2 = k * f + (3.0 - 2.0 * k) * f2 + (k - 2.0) * f3; let w3 = k * (f3 - f2);
  let w12 = w1 + w2;
  let m = (t + w2 / w12) * inv;
  let a = (t - 1.0) * inv; let b = (t + 2.0) * inv;
  let hn = tap(vec2f(m.x, a.y)); let hw = tap(vec2f(a.x, m.y)); let he = tap(vec2f(b.x, m.y)); let hs = tap(vec2f(m.x, b.y));
  let mid = tap(m);
  let r0 = (hn * (w12.x * w0.y) + hw * (w0.x * w12.y) + mid * (w12.x * w12.y) + he * (w3.x * w12.y) + hs * (w12.x * w3.y)) / (w12.x * (w0.y + w12.y + w3.y) + (w0.x + w3.x) * w12.y);
  let around = (hn + hw + he + hs) * 0.25;
  let lo = min(min(hn, hs), min(min(hw, he), mid)); let hi = max(max(hn, hs), max(max(hw, he), mid));
  let span = hi - lo;
  let lift = (r0 - around) * r.k.z;
  let sharp = clamp(r0 + clamp(lift, -span * r.pad.w, span * r.pad.w), lo - span * 0.1, hi + span * 0.1);
  if (r.fade.x > 0.0) { return expand(mix(sharp, tap(uv), r.fade.x)); }
  return expand(sharp);
}
fn rows(a: vec4f, b: vec4f, c: vec4f, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); return vec3f(dot(a, q), dot(b, q), dot(c, q)); }
// Vehicles are marked in the G-buffer, so the ground inside a vehicle's box stays put.
fn mover(uv: vec2f) -> bool { ${gbuf ? 'let f = i32(round(textureLoad(g0, texel(uv), 0).w * 255.0)) - 1; return f == 6 || f == 7;' : 'return true;'} }
fn inside(b: Body, p: vec3f, uv: vec2f) -> bool { let l = rows(b.e, b.f, b.g, p); return all(abs(l) < b.lo.xyz) && mover(uv); }
`;

export function pitsOf(pits: string) {
  const a = pits.indexOf('fn one('), b = pits.indexOf('struct O {');
  if (a < 0 || b < a || !pits.includes('fn within(')) throw new Error('inreuse: clearing shader changed');
  const body = pits.slice(a, b).replace(/\bP\[/g, 'pits[').replace(/\b(one|terrain|ground|within)\(/g, 'pit_$1(');
  return `@group(0) @binding(9) var<storage, read> pits: array<vec4f>;\n${body}`;
}

export function reuseWGSL(seed: string, pits?: string) {
  let s = seed;
  const gbuf = seed.includes('var g0:');
  const swap = (a: string | RegExp, b: string) => { const t = s.replace(a, () => b); if (t === s) throw new Error(`inreuse: seed shader changed near ${a}`); s = t; };
  swap('struct O {', `${LOOKUP(gbuf)}\n${pits ? pitsOf(pits) : ''}\nstruct O {`);
  swap(/let q = vec2i\(p\.xy\);\s*var d = textureLoad\(z, q, 0\);\s*var c = clamp\(textureLoad\(src, q, 0\)\.rgb \* u\.k\.x, vec3f\(0\.0\), vec3f\(6e4\)\);/,   `
  let here = p.xy * u.k.yz;
  var uv = here;
  var q = vec2i(p.xy);
  var d = 1.0;
  var col = vec3f(0.0);
  if (r.k.w > 0.5) {
    d = textureLoad(z, q, 0);
    col = textureLoad(src, q, 0).rgb;
  } else {
    let ray = vec3f((here.x * 2.0 - 1.0) * r.now.x, (1.0 - here.y * 2.0) * r.now.y, -1.0);
    let o = r.toWas[3].xyz;
    let dir = (r.toWas * vec4f(ray, 0.0)).xyz;
    let moved = r.k.y > 0.5;
    if (moved) { uv = uncover(find(o, dir), o, dir); } else { uv = uvOf(dir); }
    var hit = -1.0;
    let n = i32(r.k.x);
    if (n > 0) {
      var best = select(FAR, -(r.toNow * vec4f(wasAt(uv), 1.0)).z, zAt(uv) < 1.0);
      for (var i = 0; i < n; i++) {
        let box = r.body[i].hi;
        if (any(here < box.xy) || any(here > box.zw)) { continue; }
        let b = r.body[i];
        let bo = vec3f(b.a.w, b.b.w, b.c.w);
        let bd = vec3f(dot(b.a.xyz, ray), dot(b.b.xyz, ray), dot(b.c.xyz, ray));
        let bu = seek(bo, bd, b.lo.w);
        let bz = zAt(bu);
        if (bz < 1.0) {
          let sp = rayOf(bu) * depthOf(bz);
          if (inside(b, sp, bu)) {
            let t = dot(sp - bo, bd) / dot(bd, bd);
            if (t > 0.0 && t < best + 0.5) { best = t; hit = t; uv = bu; }
          }
        }
      }
      // What a vehicle has uncovered is filled from beside it.
      if (hit < 0.0) {
        for (var i = 0; i < n; i++) {
          let box = r.body[i].hi;
          if (any(here < box.xy) || any(here > box.zw)) { continue; }
          let b = r.body[i];
          if (!inside(b, wasAt(uv), uv)) { continue; }
          let bo = vec3f(b.a.w, b.b.w, b.c.w);
          let bd = vec3f(dot(b.a.xyz, ray), dot(b.b.xyz, ray), dot(b.c.xyz, ray));
          let away = uv - uvOf(bo + bd * b.lo.w);
          let len = length(away);
          if (len < 1e-5) { break; }
          let stp = away / len * max(len / 3.0, 1.5 * u.k.y);
          var f = uv;
          for (var j = 0; j < 6; j++) {
            f += stp;
            if (!inside(b, wasAt(f), f)) { uv = f + stp; break; }
          }
          break;
        }
      }
    }
    q = texel(uv);
    d = textureLoad(z, q, 0);
    if (d < 1.0 && (moved || hit > 0.0)) {
      let t = select(-(r.toNow * vec4f(rayOf(uv) * depthOf(d), 1.0)).z, hit, hit > 0.0);
      d = clamp(r.now.w / max(t, 0.05) - r.now.z, 0.0, 0.9999999);
    }
    if (hit < 0.0 && covered(q, textureLoad(z, q, 0))) { col = textureLoad(src, q, 0).rgb; } else { col = resample(uv); }
  }
  var c = clamp(col * u.k.x, vec3f(0.0), vec3f(6e4));`);
  if (pits) swap('// Scenery left inside the building gives way to the room.', `if (d < 1.0) {
    let sz = textureLoad(z, q, 0);
    let sn0 = vec2f(textureDimensions(z));
    let su = (vec2f(q) + 0.5) / sn0;
    let h = u.toWorld * vec4f(su * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), sz, 1.0);
    var fam = -1;
    ${gbuf ? 'let gw = textureLoad(g0, q, 0).w; if (gw > 0.0) { fam = i32(round(gw * 255.0)) - 1; }' : ''}
    if (sz < 1.0 && pit_within(h.xyz / h.w, fam)) { d = 1.0; c = vec3f(0.0); }
  }
  // Scenery left inside the building gives way to the room.`);
  swap('let h = u.toWorld * vec4f(p.xy * u.k.yz * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);', 'let h = r.toWorld * vec4f(here * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);');
  swap('p.xy * u.k.yz * sn', 'uv * sn');
  return s;
}
