import { SURF, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const STONE: Surf = { s: SURF.stone, c: 0xb8b0a2 };
const DARK: Surf = { s: SURF.plain, c: 0x2e3236 };
const ALU: Surf = { s: SURF.plain, c: 0xa9aaa6 };
const GROUT: Surf = { s: SURF.plain, c: 0x6c7270 };

function trim(k: MassSite) {
  const w = k.detail.walls.find((q) => !q.ring && q.e.nz < -0.9);
  if (!w) return;
  const { m } = k, e = w.e, y = k.model.base, far = k.lod > 0;
  const bar = (f: Edge, a: number, b: number, lo: number, hi: number, d: number) => (k.lod === 2 ? m.wall(f, a, b, lo, hi, a, lo, 0.08) : m.relief(f, a, b, lo, hi, d, far));
  const panels = w.fit?.panels ?? [];
  const upper = panels.filter((p) => p.win && p.base > y + 4);
  if (!upper.length) return;
  const sill = upper[0].base + upper[0].win!.sill, head = sill + upper[0].win!.h;
  m.paint(STONE);
  bar(e, 0, e.len, y + 4.7, y + 5.0, 0.08);
  bar(e, 0, e.len, head, head + 0.28, 0.06);
  for (const q of k.detail.walls) {
    if (q === w || q.ring || Math.abs(q.e.nx) < 0.9) continue;
    const near = q.e.a[1] < q.e.a[1] + q.e.tz * q.e.len;
    const [a, b] = near ? [0, 1.2] : [q.e.len - 1.2, q.e.len];
    bar(q.e, a, b, y + 4.7, y + 5.0, 0.06); bar(q.e, a, b, head, head + 0.28, 0.06);
  }
  if (k.lod === 2) return;
  for (const c of [0.2, e.len / 2, e.len - 0.2]) { bar(e, c - 0.2, c + 0.2, y + 5.0, y + 5.3, 0.05); bar(e, c - 0.2, c + 0.2, head - 0.3, head, 0.05); }
  for (const p of panels) {
    if (p.win) {
      const hw = p.win.w / 2, lo = p.base + p.win.sill, hi = lo + p.win.h;
      for (let i = 0; i < p.n; i++) {
        const c = p.a + (i + 0.5) * p.bw;
        if (lo > y + 4) {
          m.paint(STONE); bar(e, c - hw - 0.12, c + hw + 0.12, lo - 0.14, lo, 0.1);
          m.paint(DARK); m.wall(e, c - hw, c + hw, hi - 0.62, hi - 0.54, c, hi, 0.02);
          if (!far) m.wall(e, c - hw, c + hw, lo + 0.5, lo + 0.56, c, lo, 0.02);
        } else {
          m.paint(STONE); bar(e, c - hw, c + hw, lo - 0.1, lo, 0.06);
          m.paint(ALU);
          for (let j = 1; j < p.win.cols; j++) { const s = c - hw + (j * p.win.w) / p.win.cols; bar(e, s - 0.1, s + 0.1, lo, y + 4.3, 0.04); }
        }
      }
    } else if (!far && p.src.material === 'translucent_panel') {
      m.paint(GROUT);
      for (let j = 1; j < 4; j++) { const v = p.y0 + ((p.y1 - p.y0) * j) / 4; m.wall(e, p.s0, p.s1, v - 0.012, v + 0.012, 0, 0, 0.015); }
      const n = Math.round((p.s1 - p.s0) / 0.25);
      for (let j = 1; j < n; j++) { const s = p.s0 + ((p.s1 - p.s0) * j) / n; m.wall(e, s - 0.012, s + 0.012, p.y0, p.y1, 0, 0, 0.015); }
    }
  }
  m.paint({ s: w.style.wall.s, c: 0x7a4234 });
  bar(e, 0, e.len, y + 10.1, y + 10.3, 0.07);
}

export default {
  id: 'osm:way/613809524',
  keepCorrections: true,
  style(st) { st.bands = false; st.cornice = 0; },
  draw: trim,
} satisfies Site;
