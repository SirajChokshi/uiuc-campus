
import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { markRows } from '../../../../../core/gpu-upload.ts';
import type { N } from '../../../material.ts';
import type { NoiseAt, Shelved } from '../../pack.ts';
import { facadeLikes } from '../../surfaces.ts';
import { wearTable } from '../../weathering.ts';
import { DECK, NOISE, REACH, SWING } from './deal.ts';
import { BROAD_SIZE, CLUSTER_SIZE, RUN_M } from './flecks.ts';
import { CLUSTER as MOTTLE_CLUSTER, CLUSTER_H as MOTTLE_H, CLUSTER_W as MOTTLE_W, FADE, OWN as MOTTLE_OWN, RUN as MOTTLE_RUN, RUN_LEN as MOTTLE_LEN } from './mottled.ts';
import { CHOICES } from './shuffle.ts';
import { PER, ROWS, WIDTH, oneShuffle, unitsOf } from './units.ts';

const T: N = TSL;
const { If, float, int, vec2, vec3, ivec2, mix, max, min, abs, fract, floor, select, smoothstep, saturate, textureLoad } = T;

const GROUP = [1 / 8, 1 / 4];

export interface UnitShading {
  tuv: N; at: N; L: N; dux: N; duy: N;
  layer: N; sid: N; N: N; P: N; T: N; B: N; col: N; tx: N;
}

const seedOf = (x: N, y: N): N => T.uint(x.add(32768)).mul(T.uint(73856093)).bitXor(T.uint(y.add(32768)).mul(T.uint(19349663))).toVar();

export function unitTones(table: THREE.DataTexture, tex: { surfaces: object; noise: NoiseAt[] }, wear?: { flags: N; tab: Shelved }, after = 0) {
  const units = unitsOf(tex.surfaces), img = table.image as { data: Float32Array; width: number; height: number };
  if (!units || img.width !== WIDTH) return undefined;
  const top = img.height - after - ROWS, rows = units.length / 4 / WIDTH;
  const fixed = [...facadeLikes()].filter(([, v]) => v.info.structure === 'fixed').map(([s]) => s);
  if (oneShuffle(units, fixed, wear && wearTable())) wear!.tab.flush();
  img.data.set(units, top * WIDTH * 4);
  markRows(table, top, top + rows);
  const read = (i: N): N => { const k = int(i.add(0.5)).toVar(); return textureLoad(table, ivec2(k.bitAnd(int(WIDTH - 1)), k.shiftRight(int(10)).add(int(top)))).toVar(); };
  const nth = (v: N, i: N): N => T.dot(v, T.step(abs(T.vec4(0, 1, 2, 3).sub(i)), T.vec4(0.5)));

  const shuffle = (tuv: N, layer: N, sid: N, N: N) => {
    const at = textureLoad(table, ivec2(layer.mul(int(PER)).add(int(1)), int(top))).w.toVar();
    If(at.greaterThan(0).and(sid.greaterThanEqual(0)).and(abs(N.y).lessThan(0.7)), () => {
      const S = read(at), y = tuv.y.sub(S.x).mul(S.y).toVar();
      If(S.z.greaterThan(0), () => {
        const row = floor(y).toVar(), bond = floor(S.w.div(32)).toVar(), per = S.w.sub(bond.mul(32)).toVar();
        const k = row.sub(floor(row.div(bond)).mul(bond)).toVar(), q = floor(k.div(4)).toVar();
        const phase = nth(read(at.add(1).add(q)), k.sub(q.mul(4)));
        const seed = seedOf(floor(tuv.x.sub(phase).mul(S.z)), row), turns = floor(S.y.div(bond).add(0.5));
        tuv.addAssign(vec2(floor(T.hash(seed.add(T.uint(2654435761))).mul(per)).div(per), floor(T.hash(seed.add(T.uint(40503))).mul(turns)).mul(bond).div(S.y)));
      }).Else(() => {
        const band = floor(y.div(S.z.negate())).toVar(), round = floor(band.div(CHOICES)).toVar();
        const i = band.sub(round.mul(CHOICES)).add(floor(T.hash(seedOf(round, float(7))).mul(CHOICES))).toVar();
        const j = i.sub(floor(i.div(CHOICES)).mul(CHOICES)).toVar(), q = floor(j.div(4)).toVar();
        tuv.x.addAssign(nth(read(at.add(1).add(q)), j.sub(q.mul(4))));
      });
    });
  };

  const draw = (seed: N): N => T.hash(seed).add(T.hash(seed.add(T.uint(1013904223)))).add(T.hash(seed.add(T.uint(654435761)))).sub(1.5).mul(2);
  const cardOf = (z: N): N => floor(z.add(REACH).mul(DECK / (2 * REACH))).clamp(0, DECK - 1);

  const unitAt = (at: N, H: N) => {
    const f = fract(at).toVar();
    const C = read(H.x.add(min(floor(f.y.mul(H.y)), H.y.sub(1))));
    const above = C.x.lessThanEqual(f.y);
    const y0 = select(above, C.x, C.y).toVar(), y1 = select(C.x.greaterThan(1.5).or(above), C.z, C.x).toVar();
    const U = read(select(above, C.w.add(H.z), C.w).add(min(floor(f.x.mul(H.z)), H.z.sub(1))));
    const right = U.x.lessThanEqual(f.x);
    const x0 = select(right, U.x, U.y).toVar(), x1 = select(U.x.greaterThan(1.5).or(right), U.z, U.x).toVar();
    const mid = at.sub(f).add(vec2(x0.add(x1), y0.add(y1)).mul(0.5)).toVar();
    return { x0, x1, mid };
  };
  const fieldAt = (p: N, size: readonly [number, number], span: N, o: number): N => {
    const a = tex.noise[0](p.div(vec2(size[0], size[1])).add(vec2(o, o * 1.65)), max(T.log2(span.mul(256 / size[1])), 0)).toVar();
    return a.g.sub(NOISE.g).div(NOISE.gsd).add(a.r.sub(NOISE.r).div(NOISE.rsd).mul(NOISE.mix)).mul(NOISE.norm);
  };

  const flecked = (s: UnitShading, H: N, G: N, head: N) => {
    const up = abs(s.dux.y).add(abs(s.duy.y)).max(1e-4).toVar(), along = abs(s.dux.x).add(abs(s.duy.x)).max(1e-4).toVar();
    const span = max(up, along.mul(0.4)).toVar(), courses = span.div(G.z).toVar();
    const reach = smoothstep(12, 6, courses).toVar();
    If(reach.greaterThan(0), () => {
      const F = textureLoad(table, ivec2(head.add(int(1)), int(top))).toVar(), K = read(H.w.sub(2)), M = read(H.w.sub(1));
      const calm = (wear ? min(float(int(wear.flags.add(0.5)).shiftRight(int(11)).add(int(10)).bitAnd(int(15))).mul(0.1), 1).mul(0.6).add(0.4) : float(1)).toVar();
      const near = smoothstep(2, 0.9, courses).toVar();
      const { x0, x1, mid } = unitAt(s.at, H);
      const world = vec2(T.dot(s.P, s.T), T.dot(s.P, s.B)).add(mid.sub(s.at).div(s.L).mul(near)).toVar();
      const broad = fieldAt(world, BROAD_SIZE, span, 0.37).toVar(), cluster = fieldAt(world, CLUSTER_SIZE, span, 0);
      const c = T.sqrt(F.y.mul(F.y).add(F.z.mul(F.z))).toVar();
      const g = cluster.mul(F.y).add(broad.mul(F.z)).div(c).toVar();
      const tone = read(H.w.add(2 * DECK).add(cardOf(g))).rgb.toVar();
      If(near.greaterThan(0), () => {
        const id = floor(mid.mul(256)).toVar(), row = floor(mid.y.div(s.L.y).div(G.z)).toVar();
        const run = floor(mid.x.div(s.L.x).div(RUN_M).add(T.hash(seedOf(row, float(21001)))));
        const rest = T.sqrt(float(1).sub(c.mul(c)).sub(G.x.mul(G.x)));
        const z = g.mul(c).add(draw(seedOf(run, row.add(16001))).mul(G.x)).add(draw(seedOf(id.x, id.y)).mul(rest));
        const deck = select(x1.sub(x0).lessThan(K.w), float(DECK), float(0));
        tone.assign(mix(tone, read(H.w.add(deck).add(cardOf(z))).rgb, near));
      });
      tone.mulAssign(broad.clamp(-2.5, 2.5).mul(M.w).mul(calm).add(1));
      const hue = s.tx.r.div(max(s.tx.b, 0.02)).toVar(), q = hue.mul(hue).toVar();
      const lean = q.mul(M.z).sub(M.x).toVar(), part = saturate(lean.div(max(lean.add(K.x.sub(q.mul(K.z))), 1e-3))).toVar();
      const lit = K.rgb.mul(part).toVar(), face = lit.div(max(lit.add(M.rgb.mul(part.oneMinus())), vec3(1e-3)));
      s.col.mulAssign(tone.sub(1).mul(face).mul(reach).add(1));
    });
  };

  const tones = (s: UnitShading) => {
    const head = s.layer.mul(int(PER)).toVar();
    const H = textureLoad(table, ivec2(head, int(top))).toVar();
    If(H.x.greaterThan(0).and(s.sid.greaterThanEqual(0)).and(abs(s.N.y).lessThan(0.7)), () => {
      const G = textureLoad(table, ivec2(head.add(int(2)), int(top))).toVar();
      If(G.w.greaterThan(0), () => { flecked(s, H, G, head); });
      const up = abs(s.dux.y).add(abs(s.duy.y)).max(1e-4).toVar(), along = abs(s.dux.x).add(abs(s.duy.x)).max(1e-4).toVar();
      const span = max(up, along.mul(0.4)).toVar();
      const courses = span.div(G.z).toVar(), mottled = G.y.lessThan(0);
      const near = select(mottled, smoothstep(FADE.to, FADE.from, courses), smoothstep(1.6, 0.5, courses)).toVar();
      const reach = select(mottled, smoothstep(FADE.gone, FADE.to, courses), near).toVar();
      If(reach.greaterThan(0).and(G.w.lessThanEqual(0)), () => {
        const F = textureLoad(table, ivec2(head.add(int(1)), int(top))).toVar();
        const f = fract(s.at).toVar();
        const C = read(H.x.add(min(floor(f.y.mul(H.y)), H.y.sub(1))));
        const above = C.x.lessThanEqual(f.y);
        const y0 = select(above, C.x, C.y).toVar(), y1 = select(C.x.greaterThan(1.5).or(above), C.z, C.x).toVar();
        const U = read(select(above, C.w.add(H.z), C.w).add(min(floor(f.x.mul(H.z)), H.z.sub(1))));
        const right = U.x.lessThanEqual(f.x);
        const x0 = select(right, U.x, U.y).toVar(), x1 = select(U.x.greaterThan(1.5).or(right), U.z, U.x).toVar();

        const mid = s.at.sub(f).add(vec2(x0.add(x1), y0.add(y1)).mul(0.5)).toVar();
        const world = vec2(T.dot(s.P, s.T), T.dot(s.P, s.B)).add(mid.sub(s.at).div(s.L)).toVar();
        const a = tex.noise[0](world.mul(vec2(GROUP[0], GROUP[1])), max(T.log2(span.mul(256 * GROUP[1])), 0)).toVar();
        const g = a.g.sub(NOISE.g).div(NOISE.gsd).add(a.r.sub(NOISE.r).div(NOISE.rsd).mul(NOISE.mix)).mul(NOISE.norm).toVar();
        const id = floor(mid.mul(256)).toVar(), seed = seedOf(id.x, id.y);
        const r1 = T.hash(seed).toVar(), r2 = T.hash(seed.add(T.uint(1013904223))).toVar(), r3 = T.hash(seed.add(T.uint(654435761))).toVar();
        const c = F.z, own = r1.add(r2).add(r3).sub(1.5).mul(2).toVar();
        const z = g.mul(c).add(own.mul(T.sqrt(float(1).sub(c.mul(c))))).toVar();
        const card = (v: N): N => H.w.add(floor(v.add(REACH).mul(DECK / (2 * REACH))).clamp(0, DECK - 1));
        const group = vec3(0).toVar();
        If(mottled, () => {
          const one = (p: N, q: number): N => T.hash(seedOf(p, float(q)));
          const three = (k: N): N => T.hash(k).add(T.hash(k.add(T.uint(1013904223)))).add(T.hash(k.add(T.uint(654435761)))).sub(1.5).mul(2);
          const row = floor(world.y.div(G.z)).toVar();
          const band = floor(world.y.div(MOTTLE_H).add(one(floor(world.x.div(0.4)), 9011).mul(0.5))).toVar();
          const cell = floor(world.x.div(MOTTLE_W).add(one(band, 9013)).add(one(row, 9029).mul(0.3)));
          const cluster = three(seedOf(cell, band.add(24007))).toVar();
          const run = three(seedOf(floor(world.x.div(one(row, 9001).add(1).mul(MOTTLE_LEN)).add(one(row, 9007))), row.add(28001)));
          z.assign(cluster.mul(MOTTLE_CLUSTER).add(run.mul(MOTTLE_RUN)).add(own.mul(MOTTLE_OWN)));
          group.assign(read(card(cluster).add(DECK)).yzw);
        });
        const D = read(card(z));

        const ex = min(f.x.sub(x0), x1.sub(f.x)).div(s.L.x), ey = min(f.y.sub(y0), y1.sub(f.y)).div(s.L.y);
        const face = saturate(ex.sub(F.x).div(along).add(0.5)).mul(saturate(ey.sub(F.x).div(up).add(0.5)));
        const mask = mix(face.mul(abs(G.y)), float(1), smoothstep(0.5, 2.5, up.div(F.x))).toVar();
        const warm = fract(r1.mul(57.31).add(r2.mul(13.7))).sub(0.5).mul(2).mul(F.y).mul(mask);
        const gain = vec3(SWING[0], SWING[1], SWING[2]).mul(warm).add(1).mul(max(D.x.sub(1).mul(mask).add(1), 0.3)).mul(D.yzw.mul(mask).add(1));
        const far = vec3(g.clamp(-2.5, 2.5).mul(G.x)).add(group).mul(reach).add(1);
        s.col.mulAssign(mix(far, gain, near));
      });
    });
  };
  return Object.assign(tones, { shuffle });
}
