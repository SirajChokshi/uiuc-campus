import type { Quality } from '../../core/types.ts';

export interface Preset {
  cascades: number[];
  shadowSize: number;
  envSize: number;
  envEvery: number;
  cloudDetail: number;
  lamps: number;
  particles: number;
  ao: { scale: number; slices: number; steps: number; rays: number } | null;
  ssr: { scale: number; steps: number } | null;
  bloom: number;
  aa: 'fxaa' | 'smaa';
  msaa: number;
}

export const QUALITY: Record<Quality, Preset> = {
  low:    { cascades: [], shadowSize: 0, envSize: 64, envEvery: 4, cloudDetail: 1, lamps: 6, particles: 0.3, ao: null, ssr: null, bloom: 0, aa: 'fxaa', msaa: 0 },
  medium: { cascades: [24, 150], shadowSize: 1536, envSize: 128, envEvery: 2, cloudDetail: 1, lamps: 10, particles: 0.6, ao: { scale: 0.5, slices: 2, steps: 3, rays: 0 }, ssr: null, bloom: 0.3, aa: 'fxaa', msaa: 0 },
  high:   { cascades: [18, 70, 300], shadowSize: 2048, envSize: 128, envEvery: 1.5, cloudDetail: 2, lamps: 16, particles: 1, ao: { scale: 0.5, slices: 2, steps: 4, rays: 8 }, ssr: { scale: 0.5, steps: 18 }, bloom: 0.35, aa: 'smaa', msaa: 0 },
  ultra:  { cascades: [15, 50, 160, 550], shadowSize: 2048, envSize: 256, envEvery: 1, cloudDetail: 2, lamps: 24, particles: 1.5, ao: { scale: 0.5, slices: 3, steps: 5, rays: 12 }, ssr: { scale: 0.5, steps: 26 }, bloom: 0.5, aa: 'smaa', msaa: 4 },
};
