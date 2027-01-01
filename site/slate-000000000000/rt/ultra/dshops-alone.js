// Without r-refl, shop glass under gi runs the same code as with it, against a source that covers nothing.
// Traced and fallback reflections then share one path through the glass optics, and changes there reach both.
import { shopWGSL } from './r-refl-glass-shop.js';
import { liftShop } from './r-refl-glass-lift.js';
import { balanceWGSL, glassOn } from './r-glass-balance.js';

const NONE = /* wgsl */`
struct ReflHit { rad: vec3f, cover: f32, dist: f32 };
fn reflOn() -> bool { return true; }
fn reflCover(p: vec3f) -> f32 { return 0.0; }
fn reflTrace(p: vec3f, R: vec3f, rough: f32, spread: f32) -> ReflHit { return ReflHit(vec3f(0.0), 0.0, 0.0); }
fn reflRadiance(p: vec3f, R: vec3f, rough: f32) -> vec3f { return vec3f(0.0); }
fn reflFast(p: vec3f, R: vec3f, rough: f32) -> vec3f { return vec3f(0.0); }
fn reflEither(p: vec3f, R: vec3f, rough: f32, spread: f32, fast: bool) -> ReflHit { return ReflHit(vec3f(0.0), 0.0, 0.0); }
fn reflSkip() {}
`;

/** make(Q, on, K) is the shops shader. The stand-in takes names of its own, apart from the optics. */
export function alone(make, Q, on, K) {
  const code = NONE + (glassOn() ? balanceWGSL({ on: () => 'true', gi: true }) : liftShop(shopWGSL({ on: () => 'true', gi: true }))) + make({ ...Q, refl: true, either: true, wide: true }, on, K);
  return code.replace(/\b(refl(?:On|Cover|Trace|Radiance|Fast|Either|Skip)|ReflHit)\b/g, 'shopsNo_$1');
}
