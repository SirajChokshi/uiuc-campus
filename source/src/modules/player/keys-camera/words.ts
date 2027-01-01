import { key, now } from '../../../core/keys/prompt.ts';

export const driveHint = () => (now.live ? `${key('camera', 'drive')} changes camera. Hold ${key('lookBack', 'drive')} to look behind.` : '');
