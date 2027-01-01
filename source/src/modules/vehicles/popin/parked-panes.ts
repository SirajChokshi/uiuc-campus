import { Color } from 'three';


const tone = (k: number) => new Color(k, k, k * 1.05);
const BUS = tone(0.09), CAR = tone(0.026);

export const paneTone = (bus: boolean): Color => (bus ? BUS : CAR);
