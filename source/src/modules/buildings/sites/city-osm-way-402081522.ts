
import { MODE, SURF, edgeAB, pt2, type Edge, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = { s: SURF.plain, c: 0xf2f0ea }, DARK = { s: SURF.plain, c: 0x34363c }, SLAT = { s: SURF.plain, c: 0x44474e };
const IRON = { s: SURF.metal, c: 0x26272a }, PAVE = { s: SURF.concrete, c: 0xa8a398 };
const CX = 1408.9, FZ = 1006.3, RISE = 0.35, WALK = 1013.7;

const rnd = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

function shutter(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number) {
  const m = k.m;
  m.paint(DARK);
  if (k.lod) { m.wall(e, a, b, y0, y1, 0, 0, 0.04); return; }
  m.relief(e, a, b, y0, y1, 0.04);
  m.paint(SLAT);
  const h = (y1 - y0) / 2;
  for (let i = 0; i < 2; i++) m.wall(e, a + 0.05, b - 0.05, y0 + i * h + 0.07, y0 + (i + 1) * h - 0.05, 0, 0, 0.05);
}

function lantern(k: MassSite, e: Edge, s: number, y: number, o: number) {
  const m = k.m;
  m.paint(IRON).ebox(e, s - 0.02, s + 0.02, y + 0.12, y + 0.16, o - 0.2, o + 0.05);
  m.ebox(e, s - 0.09, s + 0.09, y + 0.22, y + 0.27, o + 0.02, o + 0.2);
  m.ebox(e, s - 0.06, s + 0.06, y - 0.03, y, o + 0.05, o + 0.17);
  m.paint({ s: SURF.lamp, c: 0xd8c8a0 }).ebox(e, s - 0.065, s + 0.065, y, y + 0.22, o + 0.045, o + 0.175, 3);
}

function entry(k: MassSite) {
  const d = k.doors.find((o) => o.main);
  if (!d) return;
  const m = k.m, e = d.wall.e, s = d.s, y = d.ground + d.rise, h = d.w / 2, t = y + d.h, top = k.mass.y1 - 0.4;
  const inner = h + 0.1, outer = inner + 0.42;
  m.paint(PAVE);
  if (k.col) { m.ebox(e, s - 1.08, s + 1.08, y - 1, y, 0, 0.9, 1); m.ebox(e, s - 0.8, s + 0.8, y - 1, y - 0.19, 0.9, 1.25, 1); m.ebox(e, s - 0.8, s + 0.8, y - 1, y - 0.38, 1.25, 1.6, 1); return; }
  if (k.lod === 2) { m.paint(WHITE).wall(e, s - outer, s + outer, t, top, 0, 0, 0.1); return; }
  m.ebox(e, s - 1.08, s + 1.08, y - 1, y, 0, 0.9, 1);
  m.ebox(e, s - 0.8, s + 0.8, y - 1, y - 0.19, 0.9, 1.25, 1);
  if (k.lod === 0) m.ebox(e, s - 0.8, s + 0.8, y - 1, y - 0.38, 1.25, 1.6, 1);
  const gw = d.w - 0.3, gh = 1.45, gid = k.kit.id('f210-door', { ...k.detail.style.win, mode: MODE.punched, floorH: gh, w: gw, h: gh, sill: 0, recess: 0.02, cols: 2, rows: 5, group: 1, trimBits: 0, band: 0, lift: 0, frame: d.color, frameW: 0.04 });
  m.paint({ s: SURF.plain, c: d.color }, gid, gw).wall(e, s - gw / 2, s + gw / 2, t - 0.15 - gh, t - 0.15, 0, 0, 0.115);
  m.paint(WHITE);
  if (k.lod) {
    for (const g of [-1, 1]) m.wall(e, Math.min(s + g * h, s + g * outer), Math.max(s + g * h, s + g * outer), y, t, 0, 0, 0.08);
    m.ebox(e, s - outer - 0.05, s + outer + 0.05, t, top, 0, 0.3, 2);
    return;
  }
  for (const g of [-1, 1]) {
    const span = (a: number, b: number): [number, number] => [Math.min(s + g * a, s + g * b), Math.max(s + g * a, s + g * b)];
    m.relief(e, ...span(h, inner), y, t, 0.06, true);
    m.relief(e, ...span(inner, outer), y, t, 0.26);
    m.relief(e, ...span(inner - 0.03, outer + 0.03), y, y + 0.25, 0.29);
    m.relief(e, ...span(inner - 0.02, outer + 0.02), t - 0.16, t - 0.1, 0.28);
    m.relief(e, ...span(inner - 0.05, outer + 0.05), t - 0.1, t, 0.31);
  }
  m.relief(e, s - outer, s + outer, t, t + 0.14, 0.29);
  m.relief(e, s - outer + 0.02, s + outer - 0.02, t + 0.14, top - 0.14, 0.26);
  m.relief(e, s - outer - 0.06, s + outer + 0.06, top - 0.14, top - 0.08, 0.32);
  m.relief(e, s - outer - 0.12, s + outer + 0.12, top - 0.08, top, 0.36);
  lantern(k, e, s, t + 0.24, 0.41);
}

function front(k: MassSite) {
  const m = k.m, T = k.mass.y1;
  for (const w of k.detail.walls) {
    if (w.e.nz < 0.9) continue;
    const e = w.e;
    m.paint(WHITE);
    if (k.lod) m.wall(e, 0, e.len, T - 0.7, T, 0, 0, 0.05);
    else { m.relief(e, 0, e.len, T - 0.7, T, 0.05); m.relief(e, -0.02, e.len + 0.02, T - 0.75, T - 0.69, 0.08); }
    if (k.lod === 2) continue;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      const a = p.a + (p.bw - p.win.w) / 2, b = a + p.win.w, y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
      if (k.lod) {
        m.paint(WHITE).wall(e, a - 0.07, b + 0.07, y0 - 0.1, y1 + 0.1, 0, 0, 0.05);
        m.paint(p.wall, p.id, p.bw).wall(e, a, b, y0, y1, p.bw * (p.index % 20) + a - p.a, p.win.sill, 0.1);
      } else {
        m.paint(WHITE);
        m.relief(e, a - 0.07, a, y0, y1, 0.05, true); m.relief(e, b, b + 0.07, y0, y1, 0.05, true);
        m.relief(e, a - 0.1, b + 0.1, y1, y1 + 0.12, 0.07);
        m.relief(e, a - 0.1, b + 0.1, y0 - 0.08, y0, 0.1);
      }
      shutter(k, e, a - 0.39, a - 0.08, y0, y1); shutter(k, e, b + 0.08, b + 0.39, y0, y1);
      if (k.lod) continue;
      m.paint(DARK).ebox(e, a - 0.05, b + 0.05, y0 - 0.32, y0 - 0.1, 0.02, 0.28);
      m.paint({ s: SURF.foliage, c: 0x4f7a34 }).ebox(e, a - 0.03, b + 0.03, y0 - 0.1, y0 - 0.02, 0.05, 0.26, 1);
      for (let i = 0; i < 7; i++) {
        const [x, z] = pt2(e, a + 0.04 + i * 0.128, 0.12 + 0.1 * rnd(i, a));
        m.paint({ s: SURF.plain, c: [0xd8566a, 0xe8b04a, 0xe8e0d8, 0xc84878][Math.floor(rnd(a, i) * 4)] });
        m.cyl(x, y0 - 0.04, z, 0.09, 0.04, 0.12, 4);
      }
    }
    for (const o of w.fit?.dormers ?? []) {
      const f = edgeAB(pt2(e, 0, -o.inset), pt2(e, e.len, -o.inset)), c = (o.s0 + o.s1) / 2, L = o.lights;
      const y0 = L ? L.y + L.win.sill : o.y + 0.3, y1 = Math.min(o.head - 0.05, y0 + (L ? L.win.h : 1.1)), hw = L ? L.win.w / 2 : 0.42;
      shutter(k, f, o.s0 + 0.06, c - hw - 0.04, y0, y1); shutter(k, f, c + hw + 0.04, o.s1 - 0.06, y0, y1);
    }
  }
}

function pave(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const n = k.lod ? 1 : Math.max(1, Math.round((z1 - z0) / 2.5));
  const P = (x: number, i: number, dn = 0): P3 => { const z = z0 + ((z1 - z0) * i) / n; return [x, k.groundY(x, z) + 0.06 - dn, z]; };
  k.m.paint(PAVE);
  for (let i = 0; i < n; i++) {
    k.m.faceTo([P(x0, i), P(x1, i), P(x1, i + 1), P(x0, i + 1)], 0, 1, 0);
    if (k.lod === 0) for (const [x, g] of [[x0, -1], [x1, 1]]) k.m.faceTo([P(x, i), P(x, i + 1), P(x, i + 1, 0.3), P(x, i, 0.3)], g, 0, 0);
  }
}

function hedge(k: MassSite, x0: number, z0: number, x1: number, z1: number, h: number, c: number) {
  const m = k.m, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, y = k.groundY(cx, cz), hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  m.paint({ s: SURF.foliage, c });
  if (k.lod) { m.box(cx, y - 0.2, cz, 2 * hx, h + 0.2, 2 * hz); return; }
  const ring = (g: number, up: number): P3[] => {
    const a = hx - g, b = hz - g, r = Math.min(0.25, a * 0.6, b * 0.6);
    return ([[-a + r, -b], [a - r, -b], [a, -b + r], [a, b - r], [a - r, b], [-a + r, b], [-a, b - r], [-a, -b + r]] as const).map(([u, v]) => [cx + u, y + up, cz + v]);
  };
  const R = [ring(0.04, -0.2), ring(0, h * 0.55), ring(0.05, h - 0.14), ring(0.18, h)];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) {
    const q = (i + 1) % 8, A = R[j][i], B = R[j][q];
    m.faceTo([A, B, R[j + 1][q], R[j + 1][i]], (A[0] + B[0]) / 2 - cx, j ? 0.5 : 0, (A[2] + B[2]) / 2 - cz);
  }
  m.faceTo(R[3], 0, 1, 0);
}

function garden(k: MassSite) {
  if (k.lod === 2) return;
  pave(k, CX - 0.65, FZ + 0.8, CX + 0.65, WALK);
  pave(k, 1413.85, 1004, 1416.55, WALK);
  hedge(k, 1404.5, 1007.0, 1407.8, 1007.8, 0.85, 0x3f5c2c);
  hedge(k, 1410.0, 1007.0, 1413.3, 1007.8, 0.85, 0x3f5c2c);
  hedge(k, 1409.9, 1009.6, 1413.0, 1010.5, 0.75, 0x46632f);
}

function garage(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, e = edgeAB([1413.5, 1004], [1416.9, 1004]), T = k.mass.y1, d = k.doors[0];
  m.paint(WHITE);
  if (k.lod) { m.wall(e, 0, e.len, T - 0.45, T, 0, 0, 0.05); return; }
  m.relief(e, 0, e.len, T - 0.45, T, 0.05);
  m.relief(e, 0, e.len + 0.02, T - 0.5, T - 0.44, 0.08);
  if (!d) return;
  const y = d.ground + d.rise, b = d.s + d.w / 2;
  lantern(k, e, Math.min(e.len - 0.15, b + 0.28), y + 1.75, 0.15);
}

function chimney(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  m.paint({ s: SURF.concrete, c: 0xa39c8e }).box(CX, y - 0.04, 1002.3, 1.26, 0.12, 1.06, 1, 0, 0);
  if (k.lod < 2) m.paint(IRON).box(CX, y + 0.08, 1002.3, 0.8, 0.14, 0.6);
}

function draw(k: MassSite) {
  const part = k.mass.part;
  if (part === 0) { entry(k); front(k); garden(k); }
  if (part === 1) garage(k);
  if (part === 2) chimney(k);
}

export default {
  id: 'osm:way/402081522', keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', noSteps: true });
    for (const d of model.doors ?? []) if (d.main) d.rise = model.base + RISE - d.ground;
  },
  draw, collide: (k: MassSite) => { if (k.mass.part === 0) entry(k); },
} satisfies Site;
