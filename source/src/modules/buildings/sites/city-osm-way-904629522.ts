import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe8 };
const ROOF: Surf = { s: SURF.shingle, c: 0x86605a };
const UNIT: Surf = { s: SURF.louver, c: 0xb9b6ae };

function walk(k: MassSite, e: Edge, s: number, o0: number, o1: number, w = 1.3) {
  if (k.col || k.lod === 2 || o1 - o0 < 0.5) return;
  const n = k.lod ? 1 : Math.ceil((o1 - o0) / 2);
  const q = (i: number, d: number): P3 => { const p = at(e, s + d, 0, o0 + ((o1 - o0) * i) / n); p[1] = k.groundY(p[0], p[2]) + 0.07; return p; };
  k.m.paint({ s: SURF.concrete, c: 0xa8a59e });
  for (let i = 0; i < n; i++) k.m.faceTo([q(i, -w / 2), q(i, w / 2), q(i + 1, w / 2), q(i + 1, -w / 2)], 0, 1, 0);
}

function entry(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const { m } = k, e = d.wall.e, y = d.ground + d.rise, half = 1.2, dep = 1.2;
  const st = D.stoop(k, d, { width: 2 * half, landing: dep, rails: 'both', rail: 'iron', railColor: 0x8a2a24, replaceRails: true });
  walk(k, e, d.s, (st ? st.end : dep) - 0.1, 6.2);
  const floor = st ? st.top : y, beam = Math.min(y + d.h + 0.2, k.mass.y1 - 0.75), eave = beam + 0.4, a = d.s - half, b = d.s + half;
  m.paint(WHITE);
  for (const s of k.lod === 2 && !k.col ? [] : [a + 0.15, b - 0.15]) {
    m.ebox(e, s - 0.13, s + 0.13, floor, beam, dep - 0.3, dep - 0.04, 3);
    if (!k.col && !k.lod) { m.ebox(e, s - 0.17, s + 0.17, floor, floor + 0.3, dep - 0.34, dep, 1); m.ebox(e, s - 0.17, s + 0.17, beam - 0.12, beam, dep - 0.34, dep, 2); }
  }
  if (k.col) return;
  if (k.lod < 2) m.ebox(e, a - 0.05, b + 0.05, beam, eave, 0, dep + 0.05, 2);
  if (!k.lod) {
    k.signs.push({ text: '601', p: at(e, d.s, beam + 0.2, dep + 0.07), nx: e.nx, nz: e.nz, w: 0.6, h: 0.24, fg: 0x2a2a2a, bg: WHITE.c, serif: true, lit: false });
    m.paint({ s: SURF.plain, c: 0x4a4c50 }).relief(e, d.s - 0.98, d.s - 0.62, y + 1.05, y + 1.5, 0.12);
  }
  const rise = 0.65, ov = 0.2, front = dep + 0.25, Q = (s: number, h: number, o: number): P3 => at(e, s, h, o);
  m.faceTo([Q(a - 0.05, eave, dep + 0.05), Q(b + 0.05, eave, dep + 0.05), Q(d.s, eave + rise, dep + 0.05)], e.nx, 0, e.nz);
  for (const g of [-1, 1]) {
    const s = d.s + g * (half + ov), lo = eave - (ov * rise) / half;
    m.paint(ROOF).faceTo([Q(s, lo, front), Q(d.s, eave + rise + 0.08, front), Q(d.s, eave + rise + 0.08, -1.5), Q(s, lo, 0)], e.tx * g, 1.5, e.tz * g);
    if (k.lod < 2) m.paint(WHITE).faceTo([Q(s, lo, front), Q(d.s, eave + rise + 0.08, front), Q(d.s, eave + rise - 0.1, front), Q(s, lo - 0.18, front)], e.nx, 0, e.nz);
  }
}

function build(k: MassSite) {
  if (k.mass.part === 1) entry(k);
  if (k.col || k.mass.part === 2 || k.lod === 2) return;
  const front = D.wallsFacing(k, 'N');
  const wins = D.windows(k, front);
  D.surround(k, wins, { head: 'cap', casing: 0.15, sill: 'wood', color: WHITE });
  D.eaves(k, D.outerWalls(k), { frieze: 0.22, color: WHITE });
  if (k.lod || !front.length) return;
  const e = front[0].e, lo = k.mass.part === 0 ? k.model.base + 4.1 : k.model.base + 0.8;
  k.m.paint(WHITE);
  for (const s of k.mass.part === 0 ? [0, 2.5, 8.95, e.len - 0.16] : [0, e.len - 0.16]) k.m.relief(e, s, s + 0.16, lo, k.mass.y1 - 0.2, 0.03, true);
  k.m.paint(WHITE);
  if (k.mass.part === 0) k.m.relief(e, 2.5, 9.1, k.mass.y1 - 0.3, k.mass.y1, 0.1);
  else {
    k.m.relief(e, 0, 9.3, lo - 0.05, lo + 0.12, 0.04, true);
    k.m.relief(e, 11.7, e.len, lo - 0.05, lo + 0.12, 0.04, true);
  }
  const unit = (s: number, y: number) => k.m.paint(UNIT).relief(e, s - 0.3, s + 0.3, y, y + 0.38, 0.3);
  if (k.mass.part === 0) unit(7.9, k.model.base + 6.0);
  else { unit(4.75, k.model.base + 2.5); unit(2.5, k.model.base + 0.95); }
}

export default {
  id: 'osm:way/904629522',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSign: true }); },
  draw: build,
  collide: build,
} satisfies Site;
