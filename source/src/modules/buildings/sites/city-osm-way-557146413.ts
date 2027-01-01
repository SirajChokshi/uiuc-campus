import { type Win, MODE, SURF, shade, at, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0f0f0 };
const AC: Surf = { s: SURF.plain, c: 0xa9a59c };
const GRILLE: Surf = { s: SURF.louver, c: 0x6e6a64 };
const CONC: Surf = { s: SURF.concrete, c: 0xbdb5a8 };
const RAIL: Surf = { s: SURF.plain, c: 0x8d9296 };

const q = (m: MeshBuf, p: P3[], x: number, y: number, z: number) => m.faceTo(p, x, y, z);
const STOREY = 2.8;
const lifted = new WeakMap<object, number>();
const wide = new WeakMap<object, { win: Win; id: number; x: number }>();

function pave(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, surf: Surf) {
  const n = Math.max(1, Math.ceil((o1 - o0) / (k.lod ? 5 : 1.5))), P = (s: number, o: number, d = 0.07): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + d, z]; };
  k.m.paint(surf);
  for (let i = 0; i < n; i++) {
    const a = o0 + ((o1 - o0) * i) / n, b = o0 + ((o1 - o0) * (i + 1)) / n;
    q(k.m, [P(s0, a), P(s1, a), P(s1, b), P(s0, b)], 0, 1, 0);
    if (!k.lod) for (const [s, d] of [[s0, -1], [s1, 1]]) q(k.m, [P(s, a, -0.4), P(s, b, -0.4), P(s, b), P(s, a)], e.tx * d, 0, e.tz * d);
  }
}

function gable(k: MassSite, e: Edge, s0: number, s1: number, o: number, wall: Surf) {
  const { m, lod } = k, top = k.top, c = (s0 + s1) / 2, hw = (s1 - s0) / 2, rise = Math.min(1.8, hw * 0.4);
  const slope = rise / hw, R = k.detail.roof, main = Math.max(0.15, (R.top - R.eave) / 8.6);
  const back = -Math.min(8, rise / main + 0.6), ov = lod === 2 ? 0 : 0.35, f = o + ov;
  q(m.paint(wall), [at(e, s0, top, o), at(e, s1, top, o), at(e, c, top + rise, o)], e.nx, 0, e.nz);
  for (const d of [-1, 1]) {
    const s = c + d * (hw + ov), y = top - ov * slope, t = 0.18;
    q(m.paint(k.detail.style.roof), [at(e, s, y + 0.05, back), at(e, s, y + 0.05, f), at(e, c, top + rise + 0.05, f), at(e, c, top + rise + 0.05, back)], e.tx * d * slope, 1, e.tz * d * slope);
    if (lod === 2) continue;
    m.paint(WHITE);
    q(m, [at(e, s, y + 0.05, f), at(e, c, top + rise + 0.05, f), at(e, c, top + rise + 0.05 - t, f), at(e, s, y + 0.05 - t, f)], e.nx, 0, e.nz);
    q(m, [at(e, s, y - 0.1, -0.5), at(e, s, y - 0.1, f), at(e, c, top + rise - 0.1, f), at(e, c, top + rise - 0.1, -0.5)], -e.tx * d * slope, -1, -e.tz * d * slope);
    if (lod) q(m, [at(e, s, y - 0.13, -0.5), at(e, s, y - 0.13, f), at(e, s, y + 0.05, f), at(e, s, y + 0.05, -0.5)], e.tx * d, 0, e.tz * d);
    else m.ebox(e, Math.min(s, s - d * 0.08), Math.max(s, s - d * 0.08), y - 0.13, y + 0.05, -0.5, f, 2);
    if (lod === 0) { const u = c + d * (hw + ov), v = c + d * (hw - 0.5); m.ebox(e, Math.min(u, v), Math.max(u, v), top - 0.32, top - 0.12, o - 0.05, f - 0.02); }
  }
}

function cap(k: MassSite, e: Edge, s0: number, s1: number, y: number, o: number) {
  const { m } = k, a = s0 - 0.25, b = s1 + 0.25, f = o + 0.3, i = o - 0.75, h = y + 0.75, inset = 0.8;
  m.paint(k.detail.style.roof);
  q(m, [at(e, a, y, f), at(e, b, y, f), at(e, b - inset, h, i), at(e, a + inset, h, i)], e.nx * 0.5, 1, e.nz * 0.5);
  q(m, [at(e, a, y, i), at(e, a, y, f), at(e, a + inset, h, i)], -e.tx, 1, -e.tz);
  q(m, [at(e, b, y, i), at(e, b, y, f), at(e, b - inset, h, i)], e.tx, 1, e.tz);
  if (k.lod === 2) return;
  m.paint(WHITE).wall(e, a, b, y - 0.16, y, 0, 0, f);
  q(m, [at(e, a, y - 0.16, f), at(e, b, y - 0.16, f), at(e, b, y - 0.16, i), at(e, a, y - 0.16, i)], 0, -1, 0);
  for (const [s, d] of [[a, -1], [b, 1]]) q(m, [at(e, s, y - 0.16, f), at(e, s, y - 0.16, i), at(e, s, y, i), at(e, s, y, f)], e.tx * d, 0, e.tz * d);
}

function bayAt(e: Edge, s: number) {
  let best = Infinity;
  for (const x of [499.4, 513.6, 528.4]) { const c = (x - e.a[0]) / e.tx; if (Math.abs(c - s) < Math.abs(best - s)) best = c; }
  return best;
}

function ac(m: MeshBuf, e: Edge, s: number, y: number, o: number, w = 0.28) {
  m.paint(AC).ebox(e, s - w, s + w, y, y + 0.38, o, o + 0.08, 0);
  m.paint(GRILLE).wall(e, s - w + 0.04, s + w - 0.04, y + 0.04, y + 0.34, 0, 0, o + 0.09);
}

function steps(k: MassSite) {
  const d = k.doors.find((o) => lifted.has(o));
  if (!d || !d.room) return null;
  const [a, b] = d.room, e = d.wall.e, y = d.ground, g = Math.min(lifted.get(d)!, k.groundY(...pt2(e, (a + b) / 2, 3)));
  const n = Math.max(2, Math.round((y - g) / 0.16)), land = 0.9, runs: [number, number, number][] = [];
  let o = land;
  for (let i = 1; i < n; i++) {
    const len = n > 3 && i === Math.ceil(n / 2) ? 1.0 : 0.32;
    runs.push([o, o + len, y - ((y - g) * i) / n]); o += len;
  }
  return { e, a, b, g, y, seat: d.seat ?? 0, land, out: o, runs, door: d };
}

function farWalls(k: MassSite) {
  const m = k.m, q = k.mass, foot = q.grounded ? Math.min(q.y0, q.foot) - 1.5 : q.y0, top = k.top, E = 0.02, LIFT = 0.08;
  for (const w of k.detail.walls) {
    const ps = w.fit?.panels ?? [], e = w.e;
    if (!ps.length || w.runs.length !== 1 || w.runs[0].hide > foot || w.runs[0].s1 - w.runs[0].s0 < e.len - 0.05) continue;
    const lo = Math.min(0, ...ps.map((p) => p.depth)) - E, hi = Math.max(0, ...ps.map((p) => p.depth)) + E;
    const { f, idx } = m, gone = new Set<number>();
    for (let i = m.ni - 3, last = m.ni; i >= 0 && last - i < 6000; i -= 3) {
      let inside = true, front = true, s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let j = 0; j < 3; j++) {
        const v = idx[i + j] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[v + 1];
        if (s < -E || s > e.len + E || o < lo || o > hi || y < foot - E || y > top + E) { inside = false; break; }
        if (Math.abs(o) > E) front = false;
        s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      if (!inside) continue;
      const v = idx[i] * 10;
      if (front ? f[v + 3] * e.nx + f[v + 5] * e.nz > 0.99 : ps.some((p) => Math.abs(p.depth) > 0.01 && s0 > p.s0 - E && s1 < p.s1 + E && y0 > (p.y0 <= q.y0 + 0.01 ? foot : p.y0) - E && y1 < p.y1 + E)) { gone.add(i); last = i; }
    }
    const same = (a: Surf, b: Surf) => a.s === b.s && a.c === b.c;
    const whole = ps.find((p) => !p.win && !p.depth && p.s0 < E && p.s1 > e.len - E && p.y0 <= q.y0 + E && p.y1 > top - E), skin = whole?.wall ?? w.style.wall;
    const live = ps.filter((p) => p !== whole && p.y0 < top - 0.01 && (p.win || Math.abs(p.depth) > 0.01 || (!same(p.wall, skin) && !ps.some((o) => o.win && Math.abs(o.s0 - p.s0) < E && Math.abs(o.s1 - p.s1) < E))));
    if (gone.size <= (1 + live.length) * 6) continue;
    let n = Math.min(...gone);
    for (let i = n; i < m.ni; i += 3) if (!gone.has(i)) { idx[n++] = idx[i]; idx[n++] = idx[i + 1]; idx[n++] = idx[i + 2]; }
    m.ni = n;
    m.paint(skin).wall(e, 0, e.len, foot, top, 0, foot - q.y0);
    live.forEach((p, r) => {
      const o = LIFT + 0.04 * live.slice(0, r).filter((b) => b.s0 < p.s1 - E && b.s1 > p.s0 + E && b.y0 < p.y1 - E && b.y1 > p.y0 + E).length;
      const wall: Surf = p.depth < -0.01 ? { s: p.wall.s, c: shade(p.wall.c, 0.8) } : p.wall, y0 = Math.max(foot, p.y0), y1 = Math.min(top, p.y1);
      if (p.win && p.id) {
        const a = Math.max(p.s0, p.a), b = Math.min(p.s1, p.a + p.n * p.bw), c = Math.max(y0, p.base), d = Math.min(y1, p.base + p.rows * p.win.floorH);
        m.paint(wall, p.id, p.bw).wall(e, a, b, c, d, a - p.a + p.bw * (p.index % 20), c - p.base, o);
      } else m.paint(wall).wall(e, p.s0, p.s1, y0, y1, p.s0, y0 - q.y0, o);
    });
  }
}

export default {
  id: 'osm:way/557146413',
  keepCorrections: true,
  arrange(city, model) {
    for (const det of model.detail ?? []) for (const w of det.walls) for (const p of w.fit?.panels ?? []) {
      const sp = p.src.bayWidth;
      if (p.win && p.n === 2 && sp) {
        p.bw = sp; p.a = (p.s0 + p.s1) / 2 - sp;
        if (p.depth > 0.3 && p.a < p.s0) p.holes = [{ s0: p.a - 1, s1: p.s0, y0: p.y0 - 5, y1: p.y1 + 5 }, { s0: p.s1, s1: p.a + 2 * sp + 1, y0: p.y0 - 5, y1: p.y1 + 5 }];
      }
      if (p.win) {
        const y0 = model.masses[model.detail!.indexOf(det)].y0;
        p.base = y0 + Math.round((p.y0 - y0) / STOREY) * STOREY;
        p.win = { ...p.win, floorH: STOREY, sill: p.src.sillHeight ?? 0.95 };
        p.id = city.addStyle(p.win);
      }
      if (p.depth > 0.3 && p.depth < 1) p.y1 = det.roof.eave;
      if (p.win && p.depth > 0.3 && p.depth < 1 && w.e.nz > 0.7 && sp && sp > 6 && !wide.has(p)) {
        const win = { ...p.win, w: 2.5, cols: 3 }, c = (p.s0 + p.s1) / 2;
        wide.set(p, { win, id: city.addStyle(win), x: c + sp / 2 + 0.05 });
        (p.holes ??= []).push({ s0: c, s1: p.s1, y0: p.y0 - 5, y1: p.y1 + 5, coat: p.wall, blank: true });
      }
      if (p.depth > 1) p.y1 = Math.min(p.y1, det.roof.eave - 0.5);
    }
    for (const o of model.doors ?? []) {
      if (!o.main || !o.room || lifted.has(o)) continue;
      lifted.set(o, o.ground);
      o.ground += o.rise; o.rise = 0; o.ramp = false; o.kind = 'flush';
    }
  },
  draw(k) {
    const { m, lod } = k;
    if (lod === 2) farWalls(k);
    for (const w of k.detail.walls) {
      const e = w.e, ps = w.fit?.panels ?? [];
      for (const p of ps) {
        const W = wide.get(p);
        if (W) for (let r = 0; r < p.rows; r++) {
          const y = p.base + r * STOREY + W.win.sill, hw = W.win.w / 2;
          m.paint(p.wall, W.id, W.win.w + 1).wall(e, W.x - hw, W.x + hw, y, y + W.win.h, (r + 3) * (W.win.w + 1) + 0.5, W.win.sill, lod === 2 ? 0.2 : p.depth + 0.015);
        }
        if (lod === 0 && e.nz > 0.7 && p.depth > 0.3 && p.depth < 1) {
          m.paint(WHITE);
          for (const s of [p.s0 - 0.1, p.s1 + 0.1]) m.ebox(e, s - 0.045, s + 0.045, k.mass.y0 + 0.1, k.top - 0.1, 0.03, 0.1, 3);
        }
        if (p.depth > 1) cap(k, e, p.s0, p.s1, p.y1, p.depth);
        else if (p.depth > 0.3) gable(k, e, p.s0, p.s1, p.depth, p.wall);
        if (lod === 2) continue;
        if (p.depth > 0.3) {
          m.paint(WHITE);
          q(m, [at(e, p.s0, p.y0 - 0.02, 0), at(e, p.s1, p.y0 - 0.02, 0), at(e, p.s1, p.y0 - 0.02, p.depth), at(e, p.s0, p.y0 - 0.02, p.depth)], 0, -1, 0);
          if (lod === 0) for (const s of [p.s0, p.s1 - 0.06]) m.wall(e, s, s + 0.06, p.y0, p.y1, 0, 0, p.depth + 0.015);
        }
        if (e.nz > 0.7 && p.win && p.depth < 1 && (p.depth > 0.3 || p.y1 < k.top - 1)) {
          const c = bayAt(e, (p.s0 + p.s1) / 2), entry = (p.src.bayWidth ?? 0) > 6;
          for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
            const B = i === 1 ? W : undefined, x = B ? B.x : p.a + (i + 0.5) * p.bw, d = Math.sign(x - c), ww = (B?.win ?? p.win).w;
            const y = p.base + r * STOREY + p.win.sill, t = y + p.win.h;
            if (!entry) {
              const s = c + d * 0.78;
              k.pane(e, s - 0.4, s + 0.4, y, y + 0.8, p.depth + 0.02, p.win, MODE.punched);
              if (lod === 0) ac(m, e, s, y + 0.84, p.depth, 0.36);
              else m.paint(GRILLE).wall(e, s - 0.34, s + 0.34, y + 0.86, y + 1.2, 0, 0, p.depth + 0.03);
            } else if (lod === 0) ac(m, e, x - d * (ww / 2 + 0.4), p.depth > 0.3 ? t - 0.55 : y - 0.15, p.depth);
          }
          if (lod === 0 && p.depth > 0.3) m.paint(WHITE).ebox(e, p.s0, p.s1, p.y0 - 0.03, p.y0 + 0.12, p.depth - 0.05, p.depth + 0.03);
        }
        if (lod === 0 && k.fine && p.win && e.nz > 0.7) for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
          const B = i === 1 ? W : undefined, c = B ? B.x : p.a + (i + 0.5) * p.bw, hw = (B?.win ?? p.win).w / 2 + 0.08, y = p.base + r * STOREY + p.win.sill;
          m.paint(WHITE).ebox(e, c - hw, c + hw, y - 0.08, y, p.depth, p.depth + 0.07);
          m.ebox(e, c - hw, c + hw, y + p.win.h, y + p.win.h + 0.08, p.depth, p.depth + 0.04, 2);
        }
        if (lod || !k.fine || !p.win || p.n !== 2 || e.nz > 0.7) continue;
        const c = p.a + p.bw, inBay = p.depth > 0.3 || p.y1 < k.top - 1;
        if (!inBay) continue;
        for (let r = 0; r < p.rows; r++) for (const d of [-1, 1]) {
          const s = c + d * (p.bw / 2 - p.win.w / 2 - 0.36), y = p.base + r * p.win.floorH + p.win.sill + 0.05;
          m.paint(AC).ebox(e, s - 0.26, s + 0.26, y, y + 0.34, p.depth, p.depth + 0.05);
          m.paint(GRILLE).wall(e, s - 0.22, s + 0.22, y + 0.04, y + 0.3, 0, 0, p.depth + 0.06);
        }
      }
      if (lod === 0 && e.nz > 0.7) {
        m.paint({ s: SURF.plain, c: 0x8c9096 });
        for (const x of [506.5, 520.3]) for (let r = 0; r < 3; r++) for (const d of [-0.3, 0.3]) {
          const c = (x - e.a[0]) / e.tx + d, y = k.mass.y0 + r * STOREY + 1.25;
          m.wall(e, c - 0.16, c + 0.16, y, y + 0.07, 0, 0, 0.015);
        }
      }
      if (lod === 0) for (const s of [0, e.len - 0.12]) m.paint(WHITE).wall(e, s, s + 0.12, k.mass.y0 + 0.45, k.top, 0, 0, 0.015);
    }
    const S = steps(k);
    if (!S) return;
    const { e, a, b, g, y, seat, land, out, runs, door } = S;
    if (lod === 2) return;
    pave(k, e, a + 0.3, b - 0.3, out - 0.1, Math.max(out + 0.6, 4.9), CONC);
    if (lod) {
      q(m, [at(e, a, y, seat), at(e, b, y, seat), at(e, b, y, land), at(e, a, y, land)], 0, 1, 0);
      q(m, [at(e, a, y, land), at(e, b, y, land), at(e, b, g, out), at(e, a, g, out)], e.nx, 1, e.nz);
      return;
    }
    m.paint(CONC).ebox(e, a, b, g - 1, y, seat, land, 1);
    for (const [o0, o1, h] of runs) m.ebox(e, a, b, g - 1, h, o0, o1, 1);
    const p0 = door.s + door.w / 2 + 0.15, p1 = b - 0.12, top = y + door.h;
    m.paint({ s: SURF.plain, c: 0xa39d92 }).wall(e, p0, p1, y, top, 0, 0, seat + 0.02);
    m.paint({ s: SURF.plain, c: 0xc4beb2 });
    const cw = (p1 - p0) / 3, ch = door.h / 5;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) m.wall(e, p0 + i * cw + 0.015, p0 + (i + 1) * cw - 0.015, y + j * ch + 0.015, y + (j + 1) * ch - 0.015, 0, 0, seat + 0.03);
    const s = a + 0.12, pts: [number, number][] = [[0.05, y], [land - 0.1, y]];
    for (const [o0, o1, h] of runs) if (o1 - o0 > 0.8) pts.push([o0 + 0.15, h], [o1 - 0.1, h]);
    const last = runs[runs.length - 1];
    if (last[1] - last[0] <= 0.8) pts.push([last[1] - 0.1, last[2]]);
    m.paint(RAIL);
    pts.forEach(([o, h], i) => {
      m.beam(at(e, s, h, o), at(e, s, h + 0.9, o), 0.045);
      if (i) m.beam(at(e, s, pts[i - 1][1] + 0.9, pts[i - 1][0]), at(e, s, h + 0.9, o), 0.05);
    });
  },
  collide(k) {
    const S = steps(k);
    if (!S) return;
    const { e, a, b, g, y, seat, land, out } = S;
    k.m.ebox(e, a, b, g - 1, y, seat, land, 1);
    q(k.m, [at(e, a, y, land), at(e, b, y, land), at(e, b, Math.min(g, k.groundY(...pt2(e, a, out))), out + 0.3), at(e, a, g, out + 0.3)], 0, 1, 0);
  },
} satisfies Site;
