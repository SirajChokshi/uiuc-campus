import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { EMBLEM_TAG } from './emblem.ts';

const { If, int, mix, vec2, vec3, float, abs, max, min, fract, floor, select, smoothstep, saturate, luminance, pow, dot }: N = TSL;

export const windowId = (tag: N): N => int(select(tag.lessThan(-EMBLEM_TAG), tag.negate().sub(EMBLEM_TAG), tag).add(0.5)).toVar();

export function emblemFace(id: N, tint: N): N {
  const on = id.lessThan(-EMBLEM_TAG).toVar();
  If(on, () => { tint.assign(vec3(0.2, 0.22, 0.24)); });
  return on;
}

interface BehindGlass { face: N; colour: N; col: N; emis: N; rough: N; metal: N; open: N; farK: N; facing: N; glass: N; key: N; on: N;
  c: N; slope: N; recess: N; hw: N; wh: N; cont: N; px: N; uv: N; s1: N; s3: N }

export function shadeEmblem(b: BehindGlass) {
  If(b.face, () => {
    const cols = b.s1.z, rows = b.s1.w, fw = b.s3.w, run = b.cont.greaterThan(0.5);
    const g = b.c.add(b.slope.mul(b.recess)).toVar(), size = vec2(b.hw.mul(2), b.wh).div(vec2(cols, rows)).toVar();
    const cell = g.add(vec2(b.hw, b.wh.mul(0.5))).div(size).toVar();
    const gap = abs(fract(cell.add(0.5)).sub(0.5)).mul(size).toVar();

    const bar = float(select(run, fw, select(cols.mul(rows).greaterThan(6), fw.mul(0.35), fw.mul(0.6)))).mul(0.6).toVar();
    const most = min(size.x, size.y).mul(0.07).toVar(), half = max(bar, min(b.px.mul(0.7), most));
    const rim = min(b.wh.mul(0.5).sub(abs(g.y)), float(select(run, 100, b.hw.sub(abs(g.x)))));
    const near = min(min(gap.x, select(rows.greaterThan(1.5), gap.y, float(100))), rim).toVar();
    const d = min(near.sub(half), rim.sub(fw.mul(1.3)));
    const shows = b.farK.oneMinus().mul(smoothstep(most, most.mul(3), b.px.mul(0.7)).mul(0.6).oneMinus());
    const over = saturate(float(0.5).sub(d.div(b.px.mul(1.2)))).mul(shows).toVar();

    const lo = min(b.colour.r, min(b.colour.g, b.colour.b)).toVar(), hi = max(b.colour.r, max(b.colour.g, b.colour.b)).max(0.02).toVar();
    const ink = pow(max(b.colour.sub(lo.mul(hi.sub(lo).div(hi))), 0), vec3(1.85)).toVar();
    const hue = b.glass.div(max(max(b.glass.r, b.glass.g), max(b.glass.b, 0.02)));

    const day = min(luminance(b.key).mul(0.05).add(0.47), 0.72);
    const graze = b.facing.oneMinus().pow(3).toVar();
    const at = b.uv.add(b.slope.mul(b.recess)).div(size).toVar(), k = hash(floor(at)).toVar();
    const panes = mix(0.75, 1, smoothstep(0, 0.16, near)).mul(k.mul(0.2).add(0.9));
    const light = mix(day, 0.42, b.on).mul(mix(panes, 1, b.farK)).mul(graze.mul(0.6).oneMinus()).toVar();

    const drift = fract(b.uv.x.mul(0.13).add(b.uv.y.mul(0.17)).add(b.slope.x.add(b.slope.y).mul(2.2)).add(k.mul(0.08)));
    const streak = smoothstep(0.5, 0.62, drift).mul(smoothstep(0.62, 0.85, drift).oneMinus()).mul(b.on.oneMinus()).mul(b.farK.oneMinus()).toVar();
    const share = mix(streak.mul(0.25).add(0.15), 0.8, graze).toVar(), sheen = mix(ink, vec3(1), mix(streak.mul(0.2).add(0.08), 0.7, graze)).toVar();
    const seen = ink.mul(mix(vec3(1), hue, 0.05)).mul(light).mul(streak.mul(0.15).add(1)).add(streak.mul(day).mul(vec3(0.03, 0.035, 0.04)))
      .add(min(b.emis, vec3(0.5)).mul(sheen).mul(share));

    b.col.assign(mix(b.col, mix(b.col.mul(sheen).mul(share), min(b.s3.rgb, vec3(0.7)), over), b.open));
    b.emis.assign(mix(b.emis, seen.mul(over.oneMinus()), b.open));
    b.rough.assign(mix(b.rough, 0.6, over));
    b.metal.assign(mix(b.metal, over.oneMinus(), b.open));
  });
}

function hash(p: N): N { const q = fract(p.mul(vec2(123.34, 456.21))); const r = q.add(dot(q, q.add(45.32))); return fract(r.x.mul(r.y)); }
