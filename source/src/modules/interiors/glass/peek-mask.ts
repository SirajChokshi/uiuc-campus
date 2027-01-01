
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { along, front, pointOf, rise, sameLean, type Opening } from './peek-opening.ts';
import { arriving } from '../popin/turns-dissolve.ts';

type N = any;
const T: N = TSL;

const SLOTS = 4;
export const EACH = 64;
const SLACK = 0.15;
const FRONT = 0.1;

const rows = Array.from({ length: SLOTS * EACH * 2 }, () => new THREE.Vector4());
const table = T.uniformArray(rows, 'vec4').setGroup(T.renderGroup);
const taken: (Mask | null)[] = new Array(SLOTS).fill(null);

const graphs: N[] = [];
export function maskGraph(lean = false): N {
  const g = +lean;
  if (graphs[g]) return graphs[g];
  return (graphs[g] = T.Fn(() => {
    const range = T.materialReference('peekMask', 'vec2'), eye = T.cameraPosition, ray = T.positionWorld.sub(eye).toVar(), seen = T.float(0).toVar();
    T.Loop({ start: T.int(range.x), end: T.int(range.y), type: 'int', name: 'pw' }, ({ pw }: N) => {
      const a = table.element(pw.mul(2)).toVar(), b = table.element(pw.mul(2).add(1)).toVar();
      const cs = lean ? T.length(b.xy).toVar() : null, sn = lean ? T.sqrt(T.max(T.float(1).sub(cs.mul(cs)), 0)).mul(T.sign(b.z)).toVar() : null, n = lean ? b.xy.div(cs).toVar() : b.xy;
      const rel = eye.sub(a.xyz).toVar(), from = (lean ? T.dot(rel.xz, n).mul(cs).add(rel.y.mul(sn)) : T.dot(rel.xz, n)).toVar(), go = (lean ? T.dot(ray.xz, n).mul(cs).add(ray.y.mul(sn)) : T.dot(ray.xz, n)).toVar();
      const t = from.negate().div(T.min(go, -1e-4)).toVar(), hit = rel.add(ray.mul(t)).toVar();
      const u = hit.z.mul(n.x).sub(hit.x.mul(n.y)), up = lean ? hit.y.mul(cs).sub(T.dot(hit.xz, n).mul(sn)) : hit.y;
      const inside = go.lessThan(0).and(from.add(go).lessThan(FRONT)).and(T.abs(u).lessThan(a.w)).and(T.abs(up).lessThan(lean ? T.abs(b.z) : b.z));
      T.If(inside, () => { seen.assign(1); T.Break(); });
    });
    return seen.greaterThan(0.5).and(arriving(table.element(T.int(range.x).mul(2).add(1)).w.oneMinus()));
  })());
}

export function merged(O: Opening[]): Opening[] {
  const out = O.map((o) => ({ ...o, c: [...o.c] as Opening['c'] }));
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < out.length && !again; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      if (a.n[0] * b.n[0] + a.n[1] * b.n[1] < 0.9995 || !sameLean(a, b) || Math.abs(front(a, b.c[0], b.c[1], b.c[2])) > 0.1) continue;
      const u = along(a, b.c[0], b.c[2]), v = rise(a, b.c[0], b.c[1], b.c[2]);
      const u0 = Math.min(-a.hw, u - b.hw), u1 = Math.max(a.hw, u + b.hw), v0 = Math.min(-a.hh, v - b.hh), v1 = Math.max(a.hh, v + b.hh);
      const stack = Math.abs(u) < 0.1 && Math.abs(a.hw - b.hw) < 0.1 && Math.abs(v) - a.hh - b.hh < 0.4;
      const row = Math.abs(v) < 0.1 && Math.abs(a.hh - b.hh) < 0.1 && Math.abs(u) - a.hw - b.hw < 0.3;
      if (!stack && !row) continue;
      const mu = (u0 + u1) / 2;
      out[i] = { ...a, c: pointOf(a, mu, (v0 + v1) / 2), hw: (u1 - u0) / 2, hh: (v1 - v0) / 2 };
      out.splice(j, 1); again = true; break;
    }
  }
  return out;
}

export class Mask {
  readonly range = new THREE.Vector2();
  private held = 0;
  private O: Opening[]; private slot = -1; private at = new THREE.Vector3(Infinity, 0, 0); private owner: THREE.Object3D;
  constructor(O: Opening[], owner: THREE.Object3D) { this.O = merged(O); this.owner = owner; }
  private fill() {
    const first = this.slot * EACH, n = Math.min(EACH, this.O.length);
    for (let i = 0; i < n; i++) {
      const o = this.O[i];
      rows[(first + i) * 2].set(o.c[0], o.c[1], o.c[2], o.hw + SLACK);
      if (o.lean) rows[(first + i) * 2 + 1].set(o.n[0] * o.lean[0], o.n[1] * o.lean[0], (o.hh + SLACK) * Math.sign(o.lean[1]), this.held);
      else rows[(first + i) * 2 + 1].set(o.n[0], o.n[1], o.hh + SLACK, this.held);
    }
    this.range.set(first, first + n);
  }
  update(eye: THREE.Vector3) {
    if (this.slot < 0) {
      let i = taken.indexOf(null);
      if (i < 0) { i = taken.findIndex((m) => !m!.owner.parent?.parent); if (i < 0) return; taken[i]!.release(); }
      taken[i] = this; this.slot = i; this.at.x = Infinity;
    }
    if (eye.distanceToSquared(this.at) < 4) return;
    this.at.copy(eye);
    const d = (o: Opening) => (o.c[0] - eye.x) ** 2 + (o.c[1] - eye.y) ** 2 + (o.c[2] - eye.z) ** 2 + (front(o, eye.x, eye.y, eye.z) > 0 ? 0 : 1e6);
    this.O.sort((a, b) => d(a) - d(b));
    this.fill();
  }
  fade(share: number) {
    if (1 - share === this.held) return;
    this.held = 1 - share;
    if (this.slot >= 0) for (let i = this.range.x; i < this.range.y; i++) rows[i * 2 + 1].w = this.held;
  }
  release() { if (this.slot >= 0) taken[this.slot] = null; this.slot = -1; this.range.set(0, 0); }
}

export function maskShell(object: THREE.Object3D, O: Opening[]) {
  const mask = new Mask(O, object);
  object.traverse((o) => {
    const m = (o as THREE.Mesh).material as (THREE.NodeMaterial & { peekMask?: THREE.Vector2 }) | undefined;
    if (!m?.isNodeMaterial) return;
    m.peekMask = mask.range; m.maskNode = maskGraph(O.some((w) => w.lean));
  });
  return mask;
}
