
import * as THREE from 'three/webgpu';

type Any = any;
const W: Any = THREE;

const RELEASE = '188';

const STAGES = Array.from({ length: 8 }, (_, i) => Object.freeze({ setup: (i & 1) !== 0, analyze: (i & 2) !== 0, generate: (i & 4) !== 0, bits: i }));
const NAMES = Array.from({ length: 32 }, (_, i) => `node${i}`);
const slot = (i: number) => (i < 32 ? NAMES[i] : `node${i}`);

function listChildren(n: Any, into: Any) {
  let i = 0;
  const keys = Object.getOwnPropertyNames(n);
  for (let k = 0; k < keys.length; k++) {
    const key = keys[k];
    if (key.charCodeAt(0) === 95) continue;
    const o = n[key];
    if (o === null) continue;
    const t = typeof o;
    if ((t !== 'object' && t !== 'function') || o === n) continue;
    if (o.isNode === true) into[slot(i++)] = o;
    else if (Array.isArray(o)) { for (let j = 0; j < o.length; j++) { const c = o[j]; if (c && c.isNode === true) into[slot(i++)] = c; } }
    else if (Object.getPrototypeOf(o) === Object.prototype) for (const s in o) {
      if (s.charCodeAt(0) === 95) continue;
      const c = o[s];
      if (c && c.isNode === true) into[slot(i++)] = c;
    }
  }
}

let undo: (() => void) | null = null;

export function leanBuild(): (() => void) | null {
  if (undo) return undo;
  const N = W.Node?.prototype, B = W.NodeBuilder?.prototype;
  if (W.REVISION !== RELEASE || !N || !B) return null;
  for (const k of ['build', 'setup', 'analyze', 'getNodeType', 'getShared', 'getHash', 'getChildren', '_getChildren', '_setupInspector', '_checkFlowBlock', '_setFlowBlock']) if (typeof N[k] !== 'function') return null;
  for (const k of ['getDataFromNode', 'getNodeProperties', 'increaseUsage', 'addNode', 'addChain', 'removeChain', 'isContextAssign']) if (typeof B[k] !== 'function') return null;

  const { build, setup, analyze, getShared, getHash, getChildren, _getChildren } = N;
  const { getDataFromNode } = B;
  const probe = { cache: new W.NodeCache(), globalCache: null, subBuildLayers: [], shaderStage: 'any' };
  const Data = getDataFromNode.call(probe, new W.Node())?.constructor;
  if (typeof Data !== 'function' || Data === Object || !('usageCount' in new Data())) return null;

  function data(this: Any, node: Any, stage: Any = this.shaderStage, cache: Any = null) {
    if (cache === null) {
      cache = this.cache;
      if (cache !== this.globalCache && node.isGlobal(this)) cache = this.globalCache;
    }
    let all = cache.nodesData.get(node);
    if (all === undefined) {
      if (cache.parent !== null) all = cache.parent.getData(node);
      if (all === undefined) {
        all = { vertex: undefined, fragment: undefined, compute: undefined, any: undefined };
        cache.nodesData.set(node, all);
      }
    }
    let d = all[stage];
    if (d === undefined) d = all[stage] = new Data();
    if (this.subBuildLayers.length === 0) return d;
    const any = all.any;
    return any === undefined || any.subBuilds === undefined ? d : getDataFromNode.call(this, node, stage, cache);
  }

  function properties(this: Any, node: Any, stage: Any = 'any') {
    const d = data.call(this, node, stage, null);
    return d.properties || (d.properties = { outputNode: null });
  }

  function type(this: Any, b: Any, output: Any = null) {
    const d = data.call(b, this, b.shaderStage, null);
    if (output === null) {
      let t = d.type;
      if (t === undefined) t = d.type = this.generateNodeType(b);
      return t;
    }
    let m = d.typeFromOutput;
    if (!m) m = d.typeFromOutput = {};
    let t = m[output];
    if (t === undefined) t = m[output] = this.generateNodeType(b, output);
    return t;
  }

  function children(this: Any, b: Any) {
    if (this.getChildren !== getChildren || this._getChildren !== _getChildren) return setup.call(this, b);
    const p = properties.call(b, this, 'any');
    listChildren(this, p);
    return p.outputNode || null;
  }

  function step(this: Any, b: Any, output: Any = null): Any {
    if (this._inspectorNode !== null) this._setupInspector(b);
    if (this.getShared === getShared && this.getHash === getHash && !b.context.overrideNodes) {
      const other = b.hashNodes.get(this.id);
      if (other && other !== this) return other.build(b, output);
    } else {
      const ref = this.getShared(b);
      if (this !== ref) return ref.build(b, output);
    }
    const d = data.call(b, this, b.shaderStage, null);
    const had = d.buildStages;
    let bits: number = had ? had.bits : 0;
    if (bits === undefined) return build.call(this, b, output);
    if (this.assignable === true && this._declaresAssignable()) this._updateAssignable(b, d);

    const stage = b.buildStage;
    if (stage === 'generate') {
      if (bits !== 7) {
        d.buildStages = STAGES[(bits |= 4)];
        if ((bits & 2) === 0) { b.buildStage = 'analyze'; this.build(b); b.buildStage = 'generate'; }
      }
    } else if (stage === 'analyze') {
      if ((bits & 3) !== 3) {
        d.buildStages = STAGES[(bits |= 2)];
        if ((bits & 1) === 0) { b.buildStage = 'setup'; this.build(b); b.buildStage = 'analyze'; }
      }
    } else if (stage === 'setup') { if ((bits & 1) === 0) d.buildStages = STAGES[bits | 1]; }
    else if (!had) d.buildStages = STAGES[0];

    b.chaining.push(this);
    let result: Any = null;

    if (stage === 'generate') {
      if (d.flowBlock !== undefined) this._checkFlowBlock(b, d);
      const cached = d.propertyName !== undefined || d.snippet !== undefined;
      const before = b.flow.code.length;
      const allowed = this.isCacheable(b) && b.isReference(output) === false;
      const t = allowed ? b.getVectorType(this.getNodeType(b, output)) : null;
      const keep = allowed && t !== 'void' && output !== 'void' && d.usageCount > 1;
      const want = keep ? t : output;
      if (this.assignable === true && this._declaresAssignable() && this._isVariable(b, d)) result = this._buildVariable(b, d, output);
      else if (allowed && d.propertyName !== undefined) result = b.format(d.propertyName, t, output);
      else {
        if (this.generate.length < 2) {
          const own = this.getNodeType(b);
          result = d.snippet;
          if (result === undefined) {
            if (d.generated === undefined) { d.generated = true; result = d.snippet = this.generate(b) || ''; }
            else { W.warn('Node: Recursion detected.', this); result = '/* Recursion detected. */'; }
          }
          result = b.format(result, own, want);
        } else result = this.generate(b, want) || '';
        if (result === '' && want !== null && want !== 'void' && want !== 'OutputType') {
          W.error(`TSL: Invalid generated code, expected a "${want}".`);
          result = b.generateConst(want);
        }
        if (keep) {
          const name = this._declareVariable(b, result, t, d.assign !== true, 'cacheVariable');
          d.snippet = result; d.propertyName = name;
          result = b.format(name, t, output);
        }
      }
      if (cached === false && b.flowBlock !== null) this._setFlowBlock(b, d, cached, before);
    } else if (stage === 'analyze') {
      if (this.analyze !== analyze) this.analyze(b, output);
      else {
        const used = (d.usageCount = d.usageCount === undefined ? 1 : d.usageCount + 1);
        if (b.context.assign === true) d.writeUsageCount = d.writeUsageCount === undefined ? 1 : d.writeUsageCount + 1;
        else d.readUsageCount = d.readUsageCount === undefined ? 1 : d.readUsageCount + 1;
        if (this.parents === true) {
          const any = data.call(b, this, 'any', null);
          any.stages = any.stages || {};
          (any.stages[b.shaderStage] || (any.stages[b.shaderStage] = [])).push(output);
        }
        if (used === 1) {
          const list = Object.values(properties.call(b, this, 'any'));
          for (let i = 0; i < list.length; i++) { const c: Any = list[i]; if (c && c.isNode === true) c.build(b, this); }
        }
      }
    } else if (stage === 'setup') {
      b.addNode(this);
      this.updateReference(b);
      const p = properties.call(b, this, 'any');
      if (p.initialized !== true) {
        p.initialized = true;
        p.outputNode = this.setup(b) || p.outputNode || null;
        const list = Object.values(p);
        for (let i = 0; i < list.length; i++) {
          const c: Any = list[i];
          if (c && c.isNode === true) {
            if (c.parents === true) { const q = properties.call(b, c, 'any'); (q.parents || (q.parents = [])).push(this); }
            c.build(b);
          }
        }
        b.addSequentialNode(this);
      }
      result = p.outputNode;
    }

    if (b.chaining.pop() !== this) throw new Error('THREE.NodeBuilder: Invalid node chaining!');
    return result;
  }

  const swaps: [Any, string, Any][] = [];
  const swap = (o: Any, k: string, f: Any) => { swaps.push([o, k, o[k]]); o[k] = f; };
  swap(B, 'getDataFromNode', data); swap(B, 'getNodeProperties', properties);
  swap(N, 'getNodeType', type); swap(N, 'setup', children); swap(N, 'build', step);
  return (undo = () => {
    for (const [o, k, was] of swaps) o[k] = was;
    undo = null;
  });
}
