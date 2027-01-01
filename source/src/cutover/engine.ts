import * as THREE from 'three/webgpu';
import { keptTable } from './doorpatio.ts';
import { shareLibrary, steadyView } from './roam-lib.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Engine } from './api.ts';
import { openGlEngine } from './gl-lane.ts';
import { adapterOf } from './engine-device.ts';
import type { FrameHook, HookedEngine, Stage } from './engine-hooks.ts';
import { joinHiding, sideTable, type Hidden, type HideBox, type HidingEngine, type Stand } from './hide.ts';
import { passingView } from './stall-view.ts';
import { tierQuery } from './uptier.ts';
import { report } from './ship-read.js';
import { settleNear } from './nearhold.ts';

function landingOf(app: Any, x: number, z: number, settle: () => Promise<void>): Promise<void> {
  const land = app.landing;
  if (!land?.takes?.(x, z)) { land?.skip?.(); return settle(); }
  land.trip(x, z);
  return land.hold(settle());
}

const PATIENCE = 50000;

export function openEngine(ctx: Ctx, at: { x: number; z: number }): Promise<Engine | null> { return steadyView(ctx, boot(ctx, at)); }

async function boot(ctx: Ctx, at: { x: number; z: number }): Promise<Engine | null> {
  const errors: string[] = (cut.notes.errors ??= []);
  shareLibrary(ctx);
  const fail = (e: unknown) => { errors.push(`engine: ${(e as Error)?.message ?? e}`); console.error('[engine]', e); };
  const r = ctx.renderer as Any, be = r.backend;
  if (!be?.isWebGPUBackend || !be.device) return openGlEngine(ctx, at, fail);
  try {
    const url = (p: string) => new URL(ctx.asset(`slate/${p}`), location.href).href;
    const { createEngine } = await import(  url('rt/embed.js'));
    const device = be.device, canvas = ctx.canvas, screen: Any = be.context ?? canvas.getContext('webgpu' as Any);
    const format: string = screen.getConfiguration?.()?.format ?? be.utils?.getPreferredCanvasFormat?.() ?? (navigator as Any).gpu.getPreferredCanvasFormat();
    const adapter = adapterOf(device) ?? (await (navigator as Any).gpu.requestAdapter({ powerPreference: 'high-performance' }));
    let cw = canvas.width, ch = canvas.height;
    const E = await createEngine({ device, adapter, canvas, format, base: url('data/'), query: tierQuery(ctx.config.params.get('eng'), ctx.config.quality, ctx.config.params) ?? '', width: cw, height: ch, at, errors, objects: () => sideTable(ctx), kept: () => keptTable(ctx) });
    const app = E.app, cam = ctx.camera as THREE.PerspectiveCamera;
    const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), eye = [0, 0, 0], q = [0, 0, 0, 1], car = [0, 0, 0, 0];

    const pose = () => {
      cam.updateMatrixWorld();
      cam.matrixWorld.decompose(pos, rot, scratch);
      eye[0] = pos.x; eye[1] = pos.y; eye[2] = pos.z;
      q[0] = rot.x; q[1] = rot.y; q[2] = rot.z; q[3] = rot.w;
      const p = ctx.services.player;
      if (p?.position) { car[0] = p.position.x; car[1] = p.position.y; car[2] = p.position.z; car[3] = p.vehicle?.yaw ?? p.yaw ?? 0; }
      E.pose(eye, q, (cam.getEffectiveFOV() * Math.PI) / 180, cam.near, cam.far, p?.position ? car : undefined);
    };
    const scratch = new THREE.Vector3();
    const fit = () => { if (canvas.width !== cw || canvas.height !== ch) { cw = canvas.width; ch = canvas.height; E.resize(cw, ch); } };
    const guard = (f: () => void) => { try { f(); } catch (e) { if (errors.length < 100) fail(e); } };
    let last: Any = null, view: Any = null, posed = false, joined: ReturnType<typeof joinHiding> | null = null;
    const passing = passingView(), tell = () => E.passing?.(passing(ctx.services.player, ctx.time));

    let settles = 0;
    const engine: HookedEngine & HidingEngine = {
      app, format, lighting: E.lighting,
      follow(dt) { guard(() => { fit(); pose(); tell(); E.step(dt > 0 ? dt : 0); }); },
      async settle(x, z) {
        if (posed) guard(() => { fit(); pose(); tell(); });
        let t = 0;
        const mine = ++settles;
        const job = landingOf(app, x, z, () => settleNear(ctx, app, x, z, () => E.settle(x, z)));
        await Promise.race([job, new Promise<void>((ok) => { t = window.setTimeout(() => { console.warn('[engine] settling timed out'); if (mine === settles) guard(() => app.loader?.leave?.()); ok(); }, PATIENCE); })]);
        clearTimeout(t);
      },
      pending: () => E.pending(),
      resize(width, height) { guard(() => { cw = canvas.width; ch = canvas.height; E.resize(width, height); }); },
      draw(target) {
        guard(() => {
          fit(); pose(); posed = true;
          joined?.frame();
          E.draw(target ?? engine.screen());
          const c = E.counts, info = r.info.render;
          info.drawCalls += c.draws || c.issued || 0;
          info.triangles += c.tris;
        });
      },
      screen() {
        const t = screen.getCurrentTexture();
        if (t !== last) { last = t; view = t.createView(); }
        return view;
      },
      hook: (stage: Stage, fn: (h: FrameHook) => void) => E.hook(stage, fn),
      hiding: E.hiding ?? null,
      hide: (key: string, hidden: Hidden = true) => E.hide?.(key, hidden) ?? false,
      carry: (key: string, from: Stand) => joined?.carriers.take(key, from) ?? null,
      hideBox: (id: string, box: HideBox | null) => guard(() => E.hideBox?.(id, box)),
      move: (key: string, m: ArrayLike<number> | null) => E.move?.(key, m) ?? false,
      stats() {
        const R = app.renderer.stats(), L = app.loader.stats(), G = app.gpuMem;
        return {
          draws: R.draws, issued: R.issued ?? 0, tris: R.tris, mainTris: R.mainTris, shadowTris: R.shadowTris, gpuMs: R.gpuMs ?? 0,
          width: app.frame.width, height: app.frame.height, cpuMs: app.timing.draw + app.timing.load, loadMs: Math.round(app.loadMs),
          lateCells: L.lateCells, residentCells: L.residentCells, pending: E.pending(), workerBytes: Math.round(L.fetchedMB * 1e6), workerRequests: L.requests,
          gpuMB: Math.round((G.buf + G.tex) / 1e6), texMB: R.texMB, geoMB: R.geoMB, targetMB: Math.round(R.targetMB), errors: errors.length,
          render: R, load: L, boot: app.boot,
        };
      },
    };
    if (E.hiding) joined = joinHiding(ctx, engine);
    return engine;
  } catch (e) { fail(e); if ((e as Any)?.shipped) report(String((e as Error).message)); return null; }
}
