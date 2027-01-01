import type { XZ } from '../../../../core/data.ts';
import { layWheelStops } from '../../storefronts/wheel-stops-draw.ts';
import { B_MARK } from '../../build-roads.ts';
import { APRON_LIFT } from '../../fuel/ground.ts';
import { KERB, PUMP, SIZE, bandsOf } from '../../fuel/look.ts';
import { place, type Island, type Station } from '../../fuel/plan.ts';
import { fitOut } from '../../storefronts/fuel-islands.ts';
import { canopyLamps } from '../../storefronts/canopy-lights.ts';
import { yardLamps } from '../../storefronts/fuel-yard-lights.ts';
import { ownCanopy } from '../../storefronts/canopy-own.ts';
import { L } from '../../surfaces.ts';
import { dist, edgeDist, inRing, obb, obbPt } from '../../util.ts';
import { loosen } from '../../nport1/loose-infra.ts';
import type { Kit } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import type { Draw, Part, Sink } from '../types.ts';
import { canopyLight, fixture, priceSign, signLayout } from './details.ts';
import type { Pens } from './pens.ts';
import { column, pump } from './pump.ts';

export const PART = 'fuel';

function pens(o: Sink, x: number, y: number, z: number, yaw: number): Pens {
  return { solid: o.mid.frame(x, y, z, yaw), trim: o.flat.frame(x, y, z, yaw), fine: o.near ? o.fine(x, z).frame(x, y, z, yaw) : undefined, lod: o.lod };
}

function kerb(k: Kit, { hw, hl }: Island, c: number, seg: number, slope: number) {
  const ring: number[][] = [];
  for (const s of [1, -1]) for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI; ring.push([s * Math.cos(a) * hw, s * (hl - hw + Math.sin(a) * hw)]); }
  const mid = k.P(0, 0, 0);
  k.paint('tinted', c, 1, 0.3);
  ring.forEach(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length], a = k.P(x, z * slope - 0.6, z), b = k.P(u, v * slope - 0.6, v);
    k.faceTo(a, b, k.P(u, v * slope, v), k.P(x, z * slope, z), (a[0] + b[0]) / 2 - mid[0], 0, (a[2] + b[2]) / 2 - mid[2]);
  });
  k.paint('concrete', 0xffffff, 1.05, 0.4).poly(ring.map(([x, z]) => k.P(x, z * slope, z)).reverse(), [0, 1, 0]);
}

function ownRoof(k: Kit, s: Station) {
  k.frame(0, 0, 0, 0);
  const { stripe } = bandsOf(s.look, s.top - s.under), r = s.roof;
  const band = (c: number, a: number, b: number) => {
    if (b - a < 1e-3) return;
    k.paint('matte', c, 1, 0.05);
    r.forEach(([x, z], i) => {
      const [u, v] = r[(i + 1) % r.length], l = Math.hypot(u - x, v - z) || 1;
      let nx = (v - z) / l, nz = -(u - x) / l;
      if (inRing(r, (x + u) / 2 + nx * 0.1, (z + v) / 2 + nz * 0.1)) { nx = -nx; nz = -nz; }
      k.faceTo([x, a, z], [u, a, v], [u, b, v], [x, b, z], nx, 0, nz);
    });
  };
  if (stripe) { band(s.look.fascia, s.under, s.under + stripe[0]); band(s.look.stripe, s.under + stripe[0], s.under + stripe[1]); band(s.look.fascia, s.under + stripe[1], s.top); }
  else band(s.look.fascia, s.under, s.top);
  ownCanopy(k, s);
}

function station(p: InfraPlan, s: Station) {
  const L0 = s.look, o = obb(s.roof), yaw = Math.atan2(o.ux, o.uz);
  const draw = (x: number, z: number, f: Draw) => p.add(x, z, f, s.id);
  const box = (i: Island, z: number, y: number, w: number, h: number, d: number, kind: string) => { const [x, zz] = place(i, 0, z); p.box(x, y, zz, w, h, d, i.yaw, kind); };
  const posts: XZ[] = [];
  const fit = fitOut(p, s);
  let n = 1;
  for (const i of s.islands) {
    const [x, z] = i.at, g0 = p.ground(...place(i, 0, -i.hl)), g1 = p.ground(...place(i, 0, i.hl)), slope = (g1 - g0) / (2 * i.hl);
    const g = Math.max(p.ground(x, z), (g0 + g1) / 2), y = g + KERB, first = n, isl = fit.island(i, first, (c) => y + c * slope), { top } = isl;
    n += i.pumps.length * 2;
    const steps = Math.max(1, Math.ceil(Math.abs(g1 - g0) / 0.06)), run = (i.hl * 2 - i.hw * 0.6) / steps;
    for (let j = 0; !isl.flush && j < steps; j++) { const c = (j + 0.5 - steps / 2) * run; box(i, c, top(c) - KERB - 0.4, i.hw * 2, KERB + 0.4, run, 'fuel_island'); }
    for (const c of i.pumps) box(i, c, top(c), PUMP.d, PUMP.h, PUMP.w, 'fuel_pump');
    for (const c of i.columns) { box(i, c, top(c), 0.5, s.under - top(c), 0.5, 'fuel_column'); posts.push(place(i, 0, c)); }
    for (const c of isl.bins) { box(i, c, top(c), SIZE.bin.d, SIZE.bin.h, SIZE.bin.w, 'fuel_bin'); const [bx, by, bz] = lift(place(i, 0, c), top(c)); loosen(p, { x: bx, y: by, z: bz, yaw: i.yaw + Math.PI / 2, like: 'bin', draw: (out) => fixture(pens(out, bx, by, bz, i.yaw + Math.PI / 2), L0, 'bin') }); }
    for (const c of i.guards) box(i, c, top(c), isl.guardWidth(c), isl.guardHeight(c), isl.guardDepth(c), 'fuel_guard');
    draw(x, z, (out) => {
      if (!isl.flush) kerb(pens(out, x, y, z, i.yaw).trim, i, L0.curb, out.lod ? 3 : 10, slope);
      const on = (c: number) => pens(out, x, top(c), z, i.yaw);
      i.pumps.forEach((c, j) => pump(on(c), L0, c, first + j * 2));
      for (const c of i.columns) column(on(c), L0, c, s.under - top(c));
      for (const c of i.guards) isl.guard(on(c), c);
      for (const c of isl.bins) fixture(pens(out, ...lift(place(i, 0, c), top(c)), i.yaw + Math.PI / 2), L0, 'bin');
    });
  }
  const nu = Math.max(2, Math.round((o.hl * 2) / 4.5)), nv = Math.max(2, Math.round((o.hw * 2) / 4));
  const lamps: XZ[] = [];
  for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
    const q = obbPt(o, -o.hl + ((a + 0.5) * 2 * o.hl) / nu, -o.hw + ((b + 0.5) * 2 * o.hw) / nv);
    if (inRing(s.roof, ...q) && edgeDist([s.roof], ...q) > 0.6 && !posts.some((c) => dist(c, q) < 0.8)) lamps.push(q);
  }
  for (const l of [...canopyLamps(s, p.quality), ...yardLamps(s)]) p.light(l);
  if (!s.canopy) p.box(o.cx, s.under, o.cz, o.hw * 2, s.top - s.under, o.hl * 2, yaw, 'fuel_roof');
  draw(o.cx, o.cz, (out) => {
    if (!s.canopy) ownRoof(out.big, s);
    for (const [x, z] of lamps) canopyLight(pens(out, x, s.under, z, yaw));
  });

  const { at: [px, pz], yaw: py } = s.price, pg = p.ground(px, pz);
  const sign = signLayout(fit.price);
  if (s.price.monument || sign.foot < 1.8) p.box(px, pg - 0.3, pz, sign.Wd, sign.H + 0.3, 0.5, py, 'fuel_sign');
  else {
    p.box(px, pg + sign.foot, pz, sign.Wd, sign.H - sign.foot, 0.45, py, 'fuel_sign');
    for (const side of [-1, 1]) { const [x, z] = place(s.price, side * sign.px, 0); p.box(x, pg - 0.3, z, sign.pw, sign.foot + 0.3, sign.pw, py, 'fuel_sign'); }
  }
  p.hold(px, pz, 2);
  p.structure([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => place(s.price, a * (sign.hx + 0.5), b)), -Infinity, pg + sign.H + 0.5);
  draw(px, pz, (out) => priceSign(pens(out, px, pg, pz, py), L0, fit.price));
  for (const f of s.fixtures) {
    const [x, z] = f.at, g = p.ground(x, z), { w, d, h } = SIZE[f.kind];
    p.box(x, g - 0.2, z, w, h + 0.2, d, f.yaw, `fuel_${f.kind}`);
    if (f.kind === 'bin') loosen(p, { x, y: g, z, yaw: f.yaw, like: 'bin', draw: (out) => fixture(pens(out, x, g, z, f.yaw), L0, 'bin') });
    p.hold(x, z, w / 2 + 0.5);
    draw(x, z, (out) => fixture(pens(out, x, g, z, f.yaw), L0, f.kind));
  }
  for (const { from, to, count, depth, skew = 0 } of fit.painted) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]), tx = (to[0] - from[0]) / len, tz = (to[1] - from[1]) / len;
    p.add((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (out) => {
      const m = out.world.g;
      m.use(L.paint, fit.line, 1, B_MARK + 1);
      for (let i = 0; i <= count; i++) {
        const at = (t: number, d: number): XZ => { const u = (len * i) / count + t + (skew * d) / depth; return [from[0] + tx * u - tz * d, from[1] + tz * u + tx * d]; };
        m.quad(at(-0.06, 0), at(0.06, 0), at(0.06, depth), at(-0.06, depth), APRON_LIFT + 0.006);
      }
    });
  }
  for (const it of p.M.F.items) if (it.inferred && Math.abs(it.x - o.cx) < 80 && Math.abs(it.z - o.cz) < 80 && inRing(s.apron, it.x, it.z)) p.take(it, 'drop');
}
const lift = ([x, z]: XZ, y: number): [number, number, number] => [x, y, z];

export function withoutDoubles(parts: Part[], list: Station[] | undefined): Part[] {
  if (!list?.length || !parts.some((q) => q.name === PART)) return parts;
  const inside = (x: number, z: number) => list.some((s) => inRing(s.apron, x, z) || inRing(s.roof, x, z) || edgeDist([s.roof], x, z) < 25);
  return parts.map((q) => (q.name === PART ? q : {
    ...q,
    plan(p: InfraPlan) {
      const nb = p.bodies.length, nl = p.lights.length, had = new Map([...p.jobs].map(([k, j]) => [k, j.length]));
      q.plan(p);
      if (!p.bodies.slice(nb).some((b) => b.kind === 'pump' && inside(b.x, b.z))) return;
      p.bodies = [...p.bodies.slice(0, nb), ...p.bodies.slice(nb).filter((b) => !((b.kind === 'pump' || b.kind === 'ice') && inside(b.x, b.z)))];
      p.lights = [...p.lights.slice(0, nl), ...p.lights.slice(nl).filter((l) => !inside(l.x, l.z))];
      for (const [k, jobs] of p.jobs) {
        const from = had.get(k) ?? 0;
        if (jobs.length > from) p.jobs.set(k, [...jobs.slice(0, from), ...jobs.slice(from).filter((j) => !inside(j.x, j.z))]);
      }
    },
  }));
}

export const part: Part = {
  name: PART,
  plan(p) { for (const s of p.M.input.fuel ?? []) { station(p, s); layWheelStops(p, s); } },
};
