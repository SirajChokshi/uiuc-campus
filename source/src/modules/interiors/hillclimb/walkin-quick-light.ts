
import type * as THREE from 'three/webgpu';
import type { Building } from '../../../core/data.ts';
import { RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FloorInfo } from '../api.ts';
import type { Live, Owner, Staged } from '../ewperf/inwalk-hold.ts';
import type { Slicer } from '../ewperf/inslice-pace.ts';
import { MainView } from '../seamless/draw.ts';
import { surveyOf } from '../survey.ts';

interface Foreseen { ready: Promise<void>; lights(m: THREE.Material, was: unknown): unknown; drop(): void }
interface Model { lights?(m: THREE.Material, was: unknown, of?: THREE.Texture): unknown; foresee?(st: { building: Building; interior: unknown }, fl: FloorInfo, g: THREE.Object3D, seen: Ctx): Foreseen | null }
interface Solid { desc: RAPIER.ColliderDesc; tag?: unknown }

export const lightStats = { asked: 0, baked: 0, late: 0, people: 0 };

const modelOf = (ctx: Ctx): Model | undefined => (ctx.services.env as unknown as { host?: { shared?: { interior?: Model } } } | undefined)?.host?.shared?.interior;

let lit: { root: THREE.Object3D; got: Foreseen } | null = null;
const dressed = new Set<string>();
const PEOPLE = 6, REACH = 40, MOST_KINDS = 16;

export function lightIndoors(ctx: Ctx, surf: unknown) {
  const view = MainView.watch(ctx);
  if (!view || view.lightsFor) return;
  view.lightsFor = (root, m, was) => {
    if (lit && root === lit.root) return lit.got.lights(m, was);
    const stock = root.name === 'interior:stock';
    if (!stock && root.name !== 'character') return was;
    const model = modelOf(ctx);
    if (!model?.lights) return was;
    const map = stock ? (surf as { light?: { value?: THREE.Texture } }).light?.value : undefined;
    return stock && !map ? was : model.lights(m, was, map);
  };
}

const kindOf = (m: THREE.Mesh) => {
  const q = m.material as THREE.MeshStandardNodeMaterial & { customProgramCacheKey?(): string };
  const g = m.geometry;
  return `${q.customProgramCacheKey?.() ?? q.uuid}|${(m as THREE.SkinnedMesh).isSkinnedMesh ? 1 : 0}|${Object.keys(g.attributes).sort().join()}|${g.morphAttributes.position?.length ?? 0}`;
};

export async function dressPeople(ctx: Ctx, S: Slicer, stop: () => boolean) {
  const view = modelOf(ctx)?.lights ? MainView.watch(ctx) : null, p = ctx.services.player?.position;
  if (!view?.ready || !view.lightsFor || !p) return;
  const gap = (o: THREE.Object3D) => Math.hypot(o.matrixWorld.elements[12] - p.x, o.matrixWorld.elements[14] - p.z);
  const near = ctx.scene.children.filter((o) => o.name === 'character' && o.visible && gap(o) < REACH).sort((a, b) => gap(a) - gap(b)).slice(0, PEOPLE);
  let n = 0;
  for (const root of near) {
    const list: THREE.Mesh[] = [];
    root.traverseVisible((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material && !Array.isArray(m.material) && m.geometry) list.push(m); });
    for (const m of list) {
      const k = kindOf(m);
      if (dressed.has(k)) continue;
      if (n++ >= MOST_KINDS || dressed.size >= 48) return;
      await S.next(true);
      if (stop() || S.dropped) return;
      if (!root.parent) break;
      dressed.add(k);
      const steps = view.prepare(root, [m]), t = performance.now();
      S.run(() => view.slice(steps, 40));
      lightStats.people++;
      const rest = performance.now() + (performance.now() - t) * 2;
      while (performance.now() < rest && !stop() && !S.dropped) await S.next(true);
    }
  }
}

export function seenAs(ctx: Ctx, interior: unknown, solids: unknown): Ctx {
  const held = (solids as { held?: Set<Solid> } | undefined)?.held ?? new Set<Solid>();
  const list = [...held].map(({ desc, tag }) => {
    const box = desc.shape as RAPIER.Cuboid;
    return { tag, shapeType: () => (box.halfExtents ? RAPIER.ShapeType.Cuboid : -1), translation: () => desc.translation, rotation: () => desc.rotation, halfExtents: () => box.halfExtents };
  });
  return { geo: ctx.geo, services: { interiors: { inside: { interior } } }, physics: { world: { forEachCollider: (f: (c: unknown) => void) => list.forEach(f) }, tagOf: (c: { tag?: unknown }) => c.tag } } as unknown as Ctx;
}

export class LightAhead {
  private got: Foreseen | null = null;
  done = false;

  begin(ctx: Ctx, O: Pick<Owner, 'walled'>, l: Live, st: Staged, build: unknown): boolean {
    const model = modelOf(ctx);
    const solids = (build as { solids?: unknown } | null)?.solids, view = model?.foresee && solids ? MainView.watch(ctx) : null;
    if (!view?.ready) return false;
    this.drop();
    const b = l.R.b, interior = l.R.L, fl = l.info, g = l.built.group;
    try {
      fl.survey = surveyOf(l.plan, interior, st.laid.npcs, st.ways.filter((w) => !w.exit).map((w) => w.spot), [], ctx.assets?.entries);
      O.walled.unlist(l.plan, fl);
    } catch (e) { console.warn('[inwalk] light ahead', e); return false; }
    const got = model!.foresee!({ building: b, interior }, fl, g, seenAs(ctx, interior, solids));
    if (!got) return false;
    this.got = got; this.done = false;
    lightStats.asked++;
    void got.ready.then(() => { if (this.got === got) { this.done = true; lightStats.baked++; } });
    lightIndoors(ctx, null);
    lit = { root: g, got };
    return true;
  }

  async wait(ms: number) {
    if (!this.got || this.done) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([this.got.ready, new Promise((ok) => (t = setTimeout(ok, ms)))]);
    clearTimeout(t);
    if (!this.done) lightStats.late++;
  }

  drop() {
    if (lit && lit.got === this.got) lit = null;
    this.got?.drop(); this.got = null; this.done = false;
  }
}
