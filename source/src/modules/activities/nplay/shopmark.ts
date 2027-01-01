export const SHOP_MARK_UP = 1.3;
export const SHOP_MARK_TINT = '#ffd38a';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const shopMarkSize = (d: number, a: number) => 0.2 * clamp(a, 0, 1) * clamp(d / 14, 1, 1.5);
