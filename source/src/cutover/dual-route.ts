
import { chooseQuality, parseQuality, QUALITIES, type Device } from '../core/quality.ts';
import { engineLearned } from './dual-learn.ts';
import type { Quality } from '../core/types.ts';

export type Client = 'old' | 'new';

export interface Settings {
  tiers: Quality[];
  auto: Quality;
  webgl: boolean;
  needs: { features: string[]; limits: Record<string, number> };
  patience: number;
}

export interface AdapterLike {
  info?: { vendor?: string; architecture?: string; description?: string; isFallbackAdapter?: boolean };
  isFallbackAdapter?: boolean;
  features?: { has(f: string): boolean };
  limits?: object;
}

export const FELL = 'commons-campus.dual-fell';
export const STARTING = 'commons-campus.dual-starting';
export const WEBGL = 'commons-campus.webgl';
const SAVE = 'commons-campus.save.v1';
export const RECORDERS = ['__startupPipes', '__wstreetCapture', '__wplanBake', '__gcBake'];
const OLD_ONLY = ['data', 'raw', 'noassets'];

export interface Ask {
  params: URLSearchParams;
  settings: Settings;
  box?: [number, number, number, number] | null;
  chosen?: Quality;
  mobile?: boolean;
  learned?(q: Quality): Quality;
  gpu: boolean;
  recorder?: boolean;
  stubbed?(a: AdapterLike): boolean;
  unshipped?: boolean;
  noCompile?: boolean;
  local(k: string): string | null;
  session(k: string): string | null;
  over?(params: URLSearchParams): boolean;
  adapter(): Promise<AdapterLike | null>;
  device(): Promise<Device>;
}

export interface Route {
  client: Client;
  why: string;
  tier?: Quality;
  auto?: boolean;
  fell?: string;
}

const old = (why: string, fell?: string): Route => ({ client: 'old', why, ...(fell && { fell }) });

export const isSoftware = (a: AdapterLike) => !!(a.info?.isFallbackAdapter ?? a.isFallbackAdapter) || /swiftshader|llvmpipe|lavapipe|software|basic render/i.test(`${a.info?.vendor} ${a.info?.architecture} ${a.info?.description}`);

const native = (f: unknown) => typeof f === 'function' && /\[native code\]\s*\}$/.test(Function.prototype.toString.call(f));
function replaced(o: object | undefined, k: string) {
  for (let p = o; p; p = Object.getPrototypeOf(p)) {
    const d = Object.getOwnPropertyDescriptor(p, k);
    if (d) return !native(d.get ?? d.value);
  }
  return false;
}

export function stubbed(a: AdapterLike, g: { __m?: { skipOn?: boolean }; __crashStub?: unknown; __lim?: unknown; GPUAdapter?: abstract new (...x: never[]) => object }) {
  if (g.__m?.skipOn || g.__crashStub || g.__lim) return true;
  if (!g.GPUAdapter || !(a instanceof g.GPUAdapter)) return true;
  return ['info', 'limits', 'features', 'isFallbackAdapter'].some((k) => replaced(a, k)) || ['vendor', 'architecture', 'isFallbackAdapter'].some((k) => replaced(a.info, k));
}

export function lacks(a: AdapterLike, needs: Settings['needs']): string {
  const f = needs.features.find((k) => !a.features?.has(k));
  if (f) return f;
  const L = (a.limits ?? {}) as Record<string, number | undefined>;
  return Object.keys(needs.limits).find((k) => !((L[k] ?? 0) >= needs.limits[k])) ?? '';
}

export const learnedIf = (q: Quality, to: Quality | undefined): Quality => engineLearned(q, to ? JSON.stringify({ q: to, at: Date.now() }) : null);

export function stepped(s: Settings, l: Quality = engineLearned(s.auto)): Quality {
  const floor = QUALITIES.find((t) => s.tiers.includes(t))!;
  return QUALITIES.indexOf(l) < QUALITIES.indexOf(floor) ? floor : l;
}

function savedAt(raw: string | null): [number, number] | null {
  try {
    const p = JSON.parse(raw ?? 'null')?.position;
    return p && Number.isFinite(p.x) && Number.isFinite(p.z) ? [p.x, p.z] : null;
  } catch { return null; }
}

export async function route(a: Ask): Promise<Route> {
  const { params: p, settings: s } = a, pin = p.get('client');
  const fell = a.session(FELL) || (a.session(STARTING) ? 'the tab stopped while starting' : '');
  if (fell) return old('fell back earlier in this tab', fell);
  if (a.unshipped) return old('no shipped data');
  if (pin === 'old') return old('asked for');
  if (a.recorder) return old('recording tool');
  if (a.noCompile) return old('compiling code refused');
  const only = OLD_ONLY.find((k) => p.has(k));
  if (only) return old(`?${only}`);

  const capture = p.has('capture');
  const asked = parseQuality(p.get('q')) ?? (capture ? undefined : a.chosen);
  const want = asked ?? (capture ? 'high' : undefined);
  const forced = pin === 'new';
  if (!forced && want && !s.tiers.includes(want)) return old(`tier ${want}`);
  if (!forced && capture && !asked) return old('capture');
  if (!forced && a.mobile) return old('mobile');

  const gl = p.has('webgl') || !a.gpu || (!p.has('webgpu') && !!a.session(WEBGL));
  const back = gl && a.gpu && !!a.over?.(p);
  if (gl && !back && !s.webgl) return old(a.gpu ? 'WebGL2' : 'no WebGPU');

  if (a.box && !forced && !p.has('cutbox')) {
    const at = p.get('at')?.split(',').map(Number);
    const spot = at ? [at[0], at[1]] : capture || p.has('fresh') ? null : savedAt(a.local(SAVE));
    const [x0, z0, x1, z1] = a.box;
    if (spot && (spot[0] < x0 || spot[1] < z0 || spot[0] > x1 || spot[1] > z1)) return old('outside the map');
  }

  const adapter = gl && !back ? null : await a.adapter().catch(() => null);
  if (!adapter && !s.webgl) return old('no WebGPU adapter');
  if (forced) return { client: 'new', why: 'asked for', tier: want ?? s.auto, auto: !want };
  if (want) {

    const miss = adapter && !isSoftware(adapter) && !a.stubbed?.(adapter) ? lacks(adapter, s.needs) : '';
    if (miss) return old(`adapter lacks ${miss}`);
    return { client: 'new', why: `tier ${want}`, tier: want, auto: false };
  }

  if (adapter) {
    if (isSoftware(adapter)) return old('software rendering');
    const miss = lacks(adapter, s.needs);
    if (miss) return old(`adapter lacks ${miss}`);
  }
  const d = await a.device();
  const usual = chooseQuality(d);
  if (d.mobile || usual !== 'high') return old(`automatic ${usual}`);
  const tier = stepped(s, (a.learned ? a.learned(s.auto) : engineLearned(s.auto)));
  return { client: 'new', why: tier === s.auto ? 'capable desktop' : `slowed to ${tier} before`, tier, auto: true };
}
