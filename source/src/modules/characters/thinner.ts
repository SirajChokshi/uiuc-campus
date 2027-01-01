import * as THREE from 'three/webgpu';
import { edgeFor, fineLook } from './climb/player/thrift.ts';
import { movingOf } from './climb/pose/drape/moving.ts';
import type { Cut, Indices } from './crowds/simplify.ts';
import { HEAD, JAW, fing, hand } from './rig.ts';

const HEAVY = 6000;
const LINGER = 8000;
const USUAL = [4, 8];
const HERO_FROM = [2.4, 6], HERO_STRAY = [0.0012, 0.0025];

const FINE = new Uint8Array(256);
for (const b of [HEAD, JAW, hand(0), fing(0), hand(1), fing(1)]) FINE[b] = 1;

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Forms = (Indices | null)[];
interface Made { seen: (THREE.BufferGeometry | null)[] }
const made = new WeakMap<THREE.BufferGeometry, Made | null>();
const whole = new WeakMap<THREE.BufferGeometry, { of: THREE.BufferGeometry; k: number }>();
const shades = new WeakMap<THREE.BufferGeometry, THREE.BufferAttribute>();

let worker: Worker | null | undefined, next = 0, idle: ReturnType<typeof setTimeout> | undefined;
let running: { id: number; g: THREE.BufferGeometry } | null = null;
const queue: THREE.BufferGeometry[] = [];

function stop() { worker?.terminate(); worker = undefined; running = null; }
function start() {
  try {
    const w = (worker = new Worker(new URL('./crowds/worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e: MessageEvent<{ id: number; out: Forms }>) => {
      if (!running || running.id !== e.data.id) return;
      const { g } = running; running = null;
      adopt(g, e.data.out);
      pump();
    };
    w.onerror = (e) => { e.preventDefault(); stop(); worker = null; queue.length = 0; };
  } catch { worker = null; }
}
function pump() {
  while (!running && queue.length) {
    if (worker === undefined) start();
    if (!worker) { queue.length = 0; return; }
    const g = queue.shift()!, cut = cutOf(g);
    if (!cut) continue;
    clearTimeout(idle);
    running = { id: next++, g };
    const moved = [cut.index, cut.pos, cut.look!.normal, cut.look!.uv, cut.look!.surf, cut.look!.fine].flatMap((a) => (a ? [a.buffer as ArrayBuffer] : []));
    worker.postMessage({ id: running.id, cut }, moved);
  }
  if (!running && worker) { clearTimeout(idle); idle = setTimeout(stop, LINGER); (idle as { unref?(): void }).unref?.(); }
}

const inner = (a: Attr) => (a as THREE.InterleavedBufferAttribute).data as THREE.InterleavedBuffer | undefined;
function readable(a: Attr | null | undefined): a is Attr {
  if (!a) return false;
  const b = inner(a), array = b ? b.array : a.array;
  return !!array && array.length >= a.count * (b ? b.stride : a.itemSize);
}
function copy(a: Attr, k: number): Float32Array {
  const n = a.count;
  if (!inner(a) && a.array instanceof Float32Array && a.itemSize === k && !a.normalized) return a.array.slice(0, n * k);
  const out = new Float32Array(n * k), w = Math.min(k, a.itemSize);
  for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) out[i * k + c] = a.getComponent(i, c);
  return out;
}
function fineness(B: Attr, also?: Uint8Array) {
  const n = B.count, out = new Uint8Array(n), k = B.itemSize, a = B.array;
  if (!inner(B) && !B.normalized) for (let i = 0; i < n; i++) out[i] = FINE[a[i * k]] ?? 0;
  else for (let i = 0; i < n; i++) out[i] = FINE[B.getX(i)] ?? 0;
  if (also?.length === n) for (let i = 0; i < n; i++) out[i] |= also[i];
  return out;
}
function cutOf(g: THREE.BufferGeometry): Cut | null {
  const { position: P, normal: N, uv: U, aBones: B, aSurf } = g.attributes, I = g.index, S = aSurf?.itemSize === 4 ? aSurf : undefined;
  if (!readable(I) || !readable(P) || !readable(N) || !readable(U) || !readable(B) || (S && !readable(S))) return null;
  const from = (I.array as THREE.TypedArray).subarray(0, Math.min(I.count, g.drawRange.count));
  const index = from instanceof Uint16Array ? from.slice() : Uint32Array.from(from);
  const hero = g.userData.player ? { stray: HERO_STRAY, shell: g.userData.surf === 'hair' } : undefined;
  return { index, pos: copy(P, 3), look: { normal: copy(N, 3), uv: copy(U, 2), surf: S && copy(S, 4), fine: fineness(B, movingOf(g)), metres: g.userData.metresPerUv }, ...(hero && { hero }) };
}

function lend(g: THREE.BufferGeometry, index: Indices) {
  const c = new THREE.BufferGeometry();
  c.attributes = g.attributes; c.userData = g.userData;
  c.setIndex(new THREE.BufferAttribute(index, 1));
  c.boundingSphere = g.boundingSphere; c.boundingBox = g.boundingBox; c.name = g.name;
  return c;
}
function release(c: THREE.BufferGeometry) {
  c.dispose();
  c.index?.dispose();
}

function adopt(g: THREE.BufferGeometry, [cast, ...seen]: Forms) {
  if (!cast && !seen.some(Boolean)) return;
  const c = cast ? new THREE.BufferAttribute(cast, 1) : null, own: THREE.BufferGeometry[] = [];
  if (c) shades.set(g, c);
  let last: THREE.BufferGeometry | null = null;
  made.set(g, { seen: seen.map((s, k) => {
    if (!s) return last;
    last = lend(g, s); own.push(last);
    if (c) shades.set(last, c);
    whole.set(last, { of: g, k });
    return last;
  }) });
  g.addEventListener('dispose', () => {
    c?.dispose();
    for (const f of own) release(f);
  });
}

function fits(g: THREE.BufferGeometry, m: THREE.Material) {
  const { position, normal, uv, aBones } = g.attributes, I = g.index, surf = g.userData.surf;
  if (g.userData.player && surf === 'hair' && g.userData.shell && I && I.count >= HEAVY * 3 && aBones && uv && normal && !m.transparent && !g.groups.length) return readable(I) && readable(position) && readable(normal) && readable(uv);
  if (!g.userData.shared || (surf !== undefined && surf !== 'body') || !I || I.count < HEAVY * 3 || g.groups.length || !aBones || !uv || !normal) return false;
  if (surf === undefined && /hair|brow|lash|beard|strand|eye|cornea|iris/i.test(m.name ?? '')) return false;
  return !m.transparent && !(m.alphaTest > 0) && !m.alphaToCoverage && readable(I) && readable(position) && readable(normal) && readable(uv);
}

function formsOf(g: THREE.BufferGeometry, m: THREE.Material): Made | null {
  const have = made.get(g);
  if (have !== undefined) return have;
  made.set(g, null);
  if (typeof Worker === 'undefined' || worker === null || Array.isArray(m) || !fits(g, m)) return null;
  queue.push(g);
  if (!running && queue.length === 1) setTimeout(pump, 0);
  return null;
}

let scale = 1;
const eye = new THREE.Vector3();
export function setScale(cam: THREE.Camera) {
  const f = cam.projectionMatrix.elements[5];
  eye.setFromMatrixPosition(cam.matrixWorld);
  scale = (cam as THREE.PerspectiveCamera).isPerspectiveCamera && f > 0 ? Math.min(1, 1.732 / f) : 1;
}

function thinAhead(group: THREE.Object3D) {
  for (const o of group.children) { const m = o as THREE.Mesh; if (m.isMesh) formsOf(whole.get(m.geometry)?.of ?? m.geometry, m.material as THREE.Material); }
}

export function thinFor(group: THREE.Object3D, d: number) {
  const hero = fineLook(group), FROM = hero ? HERO_FROM : USUAL;
  if (hero) { const e = group.matrixWorld.elements; d = Math.hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z); }
  d *= scale;
  if (hero) { thinAhead(group); edgeFor(group, d); }
  if (d < FROM[0] && !group.userData.thin) return;
  let any = false;
  for (const o of group.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh) continue;
    const now = whole.get(m.geometry), g = now?.of ?? m.geometry;
    let k = -1;
    for (let i = 0; i < FROM.length; i++) if (d >= FROM[i] * (now && now.k >= i ? 0.85 : 1)) k = i;
    const to = (k >= 0 && formsOf(g, m.material as THREE.Material)?.seen[k]) || g;
    if (to !== m.geometry) m.geometry = to;
    any ||= to !== g;
  }
  group.userData.thin = any;
}

let drawn: THREE.BufferGeometry | null = null, seenAs: THREE.BufferAttribute | null = null;
const unshade = () => { if (drawn) { drawn.index = seenAs; drawn = seenAs = null; } };
const shade: THREE.Mesh['onBeforeShadow'] = (_r, _o, _c, _s, g) => {
  if (drawn) unshade();
  const c = shades.get(g);
  if (!c) return;
  drawn = g; seenAs = g.index; g.index = c;
};

export function lighten(m: THREE.Mesh) {
  if (m.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow) return;
  formsOf(whole.get(m.geometry)?.of ?? m.geometry, m.material as THREE.Material);
  if (shades.has(m.geometry)) { m.onBeforeShadow = shade; m.onAfterShadow = unshade; }
}
