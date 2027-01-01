import * as THREE from 'three/webgpu';
import type { N } from './tsl.ts';

const OWN = new Set(['setupNormal', 'setupPositionView', 'setupModelViewProjection', 'clipSpace', 'position']);
const PIPELINE = new Set(['renderPipelineState', 'onBeforePipelineCallbacks', 'onAfterPipelineCallbacks']);

function note(out: N[], v: N, depth = 0) {
  out.push(v);
  if (v === null || typeof v !== 'object' || depth > 3) return;
  if (v.isVector2 || v.isVector3 || v.isVector4 || v.isMatrix3 || v.isMatrix4 || v.isColor) out.push(...v.toArray());
  else if (Array.isArray(v)) { out.push(v.length); for (const x of v) note(out, x, depth + 1); }
  else if (v instanceof Map) { out.push(v.size); for (const [k, x] of v) { out.push(k); note(out, x, depth + 1); } }
  else if (Object.getPrototypeOf(v) === Object.prototype) {
    const keys = Object.keys(v);
    out.push(keys.length);
    for (const k of keys) { out.push(k); note(out, v[k], depth + 1); }
  }
}

function noteContext(c: Record<string, N>) {
  const out: N[] = [];
  for (const k of Object.keys(c).sort()) {
    if (OWN.has(k)) continue;
    out.push(k);
    if (PIPELINE.has(k)) out.push(c[k]); else note(out, c[k]);
  }
  return out;
}

const taken = new WeakMap<object, N[]>();
let done = false;

export function steadyPasses() {
  if (done) return;
  done = true;
  const proto: N = (THREE as N).RTTNode.prototype, setup = proto.setup;
  proto.setup = function (this: N, b: N) {
    const m = this._quadMesh?.material, was = m?.contextNode, out = setup.call(this, b);
    if (!m) return out;
    const now = noteContext(m.contextNode.value), before = taken.get(was);
    if (before?.length === now.length && before.every((x, i) => Object.is(x, now[i]))) m.contextNode = was;
    else taken.set(m.contextNode, now);
    return out;
  };
}
