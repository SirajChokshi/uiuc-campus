
import { countDecoded, uncounted } from '../../bitmap-counter.ts';

type Done = (img: ImageBitmap | undefined) => void;

const toText = Function.prototype.toString;

export const isNative = (f: unknown) => typeof f === 'function' && /^function createImageBitmap\(\) \{\s*\[native code\]\s*\}$/.test(toText.call(f));

export const mayLeave = (f: unknown) => isNative(uncounted(f));

export function resizedDecoder(start: (() => Worker) | null, usable: (f: unknown) => boolean = mayLeave) {
  let w: Worker | null = null, next = 0;
  const jobs = new Map<number, Done>();

  const drop = () => {
    start = null;
    w?.terminate();
    w = null;
    const left = [...jobs.values()];
    jobs.clear();
    for (const done of left) done(undefined);
  };

  const open = () => {
    if (w || !start) return w;
    try { w = start(); } catch { drop(); return null; }
    w.onmessage = ({ data: { id, img } }: MessageEvent<{ id: number; img?: ImageBitmap }>) => {
      const done = jobs.get(id);
      jobs.delete(id);
      if (img) countDecoded(img);
      if (done) done(img); else img?.close();
    };
    w.onerror = (e) => { e.preventDefault(); drop(); };
    w.onmessageerror = drop;
    return w;
  };

  return (blob: Blob, o: ImageBitmapOptions): Promise<ImageBitmap> => {
    const via = (w || start) && usable(createImageBitmap) ? open() : null;
    if (!via) return createImageBitmap(blob, o);
    return new Promise<ImageBitmap>((ok, no) => {
      const id = next++;
      jobs.set(id, (img) => (img ? ok(img) : createImageBitmap(blob, o).then(ok, no)));
      try { via.postMessage({ id, blob, o }); } catch { drop(); }
    });
  };
}

const able = () => typeof document !== 'undefined' && typeof Worker !== 'undefined' && /Chrome\/\d+/.test(globalThis.navigator?.userAgent ?? '');

export const decodeResized = resizedDecoder(able() ? () => new Worker(new URL('./stimg-worker.ts', import.meta.url), { type: 'module' }) : null);
