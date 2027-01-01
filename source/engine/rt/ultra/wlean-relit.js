





const LEAN = '../gc/lean-refl.js';
let found;
const old = new WeakSet();

export async function leanReady(app, M) {
  if (!app.switch) return true;
  const ok = await (found ??= import(LEAN).then((m) => m.LEAN_RELIT >= 1, () => true));
  if (!ok) old.add(M);
  return ok;
}
export const isOld = (M) => old.has(M);

const SQUARE = 8 * 2 ** 27, LEAFY = SQUARE + 2 ** 31;

export const leanWGSL = () =>  `
fn reflLeanRelit(c: vec4f, layer: i32, at: vec2f, q: vec3f, n: vec3f, leafy: bool) -> vec3f {
  let side = select(select(3, 2, n.z < 0.0), select(1, 0, n.x < 0.0), abs(n.x) > 0.5);
  let kind = select(side, select(4, 5, leafy), n.y > 0.5);
  return reflRelight(c, layer, at, q, kind, select(${SQUARE}u, ${LEAFY}u, leafy), 4.0, false);
}
`;
