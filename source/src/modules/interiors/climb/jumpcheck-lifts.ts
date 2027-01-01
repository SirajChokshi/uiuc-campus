import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { RAPIER, V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { elevatorsOf, fitElevators, readStops, spot, startElevators, type Elevators, type Stop } from '../int-interiors/elevator-ride.ts';

export interface Dropped { shaft: string; level: number | null; at: V3 | null; why: string }
export interface Lifts { stops: number; dropped: Dropped[] }
type Mesh = { v: Float32Array; i: Uint32Array };
export interface Running { cabs: { s: Stop; broken: boolean }[] }
type Peek = { F: { doors: Map<string, unknown>; split: boolean }; H: { ahead?(level: number): Promise<() => void> } };

const declared = (e: AssetEntry) => (e.extra?.interior as { elevators?: unknown } | undefined)?.elevators;
const nameOf = (s: Stop) => `elevator ${s.shaft} on level ${s.level}`;
const has = (E: Elevators, s: Stop) => (E as unknown as Peek).F.doors.has(`${s.shaft}\n${s.level}`);

async function hearing<T>(heard: string[], run: () => T | Promise<T>): Promise<T> {
  const was = console.warn;
  console.warn = (...a: unknown[]) => { const m = String(a[0]); if (m.includes('elevator')) heard.push(m); else was.apply(console, a); };
  try { return await run(); } finally { console.warn = was; }
}

export async function droppedStops(e: AssetEntry, spec: HeroSpec, E: Running | null, heard: string[] = []): Promise<Lifts> {
  const raw = declared(e), dropped: Dropped[] = [];
  if (raw === undefined || raw === null) return { stops: 0, dropped };
  if (!Array.isArray(raw)) return { stops: 1, dropped: [{ shaft: '', level: null, at: null, why: '"elevators" is not a list' }] };
  const stops = readStops(e.extra?.interior, spec, (why) => {
    const o = raw[Number(/^elevator stop (\d+)/.exec(why)?.[1])] as { shaft?: unknown; level?: unknown } | null;
    dropped.push({ shaft: String(o?.shaft ?? ''), level: typeof o?.level === 'number' ? o.level : null, at: null, why });
  });
  const ahead = E && (E as unknown as Partial<Peek>).H?.ahead;
  for (const s of stops) {
    const c = E?.cabs.find((k) => k.s.shaft === s.shaft && k.s.level === s.level);
    let gone = !c || c.broken;
    if (c && !gone && ahead && !has(E as Elevators, s)) {
      await hearing(heard, async () => {
        try {
          const done = await ahead(s.level);
          if (!has(E as Elevators, s)) { gone = true; heard.push(`${nameOf(s)}: its doors did not load`); }
          done();
        } catch (err) { gone = true; heard.push(`${nameOf(s)}: ${err}`); }
      });
    }
    if (!gone) continue;
    const said = heard.map((m) => m.slice(Math.max(0, m.indexOf(`${nameOf(s)}: `)))).filter((m) => m.startsWith(`${nameOf(s)}: `));
    dropped.push({ shaft: s.shaft, level: s.level, at: { x: s.x, y: s.y, z: s.z }, why: said[0] ?? `${nameOf(s)}: ${E ? 'dropped by the game' : 'the game started no elevator'}` });
  }
  return { stops: raw.length, dropped };
}

function standIns(stops: Stop[], [ox, oy, oz]: number[]) {
  const root = new THREE.Group();
  for (const s of stops) s.panels.forEach((name, k) => {
    const w = s.width / s.panels.length, [x, z] = spot(s, -s.width / 2 + w * (k + 0.5), 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, s.height, 0.05));
    m.name = name; m.position.set(x - ox, s.y - oy + s.height / 2, z - oz); m.rotation.y = s.yaw;
    root.add(m);
  });
  return root;
}

export async function checkLifts(ctx: Ctx, e: AssetEntry, spec: HeroSpec, mesh: Mesh, collide: (m: Mesh) => RAPIER.Collider[], models: THREE.Object3D[] | null): Promise<Lifts> {
  if (declared(e) === undefined) return { stops: 0, dropped: [] };
  const own: HeroSpec = { ...spec, levels: spec.levels.slice() }, heard: string[] = [], made: { dispose(): void }[] = [];
  const solid = { v: mesh.v, i: mesh.i }, list = models ?? [standIns(readStops(e.extra?.interior, own), own.origin)];
  const stop: (() => void)[] = [];
  try {
    await hearing(heard, () => {
      for (const model of list) {
        const group = new THREE.Group();
        group.position.fromArray(own.origin); group.add(model);
        fitElevators(e, own, group, solid, [], made, list.length > 1);
      }
      const off = startElevators({ ctx, spec: own, colliders: collide(solid), on: () => false, move: async () => {}, arrived: () => {}, fade: () => {} }, new Set());
      if (off) stop.push(off);
    });
    const E = elevatorsOf(own);
    if (E) for (const c of E.cabs) if (!has(E, c.s)) { c.broken = true; heard.push(`${nameOf(c.s)}: no node ${c.s.panels.join(' or ')}`); }
    return await droppedStops(e, own, E, heard);
  } finally {
    for (const f of stop) f();
    for (const m of made) m.dispose();
  }
}
