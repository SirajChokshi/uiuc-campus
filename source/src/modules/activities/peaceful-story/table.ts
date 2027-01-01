import { about } from '../play-story/people.ts';
import type { Object3D } from 'three/webgpu';
import type { Char } from '../packs/story/stage.ts';
import type { PropKind } from '../packs/story/props.ts';

export const TABLE = {
  arrive: 'Bea: And our fifth member arrives! Get out here and help me set up!',
  sign: 'Stand up the welcome sign',
  hang: 'Hang the club’s banner',
  ready: 'Junie: Now hang our banner!',
  cheers: [['junie', 'Welcoming!'], ['arlo', 'On budget!'], ['bea', 'And scene!']] as [Char, string][],
  end: [about('Chip', 'Bea: I kept Chip company with a dramatic monologue. {He} stayed for all of it.'), 'Text from Chip: Fair race. Muffins are on me!'],
  signs: ['pennant', 'pennant', 'pennant'] as PropKind[],
};
export const signsUp = (n: number, of: number) => `${n}/${of} signs up`;

const SIZE = 2.2;
export function poseSign(o: Object3D, k: number) {
  const b = o.children[0], a = (1 - k) * Math.PI * 0.48;
  b.scale.setScalar(SIZE);
  b.rotation.set(a, 0, 0);
  b.position.set(0, 0.05 * (1 - k), 0);
}
