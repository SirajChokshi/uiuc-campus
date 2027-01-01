import { serve } from '../../../../core/away.ts';
import { fieldBuffers, work, type Job, type Solved } from './solver.ts';

serve<Job, Solved>(work, (d) => [d.work, d.spare, d.half].map((a) => a.buffer as ArrayBuffer).concat(fieldBuffers(d.field)));
