

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { passOf } from '../../../../core/prepare-pass.ts';

type N = any;
const T: N = TSL;
const { float, max, min, mix, clamp, dot, smoothstep } = T;

const GIRTH = 0.13, REACH = 0.07;
const ARM_THICK = 0.025;

const u4 = () => T.uniform(new THREE.Vector4(0, 0, 1e4, 0)).setGroup(T.renderGroup);
const A = [u4(), u4()], B = [u4(), u4()];
const far = T.uniform(-1).setGroup(T.renderGroup);

interface Holder { object: THREE.Object3D; ends: THREE.Vector3[]; camera: THREE.Camera | null }
let holder: Holder | null = null;
const tmp = new THREE.Vector3();

const drawn = (o: THREE.Object3D | null) => {
  for (; o; o = o.parent) { if (!o.visible) return false; if ((o as THREE.Scene).isScene) return true; }
  return false;
};

function refresh() {
  const h = holder;
  if (!h || !h.camera || !drawn(h.object)) return false;
  let most = 0;
  for (let s = 0; s < 2; s++) {
    tmp.copy(h.ends[s * 2]).applyMatrix4(h.camera.matrixWorldInverse);
    A[s].value.set(tmp.x, tmp.y, tmp.z, 0); most = Math.max(most, -tmp.z);
    tmp.copy(h.ends[s * 2 + 1]).applyMatrix4(h.camera.matrixWorldInverse);
    B[s].value.set(tmp.x, tmp.y, tmp.z, 0); most = Math.max(most, -tmp.z);
  }
  far.value = most + GIRTH;
  return true;
}

export function holdHalo(object: THREE.Object3D): Holder {
  return { object, ends: [0, 1, 2, 3].map(() => new THREE.Vector3()), camera: null };
}
export function showHalo(h: Holder, camera: THREE.Camera) { h.camera = camera; holder = h; }
export function dropHalo(h: Holder) { if (holder === h) holder = null; }

let armed = false;
let wanted = false;

export function expectArms() { wanted = true; }

const withArms = (body: () => N): N => T.Fn(() => {
  armed = true;
  try { return body(); } finally { armed = false; }
})();

export function armPass(pass: N, body: () => N): N {
  const quad = pass?._quadMesh;
  if (!quad) return pass;
  const plain = quad.material, draw = pass.updateBefore;
  let twin: N = null, other: N = null, ready = false;
  const make = () => {
    other = new THREE.NodeMaterial();
    other.name = plain.name; other.contextNode = plain.contextNode; other.fragmentNode = withArms(body);
    twin = new THREE.QuadMesh(other);
  };
  const prepare = (r: N) => {
    make();
    if (!wanted || !passOf(r) || !r.backend?.isWebGPUBackend || !r.compileAsync) { ready = true; return; }
    let lent: N = null;
    twin.render({ render: () => { lent = other.vertexNode; } });
    other.vertexNode = lent;
    setTimeout(() => {
      const U = (THREE as N).RendererUtils, state = U.resetRendererState(r, {});
      r.setRenderTarget(pass.renderTarget);
      let done: Promise<unknown>;
      try { done = r.compileAsync(twin, twin.camera); } catch { done = Promise.resolve(); } finally { U.restoreRendererState(r, state); }
      const ok = () => { ready = true; };
      done.then(ok, ok);
    }, 0);
  };
  pass.updateBefore = function (f: N) {
    if (!other && (wanted || holder) && plain.fragmentNode) prepare(f.renderer);
    const on = ready && holder !== null && refresh();
    if (on) other.contextNode = plain.contextNode;
    quad.material = on ? other : plain;
    return draw.call(this, f);
  };
  return pass;
}

function onArm(q: N): N {
  let out: N = float(0);
  for (let s = 0; s < 2; s++) {
    const ab = B[s].xyz.sub(A[s].xyz), aq = q.sub(A[s].xyz);
    const t = clamp(dot(aq, ab).div(max(dot(ab, ab), 1e-6)), 0, 1), off = aq.sub(ab.mul(t));
    out = max(out, smoothstep(GIRTH * GIRTH, GIRTH * GIRTH * 0.6, dot(off, off)));
  }
  return out;
}

export function armSample(p: N, off: N): N {
  if (!armed) return null;
  const out = float(0).toVar();
  T.If(p.z.add(off.z).negate().lessThan(far), () => { out.assign(onArm(p.add(off))); });
  return out;
}

export const armWeight = (w: N, k: N, l: () => N): N => (k ? w.mul(mix(float(1), smoothstep(REACH, REACH * 0.25, l()).mul(0.6), k)) : w);
export const armThick = (thick: N, k: N): N => (k ? mix(thick, min(thick, ARM_THICK), k) : thick);
export const armJoin = (j: N, k: N): N => (k ? j.mul(k.oneMinus()) : j);
export const armShadow = (c: N, p: N, off: () => N, t: N): N => (armed ? c.mul(mix(float(1), smoothstep(0.06, 0.015, t), armSample(p, off()))) : c);
