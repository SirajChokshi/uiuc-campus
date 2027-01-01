
import type { Mip } from '../bc7.ts';
import type { PictureJob } from '../blocks-pixels.ts';
import { decodeLate, type LateImage } from '../late-image.ts';
import { strips } from './walkin-encode.ts';

type Source = ImageBitmap | VideoFrame;
type Job = Omit<PictureJob, 'picture'> & { picture: PictureJob['picture'] | VideoFrame;   file?: LateImage };

const FORMATS = new Set<string | null>(['RGBA', 'BGRA', 'RGBX', 'BGRX']);
const isFrame = (p: unknown): p is VideoFrame => typeof VideoFrame !== 'undefined' && p instanceof VideoFrame;
const sizeOf = (p: Source): [number, number] => (isFrame(p) ? [p.displayWidth, p.displayHeight] : [p.width, p.height]);
const howOf = (f: VideoFrame) => (f.format![0] === 'B' ? 1 : 0) | (f.format![3] === 'X' ? 2 : 0);

function usable(f: VideoFrame, w: number, h: number) {
  const c = f.colorSpace, r = f.visibleRect;
  return FORMATS.has(f.format) && c.primaries === 'bt709' && c.transfer === 'iec61966-2-1' && f.codedWidth === w && f.codedHeight === h
    && (!r || (!r.x && !r.y && r.width === w && r.height === h)) && f.allocationSize() === w * h * 4;
}

function frameOf(p: Source): VideoFrame | null {
  const [w, h] = sizeOf(p);
  if (isFrame(p)) return usable(p, w, h) ? p : null;
  let f: VideoFrame;
  try { f = new VideoFrame(p, { timestamp: 0 }); } catch { return null; }
  if (usable(f, w, h)) return f;
  f.close();
  return null;
}

let trusted: Promise<boolean> | undefined;
function trust() {
  return (trusted ??= (async () => {
    if (typeof VideoFrame === 'undefined' || !/Chrome\/\d+/.test(navigator.userAgent)) return false;
    const w = 8, h = 8, px = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => ((i & 3) === 3 ? 255 : (i * 97 + (i >> 3) * 31) & 255));
    const img = await createImageBitmap(new ImageData(px, w, h), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const f = frameOf(img);
    try {
      if (!f) return false;
      const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const want = g.getImageData(0, 4, w, 4).data, got = new Uint8Array(want.length), how = howOf(f);
      await f.copyTo(got, { rect: { x: 0, y: 4, width: w, height: 4 } });
      for (let i = 0; i < got.length; i++) {
        const c = i & 3, v = c === 3 ? (how & 2 ? 255 : got[i]) : got[how & 1 ? i - c + 2 - c : i];
        if (v !== want[i]) return false;
      }
      return true;
    } finally { f?.close(); img.close(); }
  })().catch(() => false));
}

let scratch = new Uint8Array(0);

export async function encodeRead(j: Job): Promise<Mip[] | null> {
  const p = j.picture as Source | Mip;
  if (!p || !j.grow || j.flip || j.premultiply || 'data' in p || !(await trust())) return null;
  const parts: Source[] = [p, ...(j.bands ?? [])];
  let tall = 0;
  for (const b of parts) { const [w, h] = sizeOf(b); if (w !== j.width) return null; tall += h; }
  if (tall !== j.height) return null;
  const frames: VideoFrame[] = [];
  try {
    for (const b of parts) {
      const f = frameOf(b);
      if (!f) return null;
      frames.push(f);
      if (f.format !== frames[0].format) return null;
    }
    const s = strips(j.width, j.height, j.srgb);
    if (!s) return null;
    const how = howOf(frames[0]), line = j.width * 4;
    if (scratch.length < s.rows * line) scratch = new Uint8Array(s.rows * line);
    let part = 0, from = 0;
    for (let y = 0; y < j.height; y += s.rows) {
      const n = Math.min(s.rows, j.height - y), into = scratch.subarray(0, n * line), waits: Promise<unknown>[] = [];
      for (let done = 0; done < n;) {
        const f = frames[part], m = Math.min(n - done, f.codedHeight - from);
        waits.push(f.copyTo(into.subarray(done * line, (done + m) * line), { rect: { x: 0, y: from, width: j.width, height: m } }));
        done += m; from += m;
        if (from === f.codedHeight) { part++; from = 0; }
      }
      if (waits.length === 1) await waits[0];
      else for (const r of await Promise.allSettled(waits)) if (r.status === 'rejected') throw r.reason;
      if (!s.take(into, n, true, how)) return null;
    }
    return s.end();
  } catch { return null; } finally { for (const f of frames) if ((f as unknown) !== p) f.close(); }
}

interface Scope { onmessage: ((e: MessageEvent) => unknown) | null; postMessage(m: unknown, t: Transferable[]): void }

export function readFirst(scope: Scope) {
  const usual = scope.onmessage;
  if (!usual) return;
  let turn: Promise<void> = Promise.resolve();
  scope.onmessage = (e) => {
    turn = turn.then(async () => {
      let j = e.data as Job, msg = e;
      if (j.file && await trust()) {
        const { file, ...rest } = j, picture = await decodeLate(file).catch(() => null);
        if (picture) { j = { ...rest, picture }; msg = { data: j } as MessageEvent; }
      }
      const out = await encodeRead(j).catch(() => null);
      if (!out) { await usual.call(scope, msg); return; }
      (j.picture as Source).close();
      for (const b of j.bands ?? []) b.close();
      scope.postMessage(out, out.map((m) => m.data.buffer as ArrayBuffer));
    }).catch((err) => { setTimeout(() => { throw err; }); });
  };
}
