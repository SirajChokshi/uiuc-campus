import { cut, type Any, type Lane } from './api.ts';
import { configure } from './upindoor.ts';

let spec: string | null = null, told = true;

export const lane: Lane = {
  open(ctx) { spec = ctx.config.params.get('upindoor'); told = spec === null; },
  start() { if (!told) told = configure((cut.engine as Any)?.app, spec); },
  lateUpdate() { if (!told) told = configure((cut.engine as Any)?.app, spec); },
};
