// The relighting that gc-lean's short lookup into the reflection grid (rt/gc/lean-refl.js) calls.
//
// Contract, version 1. r-refl defines in its WGSL
//   fn reflLeanRelit(c: vec4f, layer: i32, at: vec2f, q: vec3f, n: vec3f, leafy: bool) -> vec3f
// and returns the relit, premultiplied radiance of one tap. `layer` and `at` place the tap in the atlas and q is
// the hit. n is the axis a wall faces, or (0, 1, 0) on the ground and on tree cards; leafy marks foliage.
// A lean-refl.js that calls this function exports LEAN_RELIT = 1 and reads nothing inside reflRelight, so
// relighting can change here alone.
//
// Where the installed lean-refl.js predates the contract, r-refl keeps the relighting that one recognizes.

// Held in a constant, which the bundler follows where the file exists.
const LEAN = '../gc/lean-refl.js';
let found;
const old = new WeakSet();

/** Settles whether the grid M may use the current relighting: without gc-lean, or with one that takes r-refl's. */
export async function leanReady(app, M) {
  // gc-lean runs only in an engine with switches.
  if (!app.switch) return true;
  const ok = await (found ??= import(LEAN).then((m) => m.LEAN_RELIT >= 1, () => true));
  if (!ok) old.add(M);
  return ok;
}
/** Whether the grid M keeps the earlier relighting, so that an older gc-lean keeps its short lookup. */
export const isOld = (M) => old.has(M);

// A slab square to its axis (turn 8 in bits 27..30), and the same marked leafy.
const SQUARE = 8 * 2 ** 27, LEAFY = SQUARE + 2 ** 31;

/**
 * The hook. It hands the tap to reflRelight, so that whatever r-refl or another plugin changes there holds for
 * both lookups. A cheaper body can take its place here.
 */
export const leanWGSL = () => /* wgsl */`
fn reflLeanRelit(c: vec4f, layer: i32, at: vec2f, q: vec3f, n: vec3f, leafy: bool) -> vec3f {
  let side = select(select(3, 2, n.z < 0.0), select(1, 0, n.x < 0.0), abs(n.x) > 0.5);
  let kind = select(side, select(4, 5, leafy), n.y > 0.5);
  return reflRelight(c, layer, at, q, kind, select(${SQUARE}u, ${LEAFY}u, leafy), 4.0, false);
}
`;
