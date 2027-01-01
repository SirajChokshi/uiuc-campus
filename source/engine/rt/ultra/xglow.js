




export const GLOW = {
  glow: 0.5,
  glare: 0.45,
  glareTint: 0.4,
};

export const glowOn = (Q) => Q?.get('xglow') !== '0';

export function glowTurf(code, K_) {
  const steps = [
    ['vec3f(1.25, 1.1, 0.55) * (f3 * 0.3)', `vec3f(1.25, 1.1, 0.55) * (f3 * 0.3 * ${K_('glow')})`],
    ['+ shU.light.rgb * gloss) * (nl * vis / SH_PI);', '+ xglowSheen(shU.light.rgb * gloss, lit, fw * green)) * (nl * vis / SH_PI);'],
  ];
  if (!steps.every(([x]) => code.includes(x))) return code;
  let out = code;
  for (const [x, y] of steps) out = out.replace(x, () => y);
  return  `
/** Sheen g over grass returning body, calmed as the view turns to the sun. */
fn xglowSheen(g: vec3f, body: vec3f, toward: f32) -> vec3f {
  let k = smoothstep(0.1, 0.7, toward);
  let tinted = body * (shLum(g) / max(shLum(body), 1e-5));
  return mix(g, tinted, ${K_('glareTint')} * k) * mix(1.0, ${K_('glare')}, k);
}
` + out;
}
