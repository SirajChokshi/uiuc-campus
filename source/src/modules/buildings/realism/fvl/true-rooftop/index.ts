
import type { XZ } from '../../../../../core/data.ts';
import { inPolygon } from '../../../../../core/geo.ts';
import type { MeshBuf, Surf } from '../../../mesh.ts';
import { inMass, type Detail, type Mass, type Model } from '../../../model.ts';
import { distToRing } from '../../../poly.ts';
import type { RoofPlan } from '../../../roof.ts';
import * as roofwork from '../../roofwork.ts';
import * as G from '../../roofwork-gear.ts';
import { Frame, S, hash, rand } from '../../roofwork-kit.ts';
import type { RoofLog } from '../../roofwork-site.ts';
import { dirOf, roofFacts, type Facts, type Form, type Plant, type Sky, type Solar } from './facts.ts';
import * as T from './gear.ts';
import { layout, type Field } from './layout.ts';
import { arrayOf, type Strip } from './solar.ts';

interface Gen { m: MeshBuf; lod: number; fine: boolean; col: MeshBuf | null; model: Model; ex: { roof?: RoofLog } }
type Free = (x: number, z: number, r: number) => boolean;
type Taken = [number, number, number][];
type Item = NonNullable<Detail['elements']>[number];

const SOLAR: Surf = { c: 0x414752, s: S.solar };
const SKIP = /chimney|smokestack|spire|steeple|cupola|turret|silo|_tower/;
const isFlat = (R: RoofPlan) => R.shape === 'flat' || R.skirt === 'all';
const isLevel = (R: RoofPlan) => isFlat(R) || (R.shape === 'mansard' && R.flat.length > 0);
const deckOf = (q: Mass, R: RoofPlan) => (R.shape === 'flat' ? q.y1 : R.flatY);
const kindOf = (e: Item) => e.kind.toLowerCase();

const SIZE: Record<Form, { step: number; gap: number; r: number; box: [number, number, number] }> = {
  cond: { step: 1.35, gap: 1.5, r: 0.6, box: [0.9, 1.02, 0.9] },
  small: { step: 2.8, gap: 2.8, r: 1.1, box: [1.6, 1.1, 1.2] },
  unit: { step: 4.4, gap: 4.2, r: 1.7, box: [2.6, 1.5, 1.7] },
  fan: { step: 3, gap: 3.4, r: 0.8, box: [1.1, 1.1, 1.1] },
  vent: { step: 3.5, gap: 3.5, r: 0.5, box: [0.5, 0.9, 0.5] },
  stack: { step: 3.2, gap: 3.2, r: 1, box: [1, 3.5, 1] },
};

function match<F extends { at?: XZ }>(list: F[] | undefined, e: Item): F | undefined {
  if (!list) return undefined;
  if (Array.isArray(e.at)) {
    const hit = list.find((f) => f.at && Math.hypot(f.at[0] - e.at![0], f.at[1] - e.at![1]) < 2);
    if (hit) return hit;
  }
  return list.find((f) => !f.at);
}

function share(m: Model, facts: Facts, p: Plant, e: Item, q: Mass, n: number) {
  const all = m.detail!.flatMap((d) => (d.elements ?? []).filter((k) => kindOf(k) === 'hvac' && match(facts.plant, k) === p));
  if (p.form !== 'cond') return p.also && n < 2 ? 2 : n;
  if (p.n) {
    const total = all.reduce((t, k) => t + (k.count ?? 1), 0) || 1;
    return Math.max(1, Math.round((Math.min(p.n, 120) * (e.count ?? 1)) / total));
  }
  return Math.max(e.count ?? 0, Math.max(4, Math.min(20, Math.round(q.area / 50))));
}

export interface TrueItems {
  takes(e: Item): boolean;
  first(taken: Taken): void;
  draw(taken: Taken): void;
}

export function trueItems(c: Gen, q: Mass, d: Detail, free: Free): TrueItems | undefined {
  const facts = c.col ? undefined : roofFacts(c.model);
  if (!facts || !d.elements || (!d.elements.length && !facts.plant?.some((p) => p.wings))) return undefined;
  const R = d.roof, o = R.box, level = isLevel(R), deck = deckOf(q, R);
  const flatAt = (x: number, z: number) => {
    if (R.shape === 'flat' && R.skirt !== 'some') return true;
    if (level) return Math.abs(R.heightAt(x, z) - deck) < 0.03;
    const h = R.heightAt(x, z);
    return [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([i, j]) => Math.abs(R.heightAt(x + i, z + j) - h) < 0.02);
  };
  const where = (e: Item): XZ | undefined => (Array.isArray(e.at) && inMass(q, e.at[0], e.at[1]) ? e.at : undefined);
  const plants: { e: Item; p: Plant; n: number; at?: XZ }[] = [], arrays: { e: Item; s: Solar; at?: XZ }[] = [], skies: { e: Item; s: Sky; at?: XZ }[] = [];
  const taken = new Set<Item>();
  const moved = facts.plant?.find((p) => p.wings && !p.at);
  let list = d.elements;
  if (moved) {
    const M = c.model.masses, D = c.model.detail!, big = M.map((_, i) => i).filter((i) => isFlat(D[i].roof) && M[i].area > 150 && D[i].elements && !SKIP.test(M[i].kind));
    const top = Math.max(...big.map((i) => M[i].y1)), upper = big.filter((i) => M[i].y1 > top - 3);
    const low = M.map((_, i) => i).filter((i) => M[i].y1 < top - 6 && D[i].elements?.some((e) => kindOf(e) === 'hvac'));
    if (upper.length && low.length) {
      const total = moved.n ? Math.min(moved.n, 120) : Math.min(30, Math.round(upper.reduce((t, i) => t + M[i].area, 0) / 50));
      const area = upper.reduce((t, i) => t + M[i].area, 0), mi = M.indexOf(q);
      for (const e of list) if (kindOf(e) === 'hvac') taken.add(e);
      list = list.filter((e) => kindOf(e) !== 'hvac');
      if (upper.includes(mi)) plants.push({ e: { kind: 'hvac' }, p: moved, n: Math.max(2, Math.round((total * q.area) / area)) });
    }
  }
  for (const e of list) {
    const kind = kindOf(e), at = where(e);
    if (kind === 'hvac') {
      const p = match(facts.plant, e);
      if (!p || q.area < 20 || (!level && p.form !== 'cond' && !(at && flatAt(at[0], at[1]))) || R.shape === 'round' || R.shape === 'dome') continue;
      const n = Number.isFinite(e.count) ? Math.min(40, Math.round(e.count!)) : at ? 1 : Math.max(1, Math.min(8, Math.round(q.area / 250)));
      if (n <= 0) continue;
      plants.push({ e, p, n: share(c.model, facts, p, e, q, n), at });
    } else if (kind === 'solar') {
      const s = match(facts.solar, e);
      if (!s || (s.at && !at)) continue;
      arrays.push({ e, s, at });
    } else if (kind === 'skylight') {
      const s = match(facts.sky, e);
      if (!s || (s.form !== 'drum' && !level) || (s.at && !at)) continue;
      skies.push({ e, s, at });
    } else continue;
    taken.add(e);
  }
  if (!taken.size && !plants.length) return undefined;

  const near = c.lod === 0 && c.fine && roofwork.owns(c);
  const rng = rand(hash(o.cx, o.cz, 17));
  const body = [0xb4b2a8, 0xa7a498, 0xb9b6aa, 0x9c9e9a, 0xb0a78f, 0xc0bcb0][c.model.seed % 6];
  const lift = c.lod > 1 && R.shape === 'flat' && !R.skirt ? d.style.parapet : 0;
  const put = (x: number, y: number, z: number, ux: number, uz: number, r: number, draw: (f: Frame) => void, later = true, feeds?: [number, number]) => {
    if (near && roofwork.item(c, x, y, z, ux, uz, r, draw, later, feeds)) return;
    const f = new Frame(c.m, x, y, z, ux, uz);
    f.lite = true;
    draw(f);
  };
  const clearOf = (t: Taken, x: number, z: number, r: number) => t.every(([a, b, s]) => Math.hypot(a - x, b - z) > s + r + 0.3);

  const frame = (ux: number, uz: number) => {
    const turned = Math.abs(ux * o.ux + uz * o.uz) < 0.7;
    return {
      ux, uz, ha: turned ? o.hw : o.hl, hb: turned ? o.hl : o.hw,
      W: (a: number, b: number): XZ => [o.cx + ux * a - uz * b, o.cz + uz * a + ux * b],
      L: ([x, z]: XZ): XZ => [(x - o.cx) * ux + (z - o.cz) * uz, -(x - o.cx) * uz + (z - o.cz) * ux],
    };
  };
  const along = (axis?: string) => {
    const v = axis ? dirOf(axis) : undefined;
    return v && Math.abs(v[0] * o.ux + v[1] * o.uz) < 0.7 ? frame(-o.uz, o.ux) : frame(o.ux, o.uz);
  };

  const laid: { x: number; z: number; r: number }[] = [];
  const layArray = (s: Solar, at: XZ | undefined, t: Taken) => {
    const strips: Strip[] = arrayOf({
      R, area: q.area, deck: level ? deck : R.heightAt(...(at ?? [o.cx, o.cz])),
      open: (x, z) => free(x, z, level ? 1 : 0.4) && clearOf(t, x, z, 0.2) && laid.every((l) => Math.hypot(l.x - x, l.z - z) > l.r),
      level: flatAt,
    }, s, at);
    for (const k of strips) {
      const [a, b, e] = k.q, len = Math.hypot(b[0] - a[0], b[2] - a[2]), parts = Math.max(1, Math.ceil(len / 1.5));
      for (let i = 0; i <= parts; i++) {
        const u = i / parts, x = a[0] + (b[0] - a[0]) * u + (e[0] - b[0]) / 2, z = a[2] + (b[2] - a[2]) * u + (e[2] - b[2]) / 2;
        laid.push({ x, z, r: 0.9 }); t.push([x, z, 0.8]);
      }
      if (c.lod > 1) continue;
      c.m.paint(SOLAR).faceTo(k.q, 0, 1, 0);
      roofwork.rack(c, k.q, level ? deck : k.q[3][1] - 0.25, !k.level);
    }
  };

  const fitOf = (s: Sky, at: XZ) => {
    const F = along(s.axis), [a, b] = F.L(at);
    return [1, 0.85, 0.7, 0.55].find((k) => [-1, -0.5, 0, 0.5, 1].every((i) => [-1, 0, 1].every((j) => { const [x, z] = F.W(a + (i * s.w! * k) / 2, b + (j * s.d! * k) / 2); return free(x, z, 0.5) && flatAt(x, z); })));
  };
  for (const k of skies) if (k.s.form === 'sized' && !fitOf(k.s, k.at!)) taken.delete(k.e);

  const laySky = (s: Sky, at: XZ | undefined, t: Taken) => {
    const F = along(s.axis);
    if (s.form === 'sized') {
      const [a, b] = F.L(at!), k = fitOf(s, at!);
      if (k) {
        const ha = (s.w! * k) / 2, hb = (s.d! * k) / 2;
        for (let i = -ha + hb; i <= ha - hb + 0.01; i += hb) { const [x, z] = F.W(a + i, b); t.push([x, z, hb]); }
        if (c.lod < 2) put(at![0], deck, at![1], F.ux, F.uz, ha, (f) => T.skylight(f, ha * 2, hb * 2, !near));
      }
      return;
    }
    const tube = s.form === 'tube', r = tube ? 0.28 : 0.9, n = Math.min(60, s.n ?? 1);
    const field: Field = { ha: F.ha, hb: F.hb, fits: (a, b, k) => { const [x, z] = F.W(a, b); return free(x, z, k + 0.8) && clearOf(t, x, z, k); } };
    let spots: XZ[];
    if (s.rows && at) {
      const [a, b] = F.L(at), per = Math.ceil(n / s.rows);
      spots = [];
      for (const k of [1, 0.85, 0.7, 0.55]) {
        const step = Math.min(5, (F.ha * 1.5) / per) * k, gap = Math.max(2.6, 4 * k), got: XZ[] = [];
        for (let i = 0; i < n; i++) {
          const j = i % s.rows, u = a + (Math.floor(i / s.rows) - (per - 1) / 2 + (j % 2) * 0.5 - 0.25) * step, v = b + (j - (s.rows - 1) / 2) * gap;
          if (field.fits(u, v, r)) got.push([u, v]);
        }
        if (got.length > spots.length) spots = got;
        if (spots.length === n) break;
      }
    } else spots = layout(field, { n, step: tube ? 3.2 : 3.5, gap: tube ? 3.2 : 3.5, r, rand: rng });
    for (const [a, b] of spots) {
      const [x, z] = F.W(a, b), y = R.heightAt(x, z);
      t.push([x, z, r]);
      if (c.lod < 2 && !(tube && c.lod)) put(x, y, z, F.ux, F.uz, r, (f) => T.round(f, r, tube ? 0.2 : 0.45, level ? 0 : 0.4), near && !tube);
    }
  };

  const layPlant = (p: Plant, n: number, at: XZ | undefined, t: Taken) => {
    const F = along(p.axis), Z = SIZE[p.form], sloped = !level && !(at && flatAt(at[0], at[1]));
    const base = at && !level ? R.heightAt(at[0], at[1]) : deck;
    const busy = isFlat(R) ? undefined : roofwork.crowded(c);
    const side = p.side ? dirOf(p.side) : undefined;
    const lean = side ? -F.uz * side[0] + F.ux * side[1] : 0;
    const half = Z.box[0] / 2;
    const under = (x: number, z: number): [number, number] => {
      let lo = Infinity, hi = -Infinity;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const h = R.heightAt(x + (F.ux * i - F.uz * j) * half, z + (F.uz * i + F.ux * j) * half); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      return [lo, hi];
    };
    const pad = p.form === 'cond' ? 0.8 : 0.3;
    const field: Field = { ha: F.ha, hb: F.hb, fits: (a, b, r) => {
      const [x, z] = F.W(a, b);
      if (!free(x, z, r + pad) || !clearOf(t, x, z, r)) return false;
      if (busy?.(x, z, r)) return false;
      if (R.shape === 'flat') return true;
      if (!isFlat(R) && level) return R.flat.some((k) => inPolygon(k, x, z) && k.every((ring) => distToRing(ring, x, z) > r + 1));
      if (!sloped) return Math.abs(R.heightAt(x, z) - base) < 0.05 && flatAt(x, z);
      const [lo, hi] = under(x, z);
      return hi - lo < 0.75 && (Math.abs(lean) < 0.5 || b * lean > 0);
    } };
    let next: number | undefined;
    if (sloped && Math.abs(lean) > 0.5) {
      let top = -Infinity;
      for (let b = -F.hb; b <= F.hb; b += 0.25) { const h = R.heightAt(...F.W(0, b)); if (h > top + 0.01) { top = h; next = b; } }
      next = next! + Math.sign(lean) * (p.lay === 'cluster' ? 2.5 : 1.2);
    } else if (sloped) next = 1;
    const step = p.duct && p.form === 'unit' ? 6.5 : Z.step;
    let spots = layout(field, { n, lay: p.lay, many: p.many, each: p.each, step, gap: Z.gap, r: Z.r, at: at && (free(at[0], at[1], 0.3) || p.lay ? F.L(at) : undefined), near: next, spread: p.form === 'fan' || p.form === 'vent', rand: rng });
    if (!spots.length && !sloped) spots = layout({ ...field, fits: (a, b) => { const [x, z] = F.W(a, b); return free(x, z, Z.r * 0.6) && flatAt(x, z); } }, { n: 1, step, gap: Z.gap, r: Z.r, rand: rng });
    const lite = spots.length > 24;
    if (c.lod > 1 && p.form === 'cond' && level && !sloped) {
      const left = [...spots].sort((u, v) => u[1] - v[1] || u[0] - v[0]);
      for (let i = 0; i < left.length;) {
        let j = i;
        while (j + 1 < left.length && left[j + 1][1] === left[i][1] && left[j + 1][0] - left[j][0] < Z.step * 1.1) j++;
        const [x, z] = F.W((left[i][0] + left[j][0]) / 2, left[i][1]);
        T.block(new Frame(c.m, x, deck, z, F.ux, F.uz), left[j][0] - left[i][0] + Z.box[0], 0.8, Z.box[2], p.tint ?? 0x6e6f6b, lift);
        i = j + 1;
      }
    }
    spots.forEach(([a, b], i) => {
      const [x, z] = F.W(a, b), form = p.also && i % 2 ? p.also : p.form, [w, h, dp] = SIZE[form].box;
      t.push([x, z, SIZE[form].r]);
      let y = level ? deck : R.heightAt(x, z), sink = 0;
      if (sloped) { const [lo, hi] = under(x, z); y = hi; sink = hi - lo + 0.1; }
      const tint = p.tint ?? body;
      if (!near) {
        if (c.lod > 1 && (form === 'vent' || form === 'cond' || i >= 6)) return;
        T.block(new Frame(c.m, x, y, z, F.ux, F.uz), w, h + sink, dp, form === 'cond' ? (p.tint ?? 0x8e8f8a) : form === 'unit' || form === 'small' ? tint : 0xa9adb0, lift - sink);
        return;
      }
      const later = !lite || i % 3 === 0, feeds: [number, number] | undefined = i === 0 ? [w, dp] : undefined;
      switch (form) {
        case 'cond': put(x, y, z, F.ux, F.uz, 1, (f) => T.condenser(f, w, tint, sink, lite), later, feeds); break;
        case 'small': case 'unit':
          if (p.duct) roofwork.unit(c, x, y, z, w, h, dp, F.ux, F.uz, true);
          else put(x, y, z, F.ux, F.uz, w / 2, (f) => G.rtu(f, w, h, dp, d.style.deck, 0, 0.3, tint), later, [w, dp]);
          break;
        case 'fan': put(x, y, z, F.ux, F.uz, 1, (f) => G.mushroom(f, 0.55), later, feeds); break;
        case 'vent': put(x, y, z, F.ux, F.uz, 0.6, (f) => T.vent(f, 0), later, feeds); break;
        case 'stack': put(x, y, z, 1, 0, 2, (f) => G.exhaust(f, 0.45, 3.5, 0.2), later, feeds); break;
      }
    });
    if (p.duct && p.form !== 'unit' && p.form !== 'small' && !sloped && c.lod < 2 && spots.length > 1) {
      const lines = new Map<number, number[]>();
      for (const [a, b] of spots) { const k = Math.round(b * 2) / 2; lines.set(k, [...(lines.get(k) ?? []), a]); }
      let made = 0;
      for (const [b, l] of [...lines].sort((u, v) => v[1].length - u[1].length)) {
        if (made >= 4 || (l.length < 2 && made)) break;
        const a0 = Math.min(...l) - 0.5, a1 = Math.max(a0 + 4, Math.max(...l) + 0.5), v = b + Z.r + 0.6;
        let ok = true;
        for (let a = a0; a <= a1 && ok; a += 1) { const [x, z] = F.W(a, v); ok = free(x, z, 0.8) && clearOf(t, x, z, 0.2) && (R.shape === 'flat' || flatAt(x, z)); }
        if (!ok) continue;
        for (let a = a0; a <= a1; a += 1) { const [x, z] = F.W(a, v); t.push([x, z, 0.4]); }
        const [x, z] = F.W(a0, v);
        put(x, base, z, F.ux, F.uz, 1, (f) => T.duct(f, a1 - a0), false);
        made++;
      }
    }
  };

  return {
    takes: (e) => taken.has(e),
    first: (t) => { for (const k of skies) if (k.s.form === 'sized') laySky(k.s, k.at, t); },
    draw: (t) => {
      for (const k of arrays) layArray(k.s, k.at, t);
      for (const k of skies) if (k.s.form !== 'sized') laySky(k.s, k.at, t);
      for (const k of plants) layPlant(k.p, k.n, k.at, t);
    },
  };
}
