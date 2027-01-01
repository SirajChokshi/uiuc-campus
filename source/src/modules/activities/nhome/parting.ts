import type { HudService } from '../../hud/api.ts';

export function leave<R>(hud: Pick<HudService, 'subtitle'>, running: unknown, end: () => R): R {
  if (running) hud.subtitle('', '');
  return end();
}
