
import * as THREE from 'three/webgpu';
import { describe, ownStandIn, standIn } from '../../../core/early-standin.ts';
import { meshesOf } from '../../../core/early-trickle.ts';
import { aheadOf, rankOf, type PassName } from '../../../core/prepare-ahead.ts';
import { tripsOf } from '../../../core/seamless/tripload-net.ts';
import { aheadOfTrip, aheadStats } from '../../../core/seamless/tripnow-ahead.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import { oneNormalShader } from '../blocks.ts';
import { DryRun } from '../early-dry.ts';
import { kindsFirst } from '../early-homes.ts';
import type { Estate } from '../estate.ts';
import { PASS } from '../hifi-reflect.ts';
import { HifiHome, reflections } from '../hifi.ts';

export const WAIT = 600;

const done = new WeakSet<object>();

type At = { at: [number, number]; y: number };

export function prepareWhileLoading(ctx: Ctx, home: object, at: At, make: typeof run = run, wait = WAIT) {
  const h = home as Estate;
  if ((!aheadOfTrip.inside && !aheadOfTrip.outside) || done.has(h) || !h.hifiModel || h.model) return;
  const path = h.entry.lods?.find((l) => l.path)?.path ?? h.entry.path, net = tripsOf(ctx.assets?.packed);
  if (net?.of(path)?.here) return;
  const known = net?.kept(path)?.text;
  const going = () => covered() && !h.model && h.loading;
  setTimeout(() => {
    if (!going() || done.has(h)) return;
    done.add(h);
    make(ctx, h, at, going, known).catch((e) => console.warn('[tripnow]', e));
  }, wait);
}

async function run(ctx: Ctx, h: Estate, at: At, going: () => boolean, known?: string) {
  const t0 = performance.now();
  const json = known ? JSON.parse(known) : await describe(ctx.assets, h.entry, h.entry.lods?.find((l) => l.path)?.level ?? 0);
  if (!json || !going()) return;
  const g = await standIn(json, h.entry);
  if (!g) return;
  const root = new THREE.Group(), free = ownStandIn(g.scene), dress = new HifiHome(ctx, h.entry, h.spec, h.group, false);
  root.name = `early:${h.entry.id}`;
  root.position.set(...h.spec.origin); root.rotation.y = h.spec.yaw;
  try {
    const B = dress.spec.bake;
    await dress.dress(g.scene, new DryRun(B.encoding, h.spec.floors.length, B.normalize));
    if (!going()) return;
    oneNormalShader(ctx, g.scene);
    root.add(g.scene);
    root.updateMatrixWorld(true);
    const eye = new THREE.Vector3(at.at[0], at.y + 1.6, at.at[1]);
    const meshes = kindsFirst(meshesOf(root).map((m) => [rankOf(m, eye), m] as const).sort((a, b) => a[0] - b[0]).map(([, m]) => m));
    const order = new Map<THREE.Object3D, number>(meshes.map((m, i) => [m, i]));
    const t1 = performance.now();
    aheadStats.homes++; aheadStats.madeMs += Math.round(t1 - t0);
    const ahead = aheadOfTrip.inside ? aheadOf(ctx.renderer) : null;
    let inside: Promise<void> = Promise.resolve();
    if (ahead) {
      const R = reflections(ctx), pass = R.pass(), dome = pass ? R.backdrop : null;
      const passes: PassName[] = pass && !R.shared ? ['view', pass] : ['view'];
      const job = ahead.prepare({
        roots: dome ? [...meshes, dome] : meshes, passes, seconds: 0, rehearse: pass ? R.rehearsal() : [],
        skip: (m, p) => (p === 'view' && m === dome) || (p === PASS && R.shared && m !== dome),
        rank: (m, p) => (order.get(m) ?? 0) + (p === PASS ? 1e4 : 0),
      });
      inside = aheadOfTrip.inside!(job, going).catch((e) => console.warn('[tripnow]', e)).finally(() => {
        aheadStats.built += job.stats.built; aheadStats.compiled += job.stats.compiled; aheadStats.insideMs += Math.round(performance.now() - t1);
        job.stop();
      });
      await inside;
    }
    if (going() && aheadOfTrip.outside) {
      const t2 = performance.now();
      aheadOfTrip.outside({ home: h, root, model: g.scene, going });
      while (going()) await new Promise((ok) => { setTimeout(ok, 100); });
      aheadStats.outsideMs += Math.round(performance.now() - t2);
    }
  } finally { dress.dispose(); free(); }
}
