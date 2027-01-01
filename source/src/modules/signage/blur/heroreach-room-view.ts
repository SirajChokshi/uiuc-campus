


import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx, Quality } from '../../../core/types.ts';
import { precompile, watchView } from '../../interiors/hero-precompile.ts';
import type { EnvUniforms } from '../../render/api.ts';
import type { Fixture, Fixtures, Spot } from '../fixtures.ts';
import { sliceX, sliceY } from '../kit/spec.ts';
import type { Frontage } from '../layout.ts';
import { IdleTargets } from '../storefronts/room-free.ts';
import { claimRooms } from './heroreach-room-claim.ts';
import { beyond } from './heroreach-room-out.ts';
import { backed, glazingOf, glazeRooms, hidePanes, lining, roomDepth, roomOf, type Glazed, type Pane, type Room } from './heroreach-room.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, dot, smoothstep, luminance } = T;

export const OPEN_AT = 30, SHUT_AT = 34;
const MOST_ROOMS = 8;
const FADE = 0.6;
export const DAY = 0.6, NIGHT = 1.3, CLOSED = 0.4;
export const REFLECT = 0.08;
const RANGE = 2;
const PIXELS = 2560 * 1440;
const DEEPEST = 128;
export const SLACK = 0.005;
const TRIS: Record<Quality, number> = { low: 12_000, medium: 30_000, high: 60_000, ultra: 80_000 };

export interface RoomHost { ctx?: Ctx;   state?: THREE.DataTexture; env?: EnvUniforms; tris?: number }
interface Open { s: Spot; r: Room; gl: Glazed; panes: Pane[]; slot: number; of: number; k: number; want: boolean; bare: boolean }
interface Drawn { fx: Fixture; list: readonly Spot[] }

class Batch {
  readonly mesh: THREE.Mesh;
  data!: Float32Array; idx!: Uint32Array;
  nv = 0; ni = 0;
  private stride: number; private layout: [string, number][];
  constructor(mat: THREE.Material, name: string, layout: [string, number][], nv: number, ni: number) {
    this.layout = layout; this.stride = layout.reduce((t, l) => t + l[1], 0);
    const m = (this.mesh = new THREE.Mesh(this.make(nv, ni), mat));
    m.name = name; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = false; m.raycast = () => {};
    m.userData.noOcclude = true; m.visible = false;
  }
  private make(nv: number, ni: number) {
    this.data = new Float32Array(nv * this.stride); this.idx = new Uint32Array(ni);
    const g = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(this.data, this.stride);
    let o = 0;
    for (const [k, n] of this.layout) { g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, n, o)); o += n; }
    g.setIndex(new THREE.BufferAttribute(this.idx, 1));
    g.boundingSphere = new THREE.Sphere(); g.boundingBox = new THREE.Box3();
    g.setDrawRange(0, 0);
    return g;
  }
  begin(nv: number, ni: number) {
    const cv = this.data.length / this.stride, ci = this.idx.length;
    if (nv > cv || ni > ci) { this.mesh.geometry.dispose(); this.mesh.geometry = this.make(Math.max(cv, Math.ceil(nv * 1.5)), Math.max(ci, Math.ceil(ni * 1.5))); }
    this.nv = this.ni = 0;
  }
  end(box: THREE.Box3) {
    const g = this.mesh.geometry, buf = (g.attributes.position as THREE.InterleavedBufferAttribute).data;
    g.setDrawRange(0, this.ni);
    this.mesh.visible = this.ni > 0;
    if (!this.ni) return;
    buf.clearUpdateRanges(); buf.addUpdateRange(0, this.nv * this.stride); buf.needsUpdate = true;
    g.index!.clearUpdateRanges(); g.index!.addUpdateRange(0, this.ni); g.index!.needsUpdate = true;
    g.boundingBox!.copy(box); box.getBoundingSphere(g.boundingSphere!);
  }
}

const ROOM_LAYOUT: [string, number][] = [['position', 3], ['roomCol', 4]];
const PANE_LAYOUT: [string, number][] = [['position', 3], ['normal', 3], ['roomAt', 2]];
const GATE_LAYOUT: [string, number][] = [['position', 3], ['roomGate', 4]];
export const ONE_SIDED = MOST_ROOMS, OUTDOORS = MOST_ROOMS * 2;

function sources(open: readonly Open[]) {
  const best = new Map<string, Open>();
  for (const o of open) { const k = o.r.share, b = k ? best.get(k) : undefined; if (k && (!b || o.r.idx.length > b.r.idx.length)) best.set(k, o); }
  return (o: Open) => (o.r.share && best.get(o.r.share)) || o;
}

export class RoomView {
  readonly group = new THREE.Group();
  private inside = new THREE.Scene();
  private front = new THREE.Scene();
  private rows = Array.from({ length: MOST_ROOMS }, () => new THREE.Vector4());
  private nightU: N = T.uniform(0).setGroup(T.renderGroup);
  private open: Open[] = [];
  private rooms?: Batch; private gates?: Batch; private glass?: Batch; private fading?: Batch;
  private rt?: THREE.RenderTarget; private gate?: THREE.RenderTarget;
  private host: RoomHost;
  private shown: (s: Spot) => boolean;
  private night = 0;
  private ready: boolean;
  private preparing = false;
  private tries = 0;
  private last = 0;
  private cache = new WeakMap<Spot, { r: Room; panes: Pane[] }>();
  private box = new THREE.Box3();
  private saved = {};
  private size = new THREE.Vector2();
  readonly idle = new IdleTargets();

  constructor(host: RoomHost, shown: (s: Spot) => boolean) {
    this.host = host; this.shown = shown; this.group.name = 'signage:rooms';
    this.inside.matrixWorldAutoUpdate = this.front.matrixWorldAutoUpdate = false;
    this.ready = this.instant;
    if (!this.ready) watchView(host.ctx!);
  }

  get list(): readonly { s: Spot; k: number; panes: readonly Pane[]; r: Room }[] { return this.open; }
  private get instant() { return !this.host.ctx || !!this.host.ctx.config?.capture; }

  setNight(n: number) { this.night = n; this.nightU.value = n; for (const o of this.open) this.write(o); }

  follow(drawn: readonly Drawn[], x: number, z: number) {
    const near: { s: Spot; r: Room; gl: Glazed; panes: Pane[]; d: number }[] = [], live = new Set<Spot>();
    const was = new Map(this.open.map((o) => [o.s, o]));
    for (const m of drawn) {
      if (was.size && roomDepth(m.fx)) for (const s of m.list) if (was.has(s)) live.add(s);
      const r = m.list.length ? roomOf(m) : undefined;
      if (!r) continue;
      for (const s of m.list) {
        const had = was.has(s), d = Math.max(0, Math.hypot(s.x - x, s.z - z) - (s.fx.kit!.w * s.scale[0]) * 0.4);
        if (d > (had ? SHUT_AT : OPEN_AT)) continue;
        const gl = glazingOf(s);
        if (!gl) continue;
        let c = this.cache.get(s);
        if (c?.r !== r) this.cache.set(s, (c = { r, panes: backed(s, r, gl.panes) }));
        if (c.panes.length) near.push({ s, r, gl, panes: c.panes, d: had ? d - 3 : d });
      }
    }
    if (!near.length && !this.open.length) return;
    near.sort((a, b) => a.d - b.d);
    let left = this.host.tris ?? TRIS.high, changed = false;
    const take = new Map<Spot, (typeof near)[number]>(), paid = new Map<string, number>();
    for (const n of near) {
      const k = n.r.share, had = k ? paid.get(k) ?? 0 : 0, all = n.r.idx.length / 3, t = Math.max(0, all - had);
      if (take.size === MOST_ROOMS) break;
      if (t > left && take.size) continue;
      if (k) paid.set(k, Math.max(had, all));
      left -= t; take.set(n.s, n);
    }
    for (const o of [...this.open]) {
      const n = take.get(o.s);
      o.want = !!n;
      if (n) {
        if (n.r !== o.r) { const b = o.bare; this.cover(o); o.r = n.r; o.panes = n.panes; if (b) this.bare(o); changed = true; }
      } else if (!live.has(o.s) || this.instant || take.size + this.open.filter((q) => !take.has(q.s)).length > MOST_ROOMS) { this.drop(o); changed = true; }
      else if (o.bare) { this.cover(o); changed = true; }
    }
    for (const n of take.values()) {
      if (was.has(n.s)) continue;
      let slot = 0;
      while (this.open.some((o) => o.slot === slot)) slot++;
      const o: Open = { s: n.s, r: n.r, gl: n.gl, panes: n.panes, slot, of: slot, k: 0, want: true, bare: false };
      if (this.instant) { o.k = 1; this.bare(o); }
      this.open.push(o); this.write(o); changed = true;
    }
    if (changed) this.fill();
  }

  private bare(o: Open) { if (!o.bare) { hidePanes(o.gl.g, o.panes, true); o.bare = true; } }
  private cover(o: Open) { if (o.bare) { if (this.shown(o.s)) hidePanes(o.gl.g, o.panes, false); o.bare = false; } }
  private drop(o: Open) { this.cover(o); this.open.splice(this.open.indexOf(o), 1); }

  update(now = performance.now()) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.idle.follow(this.open.length > 0, now);
    if (!this.open.length) return;
    if (!this.ready && !this.prepare()) return;
    let moved = false, gone = false;
    for (const o of [...this.open]) {
      if (o.want && o.k < 1) { o.k = Math.min(1, o.k + dt / FADE); if (o.k >= 1) { this.bare(o); moved = true; } }
      else if (!o.want) { o.k -= dt / FADE; if (o.k <= 0) { this.drop(o); gone = true; continue; } }
      this.write(o);
    }
    if (gone) this.fill(); else if (moved) this.lay();
  }

  private write(o: Open) {
    const d = this.host.state?.image.data as Uint8Array | undefined, i = o.s.owner;
    const on = d && i >= 0 ? Math.min(1, Math.max(0, ((d[(i + 1) * 4] ?? 255) / 255 - 0.4) / 0.6)) : 1;
    const day = o.r.day ?? DAY, reflect = o.r.reflect ?? REFLECT;
    this.rows[o.slot].set(o.k * o.k * (3 - 2 * o.k), day + (NIGHT * (CLOSED + (1 - CLOSED) * on) - day) * this.night, THREE.MathUtils.lerp(reflect, REFLECT, this.night), 0);
  }

  private prepare() {
    if (this.preparing) return false;
    const g = this.glass!.mesh, vis = g.visible;
    g.visible = true;
    const p = precompile(this.host.ctx!, this.group);
    g.visible = vis;
    if (!p) return (this.ready = ++this.tries > 30);
    this.preparing = true;
    void p.finally(() => { this.ready = true; });
    return false;
  }

  private draw({ renderer: r, camera }: N) {
    if (!this.open.length || !this.rt || !this.gate || camera !== this.host.ctx?.camera) return;
    const U: N = (THREE as N).RendererUtils, cur: THREE.RenderTarget | null = r.getRenderTarget();
    const S = cur ? this.size.set(cur.width, cur.height) : r.getDrawingBufferSize(this.size), k = Math.min(1, Math.sqrt(PIXELS / (S.x * S.y)));
    const x = Math.max(1, Math.round(S.x * k)), y = Math.max(1, Math.round(S.y * k));
    if (this.rt.width !== x || this.rt.height !== y) { this.rt.setSize(x, y); this.gate.setSize(x, y); }
    U.resetRendererState(r, this.saved);
    try {
      r.setClearColor(0x000000, 0);
      r.setRenderTarget(this.gate); r.render(this.front, camera);
      r.setRenderTarget(this.rt); r.render(this.inside, camera);
    }
    finally { U.restoreRendererState(r, this.saved); }
  }

  private make() {
    this.rt = new THREE.RenderTarget(4, 4, { depthBuffer: true, generateMipmaps: false });
    const pic = this.rt.texture; pic.name = 'signage.rooms';
    const table: N = T.uniformArray(this.rows, 'vec4').setGroup(T.renderGroup);
    const row = (i: N): N => table.element(T.int(i.add(0.5)));

    this.gate = new THREE.RenderTarget(4, 4, { depthBuffer: true, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.gate.texture.name = 'signage.room-panes';
    this.idle.keep(this.rt, this.gate);
    this.gates = new Batch(gateMaterial(), 'signage-room-panes', GATE_LAYOUT, 600, 600);
    this.gates.mesh.frustumCulled = false;
    this.front.add(this.gates.mesh);

    const room = new THREE.MeshBasicNodeMaterial({ name: 'signage_room', side: THREE.DoubleSide, fog: false, blending: THREE.NoBlending });
    const c: N = T.attribute('roomCol', 'vec4'), out: N = T.step(OUTDOORS - 0.5, c.w), rest: N = c.w.sub(out.mul(OUTDOORS));
    const one: N = T.step(ONE_SIDED - 0.5, rest), slot: N = rest.sub(one.mul(ONE_SIDED));
    const tag: N = T.varying(vec3(slot.add(1), one, out.oneMinus())), gain: N = T.varying(row(slot).y);
    const gate = this.gate.texture;
    room.fragmentNode = T.Fn(() => {
      const g: N = T.floor(T.texture(gate, T.screenUV).level(0).mul(255).add(0.5)).toVar();
      const depth: N = g.x.mul(256).add(g.y).mul(DEEPEST / 65535), seen: N = T.positionView.z.negate();
      const other: N = g.z.sub(T.floor(tag.x.add(0.5))).abs().greaterThan(0.5);
      const behind: N = tag.y.greaterThan(0.5).and(T.frontFacing.not());
      T.Discard(other.or(seen.lessThan(depth.sub(SLACK))).or(behind));
      return vec4(T.sqrt(T.saturate(c.rgb.mul(gain).div(RANGE))), 1).mul(tag.z);
    })();
    const most = this.host.tris ?? TRIS.high;
    this.rooms = new Batch(room, 'signage-rooms', ROOM_LAYOUT, most * 2, most * 3);
    this.rooms.mesh.frustumCulled = false;
    this.inside.add(this.rooms.mesh);

    const draw = (f: N) => this.draw(f), before = () => T.OnBeforeMaterialUpdate(draw);
    this.glass = new Batch(glassMaterial(pic, row, this.nightU, this.host.env, before, false), 'signage-room-glass', PANE_LAYOUT, 600, 600);
    this.fading = new Batch(glassMaterial(pic, row, this.nightU, this.host.env, before, true), 'signage-room-fade', PANE_LAYOUT, 600, 600);
    this.fading.mesh.renderOrder = -1;
    this.group.add(this.glass.mesh, this.fading.mesh);
  }

  private fill() {
    if (!this.rooms) this.make();
    if (this.open.length) this.idle.follow(true, this.last);
    const R = this.rooms!, G = this.gates!, src = sources(this.open);
    let nv = 0, ni = 0, ng = 0;
    for (const o of this.open) {
      o.of = src(o).slot;
      for (const q of o.panes) ng += q.count * 2;
      if (o.of === o.slot) { nv += o.r.pos.length / 3 + 20; ni += o.r.idx.length + 30; }
    }
    R.begin(nv, ni); G.begin(ng, ng);
    const box = this.box.makeEmpty(), p = new THREE.Vector3(), D = R.data;
    for (const o of this.open) {
      for (const q of o.panes) for (const rim of [0, 1]) for (let i = 0; i < q.tri.length; i += 3) {
        p.fromArray(q.tri, i); box.expandByPoint(p);
        const u = rim * Math.sign((p.x - q.c[0]) * q.nz - (p.z - q.c[2]) * q.nx);
        G.data.set([p.x, p.y, p.z, q.nz * u, rim * Math.sign(p.y - q.c[1]), -q.nx * u, o.of + 1], G.nv * 7);
        G.idx[G.ni++] = G.nv++;
      }
      if (o.of !== o.slot) continue;
      const { s, r } = o, k = s.fx.kit!, [sx, sy, sz] = s.scale, co = Math.cos(s.yaw), si = Math.sin(s.yaw), n = r.pos.length, mark = o.slot + (r.sealed ? ONE_SIDED : 0);
      const put = (x: number, y: number, z: number, cr: number, cg: number, cb: number) => {
        const w = R.nv++ * 7;
        D[w] = s.x + x * co + z * si; D[w + 1] = s.y + y; D[w + 2] = s.z - x * si + z * co; D[w + 3] = cr; D[w + 4] = cg; D[w + 5] = cb; D[w + 6] = mark;
      };
      if (!r.sealed) lining(s, r, this.open.filter((q) => q.of === o.slot).flatMap((q) => q.panes)).forEach((f, j) => {
        const v = R.nv, [cr, cg, cb] = r.sides[j];
        for (const [x, y, z] of f) put(x, y, z, cr * 0.8, cg * 0.8, cb * 0.8);
        R.idx.set([v, v + 1, v + 2, v, v + 2, v + 3], R.ni); R.ni += 6;
      });
      const base = R.nv;
      for (let i = 0; i < n; i += 3) put(sliceX(k, r.pos[i], sx), sliceY(k, r.pos[i + 1], sy), r.pos[i + 2] * sz, r.col[i], r.col[i + 1], r.col[i + 2]);
      if (r.out) for (let i = 0; i < r.out.length; i++) if (r.out[i]) D[(base + i) * 7 + 6] += OUTDOORS;
      for (let i = 0; i < r.idx.length; i++) R.idx[R.ni + i] = base + r.idx[i];
      R.ni += r.idx.length;
    }
    R.end(box); G.end(box);
    this.lay();
  }

  private lay() {
    for (const [B, bare] of [[this.glass!, true], [this.fading!, false]] as const) {
      let n = 0;
      for (const o of this.open) if (o.bare === bare) for (const q of o.panes) n += q.count;
      B.begin(n, n);
      for (const o of this.open) if (o.bare === bare) for (const q of o.panes) for (let i = 0; i < q.tri.length; i += 3) {
        const w = B.nv * 8, D = B.data;
        D[w] = q.tri[i]; D[w + 1] = q.tri[i + 1]; D[w + 2] = q.tri[i + 2]; D[w + 3] = q.nx; D[w + 4] = 0; D[w + 5] = q.nz;
        D[w + 6] = o.slot; D[w + 7] = q.tri[i + 1] - o.s.y;
        B.idx[B.ni++] = B.nv++;
      }
      B.end(this.box);
    }
  }
}

function gateMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ name: 'signage_room_panes', fog: false, blending: THREE.NoBlending });
  const g: N = T.attribute('roomGate', 'vec4'), P: N = T.positionGeometry;

  const rim: N = g.y.abs(), back: N = rim.mul(0.05).add(1);
  const grown: N = P.add(g.xyz.mul(T.length(P.sub(T.cameraPosition)).mul(0.006).add(0.01)));
  m.positionNode = T.cameraPosition.add(grown.sub(T.cameraPosition).mul(back));
  m.fragmentNode = T.Fn(() => {
    const q: N = T.floor(T.saturate(T.positionView.z.negate().div(back).div(DEEPEST)).mul(65535).add(0.5)).toVar(), hi: N = T.floor(q.div(256)).toVar();
    return vec4(hi, q.sub(hi.mul(256)), g.w, 255).div(255);
  })();
  return m;
}

function glassMaterial(pic: THREE.Texture, row: (i: N) => N, night: N, env: EnvUniforms | undefined, before: () => void, fade: boolean) {
  const amb: N = env?.ambientColor ?? vec3(0.34, 0.36, 0.4), key: N = env?.lightColor ?? vec3(3.6, 3.4, 3.1), sun: N = env?.sunDirection ?? vec3(0.48, 0.78, 0.4);
  const at: N = T.attribute('roomAt', 'vec2'), own: N = T.varying(row(at.x).xz), open: N = own.x;
  const outE = vec3(0).toVar('roomE'), outA = float(1).toVar('roomA');
  const body = T.Fn(() => {
    before();
    const P = T.positionWorld.toVar(), Ng = T.normalize(T.normalWorldGeometry).toVar(), Tg = vec3(Ng.z, 0, Ng.x.negate()).toVar();
    const V = T.normalize(P.sub(T.cameraPosition)).toVar();
    const ndv = max(dot(V, Ng).negate(), 0).toVar(), R = T.reflect(V, Ng).toVar();
    const fres = mix(own.y, 1, ndv.oneMinus().pow(3.5).mul(1.3).min(1)).toVar(), fr5 = ndv.oneMinus().pow(5).toVar();

    const run = float(30).div(max(dot(R, Ng), 0.35)).toVar();
    const sy = at.y.max(0.3).add(2.5).add(R.y.mul(run).mul(0.8)).toVar();
    const sx = dot(P, Tg).add(dot(R, Tg).mul(run)).add(dot(Ng, vec3(37, 0, 91))).toVar();
    const cell = T.floor(sx.div(14)).toVar(), u = T.fract(sx.div(14)).toVar();
    const top = (i: N) => T.hash(i.add(4096)).mul(9).add(5);
    const roof = mix(top(cell), top(cell.add(1)), smoothstep(0.85, 1, u));
    const wall = smoothstep(1.2, -1.2, sy.sub(roof)).toVar(), ground = smoothstep(1.5, -2.5, sy).toVar(), block = max(wall, ground).toVar();
    const tone = T.hash(cell.add(977)).mul(0.12).add(0.14).mul(T.sin(sx.mul(2.2)).mul(0.12).add(1).mul(T.sin(sy.mul(1.9)).mul(0.1).add(1)));
    const sky = mix(vec3(luminance(amb)), amb, 0.55).toVar();
    const opp = sky.mul(1.6).add(vec3(key).mul(max(dot(sun, Ng).negate(), 0).mul(0.1).add(0.06))).mul(night.oneMinus());
    const day = mix(vec3(0.2, 0.195, 0.19).mul(tone.mul(5)).mul(wall), vec3(0.13).mul(smoothstep(-8, 0, sy).mul(0.4).add(0.7)), ground).mul(opp);
    const glint = smoothstep(0.6, 1, T.sin(sx.mul(0.7)).mul(T.sin(sx.mul(0.29).add(1.3)))).mul(T.exp(sy.sub(3.5).abs().mul(0.6).negate()));
    const dusk = vec3(0.09, 0.115, 0.16).mul(block.oneMinus().add(wall.mul(0.3))).add(vec3(1, 0.75, 0.5).mul(glint.mul(0.18).add(ground.mul(0.02)))).mul(night);

    const seen = T.texture(pic, T.screenUV).level(0).toVar();
    const inside = seen.rgb.mul(seen.rgb).mul(RANGE).toVar();
    T.If(seen.a.lessThan(0.999), () => { inside.addAssign(beyond(V, amb, key, night).mul(seen.a.oneMinus())); });
    inside.mulAssign(vec3(0.96, 1, 0.98));
    outE.assign(inside.mul(fres.oneMinus()).add(day.add(dusk).mul(fres)));
    outA.assign(mix(mix(1, 0.35, block), 0.55, night));
    return vec4(vec3(0.92, 1, 1.06).mul(fres.sub(fr5).div(fr5.oneMinus().max(0.05)).clamp(0, 1)).mul(night.mul(0.6).oneMinus()), fade ? open : 1);
  });
  const m = new THREE.MeshStandardNodeMaterial({ name: fade ? 'signage_room_fade' : 'signage_room_glass', metalness: 1, roughness: 0.08 });
  if (fade) Object.assign(m, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.colorNode = body(); m.emissiveNode = outE; m.aoNode = outA;
  m.userData.weather = false;
  return m;
}

export function addRooms(ctx: Ctx, models: { rooms?: RoomView } | undefined, list: Fixtures, state: THREE.DataTexture, shown: (s: Spot) => boolean, fronts: readonly Frontage[]) {
  if (!models || !list.all.some((f) => roomDepth(f) > 0)) return undefined;
  queueMicrotask(() => claimRooms(fronts, list));
  const v = (models.rooms = new RoomView({ ctx, state, env: ctx.services.env?.uniforms, tris: TRIS[ctx.config.quality] ?? TRIS.high }, shown));
  ctx.scene.add(v.group);
  return glazeRooms;
}
