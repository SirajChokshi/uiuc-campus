import type { GameModule, WaitFor } from './types.ts';

export const AFTER: Record<string, string[]> = {
  materials: [], render: [], characters: [], vehicles: ['render', 'nature'],
  traffic: ['render', 'world'],
};

export type InitPlan = Record<string, string[] | null>;

export const PLAN: InitPlan = {};

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

export async function initModules(modules: GameModule[], run: (m: GameModule, waitFor: WaitFor) => Promise<void>, plan?: InitPlan) {
  const jobs = new Map<string, Promise<void>>(), earlier: string[] = [];
  for (const m of modules) {
    const deps = plan ? plan[m.name] : m.after ?? AFTER[m.name], before = earlier.slice();
    const wait = (names: readonly string[]) => Promise.all(names.filter((d) => before.includes(d)).map((d) => jobs.get(d)!)).then(() => {});
    const waitFor: WaitFor = async (...names) => {
      for (const n of names) if (!before.includes(n) && modules.some((x) => x.name === n)) throw new Error(`${m.name} cannot wait for ${n}, which comes after it`);
      await wait(names.length ? names : before);
    };

    jobs.set(m.name, wait(deps ?? before).then(() => (deps ? undefined : pause())).then(() => run(m, waitFor)));
    earlier.push(m.name);
  }
  await Promise.all(jobs.values());
}
