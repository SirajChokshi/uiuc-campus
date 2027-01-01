import * as THREE from 'three/webgpu';
import type { LeanRelief } from '../../gltf.ts';
import type { CloseLook, CloseSource, Part } from '../../library.ts';
import { sizeFor, type Recipe } from '../../pixels.ts';
import { imageSize, sharperAt } from '../../realism/sctrees-size.ts';

interface Surface { name: string; cut: boolean; cutoff: number; image?: { src: string | THREE.Texture; wrap: [THREE.Wrapping, THREE.Wrapping] }; relief?: LeanRelief }
interface Plan { surfaces: Surface[]; tex: number; swapped: (name: string) => boolean }
const plans = new WeakMap<CloseSource, Plan>();

export function planClose(src: CloseSource, surfaces: Surface[], tex: number, swap: Record<string, string>) {
  plans.set(src, { surfaces, tex, swapped: (n) => !!swap[n] });
  return src;
}

const bytes = (w: number, h: number) => (w > 1 ? Math.round((w * h * 16) / 3) : 0);

export class Sizes {
  private known = new Map<string, Promise<[number, number] | null>>();
  of(path: string, read: (p: string) => Promise<Blob>) {
    let s = this.known.get(path);
    if (!s) {
      s = read(path).then(async (b) => imageSize(new Uint8Array(await b.slice(0, 65536).arrayBuffer())) ?? imageSize(new Uint8Array(await b.arrayBuffer())));
      s.catch(() => this.known.delete(path));
      this.known.set(path, s);
    }
    return s;
  }
}

export async function costOf(src: CloseSource, now: Part[], look: CloseLook, sizes: Sizes, read: (p: string) => Promise<Blob>, keyOf: (t: THREE.Texture) => string | THREE.Texture) {
  const plan = plans.get(src);
  if (!plan || plan.surfaces.length !== now.length) return null;
  const out = new Map<string, number>();
  for (let i = 0; i < now.length; i++) {
    const m = plan.surfaces[i], p = now[i], img = p.map.image as { width: number; height: number }, held = Math.max(img.width, img.height);
    const file = m.image?.src, was = m.cut ? (held > 1 ? Math.min(plan.tex, held) : plan.tex) : 512;
    const tex = m.cut ? look.tex : look.bark ?? look.tex;
    if (typeof file === 'string' && !plan.swapped(m.name) && held > 1 && tex > was) {
      const recipe: Recipe = m.cut ? { max: tex, cut: m.cutoff, most: 4, calm: true } : { max: tex };
      const k = keyOf(p.map);
      if (typeof k !== 'string') return null;
      const s = await sizes.of(file, read);
      if (!s) return null;
      if (sharperAt(s, was, tex)) out.set(`${file}|live|${JSON.stringify(recipe)}|${m.image!.wrap}`, bytes(sizeFor(s[0], tex), sizeFor(s[1], tex)));
    }
    const r = m.relief;
    if (r) {
      const rr = { max: m.cut ? look.leaf ?? look.relief : look.relief, scale: r.scale, ao: r.aoK, rough: r.rough ? r.roughK ?? 1 : undefined };
      let w = 0, h = 0;
      for (const f of [r.bump, r.ao, r.rough]) {
        if (!f) continue;
        const s = await sizes.of(f, read);
        if (!s) return null;
        const a = sizeFor(s[0], rr.max), b = sizeFor(s[1], rr.max);
        if (a * b > w * h) { w = a; h = b; }
      }
      out.set(`live|relief|${JSON.stringify(rr)}|${r.clamp}|${r.bump}|${r.ao}|${r.rough}`, bytes(w, h));
    }
  }
  return out;
}
