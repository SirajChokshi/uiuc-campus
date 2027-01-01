
import type { XZ } from '../../../core/data.ts';
import { runoutStations } from '../terrainfix/stairs/runouts.ts';
import { CURB_H, CURB_W, ROAD_Y, hwAt, isShared, sideW, taperStops, type Junction, type Corner, type Layout, type Side, type Street } from '../layout.ts';
import { hasEdgeLine } from '../lane-paint.ts';
import { fitAprons, pouredTo } from '../terrainfix/paths/aprons.ts';
import { followBacking } from '../seams-roads-backing.ts';
import { rib, rp, type Mesh, type Rib } from '../mesh.ts';
import { padAt } from '../terrainfix/paths/pads.ts';
import { L, SLAB } from '../surfaces.ts';
import { clamp, dist, hashStr, lerp, noise } from '../util.ts';
import { edgeSeed } from '../place-seed.ts';
import { JOINT, slabsOf } from './roadwear-plan.ts';
import { GUTTER, KERB, POUR, TACTILE, TACTILE_EDGE, type KerbMesh, PAN } from './curbs-mesh.ts';
import { CROWN, TOP, at, backed, cutBy, frontAt, liftOf, padLift, rampRib, widthAt, type CurbPlan, type Opening, type Paved, type Under } from './curbs-plan.ts';

export interface Kerbs { m: KerbMesh; plan: CurbPlan }

const SOFT = 1;
interface Stn {
  x: number; z: number; mx: number; mz: number; nx: number; nz: number; s: number; y: number;
  cut: number; top: number;
  cw: number; vw: number; tw: number;
    crown: number;
    fill: number; fillEnd: number; hard: boolean; layer: number; tint: number;
  open?: Opening; bare?: boolean; over?: Street;   paved?: boolean;   heel: number; gap?: boolean;
}
interface Run { stn: Stn[]; gutter: number;   pan?: number; seed: number; deck: boolean; skip: (i: number) => boolean; attached: boolean; ends: [boolean, boolean] }

const BANK = 0.9;

function along(st: Street, s0: number, s1: number, step: number, extra: number[]): Rib {
  const Ln = st.e.line, ss = [s1];
  for (let i = Ln.seg(s0) + 1; i < Ln.p.length && Ln.s[i] < s1 - 0.1; i++) if (Ln.s[i] > s0 + 0.1) ss.push(Ln.s[i]);
  ss.sort((a, b) => a - b);
  for (const x of extra) if (x > s0 + 0.1 && x < s1 - 0.1 && ss.every((q) => Math.abs(q - x) > 0.12)) ss.push(x);
  ss.sort((a, b) => a - b);
  const out = [s0];
  for (const b of ss) { const a = out[out.length - 1], n = Math.max(1, Math.ceil((b - a) / step - 1e-6)); for (let k = 1; k <= n; k++) out.push(a + ((b - a) * k) / n); }
  const r = rib(out.map((s) => Ln.pt(s)), out);
  if (s0 <= 0.01 && st.end[0].miter) r.m[0] = st.end[0].miter;
  if (s1 >= Ln.len - 0.01 && st.end[1].miter) r.m[r.m.length - 1] = st.end[1].miter;
  return r;
}

function gutterOf(st: Street, si: number) {
  if (st.prof) return 0;
  const d = si ? 1 : -1, W = 0.4;
  let room = 9;
  const bike = st.bikes[si];
  if (bike) room = st.e.hw - (Math.abs(bike.inner) + bike.w) - 0.08;
  else if (st.marked && !st.park[si]) {
    const lw = st.laneW, first = st.mid - (st.e.oneway ? (st.nF * lw) / 2 : st.center + st.nB * lw), last = first + (st.nF + st.nB) * lw + 2 * st.center;
    const l = st.bikes[0] ? st.bikes[0].inner + (st.bikes[0].gap ?? 0) : first, r = st.bikes[1] ? st.bikes[1].inner - (st.bikes[1].gap ?? 0) : last;
    if (hasEdgeLine(st, si, l, r)) room = st.e.hw - d * (si ? r : l) - 0.08;
  }
  return clamp(room, 0.16, W);
}
const seedOf = (st: Street, si: number) => hashStr(st.e.road.name ?? st.e.road.id) + si * 31;

function station(r: Rib, i: number, d: number, off: number, y: number, s: number, cw: number, vw: number, tw: number, near: Opening[]): Stn {
  const [x, z] = rp(r, i, d * off), mx = r.m[i][0] * d, mz = r.m[i][1] * d, l = Math.hypot(mx, mz) || 1, nx = mx / l, nz = mz / l;
  let cut = 0, open: Opening | undefined, bare = false, gap = 0;
  for (const o of near) {
    if (o.gap) { gap = Math.max(gap, cutBy(o, x, z, nx, nz)); continue; }
    const c = cutBy(o, x, z, nx, nz);
    if (c <= cut) continue;
    cut = c; open = o.depth ? o : undefined; bare = !o.depth && o.kind === 'drive' && !o.forecourt;
  }
  if (gap > 0) { cut = Math.max(cut, gap); open = undefined; bare = gap > 0.99; }
  return { x, z, mx, mz, nx, nz, s, y, cut, top: liftOf(cut), cw, vw, tw, crown: cw, fill: 0, fillEnd: 0, hard: false, layer: L.grass, tint: 0xffffff, open, bare, heel: lerp(TOP, ROAD_Y + 0.01, gap), gap: gap > 0.99 };
}

function backing(plan: CurbPlan, q: Stn, limit: number, most = 0.7) {
  const X = (o: number) => q.x + q.nx * o, Z = (o: number) => q.z + q.nz * o, soft = Math.min(BANK, limit);
  if (plan.paved?.backs(X(q.cw + 0.1), Z(q.cw + 0.1), 1)) { q.paved = true; q.hard = true; q.crown = q.cw; return; }
  q.crown = CROWN * (q.cw / CURB_W);
  let top = plan.under(X(q.crown + 0.04), Z(q.crown + 0.04)), o = q.crown + 0.04;
  const layer = SOILS.has(top.layer) && top.key !== 'water' ? top.layer : L.grass, tint = top.layer === layer ? top.tint : 0xffffff, base = top.hard ? 0 : top.lift;
  let gap = soft;
  for (; o <= q.crown + soft; o += 0.15) {
    const x = X(o), z = Z(o);
    if (plan.inside(x, z)) { gap = 0; break; }
    top = plan.under(x, z);
    if (!top.hard) continue;
    let lo = Math.max(q.crown, o - 0.15), hi = o;
    for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (plan.under(X(m), Z(m)).hard) hi = m; else lo = m; }
    gap = hi - q.crown;
    top = plan.under(X(hi + 0.01), Z(hi + 0.01));
    const walk = pouredWalk(top), slab = !top.st && (top.layer === L.sidewalk || top.layer === L.concrete);
    if (gap < most && (walk || slab)) {
      let far = gap + 0.03, end = top.lift;
      for (let f = gap + 0.25; walk && f <= Math.min(BANK * 0.3 + limit, 1.1); f += 0.2) {
        const u = plan.under(X(q.crown + f), Z(q.crown + f));
        if (!pouredWalk(u) || plan.inside(X(q.crown + f), Z(q.crown + f))) break;
        far = f; end = Math.max(end, u.lift);
      }
      q.hard = true; q.fill = Math.max(far, 0.4); q.fillEnd = end + 0.003; q.over = walk;
      return;
    }
    if (gap < 0.5 && (top.layer === L.pavers || top.layer === L.pavers_grey)) q.crown = q.cw;
    break;
  }
  q.fill = gap; q.fillEnd = base - 0.012; q.layer = layer; q.tint = tint;
  if (q.fill < 0.12) { q.fill = 0; q.crown = q.cw; }
}
const SOILS = new Set<number>([L.grass, L.dirt, L.mulch, L.gravel, L.sand]);
const pouredWalk = (u: Under) => (u.st?.e.cls === 'walk' && (u.layer === L.sidewalk || u.layer === L.concrete) ? u.st : undefined);

function nearRun(plan: CurbPlan, pts: XZ[]) {
  let out: Opening[] | null = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)], n = Math.max(1, Math.ceil(dist(a, b) / 12));
    for (let k = 0; k < n; k++) for (const o of plan.around(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n))) if (!(out ??= []).includes(o)) out.push(o);
  }
  return out ?? [];
}

function edged(P: Paved, st: Street, si: number, s0: number, s1: number) {
  const Ln = st.e.line, d = si ? 1 : -1, mid = Ln.pt((s0 + s1) / 2), out: number[] = [];
  for (const [x, z] of P.ends(mid[0], mid[1], (s1 - s0) / 2 + st.e.hw + 2)) {
    const s = Ln.project(x, z)[0], [cx, cz] = Ln.pt(s, d * (hwAt(st, s) + CURB_W));
    if (s > s0 && s < s1 && Math.hypot(x - cx, z - cz) < 0.3) out.push(s - 0.1, s + 0.1);
  }
  return out;
}

export function buildSide(K: Kerbs, g: Mesh, lay: Layout, st: Street, s0: number, s1: number) {
  const plan = K.plan, len = st.e.line.len, base = [...taperStops(st), ...plan.stops(st, s0, s1)];
  for (const o of plan.of(st)) if (o.s >= s0 && o.s < s1) pad(K, o);
  for (const si of [0, 1]) {
    const sd = st.side[si];
    if (!sd.curb) continue;
    const d = si ? 1 : -1;
    const W = sideW(sd);
    const r = along(st, s0, s1, lay.t.flat ? 6 : 4, [...base, ...(st.shared?.[si].flat() ?? []), ...(!si && lay.medians?.capped(st)?.flat() || []), ...(plan.paved && !sd.walk ? edged(plan.paved, st, si, s0, s1) : [])]);
    const near = nearRun(plan, r.p.map((_, i) => rp(r, i, d * hwAt(st, r.s[i]))));
    const free = !sd.walk && !sd.verge && !st.prof;
    let stn = r.s.map((s, i) => {
      const [x, z] = rp(r, i, d * hwAt(st, s));
      const q = station(r, i, d, hwAt(st, s), lay.y(st, s, x, z), s, CURB_W, CURB_W + sd.verge, W, near);
      if (free && !si && lay.medians?.isCapped(st, s)) { q.paved = q.hard = true; q.crown = q.cw; }
      else if (free) backing(plan, q, BANK);
      return q;
    });
    runoutStations(plan, st, si, stn);
    if (free) stn = followBacking(plan, stn, BANK, backing);
    if (free && plan.aprons) stn = fitAprons(plan, stn, BANK, backing);
    const dead = (k: number) => Math.abs(k ? s1 - len : s0) < 0.01 && !joins(st, k, si);
    sweep(K, g, { stn, gutter: gutterOf(st, si), pan: slabsOf(st)?.phase, seed: seedOf(st, si), deck: !!st.prof, attached: !free, ends: [dead(0), dead(1)],
      skip: (i) => (st.shared ? isShared(st, (stn[i].s + stn[i + 1].s) / 2, si) : false) });
  }
}
const joins = (st: Street, k: number, si: number) => { const n = st.end[k].next; return !!n && n.st.side[n.end === k ? 1 - si : si].curb; };

export function buildCorner(K: Kerbs, g: Mesh, lay: Layout, j: Junction, c: Corner, r0: Rib) {
  const plan = K.plan, T = r0.s[r0.s.length - 1];
  const near = nearRun(plan, r0.p);
  const r = rampRib(plan, r0, 0.4, 1.5);
  const mix = (f: (s: Side) => number, s: number) => lerp(f(c.sa), f(c.sb), s / T);
  const free = !c.sa.walk && !c.sb.walk && !c.sa.verge && !c.sb.verge && j.y === undefined;
  const a = r0.m[0], b = r0.m[r0.m.length - 1], turn = Math.acos(clamp((a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b) || 1), -1, 1));
  const inward = a[0] * b[1] - a[1] * b[0] < 0, limit = inward && turn > 0.3 ? clamp((T / turn) * 0.7 - CROWN, 0.1, BANK) : BANK;
  let stn = r.s.map((s, i) => {
    const q = station(r, i, -1, 0, j.y ?? lay.t.at(r.p[i][0], r.p[i][1]), s, mix((w) => (w.curb ? CURB_W : 0), s), mix((w) => (w.curb ? CURB_W + w.verge : 0), s), mix(sideW, s), near);
    if (free && lay.medians?.rims.has(c)) { q.paved = q.hard = true; q.crown = q.cw; }
    else if (free) backing(plan, q, limit);
    return q;
  });
  if (free) stn = followBacking(plan, stn, limit, backing);
  if (free && plan.aprons) stn = fitAprons(plan, stn, limit, backing);
  const sa = c.a.end ? 0 : 1;
  sweep(K, g, { stn, gutter: j.y !== undefined ? 0 : gutterOf(c.a.st, sa), pan: j.s.layer === L.concrete ? slabsOf(c.a.st)?.phase : undefined, seed: seedOf(c.a.st, sa), deck: j.y !== undefined, attached: !free, ends: [false, false], skip: () => false });
}

const P3 = (q: Stn, o: number, h: number, dy = 0) => [q.x + q.mx * o, q.y + h + dy, q.z + q.mz * o];

function section(q: Stn, crown: number) {
  const H = q.top, foot = ROAD_Y + 0.002, e = clamp((H - foot) / CURB_H, 0, 1), k = Math.min(1, crown / CROWN);
  const bat = 0.016 * e * k, R = (0.006 + 0.016 * e) * k, nose = bat + R, top = Math.max(foot + 0.004, H - R);
  return [
    [0, foot - 0.006, -0.98, 0.2, 0],
    [bat, top, -0.985, 0.17, 0.1],
    [bat + R * 0.3, H - R * 0.3, -0.68, 0.73, 0.13],
    [nose, H, -0.08, 1, 0.16],
    [Math.max(nose + 0.01, crown), H + 0.004, 0, 1, 0.16 + Math.max(0.01, crown - nose)],
  ];
}

function sweep(K: Kerbs, g: Mesh, run: Run) {
  const { m, plan } = K, S = run.stn, u0 = (run.seed % 200) * 4 * POUR;
  const tone = 0.98 + (run.seed % 11) / 100;
  const bare = (i: number) => (S[i].bare && S[i + 1].bare && S[i].cut > 0.99 && S[i + 1].cut > 0.99);
  const off = (i: number) => run.skip(i) || bare(i) || (S[i].cw < 0.02 && S[i + 1].cw < 0.02);
  if (!run.attached) for (let i = 0; i < S.length; i++) if (S[i].open && !S[i].paved) { S[i].crown = CROWN * (S[i].cw / CURB_W); }
  const crown = (i: number) => (run.attached || S[i].paved ? S[i].cw : Math.min(S[i].crown, S[Math.max(0, i - 1)].crown, S[Math.min(S.length - 1, i + 1)].crown) || S[i].crown);

  m.kind(KERB, 4, tone);
  let prev = -1, N = 0;
  const row = (i: number) => {
    const q = S[i], sec = section(q, crown(i)), i0 = m.n; N = sec.length;
    m.param(clamp((q.top - ROAD_Y) / CURB_H, 0, 1));
    for (const [o, h, a, b, v] of sec) { const l = Math.hypot(a, b); m.v(q.x + q.mx * o, q.y + h, q.z + q.mz * o, (q.nx * a) / l, b / l, (q.nz * a) / l, u0 + q.s, v); }
    return i0;
  };
  for (let i = 0; i < S.length - 1; i++) {
    if (off(i)) { prev = -1; continue; }
    if (prev < 0) prev = row(i);
    const nx = row(i + 1);
    for (let k = 0; k < N - 1; k++) m.quadF(prev + k, prev + k + 1, nx + k + 1, nx + k);
    prev = nx;
  }

  if (run.gutter) {
    const pan = run.pan !== undefined, gu = pan ? JOINT * 220 - run.pan! : u0, gv = pan ? PAN : 0;
    m.kind(GUTTER, 5, tone * (pan ? 0.74 : 0.82)); prev = -1;
    const gr = (i: number) => {
      const q = S[i], i0 = m.n; m.param(1 - q.cut);
      for (const f of [0, 1]) { const o = -run.gutter * f, x = q.x + q.mx * o, z = q.z + q.mz * o; m.v(x, (run.deck ? q.y : m.t.at(x, z)) + ROAD_Y + 0.003 + f * 0.002, z, 0, 1, 0, gu + q.s, gv + run.gutter * f); }
      return i0;
    };
    for (let i = 0; i < S.length - 1; i++) {
      if (run.skip(i) || (S[i].gap && S[i + 1].gap) || (S[i].tw < 0.05 && S[i + 1].tw < 0.05)) { prev = -1; continue; }
      if (prev < 0) prev = gr(i);
      const nx = gr(i + 1); m.quadF(prev, prev + 1, nx + 1, nx); prev = nx;
    }
  }

  const yAt = (q: Stn, o: number, h: number) => { const x = q.x + q.mx * o, z = q.z + q.mz * o; return [x, (run.deck ? q.y : m.t.at(x, z)) + h, z]; };
  const close = (i: number, sg: number) => {
    const q = S[i], back = run.attached ? q.tw : crown(i), hb = run.attached ? q.heel : q.top, j = clamp(i + (sg > 0 ? -1 : 1), 0, S.length - 1);
    let fx = (q.x - S[j].x), fz = (q.z - S[j].z); const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    m.plain(L.concrete, 4, 0.85);
    const a = P3(q, 0.01, q.top - 0.01), b = P3(q, back, hb);
    const k0 = m.v(a[0], q.y - 0.1, a[2], fx, 0, fz, 0, 0.3); m.v(b[0], q.y - 0.1, b[2], fx, 0, fz, back, 0.3); m.v(b[0], b[1], b[2], fx, 0, fz, back, 0); m.v(a[0], a[1], a[2], fx, 0, fz, 0, 0);
    m.quadF(k0, k0 + 1, k0 + 2, k0 + 3);
  };
  for (let i = 0; i < S.length - 1; i++) {
    if (off(i)) continue;
    if (i === 0 ? run.ends[0] : off(i - 1)) close(i, -1);
    if (i === S.length - 2 ? run.ends[1] : off(i + 1)) close(i + 1, 1);
  }

  if (run.attached) {
    let wid = 0;
    for (const q of S) wid += (q.tw - q.vw) / S.length;
    const { span, grow } = fit(wid), across = span || wid;
    const mid = (q: Stn) => (q.vw > q.cw + 0.05 ? lerp(q.heel, q.top, 0.3) : q.top + 0.004);
    for (let i = 0; i < S.length - 1; i++) {
      if (off(i)) continue;
      const A = S[i], B = S[i + 1];
      if (A.vw - A.cw > 0.02 || B.vw - B.cw > 0.02) {
        if (A.cut > 0.5 && B.cut > 0.5) {
          m.plain(L.concrete, 4);
          const V = (q: Stn, o: number, h: number) => [...yAt(q, o, h), q.s, o];
          m.sheet([V(A, A.cw, A.top + 0.004), V(A, A.vw, mid(A)), V(B, B.cw, B.top + 0.004), V(B, B.vw, mid(B))], 2);
        } else { g.use(L.grass, 0xffffff, 1, SOFT); turf(g, [A, B], (q) => [[q.cw, q.top + 0.004], [q.vw, mid(q)]], yAt); }
      }
      if (A.tw - A.vw > 0.02 || B.tw - B.vw > 0.02) {
        m.plain(L.sidewalk, 4);
        const V = (q: Stn, f: number) => [...yAt(q, lerp(q.vw, q.tw, f), lerp(mid(q), q.heel, f)), f * across, q.s * grow];
        m.sheet([V(A, 0), V(A, 1), V(B, 0), V(B, 1)], 2);
      }
      if (!run.deck) { m.plain(L.concrete, 3, 0.85); m.skirt(yAt(A, A.tw, A.tw > A.cw + 0.02 ? A.heel : A.top), yAt(B, B.tw, B.tw > B.cw + 0.02 ? B.heel : B.top), 0.3, A.nx, A.nz, A.s); }
    }
    return;
  }

  const raw = S.map((q) => q.fill);
  for (let i = 1; i < S.length - 1; i++) if (S[i].hard && S[i - 1].hard && S[i + 1].hard) S[i].fill = Math.min(raw[i], (raw[i - 1] + raw[i] * 2 + raw[i + 1]) / 4);
  const poured = (i: number) => { const A = S[i], B = S[i + 1], o = A.open ?? B.open; return !!o && backed(o, (A.x + B.x) / 2, (A.z + B.z) / 2); };
  const has = (i: number) => i >= 0 && i < S.length - 1 && !off(i) && !poured(i) && !S[i].bare && !S[i + 1].bare;
  let grid: ((x: number, z: number) => number[]) | null = null, lastAt = -9;
  const frame = (i: number) => {
    if (grid && lastAt === i - 1) { lastAt = i; return grid; }
    lastAt = i;
    let ref: Street | undefined;
    for (let k = i; k < S.length && S[k].hard; k++) if (S[k].over && (!ref || S[k].over!.e.line.len > ref.e.line.len)) ref = S[k].over;
    const q0 = S[i], ref0 = ref;
    if (ref0) {
      const hw = ref0.e.hw, f = fit(2 * hw), s = ref0.e.line.project(q0.x, q0.z)[0], [x, z, dx, dz] = ref0.e.line.at(s);
      grid = (px, pz) => { const o = -(px - x) * dz + (pz - z) * dx; return [f.span ? (o / hw / 2 + 0.5) * f.span : o, (s + (px - x) * dx + (pz - z) * dz) * f.grow]; };
      const joined = padAt(plan.lay, ref0, s);
      if (joined) grid = joined.uv;
    } else {
      const tx = -q0.nz, tz = q0.nx;
      grid = (px, pz) => [(px - q0.x) * q0.nx + (pz - q0.z) * q0.nz, (px - q0.x) * tx + (pz - q0.z) * tz];
    }
    return grid;
  };
  for (let i = 0; i < S.length - 1; i++) {
    if (!has(i)) continue;
    const A = S[i], B = S[i + 1], ca = crown(i), cb = crown(i + 1);
    if (A.paved || B.paved) continue;
    if (A.fill < 0.05 || B.fill < 0.05) { m.plain(L.concrete, 4, 0.85); m.skirt(P3(A, ca, A.top + 0.004), P3(B, cb, B.top + 0.004), 0.3, A.nx, A.nz, A.s); continue; }
    if (A.hard !== B.hard) {
      m.plain(L.concrete, 4, 0.85); m.skirt(P3(A, ca, A.top + 0.004), P3(B, cb, B.top + 0.004), 0.3, A.nx, A.nz, A.s);
      const w = Math.min(A.fill, B.fill) * 0.8;
      g.use((A.hard ? B : A).layer, (A.hard ? B : A).tint, 1, SOFT);
      turf(g, [A, B], (q) => { const c = q === A ? ca : cb; return [[c, q.top - 0.01], [c + w, Math.min(-0.01, q.fillEnd)]]; }, yAt);
      continue;
    }
    if (A.hard) {
      if (A.cut > 0.99 && B.cut > 0.99 && !pouredTo(A)) continue;
      const ref = frame(i);
      m.plain(L.sidewalk, 4);
      const V = (p: number[]) => [...p, ...ref(p[0], p[2])];
      m.sheet([V(P3(A, ca, A.top - 0.002)), V(yAt(A, ca + A.fill, Math.min(A.fillEnd, A.top))), V(P3(B, cb, B.top - 0.002)), V(yAt(B, cb + B.fill, Math.min(B.fillEnd, B.top)))], 2);
      for (const k of [i, i + 1]) {
        const n = k === i ? i - 1 : i + 1;
        if (n < 0 || n > S.length - 2 ? !run.ends[k ? 1 : 0] : has(n) && S[n].hard && S[n + 1].hard) continue;
        const q = S[k], o = S[k === i ? k + 1 : k - 1], l = Math.hypot(q.x - o.x, q.z - o.z) || 1;
        m.plain(L.concrete, 4, 0.85); m.skirt(P3(q, crown(k), q.top), yAt(q, crown(k) + q.fill, q.fillEnd), 0.25, (q.x - o.x) / l, (q.z - o.z) / l);
      }
      continue;
    }
    g.use(A.layer, A.tint, A.layer === L.grass && !plan.lay.zones.at(A.x + A.nx * 0.5, A.z + A.nz * 0.5) ? grassTone(A.x, A.z) : 1, SOFT);
    const prof = (q: Stn): number[][] => {
      const c = q === A ? ca : cb, t = q.top - 0.006, e = Math.min(q.fillEnd, t), h = t - e;
      return [[c - 0.004, t], [c + q.fill * 0.35, e + h * 0.62], [c + q.fill, e]];
    };
    turf(g, [A, B], prof, (q, o, h) => (o < CROWN + 0.2 ? P3(q, o, h) : yAt(q, o, h)));
  }
}

function turf(g: Mesh, [A, B]: Stn[], prof: (q: Stn) => number[][], Y: (q: Stn, o: number, h: number) => number[]) {
  const pa = prof(A), pb = prof(B);
  for (let k = 0; k < pa.length - 1; k++) {
    const i0 = g.n, slope = (Math.max(0, pa[k][1] - pa[k + 1][1])) / Math.max(0.05, pa[k + 1][0] - pa[k][0]), l = Math.hypot(1, slope * 0.7);
    for (const [q, p] of [[A, pa[k]], [A, pa[k + 1]], [B, pb[k + 1]], [B, pb[k]]] as [Stn, number[]][]) {
      const [x, y, z] = Y(q, p[0], p[1]);
      g.v(x, y, z, (q.nx * slope * 0.7) / l, 1 / l, (q.nz * slope * 0.7) / l, x, z);
    }
    g.up(i0, i0 + 1, i0 + 2); g.up(i0, i0 + 2, i0 + 3);
  }
}

function pad(K: Kerbs, o: Opening) {
  const m = K.m, t = m.t;
  const W = (u: number, v: number, h: number) => { const [x, z] = at(o, u, v); return [x, t.at(x, z) + h, z]; };
  if (o.tactile && !o.depth) return attachedTactile(K, o);
  if (!o.depth) return;
  const drive = o.kind === 'drive', f0 = frontAt(o, 0);
  const back = o.bare ? Math.min(o.depth, f0 + CROWN + 0.75) : o.depth;
  const run = Math.max(0.3, back - f0 - CROWN), ku = Math.max(1, Math.round((2 * o.back) / (drive ? 2 : SLAB))) * SLAB, kv = Math.max(1, Math.round(run / (drive ? 3 : SLAB))) * SLAB, u0 = (edgeSeed(o.host.e) % 97) * 8 * SLAB;
  const rs = o.inlaid ? [] : drive ? [0, 0.2, 0.45, 0.7, 1] : [0, 0.5, 1], cols = drive ? [-1, -0.5, 0, 0.5, 1] : [-1, -0.33, 0.33, 1];
  const grid: number[][] = [], edge: number[][][] = [[], []];
  for (const f of rs) cols.forEach((c, ci) => {
    const place = (fr: number) => lerp(fr + CROWN, back, f);
    let v = place(frontAt(o, c * o.half)), u = c * widthAt(o, v);
    const fr = frontAt(o, u);
    v = place(fr); u = c * widthAt(o, v);
    const p = W(u, f === 0 ? v - 0.015 : v, (o.bare && f === 1 ? o.end - 0.01 : padLift(o, v - fr - CROWN, fr) - (f === 0 ? 0.002 : 0)));
    grid.push([...p, u0 + (u / o.back / 2 + 0.5) * ku, ((v - f0 - CROWN) / run) * kv]);
    if (ci === 0) edge[0].push(p); if (ci === cols.length - 1) edge[1].push(p);
  });
  if (!o.inlaid) {
    m.plain(o.bare ? L.concrete : L.sidewalk, 4, drive ? 0.97 : 1.05);
    m.sheet(grid, cols.length);
    m.plain(L.concrete, 3, 0.85);
    edge.forEach((e, k) => { const sg = k ? 1 : -1; for (let i = 0; i < e.length - 1; i++) m.skirt(e[i], e[i + 1], 0.1, o.tx * sg, o.tz * sg, i); });
    const last = grid.slice(-cols.length);
    for (let i = 0; i < last.length - 1; i++) m.skirt(last[i], last[i + 1], 0.1, o.nx, o.nz, i);
  }
  if (o.tactile) {
    const n = Math.max(3, Math.floor((o.half * 2) / 0.61 + 0.1)), w = Math.min(o.half * 2 - 0.08, n * 0.61), d = 0.61;
    const start = Math.max(frontAt(o, -w / 2), frontAt(o, w / 2), f0) + 0.12;
    if (start + d + 0.05 > o.depth) return;
    if (o.inlaid) {
      const under = (a: number, b: number) => { const u = a - w / 2, v = start + b, [x, y, z] = W(u, v, 0); return y + Math.max(K.plan.paved!.lift(x, z), v < frontAt(o, u) + CURB_W ? liftOf(1) + 0.004 : 0); };
      const ga = clamp((under(w, d / 2) - under(0, d / 2)) / w, -0.05, 0.05), gb = clamp((under(w / 2, d) - under(w / 2, 0)) / d, -0.08, 0.08);
      let lift = -Infinity;
      for (let i = 0; i <= 6; i++) for (let k = 0; k <= 2; k++) { const a = (w * i) / 6, b = (d * k) / 2; lift = Math.max(lift, under(a, b) - ga * a - gb * b); }
      panel(m, (a, b) => { const p = W(a - w / 2, start + b, 0); p[1] = lift + ga * a + gb * b + 0.006; return p; }, w, d, o);
      return;
    }
    const H = (u: number, v: number) => { const fr = frontAt(o, u); return W(u, v, Math.max(v < fr + CROWN ? liftOf(1) + 0.004 : padLift(o, v - fr - CROWN, fr), liftOf(1)) + 0.012); };
    panel(m, (a, b) => H(a - w / 2, start + b), w, d, o);
  }
}

function panel(m: KerbMesh, P: (a: number, b: number) => number[], w: number, d: number, o: Opening) {
  const n = Math.max(1, Math.round(w / 0.61)), pts: number[][] = [];
  m.kind(TACTILE, 5, 1, (edgeSeed(o.host.e) % 10) / 10);
  for (const b of [0, d]) for (let i = 0; i <= n; i++) pts.push([...P((i / n) * w, b), i * 0.61 + (o.side + 1) * 6.1, b]);
  m.sheet(pts, n + 1);
  m.kind(TACTILE_EDGE, 5);
  for (let i = 0; i < n; i++) { m.skirt(pts[i], pts[i + 1], 0.03, -o.nx, -o.nz); m.skirt(pts[n + 1 + i], pts[n + 2 + i], 0.03, o.nx, o.nz); }
  m.skirt(pts[0], pts[n + 1], 0.03, -o.tx, -o.tz); m.skirt(pts[n], pts[2 * n + 1], 0.03, o.tx, o.tz);
}

function attachedTactile(K: Kerbs, o: Opening) {
  const sd = o.host.side[o.side], lay = K.plan.lay, w = 1.83 > o.half * 2 ? 1.22 : 1.83, d = 0.61, v1 = CURB_W + sd.verge, W = sideW(sd), top = liftOf(1);
  const mid = sd.verge ? lerp(TOP, top, 0.3) : top + 0.004;
  const h = (v: number) => (v < v1 ? lerp(top + 0.004, mid, (v - CURB_W) / (v1 - CURB_W)) : lerp(mid, TOP, (v - v1) / (W - v1))) + 0.012;
  panel(K.m, (a, b) => { const v = 0.12 + b, [x, z] = at(o, a - w / 2, v); return [x, lay.y(o.host, o.s, x, z) + h(Math.max(v, CURB_W)), z]; }, w, d, o);
}

const grassTone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

function fit(w: number) {
  const span = w > SLAB * 0.5 ? Math.max(1, Math.round(w / SLAB)) * SLAB : 0;
  return { span, grow: span ? Math.sqrt(clamp(span / w, 0.7, 1.4)) : 1 };
}
