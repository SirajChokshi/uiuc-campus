import type { Outcome, Scene, Suspect } from '../../play-popin/pursuit/contract.ts';

export const READ = 2.4;

export type Slip = 'spotted' | 'lost' | 'early' | 'late';

const SLIPS: Record<Slip, [string, string]> = {
  spotted: ['Spotted!', 'The boss has been warned'],
  lost: ['Lost the tail!', 'Dispatch found the boss anyway'],
  early: ['Too soon!', 'The boss saw you coming'],
  late: ['Too late!', 'The boss got there first'],
};

export function openingCall(good: boolean, slip: Slip | undefined, showdown: boolean): [string, string] | null {
  if (good) return showdown ? ['Caught off guard!', 'The boss starts rattled'] : null;
  const [title, why] = SLIPS[slip ?? 'late'];
  return [title, showdown ? `${why}. They have an extra trick` : why];
}

const detained = new WeakSet<object>();
export const isDetained = (s: object) => detained.has(s);

export function detain(sc: Scene, s: Suspect) {
  detained.add(s);
  s.d.halt();
  sc.climbOut(s, (f) => {
    if (!f) return;
    f.each = undefined; f.face(sc.me); f.play('idle');
    if (!f.act('apologize')) f.act('shrug');
  });
}

const endings = new WeakMap<Scene, (o: Outcome) => void>();

export function onFootTimeout(sc: Scene, done: (o: Outcome) => void) { endings.set(sc, done); return done; }

export function footTimeout(sc: Scene & { foot: unknown }, o: Outcome): boolean {
  const done = sc.foot ? endings.get(sc) : undefined;
  if (!done) return false;
  endings.delete(sc);
  done(o);
  return true;
}

export function afterTakedown(sc: Scene, o: Outcome, tell: () => void) {
  if (o.how !== 'pit' && o.how !== 'pin' && o.how !== 'box' && o.how !== 'wreck') { tell(); return 0; }
  sc.later(1.8, tell);
  return 1.8;
}
