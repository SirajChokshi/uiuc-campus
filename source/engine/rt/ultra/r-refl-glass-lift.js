


const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const LIFT = {
  shop: [0.22, 0.7], up: [0.26, 0.7], clear: [0.2, 0.6],
  turn: [0.1, 0.75],
  reach: [12, 35],
  top: 0.26, colour: 0.85,
  soft: 1.0, softClear: 2.5,
};

const softWGSL = (L) => `var<private> reflSoft: f32 = ${fl(L.soft)};\nconst REFL_SOFT_CLEAR = ${fl(L.softClear)};\n`;

export function liftShop(code, L = LIFT) {
  const at = 'fn reflShopAt(p: vec3f, n: vec3f) {', one = 'fn reflShop(rad: vec3f, inside: vec3f, cosv: f32, kind: u32) -> vec3f {', two = 'fn reflShopClear(rad: vec3f, cosv: f32, body: f32) -> vec4f {';
  if (![at, one, two].every((s) => code.includes(s))) return softWGSL(L) + code;
  const pair = (a) => `vec2f(${fl(a[0])}, ${fl(a[1])})`;
  return softWGSL(L) + code.replace(at, `${at} reflLiftAt(p);`).replace(one, one.replace('reflShop(', 'reflShopBase(')).replace(two, two.replace('reflShopClear(', 'reflShopClearBase(')) +  `
var<private> reflLiftK: f32 = 0.0;
fn reflLiftAt(p: vec3f) {
  // By day only: after dark the balance stays as tuned.
  reflLiftK = smoothstep(${fl(L.reach[0])}, ${fl(L.reach[1])}, distance(p, shU.eye.xyz)) * smoothstep(0.1, 0.2, shLum(shU.amb.rgb));
}
/** What \`had\` lacks of the least light a pane mirroring rad gives back. */
fn reflLift(rad: vec3f, cosv: f32, share: vec2f, had: vec3f) -> vec3f {
  if (reflLiftK <= 0.0) { return vec3f(0.0); }
  let l = max(shLum(rad), 1e-4);
  let k = mix(share.x, share.y, smoothstep(${fl(L.turn[0])}, ${fl(L.turn[1])}, 1.0 - saturate(cosv)));
  let c = reflShopEase(max(mix(vec3f(l), rad, ${fl(L.colour)}), vec3f(0.0)) * k, ${fl(L.top)});
  let want = shLum(c);
  return c * (max(want - shLum(had), 0.0) / max(want, 1e-5) * reflLiftK);
}
fn reflShop(rad: vec3f, inside: vec3f, cosv: f32, kind: u32) -> vec3f {
  let c = reflShopBase(rad, inside, cosv, kind);
  return c + reflLift(rad, cosv, select(${pair(L.shop)}, ${pair(L.up)}, kind == 1u), c);
}
fn reflShopClear(rad: vec3f, cosv: f32, body: f32) -> vec4f {
  let g = reflShopClearBase(rad, cosv, body);
  let c = reflLift(rad, cosv, ${pair(L.clear)}, g.rgb);
  return vec4f(g.rgb + c, saturate(g.a + (1.0 - g.a) * saturate(shLum(c) / max(shLum(rad), 1e-3))));
}
`;
}
