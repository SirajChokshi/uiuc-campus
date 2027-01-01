import type * as THREE from 'three/webgpu';
import { aheadOf } from '../../../core/prepare-ahead.ts';
import { shareShaders } from '../../../core/seamless/uber.ts';
import type { Ctx } from '../../../core/types.ts';
import { twoChannels } from '../blocks.ts';
import type { StreetGlass } from '../hifi-street.ts';
import { joinLight, knownLight, OUT, type Outside } from './uber-light.ts';

export function shareHome(ctx: Ctx, root: THREE.Object3D, street?: StreetGlass, volume?: Outside['volume'], distant = false) {
  if (ctx.config.capture || !aheadOf(ctx.renderer)) return;
  try { shareShaders(ctx.renderer, root, { known: knownLight, join: (f, members, common) => joinLight(f, members, { street, volume }, common), two: twoChannels, common: OUT, ownKind: distant, lean: 1 }); } catch (e) { console.warn('[homes] shared shaders', e); }
}
