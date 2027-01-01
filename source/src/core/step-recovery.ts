
import { Recovery } from './module-recovery.ts';

export const VITAL: ReadonlySet<string> = new Set(['player', 'vehicles', 'chunks']);
export const VITAL_PATIENCE = 7;

export class GivenUp extends Error {
  readonly givenUp = true;
  constructor(message: string, cause: unknown) { super(message, { cause }); }
}

type Report = (name: string, e: unknown) => void;

export class Steps {
  private r: Recovery;
  private any = false;

  constructor(report: Report) { this.r = new Recovery((name, e) => report(`core.${name}`, e), true); }

  pass(dt: number) { if (this.any) this.r.pass(dt); }

  due(name: string) { return !this.any || !this.r.rests(name); }

  fail(name: string, e: unknown) { this.any = true; this.r.fail(name, e); }
}

export function attempt(steps: Steps | null, name: string, fn: () => void, vitals?: Vitals | null): boolean {
  if (!steps) { fn(); return true; }
  if (!steps.due(name)) return false;
  try { fn(); } catch (e) { steps.fail(name, e); vitals?.fail(name, false, e); return false; }
  vitals?.ok(name, false);
  return true;
}

export class Vitals {
  private clock = 0;
  private since = new Map<string, number>();
  lost: GivenUp | null = null;

  pass(dt: number) { this.clock += dt; }

  ok(name: string, late: boolean) {
    if (!this.since.size || !VITAL.has(name)) return;
    const k = late ? `${name}.late` : name;
    this.since.delete(k);
  }

  fail(name: string, late: boolean, e: unknown) {
    if (!VITAL.has(name) || this.lost) return;
    const k = late ? `${name}.late` : name;
    let from = this.since.get(k);
    if (from === undefined) this.since.set(k, (from = this.clock));
    if (this.clock - from >= VITAL_PATIENCE) this.lost = new GivenUp(`${name} kept failing for ${Math.round(this.clock - from)} s: ${(e as Error)?.message ?? e}`, e);
  }
}
