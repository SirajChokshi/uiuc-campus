
import { SURF, at, edgeAB, type City, type Edge, type MassSite, type Model, type Site, type Surf, type Wall } from './_api.ts';

const RED: Surf = { s: SURF.terracotta, c: 0xa8503a };
const CREAM: Surf = { s: SURF.terracotta, c: 0xdccba6 };
const POST: Surf = { s: SURF.plain, c: 0xc9c8c0 };
const APRON: Surf = { s: SURF.plain, c: 0x9c9d98 };
const SEAM: Surf = { s: SURF.plain, c: 0x3a3c3e };
const SCREEN: Surf = { s: SURF.plain, c: 0x1f2427 };
const INNER: Surf = { s: SURF.plain, c: 0x2c3236 };
const SHADE: Surf = { s: SURF.plain, c: 0x15181a };
const FRAME: Surf = { s: SURF.plain, c: 0x4a4f52 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffdcae };
const WALK: number[][] = [];
const BASE = 1.4, TOOTH = 0.32, FH = 7.9 / 3;
const TILE_U = 2.4, TILE_V = 2;

function patch(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o = 0.025) {
  if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
  k.m.wall(e, Math.max(0, s0), Math.min(e.len, s1), y0, y1, Math.max(0, s0), y0 - k.mass.y0, o);
}

function quoin(k: MassSite, e: Edge, end: boolean, y0: number, y1: number) {
  const put = (w: number, a: number, b: number) => (end ? patch(k, e, e.len - w, e.len, a, b) : patch(k, e, 0, w, a, b));
  if (k.lod > 0) { put(0.35, y0, y1); return; }
  for (let y = y0, i = 0; y < y1 - 0.05; y += TOOTH, i++) put(i % 2 === 0 ? 0.5 : 0.25, y, Math.min(y1, y + TOOTH));
}

function screens(k: MassSite, w: Wall, s0: number, s1: number, d: number) {
  const { m, lod } = k, e = w.e, y0 = k.mass.y0, mid = (s0 + s1) / 2;
  for (let r = 0; r < 3; r++) {
    const y = y0 + r * FH, a = y + 1.25, b = r === 2 ? k.mass.y1 : y + FH - 0.2;
    if (lod === 0) {
      m.paint(SCREEN); patch(k, e, s0, s1, a, b, d + 0.01);
      m.paint(APRON); m.ebox(e, s0, s1, y, a, d, d + 0.12, 1);
      if (r < 2) m.ebox(e, s0, s1, b, y + FH, d, d + 0.12);
      m.paint(SEAM); patch(k, e, s0, s1, a - 0.06, a, d + 0.13);
      if (r) patch(k, e, s0, s1, y + 0.12, y + 0.18, d + 0.13);
    } else { m.paint(SCREEN); patch(k, e, s0, s1, a, b, d + 0.02); }
    if (lod === 0) for (const [p, q] of [[s0, mid], [mid, s1]]) {
      const vary = Math.abs(Math.round(e.a[0] * 3 + e.a[1] * 7) + r * 5 + (p > s0 ? 2 : 0)) % 4;
      const c = (p + q) / 2 + (vary - 1.5) * 0.25, hw = (q - p) * (0.22 + vary * 0.05), o = d + 0.02;
      if (vary) {
        m.paint(INNER); patch(k, e, c - hw, c + hw, a + 0.05, b - 0.25 - vary * 0.1, o);
        m.paint(SCREEN); patch(k, e, c - 0.05, c + 0.05, a + 0.05, b - 0.25, o + 0.01);
      }
      m.paint(SHADE); patch(k, e, p, q, b - 0.25, b, o + 0.01);
      m.paint(FRAME);
      patch(k, e, p, q, a, a + 0.05, o + 0.02);
      patch(k, e, (p + q) / 2 - 0.025, (p + q) / 2 + 0.025, a + 0.05, b, o + 0.02);
    }
  }
  m.paint(POST);
  if (lod === 0) m.ebox(e, mid - 0.07, mid + 0.07, y0, k.mass.y1, d, d + 0.2, 3);
  else patch(k, e, mid - 0.08, mid + 0.08, y0, k.mass.y1, d + 0.06);
}

const outer = (e: Edge, n: Edge) => e.tx * n.tz - e.tz * n.tx < -0.3;

function arrange(_city: City, model: Model) {
  for (const d of model.detail ?? []) {
    const ws = d.walls.filter((w) => w.ring === 0);
    const keep = (w: Wall, s0: number, s1: number) => {
      if (w.e.len <= 1) return;
      (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.unshift({ s0, s1, y0: -2e4, y1: -2e4 + 1 });
    };
    ws.forEach((w, i) => {
      const nx = ws[(i + 1) % ws.length];
      if (outer(w.e, nx.e)) { keep(w, w.e.len - 0.55, w.e.len); keep(nx, 0, 0.55); }
    });
  }
}

function draw(k: MassSite) {
  const { m, mass: q } = k, ws = k.detail.walls.filter((w) => w.ring === 0);
  ws.forEach((w, i) => {
    const e = w.e, nx = ws[(i + 1) % ws.length];
    if (outer(e, nx.e) && (k.lod < 2 || (e.len > 3 && nx.e.len > 3))) {
      m.paint(CREAM);
      if (e.len > 1) quoin(k, e, true, q.y0 + BASE, q.y1);
      if (nx.e.len > 1) quoin(k, nx.e, false, q.y0 + BASE, q.y1);
    }
    for (const p of w.fit?.panels ?? []) {
      const mid = (p.s0 + p.s1) / 2, o = p.depth + 0.025;
      if (p.s1 - p.s0 > 5) { screens(k, w, p.s0, p.s1, p.depth); continue; }
      if (k.lod > 1) continue;
      if (!p.win) {
        const door = k.doors.find((d) => d.wall === w);
        if (!door || k.lod > 0) continue;
        const top = door.ground + door.rise + door.h;
        m.paint(LAMP); m.ebox(e, door.s - 0.15, door.s + 0.15, top + 0.15, top + 0.3, p.depth, p.depth + 0.1);
        m.paint({ s: SURF.plain, c: 0x8a8a86 });
        for (let i = 0; i + 1 < WALK.length; i++) {
          const g = edgeAB([WALK[i][0], WALK[i][1]], [WALK[i + 1][0], WALK[i + 1][1]]), n = Math.ceil(g.len / 1.5);
          const P = (s: number, o: number): [number, number, number] => { const [x, , z] = at(g, s, 0, o); return [x, k.groundY(x, z) + 0.04, z]; };
          for (let j = 0; j < n; j++) { const a = (g.len * j) / n - (j || !i ? 0 : 0.7), b = (g.len * (j + 1)) / n; m.faceTo([P(a, -0.75), P(b, -0.75), P(b, 0.75), P(a, 0.75)], 0, 1, 0); }
        }
        continue;
      }
      const fh = p.win.floorH, hw = p.win.w / 2, f = 0.16, L = mid - hw - f, R = mid + hw + f;
      const foot = (r: number) => p.base + r * fh + p.win!.sill;
      if (k.lod === 0) {
        m.paint(RED);
        const under = p.depth + 0.012;
        patch(k, e, p.s0, L, p.y0, p.y1, under); patch(k, e, R, p.s1, p.y0, p.y1, under);
        for (let r = 0; r <= p.rows; r++) patch(k, e, L, R, r ? foot(r - 1) + p.win.h + f : p.y0, r < p.rows ? foot(r) - f : p.y1, under);
      }
      m.paint(CREAM);
      patch(k, e, p.s0, p.s0 + 0.22, p.y0, p.y1, o); patch(k, e, p.s1 - 0.22, p.s1, p.y0, p.y1, o);
      for (let r = 0; r < p.rows; r++) {
        const a = foot(r), b = a + p.win.h;
        patch(k, e, L, R, a - f, a, o);
        patch(k, e, L, R, b, b + f, o);
        patch(k, e, L, mid - hw, a, b, o);
        patch(k, e, mid + hw, R, a, b, o);
        const gap = ((r ? a - fh + p.win.h + f : p.y0) + a - f) / 2;
        patch(k, e, p.s0 + 0.22, p.s0 + 0.62, gap - 0.16, gap + 0.16, o); patch(k, e, p.s1 - 0.62, p.s1 - 0.22, gap - 0.16, gap + 0.16, o);
      }
    }
  });
}

function fineTiles(k: MassSite) {
  const { f, c, nv } = k.m, b = k.mass.box, u0 = Math.round(b.minX / 4.8) * 4.8;
  for (let i = 0; i < nv; i++) {
    const j = i * 10;
    if (c[i * 4 + 3] !== SURF.terracotta || f[j + 9]) continue;
    if (f[j] < b.minX - 0.5 || f[j] > b.maxX + 0.5 || f[j + 2] < b.minZ - 0.5 || f[j + 2] > b.maxZ + 0.5) continue;
    f[j + 6] = (f[j + 6] - u0) * TILE_U; f[j + 7] *= TILE_V;
  }
}

export default { id: 'osm:way/1433942349', arrange, draw(k) { draw(k); fineTiles(k); } } satisfies Site;
