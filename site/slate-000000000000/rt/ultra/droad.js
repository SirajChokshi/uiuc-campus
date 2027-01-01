// District form of the road shading. bake/droad-gen.mjs gives every street and junction a frame of its own;
// this adapts the r-mat carriageway, whichever revision of it is present, to read those frames.
import { fl } from '../shade-gpu.js';
import { webpLayers } from './plug.js';
import { calm, even } from './droad2.js';
import { quiet, worn } from './droad3.js';
import { roadWindow, roadFind } from './wroad-win.js';
import { neutral } from './wroad-look.js';
import * as wwear from './wwear.js';
import * as xcurb from './xcurb.js';
import { age as aged } from './xpaint.js';

/** Data generated before `held` listed the later layers under `more`. */
export function upgrade(S) {
  if (S.more) { S.held = Object.keys(S.names).length; S.names = { ...S.names, ...S.more }; delete S.more; }
  return S;
}

/** Wraps r-mat's loader. Plans without `droad` pass straight through. */
export async function load(inner, ctx, S, P, rows) {
  if (!P.droad) return inner(ctx, S, P, rows);
  let J;
  try { J = await (await ctx.app.get('ultra/r-mat/road/road.json')).json(); } catch { return null; }
  if (!J.district) { console.warn('droad: r-mat road data was not made for a district plan'); return null; }
  // The loader knows two layers, which it puts where conc and paint are; the rest are filled here.
  const slot = J.slots.map((k) => S.names[k]);
  const grid = xcurb.curbOn(ctx.Q) ? xcurb.quietGrid(ctx.app) : null;
  const M = await inner(ctx, { ...S, names: { ...S.names, conc: slot[0], paint: slot[1] } }, P, rows);
  if (!M) return null;
  const fix = ctx.Q.get('droad2') !== '0', more = fix && ctx.Q.get('droad3') !== '0', grey = ctx.Q.get('wroadgrey') !== '0', worn2 = more && grey && ctx.Q.get('wwear') !== '0';
  if (worn2) wwear.spread(rows, P);
  const W = roadWindow(ctx.app, P);
  const XQ = worn2 ? await grid : null;
  return {
    ...M,
    upload: (d, tex) => Promise.all([M.upload(d, tex), webpLayers(ctx.app, d, 'ultra/r-mat/road/', J.webp, tex, { w: S.size, h: S.size, mips: S.mips, slot: (l) => (l > 1 ? slot[l] : -1) })]),
    extend: (data) => { let out = fix ? calm(M.extend(data), data.length / 4, P) : M.extend(data); if (more) out = quiet(out, data.length / 4, P); if (worn2) out = wwear.tables(out, data.length / 4, P); if (W) out = W.extend(out); return XQ ? xcurb.extend(XQ, out) : out; },
    share: (buf) => { M.share(buf); W?.start(buf); },
    wgsl: (code, C, X) => { let out = adapt(M.wgsl(code, C, X), P.droad, W?.win); if (fix) out = even(out); if (more) out = worn(out); if (grey) out = neutral(out); if (worn2) out = wwear.wear(out); if (XQ) out = xcurb.shoulders(out, XQ); if (worn2 && ctx.Q.get('xpaint') !== '0') out = aged(out); return out; },
  };
}

const frames = (D, W) => /* wgsl */`
var<private> droadHalf: f32 = 50.0;
var<private> droadLeft: f32 = 0.0;

/** Frame under a point, or -1. */
${W ? roadFind(D, W) : `fn droadFind(p: vec2f) -> i32 {
  let g = (p - roadF0) / ${fl(D.cell)};
  if (g.x < 0.0 || g.y < 0.0 || g.x >= ${fl(D.gw)} || g.y >= ${fl(D.gh)}) { return -1; }
  let i = u32(g.y) * ${D.gw}u + u32(g.x);
  return i32(roadB[${D.mapAt}u + (i >> 2u)][i & 3u]) - 1;
}`}

/** Lays the frame of a street or junction over this point. With own set, the vertex carries uv. */
fn droadLay(F: ptr<function, matRoadF>, id: u32, uv0: vec2f, own: bool, ux: vec2f, uy: vec2f, dx: vec2f, dy: vec2f) {
  let b = ${D.frameAt}u + id * ${D.rows}u;
  let O = roadB[b]; let A = roadB[b + 1u]; let B = roadB[b + 2u]; let H = roadB[b + 3u]; let Q = roadB[b + 5u];
  var along = O.zw / max(length(O.zw), 1e-4); var across = vec2f(-along.y, along.x) * A.w;
  if (dot(O.zw, O.zw) == 0.0) {
    let sg = select(1.0, -1.0, ux.x * uy.y - uy.x * ux.y < 0.0);
    across = normalize((dx * uy.y - dy * ux.y) * sg + vec2f(1e-12, 0.0)); along = normalize((dy * ux.x - dx * uy.x) * sg + vec2f(0.0, 1e-12));
  }
  let r = (*F).c.p - O.xy;
  let uv = select(vec2f(dot(r, across), dot(r, O.zw)), uv0, own);
  let fl = u32(H.z); let flip = select(1.0, -1.0, (fl & 16u) != 0u);
  (*F).across = across; (*F).along = along * flip;
  (*F).q = vec2f(uv.x - A.x, (uv.y - B.x) * flip); (*F).lane = (*F).q.x / A.y; (*F).pitch = A.y; (*F).age = B.z; (*F).seed = B.w;
  droadHalf = H.x; droadLeft = A.x;
  let ln = floor((*F).lane);
  let inLane = ln >= 0.0 && ln < A.z && !((fl & 2u) != 0u && ln == H.w);
  let ends = select(1.0, smoothstep(Q.x, Q.x + 6.0, uv.y), (fl & 4u) != 0u) * select(1.0, 1.0 - smoothstep(Q.y - 6.0, Q.y, uv.y), (fl & 8u) != 0u);
  // Slabs beside the lanes carry bikes and parked cars.
  (*F).load = select(H.y * B.y, B.y, inLane) * ends;
  let back = ln < H.w; let reach = select(Q.w, Q.z, back); let gap = select(Q.y - uv.y, uv.y - Q.x, back);
  (*F).wait = select(0.0, 1.0 - smoothstep(3.0, max(reach, 5.0), gap), reach > 0.0 && inLane);
  (*F).edge = max(H.x - abs(uv.x), 0.0);
  let X = roadB[b + 4u];
  (*F).cross = vec4f(select(X.x - B.x, B.x - X.x - X.y * X.z, flip < 0.0), X.y, X.z, X.w);
}
`;

const pick = (D) => /* wgsl */`  F.cross = vec4f(0.0, 1.0, 0.0, 0.0);
  let isPaint = fam == 19u;
  var mine = id >= 2u && id < ${D.streets + 2}u;
  // Records the generator laid out again are found through the grid.
  if (mine) { mine = (u32(roadB[${D.frameAt + 3}u + (id - 2u) * ${D.rows}u].z) & 32u) == 0u; }
  var fr = select(-1, i32(id) - 2, mine);
  if (!mine && !(!isPaint && s.param == 2u)) { fr = droadFind(F.c.p); }
  if (fr >= 0) { droadLay(&F, u32(fr), s.uv, mine, ux, uy, dx, dy); }
  F.qx = matRoadIn(F, F.c.dx); F.qy = matRoadIn(F, F.c.dy);
  F.wl = F.lane; F.wa = F.q.y; F.wp = F.pitch; F.wx = F.qx; F.wy = F.qy;
  // One source for the distance to the curb everywhere, easing out with distance, so no seam shows.
  if (inF && F.c.dist < 110.0 && (F.hi || fr < 0)) {
    let f = roadField(F.c.p, 0);
    F.edge = mix(f.x * 4.0, 9.0, smoothstep(70.0, 110.0, F.c.dist));
  } else { F.edge = 9.0; }
`;

function adapt(code, D, W) {
  const need = (a, b) => { const was = code; code = code.replace(a, b); if (code === was) throw new Error(`droad: unfamiliar road shader near ${a}`); };
  const may = (a, b) => { code = code.replace(a, b); };
  const span = (from, to, b) => { const i = code.indexOf(from), j = code.indexOf(to, i); if (i < 0 || j < 0) throw new Error(`droad: unfamiliar road shader near ${from}`); code = code.slice(0, i) + b + code.slice(j); };

  // Frames in place of the corridor.
  const a = code.indexOf('fn matRoadMain('), b = code.indexOf('struct matRoadS');
  if (a < 0 || b < a) throw new Error('droad: unfamiliar road shader');
  code = code.slice(0, a) + frames(D, W) + code.slice(b);
  span('  let k = roadCorr(F.c.p.x);', '  let paint = fam == 19u;', pick(D));
  need(/F\.joints = [^;]*;/, 'F.joints = 1.0;');

  // The cross street runs along this frame's length. Its wear stays in this frame, which leaves no hard edge.
  need('(F.c.p.x - F.cross.x)', '(F.q.y - F.cross.x)');
  may(/if \(F\.load < 0\.5\) \{ wl = cl;[^\n]*\n/, '\n');
  may('u32(clamp(ln + 4.0, 0.0, 7.0))', '(u32(i32(ln) + 4096) % 8u)');
  may(/let keep = [^;]*;/, 'let keep = step(abs(droadLeft + jl * F.pitch), droadHalf - 1.2);');

  // Smoother tracks glare toward the sun, so tracks show in tone alone.
  code = code.replace(/var rough = mix\(([^;]*?), [\d.]+, smoothstep\(0\.15, 0\.9, rub[^;]*;/g, 'var rough = $1;');
  may('(1.0 + rub * 0.2)', '(1.0 + rub * 0.35)');
  return code;
}
