import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { farPanes, gridded, isCard, paintedKind, ruled, RULES, type FarFix } from './glass.ts';
import { glassLight, measure, packLength, packSize, roomGlass, unpackLength, unpackSize, type Opening } from './glass-room.ts';
import { unfoldStrips } from './glass-strips.ts';
import { schedule, setOverShare, setSchedule } from './seamless/shared.ts';
import { holdLit, litKind, paneData, shareRanks } from './windows.ts';

type N = any;
const T: N = TSL;
const { mix, float, vec2, vec3, fract, floor, step, smoothstep } = T;

export const GLASS = '#3a444e', GLASS_ROUGH = 0.1, GLASS_METAL = 0.85;
const PEAK = 0.55;

interface Night { night: N; busy: N; glow(key: string, make: () => N): N }
export interface Glazing { kind: 'window' | 'card' | 'dark' | 'far'; always?: boolean; share: number; seed: number; fix?: FarFix; unlit?: boolean;   over?: boolean; halls?: number[][];   fine?: boolean }

const rnd = (x: N, k: number): N => fract(x.mul(k).add(0.37));

function pane(night: Night, o: Opening): { color: N; rough: N; glow: N } {
  const L = glassLight(night);
  return L.off ? flat(o.at, o.id, o.on, night.night, o.even) : roomGlass(o, night.night, L);
}

function flat(at: N, id: N, on: N, night: N, even?: N) {
  const a = rnd(id, 91.7), b = rnd(id, 37.3), c = rnd(id, 13.1);
  const edge = smoothstep(0, 0.18, T.min(T.min(at.x, at.x.oneMinus()), T.min(at.y, at.y.oneMinus())));
  const base = new THREE.Color(GLASS);
  const soft = (v: N, calm: N): N => (even ? mix(v, calm, even) : v);
  const color = vec3(base.r, base.g, base.b).mul(soft(mix(0.75, 1.25, a).mul(mix(0.7, 1.2, at.y)), float(1)));
  const rough = mix(GLASS_ROUGH * 0.6, GLASS_ROUGH * 1.6, b);
  const graze = T.normalView.dot(T.positionViewDirection).abs().clamp(0, 1).oneMinus().pow(3);
  const slant = smoothstep(0.15, 1.1, at.y.add(at.x.sub(0.5).mul(0.45)).add(c.sub(0.5).mul(0.5)));
  const sheen = vec3(0.5, 0.62, 0.8).mul(soft(mix(0.012, 0.07, slant), float(0.035))).mul(graze.mul(2.5).add(1)).mul(mix(0.6, 1, edge)).mul(smoothstep(0.1, 0.7, night).oneMinus());
  const d = at.sub(vec2(mix(0.3, 0.7, b), mix(0.5, 0.75, c))).mul(vec2(1.5, 1.25));
  const pool = smoothstep(0.05, 0.95, d.length()).oneMinus();
  const fall = pool.mul(pool).mul(0.85).add(0.12).mul(mix(0.35, 1, edge));
  const tint = mix(vec3(1.0, 0.5, 0.2), vec3(1.0, 0.68, 0.38), a);
  const glow = tint.mul(soft(fall, mix(0.22, 0.42, pool))).mul(soft(mix(0.45, 1.2, a.add(c).mul(0.5)), mix(0.75, 0.95, a))).mul(PEAK).mul(on);
  return { color, rough, glow: glow.add(sheen) };
}

const attr = () => T.attribute('pane', 'vec4');
const across = () => 0, upward = (d: Float32Array) => (i: number) => (d[i * 4 + 2] < 0 ? 1 : 3);
const measured = new WeakMap<Float32Array, number>();
 
const BARE = 65536;
function sized(pos: ArrayLike<number>, idx: ArrayLike<number>, d: Float32Array, bare = measured.get(d) ?? 0) {
  measured.set(d, bare);
  measure(pos, idx, d, across, upward(d), (i, w, h) => {
    d[i * 4 + (d[i * 4 + 2] < 0 ? 3 : 1)] = packSize(w, h) + bare;
  });
}
function sizeOf(w: N) {
  const v = floor(w.z.lessThan(0).select(w.w, w.y).add(0.5)), bare = step(BARE, v);
  return { size: unpackSize(v.sub(bare.mul(BARE))), bars: bare.oneMinus() };
}
const FAR_W = 2, FAR_H = 8;
const FAR_BARE = 256;
function sizedFar(pos: ArrayLike<number>, idx: ArrayLike<number>, d: Float32Array, bare: boolean) {
  measure(pos, idx, d, across, () => 1, (i, w, h) => {
    const g = d[i * 4 + 3];
    if (!g) return;
    const z = d[i * 4 + 2], wall = z >= 1 ? 1 : 0;
    d[i * 4 + 2] = (packLength(w) + (bare ? FAR_BARE : 0)) * FAR_W + wall + (z - wall);
    d[i * 4 + 3] = Math.sign(g) * (packLength(h) * FAR_H + Math.min(Math.abs(g), FAR_H - 0.5));
  });
}
const holding = new WeakSet<THREE.Material>();
const overlays = new WeakMap<object, { color: N; rough: N; metal: N; glow: N }>();

function frameCover(q: N, half: N): N {
  const px = T.fwidth(q).max(1e-4), f = fract(q), d = T.min(f, f.oneMinus());
  const line = smoothstep(half.sub(px.mul(0.5)), half.add(px.mul(0.5)), d).oneMinus();
  const even = mix(line, half.mul(2), smoothstep(0.2, 0.6, T.max(px.x, px.y)));
  return T.max(even.x, even.y);
}

function windowLook(night: Night, strips: boolean, held = false, over = false, mask?: N) {
  const w = attr(), s = schedule(), seed = s.seed, share = over ? s.over : s.share;
  let at = vec2(w.x, w.w), q = at, rank = w.z;
  if (strips) {
    const cell = floor(w.xy), h = fract(T.sin(cell.x.mul(12.9898).add(cell.y.mul(78.233)).add(seed)).mul(43758.5453)), strip = w.z.lessThan(0);
    rank = strip.select(held ? w.z.lessThan(-1.5).select(h.mul(share.mul(0.44)), h) : h, w.z); at = strip.select(fract(w.xy), at); q = strip.select(w.xy, q);
  }
  const on = step(rank.add(0.0001), share.mul(night.busy)), t = rnd(rank, 91.7).mul(0.45).add(0.2);
  return pane(night, { ...sizeOf(w), q, at, id: rank, on: on.mul(smoothstep(t, t.add(0.08), night.night)), mask });
}

export function glazingFor(s: THREE.MeshPhysicalMaterial, kind: string | null, L: { id?: string; level?: number; revision?: unknown; share: number; seed: number }, lit: boolean, shape: () => { pos: number[]; idx: number[] }): Glazing | null {
  if (!s.color || s.transparent || s.alphaTest > 0 || s.transmission > 0) return null;
  const p = paintedKind(s.name, L.id, L.level, L.revision), own = { share: L.share, seed: L.seed, halls: RULES.halls?.[ruled(L.id, L.revision) ?? ''], fine: !L.level };
  if (!p) return null;
  const plain = !(s.map || s.emissiveMap);
  if (plain && ((p !== 'window' && !(p === 'far' && kind === 'night')) || !s.emissive)) return null;
  const unlit = !s.emissive;
  if (unlit) { if (!(s as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial) return null; kind = litKind(s.name); }
  if (p === 'far') {
    const fix = RULES.far[`${ruled(L.id, L.revision)}/${L.level}/${s.name}`];
    if (unlit) return fix?.glass && !fix.mixed ? { ...own, kind: 'far', fix, unlit } : null;
    if (kind === 'window') {
      if (!lit || !fix?.glass || fix.mixed) return null;
      const { lit: share, ...rest } = fix;
      return gridded(rest) ? { ...own, kind: 'far', fix: { lit: L.share, ...fix } } : { ...own, kind: 'far', fix, over: true, share: share ?? L.share };
    }
    return (s.emissiveMap || (plain && fix?.dark)) && (fix?.glass || fix?.mixed) ? { ...own, kind: 'far', always: kind === 'always', fix } : null;
  }
  if (p === 'window') kind = 'window';
  if (p === 'card') { const g = shape(); if (!isCard(g.pos, g.idx)) return null; }
  const glows = unlit || s.emissive.r + s.emissive.g + s.emissive.b > 0;
  return { ...own, kind: kind === 'window' ? (lit ? 'window' : 'dark') : glows && kind ? 'card' : 'dark', always: kind === 'always' };
}

export function soupOf(meshes: THREE.Mesh[]) {
  const pos: number[] = [], idx: number[] = [], v = new THREE.Vector3();
  for (const m of meshes) {
    const P = m.geometry.attributes.position, I = m.geometry.index, base = pos.length / 3;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); pos.push(v.x, v.y, v.z); }
    for (let i = 0; i < (I ?? P).count; i++) idx.push(base + (I ? I.getX(i) : i));
  }
  return { pos, idx };
}

export function glaze(n: THREE.MeshStandardNodeMaterial, g: Glazing) {
  const raw = n as N;
  if (raw.isMeshBasicMaterial) { delete raw.isMeshBasicMaterial; raw.type = 'MeshStandardNodeMaterial'; }
  if (g.kind === 'far') return;
  for (const [k, v] of Object.entries(n)) if ((v as THREE.Texture | null)?.isTexture) (n as N)[k] = null;
  n.color = new THREE.Color(GLASS); n.roughness = GLASS_ROUGH; n.metalness = GLASS_METAL; n.vertexColors = false;
}

export function dressGlass(geo: THREE.BufferGeometry, m: THREE.MeshStandardNodeMaterial, g: Glazing, night: Night, cell: [number, number], striped: Set<THREE.Material>, copies = false) {
  const pos = geo.attributes.position.array, idx = geo.index!.array;
  const set = (data: Float32Array) => geo.setAttribute('pane', new THREE.BufferAttribute(data, 4));
  const use = (key: string, make: () => { color: N; rough: N; glow: N; metal?: N }) => {
    let made: ReturnType<typeof make> | undefined;
    const get = () => (made ??= make());
    m.colorNode = night.glow(`${key}:c`, () => T.vec4(get().color, 1));
    m.roughnessNode = night.glow(`${key}:r`, () => get().rough);
    m.emissiveNode = night.glow(`${key}:e`, () => get().glow);
    const metal = night.glow(`${key}:m`, () => get().metal ?? float(GLASS_METAL));
    if (g.kind === 'far') m.metalnessNode = metal;
  };
  if (g.over) {
    const uv = geo.attributes.uv?.array, p = paneData(pos, idx, cell, g.seed, true);
    let a = (uv && g.fix && farPanes(pos, uv, idx, g.fix)) || new Float32Array((pos.length / 3) * 4);
    if (p.strips && !glassLight(night).off) {
      geo.setAttribute('glazed', new THREE.BufferAttribute(a, 4));
      p.data = unfoldStrips(geo, p.data, cell);
      a = geo.attributes.glazed.array as Float32Array;
    }
    const c = geo.attributes.color, mask = new Float32Array(p.data.length / 4);
    for (let i = 0; i < mask.length; i++) if (a[i * 4 + 3] > 0) { mask[i] = 1; c?.setXYZ(i, 1, 1, 1); }
    if (!glassLight(night).off) sized(geo.attributes.position.array, geo.index!.array, p.data, g.fine ? BARE : 0);
    set(p.data);
    geo.setAttribute('glazed', new THREE.BufferAttribute(mask, 1));
    setOverShare(m, g.share, g.seed);
    const base: N = m.emissiveNode;
    let o = overlays.get(base);
    if (!o) {
      const on = T.attribute('glazed', 'float'), w = windowLook(night, striped.has(m), false, true, on);
      overlays.set(base, (o = {
        color: T.vec4(mix(vec3(T.materialColor), w.color, on), 1), rough: mix(float(T.materialRoughness), w.rough, on),
        metal: mix(float(T.materialMetalness), float(GLASS_METAL), on), glow: mix(vec3(base), w.glow, on),
      }));
    }
    m.colorNode = o.color; m.roughnessNode = o.rough; m.metalnessNode = o.metal; m.emissiveNode = o.glow;
    return;
  }
  if (g.kind === 'far') {
    const fix = g.fix ?? {}, grid = gridded(fix), bars = fix.frame ? new Float32Array((pos.length / 3) * 4).fill(1) : undefined;
    const c = geo.attributes.color, uv = geo.attributes.uv?.array ?? (fix.dark ? new Float32Array((pos.length / 3) * 2) : undefined);
    const shade = c && ((i: number) => 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i));
    const a = (uv && g.fix && farPanes(pos, uv, idx, g.fix, bars, shade)) || new Float32Array((pos.length / 3) * 4);
    const rooms = !glassLight(night).off;
    if (rooms) sizedFar(pos, idx, a, !!g.fine);
    set(a);
    if (bars) geo.setAttribute('grid', new THREE.BufferAttribute(bars, 4));
    const dark = 1 - Math.min(1, Math.max(0, fix.lit ?? 0.65));
    if (grid) setSchedule(m, dark, 0);
    if (c && !fix.above) for (let i = 0; i < c.count; i++) if (a[i * 4 + 3] > 0) c.setXYZ(i, 1, 1, 1);
    use(`glass:far:${g.always ? 1 : 0}${g.unlit ? ':u' : ''}${grid ? `:g${fix.lit === undefined ? '' : 'l'}${bars ? 'f' : ''}${fix.even ? 'e' : ''}${fix.above ? 'a' : ''}${fix.tint ? `t${fix.tint.join()}` : ''}` : ''}`, () => {
      let w = attr(), size: N = vec2(2, 2), drawn: N = null;
      if (rooms) {
        const raw = w, kw = floor(raw.z.add(0.0001).div(FAR_W)), kh = floor(raw.w.abs().add(0.001).div(FAR_H));
        const bare = step(FAR_BARE, kw);
        size = unpackLength(vec2(kw.sub(bare.mul(FAR_BARE)), kh)); drawn = bare.oneMinus();
        w = T.vec4(raw.x, raw.y, raw.z.sub(kw.mul(FAR_W)), raw.w.abs().sub(kh.mul(FAR_H)).max(0).mul(T.sign(raw.w)));
      }
      const e = vec3(g.unlit ? T.materialColor : T.materialEmissive), framed = step(w.w, -0.001);
      const whole = mix(step(0.001, w.w), smoothstep(0.01, 0.04, T.max(e.r, T.max(e.g, e.b))), framed);
      const mask = fix.above ? whole.mul(smoothstep(T.fwidth(w.y).negate().min(-1e-4), 0, w.y)) : whole;
      const x = w.x, col = floor(x.sub(0.0001).max(0)), row = grid ? floor(w.y.sub(0.0001).max(0)) : null;
      const id = fract(w.z.add(col.mul(0.618)).add(grid ? row.mul(0.382) : 0));
      const lit = g.always ? float(1) : smoothstep(0.15, 0.8, night.night), dusk = fix.above ? lit.mul(whole.oneMinus()) : lit;

      const on = mix(fix.lit === undefined ? 0.1 : 0, 1, step(grid ? schedule().share : 0.35, rnd(id, 53.9))).mul(w.w.abs()).mul(grid ? smoothstep(0.15, 0.8, night.night) : dusk);
      const at = vec2(x.sub(col), grid ? w.y.sub(row) : w.y);
      let p = pane(night, { size, q: w.xy, at, id, on, even: fix.even ? float(1) : bars ? step(1, w.z) : undefined, mask, bars: bars ? null : drawn, tint: fix.tint }), metal: N = float(GLASS_METAL);
      if (bars) {
        const b = T.attribute('grid', 'vec4'), f = frameCover(w.xy.mul(b.xy), b.zw);
        p = { color: mix(p.color, vec3(0.05, 0.05, 0.055), f), rough: mix(p.rough, 0.6, f), glow: p.glow.mul(f.oneMinus()) };
        metal = f.oneMinus().mul(GLASS_METAL);
      }
      if (g.unlit) return { color: p.color.mul(mask), rough: mix(1, p.rough, mask), metal: mask.mul(metal), glow: mix(e, p.glow, mask) };
      return { color: mix(vec3(T.materialColor), p.color, mask), rough: mix(float(T.materialRoughness), p.rough, mask), metal: mix(float(T.materialMetalness), metal, mask), glow: mix(e.mul(dusk), p.glow, mask) };
    });
    return;
  }
  const p = paneData(pos, idx, cell, g.seed, true);
  if (!glassLight(night).off) {
    if (p.strips) p.data = unfoldStrips(geo, p.data, cell);
    sized(geo.attributes.position.array, geo.index!.array, p.data, g.fine ? BARE : 0);
  }
  set(p.data);
  if (g.kind === 'window' && !copies) {
    if (p.strips) striped.add(m);
    if (g.halls && holdLit(pos, p.data, g.halls, g.share)) holding.add(m);
    const s = striped.has(m), held = holding.has(m);
    setSchedule(m, g.share, g.seed);
    use(`glass:win${s ? ':s' : ''}${held ? ':h' : ''}`, () => windowLook(night, s, held));
    return;
  }
  const share = g.kind === 'dark' ? 0 : g.kind === 'card' ? 0.6 : g.share;
  const own = g.kind === 'window';
  if (own) setSchedule(m, share, g.seed);
  use(`glass:${g.kind}:${g.always ? 1 : 0}:${p.strips ? 1 : 0}:${copies ? 1 : 0}`, () => {
    const w = attr(), world = T.positionWorld;
    const cellId = copies ? floor(world.div(vec3(3, 4, 3))) : vec3(floor(w.xy), 0);
    const h = fract(T.sin(T.dot(cellId, vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
    const strip = w.z.lessThan(0), id = copies ? h : strip.select(h, w.z), at = strip.select(fract(w.xy), vec2(w.x, w.w));
    const dusk = g.always ? float(0.6) : smoothstep(0.15, 0.8, night.night);
    return pane(night, { ...sizeOf(w), q: strip.select(w.xy, vec2(w.x, w.w)), at, id, on: step(rnd(id, 7.77), own ? schedule().share : share).mul(dusk) });
  });
}

export function shareWindows(meshes: THREE.Object3D[], cell: [number, number], seed: number, id: string | undefined, share: number, revision?: unknown) {
  const parts = meshes.filter((o): o is THREE.Mesh => !!(o as THREE.Mesh).geometry?.attributes.pane && !(o as THREE.InstancedMesh).isInstancedMesh)
    .map(({ geometry: g }) => ({ pos: g.attributes.position.array, idx: g.index!.array, data: g.attributes.pane.array as Float32Array }));
  if (parts.length < 2) return;
  shareRanks(parts, cell, seed);
  const halls = RULES.halls?.[ruled(id, revision) ?? ''];
  if (halls) for (const p of parts) holdLit(p.pos, p.data, halls, share);
  for (const p of parts) if (measured.has(p.data)) sized(p.pos, p.idx, p.data);
}
