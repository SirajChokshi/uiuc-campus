import { afterHold, beforeHold, keepsRoot } from './hillclimb/walkin-street-hooks.ts';
import { thinningHeld } from './hillclimb/walkin-street.ts';


type Root = { name: string };

export interface StreetLife {
  tick(dt: number, calm: boolean): void;
  pace(name: string, dt: number, late: boolean): number;
  draw(run: () => void): void;
  watch(all: readonly object[]): void;
  walks(a: object): number;
  shows(a: object): boolean;
  bodies(a: object): boolean;
  draws(v: object): boolean;
  readonly coarse: boolean;
  stop(): void;
}

export const outlook = {
  thin: false,
  parked: false,
  still: false,
  life: null as StreetLife | null,
  follow: new Set<() => void>(),
};
let waited = 0;
let redraw: (() => void) | null = null;

export function thinOutdoors(on: boolean, parked = on && outlook.parked) {
  parked &&= on;
  if (thinningHeld(on, parked)) return;
  if (on === outlook.thin && parked === outlook.parked) return;
  const flip = on !== outlook.thin;
  outlook.thin = on; outlook.parked = parked;
  if (!on) { outlook.still = false; waited = 0; outlook.life?.stop(); outlook.life = null; }
  if (!flip) { redraw?.(); return; }
  for (const f of outlook.follow) f();
}

export const KEEP = 0, DROP = 2;
export type Share = typeof KEEP | typeof DROP;

const DROPPED = /^(vehicles|streetlife)([.:]|$)/;
const known = new WeakMap<Root, { name: string; share: Share }>();

export function shareOf(o: Root): Share {
  let k = known.get(o);
  if (!k || k.name !== o.name) {
    const n = o.name;
    const share: Share = DROPPED.test(n) ? DROP : KEEP;
    known.set(o, (k = { name: n, share }));
  }
  if (o.name === 'vehicles') return outlook.parked || outlook.life ? KEEP : DROP;
  return k.share;
}

interface Car { driver: string; owner: string; kinematic?: boolean; speed: number }
interface Street {
  player?: { vehicle?: unknown };
  police?: { level: number };
  transit?: { riding?: unknown };
  vehicles?: { all: readonly Car[] };
  activities?: { active?: unknown };
}
const GRACE = 1;

export function holdTraffic(S: Street, dt: number) {
  let still = outlook.thin && !outlook.parked && ((waited += dt) > GRACE || !!outlook.life) && !S.player?.vehicle && !S.police?.level && !S.transit?.riding && !S.activities?.active;
  if (still) for (const v of S.vehicles?.all ?? []) {
    if (v.driver === 'none' ? Math.abs(v.speed) > 0.5 : v.driver === 'player' || !v.kinematic || v.owner !== 'vehicles' && v.owner !== 'traffic' && v.owner !== 'transit' && v.owner !== 'police') { still = false; break; }
  }
  outlook.life?.tick(dt, still);
  outlook.still = still && !outlook.life;
}

const STILL = new Set(['vehicles', 'traffic', 'streetlife']);
interface Ticking<C extends { services: object }> { name: string; update?(dt: number, ctx: C): void; lateUpdate?(dt: number, ctx: C): void }

export function attachOutlook<C extends { services: object }>(ctx: C, modules: Ticking<C>[]) {
  const held = modules.filter((m) => STILL.has(m.name));
  outlook.follow.delete(redraw!);
  redraw = () => { const c = (ctx.services as { env?: { sun?: { cascades?: { dirty: boolean } | null } } }).env?.sun?.cascades; if (c) c.dirty = true; };
  outlook.follow.add(redraw);
  beforeHold(held);
  const lead = modules.find((m) => m.update && !STILL.has(m.name));
  held.forEach((m) => {
    const up = m.update?.bind(m), late = m.lateUpdate?.bind(m);
    if (up) m.update = (dt, c) => { if (outlook.life) { const d = outlook.life.pace(m.name, dt, false); if (d >= 0) up(d, c); } else if (!outlook.still) up(dt, c); };
    if (late) m.lateUpdate = (dt, c) => { if (outlook.life) { const L = outlook.life, d = L.pace(m.name, dt, true); if (d >= 0) L.draw(() => late(d, c)); } else if (!outlook.still) late(dt, c); };
  });
  if (lead) {
    const up = lead.update!.bind(lead);
    lead.update = (dt, c) => { if (outlook.thin) holdTraffic(c.services as Street, dt); up(dt, c); };
  }
  afterHold(held);
}

interface Obj { name: string; visible: boolean; children: Obj[]; isLight?: boolean; layers: { mask: number }; _outdoor?: boolean }
type Project = (this: unknown, o: Obj, cam: Obj, order: number, list: { pushLight(l: Obj): void }, clip: { shadowPass?: boolean } | null) => unknown;

function lights(o: Obj, cam: Obj, list: { pushLight(l: Obj): void }) {
  if (!o.visible) return;
  if (o.isLight) { if (o.layers.mask & cam.layers.mask) list.pushLight(o); return; }
  for (let i = 0; i < o.children.length; i++) lights(o.children[i], cam, list);
}

export function veilOutdoors(pipe: { project: unknown; indoor?: { active: boolean; sealed: boolean } }, scene: Obj, camera: Obj) {
  const project = pipe.project as Project, hid: Obj[] = [];
  pipe.project = function (this: unknown, o: Obj, cam: Obj, order: number, list: { pushLight(l: Obj): void }, clip: { shadowPass?: boolean } | null) {
    if (!outlook.thin || o !== scene || hid.length || (cam !== camera && !clip?.shadowPass)) return project.call(this, o, cam, order, list, clip);
    try {
      for (const c of scene.children) {
        if (!c.visible || shareOf(c) !== DROP || keepsRoot(c.name)) continue;
        c.visible = false; hid.push(c);
      }
      const out = project.call(this, o, cam, order, list, clip);
      if (!clip?.shadowPass) {
        const sealed = !!pipe.indoor?.active && pipe.indoor.sealed;
        for (const c of hid) if (!(sealed && c._outdoor)) { c.visible = true; lights(c, cam, list); c.visible = false; }
      }
      return out;
    } finally {
      for (const c of hid) c.visible = true;
      hid.length = 0;
    }
  };
}
