
import { cut, type Lane } from './api.ts';

export const lane: Lane = {
  lateUpdate(_dt, ctx) {
    const T = cut.engine?.app?.trunks;
    if (T) T.riding = !!ctx.services.player?.vehicle;
  },
};
