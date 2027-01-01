
import { atOnce } from './near-homes-steps.ts';
import type { FloorField, Grid } from '../hifi-field.ts';
import { srgbToLinear, type Layer } from '../hifi-spec.ts';
import type { Channel, LightFloor, LightPart, MapPixels } from '../preload-light.ts';

const LUT = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));

export interface Sums { day: Float32Array; lamp: Float32Array }

const at = (c: Channel, i: number, k: number) => {
  const v = c.array[i * c.stride + c.offset + k];
  return c.norm ? Math.max(v / c.norm, -1) : v;
};

function add(acc: Float32Array, k: number, r: number, g: number, b: number, w: number) {
  const o = k * 4;
  acc[o] += r * w; acc[o + 1] += g * w; acc[o + 2] += b * w; acc[o + 3] += w;
}

export const sumLight = (G: Grid, floors: LightFloor[], fields: FloorField[], maps: MapPixels[], parts: LightPart[], gain: (k: Layer) => number): Sums[] => atOnce(sumSteps(G, floors, fields, maps, parts, gain));

export function* sumSteps(G: Grid, floors: LightFloor[], fields: FloorField[], maps: MapPixels[], parts: LightPart[], gain: (k: Layer) => number): Generator<void, Sums[]> {
  const sums = fields.map(() => ({ day: new Float32Array(G.n * 4), lamp: new Float32Array(G.n * 4) }));
  const floorAt = (y: number) => { let i = 0; floors.forEach((f, k) => { if (y > f.y - 0.15) i = k; }); return i; };
  const q3 = new Float64Array(9);
  for (const p of parts) {
    const { pos, index: ix, uv: U, m } = p;
    const src = p.src.map((s) => ({ s, g: gain(s.k), map: 'map' in s ? maps[s.map] : null }));
    const tris = (ix ? ix.length : pos.count) / 3, stride = Math.max(1, Math.floor(tris / 20000));
    for (let t = 0; t < tris; t += stride) {
      if (t % (stride * 64) === 0) yield;
      const a = ix ? ix[t * 3] : t * 3, b = ix ? ix[t * 3 + 1] : t * 3 + 1, c = ix ? ix[t * 3 + 2] : t * 3 + 2;
      for (let k = 0; k < 3; k++) {
        const v = k === 0 ? a : k === 1 ? b : c, x = at(pos, v, 0), y = at(pos, v, 1), z = at(pos, v, 2), w = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
        q3[k * 3] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * w; q3[k * 3 + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * w; q3[k * 3 + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * w;
      }
      const ax = q3[0], ay = q3[1], az = q3[2], bx = q3[3], by = q3[4], bz = q3[5], cx = q3[6], cy = q3[7], cz = q3[8];
      const ux = cx - bx, uy = cy - by, uz = cz - bz, vx = ax - bx, vy = ay - by, vz = az - bz;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const area = Math.sqrt(nx * nx + ny * ny + nz * nz) / 2; if (area < 1e-6) continue;
      const q = 0.3 / (area * 2); nx *= q; ny *= q; nz *= q;
      const n = Math.min(400, Math.max(1, Math.round(area / 0.08))), w = (area * stride) / n, i = p.floor >= 0 ? p.floor : floorAt((ay + by + cy) / 3);
      const F = fields[i], S = sums[i], y0 = floors[i].y;
      for (let j = 0; j < n; j++) {
        let s = n === 1 ? 1 / 3 : (j * 0.7548777 + 0.5) % 1, u = n === 1 ? 1 / 3 : (j * 0.5698403 + 0.5) % 1;
        if (s + u > 1) { s = 1 - s; u = 1 - u; }
        const r = 1 - s - u, y = ay * r + by * s + cy * u + ny;
        if (y < y0 - 0.2 || y > y0 + 2.3) continue;
        const x = ax * r + bx * s + cx * u + nx, z = az * r + bz * s + cz * u + nz;
        const cell = G.at(x, z); if (cell < 0 || F.room[cell] < 0 || !F.open[cell]) continue;
        for (let e = 0; e < src.length; e++) {
          const { s: L, g, map } = src[e];
          let R: number, Gr: number, B: number;
          if (map) {
            const tu = at(U!, a, 0) * (1 - s - u) + at(U!, b, 0) * s + at(U!, c, 0) * u, tv = at(U!, a, 1) * (1 - s - u) + at(U!, b, 1) * s + at(U!, c, 1) * u;
            const px = Math.min(map.w - 1, Math.max(0, Math.floor(tu * map.w))); let py = Math.min(map.h - 1, Math.max(0, Math.floor(tv * map.h)));
            if (map.flip) py = map.h - 1 - py;
            const o = (py * map.w + px) * 4, d = map.px;
            if (map.enc === 'linear') { R = d[o] / 255; Gr = d[o + 1] / 255; B = d[o + 2] / 255; }
            else { const k = map.enc === 'rgbm' ? d[o + 3] / 255 : 1; R = LUT[d[o]] * k; Gr = LUT[d[o + 1]] * k; B = LUT[d[o + 2]] * k; }
          } else {
            const C = (L as { rgb: Channel }).rgb;
            R = at(C, a, 0); Gr = at(C, a, 1); B = at(C, a, 2);
          }
          R = R * L.scale * g; Gr = Gr * L.scale * g; B = B * L.scale * g;
          if (L.k === 'daylight') add(S.day, cell, R, Gr, B, w);
          else if (L.k === 'lamps') add(S.lamp, cell, R, Gr, B, w);
          else {
            const k = F.dayShare(x, z), l = 1 - k;
            add(S.day, cell, R * k, Gr * k, B * k, w); add(S.lamp, cell, R * l, Gr * l, B * l, w);
          }
        }
      }
    }
  }
  return sums;
}
