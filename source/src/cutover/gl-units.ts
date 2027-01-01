
import type { Any } from './api.ts';

export const UNITS = 16;

export function unitsOf(src: string) {
  let n = 0;
  for (const m of src.matchAll(/^\s*(?:layout\s*\([^)]*\)\s*)?uniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+\w+\s*(?:\[\s*(\d+)\s*\])?\s*;/gm)) n += m[1] ? +m[1] : 1;
  return n;
}

export function watchPrograms(renderer: Any, fail: (e: unknown) => void) {
  const be = renderer.backend, gl: WebGL2RenderingContext = be.gl, was = be._completeCompile, draw = be.draw;
  const stats = { texUnits: 0, shaderErrors: 0 };
  const told = new Set<string>(), broken = new WeakSet<object>();
  let on = true, any = false;
  const tell = (s: string) => { stats.shaderErrors++; if (!told.has(s) && told.size < 8) { told.add(s); fail(s); } };
  const hook = function (this: Any, ro: Any, pipeline: Any) {
    const { programGPU: p, vertexShader: vs, fragmentShader: fs } = be.get(pipeline) ?? {};
    was.call(this, ro, pipeline);
    if (!on || !ro?.object?.userData?.glDraw || gl.isContextLost()) return;
    const name = ro.material?.name || 'scenery', n = Math.max(unitsOf(pipeline.fragmentProgram?.code ?? ''), unitsOf(pipeline.vertexProgram?.code ?? ''));
    stats.texUnits = Math.max(stats.texUnits, n);
    const failed = !!p && gl.getProgramParameter(p, gl.LINK_STATUS) === false;
    if (failed) { broken.add(p); any = true; }
    if (n > UNITS) { tell(`shader ${name} uses ${n} texture units, over the limit of ${UNITS}`); return; }
    if (failed) {
      const why = [gl.getProgramInfoLog(p), vs && gl.getShaderInfoLog(vs), fs && gl.getShaderInfoLog(fs)].filter(Boolean).join(' ');
      tell(`shader ${name} failed to link: ${why.replace(/\s+/g, ' ').trim().slice(0, 300)}`);
    }
  };
  const skip = function (this: Any, ro: Any, info: Any) {
    if (any && on && ro.pipeline && broken.has(be.get(ro.pipeline).programGPU)) return;
    return draw.call(this, ro, info);
  };
  if (typeof was === 'function') { be._completeCompile = hook; be.draw = skip; }
  return { stats, stop() { on = false; if (be._completeCompile === hook) be._completeCompile = was; if (be.draw === skip) be.draw = draw; } };
}
