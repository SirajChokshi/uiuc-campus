import type { WorldData, XZ } from '../../core/data.ts';
import { Geo, yawFromDir } from '../../core/geo.ts';
import { buildModel, showsZone, treatment, type Extras } from './build.ts';
import { deckName, gapOf } from './fixes/city-decks.ts';
import { MeshBuf, SURF, at, type Surf } from './mesh.ts';
import { City, compassOf, forced, layout, type Door, type Run } from './model.ts';
import type { Lights, Shade } from './place.ts';
import type { Edge } from './poly.ts';
import { servedDoors } from './storefronts/served-doors.ts';
import { MODE, TRIM, dedicatedName, hex, type Style, type Win } from './style.ts';


const SURFACE: Record<number, string> = Object.fromEntries(Object.entries(SURF).map(([k, v]) => [v, k]));
const MODES = Object.fromEntries(Object.entries(MODE).map(([k, v]) => [v, k === 'store' ? 'storefront' : k]));
const r2 = (v: number) => Math.round(v * 100) / 100;
const xz = (p: XZ | number[]): [number, number] => [r2(p[0]), r2(p[p.length - 1])];
const surf = (s: Surf, glass?: number) => (glass !== undefined ? { surface: 'glass', color: hex(glass) } : { surface: SURFACE[s.s] ?? dedicatedName(s.s), color: hex(s.c) });

export function cityOf(data: Pick<WorldData, 'buildings' | 'terrain'> & Partial<WorldData>) {
  return new City(data.buildings, data.businesses ?? [], new Geo({ roads: [], ...data } as WorldData));
}

function windows(w: Win, pattern: string, bay: number) {
  if (w.mode === MODE.none) return { style: 'none' as string };
  const cont = w.mode === MODE.ribbon || w.mode === MODE.curtain, light = w.group > 1 ? w.w / w.group - 2 * gapOf(w) : w.w;
  return {
    style: pattern, shape: MODES[w.mode], groupSize: w.group,
    width: r2(light), groupWidth: r2(w.w), height: r2(w.h), sillHeight: r2(w.sill), bayWidth: r2(bay),
    glazing: Math.round(((cont ? 1 : (light * w.group) / bay) * w.h * 1000) / w.floorH) / 1000,
    muntins: [w.cols, w.rows],
    surround: Object.entries(TRIM).filter(([k, b]) => k !== 'rail' && w.trimBits & b).map(([k]) => (k === 'surround' ? 'casing' : k)),
    frameColor: hex(w.frame), glassColor: hex(w.glass), spandrelColor: w.trimBits & TRIM.spandrel ? hex(w.accent) : undefined,
    deck: deckName(w), recessDepth: w.deep ? r2(w.recess) : undefined, recessSplay: w.splay && r2(w.splay), slabBand: w.slab && { thickness: r2(w.slab.t), depth: r2(w.slab.out), ...surf(w.slab.surf) },
  };
}

function zone(name: string, bottom: number, h: number, s: Surf, glass: number | undefined, w: Win, pattern: string, bay: number) {
  return { zone: name, bottom: r2(bottom), height: r2(h), floors: Math.max(1, Math.round(h / w.floorH)), floorHeight: r2(w.floorH), ...surf(s, glass), windows: windows(w, pattern, bay) };
}

function facade(st: Style) {
  const g = st.ground, t = st.top, mid = st.floors * st.floorH, zones = [];
  if (g) zones.push({ ...zone('ground', 0, g.h, g.wall, g.glass, g.win, g.pattern, g.bay), streetSidesOnly: g.frontOnly });
  if (st.floors > 0) zones.push({ ...zone('main', g?.h ?? 0, mid, st.wall, st.glass, st.win, st.pattern, st.bay), ...(st.spans ? { floors: st.floors * st.spans, floorHeight: r2(st.floorH / st.spans) } : {}), streetSidesOnly: false });
  if (t) zones.push({ ...zone('top', (g?.h ?? 0) + mid, t.h, t.wall, t.glass, t.win, t.pattern, t.bay), streetSidesOnly: false });
  const shown = zones.find((z) => z.zone === 'main') ?? zones[0];
  return {
    archetype: st.arch, recorded: st.exact,
    surface: shown?.surface, color: shown?.color, trim: surf(st.trim),
    accent: st.second ? { ...surf(st.second.wall), share: st.second.share } : undefined,
    windows: shown?.windows, zones,
    levels: zones.reduce((n, z) => n + z.floors, 0),
    features: [...st.feat].filter((k) => !k.startsWith('no_')).map((k) => ({ timber: 'half_timber', ac: 'window_ac', stacks: 'exhaust_stacks', surround: 'stone_surround' })[k] ?? k).sort(),
    cornice: st.cornice, belt: st.bands, awningColor: st.feat.has('awnings') ? hex(st.awning) : undefined, plinth: st.plinthH > 0.15 && (st.win.mode !== MODE.curtain || st.baseCourse) ? { ...surf(st.plinth), height: r2(st.plinthH) } : undefined,
  };
}

const TREATMENT: Record<Style['door'], string> = { portico: 'portico', arch: 'archway', canopy: 'canopy', porch: 'porch', stoop: 'stoop', store: 'flush', flush: 'flush', garage: 'flush', surround: 'flush', recess: 'recessed', vestibule: 'vestibule', awning: 'awning' };
const treatmentOf = (o: Door) => (o.kind === 'vestibule' && o.src.treatment === 'revolving' ? 'revolving' : o.kind === 'store' && /recess/.test(o.src.treatment ?? '') ? 'recessed' : TREATMENT[o.kind]);

export function inspect(city: City, id: string) {
  const m = city.models.get(id);
  if (!m) return null;
  city.detail(m);

  const run = (e: Edge, s0: number, s1: number) => ({ from: xz(at(e, s0, 0)), to: xz(at(e, s1, 0)), side: compassOf(e.nx, e.nz), width: r2(s1 - s0) });
  const up = (y: number) => r2(y - m.base);
  const lights = (l: Lights | undefined) => l && { count: l.n, bottom: up(l.y + l.win.sill), windows: windows(l.win, l.pat, l.bw) };
  const shade = (e: Edge, s: Shade) => ({ kind: s.kind, ...run(e, s.s0, s.s1), height: up(s.y), depth: r2(s.depth), fascia: r2(s.fascia), ...surf(s.surf), curved: s.curved || undefined, posts: s.posts.map((p) => xz(at(e, p, 0, s.depth))) });

  const masses = m.masses.map((q, i) => {
    const d = m.detail![i], R = d.roof, styles = [...d.ids.keys()];
    const facades = styles.map(facade);
    return {
      part: q.part, kind: q.kind, polygon: q.poly.map((r) => r.map(xz)), area: r2(q.area),
      minHeight: r2(q.y0 - m.base), height: r2(q.y1 - m.base),
      roof: { shape: R.shape, variant: R.variant, height: r2(R.top - R.eave), yaw: r2(yawFromDir(R.box.ux, R.box.uz)), ...surf(R.shape === 'flat' ? d.style.deck : d.style.roof), parapet: d.style.parapet, overhang: R.eaves.length ? d.style.overhang : 0, elements: d.elements, skirt: R.skirt, deck: R.decked && R.flat.length ? { ...surf(d.style.deck), height: up(R.flatY) } : undefined },
      facades,
      walls: d.walls.flatMap((w) => w.runs.filter((r: Run) => r.hide < q.y1 - 0.5).map((r) => {
        const st = w.style, main = st.floors > 0, win = main ? st.win : st.ground?.win ?? st.win;
        const on = win.mode !== MODE.none && (main ? treatment(m, w, r, w.taken.length > 0) !== 'blank' : showsZone(m, w, r, w.taken.length > 0));
        const [bays, bw] = on ? layout(r.s0, r.s1, main ? st.bay : st.ground!.bay, main ? st.margin : 0.1, win, main ? forced(w, r) : forced(w, r, st.ground)) : [0, 0];
        return { from: xz(at(w.e, r.s0, 0)), to: xz(at(w.e, r.s1, 0)), side: compassOf(w.e.nx, w.e.nz), yaw: r2(yawFromDir(w.e.nx, w.e.nz)), source: w.side, front: w.front, courtyard: w.ring > 0, facade: styles.indexOf(st), exposedFrom: r2(Math.max(0, r.hide - q.y0)), bays, bayWidth: r2(bw) };
      })),
      panels: d.walls.flatMap((w) => (w.fit?.panels ?? []).map((p) => ({ source: p.index, ...run(w.e, p.s0, p.s1), bottom: up(Math.max(q.y0, p.y0)), top: up(p.y1), depth: r2(p.depth), ...surf(p.wall, p.glass), keepsWindows: !p.win && !p.blank, bays: p.n, storeys: p.rows, windows: p.win ? windows(p.win, p.pattern, p.bw) : undefined }))),
      balconies: d.walls.flatMap((w) => (w.fit?.balconies ?? []).map((b) => ({ kind: b.access?.kind ?? b.kind, ...run(w.e, b.s0, b.s1), bottom: up(b.y), height: r2(b.h), depth: r2(b.depth), rail: b.rail, arch: b.arch, curved: b.curved || undefined, ...surf(b.surf) }))),
      gables: [...(d.gables ?? []), ...d.walls.flatMap((w) => (w.fit?.crests ?? []).flatMap((g) => g.gable ?? []))].map((g) => ({ ...run(g.end.e, g.end.s0, g.end.s1), bottom: up(g.end.base), top: up(g.end.top), ...(g.surf ? surf(g.surf) : {}), halfTimber: g.timber !== undefined, lights: lights(g.lights) })),
      dormers: d.walls.flatMap((w) => (w.fit?.dormers ?? []).map((o) => ({ kind: o.kind, ...run(w.e, o.s0, o.s1), setback: r2(o.inset), bottom: up(o.y), height: r2(o.head - o.y), ...surf(o.surf), lights: lights(o.lights) }))),
      bayWindows: d.walls.flatMap((w) => (w.fit?.bows ?? []).map((o) => ({ kind: o.kind, ...run(w.e, o.s0, o.s1), bottom: up(o.y0), top: up(o.y1), depth: r2(o.depth), faces: o.faces.length, storeys: o.rows, ...surf(o.surf) }))),
      bands: d.walls.flatMap((w) => (w.fit?.bands ?? []).map((o) => ({ ...run(w.e, o.s0, o.s1), bottom: up(o.y0), top: up(o.y1), depth: r2(o.depth), ...surf(o.surf) }))),
      canopies: d.walls.flatMap((w) => (w.fit?.shades ?? []).map((s) => shade(w.e, s))),
      parapets: d.walls.flatMap((w) => (w.fit?.crests ?? []).map((g) => ({ kind: g.kind, ...run(w.e, g.s0, g.s1), bottom: up(g.y), rise: r2(g.rise), ...surf(g.surf) }))),
      openings: (d.hollows ?? []).map((h) => ({ kind: h.kind, road: h.road, height: up(h.top), area: r2(h.roof.reduce((t, r) => t + Math.abs(r.reduce((a, p, k) => { const n = r[(k + 1) % r.length]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2, 0)), posts: h.posts.map(xz) })),
      portals: d.walls.flatMap((w) => (w.fit?.portals ?? []).filter((p) => w.runs.some((r) => r.s1 > p.s0 && r.s0 < p.s1 && r.hide < p.top - 1)).map((p) => ({ ...run(w.e, p.s0, p.s1), height: up(p.top), arch: p.arch }))),
    };
  });
  const entrances = m.doors!.map((o) => ({
    source: (m.b.entrances ?? []).indexOf(o.src), at: xz(at(o.wall.e, o.s, 0)), yaw: r2(yawFromDir(o.wall.e.nx, o.wall.e.nz)), main: o.main, mass: o.mass,
    treatment: treatmentOf(o), drawn: o.kind, door: o.leaf, doorColor: hex(o.color), width: r2(o.w),
    height: r2(o.h + (o.kind === 'arch' ? o.w / 2 : 0)), rise: r2(o.rise), steps: o.rise < 0.08 ? 0 : Math.ceil(o.rise / 0.17), ramp: o.ramp, canopy: o.shade && shade(o.wall.e, o.shade),
  }));
  const shopEntrances = servedDoors(m.detail).filter((o) => !m.doors!.some((d) => d.src === o.src)).map((o) => ({ source: (m.b.entrances ?? []).indexOf(o.src), at: xz(o.at), yaw: r2(o.yaw), main: o.main, mass: o.mass }));
  const columns = m.columns!.map((k) => ({ kind: k.kind, order: k.order, count: k.at.length, spacing: k.at.length > 1 ? r2(k.at[1] - k.at[0]) : 0, height: r2(k.h), diameter: r2(k.r * 2), yaw: r2(yawFromDir(k.wall.e.nx, k.wall.e.nz)), ...surf(k.surf), pediment: k.pediment, curved: k.arc || k.path ? true : undefined, under: k.under, at: k.at.map((s, i) => (k.path ? xz(at(k.path.feet[i], 0, 0)) : xz(at(k.wall.e, s, 0, k.arc?.out[i] ?? k.out)))) }));
  const ex: Extras = { signs: [], lamps: [] }, mesh = new MeshBuf();
  buildModel(m, mesh, 0, { id: () => 1 }, ex, true, () => true);
  const signs = ex.signs.map((s) => ({ text: s.text, lines: s.lines, at: xz(s.p), mountHeight: r2(s.p[1] - s.h / 2 - m.base), yaw: r2(yawFromDir(s.nx, s.nz)), width: r2(s.w), height: r2(s.h), color: hex(s.fg), background: hex(s.bg), lit: s.lit, font: s.font ?? (s.serif ? 'serif' : 'sans') }));
  return JSON.parse(JSON.stringify({ id, name: m.b.name, kind: m.b.kind, archetype: m.arch, baseY: m.base, height: r2(m.height), front: r2(yawFromDir(m.front![0], m.front![1])), masses, entrances, ...(shopEntrances.length ? { shopEntrances } : {}), columns, signs, triangles: mesh.ni / 3 })) as {
    id: string; name?: string; kind: string; archetype: string; baseY: number; height: number; front: number; masses: typeof masses; entrances: typeof entrances; shopEntrances?: typeof shopEntrances; columns: typeof columns; signs: typeof signs; triangles: number;
  };
}
