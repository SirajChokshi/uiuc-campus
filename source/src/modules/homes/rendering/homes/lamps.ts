
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { EstateSpec } from '../../estate.ts';
import type { FloorField, Grid } from '../../hifi-field.ts';
import { shared, T, type N } from '../../hifi-reflect.ts';
import type { HifiLight } from '../../hifi-spec.ts';
import { claimRows, type FieldRows } from '../field-stack.ts';
import { eitherGain, gatherLight } from './gather.ts';
import { assign, BEAMS, fixturesOf, KINDS, smooth, warmth, type Fixture, type Listed } from './fixtures.ts';
import { laying, LOOK, moodOf, SLOTS, Spaces, type Layout } from './layout.ts';

const { vec2, vec3, float, int, max, mix, saturate, smoothstep, If } = T;

interface Api { lamps?: boolean }
interface Host { lamps: HomeLamps | null }
interface Piece { mesh: THREE.Mesh; role: string; indoor: boolean }

const LAYERS = 3;
const MOST = 2000;
const BUDGET = 2;

function glowOf(parts: Piece[]) {
  const out: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  for (const { mesh, role, indoor } of parts) {
    if (!indoor || role !== 'lamp') continue;
    const P = mesh.geometry.attributes.position, ix = mesh.geometry.index, im = mesh as THREE.InstancedMesh;
    if (!P?.array) continue;
    const count = ix ? ix.count : P.count;
    for (let q = 0; q < (im.isInstancedMesh ? im.count : 1); q++) {
      M.copy(mesh.matrixWorld);
      if (im.isInstancedMesh) { im.getMatrixAt(q, I); M.multiply(I); }
      const flip = M.determinant() < 0 ? -0.5 : 0.5;
      for (let i = 0; i + 2 < count; i += 3) {
        a.fromBufferAttribute(P, ix ? ix.getX(i) : i).applyMatrix4(M);
        b.fromBufferAttribute(P, ix ? ix.getX(i + 1) : i + 1).applyMatrix4(M);
        c.fromBufferAttribute(P, ix ? ix.getX(i + 2) : i + 2).applyMatrix4(M);
        n.subVectors(b, a).cross(c.sub(a));
        const area = n.length() / 2;
        if (area < 1e-9) continue;
        c.add(b).addScaledVector(a, 2);
        out.push(c.x / 3, c.y / 3, c.z / 3, n.x * flip, n.y * flip, n.z * flip, area);
      }
    }
  }
  return Float32Array.from(out);
}

export class HomeLamps {
  private ctx: Ctx; private api: Api; private es: EstateSpec; private G: Grid;
  private claim: FieldRows; private beams: N;
  private fields: FloorField[]; private lights: HifiLight[]; private read: Listed[]; private glow: Float32Array; private mine: number[][] | null = null;
  private done = new Set<number>(); private job: { i: number; run: Generator<void, Layout> } | null = null; private used = 0; private room: number;
  private on = shared(0);
  private seenAt = -9;

  static attach(light: object, ctx: Ctx, es: EstateSpec, fields: FloorField[], lights: HifiLight[], parts: Piece[]) {
    const api = (ctx.services.env as { host?: { shared?: { roomshome?: Api } } } | undefined)?.host?.shared?.roomshome;
    if (!api || api.lamps === undefined || !fields.length) return;

    const listed = lights.filter((l) => !l.outdoor && !l.daylight && l.power > 0);
    if (!listed.length || !es.rooms.some((r) => moodOf(r.kind) > 0)) return;
    const L = light as Host;
    L.lamps = new HomeLamps(L, ctx, api, es, fields, listed, fields[0].open ? glowOf(parts) : new Float32Array(0));
  }

  private constructor(L: Host, ctx: Ctx, api: Api, es: EstateSpec, fields: FloorField[], lights: HifiLight[], glow: Float32Array) {
    this.ctx = ctx; this.api = api; this.es = es; this.G = fields[0].G; this.fields = fields; this.lights = lights; this.glow = glow;
    this.read = lights.map((l) => ({ p: l.p, power: l.power, warm: warmth(l.color) }));
    this.room = Math.min(MOST, lights.length * 2);
    this.claim = claimRows(L, this.G.nx, this.H * LAYERS + Math.ceil((this.room * 2) / this.G.nx));
    const table = KINDS.flatMap((k) => { const B = BEAMS[k]; return [new THREE.Vector4(B.lo, B.hi, B.base, B.up), new THREE.Vector4(1 / (B.soft * B.soft), 1 / (B.range * B.range), B.wrap, 0)]; });
    this.beams = T.uniformArray(table, 'vec4').setGroup(T.renderGroup);
  }

  dispose() { this.job = null; this.glow = new Float32Array(0); this.mine = null; this.fields = []; }

  private fill(i: number, now: boolean) {
    if (this.done.has(i)) return true;
    if (this.job?.i !== i) this.job = { i, run: this.prepare(i) };
    const end = performance.now() + BUDGET;
    for (;;) {
      const r = this.job.run.next();
      if (r.done) { this.store(i, r.value); this.done.add(i); this.job = null; return true; }
      if (!now && performance.now() > end) return false;
    }
  }

  private *prepare(i: number): Generator<void, Layout> {
    const f = this.fields[i], fl = this.es.floors[i];
    yield;
    const mine = (this.mine ??= assign(this.read, this.glow)), kinds = new Map(this.es.rooms.map((r) => [r.id, r.kind]));
    yield;
    const found: { x: number; z: number; fixtures: Fixture[] }[] = [];
    for (let j = 0; j < this.lights.length; j++) {
      const l = this.lights[j];
      if (l.level !== fl.level) continue;
      found.push({ x: l.p[0], z: l.p[2], fixtures: fixturesOf(this.read[j], this.glow, mine[j], fl.y, fl.clear) });
      if (found.length % 8 === 0) yield;
    }
    yield;
    const S = new Spaces(f, (id) => kinds.get(id) ?? '');
    yield;
    return yield* laying(S, found, fl.y, fl.clear);
  }

  private store(i: number, lay: Layout) {
    const base = this.used;
    if (base + lay.fixtures.length > this.room) return;
    this.used += lay.fixtures.length;
    const { n, nx } = this.G, H = this.H, { top, stack: { W, data: d, tex } } = this.claim, h = THREE.DataUtils.toHalfFloat;
    const at = (k: number) => ((top + Math.floor(k / nx)) * W + (k % nx)) * 4;
    for (let k = 0; k < n; k++) {
      if (!(lay.info[k * 4 + 2] > 0)) continue;
      const c0 = i * n + k, o = at(c0);
      for (let c = 0; c < 4; c++) d[o + c] = h(lay.info[k * 4 + c]);
      for (let s = 0; s < SLOTS; s++) { const v = lay.slots[k * SLOTS + s]; if (v < 0) break; d[at((1 + (s >> 2)) * H * nx + c0) + (s & 3)] = h(base + v + 1); }
    }
    lay.fixtures.forEach((q, j) => {
      [q.p[0], q.p[1], q.p[2], q.power, q.aim[0], q.aim[1], KINDS.indexOf(q.kind), q.limit].forEach((v, c) => (d[at(LAYERS * H * nx + (base + j) * 2 + (c >> 2)) + (c & 3)] = h(v)));
    });
    tex.needsUpdate = true;
  }

  private get H() { return this.G.nz * this.es.floors.length; }

  update(dt: number, here: object | null) {
    let want = here && this.api.lamps ? smooth(0.15, -0.1, this.ctx.services.env?.sunDirection.y ?? 1) : 0;
    const now = this.on.value as number, t = this.ctx.time, snap = this.ctx.config.capture || t - this.seenAt > 1;
    if (want > 0) {
      const i = this.es.floors.findIndex((f) => f === here);
      if (i < 0 || !this.fields[i]?.open) want = 0;
      else if (!this.fill(i, snap)) want = 0;
    }
    this.on.value = snap ? want : now + (want - now) * (1 - Math.exp(-dt * 4));
    this.seenAt = t;
  }

  light(lamp: N, f: N, baked: boolean | N): N {
    const G = this.G, F = this.es.floors, H = this.H, W = G.nx, out = vec3(lamp).toVar();
    const { top, stack: { node, W: wide, rows } } = this.claim;
    If(this.on.greaterThan(0.002), () => {
      let row: N = float(0);
      for (let i = 1; i < F.length; i++) row = row.add(T.step(F[i].y - 0.12, f.q.y));
      const u = f.q.x.sub(G.x0).div(G.cell).clamp(0.5, G.nx - 0.5).toVar(), v = f.q.z.sub(G.z0).div(G.cell).clamp(0.5, G.nz - 0.5).add(row.mul(G.nz)).toVar();
      const info = node.sample(vec2(u.div(wide), v.add(top).div(rows))).level(0).toVar();
      If(info.z.greaterThan(0.01), () => {
        const co = Math.cos(this.es.yaw), si = Math.sin(this.es.yaw), o = this.es.origin;
        const w = T.positionWorld.sub(vec3(o[0], o[1], o[2])), nw = T.normalWorld;
        const p = vec3(w.x.mul(co).sub(w.z.mul(si)), w.y, w.x.mul(si).add(w.z.mul(co))).toVar();
        const n = vec3(nw.x.mul(co).sub(nw.z.mul(si)), nw.y, nw.x.mul(si).add(nw.z.mul(co))).toVar();
        const cx = int(u).toVar(), cy = int(v).toVar();
        const e = gatherLight({ node, wide: W, lists: [top + H, top + H * 2], table: top + H * LAYERS, beams: this.beams }, cx, cy, p, n);
        const r = e.mul(info.y).toVar(), lit = r.div(r.div(LOOK.cap).add(1)).mul(1 / LOOK.cap + 1).toVar();
        const L = max(T.luminance(out), 1e-4).toVar(), field = T.luminance(f.lamp).toVar();
        const gainOf = (maps: boolean): N => {
          const roll = (x: N): N => (maps ? x.div(x.mul(0.45).add(1)).mul(1.15) : x);
          const near = max(roll(field), 1e-3).toVar(), mean = roll(info.x).toVar();
          const shape = lit.mul(1 - LOOK.fill).add(LOOK.fill).div(near.div(mean).clamp(0.3, 3).pow(LOOK.undo));
          return (maps
            ? mix(1, shape, info.w.mul(LOOK.baked)).mul(L.div(mean).clamp(0.25, 4).pow(info.w.mul(LOOK.expand)))
            : mix(1, shape.div(L.div(near).clamp(0.5, 2)), LOOK.bare)).clamp(0.4, 2.6);
        };
        const gain = eitherGain(baked, gainOf);
        const spare = smoothstep(0.04, 0.2, T.luminance(T.diffuseColor.rgb)).oneMinus().mul(0.6);
        gain.assign(mix(gain, max(gain, 1), spare));
        const cool = mix(vec3(0.95, 1, 1.09), vec3(1), saturate(lit.mul(0.8)));
        out.mulAssign(mix(vec3(1), cool.mul(gain), this.on.mul(info.z)));
      });
    });
    return out;
  }
}
