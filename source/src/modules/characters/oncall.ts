import { isParadeJob } from './climb/parade/oncall.ts';


const JOBS = /(^|_)(fire_?(fighter|man|men|woman|person|crew|rescue|captain|chief)s?|para_?medics?|emts?|ems|ambulance_(crew|driver|worker))(_|$)/;
export const isOnCall = (job: string) => JOBS.test(job) || isParadeJob(job);
export const isResponder = (job: string) => JOBS.test(job) && !isParadeJob(job);
const FIRE = /fire/;
export const sameCrew = (a: string, b: string) => isResponder(a) && isResponder(b) && FIRE.test(a) === FIRE.test(b);

export class Summons {
  state: 'idle' | 'coming' | 'here' | 'lost' = 'idle';
  private fetch: () => Promise<unknown>;
  private coming: Promise<boolean> | null = null;
  private owed: ((ok: boolean) => void)[] = [];
  constructor(fetch: () => Promise<unknown>) { this.fetch = fetch; }
  call(): Promise<boolean> {
    if (!this.coming) {
      this.state = 'coming';
      this.coming = this.fetch().then((p) => !!p, () => false).then((ok) => { this.state = ok ? 'here' : 'lost'; for (const f of this.owed.splice(0)) f(ok); return ok; });
    }
    return this.coming;
  }
  after(f: (ok: boolean) => void) { this.owed.push(f); }
  get waiting() { return this.state === 'idle' || this.state === 'coming'; }
}
