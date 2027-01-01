import * as TSL from 'three/tsl';
import type { Instances } from '../batch.ts';
import { TILTS } from './tilt.ts';

type N = any;
const { float, Fn, If, max, property, vec3, vec4 } = TSL as N;

export const LEAST = 0.001;

const top = (v: N): N => max(max(v.x, v.y), max(v.z, v.w));

export function hurtVertex(inp: Instances): N {
  const slot = inp.extra?.raw ?? inp.extra?.slot;
  const zones = max(top(inp.ends), top(inp.flanks));
  return (slot ? max(zones, slot) : zones).greaterThan(LEAST);
}

export const HURT: N = property('float', 'crashHurt');

export const LAMP: N = property('vec2', 'crashLamp');

export function gated(on: N, idle: N, make: () => N): N {
  return Fn(() => {
    const out = idle.toVar();
    If(on, () => { out.assign(make()); });
    return out;
  })();
}

export function gatedPair(name: string, on: N, make: () => [N, N]): [N, N] {
  const a = property('vec4', `${name}A`), b = property('vec4', `${name}B`);
  const run = Fn(() => {
    a.assign(vec4(0)); b.assign(vec4(0));
    If(on, () => { const [x, y] = make(); a.assign(x); b.assign(y); });
  })();
  return [vec4(a).bypass(run), vec4(b).bypass(run)];
}

type Crush = (inp: Instances, n: N, at: N, rides: boolean) => { move: N; tilt: N };

export function crushHurt(crush: Crush, inp: Instances, n: N, at: N, rides: boolean) {
  const move = vec3(0).toVar(), tilt = TILTS ? vec3(0).toVar() : vec3(0);
  const P = vec3(at).toVar(), N0 = TILTS ? vec3(n).toVar() : n;
  If(hurtVertex(inp), () => {
    const c = crush(inp, N0, P, rides);
    move.assign(c.move);
    if (TILTS) tilt.assign(c.tilt);
  });
  return { move, tilt };
}

interface Finish { color: N; rough: N; metal: N; coat: N; gloss?: N; ao: N }
export interface Used { ao?: boolean; coat?: boolean; gloss?: boolean }

export function laid<S extends Finish>(name: string, on: N, s: S, more: N[], lay: (s: S, ...more: N[]) => S, used: Used = { ao: true, coat: true, gloss: true }): S {
  const A = property('vec4', `${name}A`), B = property('vec4', `${name}B`), G = used.gloss && s.gloss !== undefined ? property('float', `${name}G`) : null;
  const put = (f: S) => {
    A.assign(vec4(f.color, f.rough));
    B.assign(vec4(f.metal, used.coat ? f.coat : 0, used.ao ? f.ao : 1, 0));
    if (G) G.assign(f.gloss);
  };
  const run = Fn(() => {
    put(s);
    const kept = more.map((m) => float(m).toVar());
    If(on, () => {
      const a = vec4(A).toVar(), b = vec4(B).toVar();
      put(lay({ ...s, color: a.xyz, rough: a.w, metal: b.x, coat: b.y, ao: b.z, ...(G && { gloss: float(G).toVar() }) }, ...kept));
    });
  })();
  const a = vec4(A).bypass(run).toVar(), b = vec4(B).bypass(run).toVar();
  return { ...s, color: a.xyz, rough: a.w, metal: b.x, coat: used.coat ? b.y : s.coat, ao: used.ao ? b.z : s.ao, ...(G && { gloss: float(G).bypass(run) }) };
}
