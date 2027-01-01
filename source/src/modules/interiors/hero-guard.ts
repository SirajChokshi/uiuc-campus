import type { V3 } from '../../core/physics.ts';
import { ahead, fittingOf } from './hero-site.ts';
import type { HeroSpec } from './hero-spec.ts';

export interface Guard { c: V3; s: V3; yaw: number }
const CELL = 0.25, SPAN = 16, DEEP = 0.2, TALL = 3;
const FOELLINGER_STAIRS = [20.08, -14.92], FOELLINGER_FOOT = -14.81, LOW = 2.5, HIGH = 5.8;
const FOELLINGER_WALLS: [number, number, number, boolean][] = [[1.11, -7.1, 4.2, false], [3, -3.05, 8.5, true], [-0.78, -3.05, 8.5, true], [1.11, 1.2, 4.2, false]];
function patches(spec: HeroSpec): Guard[] {
  if (spec.id !== 'int_foellinger') return [];
  const [ox, , oz] = spec.origin;
  return spec.stairs.filter(({ at, to }) => to.y > at.y && Math.abs(at.at[1] - oz - FOELLINGER_FOOT) < 0.3 && FOELLINGER_STAIRS.some((x) => Math.abs(at.at[0] - ox - x) < 0.3))
    .flatMap(({ at, to }) => FOELLINGER_WALLS.map(([u, v, len, turned]) => ({
      c: { x: at.at[0] + Math.sign(to.at[0] - at.at[0]) * u, y: at.y + (LOW + HIGH) / 2, z: at.at[1] + v },
      s: { x: turned ? DEEP : len, y: HIGH - LOW, z: turned ? len : DEEP }, yaw: 0,
    })));
}

export function guards(spec: HeroSpec, floor: (x: number, y: number, z: number) => boolean): Guard[] {
  const out = patches(spec);
  for (const k of fittingOf(spec)?.links ?? []) {
    const { yaw, y } = k.at, N = 2 * SPAN + 1, seen = new Map<number, boolean>();
    const at = (i: number, j: number) => ahead(k.at.at, yaw, i * CELL, j * CELL);
    const has = (i: number, j: number) => {
      const key = (i + SPAN + 2) * (N + 4) + j + SPAN + 2;
      let v = seen.get(key);
      if (v === undefined) { const [x, z] = at(i, j); seen.set(key, (v = floor(x, y, z))); }
      return v;
    };
    const todo: [number, number][] = has(0, 0) ? [[0, 0]] : [], done = new Set([0]);
    const sides = new Map<string, { di: number; dj: number; line: number; run: number[] }>();
    while (todo.length) {
      const [i, j] = todo.pop()!;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (!has(a, b)) {
          if (has(a + di, b + dj)) continue;
          const line = di ? i : j, id = `${di},${dj},${line}`;
          if (!sides.has(id)) sides.set(id, { di, dj, line, run: [] });
          sides.get(id)!.run.push(di ? j : i);
          continue;
        }
        const key = a * 1000 + b;
        if (Math.abs(a) > SPAN || Math.abs(b) > SPAN || done.has(key)) continue;
        done.add(key); todo.push([a, b]);
      }
    }
    for (const { di, dj, line, run } of sides.values()) {
      run.sort((p, q) => p - q);
      for (let s = 0, e = 0; s < run.length; s = ++e) {
        while (e + 1 < run.length && run[e + 1] === run[e] + 1) e++;
        const mid = (run[s] + run[e]) / 2, o = line + (di || dj) * (0.5 + DEEP / 2 / CELL);
        const [x, z] = di ? at(o, mid) : at(mid, o);
        out.push({ c: { x, y: y + TALL / 2 - 0.3, z }, s: { x: (run[e] - run[s] + 1) * CELL + DEEP, y: TALL, z: DEEP }, yaw: di ? yaw : yaw + Math.PI / 2 });
      }
    }
  }
  return out;
}
