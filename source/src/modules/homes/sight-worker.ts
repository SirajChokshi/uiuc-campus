import { build, pack, type Job } from './sight-build.ts';

const scope = self as unknown as Worker;
scope.onmessage = ({ data }: MessageEvent<Job>) => {
  const steps = build(data);
  for (;;) {
    const s = steps.next();
    if (s.done) { scope.postMessage(s.value, [pack(s.value)]); return; }
  }
};
