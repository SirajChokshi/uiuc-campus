import type { Install } from '../contract.ts';
import { roster } from './enrol.ts';
import { unperch } from './quadlife.ts';

export const install: Install = (ctx) => {
  const r = roster(ctx);
  if (!r) return {};
  let ready = unperch(ctx);
  return { update: (dt) => { ready ||= unperch(ctx); r.update(dt); } };
};
