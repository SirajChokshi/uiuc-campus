import * as THREE from 'three/webgpu';
import { pixelRatio } from '../../../core/quality.ts';
import { streetHeld } from '../../../core/seamless/leave-anchor.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import type { NearSigns } from '../blur/fronts-near.ts';
import type { FixtureModels } from '../fixture-models.ts';
import type { Atlas } from '../paint.ts';
import '../../interiors/api.ts';
import { CloseUps } from './closeups.ts';
import { borrowed } from './measure.ts';
import { SignPages } from './pages.ts';
import { tailOf } from './tail.ts';

export interface SignCap {
  add(atlas: Atlas, pages: readonly (THREE.Mesh | undefined)[]): () => void;
  update(dt: number): void;
}

export const signCap: { now?: { pages?: SignPages; closeups?: CloseUps } } = {};

export function capSigns(ctx: Ctx, models: FixtureModels | undefined, near: () => NearSigns | undefined): SignCap | undefined {
  if (ctx.config.capture) return;
  const cap: NonNullable<typeof signCap.now> = (signCap.now = {});
  const busy = () => ctx.chunks.settling || streetHeld(ctx) || !!ctx.services.interiors?.inside;
  const tail = tailOf(ctx.renderer);
  if (tail) {
    const size = new THREE.Vector2();
    cap.pages = new SignPages({
      camera: ctx.camera, tail, busy, covered,
      height: () => Math.max(ctx.renderer.getDrawingBufferSize(size).y, typeof innerHeight === 'number' ? innerHeight * pixelRatio(ctx.config.quality, innerWidth, innerHeight, devicePixelRatio) : 0) || 1080,
      lent: (m) => !!models && !!borrowed(models.group, (o) => o.name.startsWith('signage-knocked'))?.has(m),
    });
    cap.pages.join();
  }
  const pages = cap.pages;
  return {
    add(atlas, list) { return pages?.add(atlas, list) ?? (() => {}); },
    update(dt) {
      if (!cap.closeups) { const n = near(); if (n) (cap.closeups = new CloseUps(n)).join(); }
      pages?.update(dt);
    },
  };
}
