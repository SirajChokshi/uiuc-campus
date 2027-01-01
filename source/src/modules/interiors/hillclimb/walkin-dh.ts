export interface Step { id: string; kind: 'authored' | 'generated'; x: number; z: number;   nx: number; nz: number; width: number; outY: number; inY: number;   outRun: number; inRun: number }
export const steps = new Map<string, Step>();
export const LEVEL = 0.05, SILL = 0.10, RISER = 0.19, TREAD = 0.28;
