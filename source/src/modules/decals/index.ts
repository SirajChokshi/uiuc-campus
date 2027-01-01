import * as THREE from 'three/webgpu';
import { GROUP } from '../../core/physics.ts';
import { defineModule } from '../../core/types.ts';
import { Atlas } from './atlas.ts';
import { dresses, favour } from './blur/roads.ts';
import { Catalog, PRESETS } from './catalog.ts';
import { PLACED } from './dress.ts';
import { Layer } from './layer.ts';
import { SLACK, Store } from './library.ts';
import { DecalView } from './render.ts';

const NONE = new Float32Array(0);
let tick = (_dt: number) => {};
const v3 = (a: number[]) => ({ x: a[0], y: a[1], z: a[2] });

export default defineModule({
  name: 'decals',
  order: 5,
  after: [],
  init(ctx) {
    const q = PRESETS[ctx.config.quality] ?? PRESETS.high, cat = new Catalog([...ctx.assets.find('decals'), ...ctx.assets.find('materials')]), col = new THREE.Color();
    const store = new Store(cat, {
      ground(x, z, y) { const g = ctx.services.world?.groundY(x, z, y); return g !== undefined && Number.isFinite(g) ? g : ctx.geo.height(x, z); },
      surface: (x, z, y) => ctx.services.world?.surfaceAt?.(x, z, y) ?? '',
      cast(from, dir, max) {
        const h = ctx.physics.raycast(v3(from), v3(dir), max, GROUP.ground | GROUP.static | GROUP.prop);
        return h && { at: [h.point.x, h.point.y, h.point.z], normal: [h.normal.x, h.normal.y, h.normal.z] };
      },
      color(c) { col.set(c); return [col.r, col.g, col.b]; },
    }, q, dresses(ctx) ? (all, p) => favour(all, p, PLACED) : undefined);
    const available = cat.all.length > 0;
    let atlas: Atlas | null = null, view: DecalView | null = null;
    const open = () => (atlas ??= new Atlas(ctx.assets, cat.all, store.size, q, () => { store.dirty = true; }, ctx.renderer));
    const last = { x: 1e9, z: 0 };

    const update = (x: number, z: number) => {
      if (!store.dirty && Math.hypot(x - last.x, z - last.z) < SLACK) return;
      last.x = x; last.z = z;
      if (!view) {
        const { missing } = store.fill(x, z, { multiply: NONE, cover: NONE });
        if (missing.size) { void open().want(missing); return; }
        if (!store.count || !atlas || !cat.all.some((d) => d.state === 'ready')) return;
        view = new DecalView(ctx.scene, atlas, q.cap, ctx.services.env?.uniforms);
      }
      const r = store.fill(x, z, view.arrays);
      view.commit(r);
      if (r.missing.size) void open().want(r.missing);
    };
    if (available) {
      let layer: Layer | null | undefined;
      const made = () => (layer === undefined ? (layer = Layer.make(ctx, store)) : layer), focus = () => ctx.chunks.focus;
      tick = (dt) => {
        if (ctx.config.capture) made()?.settle(focus().x, focus().z, true); else made()?.update(focus().x, focus().z, dt);
        update(ctx.camera.position.x, ctx.camera.position.z);
      };
      if (ctx.config.capture) {
        const finish = async (x: number, z: number) => { made()?.settle(x, z); store.dirty = true; update(x, z); await atlas?.pending; store.dirty = true; };
        let hooked = false;
        ctx.chunks.alongside.push(async (x, z) => {
          if (hooked) return;
          hooked = true;
          const settle = ctx.chunks.settle.bind(ctx.chunks);
          ctx.chunks.settle = async (cx = focus().x, cz = focus().z, onProgress) => { await settle(cx, cz, onProgress); await finish(cx, cz); };
          if (made()) { const a = open(); await a.want(cat.all.filter((d) => PLACED.has(d.kind))); } else await finish(x, z);
        });
      }
      const before = ctx.scene.onBeforeRender;
      ctx.scene.onBeforeRender = function (...args) { before.apply(this, args); if (args[2] === ctx.camera && layer) update(ctx.camera.position.x, ctx.camera.position.z); };
    }
    ctx.services.decals = {
      available,
      list: (kind) => (kind === undefined ? cat.all : cat.find(kind)),
      pick: (kind, seed = 0) => store.pick(kind, seed),
      group: (attach) => store.group(attach),
      atlas: async () => { if (!available) return null; const a = open(); await a.want(cat.all); return a.view; },
      stats: () => ({ placed: store.count, drawn: view?.drawn ?? 0, drawCalls: view?.calls ?? 0, resolution: atlas?.size[0] ?? 0, bytes: atlas?.bytes ?? 0 }),
    };
  },
  lateUpdate(dt) { tick(dt); },
});
