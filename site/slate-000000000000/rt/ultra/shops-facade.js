// Glass of generated buildings (family 33 of `facade`) near street level, shaded with the shops interiors and
// reflections. This is the one implementation for that glass: facade skips every pane taken here.
// The layout of each window comes from facade's table, appended to ours at load.
import { fl } from '../shade-gpu.js';

/** Storeys up to this height above the building's base are taken over; coated curtain walls only lower down. */
const REACH = 14, COATED = 8;
/** Bit of the table's flags that keeps a style with facade. */
export const KEEP = 8;

/** Where low glass is taken: `facadeReach` of views.json, null for everywhere or [z0, z1]. */
export function facadeReachOf(V, wide) {
  if (V.facadeReach === null) return null;
  if (Array.isArray(V.facadeReach)) return V.facadeReach;
  // Tables from before the district generator were fitted to one street.
  return wide ? null : [-370, -250];
}

const guard = (Q, on, no) => `if (!${on('facade')} || s0.extra >= ${Q.facadeRows}u) { return ${no}; }
  let r = s0.extra;
  let A = shopsFacadeRow(r, 0u); let B = shopsFacadeRow(r, 1u); let K = shopsFacadeRow(r, 4u);
  let G = shopsFacadeRow(r, 5u); let X = shopsFacadeRow(r, 6u);
  let mode = u32(K.x + 0.5); let bits = u32(K.y + 0.5); let flags = u32(X.x + 0.5);
  let coat = mode == 5u;
  let cont = (mode == 4u || mode == 5u) && X.z > -1.5;
  let cell = max(A.xy, vec2f(0.3)); let size = max(A.zw, vec2f(0.1));
  let id = floor(s0.uv / cell); let q = s0.uv - id * cell;
  let gc = q - vec2f(cell.x * 0.5, B.x + size.y * 0.5);
  let sill = s0.pos.y - gc.y - size.y * 0.5 - G.x;
  if (sill > select(${fl(REACH)}, ${fl(COATED)}, coat) || (flags & ${KEEP}u) != 0u${Q.facadeReach ? ` || s0.pos.z < ${fl(Q.facadeReach[0])} || s0.pos.z > ${fl(Q.facadeReach[1])}` : ''}) { return ${no}; }`;

const TAKEN = 'fn reflGTaken(s0: Surf) -> bool { return false; }';
/** Makes facade skip the panes taken here. */
export function linkFacade(code, Q, on) {
  if (!Q.facadeRows) return code;
  return code.replace(TAKEN, `fn reflGTaken(s0: Surf) -> bool {\n  ${guard(Q, on, 'false')}\n  return true;\n}`);
}

export const facadeGlassWGSL = (Q, on) => /* wgsl */`
fn shopsFacadeRow(i: u32, k: u32) -> vec4f { return shopsTab(${Q.facade}u + i * 8u + k); }

/** Shades a window of a generated building, or hands back what facade made of it. */
fn shopsFacade(s0: Surf) -> Surf {
  ${guard(Q, on, 's0')}
  let Fm = shopsFacadeRow(r, 2u); let Gl = shopsFacadeRow(r, 3u);
  let N = normalize(s0.n);
  let rel = s0.pos - shU.eye.xyz; let dist = length(rel); let V = rel / max(dist, 1e-3);
  let T = shTangent(N);
  let px = shopsFoot(V, dist, N);

  // The same layout of panes and bars as facade draws.
  let grp = select(clamp(Gl.w, 1.0, 8.0), 1.0, cont);
  let gw = size.x / grp; let gx = gc.x + size.x * 0.5; let gi = clamp(floor(gx / gw), 0.0, grp - 1.0);
  let h = vec2f(max(gw * 0.5 - select(0.0, 0.12, grp > 1.5), 0.05), size.y * 0.5);
  var c = clamp(vec2f(gx - (gi + 0.5) * gw, gc.y), -h, h);
  if (cont) { c.x = gc.x; }
  var frame = 0.0;
  if ((flags & 4u) == 0u) {
    if ((bits & 2048u) == 0u && (flags & 2u) == 0u && ((bits & 512u) == 0u || (bits & 1024u) != 0u)) {
      let k = select(0.0, 1.0, cont);
      frame = shCov(shBars(c, h, shOpen(c, h, clamp(mode, 1u, 8u) - 1u, k), clamp(B.zw, vec2f(1.0), vec2f(12.0)), clamp(Fm.w, 0.02, 0.2), bits, k), px * 1.3) * mix(0.4, 1.0, 1.0 - smoothstep(0.06, 0.25, px));
    }
  } else {
    let m = (0.5 - abs(fract(s0.uv / vec2f(1.5, 1.75)) - 0.5)) * vec2f(1.5, 1.75);
    frame = shCov(min(m.x, m.y) - 0.035, px * 1.3);
  }

  // One room behind each run of bays.
  let low = sill < 1.8 && size.y > 1.6;
  let span = max(1.0, floor(select(4.5, 6.5, low) / cell.x + 0.5));
  let rw = cell.x * span; let rx = floor(s0.uv.x / rw);
  let so = fract(vec2f(K.z * 0.1371 + X.w * 0.31, K.z * 0.2913)) * 97.0;
  let rid = vec2f(rx, id.y) + floor(dot(s0.pos, N) * 0.5) * 3.0;
  let r1 = shopsH(rid + so); let r2 = shopsH(rid * 1.37 + so.yx + 23.7);
  let joined = cont || span > 1.0;
  let ax = select(gc.x, s0.uv.x - (rx + 0.5) * rw, joined);
  let hw = select(size.x * 0.5, rw * 0.5, joined);
  let base = select(clamp(B.x, 0.6, 1.0), clamp(sill, 0.0, 1.0), low);

  let pick = shopsFacadeRow(r, 7u);
  let j = select(select(pick.z, pick.w, r1.x > 0.5), select(pick.x, pick.y, r1.x > 0.5), low);
  let S = shopsTab((u32(j) - 1u) * 2u);
  var R: ShopsRoom;
  R.upper = !low;
  R.kind = select(8u, 3u, low); R.seed = floor(r1.y * 997.0) + 1.0; R.lamp = select(select(0.06, 0.45, r2.x < 0.35), 0.5, low);
  R.ground = G.x; R.across = G.yz; R.id = r; shopsAcross = G.yz; R.open = vec4f(-hw, base, hw, base + size.y);
  R.wallC = vec3f(0.4, 0.38, 0.36); R.lampC = vec3f(1.0, 0.88, 0.76);
  let kx = clamp((S.x - 0.6) / hw, 0.75, 1.15); let ky = clamp((S.y - 0.2) / (base + size.y), 0.8, 1.1);
  R.fit = vec4f(j, 0.0, kx, select(select(0.35, 0.9, r2.x < 0.35), 0.8 + 0.3 * r2.y, low));
  R.fitY = vec4f(0.0, ky, 0.0, select(0.0, select(1.0 + floor(r1.z * 2.99), 5.0, K.w < 1.5), low));

  var s = s0;
  s.uv = vec2f(ax, gc.y + size.y * 0.5 + base);
  s.n = N;
  let pl = clamp(c / h, vec2f(-1.0), vec2f(1.0));
  let ph = shopsH(id * 7.31 + gi * 3.7 + so);
  return shopsLater(s, R, N, V, dist, px, frame, min(Fm.rgb, vec3f(0.7)), ph, pl, select(select(0.14, 0.2, coat), 0.12, low), select(vec3f(1.0), vec3f(0.7, 0.85, 1.1), coat));
}
`;
