import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const SKIN = 0xa3a8ab;
const RIB: Surf = { s: SURF.plain, c: 0x80858a };
const FRAME: Surf = { s: SURF.plain, c: 0x6f7478 };
const SLAB: Surf = { s: SURF.concrete, c: 0xb0aca3 };

type Sec = [number, number, number, number];

function section(k: MassSite, n: number): Sec[] {
  const R = k.detail.roof, w = R.box.hw, H = R.top - R.eave, foot = k.mass.foot - 0.3, out: Sec[] = [[-w, foot, -1, 0]];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI, c = -Math.cos(t), s = Math.sin(t), l = Math.hypot(c * H, s * w);
    out.push([c * w, R.eave + s * H, (c * H) / l, (s * w) / l]);
  }
  out.push([w, foot, 1, 0]);
  return out;
}

function band(k: MassSite, sec: Sec[], a0: number, a1: number, lift: number) {
  const m = k.m, b = k.detail.roof.box, first = m.nv;
  let run = 0;
  sec.forEach(([c, y, nc, ny], i) => {
    if (i) run += Math.hypot(c - sec[i - 1][0], y - sec[i - 1][1]);
    const C = c + nc * lift, Y = y + ny * lift;
    for (const a of [a0, a1]) m.v(b.cx + b.ux * a - b.uz * C, Y, b.cz + b.uz * a + b.ux * C, -b.uz * nc, ny, b.ux * nc, a, run);
  });
  for (let i = 0; i < sec.length - 1; i++) {
    const p = first + i * 2;
    m.q(p, p + 2, p + 3, p + 1);
  }
}

function shell(k: MassSite) {
  const m = k.m, L = k.detail.roof.box.hl + 0.04, bays = 7, step = (2 * L) / bays;
  const sec = section(k, k.lod ? 8 : 18);
  m.paint({ s: SURF.plain, c: SKIN });
  band(k, sec, -L, L, k.lod ? 0.08 : 0.05);
  const half = k.lod ? 0.1 : 0.08, b = k.detail.roof.box;
  const P = (a: number, [c, y, nc, ny]: Sec, lift: number): P3 => { const C = c + nc * lift; return [b.cx + b.ux * a - b.uz * C, y + ny * lift, b.cz + b.uz * a + b.ux * C]; };
  for (let i = 0; i <= bays; i++) {
    const a = Math.max(-L + half, Math.min(L - half, -L + i * step));
    m.paint(RIB);
    band(k, sec, a - half, a + half, k.lod ? 0.14 : 0.12);
    if (k.lod) continue;
    for (const d of [-1, 1]) for (let j = 0; j < sec.length - 1; j++) {
      const f = a + d * half;
      m.faceTo([P(f, sec[j], 0.04), P(f, sec[j + 1], 0.04), P(f, sec[j + 1], 0.12), P(f, sec[j], 0.12)], b.ux * d, 0, b.uz * d);
    }
  }
}

function end(k: MassSite, e: Edge) {
  const m = k.m, R = k.detail.roof, w = e.len / 2, H = R.top - R.eave, n = k.lod ? 8 : 18, d = 0.16;
  const P = (i: number, inset: number): P3 => { const t = (i / n) * Math.PI; return at(e, w - Math.cos(t) * (w + 0.08 - inset), R.eave + Math.sin(t) * (H + 0.08 - inset), 0.08); };
  m.paint(RIB);
  for (let i = 0; i < n; i++) m.faceTo([P(i, 0), P(i + 1, 0), P(i + 1, d), P(i, d)], e.nx, 0, e.nz);
  for (const s of [-0.08, e.len - d + 0.08]) m.wall(e, s, s + d, k.mass.foot - 0.3, R.eave, s, R.eave, 0.08);
}

function door(k: MassSite) {
  const m = k.m;
  for (const d of k.doors) {
    const e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, g = d.ground + d.rise, h = g + d.h;
    m.paint(FRAME);
    if (k.lod) { m.wall(e, a - 0.16, b + 0.16, g, h + 0.16, a, g, 0.06); continue; }
    m.relief(e, a - 0.16, a, g - 0.3, h + 0.16, 0.2); m.relief(e, b, b + 0.16, g - 0.3, h + 0.16, 0.2); m.relief(e, a, b, h, h + 0.16, 0.2);
    m.paint({ s: SURF.plain, c: shade(d.color, 0.8) });
    for (let y = g + 0.5; y < h - 0.2; y += 0.5) m.wall(e, a, b, y, y + 0.04, a, y, 0.11);
    m.paint(SLAB);
    const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return at(e, s, k.groundY(x, z) + 0.05, o); };
    m.faceTo([P(a - 0.4, 0), P(b + 0.4, 0), P(b + 0.4, 2.5), P(a - 0.4, 2.5)], 0, 1, 0);
  }
}

export default {
  id: 'overture:-56_1708',
  keepCorrections: true,
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 2022 };
  },
  draw(k) {
    if (k.detail.roof.shape !== 'round' || k.lod === 2) return;
    shell(k);
    const b = k.detail.roof.box;
    for (const w of k.detail.walls) if (Math.abs(w.e.nx * b.ux + w.e.nz * b.uz) > 0.9) end(k, w.e);
    door(k);
  },
} satisfies Site;
