
import { cut, type Any } from './api.ts';

type Report = (name: string, e: unknown) => void;

export const MOST = 20;
const PARTS = new Set(['engine', 'inlight', 'compose', 'cutover']);
const UNDER: Record<string, string> = { door: 'inlight', gl: 'engine' };
const UNSUPPORTED = 'needs WebGPU';

const text = (e: unknown) => String((e as Error)?.message ?? e);

export function parse(e: unknown, indoors = false): [string, string] {
  const s = text(e), m = /^([a-z]+): ([\s\S]*)$/.exec(s);
  if (m && PARTS.has(m[1])) return [m[1], m[2]];
  if (m && Object.hasOwn(UNDER, m[1])) return [UNDER[m[1]], s];
  if (s.startsWith('hook ')) return [indoors ? 'inlight' : 'compose', s];
  return ['engine', s];
}

const gist = (name: string, s: string) => `${name}: ${s.split('\n')[0].replace(/https?:\/\/[^/\s]+/g, '').replace(/0x[0-9a-f]+|\d+/gi, '#').slice(0, 200)}`;

export class Forward {
  private report: Report;
  private indoors: () => boolean;
  private seen = new Set<string>();
  private held: [string, string][] | null = [];

  constructor(list: unknown[], report: Report, indoors: () => boolean = () => false) {
    this.report = report; this.indoors = indoors;
    const take = (e: unknown) => this.take(e);
    Object.defineProperty(list, 'push', {
      configurable: true, writable: true,
      value(this: unknown[], ...a: unknown[]) {
        const n = Array.prototype.push.apply(this, a);
        for (const e of a) take(e);
        return n;
      },
    });
    for (const e of list) take(e);
  }

  private take(e: unknown) {
    if (this.seen.size >= MOST) return;
    const [name, s] = parse(e, this.indoors()), k = gist(name, s);
    if (this.seen.has(k)) return;
    this.seen.add(k);
    if (this.held) this.held.push([name, s]); else this.report(name, s);
  }

  release(keep = true) {
    const held = this.held ?? [];
    this.held = null;
    if (keep) for (const [name, s] of held) this.report(name, s);
    else this.seen.clear();
  }
}

declare const __CUT_DEV__: boolean | undefined;
const DEV = typeof __CUT_DEV__ !== 'undefined' && !!__CUT_DEV__;

export interface Start {
  engine: unknown;
  errors: unknown[];
  webgpu: boolean;
}

export function refusal({ engine, errors, webgpu }: Start): string | null {
  if (engine) return null;
  const why = errors.map(text).findLast((e) => e.startsWith('engine: '))?.slice(8);
  if (!webgpu && (why === undefined || why === UNSUPPORTED)) return null;
  return `the scenery engine did not start: ${why ?? 'no reason given'}`;
}

export async function lacking(url: (p: string) => string, get: (u: string) => Promise<Response> = fetch): Promise<string | null> {
  for (const [file, what] of [['rt/embed.js', 'engine code'], ['data/world.json', 'scenery data']]) {
    let r: Response;
    try { r = await get(url(file)); } catch { return null; }
    void r.body?.cancel().catch(() => {});
    if (r.status === 404 || r.status === 410 || (r.ok && /text\/html/.test(r.headers.get('content-type') ?? ''))) return `this build has no ${what}`;
    if (!r.ok) return null;
  }
  return null;
}

const released = () => !!(globalThis as Any).__dual || (typeof document !== 'undefined' && !!document.querySelector('meta[name="gc-ship"]'));

let forward: Forward | null = null;

export function forwardErrors(report: Report) {
  forward = new Forward((cut.notes.errors ??= []), report, () => {
    const app = cut.engine?.app, env: Any = cut.ctx?.services?.env;
    return !!(app?.solo || env?.within);
  });
}

export async function requireEngine(ctx: { renderer: unknown; asset(p: string): string }, dev = DEV) {
  const be = (ctx.renderer as Any)?.backend, errors: unknown[] = (cut.notes.errors ??= []);
  const why = refusal({ engine: cut.engine, errors, webgpu: !!be?.isWebGPUBackend && !!be.device });
  if (why) {
    const none = dev && !released() ? await lacking((p) => new URL(ctx.asset(`slate/${p}`), location.href).href) : null;
    if (!none) throw new Error(why);
    cut.notes.gatefail = { engineless: none };
    errors.length = 0;
    console.info(`[gatefail] ${none}; running without scenery`);
  }
  forward?.release(!!cut.engine);
}
