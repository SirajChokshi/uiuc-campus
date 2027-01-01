
import type { AheadMemory, AheadNet } from '../core/hillclimb/walkin-ahead-host.ts';
import { memcap, type Budget } from '../core/memcap/index.ts';
import type { Any } from './api.ts';

const MB = 1 << 20;
export const FROM = 0.9, TO = 1;
const BOTH = 0.92;
export const PER_PIXEL = 85, SHADOWS = 80 * MB;

export const strain = (n: number, soft: number, hard: number) => (n > soft ? Math.max(0.01, Math.min(1, (n - soft) / Math.max(1, hard - soft))) : 0);

export function memoryOf(owed: () => number, fallback: () => { cpu: number; gpu: number }, B: Budget = memcap): AheadMemory {
  const read = () => {
    const u = B.active ? B.measure() : fallback(), L = B.limits;
    return { cpu: u.cpu, gpu: u.gpu + owed(), cpuSoft: L.cpu.soft * FROM, cpuHard: L.cpu.soft * TO, gpuSoft: L.gpu.soft * FROM, gpuHard: L.gpu.soft * TO };
  };
  return {
    read, owed,
    pressure() {
      const m = read(), both = B.limits.total * BOTH;
      const p = Math.max(strain(m.cpu, m.cpuSoft, m.cpuHard), strain(m.gpu, m.gpuSoft, m.gpuHard), strain(m.cpu + m.gpu, both * FROM, both * TO));
      return B.active && B.phase !== 'boot' && (B.level !== 'calm' || B.tight()) ? Math.max(p, 0.5) : p;
    },
  };
}

export const OWN = 40, ALL = 700;
const CELLS = 12, RATE = 1.5;
const LOOK = 1000;

export class Minute {
  private seen: [number, number][] = [];
  note(t: number, total: number) {
    this.seen.push([t, total]);
    while (this.seen.length > 2 && t - this.seen[1][0] >= 60000) this.seen.shift();
  }
  over(ms = 60000) {
    const s = this.seen;
    if (s.length < 2) return 0;
    const [t, n] = s[s.length - 1];
    let i = s.length - 1;
    while (i > 0 && t - s[i][0] < ms) i--;
    return Math.max(0, n - s[i][1]);
  }
}

export function netOf(engine: () => Any, packs: () => Any, now: () => number = () => performance.now()): AheadNet {
  const asked = new Minute(), got = new Minute();
  let at = -Infinity, busy = false, page = 0;
  const look = () => {
    const t = now();
    if (t - at < LOOK) return;
    at = t;
    const sent: number[] | undefined = packs()?.sent, wall = Date.now();
    page = 0;
    if (Array.isArray(sent)) for (let i = sent.length - 1; i >= 0 && wall - sent[i] < 60000; i--) page++;
    const E = engine();
    if (!E) { busy = false; return; }
    try {
      const L = E.app?.loader?.stats?.() ?? {};
      asked.note(t, L.requests ?? 0); got.note(t, (L.fetchedMB ?? 0) * 1e6);
      const cells = E.pending?.() ?? 0, opening = L.opening?.phase;
      busy = cells >= CELLS || got.over(3000) > RATE * 3e6 || (opening !== undefined && opening !== 'done');
    } catch { busy = false; }
  };
  return { own: OWN, all: ALL, busy: () => { look(); return busy; }, requests: () => { look(); return page + asked.over(); } };
}

export const targetsFor = (w: number, h: number) => Math.min(800 * MB, w * h * PER_PIXEL + SHADOWS);
