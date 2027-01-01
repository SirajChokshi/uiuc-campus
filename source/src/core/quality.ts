import type { Quality } from './types.ts';

export const QUALITIES: Quality[] = ['low', 'medium', 'high', 'ultra'];
const RES: Record<Quality, [number, number]> = { low: [1, 1.1], medium: [1.5, 1.7], high: [2, 2.6], ultra: [2, 5] };
const KEY = 'commons-campus.quality.v1', CHOSEN = 'commons-campus.quality.chosen.v1';

export const parseQuality = (q: string | null) => QUALITIES.find((x) => x === q);

export function pixelRatio(q: Quality, w: number, h: number, dpr: number, scale = 1) {
  const [maxDpr, mp] = RES[q];
  return Math.min(dpr || 1, maxDpr, Math.sqrt((mp * 1e6) / Math.max(1, w * h))) * scale;
}

export interface Device { gpu: string; mobile: boolean; memory?: number; cores?: number; software?: boolean; webgpu: boolean }

export function chooseQuality(d: Device): Quality {
  const g = d.gpu.toLowerCase();
  if (d.software || /swiftshader|llvmpipe|softpipe|basic render/.test(g)) return 'low';
  if ((d.memory ?? 8) <= 2 || /mali-[4t]|adreno[^\d]*[3-5]\d\d/.test(g)) return 'low';
  if (d.mobile || (d.memory ?? 8) <= 4 || (d.cores ?? 8) <= 2) return 'medium';
  if (/intel/.test(g) && !/arc.*(a7|b5|b7)|xe2|xe3/.test(g)) return 'medium';
  if (/radeon.*(vega|[68]\d0m|\(tm\) graphics)|\bmx\s?\d{3}|gtx\s?\d{3}\b|gtx\s?10[35]0|gcn-/.test(g)) return 'medium';
  return 'high';
}

export async function probeDevice(webgpu: boolean): Promise<Device> {
  const nav = navigator as unknown as Omit<Navigator, 'gpu'> & { deviceMemory?: number; gpu?: { requestAdapter(o: object): Promise<{ info?: { vendor: string; architecture: string; description: string; device: string; isFallbackAdapter?: boolean }; isFallbackAdapter?: boolean } | null> } };
  const d: Device = { gpu: '', mobile: /android|iphone|ipad|mobile/i.test(nav.userAgent) || (/mac/i.test(nav.userAgent) && nav.maxTouchPoints > 1), memory: nav.deviceMemory, cores: nav.hardwareConcurrency, webgpu: false };
  let name = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {   }
  if (webgpu && nav.gpu) try {
    const a = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (a) {
      d.webgpu = true;
      d.software = !!(a.info?.isFallbackAdapter ?? a.isFallbackAdapter);
      const i = a.info;
      if (i && (!name || /^(webkit webgl|mozilla|generic)/i.test(name))) name = [i.vendor, i.architecture, i.description].filter(Boolean).join(' ');
    }
  } catch {   }
  d.gpu = name;
  return d;
}

export function chosenQuality(): Quality | undefined {
  try { return parseQuality(localStorage.getItem(CHOSEN)); } catch { return undefined; }
}
export function storeQuality(q: Quality | undefined) {
  try { if (q) localStorage.setItem(CHOSEN, q); else localStorage.removeItem(CHOSEN); } catch {   }
}

const HOUR = 3_600_000;
export const HOLD = 3 * HOUR, HOLD_MOST = 24 * HOUR;
export const QUIET = 72 * HOUR;

interface Learned { q: Quality; at: number; n: number }
const rank = (q: Quality) => QUALITIES.indexOf(q);
const holdOf = (n: number) => Math.min(HOLD_MOST, HOLD * 2 ** n);

function readLearned(key: string, now: number): Learned | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Learned> | null;
    const q = parseQuality(s?.q ?? null);
    if (!s || !q || !Number.isFinite(s.at) || s.at! > now + HOUR) return null;
    const l = { q, at: s.at!, n: Number.isInteger(s.n) && s.n! > 0 ? Math.min(s.n!, 8) : 0 };
    return now < l.at + holdOf(l.n) + QUIET ? l : null;
  } catch { return null; }
}
const holds = (l: Learned, now: number) => now < l.at + holdOf(l.n);

export function learnedQuality(q: Quality, now = Date.now(), key = KEY): Quality {
  const l = readLearned(key, now);
  return l && holds(l, now) && rank(l.q) < rank(q) ? l.q : q;
}

export function rememberLower(q: Quality, now = Date.now(), key = KEY) {
  const i = rank(q);
  if (i <= 0) return;
  const l = readLearned(key, now);
  if (l && holds(l, now) && rank(l.q) < i) return;
  try { localStorage.setItem(key, JSON.stringify({ q: QUALITIES[i - 1], at: now, n: l ? Math.min(l.n + 1, 8) : 0 })); } catch {   }
}

export class DynamicResolution {
  scale = 1;
  starved = 0;
  private n = 0; private late = 0; private sum = 0; private cpu = 0; private calm = 0; private hold = 6; private wait = 4; private sinceUp = 99;
  private target = 1000 / 60;
  private from = 0;
  private crawl = 0;
  private floor: number;
  constructor(floor = 0.6) { this.floor = floor; }

  frame(ms: number, cpuMs: number) {
    if (!(ms > 0)) return false;
    if (ms > 250) {
      if (ms > 5000 || ++this.crawl < 3) return false;
      ms = Math.min(ms, 1000); cpuMs = Math.min(cpuMs, ms);
    } else this.crawl = 0;
    if (this.wait > 0) { this.wait -= ms / 1000; return false; }
    this.n++; this.sum += ms; this.cpu += cpuMs; if (ms > this.target * 1.2) this.late++;
    if (this.sum < 1500 || (this.crawl && this.n < 3)) return false;
    const avg = this.sum / this.n, cpu = this.cpu / this.n, secs = this.sum / 1000;
    const late = this.late / this.n;
    this.n = this.sum = this.cpu = this.late = 0;
    this.sinceUp += secs;
    if (avg < 25) this.target = 1000 / 60;
    if (avg > this.target * 1.2 && late > 0.5 && cpu < avg * 0.7) {
      this.calm = 0;
      if (this.from && this.scale <= 0.81 && Math.abs(avg - this.from) < 1 && Math.abs(avg - 33.3) < 2.5) { this.target = 1000 / 30; this.scale = 1; this.from = 0; return true; }
      if (this.scale <= this.floor + 1e-6) { if (avg > this.target * 1.5) this.starved += secs; return false; }
      if (this.scale === 1) this.from = avg;
      if (this.sinceUp < 8) this.hold = Math.min(120, this.hold * 2);
      this.scale = Math.max(this.floor, this.scale - (avg > this.target * 1.6 ? 0.2 : 0.1));
      return true;
    }
    this.starved = Math.max(0, this.starved - secs / 2);
    if (avg < this.target * 1.1 && this.scale < 1 && (this.calm += secs) > this.hold) {
      this.calm = 0; this.sinceUp = 0; this.from = 0;
      this.scale = Math.min(1, this.scale + 0.05);
      return true;
    }
    return false;
  }
}

const THIRTY = 1000 / 30;
const recost = (from: number, to: number) => 1 / 3 + (2 / 3) * (to / from) ** 2;
const hundredths = (k: number) => Math.round(k * 100) / 100;
const SLOW = THIRTY * 1.45;
const SLOW_WAIT = 12;
const EASED = THIRTY * 1.2;
const DRAG_WAIT = 25, TRIAL = 5;
const RELUCTANT = [1, 3, 24, 48];
const RETURN_WAIT = 12, MID_WAIT = 30, RECHECK = 90;
const AGAIN = [0, 150, 480, 1200];
const CRAWL = THIRTY * 2;

interface Upscaler { setRenderScale?(k: number): void; minRenderScale?: number }

export function resolutionFor(q: Quality, params: URLSearchParams, live: boolean): Resolution | null {
  const asked = params.get('dynres');
  if (!live && asked === null) return null;
  const d = q === 'ultra' ? new SharpResolution() : new DynamicResolution(), pin = Number(asked);
  if (pin >= 0.5 && pin <= 1) { d.scale = pin; d.frame = () => false; }
  return wire(d);
}

interface Link { env?: Upscaler; resize(): void; sent: number }
const links = new WeakMap<DynamicResolution, Link>();

export type Resolution = DynamicResolution & {
  link(env: object | undefined, resize: () => void): void;
  apply(): number;
  feed(ms: number, cpuMs: number): number;
};

const upscaling = (l: Link | undefined) => typeof l?.env?.setRenderScale === 'function';

function apply(d: DynamicResolution, l: Link) {
  if (!upscaling(l)) return d.scale;
  if (d.scale !== l.sent) l.env!.setRenderScale!((l.sent = d.scale));
  return 1;
}

function wire(d: DynamicResolution): Resolution {
  const l: Link = { resize: () => {}, sent: 1 };
  links.set(d, l);
  return Object.assign(d, {
    apply: () => apply(d, l),
    link(env: object | undefined, resize: () => void) {
      l.env = env as Upscaler | undefined; l.resize = resize;
      if (d instanceof SharpResolution) d.sync();
      if (apply(d, l) < 1) resize();
    },
    feed(ms: number, cpuMs: number) { if (d.frame(ms, cpuMs)) l.resize(); return d.scale; },
  });
}

export class SharpResolution extends DynamicResolution {
  get budget() { return THIRTY; }
  upscaled = false;
  soft = 0.85;
  private hard = 0.6;
  private age = 0; private settle = 4; private crawling = 0;
  private count = 0; private total = 0; private work = 0; private long1 = 0; private long2 = 0; private long3 = 0;
  private missed = 0; private owed = 0; private seen = 0; private seenWork = 0; private steady = 0; private resting = 0;
  private worst = 2; private patience = 1; private raised = -99; private prior = 1;
  private top = 0; private before = 0; private beforeWork = 0; private probing = false; private watched = 0;
  private blocked = 0; private backoff = 45;
  private heavy = 0; private eased = 0; private doubt = 1; private back = -99; private backFrom = 1;
  private drag = 0; private weighed = 0; private level = 0; private reluctance = 0;
  private trying = 0; private tried = 0; private after = 0; private low = 0; private lowCost = 0;
  private kept = false; private held = false; private gain = 1; private limit = 0; private spare = false; private miss = 0;
  private origin = 0; private originCost = 0; private originAt = 0;
  private sunk = 0; private credit = 0;

  sync() {
    const l = links.get(this);
    if (!this.upscaled && upscaling(l)) this.follow(l!.env!.minRenderScale);
  }

  follow(floor = 0.75) {
    this.upscaled = true;
    this.soft = floor > 0 ? hundredths(Math.min(1, Math.max(0.5, floor))) : 0.75;
    this.hard = Math.min(0.6, this.soft);
  }

  override frame(ms: number, cpuMs: number) {
    if (!this.judge(ms, cpuMs)) return false;
    const l = links.get(this);
    if (!l || !upscaling(l)) return true;
    apply(this, l);
    return false;
  }

  private judge(ms: number, cpuMs: number) {
    if (!(ms > 0) || ms > 5000) return false;
    if (ms > 250) { if (++this.crawling < 3) return false; ms = Math.min(ms, 1000); } else this.crawling = 0;
    this.age += ms / 1000;
    if (this.age < this.settle) return false;
    this.count++; this.total += ms; this.work += Math.min(cpuMs, ms);
    if (ms > this.long1) { this.long3 = this.long2; this.long2 = this.long1; this.long1 = ms; }
    else if (ms > this.long2) { this.long3 = this.long2; this.long2 = ms; }
    else if (ms > this.long3) this.long3 = ms;
    if (this.total < 1000 || this.count < 4) return false;
    const secs = this.total / 1000, raw = this.total / this.count, most = this.long3 + 18;
    const cut = (this.long1 > most ? this.long1 - this.long3 : 0) + (this.long2 > most ? this.long2 - this.long3 : 0);
    const avg = this.count < 15 ? raw : (this.total - cut) / this.count;
    const cpu = this.work / this.count;
    this.count = this.total = this.work = this.long1 = this.long2 = this.long3 = 0;
    this.sync();
    const miss = avg > THIRTY * 1.02, low = this.scale <= this.soft + 1e-6;
    if (this.probing) this.watched += secs;
    if (this.probing && miss && this.watched < 1.8) return false;
    if (this.probing && !miss && this.scale < this.soft - 1e-6) { this.probing = false; this.top = 0; }
    if (low && !this.probing) {
      if (miss || this.trying || this.scale < this.soft - 1e-6) return this.reserve(avg, cpu, secs);
      this.heavy = Math.max(0, this.heavy - secs);
      this.weigh(avg, secs);
    }
    return miss ? this.lower(avg, cpu, raw, secs) : this.raise(avg, secs);
  }

  private lower(avg: number, cpu: number, raw: number, secs: number) {
    this.steady = 0;
    if (this.age < this.blocked) return false;
    const grave = avg > THIRTY * 1.4, easy = this.upscaled;
    if (this.probing) {

      const defer = Math.abs(this.scale - this.soft) < 1e-6 && this.top - this.soft < 0.19 && avg > EASED;
      if (!defer && avg > this.before * 0.95 && cpu > this.beforeWork * 0.9) return this.undo();
      this.probing = false; this.missed = this.owed = 0;
      if (this.scale - this.hard >= 0.1 || this.scale >= this.soft - 1e-6) { this.top = this.scale; this.before = avg; }
      return false;
    }
    const unsure = cpu > raw * 0.75;
    const failed = this.age - this.raised < 12 && this.prior < this.scale;
    const defer = unsure && avg > EASED && this.scale - this.soft < 0.19;
    const probe = unsure && this.top === 0 && !failed && !defer;
    if (probe && this.scale - this.soft < 0.08) return false;
    this.owed += avg > THIRTY * 1.08 || failed ? secs : secs / 1.6;
    this.missed += secs; this.seen += avg * secs; this.seenWork += cpu * secs;
    let need = easy ? (avg > THIRTY * 1.1 ? 1 : 1.8) : grave ? 1.8 : 3.5;
    if (failed) need = this.upscaled || grave ? 1 : 1.8;
    else if (probe) need += easy ? 1 : 2;
    if (this.owed < need) return false;
    const mean = this.seen / this.missed, meanWork = this.seenWork / this.missed;
    this.missed = this.owed = this.seen = this.seenWork = 0;
    if (failed) {
      this.patience = Math.min(9, this.patience * 3); this.raised = -99; this.worst = this.scale;
      return this.move(Math.max(this.soft, this.prior));
    }
    this.worst = this.scale;
    if (this.top === 0) {
      this.top = this.origin = this.scale; this.before = this.originCost = mean; this.beforeWork = meanWork; this.originAt = this.age;
      if (probe) {
        this.probing = true; this.watched = 0;
        return this.move(Math.max(this.soft, this.scale - 0.2));
      }
    }
    let to = this.scale - 0.1;
    if (easy) {
      while (to > this.soft && to > this.scale - 0.19 && mean * recost(this.scale, to) > THIRTY) to -= 0.05;
    } else if (grave || defer || mean * recost(this.scale, to) > THIRTY * 1.1) to -= 0.1;
    return this.move(Math.max(this.soft, to));
  }

  private reserve(avg: number, cpu: number, secs: number) {
    const below = this.scale < this.soft - 1e-6, bottom = this.scale <= this.hard + 1e-6;
    if (this.trying) return this.verdict(avg, secs);
    this.weigh(avg, secs);
    if (!below) {
      this.kept = false;
      if (this.drag >= DRAG_WAIT * RELUCTANT[this.reluctance] && avg <= SLOW && this.level > EASED && this.level <= SLOW && this.age >= this.blocked && this.hard < this.soft - 0.04) {
        this.trying = 1; this.tried = this.after = 0; this.top = 0; this.before = this.level; this.back = -99;
        this.low = Math.max(this.hard, this.scale - 0.2);
        return this.move(this.low);
      }
    }
    const failed = this.age - this.back < (this.held ? 25 : this.spare ? 8 : 15) && this.backFrom < this.scale;
    const bar = failed && this.held ? this.limit : below || failed ? EASED : SLOW;
    if (avg > bar) {
      this.steady = 0; this.eased = Math.max(0, this.eased - 2 * secs);
      if (this.age < this.blocked) return false;
      if (bottom && avg > THIRTY * 1.3) {
        this.starved += secs;
        if (avg > CRAWL) { const pay = Math.min(this.credit, secs); this.starved += pay; this.credit -= pay; }
      } else if (!bottom && avg > CRAWL) this.sunk += secs;
      this.heavy += secs * Math.min(1.5, avg / bar);
      this.missed += secs; this.seen += avg * secs; this.seenWork += cpu * secs;
      if (this.heavy < (below || failed ? SLOW_WAIT / 2 : SLOW_WAIT)) return false;
      const mean = this.seen / this.missed, meanWork = this.seenWork / this.missed;
      this.heavy = this.missed = this.owed = this.seen = this.seenWork = 0;
      if (failed) {
        this.doubt = Math.min(AGAIN.length, this.doubt + 1); this.miss = this.lowCost; this.back = -99; this.kept = this.held;
        if (this.kept) this.measure(this.scale, mean, this.backFrom, this.lowCost);
        return this.move(this.backFrom);
      }
      if (bottom) {
        if (this.top > 0) {
          const whole = this.origin > this.top && this.age - this.originAt < 60 && mean <= this.originCost * 0.94;
          if (mean > this.before * 0.94 && !whole) return this.undo();
          if (mean > CRAWL) this.credit = Math.min(10, this.sunk);
        }
        this.top = this.sunk = 0;
        return false;
      }
      if (!below) {
        this.top = this.scale; this.before = mean; this.beforeWork = meanWork;
        if (meanWork > mean * 0.75) {
          this.probing = true; this.watched = 0;
          return this.move(Math.max(this.hard, this.scale - 0.2));
        }
      }
      return this.move(this.scale - this.hard < 0.2 ? this.hard : this.scale - 0.15);
    }
    this.heavy = Math.max(0, this.heavy - secs);
    const left = Math.max(0, this.missed - secs);
    if (this.missed > 0) { const k = left / this.missed; this.seen *= k; this.seenWork *= k; this.owed *= k; this.missed = left; }
    this.starved = Math.max(0, this.starved - secs / 2);
    this.sunk = this.credit = 0;
    if (!below) { this.steady = 0; return false; }
    const mid = avg > THIRTY * 1.05 && !this.kept;
    if (!mid) this.top = 0;
    const clear = avg < THIRTY * 0.9 && avg * recost(this.scale, Math.min(this.soft, this.scale + 0.1)) < SLOW * 0.85;
    const again = AGAIN[this.doubt - 1], wary = again && this.level > this.miss * 0.8 ? again : 0;
    let wait: number;
    if (this.kept) {
      const guess = this.level * this.rise();
      this.limit = Math.max(THIRTY * 1.02, Math.min(EASED, (this.level + guess) / 2));
      wait = avg < THIRTY * 0.9 && guess < this.limit * 0.95 ? Math.max(8, wary) : again ? again * 4 : RECHECK;
    } else wait = clear ? Math.max(4, wary) : Math.max(mid ? MID_WAIT : RETURN_WAIT, again);
    if ((this.eased += (4 * secs) / wait) < 4) return false;
    this.spare = !this.kept && clear && avg * recost(this.scale, this.soft) < SLOW * 0.85;
    this.back = this.age; this.backFrom = this.scale;
    this.held = this.kept;
    this.lowCost = this.level;
    return this.move(this.soft);
  }

  private measure(from: number, high: number, to: number, cost: number) {
    if (from - to < 0.04 || !(cost > 0)) return;
    this.gain = Math.max(1, high / cost) ** (Math.log(this.soft / to) / Math.log(from / to));
    this.low = to;
  }

  private rise() { return this.gain ** (Math.log(this.soft / this.scale) / Math.log(this.soft / this.low)); }

  private weigh(avg: number, secs: number) {
    this.level += (avg - this.level) * Math.min(1, secs / Math.min(10, this.weighed += secs));
    this.drag = Math.max(0, this.drag + (this.level > EASED ? secs : -secs));
  }

  private verdict(avg: number, secs: number) {
    this.tried += secs; this.after += avg * secs;
    if (this.tried < TRIAL) return false;
    const cost = this.after / this.tried;
    this.tried = this.after = 0;
    if (this.trying === 1) {
      this.lowCost = cost;
      this.trying = cost < this.before * 0.9 ? 2 : 0;
      if (!this.trying) this.futile();
      return this.move(this.soft);
    }
    this.trying = 0;
    if (this.lowCost < cost * 0.9) {
      this.kept = true; this.reluctance = 0;
      this.measure(this.soft, Math.min(this.before, cost), this.low, this.lowCost);
      return this.move(this.low);
    }
    this.futile();
    this.drag = this.level = this.weighed = 0;
    return false;
  }

  private futile() { this.reluctance = Math.min(RELUCTANT.length - 1, this.reluctance + 1); }

  private undo() {
    const to = this.top;
    if (this.scale < this.soft - 1e-6) this.futile();
    this.top = this.sunk = this.credit = 0; this.probing = false; this.worst = 2; this.starved = 0; this.back = -99; this.kept = false;
    this.blocked = this.age + this.backoff; this.backoff = Math.min(360, this.backoff * 2);
    return this.move(to);
  }

  private raise(avg: number, secs: number) {
    this.probing = false; this.top = this.sunk = this.credit = 0;
    const left = Math.max(0, this.missed - secs);
    if (this.missed > 0) { const k = left / this.missed; this.seen *= k; this.seenWork *= k; this.owed *= k; this.missed = left; }
    this.starved = Math.max(0, this.starved - secs / 2);
    if ((this.resting += secs) > 400) { this.patience = Math.max(1, this.patience / 2); this.doubt = 1; this.reluctance = 0; this.worst = 2; this.resting = 0; }
    if (this.scale >= 1) return false;
    this.steady += secs;
    let to = Math.min(1, this.scale + 0.1);
    const roomy = avg * recost(this.scale, to) < THIRTY * 0.95;
    const known = to > this.worst - 1e-6;
    const wait = roomy ? 4 * Math.sqrt(this.patience) : known ? (this.upscaled ? 30 : 45) * this.patience : this.upscaled ? 8 : 12;
    if (this.steady < wait || avg > THIRTY * 1.01) return false;
    if (roomy) {
      this.worst = 2;
      while (to < 1 && avg * recost(this.scale, to + 0.1) < THIRTY * 0.8) to = Math.min(1, to + 0.1);
    }
    this.raised = this.age; this.prior = this.scale;
    return this.move(to);
  }

  private move(to: number) {
    this.scale = hundredths(to);
    this.settle = this.age + 0.5;
    this.missed = this.owed = this.seen = this.seenWork = this.steady = this.resting = this.heavy = this.eased = this.drag = this.level = this.weighed = 0;
    return true;
  }
}
