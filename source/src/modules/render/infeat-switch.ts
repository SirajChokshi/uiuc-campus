import type { Ctx } from '../../core/types.ts';
import type { Host } from './features.ts';

export function infeatOn(ctx: Ctx, part = '') {
  const q = ctx.config.params?.get('infeat');
  return !q || (q !== 'off' && !q.split(',').includes(`-${part}`));
}

export const INFEAT_ORDER: Record<string, number> = { rbshmem: -90, rbtargets: -90, roomslamps: 27, interior: 28, roomlight: 29, crisp: 190 };

export function infeatWant(host: Host, want: (name: string) => boolean) {
  return infeatOn(host.ctx) ? want : (name: string) => !(name in INFEAT_ORDER) && want(name);
}
