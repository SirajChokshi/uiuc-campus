import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const ROOF = S(0x1e1f22, SURF.shingle), VENT = S(0x3b3c3e), CAP = S(0x8b8d8f);
const STEEL = S(0xc4c9cc), TREAD = S(0x8d9398), FRAME = S(0x9aa0a5);
const SKIRT = S(0xb6bcc0), RIB = S(0x8b9298), SEAM = S(0x8a9197), TRIM = S(0xe8eae9), GRILLE = S(0x4a4e52, SURF.louver);
const SK = 0.62, LAND = 1.35, HW = 1.05, SW = 0.62, TR = 0.28, RAIL = 0.95;

function on(k: MassSite, e: Edge) {
  const m = k.m, B = k.model.base;
  const P = (s: number, y: number, o: number): P3 => at(e, s, B + y, o);
  const face = (f: Surf, q: P3[], u: number, up: number, o: number) => m.paint(f).faceTo(q.map((p) => P(...p)), e.tx * u + e.nx * o, up, e.tz * u + e.nz * o);
  const quad = (f: Surf, a: number, b: number, y0: number, y1: number, o: number) => m.paint(f).wall(e, a, b, B + y0, B + y1, a, y0, o);
  const box = (f: Surf, a: number, b: number, y0: number, y1: number, o0: number, o1: number, open = 0) => m.paint(f).ebox(e, a, b, B + y0, B + y1, o0, o1, open);
  const bar = (f: Surf, a: P3, b: P3, w = 0.045) => {
    if (!k.lod) { m.paint(f).beam(P(...a), P(...b), w); return; }
    const d: P3 = Math.abs(a[1] - b[1]) > 0.5 && a[0] === b[0] && a[2] === b[2] ? [w, 0, w] : [0, w, 0];
    const q: P3[] = [a, b, [b[0] + d[0], b[1] + d[1], b[2] + d[2]], [a[0] + d[0], a[1] + d[1], a[2] + d[2]]];
    face(f, q, 1, 0, 1); face(f, q, -1, 0, -1);
  };
  const ground = (s: number, o: number) => { const p = P(s, 0, o); return k.groundY(p[0], p[2]) - B; };
  return { face, quad, box, bar, ground };
}

function stairs(k: MassSite) {
  for (const d of k.doors) {
    if (d.rise < 0.2) continue;
    const f = on(k, d.wall.e), c = d.s, y = d.ground + d.rise - k.model.base, g = f.ground(c, LAND + 1);
    const n = Math.max(2, Math.round((y - g) / 0.18)), r = (y - g) / n, end = LAND + (n - 1) * TR;
    const a = c - HW, b = c + HW, l = c - SW, rr = c + SW;
    const deck: P3[] = [[a, y, 0], [b, y, 0], [b, y, LAND], [a, y, LAND]];
    const slope: P3[] = [[l, y, LAND], [rr, y, LAND], [rr, g, end + TR], [l, g, end + TR]];
    const guard = (m: number): P3[] => [[c + m * (HW - 0.03), y, 0.12], [c + m * (HW - 0.03), y, LAND - 0.03], [c + m * (SW + 0.03), y, LAND - 0.03], [c + m * (SW + 0.03), g + r * 0.6, end]];
    if (k.col) {
      f.face(STEEL, deck, 0, 1, 0); f.face(STEEL, slope, 0, 1, 0);
      for (const m of [-1, 1]) {
        const q = guard(m);
        for (let i = 1; i < q.length; i++) {
          const A = q[i - 1], C = q[i], along = A[0] === C[0];
          f.face(STEEL, [[A[0], g - 0.5, A[2]], [C[0], g - 0.5, C[2]], [C[0], C[1] + RAIL, C[2]], [A[0], A[1] + RAIL, A[2]]], along ? m : 0, 0, along ? 0 : 1);
        }
      }
      continue;
    }
    if (k.lod === 2) { f.face(TREAD, deck, 0, 1, 0); f.face(TREAD, slope, 0, 1, 1); f.quad(FRAME, a, b, y - 0.15, y, LAND); continue; }
    f.box(TREAD, a, b, y - 0.04, y, 0.02, LAND);
    f.box(FRAME, a, b, y - 0.14, y - 0.04, LAND - 0.05, LAND, 2);
    for (const s of [a, b - 0.05]) {
      f.box(FRAME, s, s + 0.05, y - 0.14, y - 0.04, 0.1, LAND - 0.05, 2);
      for (const o of [0.2, LAND - 0.06]) f.box(FRAME, s - 0.01, s + 0.06, g - 0.3, y - 0.14, o - 0.035, o + 0.035, 3);
    }
    for (let i = 1; i < n; i++) f.box(TREAD, l, rr, y - i * r - 0.04, y - i * r, LAND + (i - 1) * TR, LAND + i * TR, 1);
    for (const s of [l - 0.03, rr + 0.03]) {
      const q: P3[] = [[s, y, LAND], [s, g + 0.12, end + 0.08], [s, g - 0.1, end + 0.08], [s, g - 0.1, end - 0.2], [s, y - 0.2, LAND]];
      f.face(FRAME, q, 1, 0, 0); f.face(FRAME, q, -1, 0, 0);
      if (!k.lod) f.face(FRAME, [q[0], q[1], [s + 0.04, q[1][1], q[1][2]], [s + 0.04, y, LAND]], 0, 1, 1);
    }
    for (const m of [-1, 1]) {
      const q = guard(m), up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
      for (const p of q) f.bar(STEEL, up(p, -0.1), up(p, RAIL), 0.05);
      for (let i = 1; i < q.length; i++) for (const h of k.lod ? [RAIL] : [RAIL, RAIL * 0.5]) f.bar(STEEL, up(q[i - 1], h), up(q[i], h));
    }
  }
}

function skin(k: MassSite) {
  const B = k.model.base, top = k.mass.y1 - B, lod = k.lod;
  for (const w of k.detail.walls) {
    const f = on(k, w.e), L = w.e.len;
    if (lod === 2) continue;
    f.quad(SKIRT, -0.08, L + 0.08, -0.8, SK, 0.08);
    const doors = D.doorsOn(k, w);
    const holes = [...D.windows(k, w, { all: true }).filter((o) => o.zone === 'panel').map((o) => [o.s0 - 0.12, o.s1 + 0.12]),
      ...doors.map((d) => [d.s - d.w / 2 - 0.2, d.s + d.w / 2 + 0.6])];
    let s0 = -0.12;
    for (const [a, b] of [...doors.map((d) => [d.s - d.w / 2 - 0.12, d.s + d.w / 2 + 0.12]).sort((p, q) => p[0] - q[0]), [L + 0.12, 0]]) {
      if (lod) f.quad(TRIM, s0, a, SK - 0.02, SK + 0.1, 0.12); else f.box(TRIM, s0, a, SK - 0.02, SK + 0.1, 0, 0.12);
      s0 = b;
    }
    f.quad(TRIM, 0, L, top - 0.3, top, 0.035);
    for (const s of [0, L - 0.12]) f.quad(TRIM, s, s + 0.12, SK + 0.1, top - 0.3, 0.035);
    const n = Math.max(3, Math.round(L / 3.66)) * 3, y0 = SK + 0.1, y1 = top - 0.3;
    for (let i = 1; i < n; i++) {
      let s = (i * L) / n;
      const joint = i % 3 === 0;
      if (lod && !joint) continue;
      const h = holes.find((h) => s > h[0] && s < h[1]);
      if (h) s = s - h[0] < h[1] - s ? h[0] - 0.04 : h[1] + 0.04;
      if (holes.some((h) => s > h[0] && s < h[1])) continue;
      if (!joint) f.quad(SEAM, s - 0.016, s + 0.016, y0, y1, 0.03);
      else if (lod) f.quad(TRIM, s - 0.06, s + 0.06, y0, y1, 0.05);
      else f.box(TRIM, s - 0.06, s + 0.06, y0, y1, 0, 0.05, 3);
    }
    const vents = D.spaced(2.5, L - 2.5, 6.5).filter((s) => doors.every((d) => Math.abs(d.s - s) > 1.6));
    for (const s of vents) f.quad(GRILLE, s - 0.25, s + 0.25, 0.22, 0.46, 0.12);
    if (lod) continue;
    const ribs = Math.round(L / 0.3), pitch = L / ribs;
    for (let i = 0; i < ribs; i++) {
      const s = (i + 0.5) * pitch;
      f.face(RIB, [[s - 0.05, -0.35, 0.08], [s, -0.35, 0.11], [s, SK, 0.11], [s - 0.05, SK, 0.08]], -0.6, 0, 1);
      f.face(SKIRT, [[s, -0.35, 0.11], [s + 0.05, -0.35, 0.08], [s + 0.05, SK, 0.08], [s, SK, 0.11]], 0.6, 0, 1);
    }
  }
}

export default {
  id: 'osm:way/624730773',
  keepCorrections: true,
  style(st) { st.roof = ROOF; st.deck = ROOF; },
  arrange(c, model, reg) {
    D.prepare(c, model, reg, { doors: 'all', noSign: true });
    for (const d of model.doors ?? []) {
      if (d.rise < 0.2 || ['house', 'shed', 'apartment', 'dorm'].includes(d.wall.style.arch)) continue;
      const e = d.wall.e, p = at(e, d.s, 0, 1);
      d.kind = 'stoop'; d.depth = 0;
      (model.terraces ??= []).push({ at: [p[0], p[2]], tx: e.tx, tz: e.tz, hw: HW, hd: 1 });
    }
  },
  draw(k) {
    if (k.index !== 0) return;
    stairs(k); skin(k);
    if (k.lod === 2) return;
    const x = -1250.4, z = 217.6, y = k.detail.roof.heightAt(x, z), n = k.lod ? 5 : 10;
    k.m.paint(VENT).cyl(x, y - 0.1, z, 0.12, 0.12, 0.7, n, k.lod > 0);
    if (k.lod) return;
    k.m.cyl(x, y, z, 0.35, 0.15, 0.2, n, false);
    k.m.paint(CAP).cyl(x, y + 0.6, z, 0.22, 0.05, 0.18, n);
  },
  collide(k) { if (k.index === 0) stairs(k); },
} satisfies Site;
