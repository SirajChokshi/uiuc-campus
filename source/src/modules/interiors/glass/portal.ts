
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { FrontGlass } from '../../signage/glass/fronts.ts';

type N = any;
const T: N = TSL;

export const MOST_PORTALS = 4;
const SLOTS = 24;
const W = 384, H = 96;
const GAP = 0.003, SLAB = 0.2, HALF = 5;

const rows = Array.from({ length: SLOTS * 3 }, () => new THREE.Vector4());
const table: N = T.uniformArray(rows, 'vec4').setGroup(T.renderGroup);
const used = new Array<boolean>(SLOTS / MOST_PORTALS).fill(false);

const cells = new Uint16Array(W * H * SLOTS);
let mask: THREE.DataTexture | null = null;
function maskTexture() {
  if (mask) return mask;
  mask = new THREE.DataTexture(cells, W, H * SLOTS, THREE.RedFormat, THREE.HalfFloatType);
  mask.magFilter = mask.minFilter = THREE.NearestFilter; mask.generateMipmaps = false; mask.needsUpdate = true;
  return mask;
}

let graph: { mask: N; depth: N } | null = null;
export function portalGraph(lift: N) {
  if (graph) return graph;
  const first = T.int(T.materialReference('portal', 'vec2').x.add(0.5)), tex = T.texture(maskTexture());
  const seen = T.Fn(() => {
    const E = T.cameraPosition, ray = T.positionWorld.sub(E).toVar(), near = T.float(1e9).toVar(), share = T.float(1).toVar();
    T.Loop({ start: T.int(0), end: T.int(MOST_PORTALS), type: 'int', name: 'portal' }, ({ portal }: N) => {
      const i = first.add(portal).mul(3), A = table.element(i).toVar(), B = table.element(i.add(1)).toVar(), C = table.element(i.add(2)).toVar();
      const o = E.sub(A.xyz).toVar(), de = T.dot(o.xz, B.xy).toVar(), run = T.dot(ray.xz, B.xy).negate().toVar();
      T.If(C.x.greaterThan(0).and(de.greaterThan(0.05)).and(run.greaterThan(1e-3)), () => {
        const side = T.vec2(B.y, B.x.negate());
        const look = (d: N) => {
          const t = de.sub(d).div(run), h = o.add(ray.mul(t));
          return T.vec2(T.dot(h.xz, side).sub(A.w).div(B.w), h.y.sub(B.z).div(C.x));
        };
        const read = (uv: N): N => tex.sample(T.vec2(uv.x.clamp(0.001, 0.999), C.y.add(uv.y.clamp(0.005, 0.995)).div(SLOTS))).level(0).r;
        const guess = read(look(C.z)).toVar();
        const d = T.select(guess.greaterThan(0.5), C.z.add(guess).sub(2), C.z).toVar();
        const uv = look(d).toVar(), m = read(uv).toVar();
        const t = de.sub(d).div(run).toVar();
        T.If(m.greaterThan(0.5).and(uv.x.greaterThan(0)).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1)).and(t.greaterThan(0)).and(t.lessThan(near)).and(run.greaterThan(de.sub(d).sub(0.6))), () => {
          near.assign(t);
          const at = de.sub(d), behind = T.max(run.sub(at).sub(lift), 0);
          const slab = d.sub(0.03).clamp(0.04, SLAB);
          share.assign(at.add(GAP).add(behind.mul(slab).div(behind.add(HALF))).div(run));
        });
      });
    });
    return T.vec2(T.select(near.lessThan(1e8), 1, 0), share);
  })().toVar();
  const z = T.positionView.z.mul(seen.y);
  const depth = T.Fn((b: N) => (b.renderer.reversedDepthBuffer ? T.viewZToReversedPerspectiveDepth : T.viewZToPerspectiveDepth)(z, T.cameraNear, T.cameraFar))();
  return (graph = { mask: seen.x.greaterThan(0.5), depth });
}

export function fillSlot(s: number, g: Pick<FrontGlass, 'front' | 'panes'>) {
  const f = g.front, P = g.panes;
  const a0 = Math.min(...P.map((p) => p.a0)) - 0.1, a1 = Math.max(...P.map((p) => p.a1)) + 0.1;
  const y0 = Math.min(...P.map((p) => p.y0)) - 0.1, y1 = Math.max(...P.map((p) => p.y1)) + 0.1;
  const w = a1 - a0, h = y1 - y0, mean = P.reduce((m, p) => m + p.d, 0) / P.length;
  rows[s * 3].set(f.x, y0, f.z, a0); rows[s * 3 + 1].set(f.nx, f.nz, 0, w); rows[s * 3 + 2].set(h, s, mean, 0);
  const base = s * W * H;
  cells.fill(0, base, base + W * H);
  for (const p of P) {
    const i0 = Math.max(0, Math.floor(((p.a0 - a0) / w) * W)), i1 = Math.min(W - 1, Math.ceil(((p.a1 - a0) / w) * W) - 1);
    const j0 = Math.max(0, Math.floor(((p.y0 - y0) / h) * H)), j1 = Math.min(H - 1, Math.ceil(((p.y1 - y0) / h) * H) - 1);
    const d = THREE.DataUtils.toHalfFloat(Math.min(3.5, Math.max(0.6, p.d - mean + 2)));
    for (let j = j0; j <= j1; j++) cells.fill(d, base + j * W + i0, base + j * W + i1 + 1);
  }
}

export function openPortal(list: FrontGlass[]): { first: number; close(): void } | null {
  const k = used.indexOf(false);
  if (k < 0) return null;
  used[k] = true;
  const first = k * MOST_PORTALS;
  for (let i = 0; i < MOST_PORTALS; i++) {
    if (list[i]) fillSlot(first + i, list[i]); else rows[(first + i) * 3 + 2].set(0, 0, 0, 0);
  }
  maskTexture().needsUpdate = true;
  return { first, close: () => { used[k] = false; } };
}
