
export const TURN_MS = 6, MOST_TURNS = 8;
const IDLE_MS = 50;

function nextFrame() {
  return new Promise<void>((go) => {
    let gone = false;
    const wake = () => { if (!gone) { gone = true; clearTimeout(timer); go(); } };
    const timer = setTimeout(wake, IDLE_MS);
    requestAnimationFrame(() => setTimeout(wake, 0));
  });
}

export function turns(hurry: () => boolean, next: (() => Promise<void>) | null = typeof requestAnimationFrame === 'function' ? nextFrame : null) {
  let since = -Infinity, left = MOST_TURNS;
  return (): Promise<void> | undefined => {
    if (!next || left <= 0 || performance.now() - since < TURN_MS || hurry()) return undefined;
    left--;
    return next().then(() => { since = performance.now(); });
  };
}
