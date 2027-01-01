import type { App } from '../app.ts';

export type Facing = 'rear' | 'front';

export interface Rig {
  blocked(): string;
  start(): void;
  stop(): void;
  readonly active: boolean;
  facing: Facing;
  zoom: number;
  aim(yaw: number, pitch: number): void;
  pose: number;
  readonly poses: readonly string[];
  frame(dt: number): void;
  readonly center: readonly [number, number];
}

export function frameRect(w: number, h: number, aspect: number, fill = 0.86): { x: number; y: number; w: number; h: number } {
  let fh = h * fill, fw = fh * aspect;
  if (fw > w * fill) { fw = w * fill; fh = fw / aspect; }
  return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh };
}

export interface Shot {
  aspect: number;
  center: readonly [number, number];
  fill?: number;
  filter?: string;
  mirror?: boolean;
}

export interface Capture {
  take(s: Shot): Promise<Blob | null>;
}

export type MakeRig = (hud: App) => Rig;
export type MakeCapture = (hud: App) => Capture;
