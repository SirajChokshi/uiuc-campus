
import type { V3 } from '../../../core/physics.ts';
import { VoiceGlides } from '../slim/gather-glide.ts';

const PANNER = ['positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ'] as const;
const LISTENER = ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'] as const;

const able = (p: AudioParam | undefined) => p?.automationRate === 'a-rate' || p?.automationRate === 'k-rate';

function perBlock<T>(o: T | undefined, keys: readonly (keyof T)[]) {
  if (!o) return false;
  for (const k of keys) if (!able(o[k] as AudioParam | undefined)) return false;
  try { for (const k of keys) (o[k] as AudioParam).automationRate = 'k-rate'; } catch { return false; }
  return true;
}

export function paceOf(share: number, span: number) {
  const k = -Math.log(1 - share) / span, n = Math.round(k);
  return n >= 1 && n <= 6 && Math.abs(k - n) < 0.1 ? n : 0;
}

async function measure(): Promise<number> {
  try {
    if (typeof OfflineAudioContext !== 'function') return 0;
    const rate = 24000, len = 0.25, tau = 0.5, ac = new OfflineAudioContext(2, rate * len, rate), p = ac.createPanner();
    if (!perBlock(ac.listener, LISTENER) || !perBlock(p, PANNER)) return 0;
    const src = ac.createBufferSource();
    src.buffer = ac.createBuffer(1, 128, rate); src.loop = true;
    src.connect(p).connect(ac.destination); src.start(0);
    p.positionX.setTargetAtTime(100, 0, tau);
    await ac.startRendering();
    return paceOf(p.positionX.value / 100, len / tau);
  } catch { return 0; }
}

let pace = 0, asked: Promise<number> | null = null;
export const learnPace = () => (asked ??= measure().then((k) => (pace = k)));
export function setPace(k: number) { pace = k; }

const ready = new WeakMap<BaseAudioContext, boolean>();
function listenerReady(ac: BaseAudioContext) {
  let r = ready.get(ac);
  if (r === undefined) ready.set(ac, (r = perBlock(ac.listener, LISTENER)));
  return r;
}

class BlockGlides extends VoiceGlides {
  private k = 0;
  move(p: PannerNode, v: V3, t: number, tau: number) {
    if (!this.k && pace) this.k = listenerReady(p.context) && perBlock(p, PANNER) ? pace : -1;
    super.move(p, v, t, this.k > 0 ? tau * this.k : tau);
  }
}

export function glidesFor(): VoiceGlides {
  if (!asked) void learnPace();
  return new BlockGlides();
}
