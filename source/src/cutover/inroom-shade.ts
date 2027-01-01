import { inroomPost } from '../modules/render/inroom-post.ts';
import { inroom } from './inroom.ts';


const PARTS = ['grade', 'ao', 'ssr'] as const;

export function configureShade(spec: string | null) {
  const list = (spec ?? '').split(',').filter(Boolean), all = !(list.includes('off') || list.includes('0'));
  const on = inroom.on as Record<string, boolean>;
  inroomPost.on = all;
  for (const p of PARTS) {
    const u = inroomPost.live[p];
    u.value = all && !list.includes(`-${p}`) ? 1 : 0;
    Object.defineProperty(on, p, { configurable: true, enumerable: true, get: () => u.value > 0.5, set: (v: boolean) => { u.value = v ? 1 : 0; } });
  }
  Object.defineProperty(inroom.stats, 'rested', { configurable: true, enumerable: true, get: () => inroomPost.stats.rested });
}
