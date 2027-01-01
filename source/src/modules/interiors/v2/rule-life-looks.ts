import { withCrowds } from './rule-life.ts';
import * as crowd from './rule-life-crowd-looks.ts';
import * as solo from './rule-life-solo-looks.ts';

export function distinct(...a: Parameters<typeof solo.distinct>) { return (a[4] && withCrowds(a[4].hall) ? crowd.distinct : solo.distinct)(...a); }
