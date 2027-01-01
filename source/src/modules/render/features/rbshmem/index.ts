import { useDepth16 } from '../../budget/shmem/depth16.ts';
import { defineFeature } from '../../features.ts';

export default defineFeature({
  name: 'rbshmem',
  order: -90,
  create(h) {
    return h.webgpu && useDepth16(h.ctx.renderer) ? {} : null;
  },
});
