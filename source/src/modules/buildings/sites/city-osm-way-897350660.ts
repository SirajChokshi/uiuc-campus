import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xe8e4da };

function skylights(k: MassSite) {
  if (k.lod === 2) return;
  const R = k.detail.roof, P = (x: number, z: number, l: number): P3 => [x, R.heightAt(x, z) + l, z];
  const Q = (a: number, b: number, u: number, v: number, l: number) => k.m.faceTo([P(a, u, l), P(b, u, l), P(b, v, l), P(a, v, l)], 0.3, 1, 0);
  const x0 = 1181.4, x1 = 1184.2, z0 = 239.4, z1 = 244.4;
  if (!Number.isFinite(R.heightAt(x0, z0))) return;
  k.m.paint(WHITE); Q(x0, x1, z0, z1, 0.06);
  k.m.paint({ s: SURF.glass, c: 0x2a3440 });
  if (k.lod) { Q(x0 + 0.1, x1 - 0.1, z0 + 0.1, z1 - 0.1, 0.08); return; }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) {
    const w = (x1 - x0) / 3, h = (z1 - z0) / 5, a = x0 + i * w, u = z0 + j * h;
    Q(a + 0.05, a + w - 0.05, u + 0.05, u + h - 0.05, 0.08);
  }
}

function drive(k: MassSite) {
  if (k.lod === 2) return;
  const n = k.lod ? 4 : 12, P = (x: number, i: number): P3 => { const z = 222.9 + (26.1 * i) / n; return [x, k.groundY(x, z) + 0.07, z]; };
  k.m.paint({ s: SURF.concrete, c: 0x9c988f });
  for (let i = 0; i < n; i++) k.m.faceTo([P(1185.4, i), P(1188.4, i), P(1188.4, i + 1), P(1185.4, i + 1)], 0, 1, 0);
}

function walk(k: MassSite) {
  if (k.lod === 2) return;
  const n = k.lod ? 2 : 5, P = (x: number, i: number): P3 => { const z = 223.4 + (8.3 * i) / n; return [x, k.groundY(x, z) + 0.07, z]; };
  k.m.paint({ s: SURF.concrete, c: 0xa4a098 });
  for (let i = 0; i < n; i++) k.m.faceTo([P(1174.7, i), P(1176.3, i), P(1176.3, i + 1), P(1174.7, i + 1)], 0, 1, 0);
}

export default {
  id: 'osm:way/897350660',
  keepCorrections: true,
  draw(k) { if (k.mass.part === 1) { skylights(k); drive(k); } else if (k.mass.part === 0) walk(k); },
} satisfies Site;
