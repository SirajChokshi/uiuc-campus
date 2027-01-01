
export const JOG = 3.1;
const RUNS = 2.4;
const SPRINTS = 5.2;

export const walks = (pace: number) => pace <= RUNS;

export function caseyCap(pace: number) {
  if (walks(pace)) return JOG;
  if (pace < SPRINTS) return Math.max(JOG, pace + 1.2);
  return Math.min(14, Math.max(9.5, pace * 1.3 + 1));
}
