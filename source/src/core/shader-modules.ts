import { codeLength } from './hillclimb/sweep/sweep-heap-shaders.ts';

const KEEP = 400_000;

interface Stage { code: string; stage: string; name: string }
interface Holder { module: object; entryPoint: string }
interface Backend {
  isWebGPUBackend?: boolean;
  device?: { createShaderModule(d: { label: string; code: string }): object };
  get(stage: Stage): { module?: Holder };
  createProgram(stage: Stage): void;
  destroyProgram(stage: Stage): void;
}

export function trimShaderModules(renderer: unknown, keep = KEEP) {
  const b = (renderer as { backend?: Backend }).backend;
  if (!b?.isWebGPUBackend || !b.device || typeof b.createProgram !== 'function') return;
  const device = b.device, create = b.createProgram, destroy = b.destroyProgram;
  const live = new Map<Stage, { at: object | null }>();
  let chars = 0;

  const drop = (s: Stage) => {
    const h = live.get(s);
    if (!h) return;
    h.at = null; live.delete(s);
    chars -= codeLength(s);
  };
  const use = (s: Stage, h: { at: object | null }) => {
    if (live.delete(s)) { live.set(s, h); return; }
    live.set(s, h);
    chars += codeLength(s);
    for (const old of live.keys()) {
      if (chars <= keep || old === s) break;
      drop(old);
    }
  };

  b.createProgram = function (s) {
    create.call(this, s);
    const data = this.get(s), first = data.module;
    if (!first?.module) return;
    const h = { at: first.module as object | null };
    const label = s.stage + (s.name !== '' ? `_${s.name}` : '');
    use(s, h);
    data.module = {
      entryPoint: first.entryPoint,
      get module() {
        if (!h.at) { h.at = device.createShaderModule({ label, code: s.code }); }
        use(s, h);
        return h.at;
      },
    };
  };
  b.destroyProgram = function (s) { drop(s); destroy.call(this, s); };
}
