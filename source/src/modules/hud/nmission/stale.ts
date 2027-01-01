import type { ActivitiesService } from '../../activities/api.ts';

type Now = Pick<ActivitiesService, 'objective' | 'active' | 'enRoute'> | undefined;
const seen = new WeakMap<object, string>();
const state = (A: Now) => (A?.objective ? `${A.enRoute ? 'to' : 'on'}:${A.active?.id ?? ''}` : '');

export function noteRun(page: object, A: Now) { seen.set(page, state(A)); }
export const runChanged = (page: object, A: Now) => seen.has(page) && seen.get(page) !== state(A);
