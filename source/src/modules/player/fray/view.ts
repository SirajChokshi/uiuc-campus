import type { FrameView } from '../melee/frame.ts';
import type { Shot } from './api.ts';
import { duelView } from './duelview.ts';
import { gangView } from './gangview.ts';
import { roomView } from './roomview.ts';

export function frameFray(s: Shot, m: FrameView) { gangView(s, m); roomView(s, m); duelView(s, m); }
