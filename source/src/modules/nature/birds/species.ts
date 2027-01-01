
export type Kind = 'robin' | 'cardinal' | 'sparrow' | 'jay' | 'crow' | 'pigeon';
export const KINDS: Kind[] = ['robin', 'cardinal', 'sparrow', 'jay', 'crow', 'pigeon'];

export interface Breed {
  size: number;
  torso: [number, number, number];
  head: number;
  neck: number;
  beak: [number, number, number];
  crest: number;
  tail: [number, number];
  wing: [number, number]; fingers: number;
  leg: [number, number];
  stance: number;

  gait: 'hop' | 'run' | 'walk';
  pace: number; stride: number;
  roam: [number, number];
  shy: number;
  air: number; beat: number;
  bound: number;
  roofs: number;
  group: [number, number];
}

export const BREEDS: Record<Kind, Breed> = {
  robin: {
    size: 0.07, torso: [1, 1.02, 1], head: 1, neck: 0, beak: [0.9, 0.85, 1.15], crest: 0, tail: [0.95, 1.25], wing: [1.05, 1], fingers: 0.3, leg: [1.45, 1],
    stance: 0.5, gait: 'run', pace: 1.3, stride: 0.19, roam: [0.8, 2.6], shy: 3.6, air: 9, beat: 11, bound: 0.6, roofs: 0.15, group: [1, 2],
  },
  cardinal: {
    size: 0.06, torso: [1.08, 1.12, 0.95], head: 1.12, neck: -0.04, beak: [1.7, 1.75, 0.95], crest: 1.15, tail: [1, 1.6], wing: [0.95, 1.1], fingers: 0.2, leg: [1.4, 1.1],
    stance: 0.45, gait: 'hop', pace: 0.8, stride: 0.16, roam: [0.3, 1.1], shy: 4.2, air: 8, beat: 13, bound: 0.5, roofs: 0, group: [1, 1],
  },
  sparrow: {
    size: 0.046, torso: [1.15, 1.18, 0.92], head: 1.22, neck: -0.08, beak: [1.35, 1.35, 0.85], crest: 0, tail: [0.95, 1.0], wing: [1, 1.08], fingers: 0.15, leg: [1.05, 1.2],
    stance: 0.42, gait: 'hop', pace: 0.75, stride: 0.14, roam: [0.25, 0.9], shy: 2.2, air: 9, beat: 16, bound: 0.5, roofs: 0.5, group: [3, 4],
  },
  jay: {
    size: 0.072, torso: [1, 1.02, 1.05], head: 1.08, neck: 0.02, beak: [1.15, 1.15, 1.3], crest: 0.85, tail: [1.1, 1.65], wing: [1.05, 1.12], fingers: 0.5, leg: [1.3, 1.2],
    stance: 0.42, gait: 'hop', pace: 1.1, stride: 0.28, roam: [0.5, 1.6], shy: 4.5, air: 9, beat: 9, bound: 0.85, roofs: 0.1, group: [1, 1],
  },
  crow: {
    size: 0.108, torso: [0.98, 0.98, 1.15], head: 1.12, neck: 0.12, beak: [1.5, 1.6, 1.75], crest: 0, tail: [1.1, 1.35], wing: [1.3, 1.15], fingers: 1, leg: [1.3, 1.5],
    stance: 0.36, gait: 'walk', pace: 0.6, stride: 0.25, roam: [1, 3.5], shy: 6, air: 10, beat: 3.8, bound: 1, roofs: 0.5, group: [1, 2],
  },
  pigeon: {
    size: 0.088, torso: [1.2, 1.22, 1.08], head: 0.82, neck: 0.06, beak: [0.85, 0.85, 1.05], crest: 0, tail: [1.15, 1.15], wing: [1.3, 0.95], fingers: 0.2, leg: [1.0, 1.7],
    stance: 0.26, gait: 'walk', pace: 0.4, stride: 0.16, roam: [0.6, 2.2], shy: 1.8, air: 12, beat: 6.5, bound: 1, roofs: 0.7, group: [2, 4],
  },
};
