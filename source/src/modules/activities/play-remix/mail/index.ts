import { keepVariant, variantAllowed, allowedVariants } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dist } from '../../graph.ts';
import { findPost, planRound } from '../../packs/errands/mail.ts';
import type { Ground } from '../../packs/errands/places.ts';
import { staged } from '../../packs/errands/stage.ts';
import { kit, type Plan } from '../../plan.ts';
import { mailLayout } from '../../play-world/errands/mail.ts';
import { rngFrom } from '../../sites.ts';
import { ROUNDS } from './cast.ts';
import { layOut } from './plan.ts';
import { CLERK, MailRound } from './round.ts';
import { KINDS, kindFor, type Kind } from './rules.ts';

export const BLURB = 'Bike Odalys’s oddest parcels around campus. Catch people on the move, keep feuding parcels apart, pack a small bag wisely and track down a signature.';

type Choice = Kind | 'classic';
const ALL: readonly string[] = [...KINDS, 'classic'];
let forced: Choice | null = null;
const pageCtx = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);

export function force(k: string | null) { forced = k && ALL.includes(k) && variantAllowed('errands-mail', k) ? (k as Choice) : null; }
function chosen(): Choice | null {
  if (forced) return forced;
  const q = pageCtx()?.config?.params?.get('mail') ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('mail'));
  return q && ALL.includes(q) && variantAllowed('errands-mail', q) ? (q as Choice) : null;
}

if (typeof window !== 'undefined') (window as unknown as { mailDebug: unknown }).mailDebug = {
  kinds: allowedVariants('errands-mail', ALL),
  round: () => (pageCtx()?.services.activities as unknown as { run?: { session?: { data: { errand?: unknown } } } } | undefined)?.run?.session?.data.errand,
  start(k: string) {
    if (!ALL.includes(k)) throw new Error(`Unknown mail round ${k}. Try ${ALL.join(', ')}`);
    const A = pageCtx()?.services.activities;
    if (!A) return;
    if (A.active) A.abandon();
    force(k); A.start('errands-mail');
    setTimeout(() => force(null), 5000);
  },
};

export { findPost };

export const choiceFor = (n: number): Choice => keepVariant<Choice>('errands-mail', n >= KINDS.length && n % 7 === 6 ? 'classic' : kindFor(n), KINDS);

export function planMailRound(g: Ground, post: XZ, n: number, rng: () => number): Plan | null {
  const classic = () => planRound(g, post, n, rng);
  const k = (n >= 0 && chosen()) || choiceFor(Math.max(0, n));
  if (k === 'classic') return mailLayout(classic(), post);
  if (n <= 0) rng = rngFrom(`mail-first-${k}`);
  const L = layOut(g, post, k, n, rng);
  if (!L) return mailLayout(classic(), post);
  const reward = kit.wage(L.spec.ideal + 5, 1), R = ROUNDS[k];
  return mailLayout(staged((s) => new MailRound(s, L, Math.max(0, n), reward, classic), [
    { text: `Grab ${CLERK}’s parcels`, at: post, tick: (r) => { r.phase = 'take'; r.s.step.at = r.clerk.at; r.go(r.clerk.at, false, false, 3); r.s.step.progress = r.blocked() || undefined; return r.taken; } },
    { text: R.goal, at: L.spots[L.spec.parcels[0].to].at, time: L.spec.limit, hide: (r) => r.bypass || r.book.over, tick: (r) => {
      r.phase = 'round';
      if (r.book.over) { r.s.step.progress = r.count; r.hold(); return r.over; }
      const at = r.goal;
      if (dist(r.s.step.at, at) > 3) r.s.step.at = at;
      r.s.step.text = r.text();
      r.s.step.progress = r.s.car && !r.riding ? 'Mail goes by bike or on foot' : r.count;
      r.go(at, true, true, r.reach());
    } },
  ], { reward, script: { timeout: 'The parcels gave up and went home', traffic: 0.6, crowd: 0.7 } }), post, L.spots.slice(1).map((s, i) => s.who ? { at: s.at, name: s.who.name, seed: s.who.seed, sex: s.who.sex, role: s.who.role, anim: L.spec.parcels.find((p) => p.to === i + 1)?.lost ? 'talk' as const : 'phone' as const }
    : s.helper ? { at: s.at, name: s.helper.name, seed: 2300 + (i + 1) * 17, sex: s.helper.sex, anim: 'idle' as const, helper: true, cart: s.cart } : { at: s.at }));
}
