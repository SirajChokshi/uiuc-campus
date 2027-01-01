import { rect, sided } from '../../infra/bridges/geo.ts';
import type { Ctx } from '../../infra/bridges/parts.ts';
import type { Bridge, EndPlan } from '../../infra/bridges/survey.ts';
import type { InfraPlan } from '../../infra/plan.ts';
import { clamp } from '../../util.ts';

const FOOT = { w: 0.32, least: 0.3 }, ROAD = { w: 0.45, least: 0.5 };

export function planCheek(p: InfraPlan, b: Bridge, en: EndPlan, si: number, c: number, cap: number, free: (r: number, o: number) => boolean, run: [number, number]) {
  const { w: CHEEK, least } = b.cls === 'drive' ? ROAD : FOOT;
  const sd = b.sides[si], g = en.k ? -1 : 1, s0 = en.k ? b.len : 0, sc = s0 + g * c, o = sd.d * (sd.out + CHEEK);
  const shows = (r: number) => Math.max(b.deck(s0 + g * r), cap) - b.ground(s0 + g * r, o);
  if (shows(c) < least || !free(c + 0.2, o) || !free(c, sd.d * (sd.out + CHEEK * 0.3))) return 0;
  let r = c;
  while (r > -0.2) {
    const q = s0 + g * Math.max(0, r - 0.25);
    if (!free(r - 0.25, o) || !sd.runs.some((e) => e[0] <= q + 0.05 && e[1] >= q - 0.05)) break;
    r -= 0.25;
    if (c - r > 1 && shows(r) < 0.1) break;
  }
  if (c - r < 0.7) return 0;
  run[si] = c - r;
  if (b.bank) { const q0 = s0 + g * r, q1 = sc + g * 0.3; const i = sd.d * sd.out, e = sd.d * (sd.out + CHEEK + 0.15); p.clearGround([[b.A.xz(q0, i), b.A.xz(q0, e), b.A.xz(q1, e), b.A.xz(q1, i)]]); }
  return CHEEK;
}

export function drawCheek(c: Ctx, en: EndPlan, S: NonNullable<EndPlan['seat']>, si: number) {
  const b = c.b, sd = b.sides[si], g = en.k ? -1 : 1, s0 = en.k ? b.len : 0, face = S.at[si], tail = face - (S.run?.[si] ?? S.flank);
  const st = (r: number) => s0 + g * r, y = (s: number) => b.deck(clamp(s, 0, b.len)), o = sd.d * (sd.out + S.flare[si]);
  const top = (s: number) => clamp(S.cap, y(s) - 0.05, y(s) + 0.3);
  const ss = [st(tail), st((tail + face) / 2), st(face)].sort((p, q) => p - q);
  const low = Math.min(...ss.map((s) => b.ground(s, o)), ...ss.map(top)) - 0.8, ch = c.q ? 0.03 : 0, a = -0.06, e = S.flare[si];
  c.big.use(c.grim, 0.92).loft(ss, (s) => {
    const t = top(s), m = Math.min(t - 0.05, Math.max(low + 0.1, b.ground(s, o)));
    return sided(sd.d, sd.out, ch ? [[a, low, 0.5], [e, low, 0.5], [e, m, 0.6], [e, t - ch, 0.95], [e - ch, t, 0.95], [a, t, 0.8]] : rect(a, e, low, t, 0, 0.55, 0.95));
  }, () => 0, { caps: true });
}
