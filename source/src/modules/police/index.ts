import './api.ts';
import { withholdPastimes } from './npolice/leisure.ts';
import { defineModule } from '../../core/types.ts';
import { Force } from './force.ts';
import { bustCamera } from './ncam/bustcam.ts';
import { peacefulForce, peacefulStart, quietPatrols } from './peaceful-cops/block.ts';
import { off } from './peaceful-cops/seal.ts';

let force: Force;

export default defineModule({
  name: 'police',
  order: 95,
  init(ctx) { ctx.services.police = force = peacefulForce(ctx, () => new Force(ctx)); },
  start(ctx) { peacefulStart(ctx, force, () => { force.start(); if (!off()) { bustCamera(ctx); withholdPastimes(ctx); } }); },
  update(dt) { quietPatrols(force); force.update(dt); quietPatrols(force); },
  lateUpdate() { force.draw(); },
});
