import { curve, lerp, M, MeshBuilder, smooth, type Mat, type P3, type UVRect } from './mesh.ts';

type Keys = [number, number][];

export interface Shell {
  l: number; w: number;
  top: Keys;
  bot: Keys;
  plan?: Keys;
  nose: [number, number]; tail: [number, number];
  crown?: number;
  tuck?: number;
  axles: number[]; r: number; arch?: number;
  flare?: number;
  clad?: Mat;
  cladH?: number;
  side?: (z: number, y: number) => Mat | null;
  cuts?: number[];
  cab?: Cabin;
  bed?: [number, number, number];
}

export interface Cabin {
  z0: number; z1: number; z2: number; z3: number;
  roof: number;
  taper: number;
  pillars: number[];
  doors?: number[];
  g0?: number; g1?: number;
  gs?: number;
  pillar?: Mat; roofMat?: Mat; trim?: Mat;
  solidRear?: boolean;
  drop?: number;
  bow?: number;
}

export class Body {
  readonly s: Shell;
  readonly zf: number; readonly zr: number;
  private topC: (z: number) => number; private botC: (z: number) => number; private planC: (z: number) => number;
  readonly archR: number;
  constructor(s: Shell) {
    this.s = s; this.zf = -s.l / 2; this.zr = s.l / 2;
    this.topC = curve(s.top); this.botC = curve(s.bot); this.planC = curve(s.plan ?? [[this.zf, 1], [this.zr, 1]]);
    this.archR = s.r + (s.arch ?? 0.06);
  }
  top(z: number) { return this.topC(z); }
  bot(z: number) { return this.botC(z); }
  hw(z: number) {
    const s = this.s;
    let k = this.planC(z);
    const round = (d: number, [len, rem]: [number, number]) => (d >= len ? 1 : rem + (1 - rem) * Math.sqrt(Math.max(0, 1 - (1 - d / len) ** 2)));
    k *= round(z - this.zf, s.nose) * round(this.zr - z, s.tail);
    let f = 0;
    for (const a of s.axles) f = Math.max(f, (s.flare ?? 0.015) * Math.exp(-(((z - a) / (s.r * 1.6)) ** 2)));
    return (s.w / 2) * k + f - (s.flare ?? 0.015);
  }
  archY(z: number) {
    let y = -1;
    for (const a of this.s.axles) { const d = Math.abs(z - a); if (d < this.archR) y = Math.max(y, this.s.r + Math.sqrt(this.archR ** 2 - d * d)); }
    return y;
  }
  sx(z: number, y: number) {
    const w = this.hw(z), t = this.top(z), b = this.bot(z), tuck = this.s.tuck ?? 0.07;
    const u = Math.min(1, Math.max(0, (y - b) / (t - b)));
    const low = 0.07 * (1 - smooth(0, 0.3, u)) ** 1.5;
    const high = tuck * smooth(0.72, 1, u) ** 1.6;
    const crease = 0.012 * smooth(0.6, 0.7, u) * (1 - smooth(0.7, 0.78, u));
    return w - low - high + crease - 0.012;
  }
  ty(x: number, z: number) {
    const e = this.sx(z, this.top(z)), u = Math.min(1, Math.abs(x) / e);
    return this.top(z) + (this.s.crown ?? 0.05) * (1 - u * u);
  }
  ez(x: number, y: number, dir: number) {
    const ax = Math.abs(x), z0 = dir < 0 ? this.zf : this.zr;
    const capW = this.sx(z0, y);
    if (ax <= capW) return z0 + dir * this.bulge(ax / capW, y, dir);
    for (let d = 0; d < 1.2; d += 0.01) { const z = z0 - dir * d; if (this.sx(z, y) >= ax) return z; }
    return z0 - dir * 1.2;
  }
  private bulge(u: number, y: number, dir: number) {
    const z0 = dir < 0 ? this.zf : this.zr, b = this.bot(z0), t = this.top(z0), v = Math.min(1, Math.max(0, (y - b) / (t - b)));
    return 0.07 * (1 - u * u) * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.05)) ;
  }

  private stations(lod: number) {
    const s = this.s, step = [0.16, 0.4, 0.9][lod], zs: number[] = [];
    const n = Math.ceil(s.l / step);
    for (let i = 0; i <= n; i++) zs.push(this.zf + (s.l * i) / n);
    const ends = [7, 4, 2][lod];
    for (let i = 1; i <= ends; i++) { const f = 1 - Math.cos((i / ends) * Math.PI / 2); zs.push(this.zf + s.nose[0] * f, this.zr - s.tail[0] * f); }
    const key: number[] = [...(s.cuts ?? [])];
    if (s.cab) key.push(s.cab.z0, s.cab.z3);
    if (s.bed) key.push(s.bed[0], s.bed[0] + 0.01, s.bed[1] - 0.01, s.bed[1]);
    const na = [14, 8, 4][lod];
    for (const a of s.axles) {
      key.push(a - this.archR - 0.012, a + this.archR + 0.012);
      for (let i = 0; i <= na; i++) key.push(a - Math.cos((i / na) * Math.PI) * (this.archR - 0.004));
    }
    const all = [...key, ...zs.filter((z) => key.every((k) => Math.abs(k - z) > step * 0.3) || z === this.zf || z === this.zr)].filter((z) => z >= this.zf && z <= this.zr).sort((a, b) => a - b);
    return all.filter((z, i) => i === 0 || z - all[i - 1] > 0.003);
  }

  private levels(lod: number) { return [[0, 0.08, 0.18, 0.3, 0.45, 0.6, 0.7, 0.78, 0.87, 0.95, 1], [0, 0.15, 0.35, 0.7, 0.88, 1], [0, 0.3, 0.8, 1]][lod]; }

  build(b: MeshBuilder, glass: MeshBuilder) {
    const s = this.s, lod = b.lod, zs = this.stations(lod), lv = this.levels(lod);
    const tops = [[1, 0.8, 0.55, 0.28, 0], [1, 0.6, 0], [1, 0]][lod];
    const inCab = (z: number) => !!s.cab && z > s.cab.z0 && z < s.cab.z3;
    const inBed = (z: number) => !!s.bed && z > s.bed[0] && z < s.bed[1];
    for (const sd of [1, -1]) {
      const rows: P3[][] = zs.map((z) => {
        const t = this.top(z), bt = this.bot(z), ay = Math.min(this.archY(z), t - 0.04), y0 = Math.max(bt, ay);
        const e = this.sx(z, t), inner = Math.max(0.2, this.hw(z) - 0.36);
        const row: P3[] = [[0, bt, z], [sd * inner, bt, z], [sd * inner, y0, z]];
        for (const u of lv) { const y = Math.max(y0, lerp(bt, t, u)); row.push([sd * (this.sx(z, y) - (u === 0 ? 0.03 : 0)), y, z]); }
        for (const f of tops.slice(1)) {
          let x = e * f, y = this.ty(x, z);
          if (s.bed && inBed(z)) y = s.bed[2];
          else if (lod === 0 && inCab(z) && f < 0.9) y = bt + 0.12;
          row.push([sd * x, y, z]);
        }
        return row;
      });
      const nSide = 3 + lv.length;
      b.grid(rows, (i, j) => {
        const z = (zs[i] + zs[i + 1]) / 2, r = rows[i], y = (r[j][1] + r[j + 1][1]) / 2;
        if (j < 2) return M.under;
        if (j < nSide - 1) {
          if (s.clad && (y < this.bot(z) + (s.cladH ?? 0.12))) return s.clad;
          return s.side?.(z, y) ?? M.paint;
        }
        if (inBed(z)) return M.black;
        if (lod === 0 && inCab(z) && j >= nSide - 1) return M.cabin;
        return s.side?.(z, 99) ?? M.paint;
      }, { flip: sd > 0, crease: 0.55 });
    }
    for (const dir of [-1, 1]) {
      const z0 = dir < 0 ? this.zf : this.zr, bt = this.bot(z0), t = this.top(z0), nc = [8, 4, 2][lod];
      const rows: P3[][] = lv.map((u, k) => {
        const y = lerp(bt, t, u), w = this.sx(z0, y) - (k === 0 ? 0.03 : 0), row: P3[] = [];
        for (let c = 0; c <= nc; c++) { const f = (c / nc) * 2 - 1; row.push([f * w, y + (k === lv.length - 1 ? (s.crown ?? 0.05) * (1 - f * f) : 0), z0 + dir * this.bulge(f, y, dir)]); }
        return row;
      });
      b.grid(rows, (i) => { const y = lerp(bt, t, (lv[i] + lv[i + 1]) / 2); return s.clad && y < bt + (s.cladH ?? 0.12) ? s.clad : s.side?.(z0, y) ?? M.paint; }, { flip: dir > 0 });
    }
    if (lod < 2) for (const a of s.axles) b.both((sd) => {
      const n = lod ? 6 : 14, th = s.clad ? 0.07 : 0.025;
      const rows: P3[][] = [];
      for (let i = -1; i <= n + 1; i++) {
        const an = (Math.min(n, Math.max(0, i)) / n) * Math.PI;
        const P = (r: number, o: number): P3 => { const z = a - Math.cos(an) * r, y = i < 0 || i > n ? this.bot(z) : this.s.r + Math.sin(an) * r; return [sd * (this.sx(z, y) + o), y, z]; };
        rows.push([P(this.archR - 0.005, -0.04), P(this.archR, 0.012), P(this.archR + th, 0.012), P(this.archR + th + 0.02, -0.01)]);
      }
      b.grid(rows, s.clad ?? M.paint, { flip: sd > 0 });
    });
    if (s.cab) this.cabin(b, glass, s.cab);
  }

  cabPt(c: Cabin, zb: number, zt: number, h: number, sd: number): P3 {
    const z = lerp(zb, zt, h), wb = this.sx(zb, this.top(zb)) - 0.035, wt = (this.s.w / 2) * c.taper;
    const yb = this.top(zb) - 0.01, yt = c.roof - (c.drop ?? 0.04) * ((zt - (c.z1 + c.z2) / 2) / ((c.z2 - c.z1) / 2 + 0.01)) ** 2;
    const bow = 0.025 * Math.sin(Math.PI * h);
    return [sd * (lerp(wb, wt, h) + bow), lerp(yb, yt, h), z];
  }

  private cabin(b: MeshBuilder, glass: MeshBuilder, c: Cabin) {
    const lod = b.lod, hs = [[0, 0.06, 0.35, 0.7, 0.94, 1], [0, 0.5, 1], [0, 1]][lod];
    const pm = c.pillar ?? M.paint, rm = c.roofMat ?? M.paint;
    const g0 = c.g0 ?? c.z3 - 0.25, g1 = c.g1 ?? c.z2 - 0.1;
    const cols: [number, number, 'g' | 'p' | 'b'][] = [];
    const s0 = c.z0 + (c.gs ?? 0.06), s1 = c.z1 + 0.07;
    cols.push([c.z0, c.z1, 'p'], [s0, s1, 'g']);
    const pw = lod === 2 ? 0 : 0.045;
    const map = (z: number) => lerp(s1, g1, (z - s0) / (g0 - s0));
    for (const p of c.pillars) if (pw) { const q = lerp(p, map(p), 0.25); cols.push([p - pw, q - pw, 'b'], [p + pw, q + pw, 'g']); }
    cols.push([g0, g1, 'p'], [c.z3, c.z2, 'p']);
    const G = lod === 0 ? glass : b;
    for (const sd of [1, -1]) {
      const rows = cols.map(([zb, zt]) => hs.map((h) => this.cabPt(c, zb, zt, h, sd)));
      const kind = (i: number, j: number) => {
        const k = cols[i][2];
        if (k === 'p') return pm;
        if (lod === 0 && (j === 0 || j === hs.length - 2)) return c.trim ?? M.gloss;
        return k === 'b' ? M.gloss : M.glass;
      };
      b.grid(rows, (i, j) => { const m = kind(i, j); return m === M.glass && G !== b ? null : m; }, { flip: sd > 0 });
      if (G !== b) {
        G.grid(rows, (i, j) => (kind(i, j) === M.glass ? M.glass : null), { flip: sd > 0 });
        const inner = rows.map((r) => r.map(([x, y, z]): P3 => [x - sd * 0.03, y, z]));
        b.grid(inner, (i, j) => (kind(i, j) === M.glass ? null : M.cabin), { flip: sd < 0 });
      }
    }
    const nc = [8, 4, 2][lod], bow = c.bow ?? 0.12;
    const fs: number[] = [];
    for (let i = 0; i <= nc; i++) fs.push((i / nc) * 2 - 1);
    const strip = (zb: number, zt: number, h: number, dir: number, lift = 0): P3[] => {
      const e = this.cabPt(c, zb, zt, h, 1);
      return fs.map((f) => {
        const k = 1 - f * f;
        const y = e[1] + (0.045 * k) * (0.6 + 0.4 * h) + lift;
        return [f * e[0], y, e[2] + dir * bow * k * (1 - 0.5 * h)];
      });
    };
    const gh = lod === 0 ? [0, 0.05, 0.3, 0.6, 0.93, 1] : lod === 1 ? [0, 0.5, 1] : [0, 1];
    const ws = gh.map((h) => strip(c.z0, c.z1, h, -1));
    const edge = (i: number) => lod === 0 && (i === 0 || i === gh.length - 2);
    const pane = (rows: P3[][], solid: boolean) => {
      if (solid) { b.grid(rows, pm); return; }
      if (G === b) { b.grid(rows, M.glass); return; }
      b.grid(rows, (i) => (edge(i) ? M.gloss : null));
      G.grid(rows, (i) => (edge(i) ? null : M.glass));
    };
    pane(ws, false);
    const nr = [6, 3, 1][lod], roof: P3[][] = [];
    for (let i = 0; i <= nr; i++) { const u = i / nr, z = lerp(c.z1, c.z2, u); roof.push(strip(z, z, 1, lerp(-1, 1, u) * Math.abs(2 * u - 1) ** 2)); }
    b.grid(roof, rm);
    if (lod === 0) b.grid(roof.map((r) => r.map(([x, y, z]): P3 => [x, y - 0.03, z])), M.cabin, { flip: true });
    pane([...gh].reverse().map((h) => strip(c.z3, c.z2, h, 1)), !!c.solidRear);
    for (const [z, dir] of [[c.z0, -1], [c.z3, 1]]) {
      const r0 = strip(z, z, 0, dir), r1 = r0.map(([x, y, zz]): P3 => [x, Math.min(y, this.ty(x, zz)) - 0.03, zz + dir * 0.02]);
      b.grid(dir < 0 ? [r1, r0] : [r0, r1], dir < 0 ? M.black : pm);
    }
  }

  sidePatch(b: MeshBuilder, sd: number, z0: number, z1: number, y0: number | ((z: number) => number), y1: number | ((z: number) => number), m: Mat, off = 0.006, uv?: UVRect, nz?: number, ny = 1) {
    const f0 = typeof y0 === 'number' ? () => y0 : y0, f1 = typeof y1 === 'number' ? () => y1 : y1;
    const n = nz ?? Math.max(1, Math.ceil(Math.abs(z1 - z0) / [0.2, 0.5, 2][b.lod]));
    const rows: P3[][] = [];
    for (let i = 0; i <= n; i++) {
      const z = lerp(z0, z1, i / n), row: P3[] = [];
      for (let j = 0; j <= ny; j++) { const y = lerp(f0(z), f1(z), j / ny); row.push([sd * (this.sx(z, y) + off), y, z]); }
      rows.push(row);
    }
    b.grid(rows, m, { flip: sd > 0, uv: uv && ((i, j) => [lerp(uv[0], uv[2], sd > 0 ? 1 - i / n : i / n), lerp(uv[1], uv[3], j / ny)]) });
  }

  endPatch(b: MeshBuilder, dir: number, x0: number, x1: number, y0: number | ((x: number) => number), y1: number | ((x: number) => number), m: Mat, off = 0.008, uv?: UVRect, nx?: number, ny = 1) {
    const f0 = typeof y0 === 'number' ? () => y0 : y0, f1 = typeof y1 === 'number' ? () => y1 : y1;
    const n = nx ?? Math.max(1, Math.ceil((Math.abs(x1 - x0) / 0.08) / (1 + b.lod * 1.5)));
    const rows: P3[][] = [];
    for (let j = 0; j <= ny; j++) {
      const row: P3[] = [];
      for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n), y = lerp(f0(x), f1(x), j / ny); row.push([x, y, this.ez(x, y, dir) + dir * off]); }
      rows.push(row);
    }
    b.grid(rows, m, { flip: dir > 0, uv: uv && ((j, i) => [lerp(uv[0], uv[2], dir < 0 ? 1 - i / n : i / n), lerp(uv[1], uv[3], j / ny)]) });
  }
}
