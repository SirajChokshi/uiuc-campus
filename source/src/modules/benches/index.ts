import { defineModule } from '../../core/types.ts';
import './api.ts';
import { Sitter } from './sitter.ts';

let sitter: Sitter | null = null;

export default defineModule({
  name: 'benches',
  order: 71,
  init() {},
  start(ctx) {
    const P = ctx.services.player;
    if (P?.character) ctx.services.benches = sitter = new Sitter(ctx, P);
  },
  update(dt) { sitter?.update(dt); },
  lateUpdate(dt) { sitter?.lateUpdate(dt); },
});
