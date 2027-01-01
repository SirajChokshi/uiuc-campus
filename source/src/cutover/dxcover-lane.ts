import type { Any, Lane } from './api.ts';
import { joinPush } from './dxcover-push.ts';

export const lane: Lane = {
  lateUpdate() { joinPush((globalThis as Any).__inwalk); },
};
