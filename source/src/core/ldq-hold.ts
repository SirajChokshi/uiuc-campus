 
const MOST = 800;
let until = 0;

export function holdFrames(now = performance.now()) {
  const mine = (until = now + MOST);
  return () => { if (until === mine) until = 0; };
}
export const framesHeld = (now = performance.now()) => now < until;
