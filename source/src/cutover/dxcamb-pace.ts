
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const ramp = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export const passage = (kind: string) => /vestibul|lobby|foyer|entry|entrance|airlock|hall|corridor|passage/i.test(kind);

export const shelter = (a: number) => 1 - ramp(-1.5, 0.5, a);

export const through = (out: number, inn: number, a: number) => out + (inn - out) * shelter(a);

export const jogs = (a: number, kind: string) => (a > -4 && a < 4) || (a > -8 && a <= -4 && passage(kind));

export const led = (asked: number, was: number, jog: number) => Math.max(asked, was, jog);
