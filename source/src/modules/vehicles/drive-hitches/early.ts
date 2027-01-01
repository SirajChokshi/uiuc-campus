
import { finish, type Steps } from '../dooranim/steps.ts';

interface Job<T> { job: Steps<T> | null; like: string; value?: T }

export class Early<K extends object, T> {
  private jobs = new WeakMap<K, Job<T>>();

  take(key: K, like: string, make: () => Steps<T>): T {
    const j = this.jobs.get(key);
    if (j) this.jobs.delete(key);
    if (!j || j.like !== like) return finish(make());
    return j.job ? finish(j.job) : j.value!;
  }

  *begin(key: K, like: string, make: () => Steps<T>): Steps {
    let j = this.jobs.get(key);
    if (!j) this.jobs.set(key, (j = { job: make(), like }));
    while (j.job && this.jobs.get(key) === j) {
      const r = j.job.next();
      if (r.done) { j.job = null; j.value = r.value; return; }
      yield;
    }
  }
}
