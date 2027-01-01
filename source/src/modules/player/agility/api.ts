export type SlideEnd = 'run' | 'stop' | 'jump' | 'bonk' | 'air' | 'cut';

declare module '../../../core/types.ts' {
  interface GameEvents {
    'player:slide': { phase: 'start' | 'hold' | 'end'; end?: SlideEnd; speed: number; surface: string; x: number; y: number; z: number; dx: number; dz: number; handled: boolean };
  }
}
