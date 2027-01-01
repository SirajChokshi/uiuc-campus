import { awakeTimeout } from '../../../../core/awake.ts';
import * as THREE from 'three/webgpu';
import type { Assets } from '../../../../core/assets.ts';
import { levelFor, lightFor, type Entry } from './catalog.ts';
import type { Decoded, Job, Level, Stats } from './decode.ts';

const PATIENCE = 60000;

export interface Pano {
  entry: Entry;
  sky: THREE.DataTexture | null;
  light: THREE.DataTexture | null;
  v0: number;
  stats: Stats;
}

interface Task { job: Job; done(d: Decoded): void; fail(e: Error): void }

class Decoder {
  get down() { return this.broken; }
  private w: Worker | null = null;
  private broken = typeof Worker === 'undefined';
  private queue: Task[] = [];
  private busy: Task | null = null;
  private timer: (() => void) | undefined;

  run(job: Job): Promise<Decoded> {
    return new Promise((done, fail) => { this.queue.push({ job, done, fail }); this.pump(); });
  }

  private stop() { this.timer?.(); this.w?.terminate(); this.w = null; }

  private lose() {
    this.stop(); this.broken = true;
    const lost = [...(this.busy ? [this.busy] : []), ...this.queue.splice(0)];
    this.busy = null;
    for (const t of lost) t.fail(new Error('decoder unavailable'));
  }

  private start() {
    try {
      const w = (this.w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
      w.onmessage = (e: MessageEvent<{ out: Decoded; err?: string }>) => {
        const t = this.busy;
        this.timer?.();
        if (!t || w !== this.w) return;
        this.busy = null;
        if (e.data.err !== undefined || !e.data.out) t.fail(new Error(e.data.err ?? 'empty')); else t.done(e.data.out);
        this.pump();
      };
      w.onerror = (e) => { e.preventDefault(); this.lose(); };
      w.onmessageerror = () => this.lose();
    } catch { this.stop(); this.broken = true; }
  }

  private pump() {
    if (this.busy) return;
    this.timer?.();
    if (this.queue.length && !this.broken && !this.w) this.start();
    if (this.broken) { for (const t of this.queue.splice(0)) t.fail(new Error('decoder unavailable')); return; }
    const t = (this.busy = this.queue.shift() ?? null);
    if (!t) { if (this.w) { const t = setTimeout(() => this.stop(), 20000); this.timer = () => clearTimeout(t); } return; }
    this.timer = awakeTimeout(() => this.lose(), PATIENCE);
    try { this.w!.postMessage({ job: t.job }, [t.job.sky, t.job.light].filter((b): b is ArrayBuffer => !!b)); } catch { this.lose(); }
  }
}

function toTexture(l: Level, name: string, mips: boolean) {
  const t = new THREE.DataTexture(l.data, l.width, l.height, THREE.RGBAFormat, THREE.HalfFloatType);
  t.name = name;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.needsUpdate = true;
  return t;
}

const decoder = new Decoder();

interface Slot { entry: Entry; pano: Pano | null; ready: Promise<Pano | null>; used: number }

export class Library {
  readonly failed = new Set<Entry>();
  readonly slots = new Map<Entry, Slot>();
  private clock = 0;
  private assets: Assets;
  private size: { sky: number; light: number };
  private limit: number;
  private upload: (t: THREE.Texture) => void;

  constructor(assets: Assets, size: { sky: number; light: number }, limit: number, upload: (t: THREE.Texture) => void) {
    this.assets = assets; this.size = size; this.limit = limit; this.upload = upload;
  }

  get count() { return this.slots.size; }
  get loading() { return [...this.slots.values()].filter((s) => !s.pano).length; }

  peek(e: Entry): Pano | null {
    const s = this.slots.get(e);
    if (s?.pano) s.used = ++this.clock;
    return s?.pano ?? null;
  }

  load(e: Entry): Promise<Pano | null> {
    if (this.failed.has(e)) return Promise.resolve(null);
    let s = this.slots.get(e);
    if (!s && decoder.down) { this.failed.add(e); return Promise.resolve(null); }
    if (!s) {
      const slot: Slot = (s = { entry: e, pano: null, used: 0, ready: Promise.resolve(null) });
      slot.ready = this.fetch(e).then((p) => (slot.pano = p), () => {
        this.failed.add(e); this.slots.delete(e);
        return null;
      });
      this.slots.set(e, slot);
    }
    s.used = ++this.clock;
    return s.ready;
  }

  trim(keep: (e: Entry) => boolean) {
    const spare = [...this.slots.values()].filter((s) => s.pano && !keep(s.entry)).sort((a, b) => a.used - b.used);
    while (this.slots.size > this.limit && spare.length) {
      const s = spare.shift()!;
      s.pano!.sky?.dispose(); s.pano!.light?.dispose();
      this.slots.delete(s.entry);
    }
  }

  private async bytes(path: string) {
    let timer: (() => void) | undefined;
    const read = async () => {
      let r = await this.assets.fetch(path);
      for (let i = 1; i < 3 && (r.status === 429 || (r.status >= 502 && r.status <= 504)); i++) {
        await new Promise((ok) => setTimeout(ok, 700 * i * i));
        r = await this.assets.fetch(path);
      }
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.arrayBuffer();
    };
    try { return await Promise.race([read(), new Promise<never>((_, no) => { timer = awakeTimeout(() => no(new Error(`${path}: timed out`)), PATIENCE); })]); } finally { timer?.(); }
  }

  private async fetch(e: Entry): Promise<Pano> {
    const light = lightFor(e.levels, this.size.light), maxLight = this.size.light;
    let job: Job;
    if (e.indoor) job = { kind: 'indoor', sky: null, light: await this.bytes(light ?? levelFor(e.levels, maxLight).sky), dir: e.dir, disc: false, maxSky: maxLight, maxLight };
    else {
      const [sky, lit] = await Promise.all([this.bytes(levelFor(e.levels, this.size.sky).sky), light ? this.bytes(light).catch(() => null) : null]);
      job = { kind: 'sky', sky, light: lit, dir: e.dir, disc: e.light === 'sun' || e.light === 'moon' || (e.light === 'glow' && e.elev > 0), hidden: e.light === 'glow', cover: e.cover, maxSky: this.size.sky, maxLight, crisp: 0.6 };
    }
    const d = await decoder.run(job);
    if (e.indoor) {
      const t = toTexture(d.light, `hdri.${e.id}.light`, true);
      t.mapping = THREE.EquirectangularReflectionMapping;
      return { entry: e, sky: null, light: t, v0: d.v0, stats: d.stats };
    }
    if (!d.sky || !d.stats.clear) throw new Error(`${e.id}: no open sky`);
    const p: Pano = { entry: e, sky: toTexture(d.sky, `hdri.${e.id}`, false), light: null, v0: d.v0, stats: d.stats };
    this.upload(p.sky!);
    return p;
  }
}
