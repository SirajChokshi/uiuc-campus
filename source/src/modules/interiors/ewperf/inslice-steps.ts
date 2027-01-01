import { building, type BuildAhead, type BuildOpts, type Built } from '../build.ts';
import { keepFinishTools } from '../v2/surfaces-sets.ts';

export function* slicedBuild(o: BuildOpts, ahead?: BuildAhead): Generator<void, Built> {
  const steps = building(o, ahead), keep = keepFinishTools();
  try {
    for (;;) {
      const s = keep(() => steps.next());
      if (s.done) return s.value;
      yield;
    }
  } finally { keep(() => steps.return(undefined as never)); }
}
