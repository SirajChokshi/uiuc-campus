
import type { Shell } from './walkin-api.ts';

export const swapShell = (): Shell => ({ prepare: async () => true, open() {}, crossed() {}, update() {}, close() {} });
