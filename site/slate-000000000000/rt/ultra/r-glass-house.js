// Wall glass of greenhouses. Greenhouses stand in open ground, where the traced surroundings are an even field
// under an even sky and the panes read as flat panels. The game gives this glass the coated response of any
// curtain wall and mirrors its stand-in street in it (materials/glazing.ts); that street is what reads as depth
// and structure behind the panes. Here greenhouse glass follows the game's model, with the game's own seeds,
// panes and heights, and a share of the traced surroundings mixed in. The street's hard blocks of pale wall and
// dark window are softened, since up close they read as a coarse mosaic.

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const HOUSE_LOOK = {
  /** Gain on the game's reflectance. */
  houseF: 1.0,
  /** Share of the traced surroundings in what the panes mirror. */
  houseReal: 0.1,
  /** Daylight coming back out, as a share of the sky's mean radiance. */
  house: 0.02,
  /** Lean of one pane against that of the game's panes. */
  houseLean: 1.0,
  /** Gain on the light falling on the mirrored street, and the cool cast of that light. */
  houseLit: 1.0, houseCool: 0.1,
  /** Share of the street's colour kept, extra blur in mip levels, and how far its pale walls are held down. */
  houseSat: 0.5, houseSoft: 0.5, houseCalm: 0.25,
  /** Gain on the sky mirrored above the street. */
  houseSky: 1.0,
  /** Gain on that light under a closed sky by day, where the game raises the sky light its glazing reads. */
  houseOver: 3.0,
};

/** Flag set on greenhouse rows, beside the flag 8 that keeps a style with facade. */
export const HOUSE = 16;
const KEEP = 8;

/** Whether row `o` of a facade table is the game's greenhouse style: a curtain wall of a hall in pale frames,
 * set 3 cm deep, with few lamps. */
function isHouse(t, o) {
  const frame = 0.2126 * t[o + 8] + 0.7152 * t[o + 9] + 0.0722 * t[o + 10];
  return t[o + 16] === 5 && t[o + 19] === 3 && t[o + 5] <= 0.035 && frame > 0.5 && t[o + 25] > 0 && t[o + 25] <= 0.35 && t[o + 26] >= 0;
}

/** Marks greenhouse glazing in a facade table. Returns the number of rows marked. */
export function markHouses(t) {
  let n = 0;
  for (let o = 0; o + 32 <= t.length; o += 32) if (isHouse(t, o)) { t[o + 24] = (t[o + 24] | 0) | KEEP | HOUSE; n++; }
  return n;
}

export const houseWGSL = (K) => /* wgsl */`
// Layout of the greenhouse pane being shaded, as the game's glazing sees it.
var<private> rglHouseAt: vec4f;   // uv on the wall, place from the middle of the bay
var<private> rglHouseCell: vec4f; // bay and storey, size of the opening
var<private> rglHouseGrid: vec4f; // panes across and up, the game's seed, 1 for glass with no base of its own
fn rglHouseLay(uv: vec2f, c: vec2f, cell: vec2f, size: vec2f, grid: vec2f, seed: f32, lone: bool) {
  rglHouseAt = vec4f(uv, c); rglHouseCell = vec4f(cell, size);
  rglHouseGrid = vec4f(min(grid.x, max(1.0, floor(size.x / 0.6))), clamp(grid.y, 1.0, 3.0), seed, select(0.0, 1.0, lone));
}

/** Light leaving greenhouse glass. rad: traced surroundings along R0. glint: the sun's own image. vis: sunlight on the wall. */
fn rglHouse(g: ReflGPane, rad: vec3f, glint: vec3f, vis: f32) -> vec3f {
  let uv = rglHouseAt.xy; let at = rglHouseAt.zw; let cell = rglHouseCell.xy; let size = rglHouseCell.zw;
  let panes = rglHouseGrid.xy; let seed = rglHouseGrid.z;
  let N = g.N; let T = g.T;
  // The game measures a pixel along its longer side.
  let px = max(g.dist * shU.eye.w / max(abs(dot(g.V, N)), 0.1), 1e-4);
  let id = floor(uv / cell);
  let cw = cell.x * max(1.0, floor(8.0 / cell.x + 0.5));
  let rid = vec2f(floor(uv.x / cw), id.y);
  let so = fract(vec2f(seed * 0.1371, seed * 0.2913)) * 97.0;
  let b = shHash(so + 11.3); let r1 = shHash(rid + so);
  let wid = id.x * 8.0;
  let w1 = shHash(rid * 3.1 + wid * vec2f(5.3, 1.9) + so + 41.0);
  let psize = size / panes; let pc = (at + size * 0.5) / psize;
  let pid = clamp(floor(pc), vec2f(0.0), panes - 1.0); let pl = saturate(pc - pid) * 2.0 - 1.0;
  let ph = shHash(pid + wid * vec2f(6.89, 2.47) + rid * 7.7 + so.yx + 3.3);
  let nz = shNoise(uv / 3.0 + so, log2(max(px * 85.0, 1.0)));
  let keep = (1.0 - smoothstep(0.08, 0.3, px / min(psize.x, psize.y))) * select(0.0, 1.0, g.high);
  let tilt = ((mix(w1.yz, ph.xy, 0.45) - 0.5) * 0.025 + pl * (ph.z - 0.5) * 0.035) * (keep * ${fl(K.houseLean)});
  let pn = normalize(N + T * tilt.x + vec3f(0.0, tilt.y, 0.0));
  let cosv = saturate(-dot(g.V, pn));
  let R = reflect(g.V, pn);

  let edge = max(min((1.0 - abs(pl.x)) * psize.x, (1.0 - abs(pl.y)) * psize.y) * 0.5, 0.0);
  let dirt = clamp(0.36 * (ph.z * 0.8 + 0.6) * ((1.0 - smoothstep(0.0, 0.07, edge)) * (nz.g * 0.7 + 0.3) * 0.5 + (1.0 - smoothstep(0.0, 0.3, (pl.y + 1.0) * psize.y * 0.5)) * nz.g * 0.6 + nz.r * 0.08), 0.0, 0.8);
  let hue = rglHue(g.tint);
  let F = mix(shF0(g.tint, 1.0) * (${fl(K.houseF)} * (ph.y * 0.3 + 0.85) * mix(1.0, 0.6, dirt)), vec3f(1.0), rglRise(cosv));

  // Cloud, gloom, fog, snow and the sun's height of r-env.js, weighed as the game's overcast look does.
  let gloom = shU.env[7].y; let fog = shU.env[11].x;
  let wet = smoothstep(0.0014, 0.0032, fog) * smoothstep(0.4, 0.62, gloom);
  let over = smoothstep(0.7, 0.95, shU.env[6].x) * smoothstep(0.0, 0.2, shU.env[0].y) * (1.0 - wet) * (1.0 - smoothstep(0.0055, 0.012, fog)) * (1.0 - smoothstep(0.0, 0.6, shU.env[6].z));
  let sky = shSkyFill() * mix(1.0, ${fl(K.houseOver)}, over); let key = shU.light.rgb; let nl = dot(shU.sun.xyz, N);
  let along = mix(26.0, 36.0, b.x) / max(dot(R, N), 0.35);
  // Gables and other lone glass count their height from their own foot.
  let sy = select(max(g.P.y - g.street.x, 0.5), max(uv.y, 1.0), rglHouseGrid.w > 0.5) + R.y * along;
  let sx = dot(g.P, T) + dot(R, T) * along + dot(N, vec3f(37.0, 0.0, 91.0)) + b.z * 128.0;
  let tall = mix(0.95, 1.4, fract(b.y * 5.3));
  let st = shStreet(sx, sy, tall, log2(max(px * (along / max(g.dist, 1.0) + 1.0) * 12.0, 1.0)) + ${fl(0.5 + K.houseSoft)});
  let ground = 1.0 - smoothstep(-0.3, 0.3, sy);
  let block = max(st.a, ground);
  let opp = (sky * 1.4 + mix(vec3f(shLum(key)), key, 0.3) * (max(-nl, 0.0) * 0.25 + 0.06)) * (1.0 + vec3f(-1.0, 0.0, 1.0) * ${fl(K.houseCool)}) * ${fl(K.houseLit)};
  let groundC = mix(vec3f(0.16, 0.155, 0.15), vec3f(0.1, 0.13, 0.06), smoothstep(0.45, 0.6, nz.r * 0.3 + b.x * 0.6));
  // Pale walls of the street are held down; its darks stay deep.
  let sl = max(shLum(st.rgb) / max(st.a, 0.05), 1e-3);
  let calm = mix(1.0, 0.3 / sl, ${fl(K.houseCalm)} * smoothstep(0.2, 0.5, sl)) * mix(0.7, 1.0, smoothstep(0.05, 0.25, sl));
  let wall = mix(vec3f(shLum(st.rgb)), st.rgb, ${fl(K.houseSat)}) * calm;
  let scene = mix(wall, groundC, ground) * opp;
  let cl = shNoise(R.xz / (max(R.y, 0.0) + 0.25) * 0.6, 0.5);
  let cloud = smoothstep(0.58, 0.72, cl.r * 0.6 + cl.g * 0.3 + cl.b * 0.1) * smoothstep(0.05, 0.25, R.y) * (1.0 - block) * 0.6;
  let open = textureSampleLevel(shEnv, shLin, R, 0.5).rgb * ((1.0 - block) * (1.0 - cloud * 0.6) * ${fl(K.houseSky)});
  let seen = mix(scene + open + (vec3f(shLum(sky)) * 2.6 + key * 0.2) * cloud, rad, ${fl(K.houseReal)});

  let u = saturate(vec2f((uv.x - rid.x * cw) / cw, at.y / size.y + 0.5));
  let e = min(min(u.x, 1.0 - u.x) * cw, min(u.y, 1.0 - u.y) * size.y);
  let day = sky * (${fl(K.house)} * mix(1.35, 0.65, u.y) * mix(0.7, 1.3, r1.z) * mix(0.7, 1.0, smoothstep(0.0, max(px * 2.0, 0.3), e)));
  let trans = mix(vec3f(0.94, 1.0, 0.98), hue, 0.4) * 0.36;
  let dust = vec3f(0.5, 0.47, 0.42) * (sky * 0.9 + key * (max(nl, 0.0) * vis * 0.25)) * (dirt * 0.35);
  return seen * F + glint + day * trans * ((1.0 - shLum(F)) * (1.0 - dirt * 0.6)) + dust;
}
`;
