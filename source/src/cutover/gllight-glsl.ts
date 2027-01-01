

const f = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(x));

export const U = { key: 0, keyDir: 1, sky: 2, ground: 3, fog: 4, fogSun: 5, air: 6, wet: 7, occ: 8, night: 9, grid: 10, sunDir: 11, horizon: 12, zenith: 13, tune: 14, moving: 15 } as const;
export const MOVING = 8;

export interface Ranges { materials: number; plain: number; styles: number[]; panes: number[]; rooms: number[] }

export interface Layout { stride: number; state: number; lamps: number; night: number }

export function library(o: { perRow: number; room: number; cheap: boolean; ranges: Ranges; at: Layout }) {
  const R = o.ranges;
  const code =  `
vec3 gOutI, gOutR, gOutS;
float gShare;
vec3 gP, gN, gG, gV, gAlb, gDiff, gF0, gD, gS, gE, gKey;
// From glshade: wrap, sky gain, specular gain, 1 when given.
vec4 gMore = vec4(0.0, 1.0, 1.0, 0.0);
float gOwn = 0.0;
float gRough, gMetal, gAo, gGlass, gLeaf, gSoft, gGloss, gDist, gNv, gSun, gKeep, gPave, gWater;

vec4 gAt(sampler2D t, int i) { return texelFetch(t, ivec2(i % ${o.at.stride}, i / ${o.at.stride}), 0); }
vec4 gU(sampler2D t, int i) { return gAt(t, ${o.at.state} + i); }
float gSat(float x) { return clamp(x, 0.0, 1.0); }
float gLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float gSq(float x) { return x * x; }
vec3 gHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
vec4 gRow(sampler2D t, int e, int k) { return gAt(t, ${o.at.night} + e * 4 + k); }
float gUnder(float d, float s) { return smoothstep(d - 0.015, d + 0.015, s * 1.03 - 0.015); }

// Light arriving along L, added to gD and gS.
void gAdd(vec3 E, vec3 L, float streak) {
  float nl = dot(gN, L);
  float d = gSat(nl);
  if (gLeaf > 0.0) {
    float back = gSat(-dot(gV, L));
    float wrapd = gSat((nl + 0.6) / 1.6);
    d = mix(d, wrapd * 0.9 + 0.25 + 0.6 * back * back * back, gLeaf);
  }
  if (d <= 0.0) return;
  gD += E * d;
  if (streak < 0.0 || gLeaf > 0.5) return;
  vec3 H = normalize(L + gV);
  float nh = gSat(dot(gN, H));
  float a = gRough * gRough, a2 = a * a;
  float den = nh * nh * (a2 - 1.0) + 1.0;
  if (streak > 0.0) {
    // Wet paving stretches highlights toward the eye.
    vec3 T = normalize(vec3(gV.x, 0.0, gV.z) + vec3(1e-4, 0.0, 0.0));
    vec3 B = vec3(-T.z, 0.0, T.x);
    float at = mix(a, 0.55, streak * 0.8), ab = mix(a, 0.05, streak * 0.7);
    float q = gSq(dot(H, T) / at) + gSq(dot(H, B) / ab) + nh * nh;
    float fr0 = 1.0 - gSat(dot(gV, H)); fr0 = fr0 * fr0 * fr0 * fr0 * fr0;
    gS += E * (gF0 + (1.0 - gF0) * fr0) * min(d / (3.14159 * at * ab * q * q) * 0.25 / max(d * gNv + 0.1, 0.2), 24.0);
    return;
  }
  float fr = 1.0 - gSat(dot(gV, H)); float f2 = fr * fr; fr = f2 * f2 * fr;
  float vis = 0.5 / max(d * (gNv * (1.0 - a) + a) + gNv * (d * (1.0 - a) + a), 1e-3);
  gS += E * (gF0 + (1.0 - gF0) * fr) * min(a2 / (3.14159 * den * den) * vis * d, 16.0);
}

// Soft light pooled from one side of an opening. Mean near 1.
float gSoftLight(vec2 u, vec3 r, float aspect) {
  float sx = r.x > 0.5 ? mix(0.7, 1.15, r.x * 2.0 - 1.0) : mix(-0.15, 0.3, r.x * 2.0);
  float sy = fract(r.z * 9.7) > 0.7 ? mix(0.05, 0.4, fract(r.y * 7.7)) : mix(0.55, 1.1, r.y);
  float n = gSat(1.0 - length(vec2((u.x - sx) * aspect, u.y - sy)) / mix(1.05, 1.6, r.z));
  return mix(0.08, 1.0, n * (n * 0.6 + 0.4)) * 2.4;
}

// A plain room behind glass: walls, a ceiling with fittings, a floor and furniture. Mean near 1.
float gRoom(vec2 at, vec2 hs, vec2 sl, vec3 r, float aa, float deep) {
  float hw = max(hs.x + 0.8, 1.6), lo = -hs.y - 0.8, hi = hs.y + 0.4;
  vec2 s = vec2(abs(sl.x) < 1e-3 ? 1e-3 : sl.x, abs(sl.y) < 1e-3 ? 1e-3 : sl.y);
  float tx = ((s.x > 0.0 ? hw : -hw) - at.x) / s.x, ty = ((s.y > 0.0 ? hi : lo) - at.y) / s.y;
  float t = max(min(min(tx, ty), deep), 0.0);
  vec2 p = at + sl * t;
  float up = gSat((p.y - lo) / (hi - lo));
  float c = (tx < deep ? 0.8 : 1.15) * mix(0.6, 1.3, up);
  c *= mix(0.55, 1.0, smoothstep(0.45, 0.45 + aa, abs(fract((p.x + t) / 3.1 + r.y) - 0.5) * 3.1 - (up > 0.75 ? 9.0 : 0.0)));
  if (ty < min(tx, deep)) {
    vec2 g = abs(fract(vec2(p.x, t) / 2.2) - 0.5) * 2.2;
    c = s.y > 0.0 ? mix(0.8, 3.0, gSat((0.35 - max(g.x * 0.7, g.y * 1.6)) / (aa * 3.0) + 0.5)) : 0.45;
  }
  vec2 m = at + sl * (deep * 0.45);
  float desk = gSat((lo + 0.95 - m.y) / aa + 0.5) * step(0.25, fract(m.x / 2.6 + r.z)) * step(deep * 0.45, t);
  return mix(c, 0.4, desk);
}

// Emission of table entry e. Returns the share of the daytime surface that gives way.
float gNight(sampler2D tab, sampler2D st, int e, vec2 uv, vec3 texel, vec3 mask, vec3 carried, float px) {
  vec4 C = gRow(tab, e, 2);
  int kind = int(C.x + 0.5);
  vec4 A = gRow(tab, e, 0);
  vec4 N = gU(st, ${U.night});
  float dusk = N.x;
  if (kind == 1) {
    int bits = int(C.y + 0.5), src = bits & 7;
    vec3 v = vec3(1.0);
    if (src == 1) v = gAlb; else if (src == 2) v = texel; else if (src == 3) v = mask; else if (src == 5) v = carried;
    // Far shells store the square root of their glow, which the sRGB decode has nearly undone.
    else if (src == 4) v = vec3(mix(mask.b, mask.r, gSat((N.y - 0.45) / 0.55)));
    if ((bits & 8) != 0) {
      vec4 bk = gRow(tab, e, 1);
      float span = 0.03 + (max(bk.x, max(bk.y, bk.z)) + min(bk.x, min(bk.y, bk.z))) * 0.12;
      v *= mix(bk.w, 1.0, smoothstep(span * 0.4, span * 1.5 + 0.04, length(v - bk.xyz)));
    }
    vec3 c = A.rgb * v;
    if ((bits & 32) != 0) {
      float t = N.w + float(e % 97) * 1.37;
      c *= mix(1.0, mix(0.35, 1.0, step(0.35, fract(sin(floor(t * 13.0)) * 4375.85))), smoothstep(0.97, 0.99, sin(t * 0.45)));
    }
    if ((bits & 64) != 0) {
      vec3 q = floor(gP / vec3(5.0, 3.4, 5.0)); vec3 r = gHash(q.xz + q.y * 13.1);
      c *= mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.8, 0.58), r.y) * mix(0.06, mix(0.6, 1.2, r.z), gUnder(r.x, 0.45 * N.y));
    }
    float top = max(c.r, max(c.g, c.b));
    if (A.w > 0.0 && top > A.w) { float o = top / A.w - 1.0; c *= A.w * (1.0 + o / (1.0 + o)) / top; }
    gE = max(c, carried * (1.0 - smoothstep(0.0, 0.3, dusk)));
    return (bits & 16) != 0 ? 1.0 : 0.0;
  }
  float clear = gGlass;
  if (clear <= 0.01) return 0.0;
  vec4 B = gRow(tab, e, 1);
  vec3 T = normalize(vec3(gG.z, 0.0, -gG.x) + vec3(1e-5, 0.0, 0.0));
  float cosv = abs(dot(gV, gG));
  vec2 sl = vec2(-dot(gV, T), -gV.y) / max(cosv, 0.25);
  px /= sqrt(max(cosv, 0.1));
  vec3 col, mean, r;
  vec2 c, hs;
  float shows = 1.0, far = 0.0, coat = 1.0;
  if (kind == 2 || kind == 5) {
    if (uv == vec2(0.0)) uv = vec2(dot(gP, T), gP.y);
    vec4 D = gRow(tab, e, 3);
    int fl = int(C.z + 0.5);
    bool cont = (fl & 1) != 0;
    vec2 id = floor(uv / A.xy);
    hs = A.zw;
    c = uv - id * A.xy - B.xy;
    if (!cont) c.x = uv.x - (floor(uv.x / D.x)) * D.x - B.x;
    if (kind == 5) {
      float x = (fract((uv.x + sl.x * 5.0) / 7.2) - 0.5) * 7.2;
      float v = C.y > 3.5 ? 0.0 : C.y > 2.5 ? 0.04 : (0.045 + 0.06 / (x * x * 0.6 + 1.0)) * (C.y > 1.5 ? 0.4 : 1.0);
      gE += vec3(1.0, 0.9, 0.76) * v * smoothstep(0.15, 0.6, dusk) * clear;
      return clear;
    }
    int k = int(C.y + 0.5);
    float home = k == 1 ? 1.0 : 0.0, shown = k >= 2 ? 0.8 : 0.65;
    float share = gSat(B.w * gU(st, ${U.occ})[k] * (1.0 + 0.1 * home));
    if (share <= 0.0) return clear;
    if ((fl & 4) != 0) coat = 0.65;
    mean = vec3(1.0, 0.72, 0.48) * (share * (shown * 0.72 + 0.04) * smoothstep(0.05, 0.6, dusk) * ${f(o.room)});
    far = smoothstep(0.25, 0.7, px / max(min(hs.x, hs.y) * 2.0, 0.3));
    col = mean; r = vec3(0.5);
    if (far < 1.0) {
      float seed = B.z;
      if ((fl & 2) != 0) {
        // Lone panes share one seed across the city, so tell them apart by where they stand.
        vec2 at = floor((gP.xz - T.xz * uv.x) / 6.0);
        seed += at.x * 7.13 + at.y * 3.71;
        if (B.w < 0.8 && k < 2) id.y += floor((gP.y - uv.y + 0.1371) / 2.4) * 2.0;
      }
      vec2 so = fract(vec2(seed * 0.1371, seed * 0.2913)) * 97.0;
      vec3 b = gHash(so + 11.3), r1 = gHash(id + so), r2 = gHash(id * 1.37 + so.yx + 23.7);
      vec3 z = gHash(vec2(floor((id.x + id.y * home) / (3.0 - home)), id.y) + so + 5.1);
      float draw = k == 1 ? fract(id.x * 0.414 + id.y * 0.732 + b.x + r1.y * 0.2) : r1.y;
      if (fract(r1.z * 17.3 + r2.y * 3.1) < vec4(0.6, 0.5, 0.7, 0.8)[k]) draw = k == 1 ? fract(floor((id.x + id.y) / 2.0) * 0.618 + id.y * 0.414 + b.y + z.x * 0.15) : z.x;
      float on = gUnder(draw, share) * smoothstep(0.05 + r1.z * 0.3, 0.3 + r1.z * 0.3, dusk);
      r = vec3(fract(r2.y * 7.13 + r1.x * 3.1), fract(r2.z * 5.3), fract(r1.z * 6.1 + r2.x));
      vec3 l = mix(vec3(1.0, 0.8, 0.6), vec3(0.9, 0.95, 1.0), gSat(b.z * 1.2 + (r2.x - 0.5) * 0.5));
      if (k == 1) l = z.z > 0.8 ? vec3(0.86, 0.93, 1.0) : mix(vec3(1.0, 0.68, 0.42), vec3(1.0, 0.86, 0.7), min(mix(z.z, r2.x, 0.5) * 1.2, 1.0));
      else if (k == 2 && b.z < 0.5) l = mix(vec3(1.0, 0.68, 0.4), vec3(1.0, 0.9, 0.7), min(mix(z.z, r2.x, 0.3) * 1.3, 1.0));
      l = mix(l, vec3(1.0, 0.68, 0.4), k >= 2 ? 0.35 : 0.6);
      l = max(mix(vec3(gLum(l)), l, 1.3), 0.0);
      shows = step(fract(id.x * 0.7549 + id.y * 0.5698 + b.z + r2.x * 0.35), shown);
      col = l * on * mix(0.15, mix(0.5, 1.2, fract(r1.x * 7.31)), shows) * ${f(o.room)};
    }
  } else {
    col = mean = A.rgb;
    r = gHash(vec2(A.w, 3.7));
    c = uv - B.xy; hs = B.zw;
    if (kind == 4) {
      // One pool of light per bay of a shopfront.
      float bw = C.y, n = max(1.0, floor(hs.x * 2.0 / bw + 0.5)), w = hs.x * 2.0 / n;
      c.x = (fract(clamp((c.x + hs.x) / (hs.x * 2.0), 0.0, 0.999) * n) - 0.5) * w; hs.x = w * 0.5;
    } else far = smoothstep(0.3, 0.8, px / max(min(hs.x, hs.y) * 2.0, 0.3));
  }
  if (far < 1.0 && col.r + col.g + col.b > 0.0) {
    c = clamp(c, -hs, hs);
    vec2 u = c / (hs * 2.0) + 0.5;
    float soft = gSoftLight(u, r, clamp(hs.x / hs.y, 0.8, 1.8));
    float room = 1.0;
    ${o.cheap ? '' : `float reach = kind == 4 ? 80.0 : 40.0;
    float near = (1.0 - smoothstep(reach * 0.7, reach, gDist)) * shows;
    if (near > 0.0) {
      room = gRoom(c, hs, sl, r, px * 1.5, kind == 4 ? 7.0 : 3.5 + 2.0 * r.x);
      float b = fract(r.y * 5.17 + r.z);
      if (kind != 4 && b < 0.4) room = mix(room, 0.9, gSat((u.y - 1.0 + b * 2.2) * hs.y * 2.0 / px));
      room = mix(1.0, room, near);
    }`}
    float edge = min(hs.x - abs(c.x), hs.y - abs(c.y));
    float fall = kind == 4 ? mix(0.8, 1.15, u.y) : mix(1.0, soft, kind == 3 ? 0.3 : 0.75);
    col *= room * fall * mix(0.75, 1.05, smoothstep(0.0, max(px * 2.0, 0.25), edge));
  }
  float g2 = gSq(1.0 - cosv);
  col = mix(col, mean, far) * 0.95 * coat * (1.0 - 0.5 * min(g2 * g2 * 1.3, 1.0)) * clear;
  float v = gLum(col) / 1.1;
  gE += col * inversesqrt(1.0 + v * v);
  return clear;
}

float gLampFall(float d2, float range, float k2) {
  float q = d2 / (range * range), w = gSat(1.0 - q * q), u = max(k2 - d2, 0.0);
  return w * w / max(d2 + u * u / max(2.0 * k2, 0.01), 0.6);
}

// What glass and wet ground mirror: sky above, a dim street below.
vec3 gMirror(sampler2D st, vec3 R, float rough, float wallK) {
  vec4 H = gU(st, ${U.horizon}), Z = gU(st, ${U.zenith}), G = gU(st, ${U.ground});
  float y = R.y;
  vec3 sky = mix(H.rgb, Z.rgb, sqrt(gSat(y)));
  vec4 S = gU(st, ${U.sunDir});
  sky += gU(st, ${U.fogSun}).rgb * pow(gSat(dot(R, S.xyz)), 6.0) * 1.5;
  float edge = 0.04 + rough * 0.6;
  // Buildings across the street stand in front of the low sky.
  float az = atan(R.z, R.x);
  float block = H.w * wallK * (0.55 + 0.3 * sin(az * 7.0 + gP.x * 0.03) + 0.15 * sin(az * 23.0 + gP.z * 0.05));
  vec3 wall = G.rgb * 0.9 + gU(st, ${U.sky}).rgb * 0.12;
  return mix(mix(G.rgb, wall, smoothstep(-0.3, 0.0, y)), sky, smoothstep(block - edge, block + edge, y));
}
`;
  return code;
}

export const entry = (R: Ranges, at: Layout) =>  `
vec4 glEntry(sampler2D tab, float id, float extra, vec2 uv) {
  int i = int(id + 0.5) + 4, x = int(extra + 0.5);
  if (i >= ${R.materials + 4}) return vec4(uv, 0.0, 3.0);
  vec4 M = gAt(tab, ${at.night} + i);
  int how = int(M.y + 0.5), e = int(M.x + 0.5);
  if (how == 1 || how == 4) e = x > 0 && x <= ${R.styles[1]} ? e + x - 1 : ${R.plain};
  else if (how == 2) e = x < ${R.panes[1]} ? e + x : ${R.plain};
  else if (how == 3) e = x < ${R.rooms[1]} ? e + x : ${R.plain};
  if (how == 1) {
    // Painted windows store uv scaled to a quantized cell and centred in it.
    int q = int(M.w + 0.5);
    vec2 cell = max(vec2(q & 255, q >> 8) * 0.1, vec2(0.5));
    uv = uv * vec2(gRow(tab, e, 3).x, gRow(tab, e, 0).y) / cell + vec2(0.0, gRow(tab, e, 2).w);
  }
  return vec4(uv, float(e), M.z);
}`;

export const steps = (grid: number, cell: number, cover: number, per: number, at: number, most: number, base: number) =>  `
vec4 gL(sampler2D t, int i) { return gAt(t, ${base} + i); }
void glPrepare(sampler2D st, sampler2D tab, sampler2D noise, vec3 P, vec3 N, vec3 G, vec3 eye, vec3 alb, vec3 emis, vec3 mat, vec4 win, vec4 given, vec3 texel, vec3 mask, float open) {
  gP = P; gN = normalize(N); gG = normalize(G);
  vec3 v = eye - P; gDist = max(length(v), 1e-3); gV = v / gDist;
  gAlb = max(alb, 0.0); gRough = clamp(mat.x, 0.05, 1.0); gMetal = gSat(mat.y); gAo = gSat(mat.z);
  gE = max(emis, 0.0);
  gD = vec3(0.0); gS = vec3(0.0); gKey = vec3(0.0); gGloss = 0.0; gKeep = 1.0;
  int cls = int(win.w + 0.5), wetc = cls & 3, e = int(win.z + 0.5), hint = int(given.y + 0.5);
  // Hints from shading win; its default of paving on every surface leaves the choice to the material.
  if (hint == 0 || hint == 2) wetc = hint;
  gLeaf = gSat(given.z); gGlass = max(gSat(given.x), float((cls >> 3) & 1)); gSun = given.w;
  if (gMore.w > 0.5) {
    // glshade lights its own glass and leaves frames out of the mask.
    gGlass = gSat(given.x); gOwn = 1.0;
    gE *= 1.0 - gGlass * smoothstep(0.1, 0.8, gU(st, ${U.night}).x) * 0.7;
  } else if (gGlass > 0.0) {
    // Glass mirrors its surroundings whatever stand-in colour the shading gave it.
    gAlb = mix(gAlb, vec3(0.02, 0.025, 0.03), gGlass);
    gRough = mix(gRough, 0.08, gGlass); gMetal *= 1.0 - gGlass;
    gE *= 1.0 - gGlass;
  }
  gWater = wetc == 0 && gGlass < 0.5 && gMore.z > 0.5 && gG.y > 0.95 && gRough < 0.3 ? 1.0 : 0.0;
  float green = smoothstep(0.008, 0.04, gAlb.g - max(gAlb.r, gAlb.b)) * smoothstep(-0.005, 0.01, gAlb.r - gAlb.b);
  gSoft = max(gLeaf, wetc == 2 ? 1.0 : wetc == 3 ? green * step(0.7, gG.y) : 0.0);
  gPave = wetc == 1 ? 1.0 : wetc == 3 ? (1.0 - green) * smoothstep(0.9, 0.98, gG.y) : 0.0;

  vec4 night = gU(st, ${U.night});
  float px = gDist * gU(st, ${U.air}).w;
  if (night.x > 0.001 && e > 0) gKeep = mix(1.0, 0.2, gNight(tab, st, e, win.xy, texel, mask, gE, px) * smoothstep(0.1, 0.8, night.x));
  if (night.x > 0.001) gE *= mix(1.0, night.z, smoothstep(0.0, 0.3, night.x));

  vec4 W = gU(st, ${U.wet});
  if (W.x + W.z > 0.002 && wetc != 0) {
    vec4 n = textureLod(noise, P.xz * 0.045, 0.0);
    float fine = textureLod(noise, (P.xz + P.y * 0.7) * 0.31, 1.0).g;
    float wet = gSat(W.x * open * mix(0.35, 1.0, smoothstep(-0.3, 0.8, gG.y)) * (0.8 + fine * 0.3)) * (1.0 - gGlass);
    float porous = smoothstep(0.35, 0.8, gRough) * (1.0 - gMetal);
    float level = smoothstep(0.93, 0.99, gG.y) * gPave * open;
    float puddle = smoothstep(0.58, 0.86, n.r * 0.5 + n.b * 0.5 + (W.x - 1.0) * 0.3 + (fine - 0.5) * 0.12) * level * smoothstep(0.4, 0.9, W.x) * 0.85;
    float film = wet * level * (0.35 + 0.4 * smoothstep(0.3, 0.75, n.g * 0.3 + n.b * 0.5 + fine * 0.2));
    vec3 c = gAlb * mix(1.0, 0.58, wet * porous) * mix(1.0, 0.8, puddle);
    gAlb = max(mix(vec3(gLum(c)), c, 1.0 + wet * porous * 0.15), 0.0);
    gRough = mix(gRough, min(gRough, mix(mix(0.4, 0.24, fine), 0.7, gSoft)), wet * 0.85);
    float pr = 0.1;
    if (puddle > 0.0 && W.y > 0.0 && gDist < 25.0) {
      vec2 g = P.xz * 2.2; vec3 h = gHash(floor(g));
      float ph = fract(W.w * 1.3 + h.x);
      float rad = length(fract(g) - 0.5 - (h.xy - 0.5) * 0.3);
      pr += (1.0 - smoothstep(0.0, 0.06, abs(rad - ph * 0.4))) * (1.0 - ph) * W.y * (1.0 - smoothstep(8.0, 25.0, gDist)) * 0.3;
    }
    gRough = mix(gRough, pr, puddle);
    gN = normalize(mix(gN, gG, gSat(puddle * 2.0)));
    gGloss = max(film, puddle);
    if (W.z > 0.002) {
      float snow = smoothstep(0.15, 0.6, gSat(W.z * 1.5 - n.r * 0.25 - fine * 0.25) * smoothstep(0.35, 0.75, gG.y) * open);
      gAlb = mix(gAlb, vec3(0.82, 0.85, 0.9) * (0.92 + fine * 0.12), snow);
      gRough = mix(gRough, 0.75, snow); gMetal *= 1.0 - snow; gGloss *= 1.0 - snow; gSoft *= 1.0 - snow;
    }
  }
  // Greenery gives up colour after dark.
  if (night.x > 0.3) {
    float inv = 1.0 / max(gAlb.g, 0.01);
    float k = smoothstep(-0.05, 0.15, (gAlb.g - gAlb.r) * inv) * smoothstep(0.1, 0.35, (gAlb.g - gAlb.b) * inv) * max(gSoft, step(0.7, gG.y) * 0.8) * 0.5 * smoothstep(0.3, 1.0, night.x);
    gAlb = mix(gAlb, vec3(gLum(gAlb)), k);
  }
  gAo = mix(gAo, 0.6 + 0.4 * gAo, gLeaf);
  gDiff = gAlb * (1.0 - gMetal) * 0.31831;
  gF0 = mix(vec3(mix(mix(0.04, 0.015, gSoft), 0.14, gGlass * (1.0 - gOwn))), gAlb, gMetal) * gMore.z;
  gNv = max(gSat(dot(gN, gV)), 1e-3);
}
void glKey(sampler2D st, vec3 E) {
  vec3 L = gU(st, ${U.keyDir}).xyz;
  E *= gSun;
  vec3 d0 = gD, s0 = gS;
  if (gMore.x > 0.5) gD += E; else gAdd(E, L, gGloss > 0.01 ? gGloss : 0.0);
  gS = s0 + (gS - s0) * gU(st, ${U.key}).w * (1.0 - gSoft * 0.8);
  gKey = gD - d0;
}
void glLamps(sampler2D st, sampler2D tab) {
  vec4 Gd = gU(st, ${U.grid});
  float streak = gGloss > 0.01 ? gGloss : (gRough > 0.6 && gMetal < 0.5 ? -1.0 : 0.0);
  vec3 d0 = gD, s0 = gS;
  if (Gd.z > 0.001) {
    ivec2 c = ivec2(floor((gP.xz - Gd.xy) / ${f(cell)}));
    float away = length((gV * gDist).xz);
    if (c.x >= 0 && c.y >= 0 && c.x < ${grid} && c.y < ${grid} && away < ${f(cover)}) {
      vec4 row = gL(tab, c.y * ${grid} + c.x);
      float k = Gd.z * (1.0 - smoothstep(${f(cover * 0.75)}, ${f(cover)}, away));
      for (int i = 0; i < ${per}; i++) {
        if (row[i] < 0.0) break;
        int id = int(row[i]);
        vec4 s = gL(tab, ${at} + id);
        vec3 v = s.xyz - gP; float d2 = dot(v, v);
        if (d2 >= s.w * s.w) continue;
        vec4 o = gL(tab, ${at + most} + id);
        vec3 E = o.rgb * (gLampFall(d2, s.w, o.w) * k);
        if (gLeaf > 0.0) E /= 1.0 + max(E.r, max(E.g, E.b)) / 7.0;
        gAdd(E, v / sqrt(max(d2, 1e-4)), streak);
      }
    }
  }
  int n = int(Gd.w + 0.5);
  for (int i = 0; i < ${MOVING}; i++) {
    if (i >= n) break;
    vec4 s = gU(st, ${U.moving} + i * 3);
    vec3 v = s.xyz - gP; float d2 = dot(v, v);
    if (d2 >= s.w * s.w) continue;
    vec4 o = gU(st, ${U.moving} + i * 3 + 1), b = gU(st, ${U.moving} + i * 3 + 2);
    vec3 L = v / sqrt(max(d2, 1e-4));
    float w = b.w > -0.5 ? smoothstep(b.w, mix(b.w, 1.0, 0.4), -dot(L, b.xyz)) : 1.0;
    gAdd(o.rgb * (gLampFall(d2, s.w, o.w) * w), L, streak);
  }
  // Strong lamp light on the ground rolls off.
  vec3 d = gD - d0;
  float top = max(d.r, max(d.g, d.b)), knee = gU(st, ${U.tune}).z;
  if (top > knee) d *= (knee + (top - knee) / (1.0 + (top - knee) / knee)) / top;
  gD = d0 + d * mix(1.0, 0.7, gSoft * (1.0 - gLeaf));
  gS = s0 + min(gS - s0, vec3(12.0));
}
vec4 glFinish(sampler2D st, vec3 irr, vec3 rad, float hasEnv) {
  vec4 Tn = gU(st, ${U.tune}), Sk = gU(st, ${U.sky});
  vec3 G = gU(st, ${U.ground}).rgb;
  vec3 amb = hasEnv > 0.5 ? irr * 0.31831 : mix(G, Sk.rgb * 1.3, gN.y * 0.5 + 0.5);
  amb *= Tn.x;
  // Light bounced off sunlit ground reaches walls and undersides.
  vec4 K = gU(st, ${U.key});
  amb += K.rgb * vec3(0.16, 0.14, 0.12) * 0.31831 * gSat(0.6 - gN.y * 0.6) * Tn.y;
  // Crowns gather light from all around.
  amb = gMore.x > 0.5 ? amb * gMore.y : mix(amb, max(amb, Sk.rgb) * 1.7, gLeaf) * gMore.y;

  vec3 R = reflect(-gV, gN);
  float fr = 1.0 - gNv; float f5 = fr * fr * fr * fr * fr;
  vec3 F = (gF0 + (max(vec3(1.0 - gRough), gF0) - gF0) * f5) * mix(gMore.z, 1.0, gGloss);
  vec3 env = hasEnv > 0.5 ? rad : gMirror(st, R, gRough, 0.4);
  float mirror = max(max(gGlass * (1.0 - gOwn), gGloss), gWater);
  if (mirror > 0.0) env = mix(env, gMirror(st, R, gRough, mix(0.4, 1.0, gGlass)) * mix(Sk.w, 1.0, gGlass), mirror);
  gOutI = amb * 3.14159 * gAo * gDiff * gKeep;
  gOutR = env * F * mix(gAo, 1.0, gGlass * (1.0 - gOwn)) * mix(1.0, 0.3, gSoft) * mix(0.6, 1.0, max(mirror, gMetal)) * gKeep;
  gOutS = gS * gKeep * mix(gMore.z, 1.0, gGloss);
  vec3 d = gD * gDiff * gKeep;
  gKey *= gDiff * gKeep;
  float total = gLum(d + gOutI + gOutR + gOutS + gE) + 1e-4;
  gShare = gLum(gKey) / total;
  return vec4(d, mix(gShare, gGloss, Tn.w));
}`;

export const LIGHT =  `
vec4 glLight(sampler2D st, sampler2D tab, sampler2D noise, sampler2D lamps, vec3 P, vec3 N, vec3 G, vec3 eye, vec3 alb, vec3 emis, vec3 mat, vec4 win, vec4 given, vec3 texel, vec3 mask, float open, vec3 key, vec3 other, vec3 irr, vec3 rad, float hasEnv, vec4 more) {
  gMore = more;
  glPrepare(st, tab, noise, P, N, G, eye, alb, emis, mat, win, given, texel, mask, open);
  glKey(st, key);
  gD += other;
  glLamps(st, lamps);
  return glFinish(st, irr, rad, hasEnv);
}`;

export const PART =  `
vec4 glPart(float k, vec4 after) {
  if (k < 0.5) return vec4(gOutI, gShare);
  if (k < 1.5) return vec4(gOutR, gLeaf);
  if (k < 2.5) return vec4(gOutS, mix(gRough, 1.0, gSoft));
  if (k < 3.5) return vec4(gE, gMetal);
  return vec4(gAlb, gGloss);
}`;
