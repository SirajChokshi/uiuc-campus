const LOSING = ['Sal: We’re losing him. And all our stuff.', 'Sal: Mo’s getting small. Our stuff is getting smaller.', 'Sal: I can barely see the pickup. Step on it, gently-ish.'];
export const losingMo = (n: number) => LOSING[n % LOSING.length];

export function waitForChoice(want: number, gap: number, open = 0) {
  return gap > 110 && open < 30 ? 0 : gap > 50 ? Math.min(want, 10) : want;
}
