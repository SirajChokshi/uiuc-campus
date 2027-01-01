
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../../core/types.ts';
import type { Storey } from '../../../estate.ts';
import type { FloorField, FieldWindow } from '../../../hifi-field.ts';
import { shared, T, type N } from '../../../hifi-reflect.ts';
import type { HifiWindow } from '../../../hifi-spec.ts';
import { carry, rushing, walking } from '../../../../../core/seamless/tripcalm.ts';
import { faces, GLOSS, inBeam, KEEP, KNEE, luma, openness, roomLight, SPREAD, sunGain, type Opening } from './sun-model.ts';

const { vec3, max, min, mix, saturate, smoothstep } = T;

const BUDGET = 60000;
const CASCADES = 60;
const REACH = 14;
const SLICE = 1.5;
const EARLY = 1;
const AHEAD = 4, NEARBY = 12, APPROACH = 25;
const KEPT = 8;
const LEAVE = 0.5;
const STEP = 1500;

interface Host { sun?: { cascades: { cams: THREE.Camera[]; splits: number[]; dirty: boolean } | null }; state?: { weather?: { sun?: number } }; shared?: Record<string, unknown> }
interface Part { mesh: THREE.Mesh; mat: THREE.Material; role: string; indoor: boolean; shell: boolean; leaf: boolean; floor: number }
export interface Piece { mesh: THREE.Mesh; M: THREE.Matrix4; box: THREE.Box3 }
interface Space { mesh: THREE.Mesh | null; job: Generator<void, Float32Array> | null }
interface Area { floor: number; room: string; open: Opening[]; x0: number; z0: number; x1: number; z1: number }

let caster: THREE.Material | undefined;
function shadowOnly(g: THREE.BufferGeometry, near?: THREE.Camera[]) {
  if (!caster) { caster = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); caster.shadowSide = THREE.DoubleSide; }
  const m = new THREE.Mesh(g, caster);
  m.name = 'sun_casters'; m.castShadow = true; m.receiveShadow = false; m.count = 0; m.raycast = () => {};
  m.onBeforeShadow = (_r, _o, cam) => { m.count = !near || near.includes(cam) ? 1 : 0; }; m.onAfterShadow = () => { m.count = 0; };
  return m;
}

export function* beamSoup(pieces: Piece[], open: Opening[], floor: number, inside: (x: number, z: number) => boolean, budget = BUDGET): Generator<void, Float32Array> {
  const reach = new THREE.Box3();
  for (const o of open) reach.union(new THREE.Box3(new THREE.Vector3(o.x - 7.5, floor - 0.1, o.z - 7.5), new THREE.Vector3(o.x + 7.5, o.y + o.h / 2 + 0.1, o.z + 7.5)));
  const lo = reach.min, hi = reach.max;
  let out = new Float32Array(9 * 8192), n = 0, work = 0;
  const t = new Float64Array(9);
  for (const { mesh, M, box } of pieces) {
    if (!box.intersectsBox(reach)) continue;
    const g = mesh.geometry, P = g.attributes.position, I = g.index, e = M.elements;
    if (!P?.array || (I && !I.array)) continue;
    const raw = (P as THREE.BufferAttribute).isBufferAttribute && !P.normalized ? P.array : null, size = P.itemSize;
    const put = (i: number, k: number) => {
      const x = raw ? raw[i * size] : P.getX(i), y = raw ? raw[i * size + 1] : P.getY(i), z = raw ? raw[i * size + 2] : P.getZ(i);
      t[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; t[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    };
    const count = I ? I.count : P.count;
    for (let i = 0; i + 2 < count; i += 3) {
      if (++work >= STEP) { work = 0; yield; }
      put(I ? I.getX(i) : i, 0);
      if (t[0] < lo.x || t[0] > hi.x || t[2] < lo.z || t[2] > hi.z || t[1] > hi.y + 1) continue;
      put(I ? I.getX(i + 1) : i + 1, 3); put(I ? I.getX(i + 2) : i + 2, 6);
      if (Math.max(t[1], t[4], t[7]) < floor + 0.04) continue;
      const x = (t[0] + t[3] + t[6]) / 3, y = (t[1] + t[4] + t[7]) / 3, z = (t[2] + t[5] + t[8]) / 3;
      let hit = false;
      for (const o of open) if (inBeam(o, x, y, z, floor)) { hit = true; break; }
      if (!hit || !inside(x, z)) continue;
      if (n + 9 > out.length) { const more = new Float32Array(out.length * 2); more.set(out); out = more; }
      out.set(t, n);
      n += 9;
    }
  }
  const soup = out.subarray(0, n);
  if (n / 9 <= budget) return soup.slice();
  let thin: Float32Array = soup;
  for (let cell = 0.015; thin.length / 9 > budget && cell < 0.07; cell *= 1.6) { yield; thin = yield* cluster(soup, cell); }
  return thin.slice();
}

function* cluster(s: Float32Array, cell: number): Generator<void, Float32Array> {
  const at = new Map<number, number>(), out = new Float32Array(s.length), id = [0, 0, 0];
  let n = 0;
  const q = (v: number) => Math.floor(v / cell) + 8192;
  for (let i = 0; i < s.length; i += 9) {
    if (i && i % (9 * STEP) === 0) yield;
    for (let k = 0; k < 3; k++) {
      const j = i + k * 3, key = (q(s[j]) * 16384 + q(s[j + 2])) * 16384 + q(s[j + 1]);
      let p = at.get(key);
      if (p === undefined) at.set(key, (p = j));
      id[k] = p;
    }
    if (id[0] === id[1] || id[1] === id[2] || id[0] === id[2]) continue;
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) out[n++] = s[id[k] + c];
  }
  return out.subarray(0, n);
}

export class IndoorSun {
  private readonly gain = shared(new THREE.Vector4(1, 1, 1, 0));
  private readonly soft = shared(new THREE.Vector2(0, 1));
  enabled = true;
  private readonly told = { gain: 0, of: this as unknown, carry: (k: number) => { (this.soft.value as THREE.Vector2).y = k; } };
  private readonly spacesLight = new Map<string, number>();
  private level = 0; private share: (x: number, z: number, i: number) => number;
  private readonly aim = shared(new THREE.Vector3(0, 1, 0));
  private ctx: Ctx; private root: THREE.Object3D; private floors: Storey[]; private fields: FloorField[];
  private open: { o: Opening; room: string | null }[][]; private room: number[]; private pieces: Piece[][];
  private toModel: THREE.Matrix4; private dir = new THREE.Vector3(); private at = new THREE.Vector3();
  private k: [number, number, number] = [0, 0, 0]; private key: [number, number, number] = [0, 0, 0];
  private spaces = new Map<string, Space>(); private shown: Space | null = null; private lit = false;
  private areas: Area[] | null = null; private ahead: Space[] = [];
  private fade = 0;

  constructor(ctx: Ctx, root: THREE.Object3D, toWorld: THREE.Matrix4, floors: Storey[], fields: FloorField[], wins: FieldWindow[][], known: HifiWindow[],
    parts: Part[], share: (x: number, z: number, i: number) => number) {
    this.share = share; this.ctx = ctx; this.root = root; this.floors = floors; this.fields = fields; this.toModel = toWorld.clone().invert();
    this.open = wins.map((w, i) => {
      const f = floors[i], F = fields[i], said = known.filter((k) => k.level === f.level);
      return w.map((o, j) => {
        const r = F.roomAt(o.x + o.nx * 0.6, o.z + o.nz * 0.6) ?? F.roomAt(o.x + o.nx * 1.2, o.z + o.nz * 1.2);
        return { o: { ...o, y: said.length === w.length ? said[j].p[1] : f.y + Math.min(f.clear - o.h / 2, Math.max(o.h / 2, 1.5)) }, room: r ? F.together(r.id)[0].id : null };
      });
    });
    this.room = fields.map((f, i) => {
      const cells: number[] = [], G = f.G;
      if (!f.open) return roomLight(cells);
      for (let c = 0; c < G.n; c += 2) {
        if (!f.open[c]) continue;
        const d = luma(f.day[c * 3], f.day[c * 3 + 1], f.day[c * 3 + 2]);
        if (d > 0.08) cells.push(d + 0.85 * share(G.cx(c), G.cz(c), i) * luma(f.lamp[c * 3], f.lamp[c * 3 + 1], f.lamp[c * 3 + 2]));
      }
      return roomLight(cells);
    });
    this.pieces = floors.map(() => []);
    const inv = root.matrixWorld.clone().invert();
    for (const { mesh, mat, role, indoor, shell, leaf, floor } of parts) {
      const g = mesh.geometry;

      if (!indoor || shell || leaf || role !== 'surface' || mesh.castShadow || mat.transparent || mat.alphaTest > 0 || (mesh as THREE.InstancedMesh).isInstancedMesh || !g.attributes.position) continue;
      if (!g.boundingBox) g.computeBoundingBox();
      const M = inv.clone().multiply(mesh.matrixWorld), box = g.boundingBox!.clone().applyMatrix4(M);
      let i = floor;
      if (i < 0) { i = 0; floors.forEach((f, j) => { if (box.min.y > f.y - 0.15) i = j; }); }
      this.pieces[i]?.push({ mesh, M, box });
    }
  }

  get reaches(): N { const G = this.gain; return G.w.lessThan(1).or(max(max(G.x, G.y), G.z).greaterThan(0)); }

  apply(c: N, f: N) {
    const R = c.reflectedLight, ndl = saturate(T.normalView.dot(this.aim.transformDirection(T.cameraViewMatrix))).toVar();
    const g = this.gain.rgb.mul(mix(min(this.gain.g, 1).div(max(this.gain.g, 1e-3)), 1, smoothstep(0.02, 0.1, T.luminance(f.day)))).toVar();
    const spread = max(ndl, 0.05).pow(SPREAD - 1).toVar();
    const r = T.luminance(T.diffuseContribution).mul(ndl).mul(spread).mul(this.soft.x), r2 = r.mul(r).toVar();
    const carried = c.envInside ? max(mix(1, this.soft.y, c.envInside), 1e-3).toVar() : 1;
    const k = mix(vec3(1), g.mul(spread).mul(r2.mul(r2).add(1).pow((KEEP - 1) / 4)).div(carried), this.gain.w).toVar();
    R.directDiffuse.mulAssign(k);
    c.envKey?.mulAssign(k);
    R.directSpecular.mulAssign(mix(vec3(1), min(g, vec3(GLOSS)).div(carried), this.gain.w));
  }

  private lightIn(floor: number, room: string | null) {
    const all = this.room[floor] ?? 0.5, f = this.fields[floor];
    if (!room || !f) return this.level || all;
    const id = `${floor}:${room}`;
    let v = this.spacesLight.get(id);
    if (v === undefined) {
      const space = f.together(room), cells: number[] = [];
      for (const r of space) {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const [x, z] of r.poly[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        f.G.rect(x0, z0, x1, z1, (c, x, z) => {
          if (!f.open[c] || f.roomAt(x, z) !== r) return;
          const d = luma(f.day[c * 3], f.day[c * 3 + 1], f.day[c * 3 + 2]);
          if (d > 0.08) cells.push(d + 0.85 * this.share(x, z, floor) * luma(f.lamp[c * 3], f.lamp[c * 3 + 1], f.lamp[c * 3 + 2]));
        });
      }
      v = cells.length > 8 ? (roomLight(cells, 0.65) + all) / 2 : all;
      for (const r of space) this.spacesLight.set(`${floor}:${r.id}`, v);
      this.spacesLight.set(id, v);
    }
    return v;
  }

  private get host(): Host | undefined { return (this.ctx.services.env as { host?: Host } | undefined)?.host; }
  private hush() { const H = this.host?.shared; if (H?.homeSun === this.told) H.homeSun = null; }

  get fading() { return this.fade > 0 && this.fade < 1; }
  private ease(by: number) {
    const f = (this.fade = Math.min(1, Math.max(0, this.fade + by / LEAVE)));
    (this.gain.value as THREE.Vector4).w = f * f * (3 - 2 * f);
  }

  update(floor: number, room: string | null, due: boolean, exposure: number, dt?: number) {
    const env = this.ctx.services.env, G = this.gain.value as THREE.Vector4;
    if (!env?.uniforms) return;
    const live = dt !== undefined && !this.ctx.config.capture;
    if (floor < 0 || !this.enabled) {
      if (live && this.enabled && this.fade > 0) this.ease(-dt);
      if (!live || !this.enabled || this.fade <= 0) { G.w = 0; this.fade = 0; this.show(null); }
      this.lit = false; this.level = 0; this.hush();
      if (this.enabled) this.prepare(-1, due && env.sunDirection.y > 0.03 && openness(this.host?.state?.weather?.sun, env.weather) > 0.35, due);
      return;
    }
    const s = env.sunDirection, c = env.uniforms.lightColor.value as THREE.Vector3, H = this.host?.shared;
    this.key[0] = c.x; this.key[1] = c.y; this.key[2] = c.z;
    const goal = this.lightIn(floor, room);
    this.level = !this.level || this.ctx.config.capture ? goal : this.level + (goal - this.level) * 0.05;
    sunGain(this.key, s.y, openness(this.host?.state?.weather?.sun, env.weather), this.level, exposure, this.k);
    G.set(this.k[0], this.k[1], this.k[2], 1);
    if (live && this.fade > 0 && this.fade < 1) this.ease(dt); else this.fade = 1;
    const shown = (H?.exposure as { nominal?: () => number } | undefined)?.nominal?.() ?? 1;
    const lit3 = luma(c.x * this.k[0], c.y * this.k[1], c.z * this.k[2]);
    (this.soft.value as THREE.Vector2).x = ((lit3 / Math.PI) * shown) / KNEE;
    if (H) { this.told.gain = lit3 / Math.max(luma(c.x, c.y, c.z), 1e-3); H.homeSun = this.told; }
    (this.aim.value as THREE.Vector3).set(s.x, Math.max(s.y, 0.12), s.z).normalize();
    const lit = this.k[1] > 0, changed = lit !== this.lit;
    this.lit = lit;
    if (!lit) this.show(null);
    else if ((due || changed) && room) this.show(this.space(floor, room));
    this.held = false;
    if (this.shown?.job) this.gather(this.shown);
    else this.prepare(floor, lit, due || changed);
    if (!this.carried && rushing() && this.owed()) {
      this.carried = true;
      carry((ms) => {
        if (!this.spaces.size) return false;
        const s = this.owed();
        if (!s) return 'wait';
        this.gather(s, ms);
        return true;
      }, () => { this.carried = false; });
    }
  }
  private carried = false;
  private held = false;
  private owed() { return this.shown?.job ? this.shown : this.lit ? this.ahead.find((s) => s.job) : undefined; }

  private prepare(floor: number, sunny: boolean, due: boolean) {
    if (this.ctx.config.capture) return;
    if (floor < 0 && walking.out?.(this.root)) { this.held = true; return; }
    if (due || this.held) this.ahead = sunny ? this.nearby(floor) : [];
    this.held = false;
    const next = this.ahead.find((s) => s.job);
    if (next) this.gather(next, EARLY);
  }

  private nearby(floor: number): Space[] {
    this.areas ??= this.open.flatMap((w, i) => {
      if (!this.pieces[i]?.length) return [];
      const by = new Map<string, Opening[]>();
      for (const { o, room } of w) if (room) { const l = by.get(room); if (l) l.push(o); else by.set(room, [o]); }
      return [...by].map(([room, open]) => {
        const a = { floor: i, room, open, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
        for (const r of this.fields[i].together(room)) for (const [x, z] of r.poly[0]) { a.x0 = Math.min(a.x0, x); a.x1 = Math.max(a.x1, x); a.z0 = Math.min(a.z0, z); a.z1 = Math.max(a.z1, z); }
        return a;
      });
    });
    const p = this.at.copy(this.ctx.services.player.position as THREE.Vector3).applyMatrix4(this.toModel), px = p.x, pz = p.z;
    this.dir.copy(this.ctx.services.env.sunDirection).transformDirection(this.toModel);
    const found: { a: Area; d: number; x: number; z: number }[] = [];
    for (const a of this.areas) {
      const x = THREE.MathUtils.clamp(px, a.x0, a.x1), z = THREE.MathUtils.clamp(pz, a.z0, a.z1);
      const d = Math.hypot(px - x, pz - z) + (floor >= 0 ? Math.abs(a.floor - floor) * 6 : Math.max(0, Math.abs(this.floors[a.floor].y - p.y) - 2));
      if (d > (floor >= 0 ? NEARBY : APPROACH) || !a.open.some((o) => faces(o, this.dir.x, this.dir.z))) continue;
      found.push({ a, d, x, z });
      if (a.open.length > 6 && d === 0) for (const [ox, oz] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) {
        const qx = x + ox, qz = z + oz;
        if (qx >= a.x0 - 4 && qx <= a.x1 + 4 && qz >= a.z0 - 4 && qz <= a.z1 + 4) found.push({ a, d: 4, x: qx, z: qz });
      }
    }
    found.sort((m, n) => m.d - n.d);
    const out: Space[] = (this.ahead = []);
    for (const { a, x, z } of found) {
      if (out.length >= AHEAD) break;
      const s = this.space(a.floor, a.room, x, z);
      if (s && s !== this.shown && !out.includes(s)) out.push(s);
    }
    return out;
  }

  private space(floor: number, room: string, x?: number, z?: number): Space | null {
    const f = this.fields[floor];
    if (!f || !this.pieces[floor]?.length) return null;
    this.dir.copy(this.ctx.services.env.sunDirection).transformDirection(this.toModel);
    const all = f.together(room), first = all[0]?.id ?? room;
    const mine = this.open[floor].filter((w) => w.room === first).map((w) => w.o);
    let near = mine, id = `${floor}:${first}`;
    if (mine.length > 6) {
      const p = x === undefined || z === undefined ? this.at.copy(this.ctx.services.player.position as THREE.Vector3).applyMatrix4(this.toModel) : this.at.set(x, 0, z);
      const cx = Math.round(p.x / 8) * 8, cz = Math.round(p.z / 8) * 8;
      near = mine.filter((o) => Math.hypot(o.x - cx, o.z - cz) < REACH);
      id += `:${cx},${cz}`;
    }
    if (!near.some((o) => faces(o, this.dir.x, this.dir.z))) return null;
    let s = this.spaces.get(id);
    if (s) { this.spaces.delete(id); this.spaces.set(id, s); return s; }
    const ids = new Set(all.map((r) => r.id)); ids.add(room);
    s = { mesh: null, job: beamSoup(this.pieces[floor], near, this.floors[floor].y, (x, z) => { const r = f.roomAt(x, z); return !r || ids.has(r.id); }) };
    if (this.spaces.size >= KEPT) for (const [old, o] of this.spaces) {
      if (o === this.shown || this.ahead.includes(o)) continue;
      this.drop(o); this.spaces.delete(old); break;
    }
    this.spaces.set(id, s);
    return s;
  }

  private gather(s: Space, slice = SLICE) {
    const end = this.ctx.config.capture ? Infinity : performance.now() + slice;
    do {
      const r = s.job!.next();
      if (!r.done) continue;
      s.job = null;
      if (r.value.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(r.value, 3));
        g.computeBoundingSphere();
        const cs = this.host?.sun?.cascades;
        s.mesh = shadowOnly(g, cs?.cams.filter((_, i) => i === 0 || cs.splits[i] <= CASCADES));
        if (s === this.shown) { if (cs) cs.dirty = true; this.root.add(s.mesh); }
      }
      return;
    } while (performance.now() < end);
  }

  private show(s: Space | null) {
    if (s === this.shown) return;
    this.shown?.mesh?.removeFromParent();
    this.shown = s;
    const cs = this.host?.sun?.cascades;
    if (cs) cs.dirty = true;
    if (s?.mesh) this.root.add(s.mesh);
  }
  private drop(s: Space) { if (s === this.shown) this.show(null); s.mesh?.geometry.dispose(); }
  dispose() {
    this.hush(); this.fade = 0; for (const s of this.spaces.values()) this.drop(s); this.spaces.clear(); this.pieces = []; this.ahead = []; this.areas = null;
    this.root = new THREE.Object3D(); this.share = () => 1;
  }
}
