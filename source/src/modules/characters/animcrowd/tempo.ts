import type { Clip } from '../anims.ts';

const KEPT = new Set(['interact', 'cheer', 'cheer_pump', 'cheer_jump', 'clap', 'dance', 'shiver', 'angry', 'calm_down', 'laugh']);
const share = (seed: number, k: number) => (seed * k) % 1;

export const joinAt = (c: Clip, seed: number) => (c.loop && c.dur <= 2 && KEPT.has(c.name) ? share(seed, 7919) * c.dur : 0);
export const tempoOf = (c: Clip, seed: number) => (c.loop && KEPT.has(c.name) ? 0.9 + 0.2 * share(seed, 4513) : 1);
