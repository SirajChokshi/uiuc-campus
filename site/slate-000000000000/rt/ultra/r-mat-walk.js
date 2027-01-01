// r-mat part `walk`: sidewalks (family 17), curbs, gutters and tactile paving (family 18) of the road lane.
// The look is baked into one texture per material, laid on road's own slab grid through the material's uv scale.
// The renderer samples those slots anyway; this code reads the result off the surface and adds one field lookup.
// While c-r-mat-walk and c-road-all are on, fragments of families 17 and 18 skip road's surface work.
import { fl, v3 } from '../shade-gpu.js';
import { cost } from './cost.js';
import { PLUGINS, LANES } from './list.js';
import { fitAlbedo, fitRough } from './r-mat-lib.js';
import { LAYOUT as G } from './r-mat-walk-layout.js';
import { table as tableOf } from './plug.js';
import { withSlabs } from './yslab.js';
import { walkWindow, walkCode } from './wroad-win.js';
import { paveOn, markQuiet, walkWear } from './wpave.js';
import { slabs as wwearSlabs } from './wwear.js';
import { curbOn, curbs } from './xcurb.js';

const LOOK = {
  walk: fitAlbedo([0.335, 0.303, 0.26], 'sidewalk'),
  curb: fitAlbedo([0.345, 0.33, 0.305], 'sidewalk'),
  gutter: fitAlbedo([0.235, 0.222, 0.204], 'roadconcrete'),
  grit: [0.1, 0.09, 0.076],
  soil: fitAlbedo([0.15, 0.132, 0.11], 'soil'),
  tact: [0.37, 0.205, 0.2],
};
const DISTRICT = { walk: fitAlbedo([0.305, 0.3, 0.29], 'sidewalk'), tact: [0.27, 0.12, 0.105], sun: 0.62 };
const ROUGH = fitRough(0.86, 0.82, 'sidewalk');

const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);
const v2 = (a) => `vec2f(${a.map(fl).join(', ')})`;

/** Whether the road plugin was created before this one. */
function roadLoaded(P) {
  const Q = P.Q, list = Q.has('plugins') ? names(Q.get('plugins')) : PLUGINS;
  const off = [...names(Q.get('off')), ...names(Q.get('without')).flatMap((k) => LANES[k]?.plugins ?? [k])];
  const i = list.indexOf('road'), j = list.indexOf('r-mat');
  if (i < 0 || (j >= 0 && i > j) || off.includes('road') || off.includes('u-road')) return false;
  if (!P.device.features.has('texture-compression-bc')) return false;
  return P.app.switches ? P.app.switches().includes('c-road-all') : true;
}

/** Reads road's shader source to learn which helpers exist and how its switches are spelled. */
async function probeRoad(P) {
  const R = cost({ name: 'road', Q: P.Q, app: { switch: (n) => P.app.switch?.(n) ?? { on: true } } }, ['detail', 'wear', 'brdf']);
  let src = '';
  try {
    const mod = await import('./road-wgsl.js');
    const [S, plan] = await Promise.all(['lean.json', 'plan.json'].map(async (f) => (await P.app.get(`ultra/road/${f}`)).json()));
    src = mod.roadWGSL(S, plan, { on: R.on, is: R.is }, { grid: 2, gw: 1, gh: 1, gridAt: 0, stampAt: 0 }, mod.LOOK);
  } catch {
    try { src = await (await fetch(new URL('./road-wgsl.js', import.meta.url))).text(); } catch { return null; }
  }
  const flat = src.replace(/\s+/g, ' ');
  const sig = (fn, types, ret) => {
    const m = new RegExp(`fn ${fn}\\s*\\(([^)]*)\\)\\s*(?:->\\s*(\\w+))?\\s*\\{`).exec(flat);
    if (!m || (m[2] ?? '') !== ret) return false;
    const got = m[1].split(/,(?![^<]*>)/).map((a) => a.split(':').slice(1).join(':').replace(/\s/g, '')).filter(Boolean);
    return got.join('|') === types.join('|');
  };
  const fields = (st, want) => {
    const m = new RegExp(`struct ${st}\\s*\\{([^}]*)\\}`).exec(flat);
    return !!m && want.every((f) => new RegExp(`\\b${f}\\s*:`).test(m[1]));
  };
  const sw = (p, bit) => { const e = `((u32(shU.sh[1].w) & ${bit}u) == 0u)`; return src.includes(e) || src.includes(`C.on('${p}')`) ? e : null; };
  const field = sig('roadField', ['vec2f', 'i32'], 'vec4f') && sig('roadIn', ['vec2f'], 'bool');
  const stamps = sig('roadStamps', ['ptr<function,roadS>', 'roadC', 'bool', 'bool', 'f32'], '') && fields('roadS', ['col', 'n', 'rough', 'ao', 'h']) && fields('roadC', ['p', 'dx', 'dy', 'px', 'lod', 'dist']);
  // roadSurface returns a flat colour beyond some distance; lifting a fragment past it skips road's work there.
  const cut = /fn roadSurface[\s\S]*?dist > select\(([\d.]+), ([\d.]+),/.exec(flat);
  const far = cut ? Math.max(+cut[1], +cut[2]) * 4 + 512 : 0;
  return { field, stamps, far, all: sw('all', 1) ?? 'true', high: sw('high', 2) ?? 'true', detail: sw('detail', 4) ?? 'true', wear: sw('wear', 8) ?? 'true' };
}

/** The trodden map, sixteen bytes to a row after the table. */
const trodMap = (T) => `fn matWalkTrodAt(c: vec2i) -> f32 {
  let i = u32(clamp(c.y, 0, ${T.trod.h - 1}) * ${T.trod.w} + clamp(c.x, 0, ${T.trod.w - 1}));
  return unpack4x8unorm(bitcast<u32>(matWalkT[${T.trodAt}u + (i >> 4u)][(i >> 2u) & 3u]))[i & 3u];
}
fn matWalkTrod(p: vec2f) -> f32 {
  let g = (p - ${v2([T.trod.x0, T.trod.z0])}) * ${fl(1 / T.trod.cell)} - 0.5;
  if (g.x < 0.0 || g.y < 0.0 || g.x >= ${fl(T.trod.w - 1)} || g.y >= ${fl(T.trod.h - 1)}) { return 0.0; }
  let c = vec2i(g); let f = fract(g);
  return mix(mix(matWalkTrodAt(c), matWalkTrodAt(c + vec2i(1, 0)), f.x), mix(matWalkTrodAt(c + vec2i(0, 1)), matWalkTrodAt(c + vec2i(1, 1)), f.x), f.y);
}`;

function wgsl(P, road, T) {
  // District walks (those with a trodden map) are seen along long shaded campus paths: firmer joints and grain,
  // a more neutral grey, and direct sun held back so that patches under trees don't burn out.
  const hi = `(${P.high} && ${road.high})`;
  return /* wgsl */`
const matWalkCOL = ${v3(T.trod ? DISTRICT.walk : LOOK.walk)}; const matWalkCURB = ${v3(LOOK.curb)}; const matWalkGUT = ${v3(LOOK.gutter)};
const matWalkGRIT = ${v3(LOOK.grit)}; const matWalkSOIL = ${v3(LOOK.soil)}; const matWalkTACT = ${v3(T.trod ? DISTRICT.tact : LOOK.tact)};
const matWalkROUGH = ${fl(ROUGH)};

fn matWalkH(p: vec2f) -> vec3f {
  var q = fract(vec3f(p.x, p.y, p.x) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
/** Coverage of a line of half width w at distance d, under a pixel px wide. */
fn matWalkLine(d: f32, w: f32, px: f32) -> f32 {
  return saturate((min(d + px * 0.5, w) - max(d - px * 0.5, -w)) / px);
}
/** Undoes the sRGB decode the renderer applies to the emissive slot. */
fn matWalkData(e: vec3f) -> vec3f {
  let c = saturate(e * ${fl(1 / G.emis)});
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}
fn matWalkField(p: vec2f, l: i32, none: vec4f) -> vec4f {
  ${road.field ? 'if (roadIn(p)) { return roadField(p, l); }' : ''}
  return none;
}
/** Footprint of a pixel along the two texture axes, from distance and view angle. */
fn matWalkFoot(m: UMat, V: vec3f, fp: f32) -> vec2f {
  let st = 1.0 / max(abs(dot(V, m.n)), 0.08);
  let h = V - m.n * dot(V, m.n); let d = h * inverseSqrt(max(dot(h, h), 1e-8));
  let a = vec2f(dot(d, normalize(m.t)), dot(d, normalize(m.b)));
  return max(fp * sqrt(max(1.0 - a * a, vec2f(0.0)) + a * a * (st * st)), vec2f(0.0008));
}

/** A groove keeps some presence at a distance, where its true coverage would vanish. */
fn matWalkGroove(d: f32, w: f32, px: f32) -> f32 {
  let k = max(w, px * ${T.trod ? '0.4' : '0.22'});
  return matWalkLine(d, k, px) * mix(1.0, ${T.trod ? '0.75' : '0.5'}, smoothstep(w, w * 6.0, k));
}
fn matWalkOn() -> bool { return ${P.on()} && ${road.all} && ${road.detail}; }
/** Hands road the surface as it was before the overlay. Where this part shades, road sees it beyond its detail range. */
fn matWalkRaw(s0: Surf) -> Surf {
  var s = s0; let m = uMat();
  if (!m.ok) { return s; }
  s.uv = s.uv / m.scale; s.n = m.n; s.ao = m.tint.a; s.rough = 0.8; s.metal = 0.0; s.emis = vec3f(0.0);
  ${road.far ? `if (matWalkOn()) { s.pos.y += ${fl(road.far)}; }` : ''}
  return s;
}

/** Distance to the nearest tree pit and how busy the spot is. */
fn matWalkPit(p: vec2f, id: f32) -> f32 {
  let q = matWalkT[${T.pitAt - 1}u + u32(id)];
  let r = p - q.xy; let c = cos(q.w); let n = sin(q.w);
  let l = abs(vec2f(r.x * c + r.y * n, r.y * c - r.x * n));
  if (q.z < 0.0) { return length(r) + q.z; }
  let e = l - (q.z - 0.25);
  return length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0) - 0.25;
}
fn matWalkPlace(p: vec2f) -> vec2f {
  let g = (p - ${v2([T.x0, T.z0])}) * ${fl(1 / G.grid)};
  if (g.x < 0.0 || g.y < 0.0 || g.x >= ${fl(T.gw)} || g.y >= ${fl(T.gh)}) { return vec2f(9.0, 0.0); }
  let i = u32(g.y) * ${T.gw}u + u32(g.x); let row = matWalkT[i >> 1u];
  let c = select(row.xy, row.zw, (i & 1u) != 0u);
  var d = 9.0;
  if (c.x > 0.5) {
    let a = floor(c.x / ${T.wide ? '4096.0' : '256.0'}); let b = c.x - a * ${T.wide ? '4096.0' : '256.0'};
    d = matWalkPit(p, a);
    if (b > 0.5) { d = min(d, matWalkPit(p, b)); }
  }
  return vec2f(d, c.y);
}

/** How trodden the ground is: 1 on the walking line down the middle of each sidewalk of Green St. */
${T.trod ? trodMap(T) : T.lines < 2 ? 'fn matWalkTrod(p: vec2f) -> f32 { return 0.0; }' : `fn matWalkTrod(p: vec2f) -> f32 {
  let g = (p.x - ${fl(T.x0)}) * ${fl(1 / G.line)} - 0.5;
  if (g < 0.0 || g >= ${fl(T.lines - 1)}) { return 0.0; }
  let i = ${T.lineAt}u + u32(g); let a = matWalkT[i]; let b = matWalkT[i + 1u];
  let both = a.yw * b.yw > vec2f(0.0);
  let l = mix(a, b, fract(g));
  let w = select(vec2f(0.0), l.yw, both);
  let d = abs(vec2f(p.y) - l.xz) / max(w, vec2f(0.05));
  let k = (1.0 - smoothstep(vec2f(0.3), vec2f(1.5), d)) * step(vec2f(0.05), w);
  return max(k.x, k.y);
}
`}
fn matWalkSlab(s0: Surf, m: UMat, V: vec3f, dist: f32, fp: f32, hi: bool) -> Surf {
  var s = s0;
  let t = select(vec3f(0.5, 0.0, 0.5), vec3f(s.ao, s.rough, s.metal), uHas(U_ORM));
  let size = 0.25 / m.scale;
  let q = s.uv * 4.0; let cell = floor(q); let f = q - cell;
  let h = matWalkH(cell + 2048.0);
  // Slabs are poured in runs and replaced one or two at a time.
  let run = matWalkH(floor(cell / vec2f(4.0, 3.0)) + 700.0);
  let pair = matWalkH(floor((cell + vec2f(floor(run.x * 2.0), 0.0)) / vec2f(2.0, 1.0)) + 1300.0);
  let pick = select(pair.x, fract(h.x * 3.3 + pair.z), pair.y > 0.5);
  let fresh = step(0.91, pick);
  let old = step(pick, 0.06);
  let age = saturate(run.y * 0.7 + h.x * 0.4) * (1.0 - fresh);
  let p = s.pos.xz;
  let trod = matWalkTrod(p) * (1.0 - fresh * 0.6);
  let grain = (t.x - 0.5) * ${fl((T.trod ? 2.0 : 1) / G.walkK)}${T.trod ? ' + (t.z - 0.5) * 0.06' : ''};
  var tone = 1.0 + (h.y - 0.5) * 0.08 + (run.z - 0.5) * 0.07 + fresh * 0.17 - old * 0.12;
  tone *= (1.0 + grain * (0.8 + age * 0.5 - trod * 0.35)) * (1.0 - trod * (0.07 + 0.05 * t.z));
  // Newer concrete is cooler and paler, older is warmer.
  let warm = saturate(0.5 + (h.z - 0.5) * 0.5 + (run.x - 0.5) * 0.6 - fresh * 0.5 + old * 0.3);
  var col = matWalkCOL * mix(vec3f(0.975, 1.0, 1.035), vec3f(1.025, 1.0, 0.965), warm) * tone;
  var rough = matWalkROUGH - trod * 0.1; var ao = 1.0; var cav = 1.0;
  s.n = m.n;

  if (hi) {
    let F = matWalkField(p, 1, vec4f(1.0, 1.0, 1.0, 0.6));
    var pl = vec2f(9.0, 0.0);
    if (dist < 60.0) { pl = matWalkPlace(p); }
    let busy = saturate(pl.y + (F.w - 0.6) * 1.5);
    // A few small stains, and gum where people linger.
    if (${road.wear} && dist < 50.0) {
      let k = fract(h.x * 7.13 + h.y * 3.71); let k2 = fract(h.z * 5.37 + h.x * 1.91);
      let st = select(0.0, 0.6 + 0.4 * fract(k * 13.0), k < 0.12 + busy * 0.25 + age * 0.06) * (1.0 - fresh);
      let gm = select(0.0, 0.5 + 0.5 * fract(k2 * 11.0), k2 < 0.25 + busy * 0.5 + trod * 0.15);
      let near = 1.0 - smoothstep(0.012, 0.04, fp);
      let stain = saturate(t.y * 2.0) * st;
      let gum = saturate((t.y - 0.5) * 2.2) * gm * near;
      col *= mix(vec3f(1.0), vec3f(0.68, 0.65, 0.62), stain * (0.6 + 0.6 * t.z));
      col = mix(col, vec3f(0.06, 0.058, 0.055), gum * 0.75);
    }
    // Grime at walls, soil from lawns and tree pits, splash behind curbs.
    let rag = (t.z - 0.5) * 0.4;
    let wall = F.y * 3.0; let soft = F.x * 2.0;
    if (wall < 1.7 || soft < 0.8 || pl.x < 0.9 || F.z < 0.35) {
      let grime = 1.0 - smoothstep(0.3, 1.4, wall + rag);
      let soil = 1.0 - smoothstep(0.0, 0.45, soft + rag * 0.7);
      let pit = 1.0 - smoothstep(0.0, 0.55, pl.x + rag * 0.4);
      let splash = 1.0 - smoothstep(0.3, 1.1, F.z * 4.0 + rag);
      col *= mix(vec3f(1.0), vec3f(0.72, 0.70, 0.67), max(grime * 0.85, splash * 0.3));
      col *= mix(vec3f(1.0), vec3f(0.74, 0.69, 0.63), pit * pit);
      col = mix(col, matWalkSOIL * (1.0 + grain * 2.0), soil * soil * 0.5);
      rough = mix(rough, 0.95, max(soil, pit));
    }
    // Each slab sits a little off level.
    s.n = normalize(m.n + vec3f(h.z - 0.5, 0.0, h.x - 0.5) * 0.02);
  } else { col *= 0.97; }

  // Tooled joints: a thin groove between two trowelled margins, lighter on new work and darker on old.
  let e = (0.5 - abs(f - 0.5)) * size;
  if (min(e.x, e.y) < 0.07 + fp * 12.0) {
    let ft = matWalkFoot(m, V, fp);
    let w = ${T.trod ? '0.007' : '0.0035'} + age * 0.0012;
    let j = max(matWalkGroove(e.x, w, ft.x), matWalkGroove(e.y, w, ft.y));
    let mg = max(matWalkLine(e.x, 0.06, ft.x), matWalkLine(e.y, 0.06, ft.y));
    col *= 1.0 + mg * mix(0.07, -0.07, smoothstep(0.35, 0.75, age));
    col = mix(col, vec3f(0.09, 0.084, 0.076), j * ${T.trod ? '0.9' : '0.75'});
    ao = 1.0 - j * 0.25; cav = 1.0 - j * 0.25;
    if (hi && fp < 0.012) {
      // Rounded lips of the groove catch the light up close.
      let lip = (1.0 - smoothstep(vec2f(0.003), vec2f(0.022), e)) * sign(f - 0.5) * (0.45 * (1.0 - smoothstep(0.004, 0.012, fp)));
      s.n = normalize(s.n + normalize(m.t) * lip.x - normalize(m.b) * lip.y);
    }
  }
  s.albedo = col; s.rough = rough; s.ao = ao;
  matCavity = cav; matClass = MAT_SIDEWALK;
  return s;
}

fn matWalkCurb(s0: Surf, m: UMat, V: vec3f, dist: f32, fp: f32, hi: bool) -> Surf {
  var s = s0;
  let gut = s.param == 1u;
  let uv = s.uv / m.scale; let v = uv.y; let p = m.tint.a;
  let t = select(vec3f(0.5, 0.0, 1.0), matWalkData(s.emis), uHas(U_EMIS));
  let seg = floor(uv.x / 3.0); let h = matWalkH(vec2f(seg, 31.0));
  let tone = (1.0 + (t.x - 0.5) * ${fl(1 / G.curbK)}) * (1.0 + (h.x - 0.5) * 0.07);
  // Wear comes and goes along the street.
  let wear = mix(0.75, 1.2, matWalkH(vec2f(floor(uv.x / 9.0), 5.0)).y) * select(0.0, 1.0, ${road.wear});
  let d = saturate(t.y * wear) * mix(0.35, 1.0, p);
  var col: vec3f; var rough = matWalkROUGH; var ao = t.z;
  if (gut) {
    // The flow line stays dark even where little grit lies.
    let flow = (1.0 - smoothstep(0.03, 0.26, v)) * p;
    col = mix(matWalkGUT * (tone * (1.0 - flow * 0.25)), matWalkGRIT * tone, max(d * 0.92, flow * 0.5));
    rough = mix(0.86, 0.96, d);
    ao *= mix(0.6, 1.0, max(smoothstep(0.0, 0.14, v), 1.0 - p));
  } else {
    let face = 1.0 - smoothstep(0.08, 0.12, v);
    // The worn arris is paler than the top behind it.
    let nose = (1.0 - smoothstep(0.02, 0.07 + fp, abs(v - 0.145))) * p;
    col = matWalkCURB * (tone * mix(1.0, 0.85, face * p) * (1.0 + nose * 0.12 - smoothstep(0.2, 0.32, v) * 0.05));
    col = mix(col, matWalkGRIT * tone * 1.2, d * 0.7);
    rough = mix(matWalkROUGH, 0.95, d);
    ao *= mix(1.0, 0.65, (1.0 - smoothstep(0.0, 0.08, v)) * p);
  }
  let sd = (fract(uv.x / 3.0 + 0.5) - 0.5) * 3.0;
  if (abs(sd) < 0.02 + fp * 12.0) {
    let wide = step(fract(floor(uv.x / 3.0 + 0.5) / 4.0), 0.1);
    let j = matWalkGroove(sd, mix(0.004, 0.007, wide), matWalkFoot(m, V, fp).x);
    col = mix(col, vec3f(0.06, 0.056, 0.052), j * 0.8); ao *= 1.0 - j * 0.4;
  }
  var n = select(m.n, normalize(s.n), hi);
  ${road.stamps ? `if (gut && hi) {
    var c: roadC; c.p = s.pos.xz; c.dx = m.px.xz; c.dy = m.py.xz; c.dist = dist; c.px = max(fp * 2.0, 1e-4); c.lod = log2(c.px);
    var r: roadS; r.col = col; r.n = vec2f(0.0); r.rough = rough; r.ao = ao; r.h = 0.5;
    roadStamps(&r, c, true, false, 1.0);
    col = r.col; rough = r.rough; ao = r.ao; n = normalize(n + vec3f(r.n.x, 0.0, r.n.y));
  }` : ''}
  s.albedo = col; s.n = n; s.rough = rough; s.ao = ao;
  matCavity = t.z; matClass = select(MAT_SIDEWALK, MAT_ROADCONCRETE, gut);
  return s;
}

fn matWalkTactile(s0: Surf, m: UMat, hi: bool) -> Surf {
  var s = s0;
  matClass = MAT_PLASTIC; s.rough = 0.72; s.ao = 1.0; s.n = m.n;
  if (s.param == 3u) { s.albedo = matWalkTACT * 0.6; return s; }
  let t = select(vec3f(0.5, 0.3, 0.9), matWalkData(s.emis), uHas(U_EMIS));
  let h = matWalkH(vec2f(floor(s.uv.x), 17.0));
  // Sun fades the panels; grit settles between the domes.
  var col = mix(matWalkTACT, vec3f(shLum(matWalkTACT)), m.tint.a * 0.25 + h.x * 0.1) * ((1.0 + (t.x - 0.5) * ${fl(1 / G.tactK)}) * (0.95 + h.y * 0.1));
  col = mix(col, matWalkSOIL * 1.3, t.y * 0.4);
  s.albedo = col; s.ao = t.z; s.rough = mix(0.66, 0.85, t.y);
  if (hi) { s.n = normalize(s0.n); matCavity = t.z; }
  return s;
}

fn matWalkSurface(s0: Surf) -> Surf {
  var s = s0; let m = uMat();
  let rel = shU.eye.xyz - s.pos; let dist = max(length(rel), 1e-3); let V = rel / dist;
  let fp = dist * shU.eye.w;
  let hi = ${hi};
  shGeo = m.n; shHasGeo = true; shPx = fp;
  let fam = s.family & 255u;
  if (dist > select(60.0, 120.0, hi)) {
    s.n = m.n; s.rough = 0.9; s.ao = 1.0; matClass = MAT_SIDEWALK;
    s.albedo = matWalkCOL * 0.95;
    if (fam == 18u) {
      s.albedo = select(matWalkCURB * 0.97, matWalkGUT * 0.8, s.param == 1u);
      if (s.param >= 2u) { s.albedo = matWalkTACT * 0.85; matClass = MAT_PLASTIC; }
    }
  } else if (fam == 17u) { s = matWalkSlab(s, m, V, dist, fp, hi); }
  else if (s.param >= 2u) { s = matWalkTactile(s, m, hi); }
  else { s = matWalkCurb(s, m, V, dist, fp, hi); }
  s.emis = vec3f(0.0); s.metal = 0.0;
${T.trod ? '  shLit = ' + fl(DISTRICT.sun) + ';' : ''}
  return s;
}
`;
}

export default async (P) => withSlabs(P, await walk(P));

async function walk(P) {
  if (!roadLoaded(P)) return null;
  const road = await probeRoad(P);
  if (!road) return null;
  let T, tab;
  try { [T, tab] = await Promise.all([P.json('place.json'), P.get('place.bin').then((r) => r.arrayBuffer())]); } catch { return null; }
  const changed = await P.overlay();
  if (!changed) return null;
  let W = null, worn = false;
  if (T.z) tab = await new Response(new Blob([tab]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  if (T.trod) {
    const m = new Uint8Array(await new Response((await P.get(T.trod.file)).body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    if (T.wide && paveOn(P.Q)) { markQuiet(tab, T, G.grid); worn = true; }
    W = walkWindow(P.app, T, tab, m, G.grid);
    if (W) { tab = W.data; T = W.T; } else {
    const all = new Uint8Array(tab.byteLength + Math.ceil(m.length / 16) * 16); all.set(new Uint8Array(tab)); all.set(m, tab.byteLength);
    T.trodAt = tab.byteLength / 16; tab = all.buffer;
    }
  }
  const { binding, buf } = tableOf(P.device, 'r-mat-walk', 'matWalkT', tab);
  W?.start(buf);
  let routed = false;
  const code = W ? walkCode(wgsl(P, road, T), T, G.grid) : wgsl(P, road, T);
  const shaded = ((c) => (worn ? walkWear(c, road.wear, c !== code) : c))(T.trod && P.Q.get('wwear') !== '0' ? wwearSlabs(code, road.wear) : code);
  return {
    table: { name: 'matWalkT', data: tab, moved: W?.start },
    bindings: [binding],
    wgsl: worn && curbOn(P.Q) ? curbs(shaded, road.wear, road.stamps) : shaded,
    patch(code) {
      // Wraps whatever `surface` is by now, so that other parts may wrap it too.
      const at = /fn surface\(\s*(\w+)\s*:\s*Surf\s*\)\s*->\s*Surf\s*\{/;
      if (!at.test(code)) { console.warn('r-mat: walk found no surface entry'); return code; }
      routed = true;
      return code.replace(at, 'fn matWalkNext($1: Surf) -> Surf {') + `
fn surface(s: Surf) -> Surf {
  var i = s;
  if (s.family == 17u || s.family == 18u) { i = matWalkRaw(s); }
  var o = matWalkNext(i);
  if (s.family == 17u || s.family == 18u) { if (matWalkOn()) { o = matWalkSurface(s); } }
  return o;
}
`;
    },
    stats: () => ({ routed, skips: !!road.far, pits: T.pits, field: road.field, stamps: road.stamps }),
  };
};
