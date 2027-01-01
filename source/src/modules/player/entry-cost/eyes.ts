const SLACK = 0.08;

export const squarely = (off: number) => Math.sign(off) * Math.max(0, Math.abs(off) - SLACK);
