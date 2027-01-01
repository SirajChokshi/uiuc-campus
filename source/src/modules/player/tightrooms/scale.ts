
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ramp = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const HOME = /bed|bath|dorm|apart|living|home|closet|laundry|toilet|restroom|wc|shower|study|vestibul|practice|stacks/i;

export function tightness(width: number, run: number, height: number, own = false, kind = '') {
  if (!(width > 0)) return 0;
  const area = width * Math.min(run || width, 14);
  if (own) return 1 - ramp(7, 11, width);
  const passage = 1 - ramp(1.7, 2.5, width);
  const low = 1 - ramp(3.1, 3.8, height);
  const snug = HOME.test(kind) ? 1.25 : 1;
  const room = (1 - ramp(3.6 * snug, 5 * snug, width)) * (1 - ramp(24 * snug, 42 * snug, area)) * Math.max(low, HOME.test(kind) ? 0.8 : 0);
  const cell = (1 - ramp(2.8, 3.6, width)) * (1 - ramp(14, 24, area));
  return Math.max(passage, room, cell);
}

export const narrowness = (width: number) => (width > 0 ? 1 - ramp(1.3, 2.4, width) : 0);
