import { gateSun } from './rendering/sun/beam/gate.ts';
import { liveLamps } from './rendering/live-lamps.ts';
import { castFill } from './rendering/sun/sky/cast.ts';
import { emptyField, emptyStack } from './rendering/field-stack.ts';
import * as THREE from 'three/webgpu';
import { frostOf } from './hifi-frost.ts';
import { nightLight, type FloorField, type Grid } from './hifi-field.ts';
import { markSun } from './rendering/sun/balance/report.ts';
import { outdoors, shared, skyLight, T, type N, type Reflections } from './hifi-reflect.ts';
import { GLINT, type StreetGlass } from './hifi-street.ts';
import { LAYERS, type Controls, type Encoding, type Layer } from './hifi-spec.ts';
import { sheenOf } from './hifi-view.ts';
import type { RoomSwitches } from './int-homes/switch/circuits.ts';
import { note, notePane, type Blend } from './seamless/uber-light.ts';

const { vec2, vec3, vec4, float, mix, max, min, saturate, smoothstep, dot, normalize, If, Fn } = T;

export const FLOOR_LIGHT: [number, number, number] = [0.035, 0.037, 0.042];
const GLOW: [number, number, number] = [0.82, 1, 1.45];

export type Source = { map: THREE.Texture; scale: number } | { attr: string; scale: number };
export interface Lit { indoor: boolean; layers: Partial<Record<Layer, Source>>; vertexAO: boolean }

function half(fields: FloorField[], G: Grid, rgb: 'day' | 'lamp', a: 'sw' | 'shade') {
  const out = new Uint16Array(G.n * 4 * fields.length), h = THREE.DataUtils.toHalfFloat;
  fields.forEach((f, i) => { for (let k = 0; k < G.n; k++) { const o = (i * G.n + k) * 4; out[o] = h(f[rgb][k * 3]); out[o + 1] = h(f[rgb][k * 3 + 1]); out[o + 2] = h(f[rgb][k * 3 + 2]); out[o + 3] = h(f[a][k] + (a === 'shade' && f.room[k] >= 0 ? 2 : 0)); } });
  return out;
}
const encodeGain = (g: number) => Math.round(128 + Math.log2(g) * 60);
const decodeGain = (v: N): N => T.exp2(v.mul(255 / 60).sub(128 / 60));
function dataTex(data: Uint16Array | Uint8Array, w: number, hgt: number, type: THREE.TextureDataType) {
  const t = new THREE.DataTexture(data, w, hgt, THREE.RGBAFormat, type);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export class HomeLight {
  readonly day = shared(new THREE.Vector3(1, 1, 1));
  readonly lamp = shared(1);
  readonly on = shared(1);
  switches: RoomSwitches | null = null;
  sky: { top(st: N): N; light(D: N, day: N, f: N): N; update(dt: number, floor: number): void; ahead?(floor: number): boolean; dispose(): void } | null = null;
  private readonly dark = shared(new THREE.Vector2());
  readonly seen = shared(1);
  readonly lampAt: THREE.Vector4[]; readonly lampCol: THREE.Vector4[]; readonly lampCount = shared(0, 'int');
  private A: THREE.DataTexture; private B: THREE.DataTexture; private C: THREE.DataTexture;
  private X: N; private tA: N; private tB: N; private tC: N; private P: N; private K: N;
  sunlight: { apply(c: N, f: N): void; readonly reaches?: N; update(floor: number, room: string | null, due: boolean, exposure: number, dt?: number): void; readonly fading?: boolean; dispose(): void } | null = null;
  private graphs = new Map<string, N>();
  lamps: { light(lamp: N, f: N, baked: boolean | N): N; update(dt: number, here: object | null): void; dispose?(): void } | null = null;
  private maps = new Map<THREE.Texture, number>();
  private G: Grid; private floors: { y: number; clear: number }[]; private o: THREE.Matrix4; private id: string;
  soft = true;
  readonly daylight = shared(1);
  private ease = 1; private gloss = 1; private floor = FLOOR_LIGHT;
  private share: Float32Array | null = null;
  readonly mirrored = shared(1);
  private balanced: boolean;
  private R: Reflections; private enc: Encoding; private ch: number; private sun: boolean;

  constructor(id: string, G: Grid, fields: FloorField[], floors: { y: number; clear: number }[], toWorld: THREE.Matrix4, R: Reflections, enc: Encoding, ch: number, sun: boolean) {
    this.id = id; this.G = G; this.floors = floors; this.o = toWorld.clone().invert(); this.X = shared(this.o); this.R = R; this.enc = enc; this.ch = ch; this.sun = sun;
    const H = G.nz * fields.length, flow = new Uint8Array(G.n * 4 * fields.length);
    fields.forEach((f, i) => { for (let k = 0; k < G.n; k++) { const q = (i * G.n + k) * 4; flow[q] = 128 + f.flow[k * 2] * 127; flow[q + 1] = 128 + f.flow[k * 2 + 1] * 127; flow[q + 2] = encodeGain(f.gainDay[k]); flow[q + 3] = encodeGain(f.gainLamp[k]); } });
    this.balanced = fields.some((f) => f.balanced);
    this.A = dataTex(half(fields, G, 'day', 'sw'), G.nx, H, THREE.HalfFloatType);
    this.B = dataTex(half(fields, G, 'lamp', 'shade'), G.nx, H, THREE.HalfFloatType);
    this.C = dataTex(flow, G.nx, H, THREE.UnsignedByteType);
    this.tA = T.texture(this.A); this.tB = T.texture(this.B); this.tC = T.texture(this.C);
    const n = Math.max(1, R.tier.lamps);
    this.lampAt = Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 1)); this.lampCol = Array.from({ length: n }, () => new THREE.Vector4());
    this.P = T.uniformArray(this.lampAt, 'vec4').setGroup(T.renderGroup); this.K = T.uniformArray(this.lampCol, 'vec4').setGroup(T.renderGroup);
  }
  textures(): THREE.Texture[] { return [this.A, this.B, this.C]; }
  dispose() {
    this.sunlight?.dispose(); this.sky?.dispose(); this.lamps?.dispose?.();
    for (const t of this.textures()) emptyField(t as THREE.DataTexture);
    emptyStack(this);
    for (const g of this.graphs.values()) if (g.isMaterial) g.dispose();
    this.graphs.clear(); this.maps.clear();
  }

  get field() { return this.A; }

  dusk(day: number, metered: boolean) { const { glow, floor } = nightLight(day, metered, this.floor[1] / FLOOR_LIGHT[1]); (this.dark.value as THREE.Vector2).set(glow, 1 - floor); }

  tune(c: Controls, fields: FloorField[]) {
    if (c.contrastEase !== undefined) { this.ease = c.contrastEase; this.soft = c.contrastEase > 0; }
    if (c.ambientFloor !== undefined) this.floor = FLOOR_LIGHT.map((v) => (v / FLOOR_LIGHT[1]) * c.ambientFloor!) as [number, number, number];
    if (c.gloss !== undefined && this.R.cube) this.gloss = c.gloss;
    const by = c.daytimeLamps;
    if (!by) return;
    const G = this.G, rest = by['*'] ?? 1, img = this.C.image as unknown as { data: Uint8Array; height: number };
    const share = (this.share = new Float32Array(G.n * fields.length)), data = new Uint8Array(img.data.length * 2);
    data.set(img.data);
    fields.forEach((f, i) => share.set(f.perRoom((id) => (Object.hasOwn(by, id) ? by[id] : rest), rest), i * G.n));
    share.forEach((v, k) => (data[img.data.length + k * 4] = Math.round(v * 255)));
    this.C.dispose();
    this.C = dataTex(data, G.nx, img.height * 2, THREE.UnsignedByteType); this.tC = T.texture(this.C);
  }
  lampShare(x: number, z: number, i: number) {
    if (!this.share) return 1;
    const k = this.G.at(x, z);
    return k < 0 ? 1 : 1 + (this.share[i * this.G.n + k] - 1) * this.daylight.value;
  }

  get live() { return { glow: GLOW, dark: this.dark.value as THREE.Vector2, floor: this.floor, chroma: this.soft ? 1 - 0.2 * this.ease : 1 }; }

  private probe(push: number, n: N = T.normalWorldGeometry): N {
    const G = this.G, F = this.floors;
    const w = T.positionWorld.add(n.mul(push));
    const q = this.X.mul(vec4(w, 1)).xyz.toVar();
    const row = float(0).toVar(), base = float(F[0].y).toVar(), clear = float(F[0].clear).toVar();
    for (let i = 1; i < F.length; i++) If(q.y.greaterThan(F[i].y - 0.12), () => { row.assign(i); base.assign(F[i].y); clear.assign(F[i].clear); });
    const u = q.x.sub(G.x0).div(G.nx * G.cell).clamp(0.5 / G.nx, 1 - 0.5 / G.nx), v = q.z.sub(G.z0).div(G.nz * G.cell).clamp(0.5 / G.nz, 1 - 0.5 / G.nz);
    const st = vec2(u, v.add(row).div(F.length)).toVar();
    const a = this.tA.sample(this.sky ? this.sky.top(st) : st).level(0).toVar(), b = this.tB.sample(st).level(0).toVar();
    const inside = T.step(1.5, b.a);
    let ct = st, gate = mix(1, this.on, a.a).mul(this.lamp);
    if (this.share) { ct = vec2(st.x, st.y.mul(0.5)).toVar(); gate = gate.mul(mix(1, this.tC.sample(ct.add(vec2(0, 0.5))).level(0).x, this.daylight)); }
    return { q, st: ct, day: a.rgb, lamp: b.rgb, gate, dark: this.dark.mul(a.a.mul(this.on.oneMinus())), shade: saturate(b.a.sub(inside.mul(2))), inside, h: q.y.sub(base).div(clear).clamp(0, 1) };
  }

  private source(s: Source, gain?: N, near?: N, soft = 0.4): N {
    const t = 'attr' in s ? null : T.texture(s.map, T.uv(this.ch));
    const c = ((s as N).node ?? ('attr' in s ? T.attribute(s.attr, 'vec3') : this.enc === 'rgbm' ? T.sRGBTransferEOTF(t.rgb).mul(t.a) : t.rgb).mul(T.uniform(s.scale))).toVar();
    if (this.balanced && gain) c.mulAssign(gain);
    if (this.soft && near) {
      const L = max(T.luminance(c), 2e-3), ref = max(T.luminance(near), 0.02);
      c.mulAssign(ref.div(L).clamp(0.25, 8).pow(soft * this.ease));
      c.assign(mix(vec3(T.luminance(c)), c, this.ease === 1 ? 0.8 : 1 - 0.2 * this.ease));
    }
    return c.div(T.luminance(c).mul(0.45).add(1)).mul(1.15);
  }

  private key(l: Lit) {
    const id = (s?: Source) => { if (!s) return '-'; if ('attr' in s) return s.attr + s.scale; if (!this.maps.has(s.map)) this.maps.set(s.map, this.maps.size); return `${this.maps.get(s.map)}x${s.scale}`; };
    return `${LAYERS.map((k) => id(l.layers[k])).join()}|${+l.vertexAO}`;
  }

  private graph(l: Lit, sheer = false, clear = false, u?: Blend): N {
    const gloss = clear ? 1 : this.gloss, key = this.key(l) + (sheer ? '|s' : '') + (gloss > 1 ? '|g' : '') + (clear && this.sun ? '|c' : '') + (u ? `|u${u.key}` : '');
    let g = this.graphs.get(key);
    if (g) return g;
    const R = this.R, e = this.o.elements;
    const ax = vec3(e[0], e[4], e[8]), az = vec3(e[2], e[6], e[10]);
    const src = (k: Layer, gain: N, near: N, soft: number) => this.source(l.layers[k]!, gain, near, soft);
    const { daylight: bd, lamps: bl, combined: bc } = l.layers, baked = !!(bd || bl || bc);
    g = {
      key: `${this.id}:${key}`,
      gate: (model: N, direct: N) => gateSun(model, direct, clear ? null : this.sunlight?.reaches),
      fill: (f: N): N => {
        const n = u ? T.normalWorld.toVar() : T.normalWorld, up = n.y.mul(0.5).add(0.5);
        const relief = dot(n.sub(T.normalWorldGeometry), normalize(vec3(0.35, 1, 0.25).add(f.flow.mul(1.5)))).mul(1.1).add(1).clamp(0.5, 1.6);
        const openDay = (): N => (sheer ? f.day.mul(1.7) : f.day.mul(max(float(0.25), float(0.95).add(dot(n, f.flow).mul(0.9)).add(n.y.mul(0.25)))));
        const choose = (k: Layer, has: unknown, lit: () => N, open: () => N): N => (u && has ? u.choose(k, lit, open) : has ? lit() : open());
        let day: N = choose('daylight', bd, () => src('daylight', f.gainDay, f.day, 0.35).mul(relief), openDay);
        const overhead = mix(float(0.7), float(1.3), up).mul(n.x.mul(0.1).add(n.z.mul(-0.07)).add(1)).mul(mix(0.88, 1.08, f.h));
        const openLamp = (): N => (sheer ? f.lamp : f.lamp.mul(overhead));
        let lamp: N = choose('lamps', bl, () => src('lamps', f.gainLamp, f.lamp, 0.5).mul(relief), openLamp);
        if (this.lamps && (u || !bc) && !sheer && !clear) lamp = this.lamps.light(lamp, f, u && bl ? u.pick('lamps', 1, 0) : !!bl);
        if (bc) {
          const both = f.day.add(f.lamp), share = saturate(T.luminance(f.day).div(max(T.luminance(both), 1e-4))).toVar(), c = src('combined', f.gainLamp, both, 0.45).mul(relief).toVar();
          const before = [day, lamp];
          day = c.mul(share); lamp = c.mul(share.oneMinus());
          if (u) { day = u.pick('combined', day, before[0]); lamp = u.pick('combined', lamp, before[1]); }
        }
        const open = u && !sheer ? u.pick('any', float(1), mix(f.shade, 1, smoothstep(0.02, 0.2, f.h))) : baked || sheer ? float(1) : mix(f.shade, 1, smoothstep(0.02, 0.2, f.h));
        const D = vec3(day).toVar(), sky = (this.sky ? this.sky.light(D, this.day, f) : D.mul(this.day)).add(vec3(...GLOW).mul(T.luminance(D).mul(f.dark.x)));
        return sky.add(lamp.mul(f.gate)).mul(open).add(vec3(...this.floor).mul(up.mul(0.4).add(0.8).mul(f.dark.y.oneMinus()))).mul(this.seen);
      },
      run: (b: N, model: N, direct: N, indirect: N) => {
        const c = b.context, f = this.probe(u ? u.pick('any', 0.25, 0.3) : baked ? 0.25 : 0.3);
        if (this.sun && !clear) this.sunlight?.apply(c, f);
        const fl = this.tC.sample(f.st).level(0).toVar();
        f.gainDay = decodeGain(fl.z); f.gainLamp = decodeGain(fl.w);
        f.flow = ax.mul(fl.x.mul(2).sub(1)).add(az.mul(fl.y.mul(2).sub(1))).toVar();
        const fill = castFill(this, g.fill, f, sheer || clear).toVar('homeFill');
        const level = T.luminance(fill).toVar();
        if (!clear) markSun(c);
        let shiny: N = null, lift: N = 1;
        if (gloss > 1) {
          const D = T.luminance(f.day.mul(this.day)).toVar(), lit = D.div(max(D.add(T.luminance(f.lamp).mul(f.gate)), 1e-3));
          shiny = smoothstep(0.25, 0.6, T.roughness).oneMinus().mul(saturate(T.metalness).oneMinus()).toVar();
          lift = mix(1, mix(1 + (gloss - 1) * 0.25, gloss, smoothstep(0.1, 0.7, lit)), shiny);
          lift = lift.toVar();
        }
        if (R.tier.lamps) {
          const hold = saturate(T.luminance(f.lamp).mul(f.gate).mul(3)).mul(this.seen).toVar();
          const share = u ? u.pick('lamp', 0.12, 0.4) : bl || bc ? 0.12 : 0.4;
          liveLamps(b, model, direct, { count: this.lampCount, at: this.P, col: this.K, hold, diffuse: share, specular: shiny ? mix(0.6, (0.6 * (1 + gloss)) / 2, shiny) : 0.6 }, c.reflectedLight);
        }
        c.irradiance.assign(fill.mul(Math.PI));
        const at = (d: N, r: N): N => {
          const base = fill.mul(mix(float(0.55), float(1.35), d.y.mul(0.5).add(0.5))), plain = shiny ? base.mul(lift) : base;
          if (!R.cube) return plain;
          const p = T.positionWorld, out = plain.toVar();
          If(R.probeOn.greaterThan(0), () => {
            const s = d.add(vec3(1.3e-4, 1.1e-4, 1.7e-4)), c0 = p.clamp(R.probeMin.add(0.05), R.probeMax.sub(0.05));
            const t1 = max(R.probeMax.sub(c0).div(s), R.probeMin.sub(c0).div(s)), t = min(min(t1.x, t1.y), t1.z).clamp(0, 40);
            const box = normalize(c0.add(d.mul(t)).sub(R.probeAt));
            const edge = max(R.probeMin.sub(p), p.sub(R.probeMax)), inside = smoothstep(0.15, 1.2, max(max(edge.x, edge.y), edge.z)).oneMinus();
            let occ = mix(1, saturate(level.mul(2.6)).mul(0.8).add(0.2), r.mul(0.8).add(0.2));
            if (shiny) occ = mix(occ, lift, shiny);
            out.assign(mix(plain, min(R.radiance(normalize(mix(box, d, r.mul(r).mul(0.8))), r.clamp(0, 1)), 6).mul(occ), inside.mul(R.probeOn)));
          });
          return out;
        };
        c.radiance.assign(vec3(0));
        if (model.clearcoat) model.clearcoatRadiance.assign(vec3(0));
        model.indirectRadiance(at, b);
        indirect.call(model, b);
      },
    };
    this.graphs.set(key, g);
    return g;
  }

  private gate(): N {
    let g = this.graphs.get('gate');
    if (!g) this.graphs.set('gate', (g = Fn(() => vec3(T.materialEmissive).mul(this.probe(0.1).gate).mul(max(this.seen, 1)))()));
    return g;
  }

  surface(src: THREE.MeshStandardMaterial, l: Lit, kind: 'surface' | 'lamp' | 'glass', street?: Street): THREE.Material {
    const g = l.indoor ? this.graph(l, kind === 'surface' && isSheer(src), kind === 'glass') : null;
    const h: Hook | null = g ? { key: g.key, run: g.run, gate: g.gate, sun: this.sun, glass: kind === 'glass' } : kind !== 'glass' ? null : this.share ? { ...OUTSIDE, key: `${this.id}:outside`, lamps: this.mirrored } : OUTSIDE;
    const m = convert(src, h && street ? { ...h, key: `${h.key}|${street.of.key}${street.over ? '+' : ''}`, street } : h);
    if (m && kind === 'glass') notePane(m, { id: h!.key === OUTSIDE.key ? OUTSIDE.key : this.id, look: street?.look ?? null, over: !!street?.over, pane });
    if (!l.indoor || !m) return m ?? src;
    m.userData.weather = false; m.userData.ownLight = true;
    keep(m);
    if (kind === 'lamp') m.emissiveNode = this.gate();
    const used = Object.values(l.layers);
    if (used.some((s) => 'attr' in s && s.attr === 'color')) m.vertexColors = false;
    if (m.aoMap?.channel === this.ch && used.some((s) => 'map' in s)) m.aoMap = null;
    if (l.vertexAO) occlude(m);
    note(m, { id: this.id, lit: l, kind, sheer: kind === 'surface' && isSheer(src), enc: this.enc, ch: this.ch, graph: (u) => this.graph({ indoor: true, layers: u.layers as Lit['layers'], vertexAO: false }, kind === 'surface' && isSheer(src), kind === 'glass', u).run });
    return m;
  }

  frosted(src: THREE.MeshStandardMaterial): THREE.Material {
    const F = frostOf(src), lit = src.emissiveIntensity > 0 && src.emissive.getHex() !== 0;
    const key = `frost${JSON.stringify(F)}${src.map?.uuid ?? ''}${lit ? src.uuid : ''}`;
    let g = this.graphs.get(key);
    if (g) return g;
    const tint = src.color, k = tint.clone().multiplyScalar(1 / Math.max(tint.r, tint.g, tint.b, 0.05)).lerp(new THREE.Color(1, 1, 1), 0.6);
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    m.name = 'glass_frosted'; m.userData.ownLight = true;
    if (src.map) m.map = src.map;
    const e = src.emissive.clone().multiplyScalar(src.emissiveIntensity);
    const U = (v: unknown) => T.uniform(v), C = (c: THREE.Color) => U(new THREE.Vector3(c.r, c.g, c.b));
    const night = U(F.night), byDay = U(F.day), scatter = U(F.scatter), gloss = U(F.sheen), hue = U(new THREE.Vector3(...F.tint)), inner = C(k), lit0 = C(e);
    m.colorNode = Fn(() => {
      const d = normalize(T.positionWorld.sub(T.cameraPosition)).toVar(), g0 = T.normalWorldGeometry;
      const n = g0.mul(T.step(dot(d, g0), 0).mul(2).sub(1)).toVar();
      const front = this.probe(0.7, n), back = this.probe(-0.7, n), sky = skyLight().toVar();
      const room = (f: N): N => f.day.mul(this.day.add(vec3(...GLOW).mul(f.dark.x))).add(f.lamp.mul(f.gate)).add(vec3(...this.floor));
      const within = room(front).mul(0.45).add(mix(sky.mul(front.h.mul(1.2).add(0.9)), room(back).mul(1.2), back.inside)).mul(this.seen);
      const glow = back.lamp.mul(back.gate).mul(vec3(1.1, 1, 0.85)).mul(back.inside).mul(mix(night, byDay, this.daylight)).mul(mix(0.5, 1.4, smoothstep(0.3, 0.85, back.h))).toVar();
      const body = sky.mul(scatter).add(glow.div(T.luminance(glow).mul(1.5).add(1)));
      const r = T.reflect(d, n).toVar(), edge = saturate(dot(d, n).negate()).oneMinus().pow(3);
      const sheen = outdoors(normalize(vec3(r.x, r.y.mul(1.5).add(back.h.sub(0.6)), r.z))).mul(edge.mul(0.3).add(0.1).mul(gloss));
      const own = src.map ? hue.mul(T.materialColor.rgb) : hue;
      let face = body.mul(own).add(sheen);
      if (lit) { const c = lit0; face = face.add(src.emissiveMap ? c.mul(T.texture(src.emissiveMap).rgb) : c); }
      return mix(face, within.mul(inner), front.inside);
    })();
    g = m; this.graphs.set(key, g);
    return g;
  }

  mirror(): THREE.Material {
    let g = this.graphs.get('mirror');
    if (g) return g;
    const R = this.R, m = new THREE.MeshBasicNodeMaterial({ fog: false });
    m.name = 'mirror'; m.userData.ownLight = true;
    m.colorNode = Fn(() => {
      const d = normalize(T.reflect(T.positionWorld.sub(T.cameraPosition).normalize(), T.normalWorldGeometry)).toVar();
      const f = this.probe(0.4);
      const out = f.day.mul(this.day.add(vec3(...GLOW).mul(f.dark.x))).add(f.lamp.mul(f.gate)).mul(d.y.mul(0.35).add(0.8)).mul(this.seen).toVar();
      if (R.cube) out.assign(mix(out, min(R.radiance(d, float(0)), 8), R.probeOn));
      if (R.tier.mirror) {
        const s = R.mirrorXf.mul(vec4(T.positionWorld, 1)).xyz.toVar();
        const on = T.step(T.abs(s.z), 0.03).mul(T.step(0, s.x)).mul(T.step(s.x, 1)).mul(T.step(0, s.y)).mul(T.step(s.y, 1)).mul(R.mirrorOn);
        out.assign(mix(out, min(R.flat.sample(vec2(s.x, s.y.oneMinus())).level(0).rgb, 12), on));
      }
      return out.mul(vec3(0.9, 0.93, 0.92));
    })();
    g = m; this.graphs.set('mirror', g);
    return g;
  }
}

interface Hook { key: string; run: N | null; gate?: N; sun: boolean; glass: boolean; lamps?: N; street?: Street }
type Street = { of: StreetGlass; look: THREE.Vector4; over?: boolean };
const OUTSIDE: Hook = { key: 'outside', run: null, sun: true, glass: true };
const SPEC = T.property('vec3', 'totalSpecular');

function install(m: N, h: Hook) {
  m.customProgramCacheKey = () => THREE.NodeMaterial.prototype.customProgramCacheKey.call(m) + h.key + (h.glass ? 'g' : '');
  const base = m.setupLightingModel.bind(m);
  m.setupLightingModel = (b: N) => {
    const model = base(b), direct = model.direct, indirect = model.indirect;
    if (h.run) {
      model.direct = (input: N, bb: N) => { if (h.sun && input.lightNode?.shadowNode) direct.call(model, input, bb); };
      model.indirect = (bb: N) => h.run(bb, model, direct, indirect);
      if (h.sun) h.gate?.(model, direct);
    } else if (h.lamps) {
      model.direct = (input: N, bb: N) => direct.call(model, input.lightNode?.light && !input.lightNode.light.isLight ? { ...input, lightColor: input.lightColor.mul(h.lamps) } : input, bb);
    }
    if (h.street) {
      const finish = model.finish;
      model.finish = (bb: N) => { GLINT.assign(bb.context.reflectedLight.directSpecular); finish.call(model, bb); };
    }
    return model;
  };
  if (h.run) m.setupEnvironment = () => null;
  if (h.glass) {
    Object.assign(m, { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false, metalness: 0, metalnessMap: null });
    m.roughness = Math.max(0.04, m.roughness);
    m.outputNode = h.street ? h.street.of.output(pane, h.street.look, undefined, !!h.street.over) : Fn(pane)();
  }
  return m;
}

const SHEEN = T.uniform(1).onObjectUpdate(({ material }: N) => sheenOf(material));
const pane = () => {
  const body = T.output.rgb.sub(SPEC).max(0), a = T.diffuseColor.a;
  const F = float(0.04).add(float(0.96).mul(saturate(dot(T.normalView, T.positionViewDirection)).oneMinus().pow(5)));
  return vec4(body.mul(a).add(min(SPEC, 6).mul(SHEEN)), a.add(a.oneMinus().mul(F)));
};

export const isSheer = (m: THREE.Material) => m.transparent && m.opacity >= 0.4 && !/decal|stain|shadow|grime|dirt|puddle|blob|(^|_)ao($|_)/i.test(m.name);

export function convert(src: THREE.MeshStandardMaterial, h: Hook | null): THREE.MeshStandardNodeMaterial | null {
  if (!src.isMeshStandardMaterial) return null;
  const m: N = (src as N).isMeshPhysicalMaterial ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
  for (const k in src) if (k !== 'uuid' && src[k as keyof typeof src] !== undefined) m[k] = (src as N)[k];
  m.color = src.color.clone(); m.emissive = src.emissive.clone(); m.userData = { ...src.userData };
  if (m.transmission > 0) { m.transmission = 0; m.transmissionMap = null; }
  return h ? install(m, h) : m;
}

function occlude(m: THREE.MeshStandardNodeMaterial) {
  m.vertexColors = false; m.aoNode = (m.aoMap ? AO_BOTH : AO_ONLY) as N;
  return m;
}
const AO_ONLY = T.vertexColor().r, AO_BOTH = T.materialAO.mul(AO_ONLY);
const KEPT = T.materialNormal.mul(T.faceDirection);
export const keepsNormal = (m: THREE.Material) => m.userData?.keep_backface_normal === true && m.side === THREE.DoubleSide;
function keep(m: THREE.MeshStandardNodeMaterial) { if (keepsNormal(m)) m.normalNode = KEPT as N; return m; }

export const outdoorSurface = (src: THREE.MeshStandardMaterial, ao: boolean) => { const m = keep(convert(src, null)!); return ao ? occlude(m) : m; };

export function viewMaterial(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  m.name = 'window_view'; m.userData.ownLight = true;
  const d = normalize(T.positionWorld.sub(T.cameraPosition));
  m.colorNode = outdoors(normalize(vec3(d.x, d.y.mul(1.4), d.z))).mul(0.85);
  return m;
}
