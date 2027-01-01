const ch = (c: number, s: number) => (c >> s) & 255;
const pack = (r: number, g: number, b: number) => {
  const q = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (q(r) << 16) | (q(g) << 8) | q(b);
};

export const luma = (c: number) => (0.3 * ch(c, 16) + 0.59 * ch(c, 8) + 0.11 * ch(c, 0)) / 255;
export const chroma = (c: number) => {
  const r = ch(c, 16), g = ch(c, 8), b = ch(c, 0);
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
};
export const blend = (a: number, b: number, t: number) => pack(...([16, 8, 0].map((s) => ch(a, s) + (ch(b, s) - ch(a, s)) * t) as [number, number, number]));

export function calm(c: number, least: number, most: number, toward = 0xece6da): number {
  let out = c;
  for (let i = 0; i < 20 && (luma(out) < least || chroma(out) > most); i++) out = blend(out, toward, 0.1);
  return out;
}

export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export const scale = (c: number, k: number) => pack(ch(c, 16) * k, ch(c, 8) * k, ch(c, 0) * k);
export const warmth = (c: number) => (ch(c, 16) - ch(c, 0)) / 255;

export function mute(c: number, most: number, light = luma(c)): number {
  const l = luma(c) * 255, k = Math.min(1, most / Math.max(1e-3, chroma(c))), to = light * 255;
  return pack(...([16, 8, 0].map((s) => to + (ch(c, s) - l) * k) as [number, number, number]));
}
