
let out = false, lapses = 0, held = 0;
let blocked: () => boolean = () => false;
const returns = new Set<() => void>();

export const signedOut = () => out;
export const signinLapses = () => lapses;

export function onSignin(f: () => void) { returns.add(f); return () => { returns.delete(f); }; }

export function setSignedOut(v: boolean) {
  if (v === out) return;
  out = v;
  if (v) { lapses++; return; }
  for (const f of [...returns]) try { f(); } catch (e) { console.warn('[assets]', e); }
}

export function playerWaitsWhen(f: () => boolean) { blocked = f; }

export function playerWaits<T>(p: Promise<T>): Promise<T> {
  held++;
  return p.finally(() => { held--; });
}

export const waitingPlayer = () => held > 0 || blocked();
