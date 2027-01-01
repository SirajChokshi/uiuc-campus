import type { Kit, SignSpot } from '../build.ts';
import type { Shop } from '../fittings.ts';
import type { MeshBuf } from '../mesh.ts';
import type { City, Detail, Ids, Mass, Model } from '../model.ts';
import { dropSiteLights, lightCaster } from '../realism/mf-site-lights.ts';
import { cloneStyle, within, type Style } from '../style.ts';
import type { MassSite, Site } from './_api.ts';
import { closeIn, noteDrawn } from './_close.ts';
import { noteLaid } from '../fixes/laid-runs.ts';
import { answerOwned } from './_owned.ts';
import { Pace, runDraw, startDraw, type Steps } from './_steps.ts';
import { answerPosters } from './_posters.ts';

export interface Bound { key: string; site: Site; groundY: (x: number, z: number) => number; failed: boolean;   was: WeakMap<Style, Style> }

type Found = Record<string, { default?: Site }>;
type NodeLike = { getBuiltinModule?(name: string): unknown };

function fromDisk(dir: string): Found {
  const proc = (globalThis as { process?: NodeLike }).process;
  if (!proc?.getBuiltinModule) return {};
  const fs = proc.getBuiltinModule('node:fs') as { readdirSync(d: URL): string[] };
  const load = (proc.getBuiltinModule('node:module') as { createRequire(u: string): (f: string) => Found[string] }).createRequire(dir);
  const out: Found = {};
  for (const f of fs.readdirSync(new URL('.', dir)).sort()) {
    if (!f.endsWith('.ts') || f.endsWith('.d.ts') || f.startsWith('_')) continue;
    try { out[f] = load(`./${f}`); } catch (err) { console.warn(`buildings: site ${f} did not load`, err); }
  }
  return out;
}

function fromBundle(): Found | undefined {
  try { return import.meta.glob<Found[string]>(['./*.ts', '!./_*.ts'], { eager: true }); } catch { return undefined; }
}

const sites = new Map<string, Bound>();
let loaded = false;
const bind = (key: string, site: Site): Bound => ({ key, site, groundY: () => 0, failed: false, was: new WeakMap() });

function take(found: Found) {
  for (const [file, mod] of Object.entries(found)) {
    const key = file.slice(file.lastIndexOf('/') + 1, -3), site = mod?.default;
    if (!site || typeof site.id !== 'string' || !site.id) { console.warn(`buildings: site ${key} has no default export with an id`); continue; }
    const had = sites.get(site.id);
    if (had) { console.warn(`buildings: site ${key} repeats ${site.id}, already taken by ${had.key}`); continue; }
    sites.set(site.id, bind(key, site));
  }
}

function all(): Map<string, Bound> {
  if (!loaded) { loaded = true; take(fromBundle() ?? fromDisk(import.meta.url)); }
  return sites;
}

export const hasSite = (id: string) => all().has(id);

export function loadSites(dir: string) { all(); take(fromDisk(dir)); }
export function setSite(id: string, site?: Omit<Site, 'id'>) { if (site) all().set(id, bind(id, { ...site, id })); else all().delete(id); }

answerOwned((id) => {
  const b = (loaded ? sites : all()).get(id);
  return b !== undefined && !b.failed && !b.site.keepCorrections;
});
answerPosters((id) => { const b = all().get(id); return !!b && !b.failed && b.site.noPosters === true; });

export function siteOf(city: City, model: Model): Bound | undefined {
  const b = (loaded ? sites : all()).get(model.id);
  if (!b || b.failed) return undefined;
  b.groundY = (x, z) => city.groundY(x, z);
  return b;
}

function fail(b: Bound, step: string, err: unknown) {
  b.failed = true;
  console.warn(`buildings: site ${b.key} failed in ${step} and is off`, err);
}

function register(city: City, model: Model, mass: Mass, ids: Map<Style, Ids>, st: Style): Ids {
  if (mass.grounded) for (const w of [st.win, st.ground?.win, st.top?.win]) if (w) w.base = model.base;
  const r: Ids = [city.addStyle(st.win), st.ground ? city.addStyle(st.ground.win) : 0, st.top ? city.addStyle(st.top.win) : 0];
  ids.set(st, r);
  return r;
}

function reset(st: Style, to: Style) {
  for (const k of Object.keys(st)) delete (st as unknown as Record<string, unknown>)[k];
  Object.assign(st, to);
}

export function restyleSite(city: City, model: Model, index: number, ids: Map<Style, Ids>, st: Style, side?: string, sides?: { st?: Style; twin?: string }[]) {
  const b = model.site!;
  if (!b.site.style || b.failed || b.was.has(st)) return;
  const mass = model.masses[index], before = ids.get(st)!;
  const twin = sides?.find((s) => s.st === st)?.twin, first = (twin && sides!.find((s) => s.st && s.twin === twin && b.was.has(s.st))?.st) || st;
  const was = cloneStyle(b.was.get(first) ?? st);
  b.was.set(st, was);
  if (first !== st) reset(st, cloneStyle(was));
  try {
    b.site.style(st, { model, mass, index, side });
    register(city, model, mass, ids, st);
  } catch (err) {
    reset(st, was); ids.set(st, before);
    fail(b, 'style', err);
  }
}

export function arrangeSite(city: City, model: Model): boolean {
  const b = model.site!;
  if (b.failed) return false;
  if (!b.site.arrange) return true;
  noteLaid(model);
  try {
    within(model.id, () => b.site.arrange!(city, model, (d, st) => {
      const r = register(city, model, model.masses[model.detail!.indexOf(d)] ?? model.masses[0], d.ids, st);
      if (st === d.style) d.winId = r[0];
      return r;
    }));
    return true;
  } catch (err) { fail(b, 'arrange', err); return false; }
}

function context(b: Bound, k: Shop, m: MeshBuf, close: boolean, model: Model, index: number, kit: Kit, signs: SignSpot[]): MassSite {
  const mass = model.masses[index], detail = model.detail![index];
  return {
    ...k, m, close, kit, signs, model, mass, detail, index, groundY: b.groundY,
    castLight: lightCaster(signs, b, model, !k.col && k.lod === 0),
    doors: model.doors!.filter((o) => o.mass === index),
    top: mass.y1 + (detail.roof.shape === 'flat' ? detail.style.parapet : 0),
  };
}

const sizes = new WeakMap<object, number[]>();
function sized(model: Model) { let l = sizes.get(model.detail!); if (!l) sizes.set(model.detail!, (l = [])); return l; }

export function emitSite(k: Shop, model: Model, index: number, kit: Kit, signs: SignSpot[]): boolean {
  const b = model.site!, f = k.col ? b.site.collide : b.site.draw;
  if (!f || b.failed) return false;
  const close = !k.col && closeIn(model, k.lod, k.fine, kit, k.m.facade);
  const m: MeshBuf = k.col ?? k.m, nv = m.nv, ni = m.ni, ns = signs.length;
  m.cuts = null;
  try {
    within(model.id, () => runDraw(b.site, f, context(b, k, m, close, model, index, kit, signs)));
  } catch (err) {
    m.nv = nv; m.ni = ni; signs.length = ns;
    dropSiteLights(signs);
    fail(b, k.col ? 'collide' : 'draw', err);
  }
  m.cuts = null;
  if (!k.col && k.lod === 0) { sized(model)[index] = m.nv - nv; noteDrawn(model, index, close, (m.ni - ni) / 3); }
  return true;
}

export function* emitSiteSteps(k: Shop, model: Model, index: number, kit: Kit, signs: SignSpot[], slice: number, pause: number): Generator<void, boolean> {
  if (slice === Infinity) return emitSite(k, model, index, kit, signs);
  const b = model.site!, f = b.site.draw;
  if (!f || b.failed) return false;
  const m = k.m, known = sized(model);
  if ((known[index] ?? 0) > slice / 2 && m.nv > pause - slice) { yield; if (b.failed) return false; }
  const close = closeIn(model, k.lod, k.fine, kit, m.facade), nv = m.nv, ni = m.ni, ns = signs.length;
  m.cuts = null;
  try {
    const steps: Steps | undefined = within(model.id, () => startDraw(b.site, f, context(b, k, m, close, model, index, kit, signs)));
    if (steps) {
      const pace = new Pace(m, slice);
      while (!within(model.id, () => steps.next().done)) if (pace.due()) { yield; pace.resume(); }
    }
  } catch (err) {
    m.nv = nv; m.ni = ni; signs.length = ns;
    dropSiteLights(signs);
    fail(b, 'draw', err);
  }
  m.cuts = null;
  if (k.lod === 0) { known[index] = m.nv - nv; noteDrawn(model, index, close, (m.ni - ni) / 3); }
  return true;
}
