import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { SURF } from '../mesh.ts';
import { softenGlare } from './mf-craft-lights3-glare.ts';
import { ALL_DAY, ALL_DAY_STEP, ALL_DAY_STEPS, placed } from './mf-craft-lights2.ts';
import { CELL, CELLS, LIST_AT, REACH, STRIP, STRIP_AT, WASH_AT, WashGrid, type Styles } from './mf-craft-lights2-grid.ts';

const T: N = TSL;
const { If, Loop, float, int, vec2, vec3, ivec2, abs, dot, floor, length, max, min, select, smoothstep, saturate, textureLoad } = T;

const POWER = 1.6;

type Lit = Styles & { tex: THREE.DataTexture };
let live: { table: Lit; grid: WashGrid; on: N; at: N } | undefined;
let last: Parameters<typeof followWashes> | undefined;

export function followWashes(eye: { x: number; z: number }, night: number, off: (id: string) => boolean) {
  if (!placed.size) return;
  last = [eye, night, off];
  if (!live) return;
  if (night <= 0.1) { live.on.value = 0; return; }
  const g = live.grid;
  g.update(eye.x, eye.z, off);
  live.on.value = g.count ? 1 : 0;
  if (g.count) live.at.value.set(g.cx * CELL, g.cz * CELL, g.origin, 0);
}

export function washLight(table: Lit, on: N, s: { P: N; N: N; layer: N; col: N; rough: N; metal: N; ao: N; emis: N }) {
  if (live?.table !== table) {
    live = { table, grid: new WashGrid(table), on: T.uniform(0).setGroup(T.renderGroup), at: T.uniform(new THREE.Vector4()).setGroup(T.renderGroup) };
    if (last) followWashes(...last);
  }
  const { on: gate, at: where } = live;
  softenGlare();
  If(gate.greaterThan(0.5), () => {
    const c = floor(s.P.xz.sub(where.xy).div(CELL)).toVar();
    If(c.x.greaterThanEqual(0).and(c.y.greaterThanEqual(0)).and(c.x.lessThan(CELLS)).and(c.y.lessThan(CELLS)).and(s.layer.notEqual(int(SURF.lamp))), () => {
      const base = int(where.z.add(0.5)).toVar();
      const read = (i: N): N => { const t = base.add(i).toVar(); return textureLoad(table.tex, ivec2(t.bitAnd(1023), t.shiftRight(10))).toVar(); };
      const cell = read(int(c.y).mul(CELLS).add(int(c.x)));
      If(cell.y.greaterThan(0.5).and(s.P.y.greaterThan(cell.z)).and(s.P.y.lessThan(cell.w)), () => {
        const sum = vec3(0).toVar(), start = int(cell.x.add(0.5)).toVar();
        Loop({ start: int(0), end: int(cell.y.add(0.5)), type: 'int', name: 'wi' }, ({ wi }: N) => {
          const e = start.add(wi).toVar(), four = read(e.shiftRight(2).add(LIST_AT)), lane = e.bitAnd(3).toVar();
          const pick = select(lane.equal(0), four.x, select(lane.equal(1), four.y, select(lane.equal(2), four.z, four.w)));
          const i = int(pick.add(0.5)).mul(3).add(WASH_AT).toVar();
          const A = read(i), rel = s.P.sub(A.xyz).toVar(), d2 = dot(rel, rel).toVar(), q = d2.div(A.w.mul(A.w)).toVar();
          If(A.w.lessThan(0), () => {
            const R = A.w.negate().toVar(), B = read(i.add(1)), code = int(B.w.sub(STRIP - 0.5)).toVar();
            const j = code.shiftRight(2).mul(4).add(STRIP_AT).toVar(), shape = float(code.bitAnd(3).sub(1)).toVar();
            const S = read(j), len = length(S.xyz).toVar(), axis = S.xyz.div(len).toVar();
            const u = dot(rel, axis).toVar(), t = u.clamp(0, len).toVar();
            const off = rel.sub(axis.mul(t)).toVar(), across = rel.sub(axis.mul(u)).toVar();
            const e2 = dot(across, across).div(R.mul(R)).toVar(), past = abs(u.sub(t)).toVar();
            If(e2.lessThan(1).and(past.lessThan(S.w)), () => {
              const C = read(i.add(2)), M = read(j.add(1)), E = read(j.add(2)), F = read(j.add(3));
              const k = t.div(len).mul(2).toVar();
              const hue = T.mix(T.mix(B.rgb, M.rgb, saturate(k)), E.rgb, saturate(k.sub(1)));
              const out = vec3(C.x, 0, C.y).toVar(), win = e2.oneMinus().toVar();
              const d = max(length(across), 1e-3);
              const along = select(shape.greaterThan(1.5), abs(across.y), across.y.mul(shape)).div(d).toVar();
              const round = shape.equal(0).toVar();
              const cone = select(round, float(1), smoothstep(C.w, C.w.add(C.w.oneMinus().mul(0.6)), along));
              const fall = float(1.1).div(e2.mul(3).add(0.8));
              const ends = smoothstep(S.w, 0, past);
              const free = dot(C.xy, C.xy).lessThan(0.5).and(dot(F.xyz, F.xyz).lessThan(1e-4));
              const to = off.negate().add(F.xyz).add(out.mul(R.mul(0.3))).add(select(free, s.N.mul(R.mul(0.35)), vec3(0))).toVar();
              const face = saturate(dot(s.N, to.div(max(length(to), 1e-3))).mul(0.85).add(0.15));
              const front = select(dot(C.xy, C.xy).greaterThan(0.5), smoothstep(C.z.negate().sub(0.2), C.z.negate(), dot(off, out)), float(1));
              sum.addAssign(hue.mul(fall.mul(cone).mul(win).mul(win).mul(ends).mul(face).mul(front)));
            });
          }).ElseIf(q.lessThan(1), () => {
            const B = read(i.add(1)), C = read(i.add(2));
            const d = max(T.sqrt(d2), 1e-3).toVar(), win = q.oneMinus().toVar();
            const out = vec3(C.x, 0, C.y).toVar(), walled = dot(C.xy, C.xy).toVar();
            const round = B.w.equal(0).toVar();
            const along = select(B.w.greaterThan(1.5), abs(rel.y), rel.y.mul(B.w)).div(d).toVar();
            const core = smoothstep(C.w, C.w.add(C.w.oneMinus().mul(0.7)), along);
            const cone = core.mul(0.95).add(smoothstep(0, 0.5, along).mul(0.05));
            const fall = select(round, float(1).div(q.mul(6).add(0.9)), cone.mul(1.8).div(q.mul(4).add(0.7)));
            const to = rel.negate().add(out.mul(select(round, A.w.mul(0.18), float(0.35)))).toVar();
            const face = saturate(dot(s.N, to.div(max(length(to), 1e-3))).mul(0.85).add(0.15));
            const front = select(walled.greaterThan(0.5), smoothstep(C.z.negate().sub(0.2), C.z.negate(), dot(rel, out)), float(1));
            sum.addAssign(B.rgb.mul(fall.mul(win).mul(win).mul(face).mul(front)));
          });
        });
        const matte = smoothstep(0.14, 0.32, s.rough).mul(smoothstep(0.95, 0.7, s.metal)).mul(0.94).add(0.06);
        const body = max(s.col, vec3(0)).mul(s.metal.mul(0.6).oneMinus()).toVar();
        const albedo = body.mul(0.45).add(T.sqrt(body).mul(0.2)).add(0.03);
        const fade = smoothstep(REACH, REACH - 16, length(vec2(s.P.xz.sub(T.cameraPosition.xz))));
        const lit = sum.div(T.luminance(sum).mul(0.35).add(1));
        s.emis.addAssign(lit.mul(albedo).mul(matte.mul(fade).mul(on).mul(s.ao.mul(0.5).add(0.5)).mul(POWER)));
      });
    });
  });
}

export function shadeAllDay(tag: N, tint: N, on: N, col: N, emis: N) {
  const level = tag.sub(ALL_DAY - 0.5);
  If(level.greaterThan(0).and(level.lessThan(ALL_DAY_STEPS)), () => {
    const k = floor(level).add(1).mul(ALL_DAY_STEP).toVar();
    col.assign(tint.mul(0.5));
    emis.assign(tint.mul(T.mix(2.4, 3.2, on)).mul(k));
  });
}
