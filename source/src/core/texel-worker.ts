import { serve } from './away.ts';
import { parserOf, type TexelJob } from './texel-away.ts';
import { measureTexels } from './texel-fit.ts';

serve((job: TexelJob) => measureTexels(parserOf(job), job.entry, job.files, false));
