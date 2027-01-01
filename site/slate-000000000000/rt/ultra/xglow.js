// xglow: calmer lawn seen toward the sun.
// r-leaf-plants.js builds this into its turf response. ?xglow=0 leaves it out; ?plants=glow:0.5,glare:0.4 tunes it.
//
// Toward the sun leafPlTurf adds a yellow glow through the blades and a Fresnel sheen that treats lawn as one flat
// sheet. Together they turned sunlit lawn bright yellow, most of all at a distance. Real turf hides much of that
// sheen between its blades, and the game gives its turf a low reflectance. Here less of both is kept as the view
// turns to the sun, and the sheen left takes some of the grass's colour. Sideways and with the sun behind nothing
// changes.

export const GLOW = {
  glow: 0.5,      // share of the yellow glow through the blades kept
  glare: 0.45,    // share of the sheen kept toward the sun
  glareTint: 0.4, // how far that sheen takes the colour of the grass
};

export const glowOn = (Q) => Q?.get('xglow') !== '0';

/** Rewrites the turf response. Returns the code unchanged when its shape is unknown. */
export function glowTurf(code, K_) {
  const steps = [
    ['vec3f(1.25, 1.1, 0.55) * (f3 * 0.3)', `vec3f(1.25, 1.1, 0.55) * (f3 * 0.3 * ${K_('glow')})`],
    ['+ shU.light.rgb * gloss) * (nl * vis / SH_PI);', '+ xglowSheen(shU.light.rgb * gloss, lit, fw * green)) * (nl * vis / SH_PI);'],
  ];
  if (!steps.every(([x]) => code.includes(x))) return code;
  let out = code;
  for (const [x, y] of steps) out = out.replace(x, () => y);
  return /* wgsl */`
/** Sheen g over grass returning body, calmed as the view turns to the sun. */
fn xglowSheen(g: vec3f, body: vec3f, toward: f32) -> vec3f {
  let k = smoothstep(0.1, 0.7, toward);
  let tinted = body * (shLum(g) / max(shLum(body), 1e-5));
  return mix(g, tinted, ${K_('glareTint')} * k) * mix(1.0, ${K_('glare')}, k);
}
` + out;
}
