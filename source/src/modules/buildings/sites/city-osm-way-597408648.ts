
import { MODE, SURF, cloneStyle, pt2, type Edge, type MassSite, type Model, type P3, type Site, type Surf } from './_api.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const WHITE = plain(0xecebe5), CONC = plain(0xb3afa6, SURF.concrete);
const GLASS = plain(0x46525a, SURF.glass);

function walk(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, S: Surf = CONC) {
  if (k.lod === 2) return;
  const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  const ns = k.lod ? 1 : Math.ceil((s1 - s0) / 4), no = k.lod ? 1 : Math.ceil((o1 - o0) / 4);
  k.m.paint(S);
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) {
    const a = s0 + ((s1 - s0) * i) / ns, b = s0 + ((s1 - s0) * (i + 1)) / ns, c = o0 + ((o1 - o0) * j) / no, d = o0 + ((o1 - o0) * (j + 1)) / no;
    k.m.faceTo([P(a, c), P(b, c), P(b, d), P(a, d)], 0, 1, 0);
  }
}

function seamless(model: Model) {
  for (const d of model.detail ?? []) {
    const ids = d.ids.get(d.style);
    if (!d.style.ground || !ids) continue;
    const shell = cloneStyle(d.style);
    shell.ground!.frontOnly = true;
    d.ids.set(shell, ids); d.style = shell;
  }
}

const SHUTTER = plain(0x26282e), AC = plain(0xc9c8c2), GRILLE = plain(0x6d6f70), BAYS = [4.1, 11.5, 18.0];

function shuttered(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, n: number) {
  const m = k.m, a = c - w / 2, b = c + w / 2, sw = 0.45;
  if (k.lod === 2) { m.paint(GLASS).wall(e, a, b, y0, y1, 0, 0, 0.05); return; }
  k.pane(e, a, b, y0, y1, 0.03, k.detail.style.win, MODE.punched, WHITE);
  m.paint(SHUTTER);
  for (const s of [a - sw - 0.06, b + 0.06]) if (k.lod) m.wall(e, s, s + sw, y0, y1, 0, 0, 0.04); else m.relief(e, s, s + sw, y0, y1, 0.05);
  if (k.lod) return;
  m.paint(WHITE).relief(e, a - 0.06, b + 0.06, y0 - 0.06, y0, 0.08);
  m.wall(e, a - 0.06, b + 0.06, y1, y1 + 0.06, 0, 0, 0.04);
  for (let i = 0; i <= n; i++) { const s = a + (w * i) / n; m.wall(e, s - 0.035, s + 0.035, y0, y1, 0, 0, 0.045); }
  const mid = (y0 + y1) / 2;
  m.wall(e, a, b, mid - 0.025, mid + 0.025, 0, 0, 0.045);
  if (k.close) for (let i = 0; i < n; i++) {
    const s = a + (w * (i + 0.5)) / n;
    m.wall(e, s - 0.012, s + 0.012, y0, y1, 0, 0, 0.043);
    for (const f of [0.25, 0.75]) m.wall(e, a, b, y0 + (y1 - y0) * f - 0.012, y0 + (y1 - y0) * f + 0.012, 0, 0, 0.043);
  }
}

export default {
  id: 'osm:way/597408648',
  style(st, { side }) {
    st.bands = false;
    if (side === 'E' && st.ground) st.trim = st.ground.wall;
  },
  arrange(_city, model) {
    seamless(model);
  },
  draw(k) {
    const o = k.doors.find((d) => d.main);
    if (!o) return;
    const e = o.wall.e, b = k.model.base, m = k.m;
    for (const c of BAYS) {
      shuttered(k, e, c, 1.8, b + 0.85, b + 2.15, 2);
      shuttered(k, e, c, 1.0, b + 3.5, b + 4.85, 1);
      if (k.lod === 2) continue;
      m.paint(AC).relief(e, c - 0.5, c + 0.5, b + 0.3, b + 0.72, 0.12);
      if (!k.lod) m.paint(GRILLE).wall(e, c - 0.42, c + 0.42, b + 0.37, b + 0.65, 0, 0, 0.13);
    }
    walk(k, e, 0.4, e.len - 0.2, 0, 1.3);
  },
} satisfies Site;
