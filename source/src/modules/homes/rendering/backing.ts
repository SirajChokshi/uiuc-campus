
import * as THREE from 'three/webgpu';
import { castReach } from '../../../core/shadow-reach.ts';
import type { Ctx } from '../../../core/types.ts';
import { roleOf } from '../hifi-spec.ts';

const LEAST = 0.25;
const MOST = 12000;
const PUSH = 0.15;
const NAME = 'shadow_backing';

let mat: THREE.MeshBasicNodeMaterial | null = null;
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3();

export function backShell(root: THREE.Object3D, pane: (m: THREE.Material) => boolean, skip: (o: THREE.Object3D) => boolean, unlit: (o: THREE.Object3D) => boolean = () => false) {
  if (root.children.some((c) => c.name === NAME)) return;
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), pos: number[] = [];
  const put = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const walk = (o: THREE.Object3D, off = false) => {
    if (!o.visible || skip(o)) return;
    off ||= unlit(o);
    for (const c of o.children) walk(c, off);
    const m = o as THREE.Mesh, g = m.geometry, s = m.material as THREE.Material;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !g?.attributes.position || !s || Array.isArray(s)) return;
    if (s.userData.castShadow === false || s.transparent || s.alphaTest > 0 || s.shadowSide != null) return;
    const whole = off || !m.castShadow;
    if (whole ? !pane(s) : s.side !== THREE.FrontSide) return;
    M.multiplyMatrices(inv, m.matrixWorld);
    const P = g.attributes.position, I = g.index, n = (I ?? P).count, flip = M.determinant() < 0;
    for (let i = 0; i + 2 < n && pos.length < MOST * 9; i += 3) {
      A.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(M);
      B.fromBufferAttribute(P, I ? I.getX(i + 1) : i + 1).applyMatrix4(M);
      C.fromBufferAttribute(P, I ? I.getX(i + 2) : i + 2).applyMatrix4(M);
      if (U.subVectors(B, A).cross(V.subVectors(C, A)).length() / 2 < LEAST) continue;
      const b = flip ? C : B, c = flip ? B : C;
      put(A, c, b);
      if (whole) put(A, b, c);
    }
  };
  walk(root);
  if (!pos.length) return;

  mat ??= new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.instanceCount = 0;
  const c = new THREE.Mesh(g, mat);
  c.name = NAME; c.castShadow = true; c.receiveShadow = false; c.matrixAutoUpdate = false;
  c.raycast = () => {};
  let push = PUSH;
  c.onBeforeShadow = (_r, _o, cam) => { g.instanceCount = 1; push = Math.max(PUSH, 2 * (castReach(cam)?.texel ?? 0)); };
  c.onBeforeRender = (_r, _s, light) => {
    if (!g.instanceCount) return;
    const e = light.matrixWorld.elements, w = c.matrixWorld.copy(root.matrixWorld).elements;
    w[12] -= e[8] * push; w[13] -= e[9] * push; w[14] -= e[10] * push;
  };
  c.onAfterShadow = () => { g.instanceCount = 0; c.matrixWorld.copy(root.matrixWorld); };
  root.add(c);
}

export function dropBacking(root: THREE.Object3D) {
  const c = root.children.find((o) => o.name === NAME) as THREE.Mesh | undefined;
  if (c) { c.removeFromParent(); c.geometry.dispose(); }
}

const pane = (m: THREE.Material) => roleOf(m.name, { clear: false, extras: m.userData }) === 'window';

const off = (n: THREE.Object3D) => n.userData.castShadow === false;
function proxied(o: THREE.Object3D): boolean {
  return String(o.userData.name ?? o.name).startsWith('shadow_proxy') || o.children.some(proxied);
}

export function backHome(ctx: Pick<Ctx, 'renderer'>, o: THREE.Object3D, doors: readonly { node: string }[], distant = false) {
  if (!ctx.renderer?.shadowMap?.enabled) return;
  const inner = o.getObjectByName('interior'), moving = new Set(doors.map((d) => d.node));
  const close = distant && !proxied(o);
  backShell(o, pane, (n) => n === inner || moving.has(n.name) || (!close && off(n)), close ? off : undefined);
  const gone = () => { o.removeEventListener('removed', gone); dropBacking(o); };
  o.addEventListener('removed', gone);
}
