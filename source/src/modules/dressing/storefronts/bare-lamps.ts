import { curbSites } from '../../world/sites-biz-curbs.ts';

const BARE = new Set(['murphys']);

export const bareLamp = (data: object, x: number, side: number) =>
  curbSites(data).some((s) => BARE.has(s.key) && s.side === side && !!s.plain && x >= s.plain[0] && x <= s.plain[1]);
