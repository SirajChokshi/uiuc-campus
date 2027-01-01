import type { Area, Prop, XZ } from '../../../../../core/data.ts';
import { inPolygon, yawForward, yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../../landmarks.ts';
import type { PlaceAsk, Spot } from '../api.ts';

export interface Find { thing: XZ; gap: number; where: string; tag: string; toward?: XZ; exact?: boolean }

const GRIM = /memorial|memory|remembrance|tribute|legacy|veteran|fallen|war\b|peace garden|cemetery|grave|church|chapel|hillel|newman|ministry|foundation|cultural|health|clinic|hospital|police|morrow plots|alma mater|pioneers|lincoln statue|firefighter|child/i;
export const fitting = (name?: string) => !name || !(GRIM.test(name) || SOLEMN.test(name) || UNSUITABLE.test(name));

export const shortName = (n: string) => n.replace('Campus Recreation Center East', 'CRCE').replace('Agricultural Engineering Sciences', 'Ag Engineering')
  .replace('National Soybean Research Center', 'Soybean Center').replace('Edward R. Madigan Laboratory', 'Madigan Lab').replace('Doris Kelley Christopher Hall', 'Christopher Hall')
  .replace('Natural Resources Building', 'Natural Resources').replace('Business Instructional Facility', 'the Business building').replace('Siebel Center for Design', 'the Design Center').replace('Henry Administration Building', 'Henry Admin')
  .replace(/(Hall|Center|Laboratory|Library) Building$/, '$1').replace(/ Laboratory$/, ' Lab').replace(/^The /, 'the ');
const named = (n: string | undefined, plain: string) => { const s = n && shortName(n); return s && s.length <= 26 ? s : plain; };

const reach = (ask: PlaceAsk) => ask.far + 4;

export function things(ask: PlaceAsk, kind: RegExp, gap: number, say: (p: Prop) => [string, string] | null): Find[] {
  const out: Find[] = [];
  for (const p of ask.ground.props(ask.from, reach(ask), kind)) {
    if (dist(p.at, ask.from) < ask.near - gap - 2 || !fitting(p.name) || p.tags?.memorial || p.tags?.historic) continue;
    const w = say(p);
    if (w) out.push({ thing: p.at, gap: Math.max(gap, (p.radius ?? 0) + 1.6), where: w[0], tag: w[1] });
  }
  return out;
}

export const artworks = (ask: PlaceAsk) => things(ask, /^(statue|installation|fountain|mural)$/, 3.4, (p) =>
  p.kind === 'fountain' ? [`by ${named(p.name, 'the fountain')}`, 'fountain'] : p.kind === 'mural' ? ['by the mural', 'art'] : [`beside ${named(p.name, 'the sculpture')}`, 'art']);

export function busStops(ask: PlaceAsk): Find[] {
  return (ask.ground.sites.data.transit?.stops ?? []).filter((s) => s?.at && dist(s.at, ask.from) <= reach(ask) && dist(s.at, ask.from) >= ask.near - 6)
    .map((s) => ({ thing: s.at, gap: 3, where: 'at the bus stop', tag: 'bus' }));
}

export function doors(ask: PlaceAsk, only: RegExp = /./, tag = 'door'): Find[] {
  const S = ask.ground.sites, out: Find[] = [];
  for (const b of S.geo.buildingsNear(ask.from[0], ask.from[1], reach(ask))) {
    if (!b.name || !only.test(b.name) || !fitting(b.name) || /relig|garage|parking|greenhouse|utility|shed|house|residential/.test(b.kind ?? '')) continue;
    const front = S.building(b, 5, ask.from);
    if (front && dist(front.at, ask.from) <= reach(ask)) out.push({ thing: front.at, gap: 2, where: `outside ${named(b.name, 'the main doors')}`, tag });
    for (const e of S.entrances(b)) {
      const d = dist(e.at, ask.from);
      if (d > reach(ask) + 3 || d < ask.near - 8) continue;
      const [fx, fz] = yawForward(e.yaw ?? 0), out5: XZ = [e.at[0] + fx * 5, e.at[1] + fz * 5];
      out.push({ thing: e.at, gap: 4.5, toward: out5, where: `outside ${named(b.name, 'the main doors')}`, tag });
    }
  }
  return out.sort((a, b) => dist(a.thing, ask.from) - dist(b.thing, ask.from));
}

export function landmarks(ask: PlaceAsk, grounds: boolean): Find[] {
  return ask.ground.landmarks(ask.from, reach(ask)).filter((l) => !!l.grounds === grounds && fitting(l.name))
    .map((l) => ({ thing: l.at, gap: 3, where: `by ${named(l.name, grounds ? 'the green' : 'the landmark')}`, tag: grounds ? 'lawn' : 'door' }));
}

export function hedges(ask: PlaceAsk): Find[] {
  const out: Find[] = [];
  for (const p of ask.ground.sites.data.props ?? []) {
    if (p?.kind !== 'hedge' || !p.points || dist(p.at, ask.from) > 200) continue;
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1], b = p.points[i], m: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (dist(m, ask.from) <= reach(ask)) out.push({ thing: m, gap: 2.6, where: 'by the hedge', tag: 'hedge' });
    }
  }
  return out;
}

export function grounds(ask: PlaceAsk, kinds: string[], say: (a: Area) => [string, string]): Find[] {
  const list = ask.ground.areas(ask.from, ask.far, kinds).filter((q) => fitting(q.area.name));
  if (!list.length) return [];
  const out: Find[] = [], turn = ask.rng() * Math.PI * 2;
  for (let i = 0; i < 36; i++) {
    const a = turn + i * 2.4, r = ask.near + 3 + (ask.far - ask.near - 6) * ((i * 0.618) % 1);
    const p: XZ = [ask.from[0] + Math.cos(a) * r, ask.from[1] + Math.sin(a) * r];
    const hit = list.find((q) => inPolygon(q.area.polygon, p[0], p[1]));
    if (!hit || !kinds.includes(ask.ground.areaAt(p))) continue;
    const [where, tag] = say(hit.area);
    out.push({ thing: p, gap: 0, where, tag, exact: true });
  }
  return out.sort((a, b) => Number(/the (lawn|garden|trees)$/.test(a.where)) - Number(/the (lawn|garden|trees)$/.test(b.where)));
}
export const green = (prep: string, plain: string, tag: string) => (a: Area): [string, string] => [`${prep} ${named(a.name && /^(Main|South) Quad$/.test(a.name) ? `the ${a.name}` : a.name, plain)}`, tag];

function spotAt(ask: PlaceAsk, f: Find): Spot | null {
  const yaw = (at: XZ) => (f.exact ? yawFromDir(at[0] - ask.from[0], at[1] - ask.from[1]) : yawFromDir(f.thing[0] - at[0], f.thing[1] - at[1]) + Math.PI / 2);
  if (f.exact) return ask.ok(f.thing) ? { at: f.thing, yaw: yaw(f.thing), where: f.where, anchor: f.thing, tag: f.tag } : null;
  const toward = f.toward ?? ask.from, a0 = Math.atan2(toward[1] - f.thing[1], toward[0] - f.thing[0]);
  for (const [turn, more] of [[0, 0], [1.2, 0.5], [-1.2, 0.5], [0, 2.5], ...(f.toward ? [[0.7, 6]] : [])]) {
    const to: XZ = [f.thing[0] + Math.cos(a0 + turn) * 10, f.thing[1] + Math.sin(a0 + turn) * 10];
    const at = ask.ground.beside(f.thing, to, f.gap + more);
    if (!at || !ask.ok(at)) continue;
    const S = ask.ground.sites;
    const level = Math.abs(S.geo.height(at[0], at[1]) - S.geo.height(f.thing[0], f.thing[1])) < 1;
    if (f.toward || f.tag === 'hedge' || (level && S.clearLine(f.thing, at) && !S.fenced(f.thing, at))) return { at, yaw: yaw(at), where: f.where, anchor: f.thing, tag: f.tag };
  }
  return null;
}

export function settle(ask: PlaceAsk, tiers: (() => Find[])[], spare: [string, string], anywhere = false): Spot | null {
  for (const tier of tiers) {
    const list = tier().slice(0, 10), k = Math.floor(ask.rng() * Math.min(3, list.length));
    for (let i = 0; i < list.length; i++) {
      const s = spotAt(ask, list[(i + k) % list.length]);
      if (s) return s;
    }
  }
  if (!ask.forced && !anywhere) return null;
  const [where, tag] = spare, u = ask.usual();
  if (u) return { ...u, where, tag };
  if (!ask.forced) return null;
  const mid = (ask.near + ask.far) / 2;
  for (let i = 0; i < 48; i++) {
    const a = i * 2.4, r = ask.near + 1 + (ask.far - ask.near - 2) * ((i * 0.618) % 1), at: XZ = [ask.from[0] + Math.cos(a) * r, ask.from[1] + Math.sin(a) * r];
    if (ask.ok(at)) return { at, yaw: 0, where, tag };
  }
  return { at: ask.ground.sites.nearby(ask.from, mid - 4, mid + 4), yaw: 0, where, tag };
}
