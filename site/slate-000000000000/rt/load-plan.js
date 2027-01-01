/* boot bundle */
// ship-read.js

var __bcr=[],__bcu=(function bootCode(idle, most, started) {
  const S = (globalThis.__bootCode ??= { units: 0, kib: 0, loads: 0, early: 0, reloads: 0, drops: 0, live: 0, pinned: 0, freedKiB: 0, ms: 0, again: {}, sweeps: [] });
  const live = new Set();
  let timer = 0;
  const sweep = (all) => {
    const t = performance.now();
    for (const u of live) {
      if (u.h) { u.h = 0; u.t = t; if (all !== true) continue; }
      if (all === true || t - u.t >= idle) {
        for (let i = 0; i < u.c.length; i++) u.c[i] = u.s[i];
        live.delete(u); S.drops++; S.live--; S.freedKiB += u.k;
      }
    }
    if (!live.size && timer) { clearInterval(timer); timer = 0; }
  };
  S.sweeps.push(sweep);
  return (key, kib, deps, box, params, src, n, waits, late) => {
    const u = { c: [], s: [], h: 0, t: 0, k: kib, n: 0 };
    const names = late ? late.split(',') : [];
    let slow = null;
    const make = (p, body, args) => new Function(p, `"use strict";${body}\n//# sourceURL=bootcode/${key}.js`)(box, ...args);
    const load = () => {
      const t = performance.now();
      if (waits && !waits.every((g) => started[g])) {
        // Called while a module it reads is still starting: this copy serves the calls until then.
        if (!slow) { slow = make(params, src.replace(/__bcl\./g, '__bck.'), deps()); S.early++; S.ms += performance.now() - t; }
        return slow;
      }
      slow = null;
      const made = make(late ? `${params},${late}` : params, late ? src.replace(/__bcl\./g, '') : src, [...deps(), ...names.map((k) => box[k])]);
      for (let i = 0; i < n; i++) u.c[i] = made[i];
      S.loads++; S.ms += performance.now() - t;
      if (u.n++) { S.reloads++; S.freedKiB -= kib; S.again[key] = u.n - 1; }
      // Code that keeps coming back stays.
      if (u.n > most) { S.pinned++; return u.c; }
      u.t = t; live.add(u); S.live++;
      if (!timer) { timer = setInterval(sweep, 2000); timer.unref?.(); }
      return u.c;
    };
    for (let i = 0; i < n; i++) u.c[i] = u.s[i] = function () { return load()[i].apply(this, arguments); };
    S.units++; S.kib += kib;
    return u;
  };
})(10000,3,__bcr);
var __bc0=__bcu("load-plan/boot-keep",1,()=>[],{get COARSE$1(){return COARSE$1},get BUILDINGS$1(){return BUILDINGS$1}},"__bck",`function rankOf$1(c){
	const L = c.sc?.L?.name ?? "", tier = c.sc?.e?.tier ?? "", hangs = /furn|sign|prop|detail|dayfront/.test(L);
	if (/road|ground/.test(L)) return 0;
	if (__bcl.COARSE$1.test(tier)) return hangs ? 1.5 : 1;
	if (__bcl.BUILDINGS$1.test(L) && !hangs) return 2;
	if (/tree/.test(L)) return 2.5;
	return hangs ? 3 : 4;
}
return [rankOf$1];`,1,[0],"COARSE$1,BUILDINGS$1");
var __bc1=__bcu("load-plan/format",7,()=>[],{get FAMILY(){return FAMILY},get NO_TEX(){return NO_TEX}},"__bck",`function packMaterial(m,out,row,tex){
	const f = new Float32Array(out.buffer, out.byteOffset + row * 64, 16), u = new Uint32Array(out.buffer, out.byteOffset + row * 64, 16);
	const c = m.color ?? [
		1,
		1,
		1,
		1
	], e = m.emissive ?? [
		0,
		0,
		0
	], t = m.tex ?? {}, sc = m.uv ?? [1, 1];
	f[0] = c[0];
	f[1] = c[1];
	f[2] = c[2];
	f[3] = c[3] ?? 1;
	f[4] = m.rough ?? .8;
	f[5] = m.metal ?? 0;
	f[6] = m.cutoff ?? .5;
	u[7] = (typeof m.family === "number" ? m.family : __bcl.FAMILY[m.family ?? "standard"] ?? 0) | (m.flags ?? 0) << 8;
	[
		"color",
		"normal",
		"orm",
		"emissive"
	].forEach((k, i) => {
		u[8 + i] = t[k] === void 0 || t[k] < 0 ? __bcl.NO_TEX : tex(t[k]);
	});
	f[12] = sc[0];
	f[13] = sc[1];
	const q = (x) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, x) / 16) * 255)));
	u[14] = (q(e[0]) | q(e[1]) << 8 | q(e[2]) << 16) >>> 0;
	u[15] = m.param ?? 0;
}
return [packMaterial];`,1,[0],"FAMILY,NO_TEX");
var __bc2=__bcu("load-plan/load-plan",60,()=>[locate,keyOf$2,note,spotsOf,atlases,packMaterial,materials],{get fileIds(){return fileIds},get files(){return files},get cfg(){return cfg},set cfg(v){cfg=v},get matTex(){return matTex},set matTex(v){matTex=v},get models(){return models},get SLOTS(){return SLOTS},get USE(){return USE},get KIND(){return KIND},get texs(){return texs},get classOf(){return classOf},get IDLE(){return IDLE},get NO_TEX(){return NO_TEX},get READS_MASK(){return READS_MASK},get coded(){return coded},get tables(){return tables},get codecOf(){return codecOf},get emit(){return emit},set emit(v){emit=v},get cells(){return cells},get kept(){return kept},get CLASSES(){return CLASSES},get plainRoom(){return plainRoom}},"__bck,locate,keyOf$2,note,spotsOf,atlases,packMaterial,materials",`function file(url){
	let i = __bcl.fileIds.get(url);
	if (i === void 0) {
		__bcl.fileIds.set(url, i = __bcl.files.length);
		__bcl.files.push(url);
	}
	return i;
}
const wantOf=(f)=>{
	f = String(f ?? "").toLowerCase();
	return !f ? "" : f.startsWith("bc") ? "bc7" : /^(rgba|plain|none|raw)/.test(f) ? "rgba" : "";
};
function where(src,off,len,dir){
	const M = __bck.cfg?.moved, at = M && src?.[0] === "/" ? M.at[\`\${src}:\${off ?? 0}:\${len ?? -1}\`] : void 0;
	const r = at === void 0 ? [new URL(src, dir).href, off] : [M.url, at];
	const q = globalThis.__shipped?.place(r[0], r[1] ?? 0, len);
	return q ? [file(q[0]), q[1]] : [file(r[0]), r[1]];
}
function build(layers){
	let nm = 0;
	for (const L of layers) nm += L.materials?.length ?? 0;
	const table = new Uint8Array(Math.max(1, nm) * 64), byKey = /* @__PURE__ */ new Map(), bases = [];
	__bck.matTex = new Int32Array(Math.max(1, nm) * 4).fill(-1);
	let matBase = 0;
	for (const L of layers) {
		const pack = file(new URL(L.pack ?? "pack.bin", L.dir).href), modelBase = __bcl.models.length, layer = bases.length;
		bases.push([matBase, modelBase]);
		const guess = [];
		const told = !!__bck.cfg.roam && !__bck.cfg.roam.measure && (L.textures ?? []).some((t) => t.where?.length);
		for (const m of L.materials ?? []) __bcl.SLOTS.forEach((k, s) => {
			const l = m.tex?.[k];
			if (l >= 0) guess[l] ??= __bcl.USE[s];
		});
		const map = (L.textures ?? []).map((t, i) => {
			const q = __bck.cfg.lib && t.lib ? locate(__bck.cfg.lib, t) : null;
			const [f, off] = q ? [file(q[0]), q[1]] : where(t.src ?? L.pack ?? "pack.bin", t.off, t.len, L.dir), len = q ? q[2] : t.len ?? -1, kind = __bcl.KIND[t.kind] ?? guess[i] ?? "color";
			const key = keyOf$2(t, \`\${f}:\${off ?? 0}:\${len}:\${kind}\`, kind);
			let g = byKey.get(key);
			if (!g) {
				const edge = Math.max(t.w ?? 0, t.h ?? 0);
				g = {
					id: __bcl.texs.length,
					type: "tex",
					f,
					off: off ?? 0,
					len,
					kind,
					cls: edge ? (0,__bcl.classOf)(edge) : -1,
					cut: 0,
					mask: 0,
					want: wantOf(t.format ?? t.codec),
					users: [],
					refs: 0,
					state: __bcl.IDLE,
					wait: [],
					prio: 0
				};
				__bcl.texs.push(g);
				byKey.set(key, g);
			} else if (g.cls >= 0) g.cls = Math.max(g.cls, (0,__bcl.classOf)(Math.max(t.w ?? 0, t.h ?? 0)));
			if (__bck.cfg.mips) note(g, t);
			if (told) {
				const s = spotsOf(t.where);
				if (s) (g.spots ??= []).push(s);
				else g.whole = true;
			}
			return g.id;
		});
		if (__bck.cfg.preset) atlases(L, (i) => {
			if (map[i] !== void 0) __bcl.texs[map[i]].atlas = true;
		});
		(L.materials ?? []).forEach((m, i) => {
			const row = matBase + i;
			packMaterial(m, table, row, () => __bcl.NO_TEX);
			__bcl.SLOTS.forEach((k, s) => {
				const l = m.tex?.[k];
				if (l === void 0 || l === null || l < 0 || map[l] === void 0) return;
				const g = __bcl.texs[map[l]];
				__bck.matTex[row * 4 + s] = g.id;
				g.users.push(row * 4 + s);
				g.mask |= typeof m.family === "number" && m.family >= 16 || __bck.cfg.engine && m.flags & 256 ? 15 : __bcl.READS_MASK[s];
				if (m.family === "ground" && !g.want) g.want = "bc7";
				const cut = m.cutoff ?? .5;
				if (s === 0 && m.family === "foliage" && cut >= .1 && cut <= .9) g.cut = cut;
			});
		});
		const R = __bck.cfg.roam;
		const dec = __bck.cfg.codecs && L.codec ? __bcl.coded.push({
			name: String(L.codec),
			urls: __bck.cfg.codecs[L.codec] ?? [],
			layer: L.name,
			shared: L.shared ? new URL(L.shared, L.dir).href : void 0
		}) - 1 : -1;
		if (R) __bcl.tables.push(told ? null : materials(L.materials ?? [], map));
		const src = (p) => {
			const [f, off] = p.src || globalThis.__shipped ? where(p.src || (L.pack ?? "pack.bin"), p.off, p.len, L.dir) : [pack, p.off], s = {
				f,
				off: off ?? 0,
				len: p.len ?? 0,
				raw: p.raw ?? p.len ?? 0
			};
			if (dec >= 0 && (0,__bcl.codecOf)(L, p)) {
				s.codec = dec;
				s.meta = p;
			}
			if (R) {
				s.layer = layer;
				s.grid = 0;
				s.told = told;
			}
			return s;
		};
		for (const m of L.models ?? []) __bcl.models.push({
			id: __bcl.models.length,
			matBase,
			levels: (m.levels ?? []).filter((l) => l.len > 0).map((l) => ({
				...src(l),
				near: l.near ?? 0,
				far: l.far ?? 1e9
			})),
			refs: 0,
			state: __bcl.IDLE,
			wait: [],
			tex: [],
			prio: 0
		});
		if (L.cells?.length > 1 && L.cells.every((c) => c.cz === void 0 && (c.z === 0 || c.z === 1))) (0,__bck.emit)({
			op: "error",
			msg: \`load: layer \${L.name} lost its cell z coordinates; bake with the fixed lib.mjs\`
		});
		for (const c of L.cells ?? []) if (c.len > 0) __bcl.cells.push({
			id: __bcl.cells.length,
			...src(c),
			x: c.x,
			z0: c.cz ?? c.z,
			half: (c.size ?? 128) / 2,
			reach: c.reach ?? 400,
			matBase,
			modelBase,
			nMat: L.materials?.length ?? 0,
			nModel: L.models?.length ?? 0,
			list: (c.tex ?? []).map((l) => map[l]).filter((g) => g !== void 0),
			state: __bcl.IDLE,
			prio: 0,
			gen: 0,
			...(c.objects || c.iobjects) && { tagged: {
				objects: c.objects,
				iobjects: c.iobjects
			} }
		});
		for (let i = modelBase; i < __bcl.models.length; i++) __bcl.models[i].nMat = L.materials?.length ?? 0;
		matBase += L.materials?.length ?? 0;
	}
	for (const c of __bcl.cells) c.weight = c.len + c.list.reduce((s, t) => s + Math.max(0, __bcl.texs[t].len), 0);
	const per = [
		0,
		0,
		0,
		0
	];
	for (const t of __bcl.texs) if (t.cls < 0) per.forEach((_, i) => per[i]++);
	else per[(0,__bcl.kept)(t)]++;
	let left = __bck.cfg.arrays;
	if (__bck.cfg.roam) per.forEach((n, i) => {
		per[i] = Math.max(1, Math.min(n, Math.floor(__bck.cfg.roam.tex / 2 / (__bcl.CLASSES[i] ** 2 * 4 / 3))));
	});
	per.forEach((n, i) => {
		left -= Math.ceil(n / Math.max(1, Math.min(2048, Math.floor(__bck.cfg.arrayBytes / (__bcl.CLASSES[i] ** 2 * 4 / 3)))));
	});
	for (const i of [
		0,
		1,
		2,
		3
	].sort((a, b) => per[b] - per[a])) if (per[i] && left > 0) {
		__bcl.plainRoom[i] = true;
		left--;
	}
	return {
		table: table.subarray(0, nm * 64).slice(),
		bases
	};
}
return [file,wantOf,where,build];`,4,[0],"fileIds,files,models,SLOTS,USE,KIND,texs,classOf,IDLE,NO_TEX,READS_MASK,coded,tables,codecOf,cells,kept,CLASSES,plainRoom");
var __bc3=__bcu("load-plan/mips-plan",4,()=>[],{get alias(){return alias},get SLOTS$1(){return SLOTS$1}},"__bck",`function keyOf$2(t,key,kind){
	let k = __bcl.alias.get(key);
	if (k === void 0) __bcl.alias.set(key, k = t.mips?.same ? \`=\${t.mips.same}:\${kind}\` : key);
	return k;
}
function materials(list,map){
	const T = new Float32Array(list.length * 6);
	list.forEach((m, i) => {
		const o = i * 6;
		T[o] = m.uv?.[0] ?? 1;
		T[o + 1] = m.uv?.[1] ?? 1;
		__bcl.SLOTS$1.forEach((k, s) => {
			const l = m.tex?.[k];
			T[o + 2 + s] = l >= 0 && map[l] !== void 0 ? map[l] : -1;
		});
	});
	return T;
}
function spotsOf(w){
	if (!Array.isArray(w) || !w.length) return null;
	const nested = Array.isArray(w[0]);
	if (!nested && w.length % 6) return null;
	const n = nested ? w.length : w.length / 6, out = new Float32Array(n * 7);
	let o = 0;
	for (let i = 0; i < n; i++) {
		const s = nested ? w[i] : w.slice(i * 6, i * 6 + 6);
		if (!Array.isArray(s) || s.length < 6 || !(s[4] > 0) || !s.slice(0, 6).every(Number.isFinite)) continue;
		for (let k = 0; k < 6; k++) out[o + k] = s[k];
		out[o + 6] = s[6] > 0 ? s[6] : 0;
		o += 7;
	}
	return o ? out.subarray(0, o) : null;
}
return [keyOf$2,materials,spotsOf];`,3,[0],"alias,SLOTS$1");
var __bc4=__bcu("load-plan/roam-plan",2,()=>[],{get CLASSES(){return CLASSES}},"__bck",`const chain$1=(c,plain)=>{
	let n = 0;
	for (let e = __bcl.CLASSES[c]; e >= 1; e >>= 1) n += plain ? e * e * 4 : Math.max(1, e >> 2) ** 2 * 16;
	return n;
};
function guessGeo(p,packed){
	const nv = p.verts ?? (p.insts && !p.tris ? 0 : (p.raw ?? (p.len ?? 0) * 3) / 40), nt = p.tris ?? nv * .7;
	return [
		nv * (packed ? 17 : 32) / 32,
		nt * 3 * (packed ? 1.05 : 2) / 4,
		(p.clusters ?? nv / 120) * 1.15,
		p.insts ?? 0
	];
}
return [chain$1,guessGeo];`,2,[0],"CLASSES");
var __bc5=__bcu("load-plan/scale-survey",84,()=>[sight$1,closeWalls,wallShift,bootWalls],{get I$1(){return I$1},get STEPS$1(){return STEPS$1},get read$1(){return read$1},get eyes0(){return eyes0},get farOf$1(){return farOf$1},get KEEP$1(){return KEEP$1},get SCRAP_FROM(){return SCRAP_FROM},get SCRAP(){return SCRAP},get SEEN(){return SEEN},get INF$1(){return INF$1},get HOP(){return HOP}},"__bck,sight$1,closeWalls,wallShift,bootWalls",`function unpackInsts(q){
	const n = q[0].length, a = new Float64Array(n * __bcl.I$1);
	for (let k = 0; k < __bcl.I$1; k++) {
		const col = q[k], s = __bcl.STEPS$1[k];
		let v = 0;
		for (let j = 0; j < n; j++) {
			v += col[j];
			a[j * __bcl.I$1 + k] = v / s;
		}
	}
	return a;
}
function open$1(index){
	if (!index.parts) return index;
	index.cells = { ...index.cells };
	index.exact = { ...index.exact };
	for (const b of index.parts) {
		const R = (0,__bcl.read$1)(b);
		for (const k in R.cells) {
			const c = R.cells[k];
			if (c.q) {
				c.i = unpackInsts(c.q);
				delete c.q;
			}
			index.cells[k] = c;
		}
		Object.assign(index.exact, R.exact);
	}
	index.parts = null;
	return index;
}
function depsOf(D){
	const out = /* @__PURE__ */ new Map(), r = D.r, last = D.f.map(() => 0);
	for (let o = 0; o < r.length;) {
		const f = r[o], off = last[f] += r[o + 1], len = r[o + 2], nm = r[o + 3];
		o += 4;
		const m = nm ? r.slice(o, o + nm) : null;
		o += nm;
		const nd = r[o++], d = nd ? r.slice(o, o + nd) : null;
		o += nd;
		out.set(\`\${D.f[f]}:\${off}:\${len}\`, {
			m,
			d
		});
	}
	return out;
}
function withDeps(scene,index){
	if (!index.deps) return scene;
	const deps = depsOf((0,__bcl.read$1)(index.deps));
	index.deps = null;
	return {
		...scene,
		cells: scene.cells.map((c) => {
			const e = c.s ? null : deps.get(c.key);
			if (!e) return c;
			const s = { g: [] };
			if (e.m) s.m = e.m;
			if (e.d) {
				s.i = new Float64Array(e.d.length * __bcl.I$1);
				e.d.forEach((m, k) => {
					s.i[k * __bcl.I$1] = m;
				});
			}
			return {
				...c,
				s
			};
		})
	};
}
function boxOf(c){
	if (c.ibox) return c.ibox;
	const a = c.s.i, b = [
		1e400,
		1e400,
		-1e400,
		-1e400
	];
	for (let i = 0; i < a.length; i += __bcl.I$1) {
		const x = a[i + 1], z = a[i + 3];
		if (x < b[0]) b[0] = x;
		if (x > b[2]) b[2] = x;
		if (z < b[1]) b[1] = z;
		if (z > b[3]) b[3] = z;
	}
	return c.ibox = b;
}
const hashOf=(base,x,y,z)=>{return (Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663) ^ Math.imul(Math.round(z * 10) | 0, 83492791) ^ Math.imul(base, 0x9e3779b1) | 0
)};
function spotsFor(cells,open){
	const want = /* @__PURE__ */ new Set(), area = /* @__PURE__ */ new Map();
	for (const c of open) {
		const a = c.s?.i;
		if (!a?.length) continue;
		const b = boxOf(c), u = area.get(c.modelBase);
		if (u) {
			u[0] = Math.min(u[0], b[0]);
			u[1] = Math.min(u[1], b[1]);
			u[2] = Math.max(u[2], b[2]);
			u[3] = Math.max(u[3], b[3]);
		} else area.set(c.modelBase, b.slice());
		for (let i = 0; i < a.length; i += __bcl.I$1) want.add(hashOf(c.modelBase, a[i + 1], a[i + 2], a[i + 3]));
	}
	const out = [];
	if (!want.size) return out;
	const at = /* @__PURE__ */ new Map();
	for (const c of cells) {
		const a = c.s?.i;
		if (!a?.length) continue;
		const u = area.get(c.modelBase), live = open.has(c);
		if (!u) continue;
		if (!live) {
			const b = boxOf(c);
			if (b[0] > u[2] || b[2] < u[0] || b[1] > u[3] || b[3] < u[1]) continue;
		}
		for (let i = 0; i < a.length; i += __bcl.I$1) {
			const x = a[i + 1], y = a[i + 2], z = a[i + 3];
			if (!live && (x < u[0] || x > u[2] || z < u[1] || z > u[3])) continue;
			const h = hashOf(c.modelBase, x, y, z);
			if (!live && !want.has(h)) continue;
			let l = at.get(h), head = l;
			while (l) {
				const q = l[0].s.i, j = l[1];
				if (l[0].modelBase === c.modelBase && q[j + 1] === x && q[j + 2] === y && q[j + 3] === z) break;
				l = l.other;
			}
			if (!l) {
				l = [c, i];
				l.live = live;
				if (head) l.other = head;
				at.set(h, l);
				out.push(l);
			} else {
				l.push(c, i);
				if (live) l.live = true;
			}
		}
	}
	return out.filter((l) => l.live);
}
const gap$2=(e,x0,y0,z0,x1,y1,z1)=>{return (Math.hypot(Math.max(x0 - e.x, 0, e.x - x1), Math.max(y0 - e.y, 0, e.y - y1), Math.max(z0 - e.z, 0, e.z - z1))
)};
const same=(a,b)=>{return (Math.abs(a - b) < .05
)};
function pick$1(scene,view){
	const V = sight$1(view), budget = view.budget ?? 15e6, margin = view.margin ?? 16;
	const live = [], byId = /* @__PURE__ */ new Map();
	const near = (c) => V.eyes.some((e) => Math.hypot(Math.max(Math.abs(e.x - c.x) - c.half, 0), Math.max(Math.abs(e.z - c.z) - c.half, 0)) < c.reach + margin);
	for (const c of scene.cells) {
		for (let o = 0; c.s && o < c.s.g.length; o += 16) if (c.s.g[o + 14] >= 0) byId.set(c.s.g[o + 14], {
			c,
			o
		});
		if (near(c)) live.push(c);
	}
	const want = /* @__PURE__ */ new Set(), opts = /* @__PURE__ */ new Map();
	const need = (c) => want.add(c);
	const at = view.close ?? view.near ?? [(0,__bcl.eyes0)(view, 0), (0,__bcl.eyes0)(view, 2)];
	const close = closeWalls(scene.wallUnits ?? [], at[0], at[1], view.lod > 1 ? view.lod : view.closeLod || 1);
	for (const c of close.keys()) need(c);
	for (const c of live) {
		if (!c.s) {
			need(c);
			continue;
		}
		if (close.has(c)) continue;
		const g = c.s.g;
		let scrap = 0;
		if (c.s.i) {
			if (c.len < 2e5 || !g.length) need(c);
		}
		for (let o = 0; o < g.length; o += 16) {
			let how = 0, d = 1e400;
			const far = (0,__bcl.farOf$1)(g[o + 5]);
			for (const e of V.eyes) {
				const [lo, hi] = V.span(e, g[o], g[o + 1], g[o + 2], g[o + 3]);
				if (!V.inBand(lo, hi, g[o + 4], far, g[o + 12])) continue;
				const h = V.sees(e, g[o + 6], g[o + 7], g[o + 8], g[o + 9], g[o + 10], g[o + 11], g[o + 12]);
				if (h) {
					how = Math.max(how, h);
					d = Math.min(d, gap$2(e, g[o + 6], g[o + 7], g[o + 8], g[o + 9], g[o + 10], g[o + 11]));
				}
			}
			if (!how) continue;
			const edge = d;
			if (g[o + 15] >= 0 && byId.has(g[o + 15]) && edge > __bcl.KEEP$1) {
				let q = opts.get(c);
				if (!q) opts.set(c, q = {
					c,
					cost: c.len,
					d: 1e400,
					groups: []
				});
				q.d = Math.min(q.d, how === 2 ? edge : edge + 400);
				q.groups.push(o);
			} else if (view.walls && edge < 600 && wallShift(c.L?.name, c.e?.tier) < -.25) need(c);
			else if (edge > __bcl.SCRAP_FROM) scrap += g[o + 13];
			else need(c);
		}
		if (scrap > 0 && (scrap > __bcl.SCRAP || scrap > c.len * .05)) need(c);
	}
	const chains = [];
	const open = new Set(live);
	for (const list of spotsFor(scene.cells, open)) {
		const steps = [];
		for (let j = 0; j < list.length; j += 2) {
			const c = list[j], i = list[j + 1], a = c.s.i;
			const m = scene.models[c.modelBase + a[i]];
			if (!m || a[i] >= c.nModel) continue;
			m.levels.forEach((l, k) => {
				const n0 = Math.max(a[i + 5], l.near), f0 = Math.min((0,__bcl.farOf$1)(a[i + 6]), (0,__bcl.farOf$1)(l.far));
				if (f0 > n0) steps.push({
					c,
					m,
					k,
					l,
					near: n0,
					far: f0,
					i,
					seen: (l.s?.[6] ?? 3) & __bcl.SEEN
				});
			});
		}
		if (steps.length > 1) {
			steps.sort((p, q) => p.near - q.near);
			for (const st of steps) {
				if (st.far >= __bcl.INF$1) continue;
				let next = null, n = 0, twins = 0;
				for (const q of steps) {
					if (q.seen !== st.seen) continue;
					if (q !== st && same(q.near, st.far)) {
						next = q;
						n++;
					}
					if (same(q.far, st.far)) twins++;
				}
				if (n === 1 && twins === 1 && next.l.len < st.l.len * .7 && st.l.s && next.l.s) st.next = next;
			}
		}
		chains.push({ steps });
	}
	const lv = /* @__PURE__ */ new Map();
	for (const ch of chains) for (const st of ch.steps) {
		if (!open.has(st.c)) continue;
		const a = st.c.s.i, i = st.i, b = st.l.s ?? [
			-5,
			0,
			-5,
			5,
			10,
			5,
			3
		], s = a[i + 4];
		const r = Math.max(Math.abs(b[0]), Math.abs(b[2]), Math.abs(b[3]), Math.abs(b[5])) * s;
		let how = 0, d = 1e400;
		for (const e of V.eyes) {
			const q = Math.hypot(a[i + 1] - e.x, a[i + 3] - e.z) * (view.lod || 1);
			if (!V.inBand(q, q, st.near, st.far, b[6])) continue;
			const box = [
				a[i + 1] - r,
				a[i + 2] + b[1] * s,
				a[i + 3] - r,
				a[i + 1] + r,
				a[i + 2] + b[4] * s,
				a[i + 3] + r
			];
			const h = V.sees(e, ...box, b[6]);
			if (h) {
				how = Math.max(how, h);
				d = Math.min(d, Math.max(q * .5, gap$2(e, ...box)));
			}
		}
		if (!how) continue;
		let u = lv.get(st.l);
		if (!u) lv.set(st.l, u = {
			st,
			cost: st.l.len,
			d: 1e400,
			must: false,
			uses: []
		});
		u.uses.push({
			ch,
			st
		});
		u.d = Math.min(u.d, how === 2 ? d : d + 400);
		if (!st.next || d < __bcl.KEEP$1 || (st.l.raw ?? st.l.len * 2) < 5e4) u.must = true;
	}
	let bytes = 0;
	const taken = /* @__PURE__ */ new Set();
	const take = (u) => {
		if (!taken.has(u)) {
			taken.add(u);
			bytes += u.cost;
		}
	};
	for (const c of want) bytes += c.len;
	for (const u of lv.values()) if (u.must) take(u);
	const all = [...[...opts.values()].filter((q) => !want.has(q.c)), ...[...lv.values()].filter((u) => !u.must)];
	const had = view.had, cap = bytes + (view.total ? Math.max(Math.min(budget, 4e6), Math.min(budget, view.total - bytes)) : budget);
	for (const q of all) if (had && (q.c ? had.cells.has(q.c.key) : had.levels.has(q.st.l.key))) take(q);
	const rank = (q) => (q.d + 10) * Math.sqrt(q.cost / 1e5 + 1) * (view.walls && q.c ? 1 + wallShift(q.c.L?.name, q.c.e?.tier) : 1);
	all.sort((p, q) => rank(p) - rank(q));
	for (const q of all) if (!taken.has(q) && bytes + q.cost <= cap) take(q);
	const cells = /* @__PURE__ */ new Map(), levels = /* @__PURE__ */ new Map(), stands = [];
	const cellOf = (c) => cells.get(c) ?? cells.set(c, { models: /* @__PURE__ */ new Set() }).get(c);
	const useLevel = (c, m, k) => {
		cellOf(c).models.add(m);
		(levels.get(m) ?? levels.set(m, /* @__PURE__ */ new Set()).get(m)).add(k);
	};
	for (const c of want) cellOf(c);
	for (const q of opts.values()) {
		if (want.has(q.c) || taken.has(q)) {
			cellOf(q.c);
			continue;
		}
		for (const o of q.groups) {
			const g = q.c.s.g;
			let id = g[o + 15], n = byId.get(id);
			for (let hop = 0; hop < 1 && q.d > __bcl.HOP; hop++) {
				const h = opts.get(n.c), more = n.c.s.g[n.o + 15];
				if (!h || taken.has(h) || want.has(n.c) || !byId.has(more)) break;
				id = more;
				n = byId.get(more);
			}
			cellOf(n.c);
			stands.push({
				kind: "group",
				fine: q.c,
				coarse: n.c,
				id,
				seen: !!(g[o + 12] & __bcl.SEEN),
				near: g[o + 4]
			});
		}
	}
	const extra = /* @__PURE__ */ new Set();
	for (const u of lv.values()) {
		if (taken.has(u)) {
			for (const { ch, st } of u.uses) useLevel(st.c, st.m, st.k);
			continue;
		}
		for (const { ch, st } of u.uses) {
			let n = st.next;
			const held = (l) => taken.has(lv.get(l));
			if (!held(n.l) && n.next && u.d > __bcl.HOP && n.l.len > 1e5 && !extra.has(n.l)) n = n.next;
			if (!held(n.l) && !extra.has(n.l)) {
				extra.add(n.l);
				bytes += n.l.len;
			}
			useLevel(st.c, n.m, n.k);
			stands.push({
				kind: "inst",
				c: st.c,
				i: st.i / 7,
				fine: st,
				coarse: n
			});
		}
	}
	return {
		cells,
		levels,
		stands: stands.filter((t) => t.kind !== "group" || !cells.has(t.fine)),
		bytes,
		close
	};
}
function texKeys(K,L,e){
	const keys = [];
	if (Array.isArray(e.lib) && (e.src === void 0 || e.src[0] === "/")) keys.push(\`lib:\${e.lib[0]}:\${e.lib[1] ?? 0}:\${e.len ?? -1}\`);
	if (e.src !== void 0 || !keys.length) keys.push(K.of(L, e).key);
	return keys;
}
function coarseOf(index,K,L,e){
	for (const k of texKeys(K, L, e)) if (index.tex[k]) return index.tex[k];
	return null;
}
function sceneOf(layers,index,K){
	open$1(index);
	const cells = [], models = [];
	for (const L of layers) {
		const modelBase = models.length, nModel = L.models?.length ?? 0;
		for (const m of L.models ?? []) models.push({
			L,
			levels: (m.levels ?? []).filter((l) => l.len > 0).map((l) => {
				const k = K.of(L, l);
				return {
					...k,
					len: l.len,
					raw: l.raw,
					near: l.near ?? 0,
					far: l.far ?? 1e9,
					s: index.levels[k.key]
				};
			})
		});
		for (const c of L.cells ?? []) if (c.len > 0) {
			const k = K.of(L, c);
			cells.push({
				...k,
				L,
				e: c,
				len: c.len,
				x: c.x,
				z: c.cz ?? c.z,
				half: (c.size ?? 128) / 2,
				reach: c.reach ?? 400,
				modelBase,
				nModel,
				s: index.cells[k.key]
			});
		}
	}
	const scene = {
		cells,
		models
	};
	bootWalls(layers, scene);
	return scene;
}
return [unpackInsts,open$1,depsOf,withDeps,boxOf,hashOf,spotsFor,gap$2,same,pick$1,texKeys,coarseOf,sceneOf];`,13,[0],"I$1,STEPS$1,read$1,eyes0,farOf$1,KEEP$1,SCRAP_FROM,SCRAP,SEEN,INF$1,HOP");
var __bc6=__bcu("load-plan/steady-cover-index",55,()=>[grid],{get WORDS(){return WORDS},get SHADE$2(){return SHADE$2},get PART(){return PART}},"__bck,grid",`const wordRank=(w)=>{
	if (w in __bcl.WORDS) return __bcl.WORDS[w];
	const m = /^(?:lod|l)(\\d+)$/.exec(w);
	return m ? +m[1] : -1;
};
function readTier(t){
	const r = wordRank(t);
	if (r >= 0) return {
		stem: "",
		rank: r
	};
	const w = t.split(/[-_.]/);
	for (let i = 0; i < w.length; i++) {
		const k = wordRank(w[i]);
		if (k >= 0) return {
			stem: [...w.slice(0, i), ...w.slice(i + 1)].join("-"),
			rank: k
		};
	}
	return null;
}
function tiersOf(L){
	const names = /* @__PURE__ */ new Set(), out = /* @__PURE__ */ new Map();
	for (const c of L.cells ?? []) if (c.len > 0) names.add(String(c.tier ?? ""));
	const told = L.cover;
	if (told?.chain) {
		const joined = [];
		for (const chain of told.chain) {
			const j = joined.find((l) => l.some((t) => chain.includes(t)));
			if (!j) {
				joined.push(chain.slice());
				continue;
			}
			let at = 0;
			for (const t of chain) {
				const k = j.indexOf(t);
				if (k >= 0) at = k + 1;
				else j.splice(at++, 0, t);
			}
		}
		for (const chain of joined) chain.forEach((t, i) => out.set(t, {
			chain: String(chain[0]),
			rank: i,
			part: false,
			shade: false
		}));
		for (const [t, o] of Object.entries(told.part ?? {})) {
			const was = out.get(t);
			out.set(t, {
				chain: was?.chain ?? null,
				rank: was?.rank ?? 0,
				part: true,
				shade: __bcl.SHADE$2.test(t),
				owner: o
			});
		}
	}
	const stems = /* @__PURE__ */ new Map();
	for (const t of names) {
		if (out.has(t)) continue;
		const r = readTier(t);
		if (r) stems.set(r.stem, [...stems.get(r.stem) ?? [], [t, r.rank]]);
	}
	for (const t of names) if (!out.has(t) && !readTier(t) && stems.has(t)) stems.get(t).unshift([t, -1]);
	for (const [stem, list] of stems) {
		list.sort((a, b) => a[1] - b[1]);
		list.forEach(([t], i) => out.set(t, {
			chain: stem,
			rank: i,
			part: false,
			shade: false,
			chains: [stem]
		}));
	}
	for (const t of names) {
		if (out.has(t)) continue;
		const part = __bcl.PART.test(t);
		out.set(t, {
			chain: null,
			rank: 0,
			part,
			shade: __bcl.SHADE$2.test(t),
			chains: []
		});
	}
	return out;
}
const median=(a)=>{
	if (!a.length) return 0;
	const s = a.slice().sort((x, y) => x - y);
	return s[s.length >> 1];
};
const gkey=(i,j)=>{return ((i + 4096) * 8192 + j + 4096
)};
const isGround=(L)=>{return (!!L.ground || L.cover?.kind === "ground" || (L.materials ?? []).filter((m) => m?.family === "ground").length * 5 > (L.materials?.length ?? 0) && !L.bldg
)};
function markSides(I){
	for (const ch of I.chains.values()) ch.forEach((list, r) => {
		const reach = median(list.map((c) => c.reach)), size = median(list.map((c) => c.h));
		const at = /* @__PURE__ */ new Map();
		for (const c of list) {
			if (c.h > size * 2 && r === ch.length - 1) {
				c.side = true;
				continue;
			}
			const k = \`\${c.x},\${c.z},\${c.h}\`, o = at.get(k);
			if (!o) {
				at.set(k, c);
				continue;
			}
			const a = Math.abs(c.reach - reach), b = Math.abs(o.reach - reach);
			if (a < b || a === b && (c.e.tris ?? 0) > (o.e.tris ?? 0)) {
				o.side = true;
				at.set(k, c);
			} else c.side = true;
		}
	});
}
function link(I){
	const ids = /* @__PURE__ */ new Map();
	for (const c of I.cells) if (c.e.id !== void 0) ids.set(c.e.id, c);
	const joins = /* @__PURE__ */ new Set();
	const join = (f, c) => {
		const k = f.id * 1e6 + c.id;
		if (f === c || joins.has(k)) return;
		joins.add(k);
		f.coarse.push(c.id);
		c.fine.push(f.id);
	};
	for (const c of I.cells) for (const k of c.e.covers ?? []) {
		const f = ids.get(k);
		if (f) join(f, c);
	}
	for (const ch of I.chains.values()) {
		if (ch.length < 2) continue;
		const grids = ch.map((l) => grid(l.filter((c) => !c.side)));
		const keyed = ch.map((l) => {
			const m = /* @__PURE__ */ new Map();
			for (const c of l) {
				const ks = I.named ? [c.name] : [...c.e.objects ?? [], ...c.e.iobjects ?? []].map((o) => o[0]);
				for (const k of ks) {
					const q = m.get(k);
					if (!q) m.set(k, [c]);
					else if (q.at(-1) !== c) q.push(c);
				}
			}
			return m;
		});
		for (let r = 0; r < ch.length - 1; r++) for (const c of ch[r]) {
			if (c.side) continue;
			const ks = I.named ? [c.name] : [...c.e.objects ?? [], ...c.e.iobjects ?? []].map((o) => o[0]);
			let found = false;
			const left = new Set(ks);
			for (let s = r + 1; s < ch.length && (left.size || !found); s++) {
				let here = false;
				for (const k of left) {
					const l = keyed[s].get(k);
					if (!l) continue;
					for (const o of l) {
						if (o.e.covers) continue;
						join(c, o);
						here = true;
					}
					left.delete(k);
				}
				if (here) found = true;
				if (I.keyed) continue;
				if (found) break;
				for (const o of grids[s].at(c.x, c.z)) {
					if (o.e.covers) continue;
					join(c, o);
					found = true;
				}
				if (!found) for (const o of grids[s].over(c)) {
					if (o.e.covers) continue;
					join(c, o);
					found = true;
				}
			}
		}
	}
}
return [wordRank,readTier,tiersOf,median,gkey,isGround,markSides,link];`,8,[0],"WORDS,SHADE$2,PART");
var __bc7=__bcu("load-plan/steady-latefade-walls-first",6,()=>[],{get WALL(){return WALL}},"__bck",`function wallShift(layer,tier){
	if (/^(u-)?facade$|^u-shops-hero$/.test(layer ?? "")) return __bcl.WALL[tier] ?? (tier === "roof" ? .3 : 0);
	return /^u-(r-dayfront|shops-signs)$/.test(layer ?? "") ? .3 : 0;
}
function markWalls(layers,cells){
	let i = 0;
	const of = /* @__PURE__ */ new Map();
	for (const L of layers ?? []) for (const c of L.cells ?? []) {
		if (!(c.len > 0)) continue;
		const s = wallShift(L.name, c.tier), C = cells[i++];
		if (!s || !C) continue;
		C.wallShift = s;
		if (s > 0) continue;
		const hero = L.name === "u-shops-hero" ? /^(.+)\\.(\\d+)$/.exec(c.id ?? "") : null;
		if (L.name === "u-shops-hero" && !hero) continue;
		const keys = hero ? [hero[1]] : [...new Set((c.objects ?? []).map((o) => o[0]))], tier = hero ? hero[2] : c.tier;
		C.wallOf = [];
		for (const k of keys) {
			let b = of.get(k);
			if (!b) of.set(k, b = /* @__PURE__ */ new Map());
			let l = b.get(tier);
			if (!l) b.set(tier, l = []);
			l.push(C);
			C.wallOf.push({
				k,
				b,
				l
			});
		}
	}
}
return [wallShift,markWalls];`,2,[0],"WALL");
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const rotl = (x, r) => x << r | x >>> 32 - r;
const mix = (h) => {
	h = Math.imul(h ^ h >>> 16 | 0, 0x85ebca6b);
	h = Math.imul(h ^ h >>> 13 | 0, 0xc2b2ae35);
	return h ^ h >>> 16 | 0;
};
/** src/core/pack-slots.ts `checksum`. */
const PIECE = 16384, piece = new Int32Array(PIECE), pieceBytes = new Uint8Array(piece.buffer);
function checksum(u) {
	const len = u.byteLength, n = len >>> 2, whole = n & -4, off = u.byteOffset & 3, step = off ? PIECE : whole || 4;
	const w = off ? piece : new Int32Array(u.buffer, u.byteOffset, n);
	let a = 625341585 ^ len, c = 0x9e3779b9 ^ len, d = 0x7f4a7c15, e = 0x6a09e667, i = 0;
	for (; i < whole; i += step) {
		const m = Math.min(step, whole - i);
		if (off) pieceBytes.set(new Uint8Array(u.buffer, u.byteOffset + i * 4, m * 4));
		for (let k = 0; k < m; k += 4) {
			a = Math.imul(rotl(a + Math.imul(w[k], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			c = Math.imul(rotl(c + Math.imul(w[k + 1], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			d = Math.imul(rotl(d + Math.imul(w[k + 2], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			e = Math.imul(rotl(e + Math.imul(w[k + 3], 0x85ebca6b) | 0, 13), 0x9e3779b1);
		}
	}
	for (i = whole; i < n; i++) a = Math.imul(rotl(a + Math.imul(u[i * 4] | u[i * 4 + 1] << 8 | u[i * 4 + 2] << 16 | u[i * 4 + 3] << 24, 0x85ebca6b) | 0, 17), 668265263);
	for (let k = n * 4; k < len; k++) c = Math.imul(rotl(c + Math.imul(u[k], 374761393) | 0, 11), 0x9e3779b1);
	const x = mix(rotl(a, 1) + rotl(c, 7) + rotl(d, 12) + rotl(e, 18) | 0), y = mix(Math.imul(a ^ d, 0x85ebca6b) ^ Math.imul(c ^ e, 0xc2b2ae35) ^ x | 0);
	let s = "";
	for (let k = 0; k < 30; k += 6) s += ABC[x >>> k & 63] + ABC[y >>> k & 63];
	return s;
}
/** Where each top folder of a drop appears under the build. Decoders are modules and ship with the build. */
const MOUNTS = {
	data: "slate-000000000000/data/",
	cutover: "cutover/"
};
/** Folders under those that belong to the client build. */
const CLIENT = ["cutover/stall/", "cutover/boot/files.bin"];
const GAP$2 = 131072, MOST$6 = 16 << 20, KEEP$2 = 48 << 20, WAIT = 8, STREAMS = 8;
const TYPES = {
	json: "application/json",
	webp: "image/webp",
	jpg: "image/jpeg",
	png: "image/png",
	js: "text/javascript",
	mjs: "text/javascript",
	txt: "text/plain"
};
/** A fault no retry mends. */
const fault = (why) => Object.assign(/* @__PURE__ */ new Error(`shipped scenery: ${why}`), {
	final: true,
	shipped: true
});
/** Gives back memory nobody reads any more. */
const free = (x) => {
	const b = x.buffer ?? x;
	if (b.byteLength && b.transfer) try {
		b.transfer(0);
	} catch {}
};
/** A Response holding `b`, which is the caller's alone. */
const reply = (b, init) => {
	const r = new Response(b, init);
	free(b);
	return r;
};
const inflate = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
const plain = async (u, codec, size) => {
	if (!codec) return u;
	if (codec !== "d" && codec !== "z") throw fault(`unknown codec ${codec}`);
	let b;
	try {
		b = await inflate(u);
	} catch {
		throw fault("a cell does not unpack");
	}
	if (size !== void 0 && b.length !== size) throw fault("short cell");
	return b;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tally = () => ({
	requests: 0,
	bytes: 0,
	peak: 0
});
async function range(get, url, lo, len, fresh, stats) {
	if (url.includes("#")) [get, url] = awayRange(get, url);
	for (let i = 0;; i++) {
		let wait = 200 * (i + 1);
		try {
			stats.requests++;
			const r = await get(url, {
				headers: { range: `bytes=${lo}-${lo + len - 1}` },
				...fresh && { cache: "reload" }
			});
			if (r.status === 429) wait = Math.min(1e4, Math.max(1e3, (+r.headers.get("retry-after") || 0) * 1e3));
			if (!r.ok) throw Object.assign(/* @__PURE__ */ new Error(`${url}: ${r.status}`), { final: r.status < 500 && r.status !== 429 });
			const b = new Uint8Array(await r.arrayBuffer());
			stats.bytes += b.length;
			const out = r.status === 200 ? b.subarray(lo, lo + len) : b;
			if (out.length !== len) throw new Error(`${url}: short read`);
			return out;
		} catch (e) {
			if (e.final || i >= 4) throw e;
			await sleep(wait);
		}
	}
}
/** One checked download of [lo, hi) of a pack. `list`: [at, stored, sum, what]. */
async function checked(get, url, lo, hi, list, stats) {
	const bad = (b) => list.find(([at, n, sum]) => sum && checksum(b.subarray(at - lo, at - lo + n)) !== sum);
	let b = await range(get, url, lo, hi - lo, false, stats);
	if (!bad(b)) return b;
	free(b);
	b = await range(get, url, lo, hi - lo, true, stats);
	const x = bad(b);
	if (x) throw fault(`${x[3] ? `library file ${x[3]}` : url} holds other bytes; the release was replaced or the file changed`);
	return b;
}
/** Lets at most STREAMS downloads of this thread run at once. */
function gate$1(stats) {
	const later = [];
	let busy = 0;
	return async (job) => {
		if (busy >= STREAMS) await new Promise((ok) => later.push(ok));
		else busy++;
		stats.peak = Math.max(stats.peak ?? 0, busy);
		try {
			return await job();
		} finally {
			const next = later.shift();
			if (next) next();
			else busy--;
		}
	};
}
/**
* Reads stored cells. Cells asked for in the same moment, by any caller, travel together when they lie close;
* a cell already on its way is not asked for twice. Each cell is checked.
*/
function store(urls, get, stats, wait = 0, slot = gate$1(stats)) {
	const flying = /* @__PURE__ */ new Map();
	let queue = [], timer = null;
	const send = async (r) => {
		try {
			const b = await slot(() => checked(get, urls[r.u], r.lo, r.hi, r.m.map(({ c }) => [
				c[1],
				c[2],
				c[5]
			]), stats));
			const out = await Promise.all(r.m.map(({ c }) => plain(b.subarray(c[1] - r.lo, c[1] - r.lo + c[2]), c[4], c[3])));
			if (r.m.every(({ c }) => c[4])) free(b);
			r.m.forEach((q, i) => {
				flying.delete(q.k);
				q.ok(out[i]);
			});
		} catch (e) {
			for (const q of r.m) {
				flying.delete(q.k);
				q.no(e);
			}
		}
	};
	const flush = () => {
		timer = null;
		const list = queue.sort((p, q) => p.c[0] - q.c[0] || p.c[1] - q.c[1]);
		queue = [];
		const runs = [];
		let g = null;
		for (const q of list) {
			const [u, at, n] = q.c;
			if (g && g.u === u && at - g.hi <= GAP$2 && at + n - g.lo <= MOST$6) {
				g.hi = Math.max(g.hi, at + n);
				g.m.push(q);
			} else runs.push(g = {
				u,
				lo: at,
				hi: at + n,
				m: [q]
			});
		}
		runs.forEach(send);
	};
	return (list) => {
		const all = list.map((c) => {
			const k = `${c[0]}:${c[1]}:${c[2]}`;
			let p = flying.get(k);
			if (!p) {
				p = new Promise((ok, no) => queue.push({
					k,
					c,
					ok,
					no
				}));
				flying.set(k, p);
			}
			return p;
		});
		if (queue.length && !timer) {
			if (wait) timer = setTimeout(flush, wait);
			else flush();
		}
		return Promise.all(all);
	};
}
const hrefOf = (input, root) => {
	try {
		const u = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url, root);
		return u.origin + u.pathname;
	} catch {
		return "";
	}
};
const mounted = (root) => {
	const mounts = Object.values(MOUNTS).map((m) => root + m), own = CLIENT.map((m) => root + m);
	return (href) => mounts.some((m) => href.startsWith(m)) && !own.some((m) => href.startsWith(m));
};
const rangeOf = (input, init) => /^bytes=(\d+)-(\d*)$/.exec(new Headers(init?.headers ?? (typeof input === "object" ? input.headers : void 0)).get("range") ?? "");
const CELL$1 = 7, ROW$1 = 4, SUMLEN = 10;
/** Whole numbers below 2^31 take four bytes; anything else takes eight. */
const column = (list) => list.every((v) => (v | 0) === v) ? Int32Array.from(list) : Float64Array.from(list);
const usual = (s) => typeof s === "string" && s.length === SUMLEN;
/** Checksums side by side in one string; unusual ones apart. */
function sumsOf(list) {
	const odd = {}, parts = new Array(list.length);
	for (let i = 0; i < list.length; i++) if (usual(list[i])) parts[i] = list[i];
	else {
		parts[i] = " ".repeat(SUMLEN);
		odd[i] = list[i];
	}
	return {
		text: parts.join(""),
		odd
	};
}
const sumAt = (S, i) => Object.hasOwn(S.odd, i) ? S.odd[i] : S.text.slice(i * SUMLEN, (i + 1) * SUMLEN);
/** `table` as `openShipped` builds it, in columns. */
function flatten({ root, urls, addrs, files, libs, outside }) {
	const names = Object.keys(files), keys = Object.keys(libs), codecs = [], codecOf = /* @__PURE__ */ new Map();
	const size = [], first = [0], cells = [], sums = [], lsize = [], lfirst = [0], rows = [], lsums = [];
	for (const f of names) {
		const [n, spans] = files[f];
		size.push(n);
		for (const s of spans) {
			let c = codecOf.get(s[5]);
			if (c === void 0) codecOf.set(s[5], c = codecs.push(s[5]) - 1);
			cells.push(s[0], s[1], s[2], s[3], s[4], c, s[7]);
			sums.push(s[6]);
		}
		first.push(sums.length);
	}
	for (const k of keys) {
		const [n, list] = libs[k];
		lsize.push(n);
		for (const r of list) {
			rows.push(r[0], r[1], r[2], r[3]);
			lsums.push(r[4]);
		}
		lfirst.push(lsums.length);
	}
	return {
		root,
		urls,
		addrs,
		outside,
		flat: {
			names,
			size: column(size),
			first: Int32Array.from(first),
			cells: column(cells),
			sums: sumsOf(sums),
			codecs,
			keys,
			lsize: column(lsize),
			lfirst: Int32Array.from(lfirst),
			rows: column(rows),
			lsums: sumsOf(lsums)
		}
	};
}
/** Reads a flattened table. */
function view(F) {
	const { names, size, first, cells: C, sums, codecs, keys, lsize, lfirst, rows: L, lsums } = F;
	const at = /* @__PURE__ */ new Map(), lat = /* @__PURE__ */ new Map();
	names.forEach((f, i) => at.set(f, i));
	keys.forEach((k, i) => lat.set(k, i));
	const cell = (i) => {
		const o = i * CELL$1;
		return [
			C[o],
			C[o + 1],
			C[o + 2],
			C[o + 3],
			C[o + 4],
			codecs[C[o + 5]],
			sumAt(sums, i),
			C[o + 6]
		];
	};
	const row = (i) => {
		const o = i * ROW$1;
		return [
			L[o],
			L[o + 1],
			L[o + 2],
			L[o + 3],
			sumAt(lsums, i)
		];
	};
	const list = (a, b, of) => {
		const out = [];
		for (let i = a; i < b; i++) out.push(of(i));
		return out;
	};
	/** The first cell of file `k` that ends past `lo`. */
	const find = (k, lo) => {
		let a = first[k], b = first[k + 1];
		while (a < b) {
			const m = a + b >> 1, o = m * CELL$1;
			if (C[o] + C[o + 4] <= lo) a = m + 1;
			else b = m;
		}
		return a;
	};
	return {
		has: (f) => at.has(f),
		size: (f) => size[at.get(f)],
		/** Cells of `f` that reach into [lo, hi). */
		span(f, lo, hi) {
			const k = at.get(f), out = [];
			for (let i = find(k, lo), e = first[k + 1]; i < e && C[i * CELL$1] < hi; i++) out.push(cell(i));
			return out;
		},
		/** [address, offset] of one plain cell holding all of [off, off + len), or null. */
		place(f, off, len) {
			const k = at.get(f);
			if (k === void 0 || !(len > 0)) return null;
			const i = find(k, off), o = i * CELL$1;
			if (i >= first[k + 1] || codecs[C[o + 5]] || off < C[o] || off + len > C[o] + C[o + 4]) return null;
			return [C[o + 6], C[o + 2] + off - C[o]];
		},
		/** Calls `file` and `lib` for every plain cell and library range, keeping no copy of them. */
		plain(file, lib) {
			for (let o = 0; o < C.length; o += CELL$1) if (!codecs[C[o + 5]]) file(C[o + 6], C[o + 2], C[o + 3]);
			for (let o = 0; o < L.length; o += ROW$1) lib(L[o + 2], L[o + 3], L[o + 1]);
		},
		lib(key) {
			const k = lat.get(typeof key === "string" ? key : String(key));
			return k === void 0 ? null : [lsize[k], list(lfirst[k], lfirst[k + 1], row)];
		},
		/** [length, address, offset] of a recorded library range, or null. */
		libRange(key, inner, len) {
			const k = lat.get(typeof key === "string" ? key : String(key));
			if (k === void 0) return null;
			const n = len > 0 ? len : lsize[k] - inner;
			for (let i = lfirst[k], e = lfirst[k + 1]; i < e; i++) {
				const o = i * ROW$1;
				if (L[o] === inner && L[o + 1] === n) return [
					n,
					L[o + 2],
					L[o + 3]
				];
			}
			return null;
		},
		file: (k) => [size[k], list(first[k], first[k + 1], cell)],
		/**
		* Per address, the plain cells and library ranges behind it in stored order: [at, len, sum, what, path, off].
		* The first claim on a stored range wins.
		*/
		back(n) {
			const by = Array.from({ length: n }, () => []), total = first[names.length];
			const owner = new Int32Array(total + lfirst[keys.length]);
			const A = (j) => j < total ? C[j * CELL$1 + 2] : L[(j - total) * ROW$1 + 3], N = (j) => j < total ? C[j * CELL$1 + 3] : L[(j - total) * ROW$1 + 1];
			for (let k = 0; k < names.length; k++) for (let i = first[k]; i < first[k + 1]; i++) if (!codecs[C[i * CELL$1 + 5]]) {
				owner[i] = k;
				by[C[i * CELL$1 + 6]].push(i);
			}
			for (let k = 0; k < keys.length; k++) for (let i = lfirst[k]; i < lfirst[k + 1]; i++) {
				owner[total + i] = k;
				by[L[i * ROW$1 + 2]].push(total + i);
			}
			return by.map((l) => {
				l.sort((p, q) => A(p) - A(q) || N(p) - N(q));
				const ids = [];
				for (let i = 0; i < l.length; i++) if (!i || A(l[i]) !== A(l[i - 1]) || N(l[i]) !== N(l[i - 1])) ids.push(l[i]);
				const m = ids.length, K = C instanceof Int32Array && L instanceof Int32Array && ids.every((j) => (A(j) + N(j) | 0) === A(j) + N(j)) ? Int32Array : Float64Array;
				const from = new K(m), len = new K(m), reach = new K(m), who = Int32Array.from(ids);
				let far = 0;
				for (let i = 0; i < m; i++) {
					from[i] = A(ids[i]);
					len[i] = N(ids[i]);
					reach[i] = far = Math.max(far, from[i] + len[i]);
				}
				return {
					length: m,
					from,
					len,
					reach,
					lib: (i) => who[i] >= total && !!keys[owner[who[i]]],
					file: (i) => who[i] < total,
					get(i) {
						const j = who[i];
						return j < total ? [
							from[i],
							len[i],
							sumAt(sums, j),
							"",
							names[owner[j]],
							C[j * CELL$1]
						] : [
							from[i],
							len[i],
							sumAt(lsums, j - total),
							keys[owner[j]],
							null,
							0
						];
					}
				};
			});
		}
	};
}
/** The plain shape of a flattened table, built only for whoever looks inside. */
function shown(T, V) {
	const F = T.flat, files = {}, seen = /* @__PURE__ */ new Map();
	const file = (k) => {
		let e = seen.get(k);
		if (!e) seen.set(k, e = V.file(k));
		return e;
	};
	F.names.forEach((f, k) => Object.defineProperty(files, f, {
		enumerable: true,
		configurable: true,
		get: () => file(k)
	}));
	const out = {
		root: T.root,
		urls: T.urls,
		addrs: T.addrs,
		files,
		outside: T.outside
	};
	let libs = null;
	const all = () => {
		const l = {};
		for (const k of F.keys) Object.defineProperty(l, k, {
			enumerable: true,
			configurable: true,
			get: () => V.lib(k)
		});
		return l;
	};
	Object.defineProperty(out, "libs", {
		enumerable: true,
		configurable: true,
		get: () => libs ??= all()
	});
	Object.defineProperty(out, "plain", { value: V.plain });
	return out;
}
/** The flattened table behind each reader and each plain view of it. */
const packed = /* @__PURE__ */ new WeakMap();
/** A reader over a table `openShipped` made, plain or flattened. */
function serve(table, get = globalThis.fetch.bind(globalThis), stats = tally(), onFault = () => {}) {
	const T = table.flat ? table : packed.get(table) ?? flatten(table);
	const { root, urls, addrs, outside } = T, V = view(T.flat), slot = gate$1(stats), read = store(urls, get, stats, WAIT, slot);
	const mine = mounted(root), direct = root + "ship/", far = new Set(outside);
	const address = addrs.map((_, i) => direct + i);
	let back = null, held = 0, plainTable = null;
	const kept = /* @__PURE__ */ new Map();
	const id = (s) => `${s[1]}:${s[2]}`;
	async function bytes(f, lo, hi) {
		const want = V.span(f, lo, hi);
		const got = /* @__PURE__ */ new Map(), need = [];
		for (const s of want) {
			const k = id(s);
			if (kept.has(k)) got.set(k, kept.get(k));
			else need.push(s);
		}
		(await read(need.map((s) => s.slice(1, 7)))).forEach((c, i) => got.set(id(need[i]), c));
		const out = new Uint8Array(hi - lo);
		for (const s of want) {
			const c = got.get(id(s)), from = Math.max(lo, s[0]), to = Math.min(hi, s[0] + s[4]);
			out.set(c.subarray(from - s[0], to - s[0]), from - lo);
			if (to - from < s[4] && !kept.has(id(s))) {
				kept.set(id(s), c.byteLength === c.buffer.byteLength ? c : c.slice());
				held += c.length;
				for (const [k, v] of kept) {
					if (held <= KEEP$2) break;
					kept.delete(k);
					held -= v.length;
				}
			}
		}
		return out.buffer;
	}
	const name = (input) => {
		const href = hrefOf(input, root);
		if (href.startsWith(root)) {
			const f = decodeURIComponent(href.slice(root.length));
			if (mine(href) || far.has(f)) return f;
		}
		return null;
	};
	/**
	* For readers that merge ranges themselves: [address, offset] where one whole stored range lies, or null.
	* Reads at that address are checked like any other.
	*/
	function place(url, off, len) {
		const f = name(url), q = f !== null ? V.place(f, off, len) : null;
		return q && [address[q[0]], q[1]];
	}
	/** [address, offset, length] of a library range the bake recorded. */
	function lib(key, inner = 0, len) {
		const r = V.libRange(key, inner, len);
		if (!r) throw fault(`library range ${key}@${inner}+${len ?? "rest"} is not one this bake recorded`);
		return [
			address[r[1]],
			r[2],
			r[0]
		];
	}
	const number = (url) => typeof url === "string" && url.startsWith(direct) ? +url.slice(direct.length) : -1;
	const index = () => back ??= V.back(addrs.length);
	const under = (l, at) => {
		let a = 0, b = l.length;
		while (a < b) {
			const m = a + b >> 1;
			if (l.reach[m] <= at) a = m + 1;
			else b = m;
		}
		return a;
	};
	/** The reverse of `place`: [path under the build, offset]. */
	function origin(url, at) {
		const a = number(url);
		if (a < 0) return null;
		const l = index()[a];
		if (!l) return null;
		for (let i = under(l, at); i < l.length && l.from[i] <= at; i++) if (l.file(i) && at < l.from[i] + l.len[i]) {
			const x = l.get(i);
			return [x[4], x[5] + at - x[0]];
		}
		return null;
	}
	/** One span a caller planned is one download, widened to whole cells so that each can be checked. Only spans past MOST are split. */
	async function placed(a, lo, hi) {
		const l = index()[a];
		if (!l) throw fault(`no address ${a}`);
		const list = [];
		let from = lo, to = hi;
		for (let i = under(l, lo); i < l.length && l.from[i] < hi; i++) {
			const x0 = l.from[i], x1 = x0 + l.len[i];
			if (x1 <= lo) continue;
			if ((x0 < lo || x1 > hi) && l.lib(i)) continue;
			list.push(l.get(i));
			from = Math.min(from, x0);
			to = Math.max(to, x1);
		}
		const url = urls[addrs[a][0]];
		if (to - from <= MOST$6 || list.length < 2) {
			const b = await slot(() => checked(get, url, from, to, list, stats));
			if (lo === from && hi === to && b.byteLength === b.buffer.byteLength) return b.buffer;
			const out = b.buffer.slice(b.byteOffset + lo - from, b.byteOffset + hi - from);
			free(b);
			return out;
		}
		const runs = [];
		let g = null;
		for (const x of list) if (g && (x[0] < g.hi || x[0] + x[1] - g.lo <= MOST$6)) {
			g.hi = Math.max(g.hi, x[0] + x[1]);
			g.list.push(x);
		} else runs.push(g = {
			lo: x[0],
			hi: x[0] + x[1],
			list: [x]
		});
		const out = new Uint8Array(hi - lo);
		await Promise.all(runs.map(async (r) => {
			const b = await slot(() => checked(get, url, r.lo, r.hi, r.list, stats)), s = Math.max(lo, r.lo), e = Math.min(hi, r.hi);
			out.set(b.subarray(s - r.lo, e - r.lo), s - lo);
			free(b);
		}));
		return out.buffer;
	}
	async function answer(input, init) {
		const a = number(input);
		if (a >= 0) {
			const m = rangeOf(input, init);
			if (!m || !m[2]) return new Response(null, { status: 400 });
			const lo = +m[1], hi = +m[2] + 1;
			return reply(await placed(a, lo, hi), {
				status: 206,
				headers: { "content-length": String(hi - lo) }
			});
		}
		const f = name(input);
		if (f === null || far.has(f) && !rangeOf(input, init)) return get(input, init);
		if (!V.has(f)) return new Response(null, { status: 404 });
		const size = V.size(f);
		const type = {
			"content-type": TYPES[f.slice(f.lastIndexOf(".") + 1)] ?? "application/octet-stream",
			"accept-ranges": "bytes"
		};
		const m = rangeOf(input, init);
		if (!m) return reply(await bytes(f, 0, size), {
			status: 200,
			headers: {
				...type,
				"content-length": String(size)
			}
		});
		const lo = +m[1], hi = Math.min(size, m[2] ? +m[2] + 1 : size);
		if (lo >= hi) return new Response(null, { status: 416 });
		return reply(await bytes(f, lo, hi), {
			status: 206,
			headers: {
				...type,
				"content-length": String(hi - lo),
				"content-range": `bytes ${lo}-${hi - 1}/${size}`
			}
		});
	}
	const told = (e) => {
		if (e?.shipped) onFault(e.message);
		throw e;
	};
	const fetch = (input, init) => answer(input, init).catch(told);
	/** Answers every fetch of this thread for shipped files. */
	function install(G = globalThis) {
		G.fetch = fetch;
		G.__shipped = api;
		return api;
	}
	const api = {
		get table() {
			if (!plainTable) packed.set(plainTable = shown(T, V), T);
			return plainTable;
		},
		fetch,
		bytes,
		install,
		stats,
		place,
		origin,
		lib: (k, i, n) => {
			try {
				return lib(k, i, n);
			} catch (e) {
				return told(e);
			}
		},
		has: (f) => V.has(f),
		apart: (url) => addrs[number(url)]?.[1] === 1
	};
	packed.set(api, T);
	return api;
}
/** Records the first fault of a page and announces it. */
function report(message, G = globalThis) {
	if (G.__shipFault) return;
	G.__shipFault = message;
	console.error(`[ship] ${message}`);
	if (typeof G.dispatchEvent === "function" && typeof CustomEvent === "function") G.dispatchEvent(new CustomEvent("shipfault", { detail: message }));
}
/** Workers that carry the listener in an unbundled engine. */
const WORKERS = ["load-plan.js", "boot-ahead.js"];
/** Hands the table to each worker started from here whose script `takes` accepts. */
function handOver(takes, G = globalThis, S = G.__shipped) {
	if (typeof G.Worker !== "function") return;
	if (G.__shippedWorkers) {
		G.__shippedWorkers.push(takes);
		return;
	}
	const all = G.__shippedWorkers = [takes];
	const here = G.location?.href ?? S.table.root, table = packed.get(S) ?? S.table;
	G.Worker = new Proxy(G.Worker, { construct(C, args, to) {
		const w = Reflect.construct(C, args, to);
		const href = hrefOf(String(args[0]), here);
		if (all.some((t) => t(href))) {
			w.addEventListener?.("message", (e) => {
				if (e.data?.shipFault) {
					e.stopImmediatePropagation();
					report(e.data.shipFault, G);
				}
			});
			w.postMessage({ shipped: table });
		}
		return w;
	} });
}
/**
* In a worker: takes the table the page sent ahead of every other message. Import this first. Other wrappers of
* fetch set up before the table arrives keep working, because the table is looked up on each call.
*/
function listen$1(takes = () => false, G = globalThis) {
	if (typeof G.addEventListener !== "function" || typeof document !== "undefined" || G.__shippedListen) return;
	G.__shippedListen = true;
	let inner = G.fetch.bind(G);
	if (G.fetch.beneath) inner.beneath = G.fetch.beneath;
	let S = null;
	G.fetch = (input, init) => S ? S.fetch(input, init) : inner(input, init);
	G.addEventListener("message", (e) => {
		if (!e.data?.shipped) return;
		e.stopImmediatePropagation();
		inner = awayThrough(e.data.shipped.urls, inner);
		S = serve(e.data.shipped, inner, tally(), (m) => G.postMessage({ shipFault: m }));
		G.__shipped = S;
		handOver(takes, G, S);
	});
}
const AWAY$2 = "https://uiuc-assets.chokshi.org/";
const AWAY_NAME = /^p-[0-9a-f]{64}\.bin$/, AWAY_SLOT = "id-away-";
const LOCAL = [
	"localhost",
	"127.0.0.1",
	"[::1]"
], LOCAL_BASE = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):([1-9]\d{0,4})\/$/;
const ONE_RANGE = /^bytes=\d+-\d*$/;
const localBase = (at) => {
	const m = typeof at === "string" ? LOCAL_BASE.exec(at) : null;
	return !!m && +m[1] <= 65535;
};
const webAt = (href) => {
	try {
		const u = new URL(href ?? ""), o = u.protocol === "blob:" ? new URL(u.origin) : u;
		return o.protocol === "http:" || o.protocol === "https:" ? o : null;
	} catch {
		return null;
	}
};
/** Where away packs are read from. On loopback that is always loopback, and `awayAt` counts only there. */
function awayBase(awayAt, lib, href = globalThis.location?.href) {
	const page = webAt(href), u = page ?? webAt(lib);
	if (u && LOCAL.includes(u.hostname)) return localBase(awayAt) ? awayAt : `${u.origin}/__away/`;
	if (!page && href === void 0) {
		if (localBase(awayAt)) return awayAt;
		throw fault("away packs need a page or a loopback address");
	}
	return AWAY$2;
}
/** What an away request carries: one Range, and no cookies, referrer or other headers. */
function awayInit(init) {
	const out = {
		mode: "cors",
		credentials: "omit",
		referrerPolicy: "no-referrer"
	};
	const range = init?.headers ? new Headers(init.headers).get("range") : null;
	if (range !== null) {
		if (!ONE_RANGE.test(range)) throw new TypeError("away packs are read one range at a time");
		out.headers = { range };
	}
	if (init?.signal) out.signal = init.signal;
	if (init?.cache && init.cache !== "only-if-cached") out.cache = init.cache;
	if (init?.priority) out.priority = init.priority;
	return out;
}
/** A fetch of away packs: `to(url)` gives the away address of a site address, or nothing. */
function awayGet(get, to) {
	const wrap = (g) => (input, init) => {
		const req = typeof Request === "function" && input instanceof Request ? input : null;
		const at = to(req ? req.url : String(input));
		if (!at) return g(input, init);
		let o;
		try {
			o = awayInit(req ? {
				headers: req.headers,
				signal: req.signal,
				cache: req.cache,
				...init
			} : init);
		} catch (e) {
			return Promise.reject(e);
		}
		return g(at, o);
	};
	return typeof get.beneath === "function" ? get.beneath(wrap) : wrap(get);
}
/** The away address of pack `name`. */
const awayUrl = (name, awayAt, lib) => {
	if (!AWAY_NAME.test(name)) throw fault("not an away pack");
	return awayBase(awayAt, lib) + name;
};
const awayGets = /* @__PURE__ */ new WeakMap();
/** `get` with the away packs named in `map` (site address -> away address) translated. One per `get`. */
function awayUnder(get) {
	let A = awayGets.get(get);
	if (!A) {
		const map = /* @__PURE__ */ new Map();
		A = {
			map,
			get: awayGet(get, (u) => map.get(u) ?? (u.includes(AWAY_SLOT) ? map.get(hrefOf(u, globalThis.location?.href)) : void 0))
		};
		awayGets.set(get, A);
	}
	return A;
}
/** Learns the away pack a table address names and returns its site address. */
function learn(A, url) {
	const [at, name, awayAt] = url.split("#");
	if (!A.map.has(at)) A.map.set(at, awayUrl(name, awayAt, at));
	return at;
}
const marked = (url) => typeof url === "string" && url.includes("#") && url.includes(AWAY_SLOT);
/** [get, site address] for a read of `url`. */
function awayRange(get, url) {
	if (!marked(url)) return [get, url];
	const A = awayUnder(get);
	return [A.get, learn(A, url)];
}
/** `get` that also sends direct reads of a table's away packs away. */
function awayThrough(urls, get) {
	const list = (urls ?? []).filter(marked);
	if (!list.length) return get;
	const A = awayUnder(get);
	for (const u of list) learn(A, u);
	return A.get;
}
// ship-list.js
/** Worker modules, relative to rt/. Filled in by tools/cutover/boot/bundle.mjs. */
const LIST = [
	"boot-ahead.js",
	"load-work.js",
	"load-plan.js",
	"ultra/plug-work.js"
];
const names = new Set((Array.isArray(LIST) ? LIST : WORKERS).map((f) => new URL(f, new URL("./ship-list.js", import.meta.url).href).href));
const takes = (href) => names.has(href);
// ship-work.js
listen$1(takes);
// steady-cover-split-plan.js
let plan$1 = null, of = null, sent = null;
const memo = /* @__PURE__ */ new Map();
let paving = null;
const coverStats$1 = {
	cells: 0,
	ms: 0,
	maxMs: 0,
	failed: 0
};
function coverPlan(fn) {
	plan$1 = fn;
}
function coverBegin$1(layers, cells, cfg) {
	memo.clear();
	sent = cfg?.coverSplit ?? null;
	pavingBegin(layers, cells, cfg);
	try {
		of = plan$1 ? plan$1(layers, cells, cfg) : null;
	} catch (e) {
		of = null;
		coverStats$1.failed++;
		coverStats$1.error = String(e?.message ?? e);
	}
}
/** What the decode worker needs for cell `c`, or null. */
function coverJob(c) {
	if (!c || c.id === void 0 || c.modelBase === void 0 || !of && !sent) return null;
	if (memo.has(c.id)) return memo.get(c.id);
	let job = null;
	const ahead = paving?.get(c.id);
	try {
		const r = of ? of(c.id) : sent[c.id];
		const o = Array.isArray(r) ? { rects: r } : r;
		if (o && (o.rects?.length || o.owners)) job = {
			...o,
			rects: o.rects ?? [],
			...c.tagged && { tagged: c.tagged }
		};
		if (ahead) job = job ? {
			...job,
			paving: ahead
		} : {
			paving: ahead,
			uncut: true
		};
	} catch (e) {
		coverStats$1.failed++;
		coverStats$1.error = String(e?.message ?? e);
	}
	memo.set(c.id, job);
	return job;
}
function pavingBegin(layers, cells, cfg) {
	paving = null;
	if (!cfg?.paving) return;
	paving = /* @__PURE__ */ new Map();
	sent ??= {};
	let id = 0;
	(layers ?? []).forEach((L, i) => {
		for (const c of L.cells ?? []) if (c.len > 0) {
			if (cfg.paving[i] && c.tier !== "shadow") paving.set(id, cfg.paving[i]);
			id++;
		}
	});
}
/** The tags cell `c` is drawn with. */
const coverTags = (c) => c.coverTagged ?? c.tagged;
let decoded = null;
/** fn(c, parts) sees every cell decoded. */
function coverDecoded(fn) {
	decoded = fn;
}
function coverDone(c, r) {
	c.coverTagged = r.cover?.tagged ?? null;
	c.coverSeen = r.parts;
	decoded?.(c, r.parts);
	if (r.cover) {
		coverStats$1.cells++;
		coverStats$1.ms += r.cover.ms;
		coverStats$1.maxMs = Math.max(coverStats$1.maxMs, r.cover.ms);
	} else if (r.coverError) {
		coverStats$1.failed++;
		coverStats$1.error = r.coverError;
	}
}
/** The `cover` of the clusters of `p` that `keep(f, u, o)` accepts, for a stand-in cut out of it. */
function coverCut(p, keep) {
	const C = p.cover;
	if (!C) return null;
	const n = p.cluster.count, u = new Uint32Array(p.buf, p.cluster.off, n * 12), f = new Float32Array(p.buf, p.cluster.off, n * 12);
	const of = [], from = [];
	for (let k = 0; k < n; k++) {
		if (u[k * 12 + 5] < 3 || !keep(f, u, k * 12)) continue;
		of.push(C.of[k]);
		from.push(C.from[k]);
	}
	return {
		of: Int32Array.from(of),
		from: Int32Array.from(from),
		ofI: /* @__PURE__ */ new Int32Array(0),
		ids: C.ids ?? null
	};
}
// steady-cover-index.js
const WORDS = {
	full: 0,
	close: 1,
	near: 2,
	mid: 3,
	middle: 3,
	far: 4,
	distant: 5,
	impostor: 6,
	imp: 6,
	coarse: 7,
	root: 8
};
const PART = /^(shadows?|shade|cast|contact|glow|glowing|decals?|roof|detail|trim|mulch|overlay)$/;
const SHADE$2 = /^(shadows?|shade|cast|contact)$/;
const NONE = Object.freeze([]);
const wordRank = (a0)=>{return (__bc6.h=1,__bc6.c[0])(a0)};
/** { stem, rank } of a tier name, or null when the name says nothing about a level. */
function readTier(a0){return (__bc6.h=1,__bc6.c[1])(a0)}
/** Tiers of one layer: tier -> { chain, rank, part, shade }. */
function tiersOf(a0){return (__bc6.h=1,__bc6.c[2])(a0)}
const median = (a0)=>{return (__bc6.h=1,__bc6.c[3])(a0)};
const GRID$2 = 128;
const gkey = (a0,a1)=>{return (__bc6.h=1,__bc6.c[4])(a0,a1)};
function grid(list) {
	const g = /* @__PURE__ */ new Map(), wide = [];
	for (const c of list) {
		if (c.h > 512) {
			wide.push(c);
			continue;
		}
		for (let i = Math.floor((c.x - c.h) / GRID$2); i <= Math.floor((c.x + c.h) / GRID$2); i++) for (let j = Math.floor((c.z - c.h) / GRID$2); j <= Math.floor((c.z + c.h) / GRID$2); j++) {
			const k = gkey(i, j), l = g.get(k);
			if (l) l.push(c);
			else g.set(k, [c]);
		}
	}
	const at = (x, z) => {
		const out = [];
		for (const c of g.get(gkey(Math.floor(x / GRID$2), Math.floor(z / GRID$2))) ?? []) if (Math.abs(c.x - x) <= c.h && Math.abs(c.z - z) <= c.h) out.push(c);
		for (const c of wide) if (Math.abs(c.x - x) <= c.h && Math.abs(c.z - z) <= c.h) out.push(c);
		return out;
	};
	const over = (c) => {
		const out = /* @__PURE__ */ new Set();
		const hit = (o) => Math.abs(o.x - c.x) < o.h + c.h - .5 && Math.abs(o.z - c.z) < o.h + c.h - .5;
		if (c.h > 512) {
			for (const o of list) if (hit(o)) out.add(o);
		} else {
			for (let i = Math.floor((c.x - c.h) / GRID$2); i <= Math.floor((c.x + c.h) / GRID$2); i++) for (let j = Math.floor((c.z - c.h) / GRID$2); j <= Math.floor((c.z + c.h) / GRID$2); j++) for (const o of g.get(gkey(i, j)) ?? []) if (hit(o)) out.add(o);
			for (const o of wide) if (hit(o)) out.add(o);
		}
		return [...out];
	};
	return {
		at,
		over
	};
}
const isGround = (a0)=>{return (__bc6.h=1,__bc6.c[5])(a0)};
/** The kind of scenery a layer holds, for those who ask by kind. */
function kindOf$1(L) {
	if (L.cover?.kind) return L.cover.kind;
	if (isGround(L)) return "ground";
	if (L.trees || L.plants) return "trees";
	if (L.bldg) return "buildings";
	const n = String(L.name ?? "");
	if (/tree|veg|plant/.test(n)) return "trees";
	if (/sign/.test(n)) return "signs";
	if (/furn|prop/.test(n)) return "props";
	return "";
}
function coverIndex(layers) {
	const cells = [], L2 = [], owners = /* @__PURE__ */ new Map(), bare = [];
	let base = 0, model = 0;
	for (const L of layers ?? []) {
		const tiers = tiersOf(L), list = [];
		const info = {
			name: L.name,
			L,
			tiers,
			cells: list,
			base,
			model,
			ground: isGround(L),
			kind: kindOf$1(L),
			keyed: false,
			named: false,
			chains: /* @__PURE__ */ new Map()
		};
		for (const e of L.cells ?? []) {
			if (!(e.len > 0)) continue;
			const t = tiers.get(String(e.tier ?? ""));
			const named = /^(.+)\.(\d+)$/.exec(e.id ?? "");
			const c = {
				id: cells.length,
				e,
				layer: info,
				tier: String(e.tier ?? ""),
				x: e.x,
				z: e.cz ?? e.z,
				h: (e.size ?? 128) / 2,
				reach: e.reach ?? 400,
				chain: e.chain !== void 0 ? `=${e.chain}` : t.chain,
				rank: e.chain !== void 0 && Number.isFinite(e.level) ? e.level : t.rank,
				part: t.part,
				shade: t.shade,
				role: "alone",
				coarse: [],
				fine: [],
				owners: [],
				keys: null,
				name: named ? named[1] : null,
				level: named ? +named[2] : -1,
				side: false
			};
			cells.push(c);
			list.push(c);
		}
		info.empty = !list.length;
		base += L.materials?.length ?? 0;
		model += L.models?.length ?? 0;
		L2.push(info);
	}
	for (const I of L2) {
		let statics = 0, keyed = 0, named = 0, levels = 0, insts = 0, clus = 0;
		for (const c of I.cells) {
			if (c.chain === null || c.part) continue;
			levels++;
			insts += c.e.insts ?? 0;
			clus += c.e.clusters ?? 0;
			if (c.e.clusters > 0) {
				statics++;
				if (c.e.objects?.length) keyed++;
			}
			if (c.name !== null) named++;
		}
		I.keyed = statics > 0 && keyed * 2 > statics && clus > insts && (!I.L.cover?.owner || !!I.L.bldg);
		I.named = levels > 0 && named * 2 > levels;
		if (I.named) {
			I.kind ||= "buildings";
			for (const c of I.cells) {
				const m = /^(.+)\.([^.]+)$/.exec(c.e.id ?? "");
				c.name = m ? m[1] : c.e.objects?.[0]?.[0] ?? String(c.e.id);
				if (c.level >= 0) c.rank = c.level;
			}
		}
		for (const c of I.cells) {
			if (c.chain === null) continue;
			let ch = I.chains.get(c.chain);
			if (!ch) I.chains.set(c.chain, ch = /* @__PURE__ */ new Map());
			const l = ch.get(c.rank);
			if (l) l.push(c);
			else ch.set(c.rank, [c]);
		}
		for (const [name, ch] of I.chains) {
			const ranks = [...ch.keys()].sort((a, b) => a - b);
			ranks.forEach((r, i) => {
				for (const c of ch.get(r)) {
					c.rank = i;
					if (ranks.length > 1 && !c.part) c.role = "level";
				}
			});
			I.chains.set(name, ranks.map((r) => ch.get(r)));
		}
		if (I.ground) markSides(I);
		link(I);
		for (const c of I.cells) {
			if (c.part) c.role = "part";
			if (c.role === "level" && !c.coarse.length && !c.fine.length && !c.e.covers) c.role = "alone";
		}
	}
	const weight = /* @__PURE__ */ new Map();
	for (const I of L2) {
		if (!I.keyed) continue;
		for (const c of I.cells) {
			if (c.part || c.chain === null) continue;
			for (const [k, , n] of c.e.objects ?? []) {
				const w = weight.get(k) ?? weight.set(k, /* @__PURE__ */ new Map()).get(k);
				w.set(I, (w.get(I) ?? 0) + n);
			}
		}
	}
	const named = /* @__PURE__ */ new Map();
	for (const I of L2) {
		if (!I.keyed) continue;
		if (I.named) {
			for (const c of I.cells) {
				if (c.part || c.chain === null) continue;
				const key = `L:${c.name}`;
				let o = owners.get(key);
				if (!o) owners.set(key, o = {
					key,
					layer: I,
					cells: [],
					alias: /* @__PURE__ */ new Set()
				});
				o.cells.push(c.id);
				for (const [k] of c.e.objects ?? []) {
					o.alias.add(k);
					if (!named.has(k)) named.set(k, key);
				}
			}
			continue;
		}
		for (const c of I.cells) {
			if (c.part || c.chain === null) continue;
			for (const [k] of c.e.objects ?? []) {
				const w = weight.get(k);
				let best = null, top = -1;
				for (const [J, n] of w) {
					const v = n + (J.L.bldg ? 1e9 : 0);
					if (v > top) {
						top = v;
						best = J;
					}
				}
				if (best !== I) continue;
				let o = owners.get(k);
				if (!o) owners.set(k, o = {
					key: k,
					layer: I,
					cells: [],
					alias: /* @__PURE__ */ new Set()
				});
				if (o.cells.at(-1) !== c.id) o.cells.push(c.id);
			}
		}
	}
	const alias = /* @__PURE__ */ new Map();
	for (const [k, key] of named) {
		if (!owners.has(k)) alias.set(k, key);
		const s = k.startsWith("o:") ? k.slice(2) : k;
		if (!owners.has(s) && !alias.has(s)) alias.set(s, key);
	}
	const replaced = /* @__PURE__ */ new Set(), spots = [];
	for (const I of L2) for (const k of I.L.bldg?.replaced ?? []) replaced.add(`b:${k}`);
	for (const o of owners.values()) if (o.layer.named) spots.push([
		o.key,
		cells[o.cells[0]].x,
		cells[o.cells[0]].z
	]);
	/** The owner of a part keyed `k`, or null. */
	const ownerOf = (k, x, z) => {
		if (owners.has(k)) return k;
		const a = alias.get(k) ?? alias.get(k.startsWith("o:") ? k.slice(2) : k);
		if (a) return a;
		if (!replaced.has(k) || x === void 0) return null;
		let best = null, d = 150;
		for (const [key, u, v] of spots) {
			const e = Math.hypot(u - x, v - z);
			if (e < d) {
				d = e;
				best = key;
			}
		}
		return best;
	};
	const ground = L2.find((I) => I.ground && !I.empty) ?? null;
	for (const I of L2) {
		I.grid = grid(I.cells.filter((c) => !c.part && !c.side));
		I.owns = I.keyed;
		if (I.owns) I.kind ||= "buildings";
	}
	for (const I of L2) {
		const told = [I.L.cover?.owner ?? []].flat().map((n) => L2.find((J) => J.name === n && !J.empty)).filter(Boolean);
		I.follows = told.includes(ground) || !told.length && I.L.detail && ground !== I ? ground : null;
		for (const c of I.cells) {
			const set = /* @__PURE__ */ new Set();
			for (const list of [c.e.objects, c.e.iobjects]) for (const [k] of list ?? []) {
				const o = ownerOf(k, c.x, c.z);
				if (!o) continue;
				const w = owners.get(o);
				if (w.layer === I && !c.part && c.chain !== null) continue;
				for (const id of w.cells) set.add(id);
			}
			if (I.named && c.part) for (const id of owners.get(`L:${c.name}`)?.cells ?? []) set.add(id);
			const tier = I.tiers.get(c.tier)?.owner;
			if (!set.size && (c.part || I.follows)) {
				const J = tier !== void 0 && I.tiers.has(tier) ? I : I.follows ?? (I.chains.size ? I : ground);
				const ch = J === I && tier !== void 0 ? I.tiers.get(tier)?.chain : void 0;
				if (J) {
					for (const o of J.grid.at(c.x, c.z)) if (o.id !== c.id && (ch !== void 0 ? o.chain === ch : o.chain !== null || !J.chains.size)) set.add(o.id);
				}
			}
			if (set.size) c.owners = [...set];
			if (!I.owns && set.size && c.role === "alone") c.role = "part";
			if (c.part) c.role = "part";
		}
		const count = /* @__PURE__ */ new Map();
		for (const c of I.cells) {
			if (c.role === "level" || c.shade || c.part && I.owns) continue;
			if (c.fine.length) continue;
			count.set(c.tier, (count.get(c.tier) ?? 0) + 1);
		}
		for (const [tier, n] of count) bare.push({
			layer: I.name,
			tier,
			cells: n
		});
	}
	const roots = /* @__PURE__ */ new Map();
	const root = (id) => {
		if (roots.has(id)) return roots.get(id);
		const out = /* @__PURE__ */ new Set(), seen = /* @__PURE__ */ new Set([id]), todo = [id];
		while (todo.length) {
			const c = cells[todo.pop()];
			if (!c.coarse.length || c.e.root) out.add(c.id);
			if (c.e.root) continue;
			for (const k of c.coarse) if (!seen.has(k)) {
				seen.add(k);
				todo.push(k);
			}
		}
		const r = [...out];
		roots.set(id, r);
		return r;
	};
	/** The finest cells under `id`, as rects to cut it along. */
	const leaves = (id) => {
		const c = cells[id], out = [], seen = /* @__PURE__ */ new Set();
		const todo = [...c.fine];
		while (todo.length) {
			const k = todo.pop();
			if (seen.has(k)) continue;
			seen.add(k);
			const f = cells[k];
			if (f.fine.length && f.h > 0 && f.fine.some((j) => cells[j].h < f.h)) todo.push(...f.fine);
			else out.push(k);
		}
		return out.filter((k) => cells[k].h < c.h);
	};
	return {
		cells,
		layers: L2,
		bare,
		ownerOf,
		ground,
		byName: new Map(L2.map((I) => [I.name, I])),
		ownerNear: (k) => replaced.has(k),
		role: (id) => cells[id]?.role ?? "alone",
		rank: (id) => cells[id]?.rank ?? 0,
		coarse: (id) => cells[id]?.coarse ?? NONE,
		fine: (id) => cells[id]?.fine ?? NONE,
		root,
		owners: (id) => cells[id]?.owners ?? NONE,
		ownerKeys: owners,
		leaves,
		/** How to cut a coarse cell so that each finer cell under it can be covered alone. */
		split(id) {
			const c = cells[id];
			if (!c || !c.layer.ground || c.side || c.part || !c.fine.length) return null;
			const ids = [], rects = [], seen = /* @__PURE__ */ new Set();
			for (const k of leaves(id)) {
				const f = cells[k], q = `${f.x},${f.z},${f.h}`;
				if (seen.has(q)) continue;
				seen.add(q);
				ids.push(k);
				rects.push([
					f.x - f.h,
					f.z - f.h,
					f.x + f.h,
					f.z + f.h
				]);
			}
			if (ids.length < 2) return null;
			return {
				rects,
				ids,
				anchor: [c.x, c.z],
				spill: 16
			};
		}
	};
}
/** Cells of a ground tier that hold no ground, such as wires alone, and the horizon. */
function markSides(a0){return (__bc6.h=1,__bc6.c[6])(a0)}
function link(a0){return (__bc6.h=1,__bc6.c[7])(a0)}
/** Whether `id` is the last ready level of a place in reach. `is` tells whether a cell is ready. */
function lastReady(I, id, is, inReach) {
	const c = I.cells[id];
	if (!c || c.role !== "level" || !is(id)) return false;
	const ok = (k) => k !== id && is(k);
	if (c.layer.keyed) {
		const keys = c.layer.named ? [`L:${c.name}`] : (c.e.objects ?? []).map((o) => o[0]);
		for (const key of keys) {
			const o = I.ownerKeys.get(key);
			if (!o) continue;
			const ranks = /* @__PURE__ */ new Map();
			for (const k of o.cells) {
				const r = I.cells[k].rank;
				if (r === c.rank) continue;
				ranks.set(r, (ranks.get(r) ?? true) && ok(k));
			}
			if ([...ranks.values()].some(Boolean)) continue;
			if (o.cells.some(inReach)) return true;
		}
		return false;
	}
	const up = (k) => {
		const todo = [...I.coarse(k)], seen = new Set(todo);
		while (todo.length) {
			const j = todo.pop();
			if (ok(j)) return true;
			for (const n of I.coarse(j)) if (!seen.has(n)) {
				seen.add(n);
				todo.push(n);
			}
		}
		return false;
	};
	if (up(id)) return false;
	const down = (k) => {
		const f = I.fine(k);
		if (!f.length) return false;
		for (const j of f) if (!ok(j) && inReach(j) && !down(j)) return false;
		return true;
	};
	let needed = inReach(id);
	if (!needed) {
		const todo = [...I.coarse(id)], seen = new Set(todo);
		while (todo.length && !needed) {
			const j = todo.pop();
			if (inReach(j)) needed = true;
			for (const n of I.coarse(j)) if (!seen.has(n)) {
				seen.add(n);
				todo.push(n);
			}
		}
	}
	if (!needed) return false;
	if (I.fine(id).length && down(id)) return false;
	return true;
}
// steady-cover-plan.js
const LOADING$17 = 1, LIVE$18 = 2;
let I$3 = null, ready = null, gen = null, plants = null, steer = null, registered = null, refused = null, onRefused = null;
/** The keeper of rt/steady-keep.js where the planner has one. */
const keeper$2 = () => globalThis.__steadyKeepOf?.() ?? null;
const SHRUB = /(^|[-_.:])(plants?|shrubs?|bush(es)?|hedges?|flora|growth|crops?|flowerbeds?|grass|mulch|weeds?|ivy)($|[-_.:])/i;
/** Opts shrubs in where they are not. The keeper replaces a registration with the next, so one already there stays. */
function register(K) {
	if (!K?.register || K.owned === 0 && K.stats && K.stats.refused === void 0) return;
	const id = plants.probe;
	if (id < 0 || !K.owns) {
		if (registered === K) return;
		if (!globalThis.__steadyShrubs) {
			K.register("shrub");
			globalThis.__steadyShrubs = true;
		}
		registered = K;
		return;
	}
	if (K.owns(id) || registered === K && id === plants.unowned) return;
	K.register("shrub");
	globalThis.__steadyShrubs = true;
	registered = K;
	if (!K.owns(id)) plants.unowned = id;
}
const st = {
	kept: 0,
	plantsKept: 0,
	plantsAhead: 0
}, bare = /* @__PURE__ */ new Set();
const PLANTS = /plant|flora|shrub|bush|hedge|flower/;
/** Metres beyond its reach that a plant root loads all around, seconds and metres looked ahead, and slack before it goes. */
const AROUND$3 = 80, SECS = 16, FURTHEST$4 = 390, SLACK$4 = 60, CLOSE$3 = 20;
/** Metres within which roads, walls and trees load before plants. */
const FIRST$8 = 120;
/** Priorities. The governor's reads begin at -20.02, landmarks' end before -20.05 and a landing's at -40. The geometry
* of a cell reads 0.02 ahead of it, so these stay behind every landmark. */
const LEAD$1 = -20.029, ROOT = -20.0265, FINE = -20.0225, SPREAD$1 = .0018;
/** Landmarks with nothing drawn, where the governor alone orders them. Behind the coarsest levels of roam-landmarks.js. */
const BARE$1 = -20.39, BARE_SPREAD = .05;
const LANDMARK$2 = /hero|landmark/;
/** Whether cell `c` of a cover index holds shrubs or flowerbeds. */
const isPlantCell = (c) => !!c && c.layer.kind === "trees" && !c.part && !c.shade && !c.side && (PLANTS.test(c.tier) || PLANTS.test(String(c.chain ?? "")));
/** Plant cells of `I`. roots: the coarsest level of each place. up, down: id -> coarser and finer plant cells. */
function plantCells(I) {
	const all = /* @__PURE__ */ new Set(), roots = [], up = /* @__PURE__ */ new Map(), down = /* @__PURE__ */ new Map();
	for (const c of I.cells) if (isPlantCell(c)) all.add(c.id);
	const walk = (id, next) => {
		const seen = /* @__PURE__ */ new Set(), todo = [...next(id)];
		while (todo.length) {
			const k = todo.pop();
			if (k === id || seen.has(k) || !all.has(k)) continue;
			seen.add(k);
			todo.push(...next(k));
		}
		return [...seen];
	};
	for (const id of all) {
		const u = walk(id, I.coarse);
		up.set(id, u);
		down.set(id, walk(id, I.fine));
		if (!u.length) roots.push(id);
	}
	return {
		all,
		roots,
		up,
		down,
		probe: roots.find((id) => SHRUB.test(I.cells[id].tier) && !I.cells[id].layer.empty && !/indoor|interior|inside|shadow|shade|cast|glow|sign|relief/i.test(`${I.cells[id].layer.name} ${I.cells[id].tier}`)) ?? -1,
		unowned: -1
	};
}
/** The levels of every landmark, coarsest first. */
function landmarkLevels$1(I) {
	const by = /* @__PURE__ */ new Map();
	for (const c of I.cells) {
		if (c.part || c.side || !LANDMARK$2.test(c.layer.name ?? "") || !(c.e.len > 0)) continue;
		const roots = I.root(c.id), k = Math.min(...roots), rank = roots.includes(c.id) ? 1e3 : c.rank;
		const b = by.get(k) ?? by.set(k, /* @__PURE__ */ new Map()).get(k);
		(b.get(rank) ?? b.set(rank, []).get(rank)).push(c.id);
	}
	return [...by.values()].map((b) => [...b.keys()].sort((p, q) => q - p).map((k) => b.get(k)));
}
function coverBegin(layers, on) {
	I$3 = on ? coverIndex(layers) : null;
	ready = I$3 && new Uint8Array(I$3.cells.length);
	gen = I$3 && new Uint32Array(I$3.cells.length);
	plants = I$3 && plantCells(I$3);
	st.kept = st.plantsKept = st.plantsAhead = 0;
	steer?.undo();
	steer = null;
	refused = I$3 && new Uint8Array(I$3.cells.length);
	bare.clear();
	coverPlan(I$3 ? () => (id) => I$3.split(id) : null);
}
const coverOf = () => I$3;
const coverStats = () => {
	steer?.hurry();
	return { ...st };
};
/** The number of the load of cell `id` the planner sends now. */
const coverGen = (id) => gen[id];
/**
* m: { ready: [id, gen, ...], gone: [id, gen, ...] } from the main thread.
* Only the main thread knows what is on the GPU. An answer about an earlier load of the cell is ignored.
*/
function coverTold(m) {
	if (ready) {
		const r = m.ready ?? [], g = m.gone ?? [];
		for (let i = 0; i < r.length; i += 2) if (gen[r[i]] === r[i + 1]) ready[r[i]] = 1;
		for (let i = 0; i < g.length; i += 2) if (gen[g[i]] === g[i + 1]) ready[g[i]] = 0;
	}
	const f = m.refused;
	const ids = [];
	for (let i = 0; i < (f?.length ?? 0); i += 2) {
		const id = f[i];
		if (ready) {
			if (gen[id] !== f[i + 1] || refused[id]) continue;
			refused[id] = 1;
			ready[id] = 0;
		} else bare.add(id);
		ids.push(id);
	}
	if (ids.length) onRefused?.(ids);
	if (m.play === void 0) return;
	if (!ready) return;
	if (m.play) heard.released = true;
	if (!heard.init) {
		heard.booting = !m.play;
		heard.scaled = !!m.scaled;
	}
	heard.playing = !!m.play && !heard.booting;
	steer?.hear();
}
function coverGone(id) {
	bare.delete(id);
	if (!ready) return;
	ready[id] = 0;
	refused[id] = 0;
	gen[id]++;
	steer?.gone(id);
}
/** Whether the renderer found no room for cell `id`. */
const coverRefused = (id) => ready ? !!refused[id] : bare.has(id);
/** `f(ids)` hears of the cells the renderer found no room for. */
const coverOnRefused = (f) => {
	onRefused = f;
};
/** Whether cell `id` is ready to draw. */
const coverReady = (id) => !!ready?.[id];
/**
* Whether evicting `id` would leave a place in reach with no ready level.
* live(id): whether the planner holds it. inReach(id): whether it would be drawn.
*/
function coverLast(id, live, inReach) {
	return !!I$3 && lastReady(I$3, id, (k) => live(k) && ready[k] === 1, inReach);
}
const spot = (x, z) => (Math.round(x * 5) + 1e5) * 2e5 + Math.round(z * 5) + 1e5;
const gap$6 = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0));
const whole = (c) => !c.allModels || !c.models || c.models.length >= c.allModels.length;
/** Where the plants of a loaded cell stand. */
function spotsOf$1(c) {
	const a = c.inst;
	if (!a?.length) return null;
	if (c.plantSpots?.of === a) return c.plantSpots.set;
	const set = /* @__PURE__ */ new Set();
	for (let i = 0; i < a.length; i += 7) set.add(spot(a[i], a[i + 2]));
	c.plantSpots = {
		of: a,
		set
	};
	return set;
}
/** What the planner was told, kept for every guard made later. */
const heard = {
	led: false,
	chose: -1,
	worker: false,
	init: false,
	staged: false,
	scaled: false,
	released: false,
	booting: true,
	playing: false,
	x: 0,
	z: 0,
	t: -1,
	vx: 0,
	vz: 0
};
function moved(x, z, t, jump) {
	const dt = t - heard.t, d = Math.hypot(x - heard.x, z - heard.z);
	if (jump || heard.t < 0 || d > 60) heard.vx = heard.vz = 0;
	else if (dt > .01) {
		const k = 1 - Math.exp(-dt / .4);
		heard.vx += ((x - heard.x) / dt - heard.vx) * k;
		heard.vz += ((z - heard.z) / dt - heard.vz) * k;
	}
	heard.x = x;
	heard.z = z;
	heard.t = t;
}
function hear(m) {
	if (!m || typeof m !== "object") return;
	if (m.op === "init") Object.assign(heard, {
		init: true,
		staged: !!m.cfg?.opening && !m.cfg.opening.only,
		scaled: !!m.cfg?.preset,
		released: false,
		booting: true,
		playing: false,
		x: m.x,
		z: m.z,
		t: m.t ?? 0,
		vx: 0,
		vz: 0
	});
	else if (m.op === "boot-release") {
		heard.released = true;
		if (!heard.booting) heard.playing = true;
	} else if (m.op === "boot") {
		heard.booting = !!m.on;
		heard.playing = !heard.booting && (heard.released || !heard.staged);
	} else if (m.op === "eye") {
		moved(m.x, m.z, m.t, m.jump || m.hop);
		if (!heard.playing) return;
	} else return;
	steer?.hear();
}
/** The planner's messages are read before it acts on them, so that a plan sees the new place. */
function listen() {
	if (typeof globalThis.addEventListener !== "function" || typeof globalThis.document !== "undefined") return;
	globalThis.addEventListener("message", (e) => {
		if (e.data?.op === "init" && e.data.cfg) heard.worker = true;
		if (heard.worker) hear(e.data);
	});
}
listen();
/** Where the planner runs outside a worker, the main thread tells it of the car and of travels. */
const follow$1 = (x, z, t, on) => {
	if (heard.init) return;
	heard.led = true;
	const jumped = Math.hypot(x - heard.x, z - heard.z) > 60;
	if (jumped) moved(x, z, t, true);
	else if (t - heard.t > .01) moved(x, z, t, false);
	const playing = on && heard.released;
	if (!jumped && playing === heard.playing && heard.booting === !on && (!playing || t - heard.chose < .1)) return;
	heard.booting = !on;
	heard.playing = playing;
	heard.chose = t;
	steer?.hear();
};
function plantSteer(cells, eye, keepOf) {
	const P = plants, roots = P.roots.map((id) => cells[id]), fines = [...P.all].filter((id) => P.up.get(id).length).map((id) => cells[id]);
	const want = new Uint8Array(cells.length), rank = /* @__PURE__ */ new Map(), asked = /* @__PURE__ */ new Set(), leads = [], merged = /* @__PURE__ */ new Set();
	for (const c of I$3.cells) {
		if (c.part || c.shade || c.side || P.all.has(c.id)) continue;
		if ((c.layer.ground || c.layer.kind === "trees" || c.layer.kind === "buildings") && !LANDMARK$2.test(c.layer.name ?? "") && c.chain !== null && (!c.coarse.length || c.layer.kind === "trees" && c.tier === "far")) leads.push(cells[c.id]);
	}
	for (const c of fines) if (I$3.cells[c.id].e.clusters > 0 && !(I$3.cells[c.id].e.insts > 0)) merged.add(c.id);
	let x = 0, z = 0, vx = 0, vz = 0, playing = false, leading = false, at = -1e9;
	const undo = [];
	const restore = (c, k, was, v) => {
		if (was) Object.defineProperty(c, k, "value" in was ? {
			...was,
			value: v
		} : was);
		else if (v === void 0) delete c[k];
		else Object.defineProperty(c, k, {
			configurable: true,
			enumerable: true,
			writable: true,
			value: v
		});
		if (was && !("value" in was)) c[k] = v;
	};
	const isReady = (k) => cells[k].state === LIVE$18 && ready[k] === 1 && whole(cells[k]);
	const dist = (c) => gap$6(c, x, z);
	const along = (c, far) => {
		const s = Math.hypot(vx, vz) || 1, ux = vx / s, uz = vz / s;
		const u = Math.max(0, Math.min(far, (c.x - x) * ux + (c.z0 - z) * uz));
		return Math.min(gap$6(c, x + ux * u, z + uz * u), gap$6(c, x + ux * far, z + uz * far));
	};
	const baked = (c) => c.plantReach ?? c.reach;
	/** Whether another ready level draws every plant of `c` that is in reach. */
	function replaced(c) {
		const up = P.up.get(c.id), down = P.down.get(c.id);
		const others = up.filter(isReady);
		if (!others.length) {
			if (!down.length) return false;
			for (const k of I$3.fine(c.id)) if (P.all.has(k) && !isReady(k) && dist(cells[k]) < baked(cells[k])) return false;
			others.push(...down.filter(isReady));
			if (!others.length) return false;
		}
		if (!spotsOf$1(c)) return true;
		const theirs = others.map((k) => spotsOf$1(cells[k])).filter(Boolean);
		if (!theirs.length) return true;
		const a = c.inst, far = Math.max(baked(c), ...up.map((k) => baked(cells[k])));
		for (let i = 0; i < a.length; i += 7) {
			if (Math.hypot(a[i] - x, a[i + 2] - z) > far) continue;
			const k = spot(a[i], a[i + 2]);
			if (!theirs.some((s) => s.has(k))) return false;
		}
		return true;
	}
	const hold = (c) => {
		if (refused[c.id]) return false;
		const root = !P.up.get(c.id).length, K = keepOf();
		if (K?.overridden?.(c.id)) return false;
		const shared = !!K?.owns?.(c.id);
		if (c.state === LOADING$17) return shared ? K.mayDrop?.(c.id, "away") === false : !!want[c.id] && (root || merged.has(c.id));
		if (c.state !== LIVE$18) return false;
		if ((dist(c) < baked(c) || P.up.get(c.id).some((k) => dist(cells[k]) < baked(cells[k]))) && (merged.has(c.id) || !replaced(c))) return true;
		if (shared) return K.mayDrop?.(c.id, "away") === false;
		if (root && heard.released && !playing && dist(c) < baked(c) + AROUND$3) return true;
		if (want[c.id] && root) return true;
		if (root && playing && isReady(c.id) && I$3.cells[c.id].e.insts > 0 && !roots.some((o) => o !== c && I$3.cells[o.id].e.insts > 0 && isReady(o.id))) return true;
		return dist(c) < baked(c);
	};
	const define = (c) => {
		let prio = c.prio, reach = c.reach, ends = c.ends;
		const was = [
			"prio",
			"reach",
			"ends"
		].map((k) => Object.getOwnPropertyDescriptor(c, k));
		Object.defineProperty(c, "prio", {
			configurable: true,
			enumerable: true,
			get: () => {
				if (!heard.worker) api.here();
				return Math.min(prio, rank.get(c.id) ?? 1e400);
			},
			set: (v) => {
				prio = v;
			}
		});
		Object.defineProperty(c, "plantReach", {
			configurable: true,
			get: () => reach
		});
		Object.defineProperty(c, "reach", {
			configurable: true,
			enumerable: true,
			get: () => {
				if (!heard.worker) api.here();
				return want[c.id] && reach > 0 ? Math.max(reach, (dist(c) + 1) * 1.5) : reach;
			},
			set: (v) => {
				reach = v;
			}
		});
		Object.defineProperty(c, "ends", {
			configurable: true,
			enumerable: true,
			get: () => want[c.id] && ends !== void 0 && (c.presetTold || !heard.scaled) ? Math.max(ends, (dist(c) + 1) * 1.5) : ends,
			set: (v) => {
				ends = v;
			}
		});
		undo.push(() => {
			delete c.plantReach;
			delete c.plantSpots;
			restore(c, "prio", was[0], prio);
			restore(c, "reach", was[1], reach);
			restore(c, "ends", was[2], ends);
		});
	};
	for (const c of roots) define(c);
	for (const c of fines) define(c);
	for (const c of leads) {
		let prio = c.prio;
		const was = Object.getOwnPropertyDescriptor(c, "prio");
		Object.defineProperty(c, "prio", {
			configurable: true,
			enumerable: true,
			get: () => {
				if (!leading) return prio;
				const d = dist(c);
				return d < FIRST$8 ? Math.min(prio, LEAD$1 + SPREAD$1 * d / FIRST$8) : prio;
			},
			set: (v) => {
				prio = v;
			}
		});
		undo.push(() => restore(c, "prio", was, prio));
	}
	const marks = landmarkLevels$1(I$3).map((l) => l.map((ids) => ids.map((id) => cells[id]))), bare = /* @__PURE__ */ new Map();
	for (const l of marks) for (const ids of l) for (const c of ids) {
		if (P.all.has(c.id)) continue;
		let prio = c.prio;
		const was = Object.getOwnPropertyDescriptor(c, "prio");
		Object.defineProperty(c, "prio", {
			configurable: true,
			enumerable: true,
			get: () => prio < 0 && bare.has(c.id) ? Math.min(prio, bare.get(c.id)) : prio,
			set: (v) => {
				prio = v;
			}
		});
		undo.push(() => restore(c, "prio", was, prio));
	}
	const drawn = (c) => c.state === LIVE$18 && ready[c.id] === 1;
	function choose() {
		rank.clear();
		bare.clear();
		leading = false;
		if (!playing) {
			want.fill(0);
			return;
		}
		keepOf();
		const far = Math.min(FURTHEST$4, Math.hypot(vx, vz) * SECS);
		const around = far > 20 ? AROUND$3 : 20;
		for (const c of roots) {
			const edge = baked(c) + around + (want[c.id] ? SLACK$4 : 0);
			const near = Math.abs(c.x - x) - c.half < edge + far && Math.abs(c.z0 - z) - c.half < edge + far && (dist(c) < edge || far > 0 && along(c, far) < edge);
			want[c.id] = near ? 1 : 0;
			if (!near || c.state === LIVE$18 || c.state === 3) continue;
			if (c.state === 0 && keepOf()?.mayStart?.(c.id) === false) {
				want[c.id] = 0;
				continue;
			}
			const down = P.down.get(c.id);
			if (down.length && down.every(isReady)) continue;
			rank.set(c.id, ROOT + SPREAD$1 * Math.min(1, dist(c) / 600));
			leading = true;
		}
		const soon = far * .5;
		for (const c of fines) {
			const edge = baked(c) + (far > 20 ? CLOSE$3 : merged.has(c.id) ? 60 : 0) + (want[c.id] ? SLACK$4 * .5 : 0), ahead = merged.has(c.id) ? far : soon;
			const near = Math.abs(c.x - x) - c.half < edge + ahead && Math.abs(c.z0 - z) - c.half < edge + ahead && (dist(c) < edge || ahead > 0 && along(c, ahead) < edge);
			const bare = merged.has(c.id) || !P.up.get(c.id).some((k) => cells[k].state === LIVE$18);
			want[c.id] = near && (bare || want[c.id] && c.state !== 0) ? 1 : 0;
			if (!near || !bare || c.state === LIVE$18 || c.state === 3) continue;
			if (c.state === 0 && keepOf()?.mayStart?.(c.id) === false) {
				want[c.id] = 0;
				continue;
			}
			rank.set(c.id, (merged.has(c.id) ? -20.0247 : FINE) + SPREAD$1 * Math.min(1, dist(c) / 300));
			leading = true;
		}
		if (!leading) return;
		for (const l of marks) {
			if (l.some((ids) => ids.every(drawn))) continue;
			const share = Math.min(...l[0].map((c) => dist(c) / Math.max(c.reach, 1)));
			if (share >= 1) continue;
			const next = l.find((ids) => !ids.some((c) => c.state === 3));
			for (const c of next ?? []) if (c.state !== LIVE$18) bare.set(c.id, BARE$1 + BARE_SPREAD * share);
		}
	}
	const api = {
		hold,
		hear() {
			place();
			playing = heard.playing;
			choose();
		},
		undo() {
			for (const f of undo.splice(0)) f();
		},
		gone(id) {
			if (P.all.has(id)) delete cells[id].plantSpots;
		},
		/** Models and textures already asked for follow their cell. */
		hurry() {
			if (!playing) return;
			const now = performance.now();
			if (now - at < 100) return;
			at = now;
			place();
			choose();
			for (const id of rank.keys()) if (cells[id].state === LOADING$17 && !asked.has(id)) {
				asked.add(id);
				st.plantsAhead++;
			}
			for (const id of asked) if (!rank.has(id)) asked.delete(id);
		},
		here() {
			if (heard.worker) return;
			if (!heard.init) {
				const e = eye();
				if (Math.hypot(e[0] - x, e[1] - z) > 60) {
					moved(e[0], e[1], heard.t, true);
					place();
					choose();
					return;
				}
			}
			[x, z] = eye();
		}
	};
	function place() {
		if (!heard.init && !heard.led && heard.playing) {
			const e = eye(), t = performance.now() / 1e3;
			if (heard.t < 0 || t - heard.t > .01) moved(e[0], e[1], t, false);
		}
		({vx, vz} = heard);
		if (heard.init || heard.t >= 0) ({x, z} = heard);
		else [x, z] = eye();
	}
	api.hear();
	return api;
}
/** Wraps the eviction of the governor. `eye` gives [x, z], `reach` the reach of a cell. `keep` is the keeper of
* rt/steady-keep.js where the planner has one. */
function coverGuard(cells, stop, eye, reach, keep = null) {
	if (!I$3) return stop;
	const live = (k) => cells[k]?.state === LIVE$18;
	const inReach = (k) => {
		const c = cells[k], e = eye();
		const dx = Math.max(Math.abs(e[0] - c.x) - c.half, 0), dz = Math.max(Math.abs(e[1] - c.z0) - c.half, 0);
		return Math.hypot(dx, dz) < reach(c);
	};
	const keepOf = () => {
		const K = keep ?? keeper$2();
		if (plants.all.size) register(K);
		return K;
	};
	steer?.undo();
	keepOf();
	steer = plants.all.size ? plantSteer(cells, eye, keepOf) : null;
	if (!heard.worker) globalThis.__steadyPlantsFollow = follow$1;
	const guard = (c) => {
		if (steer && plants.all.has(c.id) && (steer.here(), steer.hold(c))) {
			if (!c.plantKept) {
				c.plantKept = true;
				st.plantsKept++;
			}
			st.kept++;
			return false;
		}
		if (c.state === LIVE$18 && coverLast(c.id, live, inReach) && !(plants.all.has(c.id) && keepOf()?.overridden?.(c.id))) {
			st.kept++;
			return false;
		}
		c.plantKept = false;
		stop(c);
		return true;
	};
	return guard;
}
// format.js
const MAGIC = 827608147;
const SEC = {
	vert: 1,
	index: 2,
	cluster: 3,
	inst: 4
};
const STRIDE = {
	vert: 32,
	index: 4,
	cluster: 48,
	inst: 64,
	mat: 64,
	actor: 64
};
const FAMILY = {
	standard: 0,
	facade: 1,
	ground: 2,
	foliage: 3,
	glass: 4,
	decal: 5
};
/** Families 16-255 belong to ultra plugins; a material may name its family by number. */
/** Texture array classes: square edge in texels. */
const CLASSES = [
	256,
	512,
	1024,
	2048
];
const NO_TEX = 0xffffffff;
const classOf = (edge) => {
	const i = CLASSES.findIndex((c) => c >= edge);
	return i < 0 ? CLASSES.length - 1 : i;
};
/** sections: { vert, index, cluster, inst } as typed arrays or ArrayBuffers. */
function writePiece(sections) {
	const list = Object.entries(SEC).map(([k, id]) => {
		const s = sections[k] ?? /* @__PURE__ */ new Uint8Array(0);
		return [id, s instanceof ArrayBuffer ? new Uint8Array(s) : new Uint8Array(s.buffer, s.byteOffset, s.byteLength)];
	});
	let at = 16 + 16 * list.length;
	const offs = list.map(([, b]) => {
		const o = at;
		at += b.byteLength + 15 & -16;
		return o;
	});
	const out = new ArrayBuffer(at), h = new Uint32Array(out, 0, 4 + 4 * list.length), u8 = new Uint8Array(out);
	h[0] = MAGIC;
	h[1] = list.length;
	h[2] = at;
	list.forEach(([id, b], i) => {
		h[4 + i * 4] = id;
		h[5 + i * 4] = offs[i];
		h[6 + i * 4] = b.byteLength;
		u8.set(b, offs[i]);
	});
	return out;
}
/** Returns { buf, vert, index, cluster, inst }, each section { off, bytes, count }. */
function readPiece(buf) {
	const h = new Uint32Array(buf, 0, 4);
	if (h[0] !== 827608147) throw new Error("not a slate piece");
	const t = new Uint32Array(buf, 16, h[1] * 4), p = { buf };
	for (const [k, id] of Object.entries(SEC)) {
		p[k] = {
			off: 0,
			bytes: 0,
			count: 0
		};
		for (let i = 0; i < h[1]; i++) if (t[i * 4] === id) p[k] = {
			off: t[i * 4 + 1],
			bytes: t[i * 4 + 2],
			count: t[i * 4 + 2] / STRIDE[k]
		};
	}
	return p;
}
/** Packs one material description into the 64-byte GPU row. tex(i) maps a layer-local texture index to a texRef. */
function packMaterial(a0,a1,a2,a3){return (__bc1.h=1,__bc1.c[0])(a0,a1,a2,a3)}
// boot-keep.js
const IDLE$15 = 0, LOADING$16 = 1, LIVE$17 = 2, FAILED$8 = 3;
/** Seconds and metres looked ahead for reads that may join a batch. */
const LOOK$6 = 10, FURTHEST$3 = 240, AROUND$2 = 24;
/** Ranges up to this size stay in memory after their span goes; larger ones only until read. */
const TINY = 49152, SPARE = 1048576;
/**
* Returns soon(), the reads about to follow, and near(f, lo, hi, pressure, has): the span extended over neighbouring ranges of cells about to come into
* reach, as far as enough of the added bytes are such ranges.
*/
function lookahead(H, scene, I) {
	/** Live textures still showing their coarse copy: raising one reads its original. */
	const low = /* @__PURE__ */ new Set();
	const by = /* @__PURE__ */ new Map(), seen = /* @__PURE__ */ new Map(), deps = /* @__PURE__ */ new Map();
	let into = null;
	const note = (src, r) => {
		if (src?.len > 0) {
			into.push([src, r]);
			const e = seen.get(`${src.f}:${src.off}`);
			if (e) e.r = r;
		}
	};
	const add = (src, c) => {
		if (!(src?.len > 0)) return;
		const k = `${src.f}:${src.off}`;
		let e = seen.get(k);
		if (!e) {
			seen.set(k, e = {
				off: src.off,
				len: src.len,
				cs: []
			});
			(by.get(src.f) ?? by.set(src.f, []).get(src.f)).push(e);
		}
		if (e.cs.length < 6) e.cs.push(c);
	};
	const tex = (g, c) => {
		const t = H.texs[g];
		if (t) {
			add(t.bsame ?? t, c);
			note(t.bsame ?? t, t);
		}
	};
	for (const sc of scene.cells) {
		const c = sc.real;
		deps.set(c, into = []);
		add(c, c);
		for (const g of c.list) tex(g, c);
		if (sc.s?.m) for (const g of H.texOf(c, sc.s.m, /* @__PURE__ */ new Set())) tex(g, c);
		const a = sc.s?.i ?? [], ms = /* @__PURE__ */ new Set();
		for (let i = 0; i < a.length; i += I) if (a[i] < c.nModel) ms.add(c.modelBase + a[i]);
		for (const id of ms) for (const [k, l] of H.models[id].levels.entries()) {
			add(l, c);
			note(l, H.models[id]);
			const m = H.models[id].sc?.levels[k]?.s?.[8];
			if (m) for (const g of H.texOf(H.models[id], m, /* @__PURE__ */ new Set())) tex(g, c);
		}
	}
	for (const c of deps.keys()) {
		const e = seen.get(`${c.f}:${c.off}`);
		if (e) e.cell = true;
	}
	seen.clear();
	for (const l of by.values()) l.sort((a, b) => a.off - b.off);
	const unread = (t) => !t.early && !H.cached(t);
	/** What cells on their way and queued raises will read next. */
	const soon = () => {
		const out = [];
		for (const c of H.active) if (c.state === LOADING$16 && deps.has(c)) for (const [src, r] of deps.get(c)) {
			if (r.state === LIVE$17 || r.state === FAILED$8) continue;
			if (r.type === "tex" ? r.state === IDLE$15 && unread(r) : r.state === IDLE$15) out.push({
				src,
				owner: c
			});
		}
		for (const t of H.texs) if (t.mp?.busy && t.state === LIVE$17 && unread(t)) out.push({
			src: t.bsame ?? t,
			owner: t
		});
		return out;
	};
	const near = (f, lo, hi, pressure, has) => {
		const l = by.get(f);
		if (!l) return [lo, hi];
		const [x, z] = H.eye(), reach = 131072 * (1 + pressure), dense = .6 - .2 * pressure, soon = 116;
		const wanted = (e) => !has(e.off, e.len) && e.cs.some((c) => c.state === IDLE$15 && Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0)) < c.reach + soon);
		let i = 0, j = l.length;
		while (i < j) {
			const m = i + j >> 1;
			if (l[m].off < lo) i = m + 1;
			else j = m;
		}
		let a = lo, b = hi, use = 0;
		for (let k = i; k < l.length && l[k].off + l[k].len - hi <= reach; k++) {
			const end = l[k].off + l[k].len;
			if (l[k].off >= hi && wanted(l[k])) {
				use += l[k].len;
				if (use >= dense * (end - hi)) b = Math.max(b, end);
			}
		}
		use = 0;
		for (let k = i - 1; k >= 0 && lo - l[k].off <= reach; k--) if (wanted(l[k])) {
			use += l[k].len;
			if (use >= dense * (lo - l[k].off)) a = l[k].off;
		}
		return [a, b];
	};
	let [px, pz] = H.eye(), pt = performance.now(), vx = 0, vz = 0;
	const track = (jump) => {
		const [x, z] = H.eye(), t = performance.now(), dt = (t - pt) / 1e3, d = Math.hypot(x - px, z - pz);
		if (jump || d > 150) {
			vx = vz = 0;
			px = x;
			pz = z;
			pt = t;
			return;
		}
		if (dt < .2) return;
		const k = 1 - Math.exp(-dt / .6);
		vx += ((x - px) / dt - vx) * k;
		vz += ((z - pz) / dt - vz) * k;
		px = x;
		pz = z;
		pt = t;
	};
	const gapTo = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0));
	let [x0, z0, x1, z1] = [
		-1e9,
		-1e9,
		1e9,
		1e9
	], focal = 0;
	/** The playable ground and the focal length, for `likely`. */
	const within = (box, f) => {
		if (box) [x0, z0, x1, z1] = box;
		focal = f ?? 0;
	};
	const ranges = (c, out) => {
		const d = deps.get(c);
		if (!d) return;
		out.push(c);
		for (const [src, r] of d) if (r.state === IDLE$15 && (r.type !== "tex" || unread(r))) out.push(src);
	};
	/** Whether t's spots ask for more than the smallest class somewhere along (ax, az). Spots are 7 numbers each. */
	const rises = (t, x, z, ax, az) => {
		const S = t.spots, n2 = ax * ax + az * az;
		if (!S || !focal) return false;
		for (let i = 0; i + 6 < S.length; i += 7) {
			const dx = S[i] - x, dz = S[i + 2] - z, u = n2 ? Math.min(1, Math.max(0, (dx * ax + dz * az) / n2)) : 0;
			const d = Math.max(1, Math.hypot(dx - ax * u, dz - az * u) - S[i + 3]);
			if (d <= S[i + 5] && S[i + 4] / Math.max(S[i + 6], d) * focal > 256) return true;
		}
		return false;
	};
	/** What cells coming into reach along the way ahead will read. */
	const likely = () => {
		const out = [];
		if (!H.room()) return out;
		const [x, z] = H.eye(), v = Math.hypot(vx, vz), far = v > 1 ? Math.min(FURTHEST$3, v * LOOK$6) : 0;
		const ux = far ? vx / v : 0, uz = far ? vz / v : 0, steps = Math.ceil(far / 24);
		for (const c of deps.keys()) {
			if (c.state !== IDLE$15) continue;
			const edge = c.reach + 16, d = gapTo(c, x, z);
			if (d >= edge + far + AROUND$2) continue;
			let hit = d < edge + AROUND$2;
			for (let s = 1; !hit && s <= steps; s++) {
				const a = far * s / steps;
				hit = gapTo(c, Math.min(x1, Math.max(x0, x + ux * a)), Math.min(z1, Math.max(z0, z + uz * a))) < edge;
			}
			if (hit) ranges(c, out);
		}
		for (const t of low) {
			if (t.state !== LIVE$17 || t.had > 0) {
				low.delete(t);
				continue;
			}
			if (unread(t) && rises(t, x, z, ux * far, uz * far)) out.push(t);
		}
		return out;
	};
	/** What is in reach from where the eye stands. */
	const around = ([x, z] = H.eye(), only = null) => {
		const out = [];
		for (const [c, d] of deps) {
			const far = gapTo(c, x, z);
			if (far >= c.reach + 16 || c.state !== IDLE$15 && c.state !== LOADING$16 || only && !only(c)) continue;
			const rank = Math.max(0, far - c.reach * .5);
			if (c.state === IDLE$15) out.push({
				src: c,
				rank,
				of: c
			});
			for (const [src, r] of d) if ((r.state === IDLE$15 || r.state === LOADING$16 && r.type === "tex") && (r.type !== "tex" || unread(r))) out.push({
				src,
				rank,
				of: c
			});
		}
		return out;
	};
	const moved = () => {
		const [x, z] = H.eye();
		return Math.hypot(x - px, z - pz);
	};
	/** Ranges of [lo, hi) worth keeping when their span goes: [off, len, whether they stay after being read]. */
	const keep = (f, lo, hi, read) => {
		const l = by.get(f), out = [];
		if (!l) return out;
		let i = 0, j = l.length;
		while (i < j) {
			const m = i + j >> 1;
			if (l[m].off < lo) i = m + 1;
			else j = m;
		}
		for (; i < l.length && l[i].off < hi; i++) {
			const e = l[i];
			if (e.off + e.len > hi || e.len > SPARE) continue;
			const r = e.r, was = !!read?.has(e.off);
			if (r?.type === "tex") {
				if (H.cached(r)) continue;
				if (!was && (r.state !== LIVE$17 || r.had < r.cls)) out.push([
					e.off,
					e.len,
					e.len <= TINY
				]);
				else if (e.len <= TINY && r.state !== LIVE$17) out.push([
					e.off,
					e.len,
					true
				]);
			} else if (e.len <= TINY && !(e.cell && was)) out.push([
				e.off,
				e.len,
				!e.cell
			]);
			else if (!was && (r ? r.state !== LIVE$17 : e.cs.some((c) => c.state !== LIVE$17))) out.push([
				e.off,
				e.len,
				false
			]);
		}
		return out;
	};
	/** The models and textures cell `c` draws with. */
	const uses = (c) => {
		const d = deps.get(c);
		if (!d) return null;
		return c.hopUses ??= [...new Set(d.map((e) => e[1]))];
	};
	return {
		near,
		soon,
		within,
		likely,
		around,
		track,
		moved,
		low,
		keep,
		uses
	};
}
/** Longest wait in ms once the opening set is in, however often the player is moved meanwhile. */
const PATIENCE$2 = 15e3;
/** Metres the player may move before the neighbourhood is chosen again. */
const AGAIN = 20;
/** Metres beyond WIDE that the other half of a split level may lie, and that fine levels are kept. */
const SLACK$3 = 40;
/** Milliseconds between looks for cells not started, and looks without progress before those are left to play. */
const LOOK$5 = 250, TRIES$6 = 6;
const IDLE$14 = 0, LOADING$15 = 1, LIVE$16 = 2;
const BUILDINGS$1 = /facade|hero|landmark/;
const LEVELS$1 = /* @__PURE__ */ new Set([
	"full",
	"close",
	"near",
	"mid",
	"far"
]);
const COARSE$1 = /far|mid|distant|impostor/;
/** Order in which the neighbourhood loads: roads, coarse levels, walls, trees, props and signs. Walls come before what hangs on them. */
function rankOf$1(a0){return (__bc0.h=1,__bc0.c[0])(a0)}
const gap$5 = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
/** Cell -> the cells of the same level of its buildings, itself included. */
function levelsOf(cells) {
	const groups = /* @__PURE__ */ new Map(), of = /* @__PURE__ */ new Map();
	for (const c of cells) {
		const L = c.sc?.L?.name, e = c.sc?.e;
		if (!L || !e || !BUILDINGS$1.test(L) || !LEVELS$1.has(e.tier)) continue;
		const keys = [];
		for (const [k] of [...e.objects ?? [], ...e.iobjects ?? []]) {
			const key = `${L}|${String(k).replace(/^o:/, "")}|${e.id ?? e.tier}`;
			keys.push(key);
			const g = groups.get(key);
			if (g) g.push(c);
			else groups.set(key, [c]);
		}
		of.set(c, keys);
	}
	return (c) => {
		const keys = of.get(c);
		if (!keys) return null;
		const out = /* @__PURE__ */ new Set([c]);
		for (const k of keys) for (const o of groups.get(k)) out.add(o);
		return out;
	};
}
/**
* Planner side. H: { cells, models, plan, changed, due?(c), eye?() }.
* K: { trimmed, partial, top(c, ids), whole(m), reads? } of the opening load. `reads` (mqtier.js) fetches ahead and
* names the model levels that can show.
*/
function nearPlan(H, K) {
	let at = null, cells = /* @__PURE__ */ new Set(), models = /* @__PURE__ */ new Set(), capped = false, timer = 0, look = 0;
	let shown = /* @__PURE__ */ new Map();
	const flyingOf = /* @__PURE__ */ new Set();
	let until = 0, tries = 0, refused = false, levels = null, ahead = /* @__PURE__ */ new Set(), topped = /* @__PURE__ */ new Map();
	const st = {
		cells: 0,
		capped: 0,
		seq: 0,
		ahead: 0,
		refused: 0
	};
	/** Models of cell `c` that stand within reach of the neighbourhood or show from it. */
	function modelsOf(c) {
		const u = c.binst;
		if (!u || !c.allModels || ahead.has(c) || levels?.(c) || /sign/.test(c.sc?.L?.name ?? "") && gap$5(c, at[0], at[1]) <= 150) return c.allModels ?? [];
		const f = new Float32Array(u.buffer, u.byteOffset, u.length), out = /* @__PURE__ */ new Set();
		for (let i = 0; i < u.length; i += 16) {
			if (u[i + 12] >= c.nModel) continue;
			const far = f[i + 15] > 0 && f[i + 15] < 1e8 ? f[i + 15] : 1e9;
			const d = Math.hypot(f[i + 3] - at[0], f[i + 11] - at[1]);
			const k = K.lod > 0 ? K.lod : 1;
			if (f[i + 14] / Math.max(1, k) <= 270 && (d <= 170 || d < far / Math.min(1, k) + SLACK$3)) out.add(c.modelBase + u[i + 12]);
		}
		return [...out];
	}
	/** The levels of each model of `c` wanted now, or null for all. */
	const wanted = (c) => K.reads && !ahead.has(c) && !levels?.(c) ? K.reads.levels(c) : null;
	/** Counts a load for `o` until it ends. Loads of what was let go meanwhile end unheard. */
	const fly = (o) => {
		const w = {
			o,
			gen: o.gen,
			bgen: o.bgen
		};
		flyingOf.add(w);
		return () => flyingOf.delete(w);
	};
	const alive = ({ o, gen, bgen }) => o.levels ? o.refs !== 0 && o.state !== IDLE$14 && o.bgen === bgen : o.state === LIVE$16 && o.gen === gen;
	const whole = (id, some) => {
		const m = H.models[id];
		if (!m) return;
		models.add(id);
		const ks = some?.get(m), had = shown.get(id);
		if (!ks || had === null) shown.set(id, null);
		else shown.set(id, /* @__PURE__ */ new Set([...had ?? [], ...ks]));
		if (!K.partial.has(m)) return;
		const want = shown.get(id);
		if (want && [...want].every((k) => m.bgot?.has(k))) return;
		const end = fly(m);
		K.whole(m, () => {
			end();
			H.changed();
		}, want);
	};
	const top = (c) => {
		const ids = modelsOf(c), some = wanted(c);
		for (const id of ids) whole(id, some);
		topped.set(c, c.gen ?? 0);
		const end = fly(c);
		K.top(c, ids, () => {
			if (at && c.state === LIVE$16) for (const id of ids) whole(id, some);
			end();
			H.changed();
		});
	};
	const due = (c) => ahead.has(c) || !H.due || H.due(c);
	const fresh = (c) => topped.get(c) !== (c.gen ?? 0);
	const count = () => {
		for (const w of flyingOf) if (!alive(w)) flyingOf.delete(w);
		let n = flyingOf.size, idle = 0;
		for (const c of cells) if (c.state === LOADING$15) n++;
		else if (c.state === IDLE$14) {
			if (due(c)) idle++;
		} else if (c.state === LIVE$16 && fresh(c)) n++;
		return {
			n,
			idle
		};
	};
	const owed = () => {
		const { n, idle } = count();
		return n + (refused ? 0 : idle);
	};
	/** Cells the planner put off are asked for again. */
	function again() {
		look = 0;
		if (!at || capped) return;
		const { n, idle } = count();
		for (const c of cells) if (c.state === LIVE$16 && fresh(c)) top(c);
		if (idle) {
			H.plan();
			const now = count();
			if (now.n || !now.idle) {
				tries = 0;
				refused = false;
			} else if (++tries >= TRIES$6 && !refused) {
				refused = true;
				st.refused = now.idle;
				H.changed();
			}
		} else {
			tries = 0;
			refused = false;
		}
		if (n || idle) {
			look = setTimeout(again, LOOK$5);
			look.unref?.();
		}
	}
	const watch = () => {
		if (!look && at && !capped) {
			look = setTimeout(again, LOOK$5);
			look.unref?.();
		}
	};
	const cap = () => {
		if (capped || !at) return;
		const was = owed();
		capped = true;
		clearTimeout(timer);
		clearTimeout(look);
		look = 0;
		if (was) st.capped++;
		H.changed();
	};
	return {
		st,
		get on() {
			return !!at;
		},
		/** While the opening set loads: fetches the neighbourhood's bytes behind its own. */
		early(x, z) {
			if (!at && K.reads) K.reads.foresee(x, z, levels ??= levelsOf(H.cells), 1e3, K.close?.map);
		},
		begin(x, z, id, patience = PATIENCE$2) {
			st.seq = id;
			const now = performance.now();
			if (!until) {
				until = now + patience;
				timer = setTimeout(cap, Math.max(0, patience - 200));
				timer.unref?.();
			}
			if (!at || Math.hypot(x - at[0], z - at[1]) > AGAIN) {
				at = [x, z];
				levels ??= levelsOf(H.cells);
				cells = /* @__PURE__ */ new Set();
				ahead = /* @__PURE__ */ new Set();
				topped = /* @__PURE__ */ new Map();
				for (const c of H.cells) {
					if (gap$5(c, x, z) > 250) continue;
					cells.add(c);
					const same = levels(c);
					if (same) {
						for (const o of same) if (gap$5(o, x, z) <= 290) cells.add(o);
					}
				}
				for (const c of cells) if (levels(c) && H.due && !H.due(c)) ahead.add(c);
				for (const c of K.close?.map.keys() ?? []) {
					cells.add(c);
					ahead.delete(c);
				}
				st.cells = cells.size;
				st.ahead = ahead.size;
				st.refused = 0;
				tries = 0;
				refused = false;
				K.reads?.foresee(x, z, levels, void 0, K.close?.map);
				for (const c of cells) if (c.state === LIVE$16) top(c);
			}
			H.plan();
			watch();
			H.changed();
		},
		/** The shared allowance of the scenery changed. */
		allow(ms) {
			if (!at || !until || capped) return;
			until = performance.now() + ms;
			clearTimeout(timer);
			timer = setTimeout(cap, Math.max(0, ms - 200));
			timer.unref?.();
		},
		has: (c) => cells.has(c),
		rank: (c) => cells.has(c) && !ahead.has(c) ? rankOf$1(c) : -1,
		/** layer -> [resident, due] */
		layers() {
			const out = {};
			for (const c of cells) {
				if (!due(c) && c.state === IDLE$14) continue;
				const r = out[c.sc?.L?.name ?? ""] ??= [0, 0];
				r[1]++;
				if (c.state === LIVE$16 && !fresh(c)) r[0]++;
			}
			return out;
		},
		model: (id) => models.has(id),
		/** Levels of model `id` wanted now, or null for all. */
		some: (id) => shown.get(id) ?? null,
		/** Whether `c` is a fine level of a building wanted before it comes into its own reach. */
		ahead: (c) => ahead.has(c),
		/** Models a cell starting now loads. */
		choose(c) {
			if (!cells.has(c)) return null;
			const ids = modelsOf(c), some = wanted(c);
			for (const id of ids) whole(id, some);
			return ids;
		},
		landed(c) {
			if (cells.has(c)) top(c);
		},
		stopped(c) {
			topped.delete(c);
			watch();
		},
		owed: () => {
			if (capped) return 0;
			const n = owed();
			if (n) watch();
			return n;
		},
		/** Whether `c` is still loading after the wait ran out. */
		capped: (c) => capped && c.state === LOADING$15 && cells.has(c),
		get left() {
			const { n, idle } = count();
			return n + idle;
		},
		end() {
			clearTimeout(timer);
			clearTimeout(look);
			look = 0;
			if (at) {
				const { n, idle } = count();
				st.left = n + idle;
				st.layers = this.layers();
			}
			at = null;
			cells = /* @__PURE__ */ new Set();
			models = /* @__PURE__ */ new Set();
			topped = /* @__PURE__ */ new Map();
			shown = /* @__PURE__ */ new Map();
			levels = null;
		},
		/** After the hold, lets go of fine levels the player has left behind. */
		follow(x, z) {
			for (const c of ahead) if (gap$5(c, x, z) > 290) ahead.delete(c);
		}
	};
}
// near-walls-table.js
const HULLS = {
	"athletics_bielfeldt": [
		-422.4,
		1259.2,
		-464,
		1248,
		-462,
		1238,
		-431,
		1221,
		-425,
		1221,
		-402,
		1231,
		-402,
		1292,
		-422,
		1297,
		-435,
		1297
	],
	"athletics_demirjian": [
		-120.9,
		1370.5,
		-148,
		1298,
		-135,
		1298,
		-106,
		1336,
		-106,
		1400,
		-121,
		1416,
		-133,
		1416,
		-148,
		1400
	],
	"athletics_irwin": [
		-599.9,
		759,
		-638,
		745,
		-635,
		722,
		-629,
		708,
		-601,
		703,
		-589,
		703,
		-561,
		706,
		-560,
		814,
		-627,
		816,
		-628,
		815,
		-638,
		796
	],
	"burnham_310": [
		-643.5,
		-613.4,
		-687,
		-629,
		-686,
		-640,
		-668,
		-640,
		-600,
		-604,
		-600,
		-588,
		-604,
		-587,
		-650,
		-585,
		-671,
		-588,
		-678,
		-591,
		-686,
		-596,
		-687,
		-604
	],
	"c7_garage": [
		-309.1,
		-142.1,
		-335,
		-161,
		-298,
		-162,
		-292,
		-162,
		-283,
		-155,
		-283,
		-122,
		-335,
		-122
	],
	"campus_circle": [
		394.7,
		-1054.7,
		313,
		-1062,
		320,
		-1101,
		324,
		-1105,
		333,
		-1105,
		359,
		-1101,
		404,
		-1085,
		474,
		-1052,
		478,
		-1036,
		478,
		-1004,
		456,
		-1004,
		423,
		-1005,
		324,
		-1043,
		321,
		-1045,
		313,
		-1058
	],
	"campustown_north_bay_court": [
		-504.9,
		-475.4,
		-528,
		-494,
		-525,
		-496,
		-502,
		-497,
		-485,
		-497,
		-482,
		-494,
		-481,
		-476,
		-482,
		-457,
		-485,
		-454,
		-503,
		-453,
		-525,
		-454,
		-528,
		-456
	],
	"campustown_north_red_hoods": [
		-444.8,
		-469,
		-460,
		-480,
		-430,
		-480,
		-427,
		-458,
		-430,
		-455,
		-457,
		-457,
		-460,
		-458
	],
	"campustown_north_wolfe_school": [
		-509,
		-412.9,
		-524,
		-424,
		-520,
		-425,
		-495,
		-425,
		-494,
		-401,
		-523,
		-401
	],
	"carle_north": [
		999.5,
		-1098.4,
		921,
		-1131,
		983,
		-1187,
		988,
		-1190,
		998,
		-1190,
		1076,
		-1188,
		1078,
		-1120,
		1073,
		-1044,
		1069,
		-1014,
		1065,
		-1009,
		1036,
		-1006,
		996,
		-1008,
		992,
		-1013,
		931,
		-1108,
		921,
		-1127
	],
	"carle_pavilion": [
		1360.9,
		397,
		1356,
		393,
		1359,
		387,
		1362,
		387,
		1366,
		393,
		1366,
		401,
		1362,
		407,
		1359,
		407,
		1356,
		401
	],
	"cattle_bank": [
		-971.5,
		-997.8,
		-976,
		-1004,
		-968,
		-1005,
		-961,
		-1005,
		-961,
		-992,
		-976,
		-991
	],
	"champaign_city_building": [
		-1352.6,
		-998.8,
		-1382,
		-992,
		-1380,
		-1008,
		-1376,
		-1010,
		-1361,
		-1010,
		-1328,
		-999,
		-1324,
		-996,
		-1327,
		-990,
		-1334,
		-988,
		-1376,
		-987,
		-1381,
		-988
	],
	"chateau_east": [
		-499,
		-740.5,
		-507,
		-752,
		-494,
		-753,
		-491,
		-753,
		-491,
		-728,
		-507,
		-728
	],
	"chateau_west": [
		-518.7,
		-739.9,
		-527,
		-736,
		-526,
		-752,
		-511,
		-752,
		-511,
		-728,
		-527,
		-727
	],
	"christ_scientist_church": [
		1183.9,
		32,
		1178,
		18,
		1188,
		11,
		1190,
		11,
		1193,
		42,
		1193,
		43,
		1189,
		46,
		1179,
		46
	],
	"csl": [
		37.8,
		-825.2,
		4,
		-829,
		23,
		-864,
		52,
		-864,
		53,
		-828,
		53,
		-787,
		23,
		-786,
		4,
		-821
	],
	"delta_upsilon": [
		-570,
		198.1,
		-581,
		204,
		-580,
		187,
		-574,
		186,
		-562,
		186,
		-559,
		193,
		-559,
		205,
		-564,
		210,
		-579,
		210
	],
	"demirjian_golf": [
		-83.2,
		1532.1,
		-108,
		1559,
		-100,
		1497,
		-96,
		1489,
		-76,
		1479,
		-73,
		1479,
		-59,
		1491,
		-57,
		1497,
		-57,
		1502,
		-72,
		1535,
		-101,
		1584,
		-108,
		1581
	],
	"europa_house_north": [
		778.5,
		-47.2,
		763,
		-56,
		798,
		-56,
		798,
		-55,
		797,
		-39,
		763,
		-39
	],
	"fiesta_cafe": [
		-961.5,
		-807.5,
		-975,
		-814,
		-973,
		-817,
		-950,
		-817,
		-948,
		-814,
		-948,
		-801,
		-950,
		-798,
		-974,
		-798,
		-975,
		-801
	],
	"hampton_inn": [
		211.6,
		-1063.6,
		177,
		-1083,
		204,
		-1083,
		246,
		-1065,
		246,
		-1044,
		205,
		-1032,
		190,
		-1032,
		178,
		-1042,
		177,
		-1044
	],
	"hero_alma_mater": [
		-102.1,
		-268.3,
		-106,
		-269,
		-102,
		-272,
		-101,
		-272,
		-99,
		-269,
		-103,
		-265,
		-104,
		-266
	],
	"hero_altgeld": [
		-101.2,
		-201.5,
		-127,
		-225,
		-104,
		-233,
		-98,
		-233,
		-86,
		-231,
		-76,
		-223,
		-76,
		-209,
		-77,
		-184,
		-81,
		-172,
		-120,
		-172,
		-127,
		-210
	],
	"hero_alumni_center": [
		621.4,
		-54.2,
		581,
		-68,
		612,
		-92,
		625,
		-92,
		653,
		-71,
		654,
		-51,
		644,
		-26,
		632,
		-24,
		610,
		-27,
		581,
		-53
	],
	"hero_arc": [
		-754.5,
		746.1,
		-859,
		737,
		-855,
		725,
		-822,
		688,
		-816,
		686,
		-763,
		677,
		-738,
		677,
		-680,
		684,
		-652,
		690,
		-649,
		694,
		-649,
		768,
		-651,
		800,
		-655,
		802,
		-854,
		802
	],
	"hero_armory": [
		-405.1,
		304,
		-484,
		290,
		-480,
		261,
		-477,
		257,
		-400,
		257,
		-340,
		258,
		-333,
		260,
		-331,
		302,
		-332,
		347,
		-344,
		349,
		-470,
		350,
		-477,
		348,
		-484,
		318
	],
	"hero_beckman": [
		-28.2,
		-910.5,
		-102,
		-916,
		-91,
		-929,
		-72,
		-945,
		-12,
		-950,
		73,
		-948,
		76,
		-916,
		5,
		-853,
		-29,
		-852,
		-98,
		-879,
		-102,
		-897
	],
	"hero_bif": [
		-320.2,
		434.9,
		-360,
		462,
		-357,
		388,
		-280,
		388,
		-278,
		403,
		-275,
		426,
		-278,
		480,
		-293,
		480,
		-350,
		476,
		-355,
		474,
		-358,
		470
	],
	"hero_black_dog": [
		-1113.6,
		-1159.4,
		-1130,
		-1134,
		-1126,
		-1149,
		-1117,
		-1175,
		-1105,
		-1201,
		-1094,
		-1197,
		-1094,
		-1185,
		-1102,
		-1162,
		-1115,
		-1127,
		-1121,
		-1120,
		-1123,
		-1120
	],
	"hero_brewlab": [
		-400.5,
		-345.8,
		-407,
		-349,
		-405,
		-355,
		-391,
		-354,
		-390,
		-348,
		-390,
		-344,
		-394,
		-343,
		-405,
		-343,
		-406,
		-344
	],
	"hero_busey_hall": [
		387.4,
		208.8,
		360,
		193,
		373,
		187,
		400,
		187,
		413,
		193,
		418,
		198,
		418,
		201,
		409,
		222,
		405,
		226,
		368,
		226,
		364,
		222,
		360,
		205
	],
	"hero_caffe_paradiso": [
		654,
		205,
		636,
		209,
		655,
		184,
		666,
		184,
		671,
		188,
		672,
		196,
		671,
		221,
		649,
		222,
		637,
		221
	],
	"hero_chipotle": [
		-297,
		-323.6,
		-300,
		-339,
		-293,
		-339,
		-293,
		-319,
		-299,
		-319,
		-300,
		-320
	],
	"hero_cif": [
		-91.8,
		-551,
		-135,
		-570,
		-126,
		-571,
		-52,
		-572,
		-52,
		-542,
		-56,
		-534,
		-60,
		-532,
		-124,
		-531,
		-135,
		-531
	],
	"hero_davenport": [
		85.2,
		31.6,
		52,
		13,
		54,
		-4,
		87,
		-27,
		103,
		-27,
		116,
		14,
		116,
		52,
		103,
		91,
		87,
		91,
		54,
		71,
		52,
		37
	],
	"hero_david_kinley": [
		-102.7,
		431.7,
		-118,
		424,
		-107,
		384,
		-89,
		384,
		-84,
		391,
		-82,
		429,
		-82,
		434,
		-85,
		472,
		-88,
		479,
		-106,
		479,
		-118,
		439
	],
	"hero_dunkin": [
		-235.4,
		-289.6,
		-242,
		-301,
		-236,
		-303,
		-229,
		-303,
		-228,
		-277,
		-242,
		-277
	],
	"hero_eceb": [
		-88.8,
		-825.3,
		-144,
		-829,
		-135,
		-859,
		-131,
		-862,
		-45,
		-863,
		-40,
		-860,
		-30,
		-830,
		-29,
		-821,
		-39,
		-775,
		-59,
		-774,
		-123,
		-772,
		-137,
		-773,
		-144,
		-809
	],
	"hero_engineering_hall": [
		18.8,
		-378.3,
		-12,
		-382,
		7,
		-401,
		32,
		-401,
		51,
		-381,
		55,
		-360,
		51,
		-356,
		21,
		-352,
		17,
		-352,
		-12,
		-356
	],
	"hero_english_building": [
		-81.6,
		-6.5,
		-131,
		-27,
		-111,
		-38,
		-56,
		-40,
		-51,
		-28,
		-50,
		10,
		-55,
		23,
		-87,
		29,
		-101,
		29,
		-106,
		25,
		-117,
		8,
		-131,
		-23
	],
	"hero_everitt": [
		-90.2,
		-378.6,
		-126,
		-364,
		-123,
		-402,
		-115,
		-405,
		-93,
		-406,
		-60,
		-404,
		-50,
		-395,
		-55,
		-361,
		-57,
		-354,
		-92,
		-351,
		-123,
		-354
	],
	"hero_foellinger": [
		2,
		171.1,
		-35,
		181,
		-33,
		167,
		-27,
		134,
		-25,
		132,
		-4,
		122,
		7,
		122,
		28,
		132,
		29,
		174,
		24,
		195,
		16,
		212,
		-30,
		222,
		-32,
		222,
		-35,
		211
	],
	"hero_funk_library": [
		176.3,
		517.9,
		145,
		515,
		148,
		506,
		172,
		494,
		180,
		494,
		185,
		497,
		213,
		525,
		214,
		541,
		172,
		542,
		148,
		530,
		146,
		523
	],
	"hero_gameday": [
		-290.1,
		-290.6,
		-302,
		-291,
		-297,
		-300,
		-291,
		-301,
		-284,
		-300,
		-283,
		-299,
		-284,
		-280,
		-293,
		-277,
		-302,
		-277
	],
	"hero_grainger": [
		28.8,
		-548.8,
		-20,
		-562,
		-18,
		-566,
		34,
		-566,
		78,
		-562,
		81,
		-550,
		81,
		-543,
		78,
		-531,
		-20,
		-531
	],
	"hero_gregory_hall": [
		-77.1,
		201.4,
		-125,
		208,
		-111,
		180,
		-102,
		178,
		-42,
		180,
		-39,
		183,
		-28,
		208,
		-28,
		211,
		-42,
		224,
		-63,
		227,
		-91,
		227,
		-124,
		226
	],
	"hero_harker_hall": [
		45.3,
		-188.6,
		30,
		-194,
		33,
		-207,
		40,
		-209,
		51,
		-209,
		58,
		-207,
		70,
		-160,
		67,
		-156,
		60,
		-152,
		32,
		-152
	],
	"hero_henry_admin": [
		-88.4,
		-97.7,
		-130,
		-107,
		-122,
		-127,
		-59,
		-129,
		-45,
		-110,
		-45,
		-99,
		-54,
		-68,
		-65,
		-66,
		-111,
		-65,
		-122,
		-67,
		-130,
		-99
	],
	"hero_huff_hall": [
		-474.2,
		436.6,
		-516,
		438,
		-505,
		391,
		-453,
		389,
		-443,
		390,
		-436,
		470,
		-436,
		474,
		-443,
		480,
		-454,
		482,
		-494,
		483,
		-506,
		480
	],
	"hero_ice_arena": [
		-455,
		181.3,
		-484,
		186,
		-483,
		181,
		-468,
		151,
		-466,
		150,
		-456,
		149,
		-425,
		150,
		-423,
		158,
		-423,
		206,
		-425,
		213,
		-471,
		220,
		-482,
		220,
		-483,
		212
	],
	"hero_igb": [
		198.1,
		301.3,
		170,
		332,
		192,
		249,
		214,
		249,
		226,
		280,
		227,
		301,
		227,
		344,
		212,
		353,
		170,
		353
	],
	"hero_ikenberry": [
		-683.2,
		430.5,
		-743,
		423,
		-737,
		389,
		-639,
		382,
		-625,
		382,
		-623,
		390,
		-622,
		401,
		-623,
		457,
		-626,
		467,
		-699,
		471,
		-716,
		470,
		-742,
		446,
		-743,
		443
	],
	"hero_illini_pantry": [
		-255,
		-394,
		-264,
		-400,
		-247,
		-400,
		-246,
		-398,
		-246,
		-391,
		-247,
		-388,
		-262,
		-387,
		-264,
		-388
	],
	"hero_illini_tower": [
		-440,
		116.6,
		-470,
		85,
		-455,
		84,
		-430,
		84,
		-419,
		93,
		-418,
		99,
		-419,
		139,
		-435,
		145,
		-454,
		145,
		-466,
		136,
		-470,
		112
	],
	"hero_illini_union": [
		-4.5,
		-210.9,
		-51,
		-248,
		-46,
		-263,
		-23,
		-268,
		19,
		-270,
		42,
		-264,
		45,
		-262,
		46,
		-228,
		26,
		-158,
		23,
		-149,
		-26,
		-149,
		-44,
		-156,
		-51,
		-239
	],
	"hero_illinois_terminal": [
		-1188.8,
		-922,
		-1212,
		-893,
		-1210,
		-922,
		-1206,
		-934,
		-1195,
		-952,
		-1188,
		-954,
		-1172,
		-950,
		-1168,
		-944,
		-1166,
		-907,
		-1169,
		-899,
		-1193,
		-887
	],
	"hero_japan_house": [
		789.3,
		1632.8,
		775,
		1626,
		780,
		1613,
		782,
		1612,
		790,
		1616,
		802,
		1642,
		796,
		1649,
		792,
		1650,
		788,
		1649,
		784,
		1643
	],
	"hero_jupiters": [
		-1206.5,
		-1153.8,
		-1216,
		-1139,
		-1206,
		-1172,
		-1204,
		-1172,
		-1196,
		-1170,
		-1196,
		-1169,
		-1207,
		-1136,
		-1208,
		-1134,
		-1216,
		-1137
	],
	"hero_kams": [
		-944,
		-326,
		-955,
		-339,
		-934,
		-339,
		-933,
		-338,
		-933,
		-312,
		-953,
		-312,
		-955,
		-314
	],
	"hero_krannert": [
		379.8,
		-57.8,
		300,
		-80,
		304,
		-143,
		368,
		-159,
		408,
		-159,
		460,
		-143,
		468,
		-82,
		468,
		-33,
		460,
		30,
		400,
		44,
		375,
		44,
		304,
		30,
		300,
		-32
	],
	"hero_lclb": [
		87.4,
		135.4,
		49,
		161,
		52,
		118,
		73,
		103,
		82,
		102,
		130,
		117,
		131,
		159,
		124,
		160,
		53,
		162
	],
	"hero_legends": [
		-340.7,
		-339.8,
		-349,
		-361,
		-348,
		-366,
		-341,
		-370,
		-334,
		-366,
		-333,
		-319,
		-348,
		-318,
		-349,
		-319
	],
	"hero_lincoln_hall": [
		-83.7,
		98.8,
		-124,
		99,
		-116,
		62,
		-67,
		51,
		-63,
		51,
		-52,
		61,
		-38,
		84,
		-36,
		114,
		-51,
		135,
		-61,
		139,
		-66,
		139,
		-115,
		136
	],
	"hero_main_library": [
		-152.4,
		308.7,
		-217,
		312,
		-215,
		292,
		-178,
		264,
		-138,
		260,
		-84,
		261,
		-84,
		360,
		-141,
		360,
		-183,
		354,
		-215,
		328
	],
	"hero_mcdonalds": [
		-221.5,
		-325.6,
		-227,
		-332,
		-192,
		-333,
		-189,
		-332,
		-188,
		-320,
		-222,
		-319,
		-225,
		-319,
		-227,
		-320
	],
	"hero_mcfarland": [
		.8,
		518.5,
		-10,
		509,
		-2,
		501,
		3,
		501,
		11,
		510,
		11,
		526,
		3,
		534,
		-2,
		534,
		-10,
		526
	],
	"hero_memorial_stadium": [
		-747,
		914.4,
		-856,
		866,
		-855,
		831,
		-813,
		817,
		-788,
		812,
		-668,
		809,
		-651,
		810,
		-644,
		858,
		-642,
		961,
		-649,
		994,
		-705,
		1023,
		-734,
		1028,
		-785,
		1024,
		-852,
		995,
		-854,
		955
	],
	"hero_mia_zas": [
		-172.8,
		-293.5,
		-176,
		-302,
		-170,
		-302,
		-169,
		-301,
		-169,
		-284,
		-176,
		-284
	],
	"hero_murphys": [
		-248.4,
		-321.3,
		-265,
		-323,
		-256,
		-343,
		-248,
		-349,
		-244,
		-349,
		-234,
		-342,
		-233,
		-320,
		-234,
		-318,
		-265,
		-318
	],
	"hero_natural_history": [
		99.8,
		-221.2,
		66,
		-221,
		79,
		-263,
		95,
		-267,
		105,
		-267,
		121,
		-263,
		129,
		-247,
		129,
		-234,
		123,
		-179,
		99,
		-173,
		92,
		-173,
		80,
		-178,
		66,
		-209
	],
	"hero_noodles": [
		-287.1,
		-328.7,
		-293,
		-341,
		-284,
		-346,
		-283,
		-345,
		-282,
		-324,
		-288,
		-318,
		-292,
		-319,
		-293,
		-320
	],
	"hero_noyes": [
		94.6,
		-103.8,
		50,
		-110,
		62,
		-140,
		72,
		-147,
		113,
		-147,
		126,
		-140,
		128,
		-102,
		126,
		-68,
		113,
		-62,
		72,
		-62,
		62,
		-68,
		50,
		-98
	],
	"hero_observatory": [
		97.7,
		257.1,
		78,
		251,
		80,
		248,
		95,
		242,
		115,
		245,
		117,
		266,
		115,
		270,
		103,
		270,
		80,
		262
	],
	"hero_psychology": [
		-234.9,
		2.6,
		-259,
		-14,
		-257,
		-41,
		-228,
		-43,
		-216,
		-42,
		-214,
		25,
		-242,
		27,
		-255,
		25,
		-258,
		13
	],
	"hero_round_barns": [
		200.4,
		1506.8,
		187,
		1491,
		200,
		1488,
		317,
		1478,
		325,
		1501,
		325,
		1508,
		319,
		1514,
		262,
		1534,
		260,
		1534,
		193,
		1520,
		187,
		1514
	],
	"hero_siebel_cs": [
		203.1,
		-725.2,
		140,
		-710,
		146,
		-759,
		148,
		-770,
		254,
		-771,
		261,
		-716,
		254,
		-682,
		243,
		-680,
		140,
		-682
	],
	"hero_siebel_design": [
		-449.6,
		530.3,
		-511,
		507,
		-495,
		498,
		-437,
		498,
		-399,
		508,
		-396,
		514,
		-394,
		540,
		-408,
		556,
		-490,
		559,
		-499,
		559,
		-506,
		554,
		-511,
		527
	],
	"hero_smith_hall": [
		92.8,
		198.3,
		60,
		186,
		76,
		178,
		116,
		174,
		124,
		175,
		129,
		192,
		129,
		205,
		124,
		221,
		121,
		226,
		109,
		225,
		76,
		219,
		60,
		208
	],
	"hero_spurlock": [
		546.9,
		-13.9,
		522,
		-3,
		523,
		-17,
		534,
		-37,
		540,
		-44,
		564,
		-44,
		572,
		-27,
		572,
		0,
		548,
		17,
		529,
		17
	],
	"hero_state_farm_center": [
		-742.2,
		1244.6,
		-845,
		1232,
		-790,
		1193,
		-757,
		1178,
		-727,
		1178,
		-694,
		1193,
		-664,
		1216,
		-642,
		1244,
		-642,
		1254,
		-664,
		1281,
		-693,
		1304,
		-727,
		1319,
		-757,
		1319,
		-798,
		1299,
		-845,
		1264
	],
	"hero_taco_bell": [
		-363,
		-340,
		-371,
		-361,
		-369,
		-364,
		-361,
		-366,
		-356,
		-364,
		-355,
		-361,
		-355,
		-320,
		-365,
		-318,
		-371,
		-319
	],
	"hero_target": [
		-252.7,
		-283.2,
		-264,
		-286,
		-263,
		-299,
		-262,
		-300,
		-244,
		-302,
		-243,
		-298,
		-242,
		-263,
		-262,
		-262,
		-264,
		-263
	],
	"hero_the_dean": [
		-246.9,
		-261.5,
		-264,
		-301,
		-242,
		-300,
		-232,
		-276,
		-231,
		-269,
		-231,
		-223,
		-245,
		-222,
		-262,
		-225,
		-263,
		-226
	],
	"hero_tower_at_third": [
		-653.4,
		-201.7,
		-688,
		-218,
		-654,
		-224,
		-651,
		-223,
		-638,
		-213,
		-634,
		-202,
		-638,
		-191,
		-644,
		-181,
		-688,
		-180
	],
	"hero_underground_library": [
		2.5,
		310,
		-41,
		293,
		-39,
		277,
		-19,
		269,
		22,
		269,
		34,
		277,
		42,
		296,
		41,
		323,
		34,
		343,
		22,
		350,
		-19,
		350,
		-39,
		343,
		-41,
		326
	],
	"hero_uni_high": [
		165.3,
		-625.9,
		153,
		-629,
		154,
		-646,
		157,
		-653,
		163,
		-658,
		167,
		-658,
		173,
		-654,
		175,
		-648,
		175,
		-603,
		174,
		-599,
		168,
		-594,
		163,
		-594,
		157,
		-599,
		154,
		-603
	],
	"hero_vinnys": [
		-1091,
		-335,
		-1100,
		-325,
		-1096,
		-344,
		-1087,
		-345,
		-1085,
		-344,
		-1083,
		-326,
		-1084,
		-324,
		-1092,
		-322,
		-1096,
		-322
	],
	"hero_virginia_theater": [
		-1563.9,
		-1054.7,
		-1585,
		-1074,
		-1566,
		-1079,
		-1549,
		-1078,
		-1542,
		-1075,
		-1541,
		-1072,
		-1542,
		-1038,
		-1543,
		-1035,
		-1582,
		-1035,
		-1585,
		-1060
	],
	"hero_watsons_neil": [
		-1424,
		-1137,
		-1444,
		-1136,
		-1442,
		-1140,
		-1418,
		-1143,
		-1406,
		-1143,
		-1404,
		-1141,
		-1403,
		-1135,
		-1404,
		-1133,
		-1442,
		-1134
	],
	"hero_wesley": [
		193.7,
		-261,
		159,
		-280,
		164,
		-292,
		172,
		-294,
		188,
		-292,
		226,
		-280,
		227,
		-267,
		182,
		-235,
		169,
		-235,
		162,
		-242,
		159,
		-249
	],
	"hero_wymer": [
		-395,
		440.3,
		-414,
		412,
		-389,
		400,
		-376,
		400,
		-372,
		455,
		-372,
		465,
		-375,
		472,
		-380,
		479,
		-386,
		482,
		-414,
		477
	],
	"ihotel": [
		-817.4,
		1535.4,
		-912,
		1502,
		-833,
		1476,
		-826,
		1476,
		-733,
		1534,
		-725,
		1565,
		-788,
		1582,
		-894,
		1582,
		-904,
		1565,
		-907,
		1557
	],
	"lake_house": [
		1454.2,
		-1197.4,
		1445,
		-1210,
		1453,
		-1214,
		1460,
		-1212,
		1463,
		-1206,
		1465,
		-1190,
		1464,
		-1184,
		1454,
		-1186,
		1449,
		-1192
	],
	"lar_lounge": [
		609,
		373.4,
		591,
		364,
		610,
		357,
		623,
		354,
		627,
		355,
		628,
		372,
		627,
		392,
		610,
		391,
		591,
		383
	],
	"lofts_54": [
		-1084.9,
		68.7,
		-1104,
		44,
		-1066,
		44,
		-1064,
		57,
		-1064,
		75,
		-1066,
		93,
		-1102,
		93,
		-1104,
		58
	],
	"morrow_plots": [
		90.9,
		317.8,
		61,
		279,
		63,
		278,
		120,
		278,
		121,
		280,
		121,
		356,
		117,
		358,
		61,
		358
	],
	"ncsa": [
		187.3,
		-813.5,
		144,
		-837,
		198,
		-838,
		229,
		-838,
		230,
		-803,
		169,
		-789,
		145,
		-789
	],
	"neil_abbott_plant": [
		-1271.1,
		308.3,
		-1332,
		360,
		-1320,
		286,
		-1306,
		244,
		-1304,
		243,
		-1249,
		240,
		-1238,
		243,
		-1237,
		260,
		-1236,
		337,
		-1236,
		362,
		-1253,
		374,
		-1274,
		374,
		-1330,
		370
	],
	"neil_champaign_library": [
		-1595.1,
		-420.8,
		-1642,
		-425,
		-1639,
		-449,
		-1577,
		-449,
		-1553,
		-427,
		-1550,
		-416,
		-1550,
		-404,
		-1552,
		-402,
		-1577,
		-388,
		-1614,
		-388,
		-1641,
		-392
	],
	"neil_ncsa_petascale": [
		-1264.5,
		1359.2,
		-1284,
		1305,
		-1245,
		1304,
		-1240,
		1402,
		-1241,
		1418,
		-1255,
		1418,
		-1284,
		1414
	],
	"neil_thirty_two_green": [
		-1156.1,
		-332.8,
		-1186,
		-355,
		-1126,
		-355,
		-1126,
		-322,
		-1127,
		-310,
		-1185,
		-310,
		-1186,
		-322
	],
	"old_sipyard": [
		1540,
		-578.5,
		1535,
		-594,
		1541,
		-594,
		1542,
		-561,
		1541,
		-560,
		1536,
		-560
	],
	"orpheum_champaign": [
		-1308.7,
		-1331.6,
		-1339,
		-1332,
		-1330,
		-1349,
		-1295,
		-1339,
		-1282,
		-1332,
		-1288,
		-1314,
		-1292,
		-1314,
		-1301,
		-1316,
		-1336,
		-1327
	],
	"residence_halls_alpha_tau_omega": [
		403,
		822.7,
		378,
		808,
		402,
		801,
		411,
		802,
		419,
		808,
		419,
		815,
		410,
		839,
		390,
		839,
		378,
		826
	],
	"residence_halls_gregory_102": [
		-931.4,
		361,
		-961,
		356,
		-902,
		356,
		-902,
		367,
		-961,
		367
	],
	"residence_halls_illini_grove_shelter": [
		602.6,
		721.3,
		597,
		716,
		608,
		716,
		608,
		729,
		598,
		729
	],
	"sidney_lu_meb": [
		210.6,
		-389.2,
		158,
		-421,
		201,
		-422,
		262,
		-382,
		264,
		-372,
		264,
		-355,
		246,
		-354,
		165,
		-356,
		162,
		-357,
		159,
		-388
	],
	"sigma_alpha_epsilon": [
		-723,
		-17.1,
		-735,
		-18,
		-734,
		-26,
		-724,
		-33,
		-722,
		-33,
		-712,
		-26,
		-711,
		-18,
		-717,
		-4,
		-729,
		-4
	],
	"st_johns_chapel": [
		-242.2,
		192.1,
		-253,
		177,
		-248,
		172,
		-236,
		172,
		-232,
		178,
		-231,
		209,
		-237,
		217,
		-247,
		217,
		-252,
		209
	],
	"st_patrick_urbana": [
		873.5,
		-798.3,
		844,
		-782,
		845,
		-815,
		846,
		-816,
		863,
		-815,
		892,
		-808,
		899,
		-805,
		904,
		-800,
		904,
		-797,
		898,
		-790,
		855,
		-778,
		846,
		-779
	],
	"swanlund": [
		-241.9,
		-147.6,
		-254,
		-160,
		-230,
		-160,
		-229,
		-138,
		-236,
		-137,
		-254,
		-137
	],
	"talbot_lab": [
		-91.8,
		-482.3,
		-128,
		-488,
		-124,
		-515,
		-59,
		-515,
		-57,
		-496,
		-56,
		-483,
		-59,
		-457,
		-64,
		-448,
		-73,
		-449,
		-124,
		-457,
		-128,
		-483
	],
	"unitarian_universalist_urbana": [
		1349.3,
		-326.2,
		1324,
		-323,
		1328,
		-341,
		1334,
		-342,
		1371,
		-337,
		1373,
		-331,
		1373,
		-317,
		1369,
		-311,
		1339,
		-311,
		1325,
		-312
	],
	"urbana_first_methodist": [
		1597.6,
		-313.7,
		1574,
		-323,
		1575,
		-324,
		1608,
		-346,
		1622,
		-346,
		1622,
		-282,
		1621,
		-281,
		1606,
		-281,
		1574,
		-309
	],
	"urbana_free_library": [
		1510.6,
		-423,
		1474,
		-439,
		1544,
		-440,
		1547,
		-438,
		1548,
		-423,
		1547,
		-413,
		1526,
		-400,
		1520,
		-399,
		1474,
		-409
	]
};
const WAS = {
	"athletics_bielfeldt": [43.2],
	"athletics_demirjian": [
		47.2,
		-142,
		1350,
		-114,
		1368,
		-127,
		1414
	],
	"athletics_irwin": [68.6],
	"burnham_310": [51.5],
	"c7_garage": [32.6],
	"campus_circle": [
		95.8,
		458,
		-1005,
		458,
		-1005
	],
	"campustown_north_bay_court": [30.1],
	"campustown_north_red_hoods": [27],
	"campustown_north_wolfe_school": [
		21.1,
		-509,
		-424,
		-509,
		-424
	],
	"carle_north": [
		121.5,
		992,
		-1048,
		1030,
		-1073
	],
	"carle_pavilion": [10],
	"cattle_bank": [
		7.2,
		-975,
		-996,
		-975,
		-996
	],
	"champaign_city_building": [
		52.4,
		-1355,
		-992,
		-1355,
		-992
	],
	"chateau_east": [14.3],
	"chateau_west": [15.8],
	"christ_scientist_church": [
		15.8,
		1184,
		15,
		1192,
		42
	],
	"csl": [
		41.5,
		23,
		-826,
		23,
		-826
	],
	"delta_upsilon": [17.2],
	"demirjian_golf": [57.2],
	"europa_house_north": [18.6],
	"fiesta_cafe": [15.8],
	"hampton_inn": [
		39.5,
		200,
		-1032,
		200,
		-1032
	],
	"hero_alma_mater": [
		0,
		-102,
		-269,
		-102,
		-268
	],
	"hero_altgeld": [
		39,
		-119,
		-227,
		-101,
		-231,
		-90,
		-227,
		-79,
		-216,
		-78,
		-213,
		-79,
		-185,
		-91,
		-172,
		-102,
		-172,
		-115,
		-174,
		-116,
		-181,
		-119,
		-216
	],
	"hero_alumni_center": [
		30,
		583,
		-64,
		618,
		-84,
		621,
		-85,
		628,
		-85,
		647,
		-66,
		649,
		-60,
		632,
		-38,
		626,
		-32,
		620,
		-32,
		587,
		-60
	],
	"hero_arc": [
		114,
		-854,
		752,
		-846,
		734,
		-832,
		712,
		-814,
		693,
		-811,
		690,
		-803,
		687,
		-759,
		680,
		-747,
		680,
		-683,
		685,
		-651,
		693,
		-651,
		758,
		-652,
		783,
		-669,
		798,
		-694,
		802,
		-836,
		802,
		-854,
		786
	],
	"hero_armory": [
		85,
		-478,
		304,
		-471,
		269,
		-469,
		261,
		-342,
		260,
		-333,
		281,
		-332,
		303,
		-332,
		328,
		-342,
		347,
		-468,
		348,
		-470,
		340
	],
	"hero_beckman": [
		83,
		-100,
		-899,
		-99,
		-915,
		-98,
		-918,
		-67,
		-945,
		-26,
		-947,
		-12,
		-947,
		28,
		-946,
		42,
		-944,
		55,
		-938,
		72,
		-929,
		74,
		-923,
		-1,
		-858,
		-22,
		-858,
		-93,
		-889,
		-99,
		-893
	],
	"hero_bif": [
		61,
		-357,
		416,
		-355,
		395,
		-347,
		390,
		-327,
		389,
		-291,
		391,
		-281,
		395,
		-280,
		397,
		-276,
		406,
		-276,
		424,
		-280,
		466,
		-286,
		475,
		-348,
		471,
		-357,
		467
	],
	"hero_black_dog": [
		31,
		-1128,
		-1135,
		-1125,
		-1150,
		-1122,
		-1159,
		-1108,
		-1193,
		-1104,
		-1200,
		-1100,
		-1192,
		-1098,
		-1184,
		-1097,
		-1177,
		-1101,
		-1166,
		-1116,
		-1132,
		-1122,
		-1125
	],
	"hero_brewlab": [
		101,
		-406,
		-348,
		-405,
		-354,
		-396,
		-352,
		-397,
		-349,
		-400,
		-344,
		-406,
		-344
	],
	"hero_busey_hall": [
		33,
		365,
		215,
		367,
		198,
		375,
		190,
		389,
		190,
		400,
		191,
		417,
		198,
		405,
		213,
		396,
		216
	],
	"hero_caffe_paradiso": [
		19,
		637,
		215,
		654,
		187,
		664,
		183,
		670,
		194,
		672,
		199,
		670,
		217,
		646,
		217
	],
	"hero_chipotle": [
		0,
		-299,
		-330,
		-297,
		-337,
		-296,
		-337,
		-296,
		-319,
		-298,
		-320
	],
	"hero_cif": [
		42,
		-126,
		-558,
		-120,
		-567,
		-92,
		-568,
		-59,
		-567,
		-55,
		-549,
		-63,
		-538,
		-70,
		-533,
		-100,
		-533,
		-118,
		-537,
		-126,
		-549
	],
	"hero_davenport": [
		57,
		55,
		11,
		56,
		-1,
		57,
		-2,
		88,
		-23,
		103,
		-21,
		113,
		15,
		116,
		26,
		116,
		35,
		115,
		51,
		103,
		88,
		95,
		91,
		56,
		70,
		55,
		35
	],
	"hero_david_kinley": [
		49,
		-116,
		427,
		-115,
		424,
		-106,
		402,
		-101,
		391,
		-93,
		389,
		-87,
		391,
		-85,
		438,
		-87,
		469,
		-89,
		472,
		-93,
		473,
		-101,
		473,
		-116,
		438
	],
	"hero_dunkin": [
		10,
		-242,
		-300,
		-235,
		-302,
		-232,
		-302,
		-232,
		-300,
		-234,
		-278,
		-240,
		-278,
		-241,
		-287
	],
	"hero_eceb": [
		54,
		-136,
		-779,
		-135,
		-819,
		-130,
		-858,
		-120,
		-861,
		-55,
		-861,
		-48,
		-859,
		-43,
		-854,
		-36,
		-816,
		-40,
		-775,
		-101,
		-775,
		-122,
		-777
	],
	"hero_engineering_hall": [
		38,
		-22,
		-358,
		-13,
		-375,
		15,
		-392,
		24,
		-392,
		53,
		-374,
		51,
		-358,
		48,
		-352,
		5,
		-352
	],
	"hero_english_building": [
		41,
		-112,
		-23,
		-104,
		-33,
		-93,
		-37,
		-70,
		-39,
		-65,
		-39,
		-51,
		-33,
		-46,
		-10,
		-52,
		8,
		-65,
		23,
		-89,
		22,
		-99,
		20,
		-109,
		17
	],
	"hero_everitt": [
		40,
		-123,
		-364,
		-122,
		-395,
		-117,
		-403,
		-98,
		-404,
		-90,
		-404,
		-63,
		-403,
		-62,
		-402,
		-57,
		-394,
		-56,
		-389,
		-56,
		-364,
		-65,
		-355,
		-77,
		-351,
		-105,
		-351
	],
	"hero_foellinger": [
		40,
		-33,
		209,
		-32,
		170,
		-18,
		134,
		-11,
		128,
		-4,
		126,
		6,
		124,
		19,
		132,
		21,
		134,
		22,
		154,
		19,
		180,
		18,
		187,
		17,
		192,
		16,
		195,
		13,
		199,
		-27,
		218
	],
	"hero_funk_library": [
		22,
		156,
		518,
		158,
		507,
		164,
		502,
		168,
		501,
		177,
		499,
		190,
		504,
		194,
		508,
		204,
		519,
		210,
		526,
		213,
		535,
		182,
		537,
		169,
		535,
		164,
		534,
		158,
		529
	],
	"hero_gameday": [
		13,
		-297,
		-285,
		-295,
		-294,
		-292,
		-301,
		-290,
		-301,
		-283,
		-298,
		-283,
		-290,
		-284,
		-284,
		-285,
		-283,
		-292,
		-282,
		-294,
		-283
	],
	"hero_grainger": [
		52,
		-23,
		-541,
		-22,
		-551,
		-19,
		-561,
		-18,
		-564,
		22,
		-565,
		34,
		-565,
		69,
		-562,
		77,
		-561,
		79,
		-548,
		71,
		-531,
		65,
		-531,
		-10,
		-532,
		-17,
		-533,
		-19,
		-534
	],
	"hero_gregory_hall": [
		41,
		-113,
		203,
		-112,
		199,
		-103,
		191,
		-76,
		185,
		-41,
		189,
		-40,
		207,
		-41,
		213,
		-59,
		221,
		-73,
		226,
		-83,
		226,
		-113,
		224
	],
	"hero_harker_hall": [
		10,
		32,
		-194,
		41,
		-208,
		45,
		-209,
		50,
		-209,
		54,
		-201,
		67,
		-156,
		58,
		-154,
		41,
		-154,
		40,
		-157
	],
	"hero_henry_admin": [
		30,
		-122,
		-118,
		-103,
		-124,
		-68,
		-128,
		-59,
		-119,
		-47,
		-104,
		-59,
		-76,
		-66,
		-69,
		-107,
		-68,
		-122,
		-75
	],
	"hero_huff_hall": [
		55,
		-510,
		437,
		-502,
		399,
		-500,
		396,
		-486,
		391,
		-476,
		391,
		-456,
		392,
		-444,
		397,
		-443,
		399,
		-440,
		472,
		-447,
		480,
		-462,
		482,
		-483,
		482,
		-500,
		480,
		-505,
		472
	],
	"hero_ice_arena": [
		43,
		-484,
		187,
		-483,
		185,
		-467,
		157,
		-465,
		155,
		-457,
		150,
		-437,
		151,
		-426,
		155,
		-424,
		157,
		-424,
		199,
		-426,
		211,
		-440,
		213,
		-473,
		217,
		-481,
		217
	],
	"hero_igb": [
		44,
		170,
		332,
		193,
		261,
		203,
		249,
		214,
		249,
		226,
		286,
		227,
		302,
		227,
		339,
		225,
		342,
		209,
		353,
		172,
		353,
		170,
		343
	],
	"hero_ikenberry": [
		68,
		-738,
		435,
		-737,
		397,
		-725,
		392,
		-632,
		384,
		-624,
		390,
		-623,
		402,
		-623,
		452,
		-624,
		461,
		-626,
		465,
		-696,
		469,
		-712,
		468,
		-727,
		457,
		-734,
		446,
		-738,
		437
	],
	"hero_illini_pantry": [
		102,
		-264,
		-400,
		-250,
		-400,
		-246,
		-395,
		-246,
		-391,
		-264,
		-388
	],
	"hero_illini_tower": [
		33,
		-468,
		104,
		-465,
		91,
		-458,
		90,
		-443,
		89,
		-432,
		90,
		-426,
		91,
		-421,
		118,
		-421,
		131,
		-429,
		136,
		-444,
		145,
		-459,
		136,
		-468,
		121
	],
	"hero_illini_union": [
		70,
		-50,
		-244,
		-39,
		-259,
		-37,
		-261,
		-19,
		-263,
		13,
		-263,
		33,
		-262,
		37,
		-260,
		42,
		-248,
		42,
		-245,
		23,
		-166,
		19,
		-161,
		11,
		-153,
		-5,
		-153,
		-29,
		-157,
		-38,
		-159,
		-41,
		-173
	],
	"hero_illinois_terminal": [
		37,
		-1208,
		-903,
		-1205,
		-924,
		-1203,
		-931,
		-1192,
		-950,
		-1189,
		-951,
		-1178,
		-949,
		-1173,
		-945,
		-1171,
		-936,
		-1168,
		-904,
		-1168,
		-903,
		-1195,
		-890,
		-1205,
		-893
	],
	"hero_japan_house": [
		0,
		780,
		1623,
		782,
		1615,
		793,
		1626,
		801,
		1641,
		797,
		1649,
		792,
		1648,
		782,
		1636,
		780,
		1627
	],
	"hero_jupiters": [
		15,
		-1216,
		-1139,
		-1205,
		-1172,
		-1199,
		-1171,
		-1198,
		-1170,
		-1197,
		-1168,
		-1197,
		-1167,
		-1207,
		-1136,
		-1210,
		-1135,
		-1211,
		-1135,
		-1216,
		-1138
	],
	"hero_kams": [
		17,
		-952,
		-336,
		-949,
		-339,
		-938,
		-339,
		-933,
		-329,
		-937,
		-313,
		-941,
		-312,
		-951,
		-313,
		-952,
		-326
	],
	"hero_krannert": [
		105,
		303,
		-67,
		317,
		-100,
		327,
		-111,
		374,
		-152,
		400,
		-152,
		435,
		-131,
		462,
		-112,
		462,
		-45,
		448,
		6,
		434,
		16,
		393,
		37,
		380,
		37,
		328,
		14,
		314,
		1,
		303,
		-44
	],
	"hero_lclb": [
		29,
		51,
		161,
		53,
		127,
		76,
		108,
		81,
		104,
		120,
		124,
		130,
		139,
		130,
		151,
		121,
		155,
		102,
		163,
		51,
		163
	],
	"hero_legends": [
		0,
		-344,
		-361,
		-342,
		-369,
		-335,
		-361,
		-334,
		-357,
		-333,
		-321,
		-336,
		-319,
		-343,
		-319,
		-344,
		-320
	],
	"hero_lincoln_hall": [
		49,
		-116,
		90,
		-115,
		72,
		-113,
		64,
		-100,
		63,
		-55,
		63,
		-53,
		72,
		-52,
		88,
		-52,
		114,
		-54,
		131,
		-59,
		132,
		-72,
		134,
		-102,
		135,
		-112,
		135,
		-114,
		133,
		-116,
		104
	],
	"hero_main_library": [
		77,
		-216,
		310,
		-215,
		304,
		-178,
		274,
		-168,
		268,
		-160,
		265,
		-135,
		263,
		-85,
		261,
		-85,
		359,
		-146,
		359,
		-169,
		354,
		-215,
		325
	],
	"hero_mcdonalds": [
		29,
		-226,
		-321,
		-225,
		-327,
		-219,
		-329,
		-191,
		-329,
		-191,
		-321,
		-200,
		-320,
		-219,
		-319,
		-226,
		-320
	],
	"hero_mcfarland": [
		0,
		-4,
		505,
		5,
		506,
		6,
		517,
		3,
		530,
		-4,
		528
	],
	"hero_memorial_stadium": [
		142,
		-846,
		857,
		-844,
		839,
		-842,
		829,
		-810,
		819,
		-781,
		812,
		-726,
		811,
		-658,
		810,
		-653,
		817,
		-650,
		854,
		-649,
		888,
		-648,
		946,
		-648,
		967,
		-650,
		984,
		-662,
		994,
		-715,
		1024,
		-745,
		1026,
		-753,
		1026,
		-827,
		997,
		-842,
		987,
		-844,
		968,
		-845,
		920
	],
	"hero_mia_zas": [
		0,
		-176,
		-301,
		-175,
		-302,
		-173,
		-302,
		-173,
		-287,
		-176,
		-295
	],
	"hero_murphys": [
		106,
		-263,
		-321,
		-249,
		-341,
		-237,
		-336,
		-234,
		-320,
		-235,
		-318,
		-255,
		-318,
		-260,
		-319
	],
	"hero_natural_history": [
		47,
		72,
		-210,
		79,
		-257,
		87,
		-262,
		103,
		-262,
		117,
		-258,
		122,
		-248,
		124,
		-224,
		124,
		-220,
		123,
		-199,
		117,
		-183,
		113,
		-179,
		96,
		-176,
		91,
		-179,
		80,
		-190
	],
	"hero_noodles": [
		104,
		-291,
		-339,
		-284,
		-341,
		-284,
		-324,
		-285,
		-322,
		-288,
		-319,
		-290,
		-319,
		-291,
		-320
	],
	"hero_noyes": [
		47,
		60,
		-104,
		63,
		-132,
		73,
		-140,
		112,
		-140,
		120,
		-132,
		127,
		-104,
		113,
		-76,
		112,
		-75,
		98,
		-69,
		73,
		-68,
		63,
		-76
	],
	"hero_observatory": [
		6,
		79,
		252,
		88,
		249,
		105,
		249,
		115,
		252,
		116,
		265,
		113,
		265,
		92,
		263,
		88,
		260
	],
	"hero_psychology": [
		46,
		-256,
		-37,
		-219,
		-39,
		-216,
		-23,
		-215,
		0,
		-215,
		11,
		-216,
		18,
		-221,
		22,
		-228,
		25,
		-240,
		25,
		-247,
		20,
		-255,
		12,
		-256,
		-15
	],
	"hero_round_barns": [
		111,
		187,
		1502,
		188,
		1485,
		315,
		1479,
		322,
		1492,
		323,
		1500,
		323,
		1509,
		316,
		1513,
		263,
		1528,
		254,
		1529,
		189,
		1520
	],
	"hero_siebel_cs": [
		64,
		142,
		-702,
		149,
		-745,
		151,
		-755,
		157,
		-762,
		254,
		-754,
		257,
		-718,
		247,
		-697,
		236,
		-686,
		154,
		-685,
		144,
		-685,
		142,
		-701
	],
	"hero_siebel_design": [
		55,
		-505,
		510,
		-468,
		503,
		-454,
		503,
		-440,
		504,
		-425,
		509,
		-408,
		518,
		-400,
		524,
		-404,
		547,
		-411,
		548,
		-487,
		551,
		-501,
		546
	],
	"hero_smith_hall": [
		22,
		59,
		198,
		63,
		188,
		79,
		181,
		119,
		175,
		129,
		198,
		118,
		225,
		110,
		225,
		80,
		220
	],
	"hero_spurlock": [
		29,
		523,
		-12,
		534,
		-37,
		552,
		-37,
		564,
		-36,
		567,
		-13,
		564,
		1,
		552,
		6,
		539,
		9,
		524,
		10,
		523,
		-7
	],
	"hero_state_farm_center": [
		104,
		-839,
		1236,
		-805,
		1204,
		-791,
		1196,
		-760,
		1181,
		-753,
		1180,
		-729,
		1181,
		-723,
		1182,
		-716,
		1185,
		-686,
		1199,
		-670,
		1212,
		-669,
		1213,
		-660,
		1232,
		-652,
		1249,
		-668,
		1284,
		-669,
		1285,
		-686,
		1299,
		-717,
		1313,
		-724,
		1316,
		-729,
		1317,
		-753,
		1316,
		-762,
		1315,
		-767,
		1313,
		-801,
		1297,
		-839,
		1255
	],
	"hero_taco_bell": [
		18,
		-371,
		-356,
		-369,
		-370,
		-366,
		-370,
		-358,
		-364,
		-355,
		-331,
		-357,
		-320,
		-362,
		-319,
		-369,
		-319,
		-371,
		-322
	],
	"hero_target": [
		18,
		-263,
		-287,
		-261,
		-295,
		-253,
		-300,
		-250,
		-301,
		-243,
		-301,
		-250,
		-267,
		-262,
		-266,
		-263,
		-266
	],
	"hero_the_dean": [
		42,
		-262,
		-300,
		-248,
		-300,
		-237,
		-276,
		-232,
		-263,
		-236,
		-223,
		-239,
		-223,
		-245,
		-224,
		-249,
		-225,
		-257,
		-228,
		-261,
		-234,
		-262,
		-262
	],
	"hero_tower_at_third": [
		27,
		-686,
		-197,
		-683,
		-208,
		-681,
		-213,
		-652,
		-215,
		-648,
		-215,
		-640,
		-212,
		-638,
		-208,
		-637,
		-202,
		-640,
		-191,
		-650,
		-183,
		-653,
		-182,
		-665,
		-182,
		-682,
		-186
	],
	"hero_underground_library": [
		56,
		-40,
		301,
		-32,
		282,
		-18,
		270,
		20,
		271,
		33,
		283,
		41,
		308,
		38,
		324,
		34,
		339,
		19,
		348,
		-13,
		346,
		-25,
		342,
		-32,
		338,
		-40,
		328
	],
	"hero_uni_high": [
		33,
		155,
		-647,
		165,
		-656,
		174,
		-651,
		174,
		-601,
		166,
		-599,
		165,
		-599,
		156,
		-601,
		155,
		-624
	],
	"hero_vinnys": [
		9,
		-1097,
		-326,
		-1091,
		-344,
		-1087,
		-344,
		-1085,
		-327,
		-1085,
		-325,
		-1094,
		-325
	],
	"hero_virginia_theater": [
		29,
		-1582,
		-1074,
		-1561,
		-1077,
		-1560,
		-1077,
		-1546,
		-1074,
		-1543,
		-1070,
		-1543,
		-1047,
		-1545,
		-1039,
		-1579,
		-1039,
		-1582,
		-1051
	],
	"hero_watsons_neil": [
		15,
		-1443,
		-1135,
		-1442,
		-1137,
		-1433,
		-1140,
		-1416,
		-1141,
		-1414,
		-1141,
		-1405,
		-1140,
		-1404,
		-1137,
		-1404,
		-1134,
		-1405,
		-1133,
		-1442,
		-1134
	],
	"hero_wesley": [
		38,
		159,
		-272,
		168,
		-290,
		178,
		-291,
		216,
		-279,
		226,
		-274,
		225,
		-271,
		224,
		-270,
		181,
		-239,
		173,
		-238,
		160,
		-253
	],
	"hero_wymer": [
		30,
		-414,
		431,
		-412,
		422,
		-409,
		415,
		-388,
		400,
		-381,
		400,
		-376,
		407,
		-375,
		456,
		-378,
		471,
		-379,
		472,
		-388,
		478,
		-404,
		479,
		-407,
		477,
		-414,
		447
	],
	"ihotel": [
		104.3,
		-823,
		1495,
		-763,
		1542
	],
	"lake_house": [17.2],
	"lar_lounge": [26],
	"lofts_54": [
		31.2,
		-1101,
		69,
		-1101,
		69
	],
	"morrow_plots": [
		49.8,
		63,
		279,
		117,
		279,
		111,
		358
	],
	"ncsa": [45.3],
	"neil_abbott_plant": [74.3],
	"neil_champaign_library": [52.4],
	"neil_ncsa_petascale": [58.6],
	"neil_thirty_two_green": [
		36.3,
		-1133,
		-310,
		-1133,
		-310
	],
	"old_sipyard": [5.8],
	"orpheum_champaign": [
		32,
		-1337,
		-1331,
		-1310,
		-1324
	],
	"residence_halls_alpha_tau_omega": [22.2],
	"residence_halls_gregory_102": [30.2],
	"residence_halls_illini_grove_shelter": [11.5],
	"sidney_lu_meb": [
		62.9,
		208,
		-357,
		208,
		-357
	],
	"sigma_alpha_epsilon": [18.6],
	"st_johns_chapel": [31.8],
	"st_patrick_urbana": [37],
	"swanlund": [29.9],
	"talbot_lab": [
		46.6,
		-59,
		-485,
		-59,
		-485
	],
	"unitarian_universalist_urbana": [28.3],
	"urbana_first_methodist": [
		39.9,
		1600,
		-327,
		1600,
		-327
	],
	"urbana_free_library": [
		40,
		1523,
		-417,
		1523,
		-417
	]
};
// near-walls-shape.js
/** Metres from its center beyond which a texture spot of a landmark is ignored. */
const MOST$5 = 150;
/** Metres beyond its farthest wall that the finest level of a hero reaches. */
const BEYOND = 90;
/** Share of the radius of a code-built landmark that its reaches hold. */
const MARK = .7, 
/** Farthest reach of a code-built landmark: metres per metre of its size, and the least and most of that part. */
LOW$1 = 1260, HIGH$1 = 3360;
/** Share of the estimated radius that a guessed circle takes. */
const ROUND = .75;
/** Share of the radius of a texture spot that a guess covers around it, and the directions it is measured in. */
const SPREAD = .5, DIRS = 32;
/** Metres a texture spot or the estimated radius must move out before an outline is widened. */
const GREW = 2;
/** Most metres an outline is widened. */
const GROWTH = 60;
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
/** Convex hull of flat points, counterclockwise. Fewer than three corners when they lie on one line. */
function convex(flat) {
	const p = [];
	for (let i = 0; i + 1 < flat.length; i += 2) p.push([flat[i], flat[i + 1]]);
	p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	if (p.length < 3) return p.flat();
	const lo = [], up = [];
	for (const q of p) {
		while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
		lo.push(q);
	}
	for (let i = p.length - 1; i >= 0; i--) {
		const q = p[i];
		while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
		up.push(q);
	}
	lo.pop();
	up.pop();
	return lo.concat(up).flat();
}
/** Convex outline of a row [cx, cz, x1, z1, ...], or null when the row is unusable. */
function outlineOf(row) {
	if (!Array.isArray(row) || row.length < 8 || row.length % 2) return null;
	for (const v of row) if (!Number.isFinite(v)) return null;
	const h = convex(row.slice(2));
	return h.length >= 6 ? h : null;
}
/** Metres from (x, z) to a convex outline of any winding, 0 inside it. Takes outlines of one or two corners. */
function gapTo(h, x, z) {
	let best = 1e400, pos = false, neg = false;
	for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) {
		const ax = h[j], az = h[j + 1], dx = h[i] - ax, dz = h[i + 1] - az, px = x - ax, pz = z - az;
		const side = dx * pz - dz * px;
		if (side > 0) pos = true;
		else if (side < 0) neg = true;
		const l = dx * dx + dz * dz, t = l > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / l)) : 0;
		best = Math.min(best, Math.hypot(px - dx * t, pz - dz * t));
	}
	return h.length < 6 || pos && neg ? best : 0;
}
/** Whether (x, z) lies in a counterclockwise convex outline. */
function within(h, x, z) {
	for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) if ((h[i] - h[j]) * (z - h[j + 1]) - (h[i + 1] - h[j + 1]) * (x - h[j]) < 0) return false;
	return true;
}
/** Centers of the spots of textures that only this landmark uses, flat. */
function ownSpots(g, L, users, radii = null) {
	const out = [], seen = /* @__PURE__ */ new Set();
	for (const t of g.tex) {
		if (users.get(t) !== 1) continue;
		const w = L.textures?.[t]?.where;
		if (!Array.isArray(w) || !Array.isArray(w[0])) continue;
		for (const s of w) {
			if (!Array.isArray(s) || !Number.isFinite(s[0]) || !Number.isFinite(s[2])) continue;
			if (Math.hypot(s[0] - g.cx, s[2] - g.cz) >= MOST$5) continue;
			const k = `${s[0]},${s[2]},${s[3]}`;
			if (seen.has(k)) continue;
			seen.add(k);
			out.push(s[0], s[2]);
			radii?.push(Number.isFinite(s[3]) ? Math.max(0, s[3]) : 0);
		}
	}
	return out;
}
/** Whether the baker built this landmark from code. */
const codeBuilt = (g) => !/^hero_/.test(g.id) && !g.list.some((e) => /^(o:)?h:hero_/.test(e.objects?.[0]?.[0] ?? ""));
/** Radius of a landmark that its baked reaches tell. */
function reachRadius(g) {
	const far = g.far;
	if (codeBuilt(g) && far >= LOW$1 && far <= 3465) {
		const r = far < 1288 ? (far - LOW$1) / MARK : far > 3374 ? (far - HIGH$1) / MARK : far / 63.7;
		return Math.min(MOST$5, Math.max(0, r));
	}
	return Math.min(MOST$5, Math.max(0, g.reach - BEYOND));
}
/** { shape, r } of a landmark without an outline. `shape` is a convex outline or null. */
function guess(g, L, users) {
	const radii = [], spots = ownSpots(g, L, users, radii);
	let r = 0, top = 0;
	for (let i = 0; i < spots.length; i += 2) {
		const d = Math.hypot(spots[i] - g.cx, spots[i + 1] - g.cz);
		if (d > r) {
			r = d;
			top = i;
		}
	}
	const told = reachRadius(g);
	if (codeBuilt(g)) {
		let far = 0;
		for (let i = 0; i < radii.length; i++) far = Math.max(far, Math.hypot(spots[i * 2] - g.cx, spots[i * 2 + 1] - g.cz) + radii[i] * SPREAD);
		return {
			shape: null,
			r: Math.min(MOST$5, Math.max(far, told * ROUND))
		};
	}
	if (!(r > 0)) return {
		shape: null,
		r: told * ROUND
	};
	const out = [g.cx, g.cz];
	for (let k = 0; k < DIRS; k++) {
		const dx = Math.cos(2 * Math.PI * k / DIRS), dz = Math.sin(2 * Math.PI * k / DIRS);
		let best = -1e400, bx = 0, bz = 0;
		for (let i = 0; i < radii.length; i++) {
			const x = spots[i * 2] - g.cx, z = spots[i * 2 + 1] - g.cz, e = radii[i] * SPREAD;
			let u = x + dx * e, v = z + dz * e;
			const l = Math.sqrt(u * u + v * v);
			if (l > r) {
				u *= r / l;
				v *= r / l;
			}
			const d = u * dx + v * dz;
			if (d > best) {
				best = d;
				bx = u;
				bz = v;
			}
		}
		out.push(g.cx + bx, g.cz + bz);
	}
	out.push(spots[top], spots[top + 1]);
	return {
		shape: convex(out),
		r
	};
}
/** `h` pushed out by `d` metres. */
function push(h, d) {
	const out = [];
	for (let i = 0; i < h.length; i += 2) for (let k = 0; k < 8; k++) {
		const a = k * Math.PI / 4, e = d / Math.cos(Math.PI / 8);
		out.push(h[i] + Math.cos(a) * e, h[i + 1] + Math.sin(a) * e);
	}
	return convex(out);
}
/**
* `h` widened over what a later bake added. `was` is [radius the reaches told, ...outline of the texture spots] of the
* bake that `h` was made from.
*/
function widen(h, was, g, L, users) {
	if (!was) return h;
	const spots = ownSpots(g, L, users), more = [];
	let before = null;
	for (let i = 0; i < spots.length; i += 2) {
		if (within(h, spots[i], spots[i + 1])) continue;
		before ??= convex(h.concat(was.slice(1)));
		const d = gapTo(before, spots[i], spots[i + 1]);
		if (d > GREW && d <= GROWTH) more.push(spots[i], spots[i + 1]);
	}
	const out = more.length ? convex(h.concat(more)) : h;
	const grew = reachRadius(g) - was[0];
	return grew > GREW && grew <= GROWTH && !more.length ? push(out, grew) : out;
}
// near-walls.js
const LANDMARK$1 = /hero|landmark/;
/** Metres the baked center may move before the outline of a landmark is no longer trusted. */
const MOVED = 3;
const LEVEL = {
	full: 0,
	close: 1,
	near: 2,
	mid: 3,
	middle: 3,
	far: 4,
	distant: 5
};
const square$3 = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
/** Metres from (x, z) to a convex outline [x1, z1, x2, z2, ...], 0 inside it. */
function outlineGap(h, x, z) {
	let best = 1e400, pos = false, neg = false;
	for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) {
		const ax = h[j], az = h[j + 1], dx = h[i] - ax, dz = h[i + 1] - az, px = x - ax, pz = z - az;
		const side = dx * pz - dz * px;
		if (side > 0) pos = true;
		else if (side < 0) neg = true;
		const l = dx * dx + dz * dz, t = l > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / l)) : 0;
		best = Math.min(best, Math.hypot(px - dx * t, pz - dz * t));
	}
	return pos && neg ? best : 0;
}
/** Metres from (x, z) to the walls of the landmark that cell `c` belongs to, or to the edge of any other cell. */
function wallGap(c, x, z) {
	const w = c.walls, d = square$3(c, x, z);
	if (!w) return d;
	if (w.x === x && w.z === z) return Math.min(d, w.d);
	w.x = x;
	w.z = z;
	w.d = w.hull ? outlineGap(w.hull, x, z) : w.guess ? gapTo(w.guess, x, z) : Math.max(0, Math.hypot(w.cx - x, w.cz - z) - w.r);
	return Math.min(d, w.d);
}
const stemOf = (e) => /^(.+)\.[^.]+$/.exec(String(e.id ?? ""))?.[1] ?? String(e.id ?? "");
const rowOf = (t, id) => t && Object.hasOwn(t, id) ? t[id] : null;
/** The outline baked with the landmark, else the one of the table widened over later growth, else null. */
function outline(g, L, users) {
	const baked = rowOf(L.outlines, g.id), own = outlineOf(baked);
	if (own && (Math.hypot(baked[0] - g.cx, baked[1] - g.cz) <= MOVED || outlineGap(own, g.cx, g.cz) <= MOVED)) return own;
	const row = rowOf(HULLS, g.id);
	if (!row || !(Math.hypot(row[0] - g.cx, row[1] - g.cz) <= MOVED)) return null;
	const h = outlineOf(row);
	return h && widen(h, rowOf(WAS, g.id), g, L, users);
}
/**
* Gives every landmark cell `walls` and `wallsRank`, 0 for the finest level. `cells` are the loader's, in the order
* of the layers. Returns the landmarks: { id, levels: [[cell, ...], ...] } with the finest level first.
*/
function markLandmarkWalls(layers, cells) {
	const out = [];
	let i = 0;
	for (const L of layers ?? []) {
		const groups = /* @__PURE__ */ new Map(), users = /* @__PURE__ */ new Map();
		for (const e of L.cells ?? []) {
			if (!(e.len > 0)) continue;
			const c = cells[i++];
			if (!c || !LANDMARK$1.test(L.name ?? "") || e.id === void 0) continue;
			const id = stemOf(e);
			let g = groups.get(id);
			if (!g) groups.set(id, g = {
				id,
				cx: c.x,
				cz: c.z0,
				list: [],
				cells: [],
				tex: /* @__PURE__ */ new Set(),
				reach: 1e400,
				far: 0
			});
			g.list.push(e);
			g.cells.push(c);
			if (e.tier in LEVEL) {
				g.reach = Math.min(g.reach, e.reach ?? 400);
				g.far = Math.max(g.far, e.reach ?? 400);
			}
			for (const t of e.tex ?? []) if (!g.tex.has(t)) {
				g.tex.add(t);
				users.set(t, (users.get(t) ?? 0) + 1);
			}
		}
		for (const g of groups.values()) {
			const hull = outline(g, L, users), guess0 = hull ? null : guess(g, L, users);
			const walls = {
				id: g.id,
				cx: g.cx,
				cz: g.cz,
				hull,
				guess: guess0?.shape ?? null,
				r: guess0?.r ?? 0,
				x: NaN,
				z: NaN,
				d: 0
			};
			const tiers = [...new Set(g.list.map((e) => LEVEL[e.tier]).filter((v) => v !== void 0))].sort((a, b) => a - b);
			const levels = tiers.map(() => []);
			walls.levels = tiers.length;
			g.cells.forEach((c, k) => {
				c.walls = walls;
				c.wallsRank = tiers.indexOf(LEVEL[g.list[k].tier]);
				if (c.wallsRank >= 0) levels[c.wallsRank].push(c);
			});
			out.push({
				id: g.id,
				walls,
				levels
			});
		}
	}
	return out;
}
/** Metres from the walls within which nearby road goes first. */
const STREET$3 = 40;
/** Priority of close buildings, ahead of every read of the governor (-20.02). */
const FIRST$7 = -20.9;
const G$1 = 16, SEEN$1 = 1;
const BUILDINGS = /facade|hero|landmark|bldg|build/;
const HANGS = /furn|sign|prop|detail|dayfront/;
const RANK$1 = {
	full: 0,
	close: 1,
	near: 2,
	mid: 3,
	middle: 3,
	far: 4,
	distant: 5,
	impostor: 6
};
const square$2 = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs((c.z0 ?? c.z) - z) - c.half, 0));
const isBuilding = (L) => !!L && !HANGS.test(L.name ?? "") && (!!L.bldg || BUILDINGS.test(L.name ?? ""));
const keysOf$1 = (e) => [...new Set([...e.objects ?? [], ...e.iobjects ?? []].map(([k]) => String(k).replace(/^o:/, "")))];
/** Boxes [x0, z0, x1, z1, ...] of what a surveyed cell shows. */
function boxesOf(s) {
	const g = s?.g ?? [], out = [];
	for (let o = 0; o < g.length; o += G$1) if (g[o + 12] & SEEN$1) out.push(g[o + 6], g[o + 8], g[o + 9], g[o + 11]);
	return out.length ? out : null;
}
/** Marks the cells of `scene` (boot-pick.js) and returns the buildings they hold. */
function bootWalls(layers, scene) {
	const list = scene.cells.map((c) => ({
		x: c.x,
		z0: c.z,
		half: c.half
	}));
	const marks = markLandmarkWalls(layers, list);
	const by = new Map(list.map((w, i) => [w, scene.cells[i]]));
	const units = [];
	list.forEach((w, i) => {
		if (w.walls) {
			scene.cells[i].walls = w.walls;
			scene.cells[i].wallsRank = w.wallsRank;
		}
	});
	for (const m of marks) {
		const levels = m.levels.map((l) => l.map((w) => by.get(w)));
		if (levels.length) units.push({
			landmark: true,
			cell: levels[0][0],
			levels
		});
	}
	const groups = /* @__PURE__ */ new Map();
	for (const c of scene.cells) {
		if (c.walls || !isBuilding(c.L) || !(c.e?.tier in RANK$1)) continue;
		const keys = keysOf$1(c.e);
		if (!keys.length) continue;
		c.wallBoxes = boxesOf(c.s);
		for (const k of keys) {
			const id = `${c.L.name}|${k}`;
			let u = groups.get(id);
			if (!u) groups.set(id, u = /* @__PURE__ */ new Map());
			const r = RANK$1[c.e.tier];
			if (!u.has(r)) u.set(r, []);
			u.get(r).push(c);
		}
	}
	for (const u of groups.values()) {
		const levels = [...u.keys()].sort((a, b) => a - b).map((r) => u.get(r));
		units.push({
			landmark: false,
			cell: levels[0][0],
			levels
		});
	}
	scene.wallUnits = units;
	return units;
}
/** Metres to the walls of the buildings in cell `c`, or to the edge of any other cell. `c` is a loader or scene cell. */
function bootGap(c, x, z) {
	if (c.walls) return wallGap(c.z0 === void 0 ? {
		x: c.x,
		z0: c.z,
		half: c.half,
		walls: c.walls
	} : c, x, z);
	const b = c.wallBoxes ?? c.sc?.wallBoxes;
	if (!b) return square$2(c, x, z);
	let d = 1e400;
	for (let i = 0; i < b.length; i += 4) {
		const e = Math.hypot(Math.max(b[i] - x, 0, x - b[i + 2]), Math.max(b[i + 1] - z, 0, z - b[i + 3]));
		if (e < d) d = e;
		if (!d) break;
	}
	return d;
}
/** Whether the baked band of cell `c` can show from (x, z). The renderer measures that band from the center. */
function shows$1(c, x, z, lod) {
	const g = c.s?.g;
	if (!g?.length) return true;
	for (let o = 0; o < g.length; o += G$1) {
		if (!(g[o + 12] & SEEN$1)) continue;
		const d = Math.hypot(Math.max(g[o] - x, 0, x - g[o + 2]), Math.max(g[o + 1] - z, 0, z - g[o + 3])) * lod;
		if (Math.hypot(Math.max(Math.abs(x - g[o]), Math.abs(x - g[o + 2])), Math.max(Math.abs(z - g[o + 1]), Math.abs(z - g[o + 3]))) * lod >= g[o + 4] && (d < g[o + 5] || !(g[o + 5] > 0))) return true;
	}
	return false;
}
/**
* The cells of the finest level that shows from (x, z) of every building whose walls are within `close` metres.
* Returns Map(cell -> metres to the walls).
*/
function closeWalls(units, x, z, lod = 1, close = 50) {
	const out = /* @__PURE__ */ new Map();
	for (const u of units) {
		const d = Math.min(...u.levels[0].map((c) => bootGap(c, x, z)));
		if (d > close) continue;
		const l = u.levels.find((q) => q.some((c) => shows$1(c, x, z, lod)));
		if (!l) continue;
		for (const c of l) if (!(out.get(c) <= d)) out.set(c, d);
	}
	return out;
}
/** Priority of a close building cell. */
const closePrio = (d) => -20.599999999999998 + .4 * Math.min(d, 50) / 50;
/** Priority of nearby road, ahead of close buildings, or null. */
function streetPrio(c, x, z) {
	const L = c.L ?? c.sc?.L;
	if (!L || !(L.ground || /road|ground/.test(L.name ?? ""))) return null;
	const d = square$2(c, x, z);
	return d <= STREET$3 ? FIRST$7 + .2 * d / STREET$3 : null;
}
/** Opening cameras further off than this are not followed. */
const FURTHEST$2 = 160;
/** Share by which cross-fades widen a band, with some room. */
const FADE$1 = .1;
/** Floats per instance of the survey (boot-pick.js). */
const I$2 = 7;
/** Spans the neighbourhood's reads travel in. */
const SPANS$1 = {
	gap: 196608,
	most: 25e5,
	span: 3 << 20
};
const INF$2 = 1e9;
const farOf$2 = (v) => v > 0 && v < 1e8 ? v : INF$2;
const gap$4 = (cx, cz, half, x, z) => Math.hypot(Math.max(Math.abs(cx - x) - half, 0), Math.max(Math.abs(cz - z) - half, 0));
/** Order of a cell: its layer's rank in mqnear.js, then distance. Levels loaded ahead come last. */
const orderOf = (c, d, ahead, close = false) => close ? 20 + d : ahead ? 600 + Math.min(d, 400) : rankOf$1(c) * 100 + Math.min(1, d / 250) * 99;
const wall = (c, x, z) => bootGap(c.sc ?? c, x, z);
/** Where the camera may be: around (x, z) and on the way there from each of `eyes`. */
function sight$2(x, z, eyes = [], lod = 1, fade = 0) {
	const ways = [];
	for (const e of eyes) {
		const dx = e[0] - x, dz = e[2] - z, d = Math.hypot(dx, dz);
		if (d > 1 && d <= FURTHEST$2) ways.push([
			dx,
			dz,
			d * d
		]);
	}
	const k = lod > 0 ? lod : 1, w = Math.max(FADE$1, fade || 0);
	return (px, pz, out) => {
		const ox = px - x, oz = pz - z, d = Math.hypot(ox, oz);
		let lo = d, hi = d;
		for (const [dx, dz, n] of ways) {
			const t = Math.min(1, Math.max(0, (ox * dx + oz * dz) / n));
			lo = Math.min(lo, Math.hypot(ox - dx * t, oz - dz * t));
			hi = Math.max(hi, Math.hypot(ox - dx, oz - dz));
		}
		out[0] = Math.max(0, lo - 50) * k / (1 + w);
		out[1] = (hi + 50) * k / (1 - w);
		return d;
	};
}
/**
* Levels of each model that can show. `each(f)` calls f(model, x, z, near, far) for every instance. Every model
* met keeps the level nearest to showing. Returns Map(model -> Set of level indices).
*/
function showing(S, each, into = /* @__PURE__ */ new Map()) {
	const s = [0, 0];
	each((m, x, z, near, far) => {
		const L = m.levels;
		let ks = into.get(m);
		if (!ks) into.set(m, ks = /* @__PURE__ */ new Set());
		if (L.length < 2) {
			if (L.length) ks.add(0);
			return;
		}
		S(x, z, s);
		let best = 0, off = 1e400;
		for (let k = 0; k < L.length; k++) {
			const a = Math.max(near || 0, L[k].near || 0), b = Math.min(farOf$2(far), farOf$2(L[k].far));
			if (!(b > a)) continue;
			const o = s[1] < a ? a - s[1] : s[0] >= b ? s[0] - b + .001 : 0;
			if (!o) ks.add(k);
			if (o < off) {
				off = o;
				best = k;
			}
		}
		ks.add(best);
	});
	return into;
}
/** Calls f for each surveyed instance of scene cell `c`. */
function surveyed(scene, c, f) {
	const a = c.s?.i;
	if (a) {
		for (let i = 0; i < a.length; i += I$2) if (a[i] < c.nModel) {
			const m = scene.models[c.modelBase + a[i]];
			if (m) f(m, a[i + 1], a[i + 3], a[i + 5], a[i + 6]);
		}
	}
}
/** The cells mqnear.js completes around (x, z), in order: [{ c, order, whole }]. `whole` marks building levels. */
function around(cells, x, z, levels, due, close = null) {
	const set = /* @__PURE__ */ new Set(), d = (c) => wall(c, x, z), edge = (c) => gap$4(c.x, c.z0 ?? c.z, c.half, x, z);
	for (const c of cells) {
		if (edge(c) > 250) continue;
		set.add(c);
		const same = levels(c);
		if (same) {
			for (const o of same) if (edge(o) <= 290) set.add(o);
		}
	}
	if (close) for (const c of close.keys()) set.add(c);
	const out = [];
	for (const c of set) {
		const whole = !!levels(c), now = due(c, edge(c));
		if (close?.has(c)) {
			out.push({
				c,
				whole,
				order: orderOf(c, close.get(c), false, true)
			});
			continue;
		}
		if (now && close?.size && streetPrio(c.sc ?? c, x, z) !== null) {
			out.push({
				c,
				whole,
				order: edge(c) * .5
			});
			continue;
		}
		if (now || whole) out.push({
			c,
			whole,
			order: orderOf(c, d(c), !now)
		});
	}
	return out.sort((a, b) => a.order - b.order);
}
/**
* Planner side of the above, for nearPlan. H: { cells, models, texs, texOf, due }.
* K: { scene(), eyes(), view, partial, reads(list, o) }.
*/
function nearReads(H, K) {
	let S = null;
	const look = (x, z) => S = sight$2(x, z, K.eyes(), K.view.lod, K.view.fade);
	/** Levels of cell `c`'s models that can show, or null where unknown. */
	const levels = (c) => {
		const u = c.binst;
		if (u) {
			const f = new Float32Array(u.buffer, u.byteOffset, u.length);
			return showing(S, (g) => {
				for (let i = 0; i < u.length; i += 16) if (u[i + 12] < c.nModel) g(H.models[c.modelBase + u[i + 12]], f[i + 3], f[i + 11], f[i + 14], f[i + 15]);
			});
		}
		return c.sc?.s && !c.allModels ? showing(S, (g) => surveyed(K.scene(), c.sc, (m, ...a) => m.real && g(m.real, ...a))) : null;
	};
	return {
		look,
		levels,
		/** Fetches what the neighbourhood around (x, z) will read, behind reads ranked below `after`. */
		foresee(x, z, groups, after = 0, close = null) {
			look(x, z);
			const list = [], seen = /* @__PURE__ */ new Set();
			const add = (src, rank) => {
				if (!seen.has(src)) {
					seen.add(src);
					list.push({
						src,
						rank: rank + after
					});
				}
			};
			const tex = (g, r) => {
				const t = H.texs[g];
				if (t && t.state === 0) add(t.blow ?? t.bsame ?? t, r);
			};
			const mats = (o, m, r) => {
				if (m) for (const g of H.texOf(o, m, /* @__PURE__ */ new Set())) tex(g, r);
			};
			const [ex, ez] = H.eye(), moved = Math.hypot(ex - x, ez - z) > 1;
			for (const { c, whole, order } of around(H.cells, x, z, groups, (c, d) => moved ? d < c.reach + (K.view.margin ?? 16) : H.due(c), close)) {
				if (c.state > 2) continue;
				if (c.state === 0) {
					add(c, order);
					mats(c, c.sc?.s?.m, order);
				}
				for (const g of c.list) tex(g, order);
				for (const [m, ks] of levels(c) ?? []) {
					if (m.state !== 0 && !K.partial.has(m)) continue;
					m.levels.forEach((l, k) => {
						if ((whole || ks.has(k)) && !m.bgot?.has(k)) {
							add(l, order);
							mats(m, m.sc?.levels[k]?.s?.[8], order);
						}
					});
				}
			}
			if (list.length) K.reads(list, SPANS$1);
		}
	};
}
// near-land-after-read.js
/** Bytes of a read under way that a hurried read does not wait for. */
const LONG$1 = 786432;
const GAP$1 = 65536, BESIDE$2 = 2;
const mine = (w) => !w.dead && !!w.owner?.afterLand && w.owner.prio < -20.32 && w.owner.prio > -20.45;
const long = (s, w) => !s.buf && !s.after && (!s.begun || !s.hurried && s.hi - s.lo > Math.max(LONG$1, 3 * w.len));
/** K: { make(f, lo, hi, rank), start(s), join(s, w), spans, on() } */
function afterReads(K) {
	const waiting = [];
	let busy = [], timer = 0;
	const soon = () => {
		if (!timer) {
			timer = setTimeout(next, 10);
			timer.unref?.();
		}
	};
	function next() {
		timer = 0;
		busy = busy.filter((s) => !s.buf && !s.gone && s.begun);
		if (busy.length >= BESIDE$2) {
			soon();
			return;
		}
		const list = waiting.filter((w) => !w.dead).sort((a, b) => a.owner.prio - b.owner.prio);
		waiting.length = 0;
		if (!list.length) return;
		const head = list[0];
		let lo = head.off, hi = head.off + head.len;
		const take = [head], rest = [];
		for (const w of list.slice(1)) {
			const a = Math.min(lo, w.off), b = Math.max(hi, w.off + w.len);
			if (w.f === head.f && b - a <= LONG$1 && w.off - hi <= GAP$1 && lo - w.off - w.len <= GAP$1) {
				lo = a;
				hi = b;
				take.push(w);
			} else rest.push(w);
		}
		waiting.push(...rest);
		const s = K.make(head.f, lo, hi, 0);
		s.after = s.loose = true;
		s.wait = take;
		busy.push(s);
		K.start(s);
		if (rest.length) soon();
	}
	const leave = (s, w) => {
		const got = (K.spans.get(w.f) ?? []).find((o) => o !== s && (o.buf || o.after) && w.off >= o.lo && w.off + w.len <= o.hi);
		if (got) return got;
		waiting.push(w);
		soon();
		return null;
	};
	return {
		/** The span `w` goes to: `s`, another one, or null where it reads on its own. */
		leaves(s, w) {
			if (!mine(w) || !long(s, w) || !K.on()) return s;
			return leave(s, w);
		},
		/** Takes hurried reads out of long reads. */
		escape() {
			if (!K.on()) return;
			for (const l of K.spans.values()) for (const s of l.slice()) {
				if (s.buf || s.after || !s.wait.some((w) => mine(w) && long(s, w))) continue;
				s.wait = s.wait.filter((w) => {
					if (!mine(w) || !long(s, w)) return true;
					const o = leave(s, w);
					if (o) K.join(o, w);
					return false;
				});
			}
		}
	};
}
// roam-landmarks.js
const IDLE$13 = 0, LOADING$14 = 1, LIVE$15 = 2, FAILED$7 = 3;
/** Bands of priority: behind the landing order of mqlod-land.js and ahead of every read of the governor (-20.02). */
const ROAD = -20.9, COARSE = -20.8, MID$2 = -20.3, OVERDUE = -20.95, LANDED = -21;
const LANDMARK = /hero|landmark/, LEVELS = [
	"near",
	"mid",
	"far"
];
/** Metres of nearby road. */
const STREET$2 = 100;
/** Seconds of waiting that outweigh the whole spread of distances. */
const AGE = 3;
/** Seconds a landmark waits before it goes ahead of nearby road as well. */
const LONG = 8, 
/** Mid levels hurried at once, their bytes, seconds looked ahead, metres at most, and seconds between grants. */
MID_BYTES = 25e5;
const LOOK$4 = 12, FURTHEST$1 = 350, GAP = .4;
/** Bytes a second of the link that mid levels may take, and the share of its reach a mid level may lie aside. */
const MID_RATE = 3e5, ASIDE = .6;
/** Bytes between two landmark reads that travel together, bytes of one such read, and bytes not worth cutting off. */
const BRIDGE = 65536, SHORT = 786432, CRUMB = 32768;
const gap$3 = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0));
const on = (c) => c.state === LOADING$14 || c.state === LIVE$15;
const hurried = (w) => !w.dead && w.owner?.prio > LANDED && w.owner.prio < -20.05 && (w.owner.prio > -20.84 || w.owner.prio < -20.93);
/**
* The part of span `s` that hurried landmarks need, around the most urgent of them, and what is left on either
* side. Null when the span is small enough or carries a landing or nearby road.
* `planned`: [{ off, len }] the span was planned for.
*/
function landmarkCut(s, planned = []) {
	let best = null;
	for (const w of s.wait) {
		if (w.dead) continue;
		if (w.owner?.prio < -20.05 && !hurried(w)) return null;
		if (hurried(w) && (!best || w.owner.prio < best.owner.prio)) best = w;
	}
	if (!best) return null;
	const ours = s.wait.filter(hurried).sort((a, b) => a.off - b.off);
	let lo = best.off, hi = best.off + best.len;
	for (let grew = true; grew;) {
		grew = false;
		for (const w of ours) {
			const a = Math.min(lo, w.off), b = Math.max(hi, w.off + w.len);
			const bridge = w.owner.prio === best.owner.prio ? 2 * BRIDGE : BRIDGE;
			if (a === lo && b === hi || w.off - hi > bridge || lo - w.off - w.len > bridge || b - a > SHORT) continue;
			lo = a;
			hi = b;
			grew = true;
		}
	}
	const all = planned.concat(s.wait.filter((w) => !w.dead));
	for (let grew = true; grew;) {
		grew = false;
		for (const w of all) {
			if (w.off >= hi || w.off + w.len <= lo) continue;
			const a = Math.min(lo, w.off), b = Math.max(hi, w.off + w.len);
			if (a !== lo || b !== hi) {
				lo = a;
				hi = b;
				grew = true;
			}
		}
	}
	if (s.hi - s.lo - (hi - lo) <= CRUMB) return null;
	const part = (a, b) => {
		const list = all.filter((w) => w.off >= a && w.off + w.len <= b);
		if (!list.length) return null;
		return {
			lo: Math.min(...list.map((w) => w.off)),
			hi: Math.max(...list.map((w) => w.off + w.len)),
			wait: s.wait.filter((w) => !w.dead && w.off >= a && w.off + w.len <= b)
		};
	};
	return {
		cut: part(lo, hi),
		rest: [part(s.lo, lo), part(hi, s.hi)].filter(Boolean)
	};
}
/** The levels of every landmark, coarsest first, and which cells are road. */
function landmarkLevels(layers, cells, I = coverOf()) {
	const by = /* @__PURE__ */ new Map(), road = new Uint8Array(cells.length);
	const add = (key, c, rank) => {
		let b = by.get(key);
		if (!b) by.set(key, b = /* @__PURE__ */ new Map());
		if (!b.has(rank)) b.set(rank, []);
		b.get(rank).push(c);
	};
	let i = 0;
	for (const L of layers) {
		const hero = LANDMARK.test(L.name ?? ""), ground = !!L.ground || /road|ground/.test(L.name ?? "");
		for (const e of L.cells ?? []) {
			if (!(e.len > 0)) continue;
			const c = cells[i++], k = I?.cells[c.id];
			if (I ? k.layer.ground && !k.side && !k.part : ground) road[c.id] = 1;
			if (!hero) continue;
			if (I) {
				if (k.part || k.side) continue;
				const roots = I.root(c.id);
				add(Math.min(...roots), c, roots.includes(c.id) ? 1e3 : k.rank);
			} else {
				const m = /^(.+)\.(\d+)$/.exec(e.id ?? ""), rank = LEVELS.indexOf(e.tier === "full" ? "near" : e.tier);
				if (m && rank >= 0) add(`${L.name}|${m[1]}`, c, +m[2]);
			}
		}
	}
	return {
		list: [...by.values()].map((b) => ({
			levels: [...b.keys()].sort((p, q) => q - p).map((k) => b.get(k)),
			since: -1,
			midSince: -1
		})),
		road
	};
}
const landmarks = (govern, clock = () => performance.now() / 1e3) => (H, B, cfg, opening) => {
	const layers = cfg.homehop?.layers;
	if (H.mqkeep || !layers) return govern(H, B, cfg, opening);
	const { cells, texs } = H, I = coverOf(), { list, road } = landmarkLevels(layers, cells, I);
	const of = /* @__PURE__ */ new Map();
	for (const b of list) for (const l of b.levels) for (const c of l) of.set(c, b);
	const roads = cells.filter((c) => road[c.id]);
	const st = {
		owed: 0,
		kept: 0,
		fell: 0,
		mids: 0,
		forced: 0,
		ms: 0,
		most: 0
	};
	const prio = /* @__PURE__ */ new Map(), granted = /* @__PURE__ */ new Set(), extra = /* @__PURE__ */ new Set(), brought = /* @__PURE__ */ new Set();
	let x = 0, z = 0, played = false, live = false, placed = false, grantedAt = -1e9, timer = 0, credit = MID_BYTES, paid = 0, planned = 0, due = false;
	const [x0, z0, x1, z1] = B.box ?? [
		-1e9,
		-1e9,
		1e9,
		1e9
	];
	const ready = (c) => c.state === LIVE$15 && (!I || coverReady(c.id));
	const failed = (c) => {
		if (c.state === FAILED$7) return true;
		if (c.retrying && !ready(c)) return true;
		return c.state === LIVE$15 && !ready(c) && c.list.some((t) => texs[t].state === FAILED$7);
	};
	const whole = (l) => l.every(ready);
	const bare = (b) => !b.levels.some(whole);
	const rootOf = (b) => b.levels.find((l) => !l.some(failed)) ?? b.levels.find((l) => l.some((c) => c.retrying) && !l.some((c) => c.state === FAILED$7)) ?? null;
	const inReach = (b, ex, ez) => b.levels[0].some((c) => gap$3(c, ex, ez) < c.reach);
	/** Whether the coarsest level left can be drawn from here. */
	const shows = (b, l, ex, ez) => l === b.levels[0] || I ? inReach(b, ex, ez) : l.some((c) => gap$3(c, ex, ez) < c.reach);
	const only = (c, ex, ez) => {
		const b = of.get(c);
		if (!live || !b || !on(c) || failed(c)) return false;
		const l = rootOf(b);
		return !!l?.includes(c) && shows(b, l, ex, ez) && !b.levels.some((o) => o !== l && whole(o));
	};
	const keeps = (c) => {
		if (!only(c, x, z)) return false;
		st.kept++;
		return true;
	};
	const lift = (c) => {
		const p = prio.get(c);
		if (p === void 0) return;
		const q = Math.min(p, opening()?.prio?.(c) ?? p);
		if (q < c.prio) c.prio = q;
	};
	const views = /* @__PURE__ */ new WeakMap(), NONE = {};
	function view() {
		const O = opening() ?? NONE;
		if (!live) return opening();
		let v = views.get(O);
		if (!v) {
			v = Object.create(O);
			v.prio = (c) => O.prio?.(c) ?? prio.get(c) ?? null;
			v.wants = (c) => extra.has(c) || !!O.wants?.(c);
			v.keeps = (c) => only(c, x, z) || extra.has(c) || !!O.keeps?.(c);
			views.set(O, v);
		}
		return v;
	}
	/** Plans again where the eye stands still. A driving car has the governor plan often enough. */
	const again = (now) => {
		due ||= !!now;
		if (timer || !cfg.homehop.plan) return;
		timer = setTimeout(() => {
			timer = 0;
			if (due || clock() - planned > .35) cfg.homehop.plan();
		}, 400);
		timer.unref?.();
	};
	const G = govern({
		...H,
		start(c) {
			lift(c);
			H.start(c);
			if (prio.has(c)) {
				lift(c);
				H.hurry(c);
			}
		},
		hurry(c) {
			lift(c);
			H.hurry(c);
		},
		stop(c) {
			return keeps(c) || live && extra.has(c) ? false : H.stop(c);
		}
	}, B, cfg, view);
	G.stats.landmarks = st;
	G.landmarkKeeps = (c, ex, ez) => {
		if (!only(c, ex, ez)) return false;
		st.kept++;
		return true;
	};
	G.landmarkWants = (c) => {
		const b = of.get(c);
		if (!live || !b || !inReach(b, x, z)) return false;
		return extra.has(c) || b.levels[0].includes(c) || bare(b) && b.levels.find((l) => !l.some(failed))?.includes(c) === true;
	};
	const { plan, keep, ready: landed, gone } = G;
	G.keep = (c) => keep(c) || keeps(c);
	G.ready = (c) => {
		landed(c);
		if (prio.has(c) && of.has(c)) again(true);
	};
	G.gone = (c) => {
		gone(c);
		if (of.has(c)) again(true);
	};
	function choose(vx, vz, o) {
		const now = clock(), owed = [], mids = [], O = opening();
		planned = now;
		due = false;
		prio.clear();
		extra.clear();
		credit = Math.min(MID_BYTES, credit + Math.max(0, now - paid) * MID_RATE);
		paid = now;
		const speed = Math.min(Math.hypot(vx, vz), B.speed ?? 35), moving = !o.hold && speed > 3 && o.lead > 0;
		const ux = moving ? vx / speed : 0, uz = moving ? vz / speed : 0, far = Math.min(Math.max(speed, 15) * LOOK$4, FURTHEST$1);
		for (const b of list) {
			const l = rootOf(b);
			if (!l || !shows(b, l, x, z)) {
				b.since = b.midSince = -1;
				granted.delete(b);
				brought.delete(b);
				continue;
			}
			if (bare(b)) {
				if (b.since < 0) b.since = now;
				const age = now - b.since, d = gap$3(l[0], x, z) / Math.max(1, b.levels[0][0].reach);
				owed.push({
					b,
					l,
					age,
					score: d - age / AGE
				});
				continue;
			}
			b.since = -1;
			const k = b.levels.indexOf(l), mid = b.levels[k + 1];
			if (!mid || k + 1 === b.levels.length - 1 || mid.some((c) => failed(c) && (!c.retrying || c.state === FAILED$7))) {
				b.midSince = -1;
				granted.delete(b);
				brought.delete(b);
				continue;
			}
			const c = mid[0], along = (c.x - x) * ux + (c.z0 - z) * uz, side = Math.abs((c.x - x) * uz - (c.z0 - z) * ux);
			const reach = c.reach + cfg.margin, a = Math.min(along, far);
			const ahead = moving && along >= -c.half && gap$3(c, Math.min(x1, Math.max(x0, x + ux * a)), Math.min(z1, Math.max(z0, z + uz * a))) < reach;
			if (b.levels.slice(k + 1).some(whole)) {
				if (granted.has(b)) brought.add(b);
				if (brought.has(b) && (ahead || !moving) && gap$3(c, x, z) >= reach) for (const o of mid) extra.add(o);
				else brought.delete(b);
				b.midSince = -1;
				granted.delete(b);
				continue;
			}
			if (!moving && granted.has(b)) {
				mids.push({
					b,
					mid,
					score: -1e3
				});
				continue;
			}
			if (!ahead || side > reach * ASIDE) {
				b.midSince = -1;
				granted.delete(b);
				continue;
			}
			if (b.midSince < 0) b.midSince = now;
			const age = now - b.midSince, pace = Math.max(speed, 15), enter = Math.max(0, along - Math.sqrt(Math.max(0, reach * reach - side * side))) / pace;
			mids.push({
				b,
				mid,
				score: along / pace + side / 15 + enter - 2 * age
			});
		}
		owed.sort((p, q) => p.score - q.score);
		owed.forEach(({ b, l, age }, i) => {
			const p = !i && age > LONG ? OVERDUE : COARSE + .4 * i / owed.length;
			for (const c of l) if (c.state !== LIVE$15) {
				prio.set(c, p);
				extra.add(c);
			}
		});
		st.owed = owed.length;
		st.fell = owed.filter(({ b, l }) => l !== b.levels[0]).length;
		if (owed.length || mids.length) for (const c of roads) {
			if (c.state === LIVE$15 || c.state === FAILED$7) continue;
			const d = Math.min(gap$3(c, x, z), gap$3(c, x + ux * speed * 2, z + uz * speed * 2));
			if (d < STREET$2) prio.set(c, ROAD + .05 * d / STREET$2);
		}
		mids.sort((p, q) => granted.has(q.b) - granted.has(p.b) || p.score - q.score);
		let n = 0, bytes = 0;
		for (const { b, mid } of mids) {
			if (n >= 2) break;
			const w = mid.reduce((s, c) => s + (c.weight ?? c.len ?? 0), 0);
			if (!granted.has(b)) {
				if (mid.some((c) => O?.holds?.(c)) || n && bytes + w > 25e5 || credit < Math.min(w, 25e5) || now - grantedAt < GAP) continue;
				granted.add(b);
				grantedAt = now;
				credit -= w;
				st.mids++;
			}
			for (const c of mid) if (c.state !== LIVE$15) {
				prio.set(c, MID$2 + .1 * n);
				extra.add(c);
			}
			n++;
			bytes += w;
		}
		if (owed.length || mids.length) again();
	}
	G.plan = (px, py, pz, vx, vz, t, o) => {
		const O = opening();
		if (!O?.holding && (O?.active || !H.booting())) played = true;
		live = played && !O?.holding;
		if (!(o.hold && !o.jump && placed)) {
			x = px;
			z = pz;
		}
		placed = true;
		if (!live) return plan(px, py, pz, vx, vz, t, o);
		if (o.jump) {
			granted.clear();
			brought.clear();
			for (const b of list) b.midSince = -1;
		}
		const t0 = performance.now();
		choose(vx, vz, o);
		let spent = performance.now() - t0;
		const r = plan(px, py, pz, vx, vz, t, o);
		const t1 = performance.now();
		for (const [c, p] of prio) {
			if (c.state === IDLE$13 && extra.has(c) && !O?.holds?.(c)) {
				c.d = gap$3(c, x, z);
				c.prio = O?.prio?.(c) ?? p;
				c.est = c.g.slice();
				H.start(c);
				st.forced++;
			}
			if (c.state === LOADING$14) {
				lift(c);
				H.hurry(c);
			}
		}
		spent += performance.now() - t1;
		st.ms = +(st.ms + spent).toFixed(2);
		st.most = Math.max(st.most, +spent.toFixed(2));
		return r;
	};
	return G;
};
// boot-read.js
/** Requests in the last minute between which this reader trades bytes and waiting for fewer requests. */
const K = 1024, CALM$3 = 100;
const CACHE = 64 << 20, STORE = 24 << 20, AHEAD$3 = 96 << 20, EARLY = 128 << 20;
/** Over a laid-out scenery part of the cache holds single ranges saved from dropped spans, so that small ones
* and those fetched ahead outlive the bytes around them. */
const SAVED = 32 << 20, SPANS = 40 << 20;
const FILL$1 = {
	gap: 1024 * K,
	most: 28e6,
	span: 3 << 20
};
const FILL_LAID = {
	gap: 1536 * K,
	most: 24e6,
	span: 3 << 20
};
/** After a jump to another place. */
const JUMP = {
	gap: 1536 * K,
	most: 14e6,
	span: 12 << 20
};
const PHASES = {
	hold: {
		wait: 40,
		gap: 128 * K,
		wide: 256 * K,
		span: 4 << 20,
		reads: 6
	},
	fill: {
		wait: 150,
		gap: 256 * K,
		wide: 512 * K,
		span: 3 << 20,
		reads: 5
	},
	play: {
		wait: 30,
		slow: 1e3,
		gap: 96 * K,
		wide: 256 * K,
		span: 3 << 20,
		reads: 6
	}
};
/** In play over a laid-out scenery. Reads with seconds to spare gather longer, since each batch looks ahead. */
const ROAM = {
	wait: 60,
	slow: 2500,
	gap: 384 * K,
	wide: 768 * K,
	most: 1e6,
	reach: 1 << 20,
	span: 6 << 20,
	reads: 6
};
const order = (p, q) => p.f < q.f ? -1 : p.f > q.f ? 1 : p.off - q.off;
/**
* Groups ranges into spans. `list`: [{ f, off, len, rank }]. The narrowest gaps are bridged first, each up to
* `gap` and all together up to `most` bytes.
* `later`: ranges that will be read after these. Their bytes inside a gap cost only `1 - credit` of their size,
* and at most `early` of them are taken ahead of time.
* Entries marked `maybe` join a span beside real reads but never make one of their own.
*/
function spansOf(list, { gap, most = 1e400, least = 16 * K, span = 6 << 20, later = null, credit = .8, early = 1e400, reach = gap }) {
	const a = list.slice().sort(order);
	if (later || a.some((e) => e.maybe)) return spansAhead(a, {
		gap,
		most,
		least,
		span,
		later: later ?? [],
		credit,
		early,
		reach
	});
	let cut = gap;
	if (most < 1e400) {
		const gaps = [];
		let hi = 0;
		for (let i = 0; i < a.length; i++) if (i && a[i].f === a[i - 1].f) {
			const g = a[i].off - hi;
			if (g > least && g <= gap) gaps.push(g);
			hi = Math.max(hi, a[i].off + a[i].len);
		} else hi = a[i].off + a[i].len;
		gaps.sort((p, q) => p - q);
		cut = least;
		let spent = 0;
		for (const g of gaps) {
			if ((spent += g) > most) break;
			cut = g;
		}
	}
	const out = [];
	let s = null;
	for (const e of a) {
		if (!s || s.f !== e.f || e.off - s.hi > cut || e.off + e.len - s.lo > span && e.off >= s.hi) out.push(s = {
			f: e.f,
			lo: e.off,
			hi: e.off + e.len,
			rank: e.rank ?? 0,
			list: []
		});
		s.hi = Math.max(s.hi, e.off + e.len);
		s.rank = Math.min(s.rank, e.rank ?? 0);
		s.list.push(e);
	}
	return out;
}
function spansAhead(a, { gap, most, least, span, later, credit, early, reach }) {
	const L = later.slice().sort(order);
	let li = 0;
	/** Bytes of later ranges inside [lo, hi). Called in ascending order. */
	const inside = (f, lo, hi) => {
		while (li < L.length && (L[li].f < f || L[li].f === f && L[li].off < lo)) li++;
		let n = 0, end = lo;
		for (; li < L.length && L[li].f === f && L[li].off < hi; li++) {
			const e = L[li], to = Math.min(hi, e.off + e.len);
			if (to > end) {
				n += to - Math.max(end, e.off);
				end = to;
			}
		}
		return n;
	};
	const segs = [];
	let s = null;
	for (const e of a) {
		if (s && s.f === e.f && e.off <= s.hi) {
			s.hi = Math.max(s.hi, e.off + e.len);
			s.list.push(e);
			if (!e.maybe) s.real = true;
			continue;
		}
		const n = {
			f: e.f,
			lo: e.off,
			hi: e.off + e.len,
			list: [e],
			real: !e.maybe,
			cost: 1e400,
			free: 0,
			join: false
		};
		if (s && s.f === e.f) {
			const g = e.off - s.hi;
			n.free = L.length && g <= reach ? inside(e.f, s.hi, e.off) : 0;
			n.cost = g - n.free * credit;
		}
		segs.push(s = n);
	}
	let spent = 0, ahead = 0;
	for (const n of segs.filter((q) => q.cost <= gap).sort((p, q) => p.cost - q.cost)) {
		if (n.cost > least && spent + n.cost > most) continue;
		if (n.free && ahead + n.free > early && n.cost + n.free * credit > least) continue;
		spent += n.cost;
		ahead += n.free;
		n.join = true;
	}
	const out = [];
	for (let i = 0; i < segs.length;) {
		let j = i + 1;
		while (j < segs.length && segs[j].join) j++;
		let first = i, last = j - 1;
		while (first <= last && !segs[first].real) first++;
		while (last >= first && !segs[last].real) last--;
		if (first <= last) {
			const lo = segs[first].lo, hi = segs[last].hi;
			while (first > i && lo - segs[first - 1].lo <= reach) first--;
			while (last < j - 1 && segs[last + 1].hi - hi <= reach) last++;
			let g = null;
			for (let k = first; k <= last; k++) {
				const q = segs[k];
				if (!g || q.hi - g.lo > span) out.push(g = {
					f: q.f,
					lo: q.lo,
					hi: q.hi,
					rank: 1e400,
					list: [],
					real: false
				});
				g.hi = q.hi;
				if (q.real) g.real = true;
				for (const e of q.list) {
					g.list.push(e);
					if (!e.maybe) g.rank = Math.min(g.rank, e.rank ?? 0);
				}
			}
		}
		i = j;
	}
	return out.filter((g) => g.real);
}
async function fetchSpan(url, lo, hi, count) {
	for (let i = 0;; i++) {
		let pause = 200 * (i + 1);
		try {
			count?.();
			const r = await fetch(url, { headers: { range: `bytes=${lo}-${hi - 1}` } });
			if (r.status === 429) pause = Math.min(1e4, Math.max(1e3, (+r.headers.get("retry-after") || 0) * 1e3) * (i + 1));
			if (!r.ok) {
				const e = /* @__PURE__ */ new Error(`${url}: ${r.status}`);
				e.final = r.status < 500 && r.status !== 429;
				e.busy = r.status === 429;
				throw e;
			}
			const b = await r.arrayBuffer();
			if (r.status === 200) return b.slice(lo, hi);
			if (b.byteLength !== hi - lo) throw new Error(`${url}: short read`);
			return b;
		} catch (e) {
			if (e.final || i >= (e.busy ? 4 : 2)) throw e;
			await new Promise((ok) => setTimeout(ok, pause));
		}
	}
}
/** H: { files, S }. */
function reader$1(H, base) {
	const origin = new URL(base).origin + "/";
	const own = (src) => src.len > 0 && !!H.files[src.f]?.startsWith(origin);
	const spans = /* @__PURE__ */ new Map();
	const pools = [{
		set: /* @__PURE__ */ new Set(),
		n: 0,
		most: CACHE
	}, {
		set: /* @__PURE__ */ new Set(),
		n: 0,
		most: STORE
	}];
	let store = -1, unread = 0, reading = 0, phase = "hold", P = PHASES.hold;
	let queue = [], loose = [], timer = 0, due = 1e400, deferred = null, near = null, busy = () => false;
	const sent = [];
	let tight = false, beside = 0;
	let more = null, linkFrom = 0, linkBytes = 0, roam = false, likely = null, landing = 0;
	const guessed = /* @__PURE__ */ new Set();
	const kept = /* @__PURE__ */ new Map(), saved = /* @__PURE__ */ new Set(), small = /* @__PURE__ */ new Set();
	let savedBytes = 0, worth = null;
	const key = (f, off) => f * 4294967296 + off;
	const piece = (f, off, len) => {
		const p = kept.get(key(f, off));
		return p && p.b.byteLength === len ? p : null;
	};
	const has = (f, off, len) => !!piece(f, off, len) || !!find(f, off, len);
	const tier = (p) => p.stay ? small : saved;
	function unsave(p) {
		kept.delete(p.k);
		tier(p).delete(p);
		savedBytes -= p.b.byteLength;
	}
	function save(s) {
		for (const [off, len, stay] of worth(s.f, s.lo, s.hi, s.read)) {
			const k = key(s.f, off);
			if (kept.has(k)) continue;
			const p = {
				k,
				b: s.buf.slice(off - s.lo, off - s.lo + len),
				stay
			};
			kept.set(k, p);
			tier(p).add(p);
			savedBytes += len;
			if (!s.read?.has(off)) s.used += Math.min(len, s.buf.byteLength - s.used);
		}
		for (const set of [saved, small]) for (const p of set) {
			if (savedBytes <= SAVED) break;
			unsave(p);
		}
	}
	const of = (f) => spans.get(f) ?? spans.set(f, []).get(f);
	const find = (f, off, len) => {
		for (const s of spans.get(f) ?? []) if (off >= s.lo && off + len <= s.hi && !(tight && s.slow && !s.buf)) return s;
		return null;
	};
	const make = (f, lo, hi, rank) => {
		const s = {
			f,
			lo,
			hi,
			rank,
			buf: null,
			wait: [],
			begun: false,
			used: 0,
			owed: 0
		};
		of(f).push(s);
		return s;
	};
	const pool = (s) => pools[(typeof store === "function" ? store(s.f) : s.f === store) ? 1 : 0];
	function drop(s) {
		const l = of(s.f), i = l.indexOf(s);
		if (i >= 0) l.splice(i, 1);
		s.gone = true;
		const p = pool(s);
		if (p.set.delete(s)) {
			if (worth && p.most) save(s);
			p.n -= s.buf.byteLength;
			unread -= s.owed;
			H.S.waste += Math.max(0, s.buf.byteLength - s.used);
			s.buf = null;
		}
	}
	function give(s, w) {
		if (w.dead) return;
		if (worth) (s.read ??= /* @__PURE__ */ new Set()).add(w.off);
		s.used += Math.min(w.len, s.buf.byteLength - s.used);
		const o = Math.min(w.len, s.owed);
		s.owed -= o;
		unread -= o;
		w.done(s.buf.slice(w.off - s.lo, w.off - s.lo + w.len));
	}
	function land(s, b) {
		const p = pool(s);
		if (phase === "play" && !s.jump) s.owed = 0;
		s.buf = b;
		p.set.add(s);
		p.n += b.byteLength;
		unread += s.owed;
		const w = s.wait;
		s.wait = [];
		for (const x of w) give(s, x);
		trim();
	}
	function trim() {
		for (const p of pools) {
			const most = phase === "play" && !(roam && performance.now() < landing) ? worth && p.most ? SPANS : p.most : Math.max(p.most, EARLY);
			if (p.n <= most) continue;
			for (const o of p.set) {
				if (p.n <= most) break;
				if (o.owed <= 0 && o.used >= o.buf.byteLength * .8) drop(o);
			}
			for (const o of p.set) {
				if (p.n <= most) break;
				if (o.owed <= 0 || phase === "play" && !o.jump) drop(o);
			}
		}
	}
	function pressure() {
		const now = performance.now();
		while (sent.length && now - sent[0] > 6e4) sent.shift();
		return Math.min(1, Math.max(0, (sent.length - CALM$3) / 200));
	}
	const mix = (a, b) => a + (b - a) * pressure();
	let routing = false;
	/** Sends the landmark reads of `s` alone and queues the rest of it again. */
	function cutOut(s) {
		if (phase === "hold" || tight || s.jump || !H.landmarkCut?.()) return s;
		const r = landmarkCut(s, s.planned);
		if (!r) return s;
		const owed = s.owed, whole = s.hi - s.lo;
		for (const q of r.rest) {
			const o = make(s.f, q.lo, q.hi, s.rank);
			o.loose = s.loose;
			o.wait = q.wait;
			o.owed = owed * (q.hi - q.lo) / whole;
			o.planned = s.planned?.filter((w) => w.off >= q.lo && w.off + w.len <= q.hi);
			if (o.loose && !o.wait.length) drop(o);
			else queue.push(o);
		}
		s.lo = r.cut.lo;
		s.hi = r.cut.hi;
		s.wait = r.cut.wait;
		s.owed = owed * (s.hi - s.lo) / whole;
		return s;
	}
	function start(s) {
		s.begun = true;
		if (!reading++) {
			linkFrom = performance.now();
			linkBytes = 0;
		}
		fetchSpan(H.files[s.f], s.lo, s.hi, () => {
			H.S.requests++;
			sent.push(performance.now());
		}).then((b) => {
			H.S.fetched += b.byteLength;
			linkBytes += b.byteLength;
			const took = (performance.now() - linkFrom) / 1e3;
			if (linkBytes > 1e6 && took > .05) {
				H.S.rate += (Math.min(phase === "play" ? 12e6 : 2e8, Math.max(1e6, linkBytes / took)) - H.S.rate) * .3;
				linkFrom = performance.now();
				linkBytes = 0;
			}
			land(s, b);
		}, (e) => {
			const w = s.wait;
			s.wait = [];
			drop(s);
			for (const x of w) if (!x.dead) x.done(null, e.message);
		}).finally(() => {
			reading--;
			pump();
		});
	}
	const after = afterReads({
		make,
		start: (s) => start(s),
		join: (s, w) => join(s, w),
		spans,
		on: () => phase !== "hold" && !tight
	});
	const joinWhole = join;
	join = (s, w) => {
		if (w.owner?.afterLand && !s.buf) {
			const o = after.leaves(s, w);
			if (!o) return;
			if (o !== s) return join(o, w);
		}
		joinWhole(s, w);
	};
	function pump() {
		after.escape();
		while (reading < P.reads + beside && queue.length) {
			let best = -1, top = 1e400;
			for (let i = 0; i < queue.length; i++) {
				const s = queue[i];
				s.wait = s.wait.filter((w) => !w.dead);
				if (s.jump && performance.now() > landing && !s.wait.some((w) => !w.owner?.ride)) {
					drop(s);
					queue.splice(i--, 1);
					for (const w of s.wait) w.done(null);
					continue;
				}
				if (tight && !s.jump && !s.wait.some((w) => !w.owner?.ride && (w.owner?.prio ?? 0) < -21)) continue;
				if (!s.wait.length && (unread > AHEAD$3 && !(s.jump && unread < EARLY) || s.loose)) {
					if (s.loose) {
						drop(s);
						queue.splice(i--, 1);
					}
					continue;
				}
				let r = s.rank;
				for (const w of s.wait) r = Math.min(r, -1e6 + (w.owner?.prio ?? 0));
				if (r < top) {
					top = r;
					best = i;
				}
			}
			if (best < 0) return;
			if (phase === "play" && top > -1e6 + 2.5 && !queue[best].jump && busy()) {
				setTimeout(pump, 100);
				return;
			}
			start(queue.splice(best, 1)[0]);
		}
	}
	function later(ms) {
		const at = performance.now() + ms;
		if (at < due) {
			clearTimeout(timer);
			due = at;
			timer = setTimeout(send, ms);
		}
	}
	/** Seconds of slack. The governor sends every raise as urgent; one that is not late yet can wait a moment. */
	const slack = (w) => roam && phase === "play" && w.owner?.type === "tex" && w.owner.state === 2 && w.owner.mp && !w.owner.mp.late ? 3.3 : w.owner?.prio ?? 0;
	function gather(w) {
		loose.push(w);
		const p = slack(w);
		later(P.slow && p > 2.5 ? roam ? Math.min(P.slow, Math.max(400, (p - 2.5) * 1e3)) : P.slow : P.wait);
	}
	const startWhole = start;
	start = (s) => startWhole(cutOut(s));
	function send() {
		timer = 0;
		due = 1e400;
		const list = [];
		for (const w of loose) {
			if (w.dead) continue;
			const s = find(w.f, w.off, w.len);
			if (s) join(s, w);
			else if (piece(w.f, w.off, w.len)) route(w);
			else list.push(w);
		}
		loose = [];
		const have = new Set(list.map((w) => `${w.f}:${w.off}`));
		if (more && list.length && phase !== "hold" && !tight) for (const { src, owner } of more()) {
			const k = `${src.f}:${src.off}`;
			if (have.has(k) || guessed.has(k) || !own(src) || has(src.f, src.off, src.len)) continue;
			have.add(k);
			if (!roam) guessed.add(k);
			list.push({
				f: src.f,
				off: src.off,
				len: src.len,
				owner,
				done() {},
				dead: false,
				guess: true,
				maybe: roam && phase === "play"
			});
		}
		if (likely && list.length && phase === "play" && !tight) for (const src of likely()) {
			const k = `${src.f}:${src.off}`;
			if (have.has(k) || !own(src) || has(src.f, src.off, src.len)) continue;
			have.add(k);
			list.push({
				f: src.f,
				off: src.off,
				len: src.len,
				done() {},
				dead: false,
				guess: true,
				maybe: true
			});
		}
		const gap = tight ? 256 * K : mix(P.gap, P.wide);
		for (const g of spansOf(list, {
			gap,
			span: tight ? 2 << 20 : P.span,
			...P.most && !tight && {
				most: (P.most + list.reduce((n, w) => n + (w.maybe ? 0 : w.len), 0) * .1) * (1 + pressure()),
				reach: P.reach
			}
		})) {
			let lo = g.lo, hi = g.hi;
			if (near && phase === "play" && !tight) [lo, hi] = near(g.f, lo, hi, pressure(), (off, len) => !!find(g.f, off, len));
			const s = make(g.f, lo, hi, 0);
			s.loose = true;
			s.wait = g.list.filter((w) => !w.guess);
			if (!s.wait.length) s.loose = false;
			queue.push(s);
		}
		pump();
	}
	function join(s, w) {
		if (s.buf) {
			const p = pool(s);
			p.set.delete(s);
			p.set.add(s);
			queueMicrotask(() => {
				if (s.buf) give(s, w);
				else if (!w.dead) gather(w);
			});
		} else {
			s.wait.push(w);
			if (!s.begun && !routing) pump();
		}
	}
	return {
		phase(p) {
			phase = p;
			P = p === "play" && roam ? ROAM : PHASES[p];
			if (p === "off") {
				P = PHASES.play;
				phase = "play";
				for (const q of pools) q.most = 0;
				p = "play";
			}
			if (p === "play") {
				queue = queue.filter((s) => s.wait.length || (drop(s), false));
				for (const q of pools) for (const s of q.set) s.owed = 0;
				unread = 0;
				trim();
			}
			pump();
		},
		/** While on, reads bridge short gaps only and those nobody waits for hold back. */
		tight(on) {
			if (tight && !on) {
				tight = false;
				pump();
			}
			tight = on;
			if (!on) beside = 0;
		},
		/** Sends reads held back for a landing that have become urgent since. */
		wake() {
			if (tight && queue.length) pump();
		},
		/** Lets go of long spans not begun, so that a landing reads only what it needs. */
		narrow() {
			const moved = [];
			for (const s of queue) if (s.fresh && performance.now() - s.fresh > 5e3) s.fresh = 0;
			beside = Math.min(reading, 3);
			queue = queue.filter((s) => {
				if (s.begun || s.loose || s.jump && (s.fresh || s.wait.some((w) => !w.dead && (w.owner?.prio ?? 0) < -21))) return true;
				drop(s);
				for (const w of s.wait) if (!w.dead) moved.push(w);
				return false;
			});
			for (const l of spans.values()) for (const s of l.slice()) {
				if (!s.begun || s.buf || s.jump || s.hi - s.lo < 1e6) continue;
				s.slow = true;
				s.wait = s.wait.filter((w) => w.dead || (w.owner?.prio ?? 0) >= -21 || (moved.push(w), false));
			}
			for (const w of moved) gather(w);
			pump();
		},
		/** Sends waiting reads now if one of them has become urgent. */
		hurry() {
			if (timer && due - performance.now() > P.wait && loose.some((w) => !w.dead && slack(w) <= 2.5)) later(0);
		},
		/** f() lists ranges likely to be read in the next seconds. Turns on the wider gathering of a laid-out scenery.
		*  keep(f, lo, hi, read) lists [off, len, stay], the ranges of a dropped span worth holding on to. */
		foresee(f, keep) {
			likely = f;
			roam = true;
			worth = keep ?? null;
		},
		/** Lets the reads hurried after a landing leave long reads. */
		escape: () => after.escape(),
		/** f() lists [{ src, owner }] that will be read shortly. */
		expectSoon(f) {
			more = f;
		},
		/** near(f, lo, hi, pressure, has) widens a span read in play. */
		widen(f) {
			near = f;
		},
		/** While f() holds, reads that can wait do. */
		hold(f) {
			busy = f;
		},
		/** The file of small copies, kept apart. */
		store(f) {
			store = f;
		},
		count(n) {
			for (let i = 0; i < n; i++) sent.push(performance.now());
		},
		/** A span another worker is fetching. */
		expect(f, lo, hi) {
			const s = make(f, lo, hi, 0);
			s.begun = true;
			return s;
		},
		arrive(s, b) {
			if (!s.gone) land(s, b);
		},
		forget(s) {
			if (s.gone || s.buf) return;
			const w = s.wait;
			s.wait = [];
			drop(s);
			for (const x of w) if (!x.dead) gather(x);
		},
		defer() {
			deferred = [];
		},
		resume() {
			const was = deferred;
			deferred = null;
			if (was) {
				for (const w of was) if (!w.dead) route(w);
			}
		},
		waits: (src) => !!deferred?.some((w) => w.f === src.f && w.off === src.off && w.len === src.len),
		/** list: [{ src, rank }]. Fetches them in the background, lowest rank first. */
		plan(list, o, jump = false) {
			const was = (deferred ?? []).concat(jump ? loose.filter((w) => !w.dead) : []);
			if (jump) {
				loose = [];
				landing = performance.now() + 15e3;
				setTimeout(() => {
					if (performance.now() < landing - 50) return;
					for (const s of pools[0].set) s.owed = 0;
					unread = 0;
					trim();
					pump();
				}, 15100);
			}
			deferred = null;
			const seen = /* @__PURE__ */ new Map();
			const add = (src, rank) => {
				if (!own(src) || has(src.f, src.off, src.len)) return;
				const k = `${src.f}:${src.off}:${src.len}`, had = seen.get(k);
				if (had) had.rank = Math.min(had.rank, rank);
				else seen.set(k, {
					f: src.f,
					off: src.off,
					len: src.len,
					rank
				});
			};
			for (const e of list) add(e.src, e.rank);
			for (const w of was) add(w, -1e5);
			for (const g of spansOf([...seen.values()], o)) {
				const s = make(g.f, g.lo, g.hi, g.rank);
				s.jump = jump;
				s.fresh = jump && tight ? performance.now() : 0;
				s.owed = g.list.reduce((n, e) => n + e.len, 0);
				s.planned = g.list;
				queue.push(s);
			}
			routing = !!H.landmarkCut?.() && phase !== "hold";
			for (const w of was) route(w);
			if (routing && loose.length) loose = loose.filter((w) => {
				const s = !w.dead && find(w.f, w.off, w.len);
				if (s) join(s, w);
				return !s;
			});
			routing = false;
			pump();
		},
		/** A handle, or null when the read stays with the loader. */
		take(src, owner, done) {
			if (!own(src)) return null;
			const w = {
				f: src.f,
				off: src.off,
				len: src.len,
				owner,
				done,
				dead: false
			};
			H.S.ranges++;
			if (guessed.size) guessed.delete(`${src.f}:${src.off}`);
			if (deferred && !has(src.f, src.off, src.len)) deferred.push(w);
			else route(w);
			return w;
		}
	};
	function route(w) {
		const p = kept.size ? piece(w.f, w.off, w.len) : null;
		if (p) {
			if (p.stay) {
				small.delete(p);
				small.add(p);
			} else unsave(p);
			const b = p.stay ? p.b.slice(0) : p.b;
			queueMicrotask(() => {
				if (!w.dead) w.done(b);
			});
			return;
		}
		const s = find(w.f, w.off, w.len);
		if (s) {
			join(s, w);
			s.onWant?.();
			return;
		}
		gather(w);
	}
}
// steady-latefade-walls-first.js
const WALL = {
	far: -.3,
	mid: -.3,
	near: -.2,
	full: -.1
};
/** Shift of a cell's rank, lower first. */
function wallShift(a0,a1){return (__bc7.h=1,__bc7.c[0])(a0,a1)}
/** Marks each cell of `cells`, numbered as the coordinator numbers them. */
function markWalls(a0,a1){return (__bc7.h=1,__bc7.c[1])(a0,a1)}
/** Whether every building whose walls cell `c` holds has a whole wall level in state `live`. */
function wallsWhole(c, live, keys) {
	for (const w of c.wallOf ?? []) {
		if (keys && !w.b.has("0") && !keys.has(w.k)) continue;
		let any = false;
		for (const l of w.b.values()) if (l.every((o) => o.state === live)) {
			any = true;
			break;
		}
		if (!any) return false;
	}
	return true;
}
// boot-layout.js
/**
* T: { file, at: { file: [off, len, to, ...] }, lib: { key: to }, bootParts?: [[file, start], ...] }.
* With parts, `to` counts through all of them as if they were one file.
*/
function layoutOf(T, base) {
	if (!T) return null;
	const root = decodeURI(new URL(base).pathname), url = new URL(T.file, base).href, maps = /* @__PURE__ */ new Map();
	const parts = (T.bootParts ?? [[T.file, 0]]).map(([f, start]) => [new URL(f, base).href, start]);
	const rel = (u) => {
		const p = decodeURI(new URL(u).pathname);
		return p.startsWith(root) ? p.slice(root.length) : p;
	};
	const map = (name) => {
		let m = maps.get(name);
		if (m === void 0) {
			const a = T.at[name];
			m = a ? /* @__PURE__ */ new Map() : null;
			if (a) for (let i = 0; i < a.length; i += 3) m.set(`${a[i]}:${a[i + 1]}`, a[i + 2]);
			maps.set(name, m);
		}
		return m;
	};
	const names = /* @__PURE__ */ new Map();
	return {
		url,
		/** The file and offset behind `to`. */
		place(to) {
			let i = parts.length - 1;
			while (i > 0 && parts[i][1] > to) i--;
			return {
				url: parts[i][0],
				off: to - parts[i][1]
			};
		},
		/** New offset of a range, or undefined. */
		find(u, off, len) {
			let m = names.get(u);
			if (m === void 0) names.set(u, m = map(rel(u)));
			return m?.get(`${off}:${len}`);
		},
		/** The same for a texture entry, which may be named by its library key. */
		tex(e) {
			return Array.isArray(e?.lib) && (e.src === void 0 || e.src[0] === "/") ? T.lib[`lib:${e.lib[0]}:${e.lib[1] ?? 0}:${e.len ?? -1}`] : void 0;
		}
	};
}
/** Points the coordinator's records at the new places. `was` keeps the old one. */
function relocate(T, base, H, layers) {
	const Y = layoutOf(T, base);
	const move = (r, to = Y.find(H.files[r.f], r.off, r.len)) => {
		if (to === void 0 || r.was) return;
		const q = Y.place(to);
		r.was = {
			f: r.f,
			off: r.off,
			len: r.len
		};
		r.f = H.file(q.url);
		r.off = q.off;
	};
	for (const c of H.cells) move(c);
	for (const m of H.models) for (const l of m.levels) move(l);
	const M = H.matTex();
	let row = 0, ci = 0;
	const tex = (g, e) => {
		const t = H.texs[g];
		if (t && !t.was && e) {
			const to = Y.tex(e);
			if (to !== void 0) move(t, to);
		}
	};
	for (const L of layers) {
		(L.materials ?? []).forEach((m, i) => [
			"color",
			"normal",
			"orm",
			"emissive"
		].forEach((k, s) => {
			const l = m.tex?.[k];
			if (l >= 0) tex(M[(row + i) * 4 + s], L.textures?.[l]);
		}));
		row += L.materials?.length ?? 0;
		for (const c of L.cells ?? []) if (c.len > 0) {
			const C = H.cells[ci++], list = (c.tex ?? []).filter((l) => L.textures?.[l] !== void 0);
			if (C && list.length === C.list.length) list.forEach((l, i) => tex(C.list[i], L.textures[l]));
		}
	}
	for (const t of H.texs) if (!t.was) move(t);
}
// steady-gi-borrow.js
const LOADING$13 = 1, LIVE$14 = 2;
/** `acquire(m, prio, then)` claims a model. `open(c)`: whether `c` still has models it has not claimed. */
function borrowers(acquire, open) {
	const users = /* @__PURE__ */ new Map();
	const st = { kept: 0 };
	return {
		stats: st,
		/** `c` draws `all` and has claimed `have`. */
		note(c, all, have) {
			for (const id of all) {
				if (have?.has(id)) continue;
				let s = users.get(id);
				if (!s) users.set(id, s = /* @__PURE__ */ new Set());
				s.add(c);
			}
		},
		/** Before `m` is released. */
		before(m) {
			if (m.type === "tex" || m.refs !== 1 || m.state !== LIVE$14) return;
			const s = users.get(m.id);
			if (!s) return;
			users.delete(m.id);
			for (const c of s) {
				if (c.state !== LIVE$14 && c.state !== LOADING$13 || !open(c) || c.models.includes(m.id)) continue;
				c.models = c.models.concat(m.id);
				acquire(m, m.prio, () => {});
				st.kept++;
			}
		},
		clear() {
			users.clear();
		}
	};
}
// boot-hook.js
const IDLE$12 = 0, LOADING$12 = 1, LIVE$13 = 2;
/**
* F: the coordinator's functions. H: what bootPlan needs, plus `up()`, `active` and `matTex()`.
* Returns the wrapped functions, `begin(layers)` and `message(m)`.
*/
function hookPlan$1(bootPlan, cfg, F, H) {
	let B = null;
	const W = { ...F };
	const host = { ...H };
	Object.defineProperty(host, "land", { get: () => H.land });
	host.startTex = (t, again) => F.startTex(t, again);
	host.read = (src, owner, done) => W.read(src, owner, done);
	host.plainRead = F.read;
	host.loadPiece = (src, owner, done) => W.loadPiece(src, H.land?.urgent ? { prio: Math.min(owner.prio, -25) } : owner, done);
	host.acquire = (r, p, d) => F.acquire(r, H.land?.urgent ? Math.min(p, -25) : p, d);
	host.release = (r) => W.release(r);
	host.plan = () => W.plan();
	host.stop = (c) => W.stopCell(c);
	host.emit = (c, ...b) => F.emit(c, ...b);
	host.resettle = (t) => {
		if (t.mp && t.state === LIVE$13) H.up().settle(t);
	};
	W.read = (src, owner, done) => B && src.len !== 0 && !src.retrying && B.take(src, owner, done) || F.read(src, owner, done);
	W.release = (r) => {
		B?.borrow?.(r);
		if (B && r.refs <= 1 && r.state !== LOADING$12) B.gone(r);
		return F.release(r);
	};
	W.startTex = (t, again) => {
		if (B && !again && H.land?.copy(t, () => F.startTex(t))) return;
		if (B && (again ? B.reloading(t, again) : B.startTex(t))) return;
		return F.startTex(t, again);
	};
	W.startModel = (m) => {
		if (!B?.startModel(m)) F.startModel(m);
	};
	W.stopCell = (c) => {
		B?.stopped(c);
		F.stopCell(c);
	};
	W.startCell = (c) => {
		if (!B) return F.startCell(c);
		const list = c.list;
		c.list = B.cellTex(c);
		try {
			F.startCell(c);
		} finally {
			c.list = list;
		}
	};
	W.loadPiece = (src, owner, done, split, known) => {
		if (!B || src.modelBase === void 0 || src.state !== LOADING$12 || src.piece) return F.loadPiece(src, owner, done, split, known);
		const c = src, gen = c.gen;
		return F.loadPiece(src, owner, (r, e) => {
			if (gen !== c.gen || !B.active) return done(r, e);
			if (!r) {
				B.stopped(c);
				return done(r, e);
			}
			const all = [...r.models].filter((m) => m < c.nModel).map((m) => c.modelBase + m);
			c.models = all;
			coverDone(c, r);
			const some = B.cellModels(c, r.parts);
			c.models = [];
			done({
				...r,
				models: some === all ? r.models : some.map((g) => g - c.modelBase)
			}, e);
		}, split, known);
	};
	W.emit = (cmd, ...bufs) => {
		F.emit(cmd, ...bufs);
		if (B && cmd.op === "cell" && !cmd.more) {
			const c = H.cells[cmd.id];
			queueMicrotask(() => {
				if (c.state === LIVE$13) B.landed(c);
			});
		}
	};
	W.flush = () => {
		if (B) F.checkGate?.();
		if (!B) return F.flush();
		if (H.land?.on && H.land.booting()) {
			H.S.opening = B.stats();
			const was = [...H.active].filter((c) => c.state === LOADING$12), up = H.gov.pending, owed = H.gov.homehop?.owed;
			const n = H.land.pending();
			if (!n) H.land.settleAll();
			for (const c of was) H.active.delete(c);
			H.gov.pending = () => n;
			if (owed) H.gov.homehop.owed = () => 0;
			try {
				return F.flush();
			} finally {
				H.gov.pending = up;
				if (owed) H.gov.homehop.owed = owed;
				for (const c of was) H.active.add(c);
			}
		}
		H.S.opening = B.stats();
		const more = B.pending();
		const past = B.capped ? [...H.active].filter((c) => B.capped(c)) : [];
		if (!more && !past.length) return F.flush();
		if (more) H.active.add(owed);
		for (const c of past) H.active.delete(c);
		try {
			F.flush();
		} finally {
			H.active.delete(owed);
			for (const c of past) H.active.add(c);
		}
	};
	const owed = { state: LOADING$12 };
	W.plan = () => {
		if (B && H.gov) {
			const n = H.gov.stats.jumps;
			B.before();
			const r = F.plan();
			B.after(H.gov.stats.jumps !== n);
			B.hurry();
			return r;
		}
		if (!B?.active) return F.plan();
		const moved = [];
		for (const c of H.cells) if (c.state === IDLE$12) {
			if (B.holds(c)) {
				moved.push(c, c.reach);
				c.reach = -1e12;
			} else if (B.wants(c)) {
				moved.push(c, c.reach);
				c.reach = Math.max(c.reach, 1e7);
			}
		} else if (B.keeps(c)) {
			moved.push(c, c.reach);
			c.reach = Math.max(c.reach, 1e7);
		}
		try {
			F.plan();
		} finally {
			for (let i = 0; i < moved.length; i += 2) moved[i].reach = moved[i + 1];
		}
	};
	return {
		W,
		begin(layers) {
			const up = H.up();
			H.gov = host.gov = up.admit && up.moves ? up : null;
			if (H.gov) {
				const G = H.gov, low = /* @__PURE__ */ new Set(), finish = G.finish, settle = G.settle;
				G.settle = (t) => {
					if (!t.mp.busy && !t.mp.owed && t.had !== void 0) G.texLanded?.(t);
					settle(t);
				};
				host.governed = true;
				host.moves = (t) => G.moves(t);
				host.placed = (t) => {
					if (G.moves(t)) {
						G.admit(t);
						t.bgoal = t.mp.to;
						t.mp.to = 0;
						low.add(t);
					}
				};
				G.finish = () => {
					for (const t of low) t.mp.to = t.bgoal;
					finish();
					for (const t of low) {
						t.bgoal = t.mp.to;
						t.mp.to = 0;
					}
				};
				host.unplace = (t) => low.delete(t);
				host.model = (m, got, whole) => {
					m.got = true;
					const g = m.g, real = m.real;
					G.model(m, got);
					if (!whole) {
						m.g = g;
						m.real = real;
					}
					H.changed();
				};
				host.due = G.due;
				host.uses = (c, m) => G.uses(c, m);
				host.filled = (c) => {
					c.placed = false;
					G.ready(c);
				};
				host.room = () => G.stats.reach >= 1 && !G.stats.held;
				/** Lets the governor raise what was coarse, inside its budget. */
				host.raise = (list, done) => {
					for (const t of list) {
						low.delete(t);
						t.mp.to = 0;
						t.had = t.texLost ? -1 : 0;
					}
					G.finish = finish;
					finish();
					const wait = () => G.pending() ? setTimeout(wait, 100) : done();
					wait();
				};
			}
			B = bootPlan(cfg, host);
			const from = /* @__PURE__ */ new Map();
			const note = (g, L, i) => {
				const t = H.texs[g], e = L.textures?.[i];
				if (!t || !e) return;
				let s = from.get(t);
				if (!s) from.set(t, s = /* @__PURE__ */ new Map());
				s.set(e, L);
			};
			let row = 0, ci = 0;
			for (const L of layers) {
				(L.materials ?? []).forEach((m, i) => [
					"color",
					"normal",
					"orm",
					"emissive"
				].forEach((k, s) => {
					const l = m.tex?.[k];
					if (l >= 0) note(H.matTex()[(row + i) * 4 + s], L, l);
				}));
				row += L.materials?.length ?? 0;
				for (const c of L.cells ?? []) if (c.len > 0) {
					const C = H.cells[ci++], list = (c.tex ?? []).filter((l) => L.textures?.[l] !== void 0);
					if (C && list.length === C.list.length) list.forEach((l, i) => note(C.list[i], L, l));
				}
			}
			for (const [t, s] of from) t.bfrom = [...s].map(([e, L]) => [L, e]);
			B.init(layers);
			if (H.gov?.landmarkKeeps) {
				const stop = host.stop;
				host.stop = (c) => H.gov.landmarkKeeps(c, ...H.eye()) ? false : stop(c);
			}
			return B;
		},
		message(m) {
			if (m.op === "boot-look") B?.look(m.eyes);
			else if (m.op === "boot-near") B?.near(m.x, m.z, m.id, m.ms);
			else if (m.op === "boot-allow") B?.allow(m.ms);
			else if (m.op === "boot-release") B?.release();
			else return false;
			H.changed();
			return true;
		}
	};
}
// scale-survey.js
const I$1 = 7;
/** Steps per unit of each packed instance column. */
const STEPS$1 = [
	1,
	10,
	10,
	10,
	100,
	1e3,
	1e3
];
function unpackInsts(a0){return (__bc5.h=1,__bc5.c[0])(a0)}
const read$1 = (b) => JSON.parse(new TextDecoder().decode(b));
/** Reads the regions handed on with `index` into its `cells` and `exact`. */
function open$1(a0){return (__bc5.h=1,__bc5.c[1])(a0)}
/** key -> { m, d } from the dependency table. */
function depsOf(a0){return (__bc5.h=1,__bc5.c[2])(a0)}
/** The scene as readers of dependencies see it: cells of regions left out carry those alone. */
function withDeps(a0,a1){return (__bc5.h=1,__bc5.c[3])(a0,a1)}
function boxOf(a0){return (__bc5.h=1,__bc5.c[4])(a0)}
/** A number standing for a spot. Spots that share one are told apart by their coordinates. */
const hashOf = (a0,a1,a2,a3)=>{return (__bc5.h=1,__bc5.c[5])(a0,a1,a2,a3)};
/**
* Instances grouped by layer and place, as lists [cell, i, ...], for every place some live cell uses. Lists and
* their order are those of one pass over all cells.
*/
function spotsFor(a0,a1){return (__bc5.h=1,__bc5.c[6])(a0,a1)}
const SEEN = 1, CASTS = 2, FADES = 4, INF$1 = 1e9;
/** Metres the eye may stray from a planned position. */
const SLACK = 4;
/** Everything this close loads whichever way the view faces. */
const AROUND$1 = 24;
/** Extra angle either side of the view. */
const TURN$1 = .2;
/** Within this distance fine levels are kept whatever the budget. */
const KEEP$1 = 8;
/** Nearer than this a stand-in is at most one level coarser. */
const HOP = 60;
/** Unreplaceable content beyond SCRAP_FROM metres and under SCRAP bytes may wait for the fill. */
const SCRAP_FROM = 120, SCRAP = 6e3;
/** Longest shadow followed from a caster outside the view. */
const SHADE$1 = 160;
const farOf$1 = (v) => v > 0 && v < 1e8 ? v : INF$1;
const gap$2 = (a0,a1,a2,a3,a4,a5,a6)=>{return (__bc5.h=1,__bc5.c[7])(a0,a1,a2,a3,a4,a5,a6)};
const same = (a0,a1)=>{return (__bc5.h=1,__bc5.c[8])(a0,a1)};
const eyes0 = (view, i) => view.eyes[0]?.[i] ?? 1e400;
function sight$1(view) {
	const lod = view.lod || 1, fade = view.fade ?? .1, fadeAll = !!view.fadeAll;
	const eyes = view.eyes.map(([x, y, z, dx, dz, half]) => {
		const n = Math.hypot(dx, dz) || 1;
		return {
			x,
			y,
			z,
			dx: dx / n,
			dz: dz / n,
			half: half + TURN$1,
			all: half >= Math.PI
		};
	});
	const s = view.sun ?? [
		0,
		1,
		0
	], sh = Math.hypot(s[0], s[2]);
	const lean = sh > .001 && s[1] > .05 ? sh / s[1] : 0, sx = sh > .001 ? -s[0] / sh : 0, sz = sh > .001 ? -s[2] / sh : 0;
	const faces = (e, x, z, r) => {
		const ox = x - e.x, oz = z - e.z, d = Math.hypot(ox, oz);
		if (e.all || d < r + AROUND$1) return true;
		const c = (ox * e.dx + oz * e.dz) / d;
		return Math.acos(Math.max(-1, Math.min(1, c))) < e.half + Math.asin(Math.min(1, (r + SLACK) / d));
	};
	/** Distance range from eye e to the rectangle of group points. */
	const span = (e, x0, z0, x1, z1) => {
		const nx = Math.max(x0 - e.x, 0, e.x - x1), nz = Math.max(z0 - e.z, 0, e.z - z1);
		const fx = Math.max(Math.abs(e.x - x0), Math.abs(e.x - x1)), fz = Math.max(Math.abs(e.z - z0), Math.abs(e.z - z1));
		return [Math.hypot(nx, nz) * lod, Math.hypot(fx, fz) * lod];
	};
	const inBand = (lo, hi, near, far, flags) => {
		const w = fadeAll || flags & FADES ? fade : 0;
		return hi + SLACK >= near * (1 - w) && lo - SLACK < far * (1 + w);
	};
	return {
		eyes,
		span,
		inBand,
		/** 2 seen, 1 only its shadow may be seen, 0 neither. */
		sees(e, x0, y0, z0, x1, y1, z1, flags) {
			const x = (x0 + x1) / 2, z = (z0 + z1) / 2, r = Math.hypot(x1 - x0, z1 - z0) / 2;
			if (flags & SEEN && faces(e, x, z, r)) return 2;
			if (!(flags & CASTS) || !lean) return 0;
			const len = Math.min(SHADE$1, Math.max(2, y1 - y0) * lean);
			for (let t = 0; t <= len + 1e-6; t += Math.max(8, len / 6)) if (faces(e, x + sx * t, z + sz * t, r)) return 1;
			return 0;
		}
	};
}
/**
* scene: { cells: [{ len, x, z, half, reach, s }], models: [{ levels: [{ len, near, far, s }] }], base: per cell }
* Each cell.s is a survey entry; cell.modelBase indexes scene.models.
* Returns { cells: Map(cell -> { models: Set, stand: [] }), levels: Map(model -> Set(level)), stands, bytes }.
*/
function pick$1(a0,a1){return (__bc5.h=1,__bc5.c[9])(a0,a1)}
/** Keys under which the survey may hold a coarse copy of texture entry `e`. */
function texKeys(a0,a1,a2){return (__bc5.h=1,__bc5.c[10])(a0,a1,a2)}
function coarseOf(a0,a1,a2,a3){return (__bc5.h=1,__bc5.c[11])(a0,a1,a2,a3)}
/** Key of a range in the survey: its file relative to the data root. */
function keyer(base, moved) {
	const root = decodeURI(new URL(base).pathname);
	const rel = (url) => {
		const p = decodeURI(new URL(url).pathname);
		return p.startsWith(root) ? p.slice(root.length) : p;
	};
	const S = globalThis.__shipped;
	/** Where a range is stored. Shipped scenery moves ranges; their keys stay. */
	const place = (url, off, len) => {
		const q = S?.place(url, off, len);
		return q ? {
			url: q[0],
			off: q[1]
		} : {
			url,
			off
		};
	};
	return {
		rel,
		at: place,
		key(url, off, len) {
			const q = S?.origin(url, off);
			return q ? `${rel(new URL(q[0], S.table.root).href)}:${q[1]}:${len}` : `${rel(url)}:${off}:${len}`;
		},
		of(L, e) {
			const src = e.src ?? L.pack ?? "pack.bin", at = moved && src[0] === "/" ? moved.at[`${src}:${e.off ?? 0}:${e.len ?? -1}`] : void 0;
			const url = at === void 0 ? new URL(src, L.dir).href : moved.url, off = at ?? e.off ?? 0, key = `${rel(url)}:${off}:${e.len}`;
			if (!S) return {
				url,
				off,
				key
			};
			if (Array.isArray(e.lib) && typeof e.lib[0] === "string" && e.lib[0]) {
				const q = S.lib(e.lib[0], e.lib[1] ?? 0, e.len);
				return {
					url: q[0],
					off: q[1],
					key
				};
			}
			return {
				...place(url, off, e.len),
				key
			};
		}
	};
}
/** The scene `pick` reads, from layer descriptions. */
function sceneOf(a0,a1,a2){return (__bc5.h=1,__bc5.c[12])(a0,a1,a2)}
const IDLE$11 = 0, LOADING$11 = 1, FAILED$6 = 3;
/** Milliseconds between looks for close cells not started, and looks without progress before those are left to play. */
const LOOK$3 = 250, TRIES$5 = 8;
function closeBoot(H, lod = 1) {
	let units = [], close = /* @__PURE__ */ new Map(), street = /* @__PURE__ */ new Map(), at = null, tries = 0, timer = 0, over = false;
	const st = {
		cells: 0,
		ids: [],
		left: 0,
		failed: 0,
		refused: 0
	};
	const owed = (c) => c.state === IDLE$11 || c.state === LOADING$11;
	function choose(x, z) {
		at = [x, z];
		tries = 0;
		over = false;
		close = /* @__PURE__ */ new Map();
		for (const [c, d] of closeWalls(units, x, z, lod)) if (c.real) close.set(c.real, d);
		street = /* @__PURE__ */ new Map();
		for (const c of H.cells) {
			const p = c.sc && streetPrio(c.sc, x, z);
			if (p !== null) street.set(c, p);
		}
		st.cells = close.size;
		st.ids = [...close.keys()].map((c) => c.id);
	}
	function follow(x, z) {
		if (!at) return;
		for (const c of close.keys()) if (bootGap(c, x, z) > 60) close.delete(c);
		if (!units.length && ![...close.keys()].some(owed)) close.clear();
		if (!close.size) street.clear();
		st.ids = [...close.keys()].map((c) => c.id);
	}
	const idle = () => {
		let n = 0;
		for (const c of close.keys()) if (c.state === IDLE$11) n++;
		return n;
	};
	function again() {
		timer = 0;
		const n = idle();
		if (!n) {
			tries = 0;
			return;
		}
		H.plan();
		const left = idle();
		if (left && left >= n) tries++;
		else tries = 0;
		if (tries >= TRIES$5) {
			over = true;
			st.refused = left;
			H.changed();
			return;
		}
		if (left) watch();
	}
	function watch() {
		if (timer || over) return;
		timer = setTimeout(again, LOOK$3);
		timer.unref?.();
	}
	return {
		st,
		init(scene) {
			units = scene.wallUnits ?? [];
		},
		choose,
		follow,
		/** Restores the lead of close cells that the governor ranked again. */
		lift() {
			for (const [c, d] of close) {
				if (c.state !== LOADING$11 || !(c.prio > closePrio(d))) continue;
				c.prio = closePrio(d);
				for (const i of c.tex ?? []) {
					const t = H.texs[i];
					if (t && t.prio > c.prio) t.prio = c.prio;
				}
			}
		},
		get map() {
			return close;
		},
		has: (c) => close.has(c),
		prio(c) {
			if (close.has(c)) return closePrio(close.get(c));
			return street.get(c) ?? null;
		},
		/** Close cells still on their way. */
		left() {
			let n = 0, f = 0;
			for (const c of close.keys()) if (c.state === LOADING$11 || c.state === IDLE$11 && !over) n++;
			else if (c.state === FAILED$6) f++;
			if (idle()) watch();
			st.left = n;
			st.failed = f;
			return n;
		},
		/** Close cells that will not come before play. */
		gone() {
			return [...close].filter(([c]) => c.state === FAILED$6 || over && c.state === IDLE$11).map(([c]) => c.id);
		},
		release() {
			street = /* @__PURE__ */ new Map();
		},
		/** Rank of each texture of a close building in the fill. */
		textures() {
			const out = /* @__PURE__ */ new Map();
			for (const [c, d] of close) for (const t of c.tex?.length ? c.tex : c.list ?? []) {
				const r = H.texs[t], k = 100 + d;
				if (r && !(out.get(r) <= k)) out.set(r, k);
			}
			return out;
		},
		end() {
			units = [];
		}
	};
}
// boot-piece.js
/**
* A copy of the clusters of `p` that `choose(f, u, o)` accepts. `choose` returns the new [near, far] or null.
* `p` may be one part of a split piece.
*/
function cut(p, choose, tags, first = 0) {
	const n = p.cluster.count;
	if (!n) return null;
	const C = new Uint32Array(p.buf, p.cluster.off, n * 12), F = new Float32Array(p.buf, p.cluster.off, n * 12);
	const I = new Uint32Array(p.buf, p.index.off, p.index.count), V = new Uint32Array(p.buf, p.vert.off, p.vert.count * 8);
	const picked = [];
	let ni = 0;
	for (let o = 0; o < C.length; o += 12) {
		if (C[o + 5] < 3) continue;
		const b = choose(F, C, o);
		if (b) {
			picked.push([o, b]);
			ni += C[o + 5];
		}
	}
	if (!picked.length) return null;
	const oc = new Uint32Array(picked.length * 12), of = new Float32Array(oc.buffer), oi = new Uint32Array(ni);
	let ov = new Uint32Array(Math.min(V.length, ni * 8)), nv = 0, at = 0;
	const map = /* @__PURE__ */ new Map();
	picked.forEach(([o, b], k) => {
		const first = C[o + 4], cnt = C[o + 5], base = C[o + 6], t = k * 12;
		map.clear();
		oc.set(C.subarray(o, o + 12), t);
		oc[t + 4] = at;
		oc[t + 6] = nv;
		of[t + 8] = b[0];
		of[t + 9] = b[1];
		for (let i = first; i < first + cnt; i++) {
			let l = map.get(I[i]);
			if (l === void 0) {
				l = map.size;
				map.set(I[i], l);
				if ((nv + 1) * 8 > ov.length) {
					const g = new Uint32Array(ov.length * 2);
					g.set(ov);
					ov = g;
				}
				const s = (base + I[i]) * 8;
				ov.set(V.subarray(s, s + 8), nv++ * 8);
			}
			oi[at++] = l;
		}
	});
	const out = readPiece(writePiece({
		vert: ov.subarray(0, nv * 8),
		index: oi,
		cluster: oc
	}));
	if (tags?.length) {
		const at = new Map(picked.map(([o], k) => [first + o / 12, k])), rows = [];
		for (const [key, a, cnt] of tags) for (let c = a; c < a + cnt; c++) {
			const k = at.get(c);
			if (k === void 0) continue;
			const l = rows[rows.length - 1];
			if (l && l[0] === key && l[1] + l[2] === k) l[2]++;
			else rows.push([
				key,
				k,
				1
			]);
		}
		if (rows.length) out.tagged = { objects: rows };
	}
	return out;
}
/** Object keys of instance `i`, as the only instance of a piece. */
function tagsOf(rows, i) {
	const mine = (rows ?? []).filter(([, a, n]) => i >= a && i < a + n).map(([key]) => [
		key,
		0,
		1
	]);
	return mine.length ? { iobjects: mine } : null;
}
/** Materials a piece uses. */
function matsIn(p) {
	const s = new Uint16Array(p.buf, p.vert.off, p.vert.count * 16), out = /* @__PURE__ */ new Set();
	for (let i = 14; i < s.length; i += 16) out.add(s[i]);
	return [...out];
}
const instances = (u32) => readPiece(writePiece({ inst: u32 }));
// boot-plan.js
const IDLE$10 = 0, LOADING$10 = 1, LIVE$12 = 2;
const TEX_FLY = 64, GEO_FLY = 16, CELL_FLY = 64;
const farOf = (v) => v > 0 && v < 1e8 ? v : 1e9;
function bootPlan(cfg, H) {
	if (!cfg) return null;
	const { index, base, view } = cfg, K = keyer(base, cfg.moved);
	const wide = !!index.wide, texFile = H.file(new URL(index.layout?.file ?? "boot/tex.bin", base).href);
	let roaming = null, expected = null;
	let phase = "hold", R = null, scene = null, eyes = view.eyes.slice();
	const coarse = /* @__PURE__ */ new Set(), rising = /* @__PURE__ */ new Map(), partial = /* @__PURE__ */ new Set(), trimmed = /* @__PURE__ */ new Set();
	const copies = /* @__PURE__ */ new Map();
	const stands = /* @__PURE__ */ new Map();
	const waiting = [];
	let raised = false;
	let spareNext = 0, spareEnd = 0, sid = 0, busy = 0, queue = [], fly = {
		tex: 0,
		geo: 0,
		cell: 0
	};
	const stat = {
		coarse: 0,
		filled: 0,
		stands: 0,
		held: 0,
		ahead: 0
	};
	const close = closeBoot(H, view.lod || 1);
	stat.close = close.st;
	const borrow = cfg.steadygi ? borrowers(H.acquire, (c) => trimmed.has(c)) : null;
	if (borrow) stat.borrowed = borrow.stats;
	const keyOf = (s) => {
		const src = s.was ?? s;
		return K.key(H.files[src.f], src.off, src.len);
	};
	const fill = reader$1(H, base);
	fill.store(texFile);
	H.landmarkCut = () => !!H.gov?.landmarkKeeps;
	if (globalThis.__shipped) fill.store((f) => f === texFile || globalThis.__shipped.apart(H.files[f]));
	fill.hold(() => H.S.held > 96 << 20 || !!H.backed?.());
	const ahead = /* @__PURE__ */ new Map();
	let planned = !cfg.port, parked = [], hurried = [];
	const open = () => {
		if (planned) return;
		planned = true;
		const p = parked;
		parked = [];
		for (const f of p) f();
	};
	const forget = (id) => {
		const s = ahead.get(id);
		if (s) {
			ahead.delete(id);
			fill.forget(s);
		}
	};
	if (cfg.port) {
		let counted = 0, reqs = 0, heard = performance.now(), ended = false;
		const hurry = (id) => {
			if (hurried.push(id) === 1) setTimeout(() => {
				cfg.port.postMessage({ want: hurried });
				hurried = [];
			}, 0);
		};
		const over = () => {
			open();
			for (const id of [...ahead.keys()]) forget(id);
		};
		cfg.port.onmessage = ({ data: m }) => {
			heard = performance.now();
			if (m.plan && !planned) {
				for (const [id, url, lo, hi] of m.plan) {
					const s = fill.expect(H.file(url), lo, hi);
					s.onWant = () => {
						s.onWant = null;
						hurry(id);
					};
					ahead.set(id, s);
				}
				open();
			}
			if (m.buf) {
				const s = ahead.get(m.id);
				if (s) {
					ahead.delete(m.id);
					s.onWant = null;
					stat.ahead++;
					fill.arrive(s, m.buf);
				}
			}
			if (m.drop) for (const id of m.drop) forget(id);
			if (m.fetched !== void 0) {
				H.S.fetched += m.fetched - counted;
				H.S.requests += m.requests - reqs;
				fill.count(m.requests - reqs);
				counted = m.fetched;
				reqs = m.requests;
			}
			if (m.end) {
				ended = true;
				over();
				cfg.port.close();
			}
		};
		cfg.port.postMessage({ go: true });
		const giveUp = () => {
			cfg.port.postMessage({ stop: true });
			over();
		};
		setTimeout(() => {
			if (!planned) giveUp();
		}, 1e4);
		const dog = setInterval(() => {
			if (phase !== "hold" || ended) clearInterval(dog);
			else if (performance.now() - heard > 15e3) {
				clearInterval(dog);
				giveUp();
			}
		}, 3e3);
	}
	/** Everything the fill is expected to read, so that neighbours in a file share one request. */
	function foresee(ranked) {
		const list = [], models = /* @__PURE__ */ new Set(), texs = /* @__PURE__ */ new Set();
		const add = (src, rank) => list.push({
			src,
			rank
		});
		const tex = (g, rank) => {
			const t = H.texs[g];
			if (t && (t.state === IDLE$10 || fill.waits(t)) && !texs.has(t)) {
				texs.add(t);
				add(t.bsame ?? t, rank);
			}
		};
		const mats = (owner, m, rank) => {
			if (m) for (const g of H.texOf(owner, m, /* @__PURE__ */ new Set())) tex(g, rank);
		};
		const model = (id, rank) => {
			const m = H.models[id];
			if (!m || models.has(m) || m.state !== IDLE$10 && !partial.has(m)) return;
			models.add(m);
			m.levels.forEach((l, k) => {
				if (!m.bgot?.has(k)) {
					add(l, rank);
					mats(m, m.sc?.levels[k]?.s?.[8], rank);
				}
			});
		};
		for (const [r, rank] of ranked) if (r.type === "tex") {
			if (!(H.governed && r.bgoal === 0)) add(r, rank);
		} else if (r.levels) model(r.id, rank);
		else {
			if (r.state === IDLE$10 || H.governed && r.state === LOADING$10) {
				add(r, rank);
				mats(r, r.sc?.s?.m, rank);
			}
			for (const g of r.list) tex(g, rank);
			const a = r.sc?.s?.i ?? [];
			if (r.allModels) for (const id of r.allModels) model(id, rank);
			else for (let i = 0; i < a.length; i += 7) if (a[i] < r.nModel) model(r.modelBase + a[i], rank);
		}
		if (!roaming) return fill.plan(list, FILL$1);
		for (const e of roaming.around()) if (!coarse.has(e.src)) list.push({
			src: e.src,
			rank: e.rank + 200
		});
		const sharp = close.textures();
		for (const t of coarse) if (t.bgoal !== 0 || t.kind !== "color" || t.len <= 98304) add(t, sharp.get(t) ?? 600);
		for (const m of partial) m.levels.forEach((l, k) => {
			if (!m.bgot?.has(k)) add(l, 100);
		});
		fill.plan(list, FILL_LAID);
	}
	const byCell = /* @__PURE__ */ new Map(), byModel = /* @__PURE__ */ new Map();
	function choose() {
		const had = R && {
			cells: new Set([...R.cells.keys()].map((c) => c.key)),
			levels: new Set([...R.levels].flatMap(([m, ks]) => [...ks].map((k) => m.levels[k].key)))
		};
		const next = pick$1(scene, {
			...view,
			eyes,
			had,
			close: closeAt()
		});
		if (R) {
			for (const [c, v] of R.cells) {
				const n = next.cells.get(c);
				if (!n) next.cells.set(c, v);
				else for (const m of v.models) n.models.add(m);
			}
			for (const [m, ks] of R.levels) {
				const n = next.levels.get(m);
				if (!n) next.levels.set(m, ks);
				else for (const k of ks) n.add(k);
			}
		}
		R = next;
		byCell.clear();
		byModel.clear();
		for (const [c, v] of R.cells) byCell.set(c.real, new Set([...v.models].map((m) => m.real.id)));
		for (const [m, ks] of R.levels) byModel.set(m.real, ks);
		for (const s of next.stands) addStand(s);
		for (const s of [...stands.values()]) if (covered(s)) dropStand(s);
	}
	const covered = (s) => s.kind === "group" ? s.fine.state === LIVE$12 && wallsWhole(s.fine, LIVE$12, s.wallKeys) : !!s.fine.m.bgot?.has(s.fine.k) || s.fine.m.state === LIVE$12 && !partial.has(s.fine.m);
	function addStand(s) {
		const key = s.kind === "group" ? `g${s.id}:${s.near}` : `i${s.c.real.id}:${s.i}`;
		if (stands.has(key)) return;
		const t = s.kind === "group" ? {
			key,
			id: sid++,
			kind: "group",
			fine: s.fine.real,
			coarse: s.coarse.real,
			exact: index.exact[s.id],
			seen: s.seen,
			near: s.near
		} : {
			key,
			id: sid++,
			kind: "inst",
			c: s.c.real,
			i: s.i,
			fine: {
				m: s.fine.m.real,
				k: s.fine.k,
				near: s.fine.near,
				far: s.fine.far
			},
			coarse: {
				m: s.coarse.m.real,
				k: s.coarse.k,
				near: s.coarse.near,
				far: s.coarse.far
			}
		};
		if (covered(t)) return;
		stands.set(key, t);
		stat.stands++;
		if (t.kind === "group") {
			t.coarse.stands = [...t.coarse.stands ?? [], t];
			t.coarse.lends = (t.coarse.lends ?? 0) + 1;
			if (t.coarse.state === LIVE$12 || t.coarse.piece) {
				busy++;
				H.loadPiece(t.coarse, { prio: -20 }, (r) => {
					if (r) {
						coverDone(t.coarse, r);
						cutGroup(t, r.parts);
					}
					busy--;
					H.changed();
				});
			}
		} else {
			t.coarse.m.bkeep = true;
			waiting.push(t);
		}
	}
	function cutGroup(t, parts) {
		const [gx, gz, n0, f0] = t.exact;
		let first = 0;
		const out = parts.map((p) => {
			const choose = (F, C, o) => F[o + 10] === Math.fround(gx) && F[o + 11] === Math.fround(gz) && F[o + 8] === Math.fround(n0) && F[o + 9] === Math.fround(f0) && (C[o + 7] & 3) < 3 === t.seen ? [t.near, n0] : null;
			const q = cut(p, choose, coverTags(t.coarse)?.objects, first);
			if (q && p.cover) q.cover = coverCut(p, choose);
			first += p.cluster.count;
			return q;
		}).filter(Boolean);
		if (!out.length || !stands.has(t.key)) return;
		const tex = [...H.texOf(t.coarse, out.flatMap(matsIn), /* @__PURE__ */ new Set())];
		t.tex = tex;
		busy++;
		let left = tex.length + 1;
		const one = () => {
			if (--left) return;
			busy--;
			if (stands.has(t.key)) {
				t.shown = true;
				if (t.fine.wallOf) t.wallKeys = new Set(out.flatMap((p) => (p.tagged?.objects ?? []).map((o) => o[0])));
				for (const p of out) H.emit({
					op: "boot-add",
					id: t.id,
					piece: p,
					tagged: p.tagged,
					matBase: t.coarse.matBase,
					size: p.buf.byteLength,
					fine: t.fine.id,
					coarse: t.coarse.id
				}, p.buf);
			}
			H.changed();
		};
		for (const g of tex) H.acquire(H.texs[g], -19, one);
		one();
	}
	const ghosts = /* @__PURE__ */ new Map();
	function placeInsts() {
		for (let i = waiting.length - 1; i >= 0; i--) {
			const t = waiting[i];
			if (!stands.has(t.key)) {
				waiting.splice(i, 1);
				continue;
			}
			const src = t.c.binst, m = t.coarse.m, l = m.levels[t.coarse.k];
			if (!src || m.state !== LIVE$12) continue;
			const copy = copies.get(l);
			if (!copy) {
				if (!l.breading) {
					l.breading = true;
					busy++;
					H.loadPiece(l, {
						prio: -20,
						ghost: true
					}, (r) => {
						l.breading = false;
						busy--;
						if (r) {
							copies.set(l, r.parts[0]);
							placeInsts();
						}
						H.changed();
					});
				}
				continue;
			}
			waiting.splice(i, 1);
			const gk = `${m.id}:${t.coarse.k}:${t.fine.near}:${t.fine.far}`;
			let g = ghosts.get(gk);
			if (!g) {
				if (spareNext >= spareEnd) {
					stands.delete(t.key);
					continue;
				}
				const a = l.near, b = farOf(l.far), span = t.fine.far - t.fine.near;
				const to = (v) => t.fine.near + Math.min(1, Math.max(0, (v - a) / Math.max(.001, Math.min(b, a + 1e4) - a))) * span;
				const p = cut(copy, (F, _, o) => [F[o + 8] <= a + .01 ? t.fine.near : to(F[o + 8]), farOf(F[o + 9]) >= b - .01 ? t.fine.far : to(F[o + 9])]);
				if (!p) {
					stands.delete(t.key);
					continue;
				}
				g = {
					id: spareNext++,
					n: 0
				};
				ghosts.set(gk, g);
				H.emit({
					op: "boot-model",
					model: g.id,
					piece: p,
					matBase: m.matBase,
					of: m.id,
					near: t.fine.near,
					far: t.fine.far,
					size: p.buf.byteLength
				}, p.buf);
			}
			g.n++;
			t.ghost = [gk, g];
			const u = src.slice(t.i * 16, t.i * 16 + 16), f = new Float32Array(u.buffer);
			u[12] = g.id;
			f[14] = t.fine.near;
			f[15] = t.fine.far;
			const p = instances(u);
			t.shown = true;
			H.emit({
				op: "boot-add",
				id: t.id,
				piece: p,
				tagged: tagsOf(t.c.tagged?.iobjects, t.i),
				matBase: t.c.matBase,
				size: 0,
				fine: t.c.id,
				coarse: t.c.id
			}, p.buf);
		}
	}
	function dropStand(t) {
		stands.delete(t.key);
		if (t.kind === "group") t.coarse.lends--;
		if (t.shown) H.emit({
			op: "boot-drop",
			id: t.id
		});
		if (t.ghost && !--t.ghost[1].n) {
			ghosts.delete(t.ghost[0]);
			H.emit({
				op: "boot-unmodel",
				model: t.ghost[1].id
			});
		}
		if (t.tex) {
			for (const g of t.tex) H.release(H.texs[g]);
			t.tex = null;
		}
	}
	const sweep = () => {
		for (const t of [...stands.values()]) if (covered(t)) dropStand(t);
	};
	const dist = (x, z) => {
		const [ex, ez] = H.eye();
		return Math.hypot(x - ex, z - ez);
	};
	const wallDist = (c) => c.walls || c.wallBoxes ? bootGap(c, ...H.eye()) : Math.max(0, dist(c.x, c.z0) - c.half);
	let landTimer = 0;
	function later(kind, rank, run, at) {
		queue.push({
			kind,
			rank,
			run,
			at
		});
	}
	function pump() {
		if (phase !== "fill") return;
		if (H.land?.on && !H.land.urgent) {
			clearTimeout(landTimer);
			landTimer = setTimeout(pump, 200);
			return;
		}
		const most = {
			tex: TEX_FLY,
			geo: GEO_FLY,
			cell: CELL_FLY
		};
		let cells = false;
		queue = queue.filter((q) => {
			if (fly[q.kind] >= most[q.kind]) return true;
			fly[q.kind]++;
			let over = false;
			const end = () => {
				if (over) return;
				over = true;
				fly[q.kind]--;
				stat.filled++;
				setTimeout(pump, 0);
			};
			if (q.kind === "cell") cells = true;
			q.run(end);
			return false;
		});
		if (cells) H.plan();
		if (!queue.length && !fly.tex && !fly.geo && !fly.cell && !busy) {
			if (H.governed && !raised) {
				if (H.cells.some((c) => c.state === LOADING$10)) {
					if (!pump.gap) {
						pump.gap = true;
						busy++;
						setTimeout(() => {
							pump.gap = false;
							busy--;
							pump();
						}, 100);
					}
					return;
				}
				if (restoring) {
					if (!pump.gap) {
						pump.gap = true;
						busy++;
						setTimeout(() => {
							pump.gap = false;
							busy--;
							pump();
						}, 100);
					}
					return;
				}
				raised = true;
				busy++;
				const list = [...coarse].filter((t) => t.state === LIVE$12 && H.moves(t));
				for (const t of list) {
					coarse.delete(t);
					roaming?.low.add(t);
				}
				H.raise(list, () => {
					for (const t of list) if (t.kind !== "color" && t.state === LIVE$12 && t.had === 0 && !t.mp.busy) {
						coarse.add(t);
						later("tex", 0, (end) => fillTex(t, end));
					}
					busy--;
					pump();
				});
			} else finish();
		}
		H.changed();
	}
	/** Coarse copies the fill left behind go to the governor. */
	function free(t) {
		if (!coarse.delete(t)) return;
		H.unplace?.(t);
		if (t.mp) delete t.mp.bheld;
		if (t.state !== LIVE$12) return;
		if (t.kind !== "color" && t.had === 0 && !t.mp?.busy && !t.texLost) H.startTex(t, () => H.resettle?.(t));
		else H.resettle?.(t);
	}
	function finish() {
		for (const t of [...stands.values()]) dropStand(t);
		for (const t of [...coarse]) free(t);
		phase = "done";
		copies.clear();
		for (const id of [...ahead.keys()]) forget(id);
		fill.phase(H.governed ? "play" : "off");
		for (const c of H.cells) {
			c.binst = c.stands = c.allModels = c.sc = null;
			c.bqueued = false;
		}
		for (const t of H.texs) {
			t.blow = null;
			t.bspots = t.bfrom = null;
		}
		close.end();
		borrow?.clear();
		scene = R = null;
		byCell.clear();
		byModel.clear();
		for (const m of H.models) {
			m.bgot = m.sc = m.bseen = null;
			m.bkeep = false;
		}
		H.emit({ op: "boot-done" });
		H.ended();
		H.plan();
	}
	let restoring = 0;
	/** Replaces a coarse copy by what the loader wants now. */
	function fillTex(t, end) {
		if (rising.has(t)) {
			rising.get(t).push(rising.get(t).restoring ? () => fillTex(t, end) : end);
			return;
		}
		if (!coarse.has(t) || t.state !== LIVE$12) return end();
		H.unplace?.(t);
		coarse.delete(t);
		if (t.mp) delete t.mp.bheld;
		rising.set(t, [end]);
		H.startTex(t, () => {
			const w = rising.get(t) ?? [];
			rising.delete(t);
			if (t.state === LIVE$12) H.resettle?.(t);
			for (const f of w) f();
			if (t.state === LIVE$12) H.resettle?.(t);
		});
	}
	/** Texels across that the spots of a texture ask for from the eye. */
	function demand(t) {
		const [ex, ez] = H.eye(), ey = eyes[0][1];
		let most = 0;
		for (const s of t.bspots ?? []) {
			const d = Math.max(1, Math.hypot(s[0] - ex, s[1] - ey, s[2] - ez) - s[3]);
			if (d <= s[5]) most = Math.max(most, s[4] / Math.max(s[6] ?? 0, d));
		}
		return most;
	}
	function fillModel(m, end) {
		if (partial.has(m) && (m.state === LOADING$10 || m.bmore)) {
			const was = m.bafter;
			m.bafter = () => {
				was?.();
				fillModel(m, end);
			};
			return;
		}
		if (!partial.has(m) || m.state !== LIVE$12) return end();
		loadLevels(m, m.levels.map((_, k) => k).filter((k) => !m.bgot.has(k)), () => {
			partial.delete(m);
			sweep();
			end();
		});
	}
	function fillCell(c, end) {
		if (trimmed.has(c) && c.state === LOADING$10) {
			c.bafter = () => fillCell(c, end);
			return;
		}
		if (!trimmed.has(c) || c.state !== LIVE$12) return end();
		trimmed.delete(c);
		if (H.governed && !H.room()) {
			const have = new Set(c.models);
			if (c.allModels.some((g) => !have.has(g))) {
				H.stop(c);
				H.plan();
				return end();
			}
		}
		const have = new Set(c.tex), haveM = new Set(c.models);
		const tex = c.list.filter((g) => !have.has(g)), mods = c.allModels.filter((g) => !haveM.has(g));
		c.tex = c.tex.concat(tex);
		c.models = c.models.concat(mods);
		let left;
		c.freedEnd = end;
		const done = () => {
			if (c.freedEnd === end) c.freedEnd = null;
			if (H.filled && c.state === LIVE$12 && c.models === now) H.filled(c);
			end();
		};
		const now = c.models;
		left = tex.length + mods.length + 1;
		const fin = () => {
			if (!--left) done();
		};
		for (const g of tex) H.acquire(H.texs[g], 3, fin);
		for (const g of mods) {
			H.uses?.(c, H.models[g]);
			H.acquire(H.models[g], 3, fin);
		}
		fin();
	}
	/** Loads levels `ks` of a live or loading model and sends them. */
	function loadLevels(m, ks, done, first = false, w = { prio: 3 }) {
		const got = [];
		let left = ks.length;
		const gen = m.bgen;
		const land = () => {
			if (H.model && gen === m.bgen) {
				const all = m.bseen ??= new Array(m.levels.length);
				for (const [k, r] of got) all[k] = {
					g: r.g,
					rows: r.rows
				};
				H.model(m, all, m.bgot.size + got.length >= m.levels.length);
			}
			const tex = [...got.reduce((s, [, r]) => H.texOf(m, r.mats, s), /* @__PURE__ */ new Set())].filter((g) => !m.tex.includes(g));
			let n = tex.length + 1;
			const one = () => {
				if (--n) return;
				if (gen !== m.bgen || (first ? !m.refs : m.state !== LIVE$12)) {
					for (const g of tex) H.release(H.texs[g]);
					if (first) {
						m.tex = [];
						m.state = IDLE$10;
						m.wait = [];
						m.bgot = null;
						partial.delete(m);
					}
					return done();
				}
				m.tex = m.tex.concat(tex);
				const levels = got.map(([k, r]) => {
					m.bgot.add(k);
					const l = m.levels[k];
					if (m.bkeep && phase === "hold") copies.set(l, readPiece(r.parts[0].buf.slice(0)));
					return {
						piece: r.parts[0],
						near: l.near,
						far: l.far
					};
				});
				H.emit({
					op: first ? "model" : "boot-levels",
					id: m.id,
					matBase: m.matBase,
					levels,
					size: levels.reduce((s, l) => s + l.piece.buf.byteLength, 0),
					tex: m.tex.slice()
				}, ...levels.map((l) => l.piece.buf));
				if (first) H.settle(m, LIVE$12);
				done();
			};
			for (const g of tex) H.acquire(H.texs[g], first ? m.prio : w.prio, one);
			one();
		};
		if (!left) return land();
		for (const k of ks) H.loadPiece(m.levels[k], first ? m : w, (r, e) => {
			if (r) got.push([k, r]);
			else H.fail(`model ${m.id}`, e);
			if (!--left) land();
		});
	}
	/** Adds what a later look chose to things already loaded. */
	function topCell(c) {
		const w = byCell.get(c);
		if (!w || !trimmed.has(c) || c.state !== LIVE$12) return;
		for (const id of w) if (!c.models.includes(id)) {
			c.models = c.models.concat(id);
			busy++;
			H.acquire(H.models[id], -19, () => {
				busy--;
				H.changed();
			});
		}
	}
	function topModel(m) {
		if (m.bafter && m.state !== LOADING$10 && !m.bmore) {
			const f = m.bafter;
			m.bafter = null;
			return f();
		}
		if (phase !== "hold" || !partial.has(m) || m.state !== LIVE$12 || m.bmore) return;
		const ks = [...byModel.get(m) ?? []].filter((k) => !m.bgot.has(k));
		if (!ks.length) return;
		busy++;
		m.bmore = true;
		loadLevels(m, ks, () => {
			busy--;
			m.bmore = false;
			if (m.bgot?.size === m.levels.length) partial.delete(m);
			placeInsts();
			sweep();
			topModel(m);
			H.changed();
		});
	}
	let early = false, nearAt = null;
	const closeAt = () => nearAt ?? view.near ?? view.close ?? [eyes[0][0], eyes[0][2]];
	const near = nearPlan(H, {
		trimmed,
		partial,
		lod: view.lod,
		close,
		reads: cfg.near && nearReads(H, {
			scene: () => scene,
			eyes: () => eyes,
			view,
			partial,
			reads: (list, o) => {
				if (planned) fill.plan(list, o);
				else parked.push(() => {
					if (phase === "hold") fill.plan(list, o);
				});
			}
		}),
		top(c, ids, done) {
			if (!trimmed.has(c) || !c.allModels) return done();
			const have = new Set(c.tex), had = new Set(c.models);
			const tex = c.list.filter((g) => !have.has(g)), mods = ids.filter((g) => !had.has(g));
			if (H.governed && !H.room() && mods.length && !c.bafresh) {
				c.bafresh = true;
				H.stop(c);
				H.plan();
				return done();
			}
			c.tex = c.tex.concat(tex);
			c.models = c.models.concat(mods);
			if (c.allModels.every((g) => had.has(g) || mods.includes(g))) trimmed.delete(c);
			let left = tex.length + mods.length + 1;
			const gen = c.gen;
			const fin = () => {
				if (--left) return;
				if (H.filled && c.state === LIVE$12 && gen === c.gen && !c.freedEnd) H.filled(c);
				if (phase !== "done" && stands.size) sweep();
				done();
			};
			for (const g of tex) H.acquire(H.texs[g], -18, fin);
			for (const g of mods) {
				H.uses?.(c, H.models[g]);
				H.acquire(H.models[g], -18, fin);
			}
			fin();
		},
		whole(m, done, want) {
			if (m.bnear && [...want ?? m.levels.keys()].every((k) => m.bnearKs.has(k) || m.bgot?.has(k))) {
				m.bnear.push(done);
				return;
			}
			if (m.bmore || m.state === LOADING$10) {
				const was = m.bafter, first = m.state === LOADING$10;
				m.bafter = () => {
					was?.();
					if (first && !was && phase === "fill" && partial.has(m) && m.state === LIVE$12) {
						later("geo", 0, (end) => fillModel(m, end));
						pump();
					}
					this.whole(m, done, want);
				};
				return;
			}
			if (!partial.has(m) || m.state !== LIVE$12) return done();
			const ks = m.levels.map((_, k) => k).filter((k) => !m.bgot.has(k) && (!want || want.has(k)));
			if (!ks.length) return done();
			m.bnearKs = new Set(ks);
			m.bmore = true;
			m.bnear = [done];
			loadLevels(m, ks, () => {
				const l = m.bnear;
				m.bmore = false;
				m.bnear = null;
				if (m.bgot?.size === m.levels.length) partial.delete(m);
				placeInsts();
				sweep();
				topModel(m);
				for (const d of l) d();
				H.changed();
			}, false, { prio: -18 });
		}
	});
	return {
		get holding() {
			return phase === "hold";
		},
		get active() {
			return phase !== "done";
		},
		stats: () => ({
			phase,
			...stat,
			close: {
				...close.st,
				left: close.left(),
				gone: close.gone()
			},
			left: queue.length,
			near: {
				...near.st,
				left: near.on ? near.left : near.st.left ?? 0,
				layers: near.on ? near.layers() : near.st.layers ?? {}
			}
		}),
		allow: (ms) => near.allow(ms),
		near(x, z, id, ms) {
			if (phase === "hold" && H.governed) {
				nearAt = [x, z];
				close.choose(x, z);
				near.begin(x, z, id, ms);
			} else near.st.seq = id;
		},
		init(layers) {
			scene = sceneOf(layers, index, K);
			const same = (a, b) => a && a.len === b.len;
			let byKey = null;
			scene.cells.forEach((c, i) => {
				let real = H.cells[i];
				if (!same(real, c) || real.x !== c.x) {
					byKey ??= new Map(H.cells.map((q) => [keyOf(q), q]));
					real = byKey.get(c.key);
				}
				if (real) {
					c.real = real;
					real.sc = c;
					if (c.walls) {
						real.walls = c.walls;
						real.wallsRank = c.wallsRank;
					}
					if (c.wallBoxes) real.wallBoxes = c.wallBoxes;
				}
			});
			scene.models.forEach((m, i) => {
				const real = H.models[i];
				if (real && real.levels.length === m.levels.length) {
					m.real = real;
					real.sc = m;
				}
			});
			scene.cells = scene.cells.filter((c) => c.real);
			for (const m of scene.models) if (!m.real) m.levels = [];
			for (const t of H.texs) {
				let r = index.tex[keyOf(t)];
				for (const [L, e] of t.bfrom ?? []) {
					r ??= coarseOf(index, K, L, e);
					if (Array.isArray(e.where) && Array.isArray(e.where[0])) (t.bspots ??= []).push(...e.where);
				}
				t.bfrom = null;
				if (!r) continue;
				const q = K.at(H.files[texFile], r[0], r[1]), at = {
					f: H.file(q.url),
					off: q.off,
					len: r[1]
				};
				if (r[2] & 4) {
					t.bsame = at;
					continue;
				}
				t.blow = t.llow = at;
			}
			if (H.governed) {
				const L = lookahead(H, withDeps(scene, index), 7);
				fill.expectSoon(L.soon);
				if (wide) {
					roaming = L;
					L.within(index.box, cfg.focal);
					fill.foresee(L.likely, L.keep);
				} else fill.widen(L.near);
			}
			spareNext = H.models.length;
			spareEnd = H.models.length + 1024;
			close.init(scene);
			close.choose(...closeAt().slice(0, 2));
			choose();
		},
		hurry: () => {
			close.lift();
			fill.hurry();
		},
		uses: (c) => roaming?.uses(c) ?? null,
		escape: () => fill.escape?.(),
		/** What a landing (mqlod-land.js) needs of the fill. */
		land: {
			low: (t) => roaming?.low.add(t),
			tight: (on) => {
				fill.tight(on);
				if (on) fill.narrow();
			},
			plan: (list, o) => {
				if (roaming && phase === "fill") fill.plan(list, o, true);
			},
			around: (at, only) => roaming?.around(at, only) ?? [],
			wake: () => fill.wake(),
			owes: (c) => phase === "fill" && (c.levels ? partial.has(c) : trimmed.has(c) || !!c.freedEnd || !!c.bafter),
			/** Starts the queued fill of `o` now. False when none is queued. */
			start(o, done) {
				const q = phase === "fill" && queue.find((e) => e.at === o);
				if (!q) return false;
				queue = queue.filter((e) => e !== q);
				fly.geo++;
				q.run(() => {
					fly.geo--;
					stat.filled++;
					setTimeout(pump, 0);
					done();
				});
				return true;
			}
		},
		/** Fetches ahead what a jump to (x, z) will read. The jump itself then plans no further reads. */
		expect(x, z) {
			if (!roaming || phase !== "done" && !(phase === "fill" && H.land?.takes(x, z))) return false;
			if (phase === "fill") {
				fill.tight(true);
				fill.narrow();
				setTimeout(() => {
					if (!H.land?.on) fill.tight(false);
				}, 5e3);
			}
			if (H.land) fill.plan(...H.land.ahead(roaming.around, x, z, JUMP), true);
			else fill.plan(roaming.around([x, z]), JUMP, true);
			expected = {
				x,
				z,
				until: performance.now() + 12e3
			};
			return true;
		},
		/** Around the governor's planning. After a jump everything in reach is planned at once. */
		before() {
			if (phase !== "hold") {
				near.follow(...H.eye());
				close.follow(...H.eye());
			}
			if (roaming && phase === "done" && roaming.moved() > 30) fill.defer();
		},
		after(jump) {
			close.lift();
			if (cfg.near && H.governed && phase === "hold" && !early) {
				early = true;
				near.early(...H.eye());
			}
			if (!roaming) return;
			roaming.track(jump);
			const E = jump && expected, [x, z] = H.eye();
			if (jump) {
				expected = null;
				if (phase === "fill" && !H.land?.on) fill.tight(false);
			}
			if (jump && phase === "done" && !(E && performance.now() < E.until && Math.hypot(x - E.x, z - E.z) < 80)) fill.plan(...H.land?.on ? H.land.ahead(roaming.around, x, z, JUMP) : [roaming.around(), JUMP], true);
			else fill.resume();
		},
		/** Serves a read, from bytes fetched ahead where there are any. */
		take(src, owner, done) {
			if (src.afterLand && owner !== src) owner.afterLand = true;
			fill.tight(!!H.land?.on);
			if (phase === "done" && !H.governed) return null;
			if (src.bsame) src = src.bsame;
			if (planned) return fill.take(src, owner, done);
			const h = { dead: false };
			parked.push(() => {
				if (h.dead) return;
				const give = (b, e) => {
					if (!h.dead) done(b, e);
				};
				const inner = fill.take(src, owner, give) ?? H.plainRead(src, owner, give);
				Object.defineProperty(h, "dead", {
					get: () => !!inner?.dead,
					set: (v) => {
						if (inner) inner.dead = v;
					}
				});
			});
			return h;
		},
		/** Cells out of their own reach that stand in for something nearer. */
		wants: (c) => close.has(c) || phase === "hold" && byCell.has(c) && !!c.stands,
		keeps: (c) => close.has(c) || phase !== "done" && !!c.lends,
		prio: (c) => close.prio(c),
		close,
		ahead: (c) => near.ahead(c),
		rank: (c) => phase === "hold" ? near.rank(c) : -1,
		holds(c) {
			return c.state === IDLE$10 && (phase === "hold" ? !byCell.has(c) && !near.has(c) : phase === "fill" && !!c.bqueued);
		},
		cellTex: (c) => phase === "hold" && c.sc?.s && !near.has(c) ? [] : c.list,
		/** Called once a cell's geometry is decoded. Returns the models to wait for. */
		cellModels(c, parts) {
			if (phase === "done") return c.models;
			c.allModels = c.models;
			for (const t of c.stands ?? []) if (stands.has(t.key) && !t.tex) cutGroup(t, parts);
			c.stands = null;
			if (phase !== "hold" || !c.sc?.s) return c.models;
			const n = parts.reduce((s, p) => s + p.inst.count, 0);
			if (n) {
				c.binst = new Uint32Array(n * 16);
				let o = 0;
				for (const p of parts) {
					c.binst.set(new Uint32Array(p.buf, p.inst.off, p.inst.count * 16), o);
					o += p.inst.count * 16;
				}
			}
			trimmed.add(c);
			const all = near.choose(c);
			if (all) {
				c.bafresh = true;
				return [.../* @__PURE__ */ new Set([...byCell.get(c) ?? [], ...all])];
			}
			borrow?.note(c, c.allModels, byCell.get(c));
			return [...byCell.get(c) ?? []];
		},
		landed(c) {
			if (phase === "done") return;
			c.freedEnd?.();
			c.freedEnd = null;
			if (c.bafter) {
				const f = c.bafter;
				c.bafter = null;
				f();
			} else if (phase === "hold") {
				topCell(c);
				near.landed(c);
			}
			if (waiting.length) placeInsts();
			if (stands.size) sweep();
		},
		/** Whether t shows its coarse copy. The loader leaves such textures' classes alone until they are filled. */
		coarse: (t) => coarse.has(t) || rising.has(t),
		startTex(t) {
			if (phase !== "hold") return false;
			if (!t.blow) return false;
			t.state = LOADING$10;
			t.gen = (t.gen ?? 0) + 1;
			H.read(t.blow, t, (bytes) => {
				const whole = () => {
					t.blow = null;
					if (!t.refs) {
						t.state = IDLE$10;
						t.wait = [];
						return;
					}
					H.startTex(t);
				};
				if (!bytes) return whole();
				const how = {
					mode: H.mode,
					mask: t.mask || 15,
					cut: t.cut,
					want: t.want === "rgba" ? "rgba" : "bc7",
					plain: false
				};
				H.decode({
					type: "tex",
					bytes,
					cls: 0,
					kind: t.kind,
					how
				}, t, (r) => {
					if (!r || r.bitmap) {
						r?.bitmap?.close();
						return whole();
					}
					if (!t.refs) {
						t.state = IDLE$10;
						t.wait = [];
						return;
					}
					const cls = H.moves(t) ? 0 : Math.max(0, H.kept(t));
					if (H.moves(t) || t.mp) t.had = cls;
					H.placed?.(t);
					coarse.add(t);
					stat.coarse++;
					H.emit({
						op: "tex",
						id: t.id,
						cls,
						low: true,
						kind: t.kind,
						users: t.packed ??= Int32Array.from(t.users),
						size: r.size,
						format: r.format,
						buf: r.buf,
						offs: r.offs
					}, r.buf);
					H.settle(t, LIVE$12);
					if (phase === "fill" && !(H.governed && !raised && H.moves(t))) {
						later("tex", 0, (end) => fillTex(t, end));
						pump();
					} else if (phase === "done") free(t);
				});
			});
			return true;
		},
		/** Sends the coarse copy of `t` again where the renderer lost it. False when `t` is not held coarse. */
		restore(t, done) {
			if (rising.has(t)) {
				rising.get(t).push(done);
				return true;
			}
			if (!coarse.has(t) || !t.blow) return false;
			const gen = t.gen = (t.gen ?? 0) + 1;
			rising.set(t, Object.assign([done], {
				begun: true,
				restoring: true
			}));
			restoring++;
			const end = (ok) => {
				const w = rising.get(t) ?? [];
				rising.delete(t);
				restoring--;
				if (!ok && t.gen === gen && t.state === LIVE$12) {
					coarse.delete(t);
					H.unplace?.(t);
					if (t.mp) delete t.mp.bheld;
				}
				for (const f of w) f(ok);
				if (phase === "fill") pump();
			};
			H.read(t.blow, t, (bytes) => {
				if (!bytes) return end(false);
				const how = {
					mode: H.mode,
					mask: t.mask || 15,
					cut: t.cut,
					want: t.want === "rgba" ? "rgba" : "bc7",
					plain: false
				};
				H.decode({
					type: "tex",
					bytes,
					cls: 0,
					kind: t.kind,
					how
				}, t, (r) => {
					if (!r || r.bitmap) {
						r?.bitmap?.close();
						return end(false);
					}
					if (t.gen !== gen || t.state !== LIVE$12) return end(false);
					const cls = H.moves(t) ? 0 : Math.max(0, H.kept(t));
					if (H.moves(t) || t.mp) t.had = cls;
					t.raw = void 0;
					H.emit({
						op: "tex",
						id: t.id,
						cls,
						low: true,
						kind: t.kind,
						users: t.packed ??= Int32Array.from(t.users),
						size: r.size,
						format: r.format,
						buf: r.buf,
						offs: r.offs
					}, r.buf);
					end(true);
				});
			});
			return true;
		},
		/** The loader wants to reload t. Returns true when that is taken over here. */
		reloading(t, done) {
			if (rising.has(t)) {
				if (rising.get(t).begun) {
					rising.get(t).push(done);
					return true;
				}
				rising.get(t).begun = true;
				return false;
			}
			if (!coarse.has(t)) return false;
			if (phase === "hold" && !t.texLost) {
				if (t.mp) t.mp.bheld = true;
				queueMicrotask(done);
				return true;
			}
			fillTex(t, done);
			return true;
		},
		startModel(m) {
			if (phase !== "hold") {
				m.bgot = null;
				return false;
			}
			const ks = near.model(m.id) ? new Set(near.some(m.id) ? [...byModel.get(m) ?? [], ...near.some(m.id)] : m.levels.keys()) : byModel.get(m);
			if (!ks) return false;
			m.state = LOADING$10;
			m.tex = [];
			m.bgot = /* @__PURE__ */ new Set();
			m.bseen = null;
			m.bgen = (m.bgen ?? 0) + 1;
			if (ks.size < m.levels.length) partial.add(m);
			loadLevels(m, [...ks], () => {
				if (waiting.length) placeInsts();
				if (phase === "fill" && partial.has(m) && !m.bafter) {
					later("geo", 0, (end) => fillModel(m, end));
					pump();
				}
				topModel(m);
			}, true);
			return true;
		},
		borrow: (r) => borrow?.before(r),
		gone(r) {
			if (coarse.delete(r)) {
				H.unplace?.(r);
				r.bgoal = void 0;
				if (r.mp) delete r.mp.bheld;
			}
			if (partial.delete(r) || r.bgot) {
				r.bgot = null;
				r.bgen = (r.bgen ?? 0) + 1;
			}
		},
		owesModel: (m, k) => !!m.bmore || partial.has(m) && (!m.bgot?.has(k) || !queue.some((q) => q.at === m)),
		stopped(c) {
			trimmed.delete(c);
			c.binst = null;
			if (c.bafter) {
				const f = c.bafter;
				c.bafter = null;
				f();
			}
			c.freedEnd?.();
			c.freedEnd = null;
			near.stopped(c);
			for (const t of [...stands.values()]) if (t.c === c || t.coarse === c || t.fine === c) dropStand(t);
		},
		capped: (c) => phase === "hold" && !byCell.has(c) && !close.has(c) && near.capped(c),
		pending() {
			if (phase === "done") return 0;
			return busy + (phase === "fill" ? queue.length + fly.tex + fly.geo + fly.cell : Math.max(near.owed(), near.on && close.left() ? 1 : 0));
		},
		/** The real opening cameras. */
		look(more) {
			if (phase !== "hold") return;
			eyes = eyes.concat(more);
			choose();
			for (const c of trimmed) topCell(c);
			for (const m of [...partial]) topModel(m);
			placeInsts();
			H.plan();
		},
		release() {
			if (phase !== "hold") return;
			near.end();
			close.release();
			phase = "fill";
			fill.phase("fill");
			const rank = /* @__PURE__ */ new Map();
			const mark = (o, d) => rank.set(o, Math.min(rank.get(o) ?? 1e400, d));
			const where = /* @__PURE__ */ new Map();
			for (const c of H.cells) {
				const d = wallDist(c);
				for (const g of c.list) mark(H.texs[g], d);
				for (const id of c.allModels ?? []) {
					const m = H.models[id];
					where.set(m, Math.min(where.get(m) ?? 1e400, d));
					for (const g of m.tex) mark(H.texs[g], d);
				}
			}
			for (const t of stands.values()) if (t.kind === "group") mark(t.fine, -1e3 + (t.fine.walls || t.fine.wallBoxes ? wallDist(t.fine) : dist(t.exact[0], t.exact[1])));
			else mark(t.fine.m, -1e3 + wallDist(t.c));
			if (H.governed) {
				for (const c of H.cells) if (c.state === IDLE$10 && !byCell.has(c) && (near.ahead(c) || dist(c.x, c.z0) - c.half * 1.5 < c.reach + cfg.margin)) {
					stat.held++;
					later("none", close.has(c) ? -1e3 + wallDist(c) : wallDist(c) + 200, (end) => end(), c);
				}
			} else for (const c of H.cells) {
				if (c.state !== IDLE$10 || byCell.has(c)) continue;
				const d = Math.max(0, dist(c.x, c.z0) - c.half);
				if (d >= c.reach + cfg.margin) continue;
				stat.held++;
				c.bqueued = true;
				later("cell", rank.get(c) ?? d + 200, (end) => {
					c.bqueued = false;
					c.freedEnd = end;
					queueMicrotask(() => {
						if (c.state !== LOADING$10) {
							c.freedEnd = null;
							end();
						}
					});
				}, c);
			}
			for (const m of partial) later("geo", rank.get(m) ?? (where.get(m) ?? 500) + 100, (end) => fillModel(m, end), m);
			for (const c of trimmed) later("geo", wallDist(c) + 300, (end) => fillCell(c, end), c);
			for (const t of coarse) {
				if (H.governed && H.moves(t)) {
					later("none", 300, (end) => end(), t);
					continue;
				}
				const gain = t.bgoal ?? H.kept(t), d = t.bspots ? 2e3 / (1 + demand(t) * 20) : rank.get(t) ?? 400;
				later("tex", gain > 0 ? d / (1 + gain * .5) : 1e5 + d, (end) => fillTex(t, end), t);
			}
			queue.sort((a, b) => a.rank - b.rank);
			const known = queue.filter((q) => q.at).map((q) => [q.at, q.rank]);
			if (H.governed) {
				queue = queue.filter((q) => q.kind !== "none");
				fill.defer();
				H.plan();
				foresee(known.filter(([r]) => r.type === "tex" || r.levels || r.state !== IDLE$10));
			} else foresee(known);
			pump();
		}
	};
}
/** hookPlan, with the records first pointed at their places in a laid-out build. */
function hookPlan(make, cfg, F, H) {
	if (cfg.only) return {
		W: F,
		begin(layers) {
			relocate(cfg.only, cfg.only.base, H, layers);
			return null;
		},
		message: () => false
	};
	const K = hookPlan$1(make, cfg, F, H), begin = K.begin;
	if (cfg.index.layout) K.begin = (layers) => {
		relocate(cfg.index.layout, cfg.base, H, layers);
		return begin(layers);
	};
	return K;
}
/** Worker, before the governor is made. Adjusts its config B in place. */
function leanPlan(P, B, texs) {
	if (P.pack) for (const t of texs) t.want ||= "bc7";
	if (!P.halve) return;
	B.tex *= 4;
	B.whole *= 4;
	B.part = false;
	if (B.chunk > 1) B.chunk *= 4;
}
/** The class that holds `texels` across, never above `full`. */
const pick = (texels, full) => Math.min(full, classOf(texels));
// mips-plan.js
const alias = /* @__PURE__ */ new Map();
/** Dedupe key of a texture entry. Entries of one source always stay together. */
function keyOf$2(a0,a1,a2){return (__bc3.h=1,__bc3.c[0])(a0,a1,a2)}
/** Records the plan of entry `t` on loader texture `g`. */
function note(g, t) {
	if (g.cls < 0) return;
	const m = t.mips;
	if (!g.mp) g.mp = {
		need: 0,
		where: [],
		to: 0,
		base: 0,
		up: false
	};
	if (!m) {
		g.mp.need = 1e400;
		g.mp.to = g.mp.base = 3;
		return;
	}
	g.mp.need = Math.max(g.mp.need, m.need);
	g.mp.to = g.mp.base = Math.max(g.mp.to, m.cls);
	for (const v of m.where) g.mp.where.push(v);
}
/** Class to keep of a texture. */
const kept = (g) => g.mp && g.cls >= 0 ? Math.min(g.cls, g.mp.to) : g.cls;
/** Cuts `drop` top levels off an encoded chain. */
function trim(c, drop) {
	if (!drop || !c) return c;
	const o = c.offs[drop];
	return {
		...c,
		buf: c.buf.slice(o),
		offs: c.offs.slice(drop).map((v) => v - o),
		...c.spare && { spare: trim(c.spare, drop) }
	};
}
/** Brings a decoded result down to class `to`. */
async function fit(r, to) {
	if (!(to >= 0) || to >= r.cls) return r;
	const e = CLASSES[to];
	if (r.bitmap) {
		const b = await createImageBitmap(r.bitmap, {
			premultiplyAlpha: "none",
			colorSpaceConversion: "none",
			resizeWidth: e,
			resizeHeight: e,
			resizeQuality: "high"
		});
		r.bitmap.close();
		return {
			...r,
			cls: to,
			bitmap: b,
			size: e * e * 4
		};
	}
	const c = trim(r, r.cls - to);
	return {
		...c,
		cls: to,
		size: c.buf.byteLength
	};
}
/**
* H: { texs, live(t), reload(t, done), changed() }.
* While moving, textures only rise, so a camera at the edge of the route does not thrash.
* A settling call (`reset`) also gives back what the new view does not need.
*/
function promoter(H) {
	let flying = 0, raised = 0;
	const queue = [];
	const off = (t) => t.mp && !t.mp.owed && !t.mp.bheld && H.live(t) && t.had !== kept(t);
	const ask = (t) => {
		if (!t.mp.up) {
			t.mp.up = true;
			queue.push(t);
		}
	};
	const pump = () => {
		while (flying < 12 && queue.length) {
			const t = queue.shift();
			t.mp.up = false;
			if (!off(t) || t.mp.busy) continue;
			flying++;
			raised++;
			t.mp.busy = true;
			H.reload(t, () => {
				flying--;
				t.mp.busy = false;
				if (off(t)) ask(t);
				pump();
				H.changed();
			});
		}
	};
	return {
		pending: () => flying + queue.length,
		raised: () => raised,
		/** After a load that began before the demand changed. */
		settle(t) {
			if (off(t)) {
				ask(t);
				pump();
			}
		},
		raise({ scale, kept, zoom, at, dir, cone, focal, reset }) {
			for (const t of H.texs) {
				const p = t.mp;
				if (!p || p.need === 1e400) continue;
				p.base = Math.max(p.base, pick(p.need * (kept ?? scale), t.cls));
				let to = kept === void 0 ? p.base : Math.max(p.base, pick(p.need * scale, t.cls));
				if (at) {
					const w = p.where;
					let want = p.need * zoom;
					for (let i = 0; i < w.length; i += 6) {
						const x = w[i] - at[0], y = w[i + 1] - at[1], z = w[i + 2] - at[2], c = Math.hypot(x, y, z), r = w[i + 3], d = Math.max(1, c - r);
						if (d > w[i + 5]) continue;
						if (c > r && Math.acos(Math.max(-1, Math.min(1, (x * dir[0] + y * dir[1] + z * dir[2]) / c))) > cone + Math.asin(r / c)) continue;
						want = Math.max(want, w[i + 4] * focal / d);
					}
					to = Math.max(to, pick(want, t.cls));
				}
				if (!reset) to = Math.max(to, p.to);
				if (to === p.to) continue;
				p.to = to;
				if (off(t)) ask(t);
			}
			pump();
			H.changed();
		}
	};
}
const TILE$1 = 8, STRAY$2 = 300, GRID$1 = 128, LIVE$11 = 2, FAILED$5 = 3;
const square$1 = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
const boxGap = (b, x, z) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));
const grow$1 = (b, x, z) => {
	if (x < b[0]) b[0] = x;
	if (z < b[1]) b[1] = z;
	if (x > b[2]) b[2] = x;
	if (z > b[3]) b[3] = z;
};
const empty = () => [
	1e400,
	1e400,
	-1e400,
	-1e400
];
/** Whether the landing added `c` as a middle level. */
const isLandMid = (c) => !!c.landMid;
const ordinary = (c) => !!c && c.layer.owns && c.layer.kind === "buildings" && !c.layer.named && !c.layer.empty && !c.part && !c.side && c.role === "level";
/** key -> { box, tiles } of the buildings of a decoded cell. Stray triangles are left out. */
function wallsIn(parts, objects) {
	const of = [], out = /* @__PURE__ */ new Map();
	for (const [k, a, n] of objects ?? []) for (let i = a; i < a + n; i++) of[i] = k;
	let first = 0;
	for (const p of parts ?? []) {
		const n = p.cluster?.count ?? 0;
		if (!n || !p.buf?.byteLength) {
			first += n;
			continue;
		}
		const cf = new Float32Array(p.buf, p.cluster.off, n * 12), cu = new Uint32Array(p.buf, p.cluster.off, n * 12);
		const vf = new Float32Array(p.buf, p.vert.off, p.vert.count * 8), I = new Uint32Array(p.buf, p.index.off, p.index.count);
		for (let k = 0; k < n; k++) {
			const key = of[first + k], t = k * 12;
			if (key === void 0 || (cu[t + 7] & 3) === 3) continue;
			let w = out.get(key);
			if (!w) out.set(key, w = {
				box: empty(),
				tiles: /* @__PURE__ */ new Map()
			});
			const ax = cf[t + 10], az = cf[t + 11];
			for (let j = cu[t + 4], end = j + cu[t + 5]; j < end; j += 3) {
				const b = empty();
				for (let v = 0; v < 3; v++) {
					const a = (cu[t + 6] + I[j + v]) * 8;
					grow$1(b, vf[a], vf[a + 2]);
				}
				const x = (b[0] + b[2]) / 2, z = (b[1] + b[3]) / 2;
				if (!(Math.hypot(x - ax, z - az) < STRAY$2)) continue;
				const q = Math.floor(x / TILE$1) * 4096 + Math.floor(z / TILE$1);
				let tile = w.tiles.get(q);
				if (!tile) w.tiles.set(q, tile = empty());
				grow$1(tile, b[0], b[1]);
				grow$1(tile, b[2], b[3]);
				grow$1(w.box, b[0], b[1]);
				grow$1(w.box, b[2], b[3]);
			}
		}
		first += n;
	}
	return new Map([...out].filter(([, w]) => w.tiles.size).map(([k, w]) => [k, {
		box: w.box,
		tiles: [...w.tiles.values()]
	}]));
}
/** Metres to the walls of a building, or Infinity beyond `most`. */
function buildingGap(w, x, z, most = 1e400) {
	if (boxGap(w.box, x, z) > most) return 1e400;
	let d = 1e400;
	for (const b of w.tiles) {
		const g = boxGap(b, x, z);
		if (g < d) d = g;
	}
	return d > most ? 1e400 : d;
}
const seen = /* @__PURE__ */ new WeakMap();
let learned = 0;
coverDecoded((c, parts) => {
	const k = coverOf()?.cells[c.id];
	if (!ordinary(k) || k.coarse.length) return;
	try {
		seen.set(c, wallsIn(parts, c.coverTagged?.objects ?? c.tagged?.objects ?? k.e.objects));
	} catch {
		seen.set(c, /* @__PURE__ */ new Map());
	}
	learned++;
});
/** I: the cover index. cells: the loader's cells. */
function landMids(I, cells) {
	const grid = /* @__PURE__ */ new Map(), mids = /* @__PURE__ */ new Set(), roots = /* @__PURE__ */ new Set();
	for (const o of I.ownerKeys.values()) {
		const ranks = /* @__PURE__ */ new Map();
		for (const id of o.cells) {
			const c = I.cells[id];
			if (!ordinary(c) || !cells[id]) continue;
			if (!ranks.has(c.rank)) ranks.set(c.rank, []);
			ranks.get(c.rank).push(cells[id]);
		}
		const levels = [...ranks.keys()].sort((a, b) => a - b).map((r) => ranks.get(r));
		if (levels.length < 3) continue;
		const b = {
			key: o.key,
			fine: levels[0],
			mid: levels[1],
			roots: levels.at(-1)
		};
		for (const c of b.mid) mids.add(c);
		for (const c of b.roots) roots.add(c);
		const seen = /* @__PURE__ */ new Set();
		for (const c of b.fine) {
			const reach = c.half + 75 + 80;
			for (let i = Math.floor((c.x - reach) / GRID$1); i <= Math.floor((c.x + reach) / GRID$1); i++) for (let j = Math.floor((c.z0 - reach) / GRID$1); j <= Math.floor((c.z0 + reach) / GRID$1); j++) {
				const k = i * 4096 + j;
				if (seen.has(k)) continue;
				seen.add(k);
				if (!grid.has(k)) grid.set(k, []);
				grid.get(k).push(b);
			}
		}
	}
	function gap(b, x, z) {
		let w = 1e400, known = false;
		for (const c of b.roots) {
			const walls = seen.get(c)?.get(b.key);
			if (!walls) continue;
			known = true;
			w = Math.min(w, buildingGap(walls, x, z, 75));
		}
		if (known) return w;
		if (b.roots.some((c) => c.state !== FAILED$5 && c.state !== LIVE$11 && !seen.has(c))) return 1e400;
		let d = 1e400;
		for (const c of b.fine) {
			const w = c.wallBoxes;
			if (!w?.length) {
				d = Math.min(d, square$1(c, x, z));
				continue;
			}
			for (let i = 0; i < w.length; i += 4) d = Math.min(d, boxGap([
				w[i],
				w[i + 1],
				w[i + 2],
				w[i + 3]
			], x, z));
		}
		return d;
	}
	const added = /* @__PURE__ */ new WeakMap();
	let on = null, seenAt = 0, longAt = "";
	const seenNow = () => {
		let n = learned;
		for (const c of roots) if (c.state === FAILED$5) n++;
		return n;
	};
	const longOf = (long, x, z) => long ? new Set(long.landing(x, z).keys()) : /* @__PURE__ */ new Set();
	/** Adds to `close` the middle levels of generated buildings near (x, z) that nothing waits for. */
	function add(close, x, z, due, skip, had, coarse) {
		const want = /* @__PURE__ */ new Map();
		for (const b of grid.get(Math.floor(x / GRID$1) * 4096 + Math.floor(z / GRID$1)) ?? []) {
			if (b.fine.every((c) => close.has(c) || skip.has(c.id) || c.state === LIVE$11)) continue;
			if (b.mid.some((c) => c.state === FAILED$5 || !due(c))) continue;
			const d = gap(b, x, z);
			if (d > 75) continue;
			for (const c of b.mid) if (!close.has(c) && !coarse?.has(c) && !skip.has(c.id) && !(want.get(c) <= d)) want.set(c, d);
		}
		const more = [...want.keys()].sort((a, b) => want.get(a) - want.get(b)).slice(0, Math.max(0, 4 - had.length));
		for (const c of more) close.add(c);
		return more;
	}
	const mark = (list) => {
		for (const c of mids) c.landMid = false;
		for (const c of list) c.landMid = true;
	};
	return {
		/** [building, metres from its walls] of the generated buildings near (x, z). */
		around: (x, z) => (grid.get(Math.floor(x / GRID$1) * 4096 + Math.floor(z / GRID$1)) ?? []).map((b) => [b, gap(b, x, z)]).filter(([, d]) => d <= 75),
		/** Adds the middle levels to the landing set `close`. `long` is the wait for long buildings, where there is one. */
		of: (close) => added.get(close)?.list ?? [],
		add(close, x, z, due, long, coarse) {
			const skip = longOf(long, x, z), list = add(close, x, z, due, skip, [], coarse);
			added.set(close, {
				list,
				due,
				x,
				z,
				long,
				coarse,
				seenAt: seenNow(),
				longAt: [...skip].join()
			});
			mark(on ? [...on.list, ...list] : list);
			return list;
		},
		/** The landing that waits for `close` began. */
		begin(close, st) {
			on = added.get(close) ?? null;
			if (!on) return;
			on.close = close;
			mark(on.list);
			for (const c of on.list) if (!st.ids.includes(c.id)) st.ids.push(c.id);
			seenAt = on.seenAt;
			longAt = on.longAt;
			st.mids = on.list.length;
		},
		/** Takes in walls learned since. Cells that long buildings took in are left to them. Returns whether it changed. */
		follow(close, set, st) {
			if (!on || on.close !== close) return false;
			const skip = longOf(on.long, on.x, on.z), key = [...skip].join();
			const now = seenNow();
			if (seenAt === now && longAt === key) return false;
			seenAt = now;
			longAt = key;
			const own = on.list.filter((c) => !skip.has(c.id));
			const more = add(close, on.x, on.z, on.due, skip, own, on.coarse);
			for (const c of more) {
				set.push(c);
				st.ids.push(c.id);
			}
			on.list = on.list.concat(more);
			mark(on.list);
			st.close = close.size;
			st.mids = on.list.length;
			return more.length > 0;
		}
	};
}
/** Behind landmarks with nothing drawn, and ahead of the governor's own order. */
const FIRST$6 = -20.39, LAST = -20.34;
/** The same behind the choices of near-arrive.js, inside its shared band. */
const SHARED = -20.43, SHARED_LAST = -20.405;
/** Metres within which trees, props and road are hurried too, and how many of their cells go first. */
const STREET$1 = 60, AHEAD$2 = 6, IDLE$9 = 0, LOADING$9 = 1, LIVE$10 = 2, FAILED$4 = 3;
const SCENERY = /trees|furn|detail|signs|prop|veg|shrub|plant/;
const square = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
/** `landing()` is the landing of mqlod-land.js. */
const landAfter = (govern, landing, clock = () => performance.now() / 1e3) => (H, B, cfg, opening = () => null) => {
	const I = coverOf();
	if (H.mqkeep || !I || !cfg.homehop?.layers) return govern(H, B, cfg, opening);
	const { cells, texs } = H, prio = /* @__PURE__ */ new Map(), done = /* @__PURE__ */ new Set(), got = /* @__PURE__ */ new Set(), st = {
		hurried: 0,
		ready: 0,
		flying: 0,
		ids: [],
		ahead: [],
		ms: 0
	};
	const street = I.cells.filter((c) => !c.shade && !c.layer.owns && (c.layer.ground || SCENERY.test(c.layer.name ?? ""))).map((c) => cells[c.id]).filter(Boolean);
	const X = landMids(I, cells);
	let n = 0, at = null, since = 0, timer = 0, planned = 0, lifted = /* @__PURE__ */ new Map(), owedAny = false;
	const ready = (c) => c.state === LIVE$10 && coverReady(c.id);
	const live = () => !!at && !H.booting() && !landing()?.on && !opening()?.holding;
	const lift = (c) => {
		const p = prio.get(c);
		if (p !== void 0 && p < c.prio && live()) c.prio = p;
	};
	const marked = /* @__PURE__ */ new Set();
	const mark = (c) => {
		if (G.stats.arrive) return;
		for (const o of [
			c,
			...(c.list ?? []).map((i) => texs[i]),
			...(c.tex ?? []).map((i) => texs[i])
		]) if (o) {
			o.afterLand = true;
			marked.add(o);
			if (o.earlyBy) {
				o.earlyBy.afterLand = true;
				marked.add(o.earlyBy);
			}
		}
	};
	const views = /* @__PURE__ */ new WeakMap(), NONE = {};
	function view() {
		const O = opening();
		if (!prio.size || !live()) return O;
		const k = O ?? NONE;
		let v = views.get(k);
		if (!v) {
			v = Object.create(k);
			v.prio = (c) => {
				const a = O?.prio?.(c) ?? null, b = live() ? prio.get(c) : void 0;
				return b === void 0 ? a : a === null ? b : Math.min(a, b);
			};
			views.set(k, v);
		}
		return v;
	}
	const again = () => {
		if (timer || !cfg.homehop.plan) return;
		timer = setTimeout(() => {
			timer = 0;
			if (!at) return;
			if (clock() - planned > .25) cfg.homehop.plan();
			else again();
		}, 300);
		timer.unref?.();
	};
	const G = govern({
		...H,
		start(c) {
			lift(c);
			if (prio.has(c)) mark(c);
			const r = H.start(c);
			if (prio.has(c)) {
				lift(c);
				H.hurry(c);
				mark(c);
			}
			return r;
		},
		hurry(c) {
			lift(c);
			return H.hurry(c);
		}
	}, B, cfg, view);
	G.stats.after = st;
	const inner = G.nearPrio;
	G.nearPrio = (c) => {
		const a = inner?.(c), b = live() ? prio.get(c) : void 0;
		return a === void 0 ? b : b === void 0 ? a : Math.min(a, b);
	};
	const { plan, ready: landed } = G;
	G.ready = (c) => {
		landed(c);
		if (prio.has(c)) again();
	};
	function settle() {
		const now = /* @__PURE__ */ new Map();
		const mark = (o, p) => {
			if (o && (o.state === LOADING$9 || o.state === void 0) && !(now.get(o) <= p)) now.set(o, p);
		};
		for (const [c, p] of prio) {
			if (c.state !== LOADING$9) continue;
			const q = Math.min(p, c.prio);
			for (const i of c.list ?? []) {
				mark(texs[i], q);
				mark(texs[i]?.earlyBy, q);
			}
			for (const i of c.tex ?? []) mark(texs[i], q);
		}
		for (const o of marked) if (!now.has(o) && !prio.has(o)) {
			o.afterLand = false;
			marked.delete(o);
		}
		for (const [o, p] of lifted) if (o.state !== LIVE$10 && Math.abs(o.prio - p) < 1e-6) {
			const q = now.get(o) ?? -20;
			if (q > o.prio) o.prio = q;
		}
		for (const [o, p] of now) if (o.prio > p) o.prio = p;
		for (const c of prio.keys()) mark(c);
		lifted = now;
	}
	function letGo() {
		for (const [c, p] of prio) if (c.state === LOADING$9 && Math.abs(c.prio - p) < 1e-6) c.prio = -20;
		prio.clear();
		settle();
		at = null;
		st.flying = 0;
		st.ids = [];
		st.ahead = [];
	}
	function choose(x, z) {
		const O = opening(), shared = !!G.stats.arrive, from = shared ? SHARED : FIRST$6, to = shared ? SHARED_LAST : LAST;
		const list = X.around(x, z).filter(([, d]) => d <= 75).sort((a, b) => a[1] - b[1]);
		prio.clear();
		let flying = 0;
		owedAny = false;
		for (const [b, d] of list) {
			if (b.fine.every(ready)) {
				for (const c of b.fine) if (done.has(c) && !got.has(c)) {
					got.add(c);
					st.ready++;
				}
				continue;
			}
			if (b.fine.some((c) => c.state === FAILED$4 || G.nearYields?.(c) || O?.holds?.(c))) continue;
			if (!b.fine.every((c) => c.state !== IDLE$9 || G.wants(c, x, z))) continue;
			const owed = b.fine.filter((c) => !ready(c) && !prio.has(c));
			if (!owed.length) continue;
			const fresh = owed.filter((c) => !done.has(c));
			if (flying >= (shared ? 2 : 3) || fresh.length && done.size + fresh.length > 6) continue;
			const p = from + (to - from) * d / 75;
			for (const c of owed) {
				if (!done.has(c)) {
					done.add(c);
					st.hurried++;
				}
				prio.set(c, p);
				if (c.state !== LIVE$10) flying++;
				owedAny = true;
			}
		}
		st.flying = flying;
		const ids = [...prio.keys()].map((c) => c.id);
		st.ids = ids;
		if (!owedAny || shared) return;
		const near = [];
		for (const c of street) {
			if (c.state === LIVE$10 || c.state === FAILED$4) continue;
			const d = square(c, x, z);
			if (d <= STREET$1 && G.wants(c, x, z)) near.push([c, d]);
		}
		near.sort((a, b) => a[1] - b[1]);
		const ahead = [];
		near.forEach(([c, d], i) => {
			prio.set(c, (i < AHEAD$2 ? -20.42 : -20.33) + .02 * d / STREET$1);
			if (i < AHEAD$2) ahead.push(c.id);
			else st.ids.push(c.id);
		});
		st.ids = ahead.concat(st.ids);
	}
	G.plan = (px, py, pz, vx, vz, t, o) => {
		const L = landing();
		if (L?.on || H.booting()) {
			if (at) letGo();
			return plan(px, py, pz, vx, vz, t, o);
		}
		const now = clock();
		if ((L?.st.landings ?? 0) > n) {
			n = L.st.landings;
			at = [px, pz];
			since = now;
			done.clear();
			got.clear();
		}
		if (!at) return plan(px, py, pz, vx, vz, t, o);
		if (now - since > 15 || Math.hypot(px - at[0], pz - at[1]) > 60) {
			letGo();
			return plan(px, py, pz, vx, vz, t, o);
		}
		const t0 = performance.now();
		planned = now;
		const was = new Map(prio);
		choose(px, pz);
		for (const [c, p] of was) if (!prio.has(c) && c.state === LOADING$9 && Math.abs(c.prio - p) < 1e-6) c.prio = -20;
		const t1 = performance.now();
		const r = plan(px, py, pz, vx, vz, t, o);
		const t2 = performance.now();
		for (const c of prio.keys()) if (c.state === LOADING$9) {
			lift(c);
			H.hurry(c);
		}
		const ahead = [];
		for (const c of H.active) if (c.state !== IDLE$9 && !prio.has(c) && !ready(c) && (c.prio < -20.43 || c.prio < -20.39 && !G.stats.arrive || c.prio <= -19.97 && G.stats.arrive)) ahead.push(c.id);
		st.ahead = ahead;
		settle();
		if (owedAny) opening()?.escape?.();
		if (owedAny) again();
		else letGo();
		st.ms += t1 - t0 + performance.now() - t2;
		return r;
	};
	return G;
};
/** Wraps the governor that `wrap` makes. */
const afterLandings = (wrap, landing) => (make, ...rest) => wrap(landAfter(make, landing), ...rest);
/** The decode queue to serve next. Textures of hurried buildings go ahead of geometry that can wait. */
function decodeSoon(geoQ, texQ) {
	if (!geoQ.length) return texQ;
	if (!texQ.length) return geoQ;
	let t = 1e400;
	for (const j of texQ) if (j.owner.prio < t) t = j.owner.prio;
	if (!(t < -20.05)) return geoQ;
	let mine = false;
	for (const j of texQ) if (j.owner.afterLand && j.owner.prio <= t) mine = true;
	if (!mine) return geoQ;
	for (const j of geoQ) if (j.owner.prio <= t) return geoQ;
	return texQ;
}
const OPEN = 1e9;
const SLOTS$1 = [
	"color",
	"normal",
	"orm",
	"emissive"
];
/** Share of the mapped area allowed to be stretched further than the value kept. */
const STRAY$1 = .02;
const BINS = 96, LOW = -6, PER = 8;
const binOf = (s) => Math.max(0, Math.min(95, Math.ceil((Math.log2(s) - LOW) * PER)));
const valOf = (b) => 2 ** (b / PER + LOW);
/** What measuring needs of a layer's materials. `map` turns local texture indices into global ones. */
function materials(a0,a1){return (__bc3.h=1,__bc3.c[1])(a0,a1)}
const step = (d) => d <= 0 ? 0 : d >= 1e5 ? 255 : 1 + Math.round(Math.log2(d + 1) * 1.5);
var Rows = class {
	constructor(grid) {
		this.grid = grid;
		this.map = /* @__PURE__ */ new Map();
	}
	at(id, x, z, near, far, gx, gz) {
		const G = this.grid, n = step(near), f = step(far);
		const cell = G ? (Math.floor(x / G) & 1023) << 10 | Math.floor(z / G) & 1023 : 0;
		const key = (id * 1048576 + cell) * 4096 + (n & 63) * 64 + (f & 63);
		let r = this.map.get(key);
		if (!r) this.map.set(key, r = {
			id,
			b: [
				1e400,
				1e400,
				1e400,
				-1e400,
				-1e400,
				-1e400
			],
			near,
			far,
			gx,
			gz,
			bins: new Float32Array(BINS),
			sum: 0,
			top: 0
		});
		else if (n || f < 255) {
			const d = Math.hypot(gx - r.gx, gz - r.gz);
			r.near = Math.min(r.near, Math.max(0, near - d));
			r.far = Math.max(r.far, far + d);
		}
		return r;
	}
	grow(r, x0, y0, z0, x1, y1, z1) {
		const b = r.b;
		if (x0 < b[0]) b[0] = x0;
		if (y0 < b[1]) b[1] = y0;
		if (z0 < b[2]) b[2] = z0;
		if (x1 > b[3]) b[3] = x1;
		if (y1 > b[4]) b[4] = y1;
		if (z1 > b[5]) b[5] = z1;
	}
	done() {
		const out = new Float32Array(this.map.size * 12);
		let o = 0;
		for (const r of this.map.values()) {
			let acc = 0, k = r.top;
			for (; k > 0; k--) {
				acc += r.bins[k];
				if (acc >= r.sum * STRAY$1) break;
			}
			out[o] = r.id;
			out.set(r.b, o + 1);
			out[o + 7] = valOf(k);
			out[o + 8] = r.near;
			out[o + 9] = Math.min(r.far, OPEN);
			out[o + 10] = r.gx;
			out[o + 11] = r.gz;
			o += 12;
		}
		return out;
	}
};
/** Adds the rows of instanced models to a cell's own. `levels(i)` lists { near, far, rows } of local model i. */
function place(rows, inst, levels, grid) {
	if (!inst.length) return rows;
	const R = new Rows(grid);
	for (let i = 0; i < inst.length; i += 7) {
		const x = inst[i], y = inst[i + 1], z = inst[i + 2], s = inst[i + 3];
		for (const l of levels(inst[i + 4]) ?? []) {
			const L = l.rows;
			if (!L) continue;
			for (let o = 0; o < L.length; o += 12) {
				const near = Math.max(inst[i + 5], l.near, L[o + 8]), far = Math.min(inst[i + 6], l.far > 0 ? l.far : OPEN, L[o + 9]);
				if (near >= far) continue;
				const r = Math.hypot(Math.max(-L[o + 1], L[o + 4], 0), Math.max(-L[o + 3], L[o + 6], 0)) * s;
				const e = R.at(L[o], x, z, near, far, x, z);
				R.grow(e, x - r, y + L[o + 2] * s, z - r, x + r, y + L[o + 5] * s, z + r);
				const k = binOf(L[o + 7] * s);
				e.bins[k] += r * r + .01;
				e.sum += r * r + .01;
				if (k > e.top) e.top = k;
			}
		}
	}
	const more = R.done(), out = new Float32Array(rows.length + more.length);
	out.set(rows);
	out.set(more, rows.length);
	return out;
}
/** The textures rows name and the box around them. */
function index(R) {
	const ids = /* @__PURE__ */ new Set(), b = [
		1e400,
		1e400,
		-1e400,
		-1e400
	];
	for (let o = 0; o < R.length; o += 12) {
		ids.add(R[o]);
		b[0] = Math.min(b[0], R[o + 1]);
		b[1] = Math.min(b[1], R[o + 3]);
		b[2] = Math.max(b[2], R[o + 4]);
		b[3] = Math.max(b[3], R[o + 6]);
	}
	return {
		R,
		ids: Int32Array.from(ids),
		b,
		w: new Float32Array(ids.size),
		h: new Float32Array(ids.size),
		s: new Float32Array(ids.size),
		x: NaN,
		z: NaN,
		y: NaN
	};
}
const CLOSE$1 = 1.5, LEAD = 16;
/**
* Largest stretch over distance per texture, into `want` along the way from (x, z) by (ax, az) and into `here` from
* (x, z) alone. Multiplied by the focal length in pixels this is texels across.
*/
function scan(R, x, y, z, ax, az, want, here, seen) {
	const len2 = ax * ax + az * az;
	for (let o = 0; o < R.length; o += 12) {
		const id = R[o], s = R[o + 7];
		const x0 = R[o + 1], y0 = R[o + 2], z0 = R[o + 3], x1 = R[o + 4], y1 = R[o + 5], z1 = R[o + 6];
		const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0, dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0;
		const d = Math.max(CLOSE$1, Math.sqrt(dx * dx + dy * dy + dz * dz));
		const near = R[o + 8] * .92, far = R[o + 9] * 1.08, banded = near > 0 || far < 1e9;
		const g = banded ? Math.hypot(x - R[o + 10], z - R[o + 11]) : 0;
		let v = 0;
		if (!banded || g >= near && g < far) {
			v = s / d;
			if (v > here[id]) here[id] = v;
			if (seen) {
				const w = x1 - x0, h = y1 - y0, l = z1 - z0;
				seen[id] += Math.min(1, (w * h + h * l + w * l) / (4 * d * d)) + .02;
			}
		} else if (g >= near - LEAD && g < far + LEAD) v = s / d;
		if (len2 > 0) {
			let t = (((x0 + x1) / 2 - x) * ax + ((z0 + z1) / 2 - z) * az) / len2;
			t = t < 0 ? 0 : t > 1 ? 1 : t;
			const px = x + ax * t, pz = z + az * t;
			const qx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0, qz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0;
			const e = s / Math.max(CLOSE$1, Math.sqrt(qx * qx + dy * dy + qz * qz));
			if (e > v) {
				if (!banded) v = e;
				else {
					const g1 = Math.hypot(x + ax - R[o + 10], z + az - R[o + 11]), gm = Math.hypot(px - R[o + 10], pz - R[o + 11]);
					if (Math.max(g, g1) >= near - LEAD && Math.min(g, g1, gm) < far + LEAD) v = e;
				}
			}
		}
		if (v > want[id]) want[id] = v;
	}
}
/** A texture's spots, seven numbers each, or null without any. A flat list is read six numbers a spot. */
function spotsOf(a0){return (__bc3.h=1,__bc3.c[2])(a0)}
/** Most metres of look-ahead taken off a spot's distance in every direction. */
const LEADMAX = 20;
/**
* Demand of one texture's spots, as stretch over distance. Returns [ahead, here, seen]: `ahead` also covers the way
* (ax, az) the eye is travelling; `seen` weighs how much of the view the texture covers and whether it lies in front.
*/
function spotDemand(S, x, y, z, lead, fx, fz, out, ax = 0, az = 0) {
	let a = 0, h = 0, seen = 0;
	const len2 = ax * ax + az * az;
	for (let i = 0; i < S.length; i += 7) {
		const dx = S[i] - x, dy = S[i + 1] - y, dz = S[i + 2] - z, r = S[i + 3], s = S[i + 4], far = S[i + 5], near = S[i + 6];
		const c = Math.sqrt(dx * dx + dy * dy + dz * dz), d = Math.max(1, c - r);
		if (d <= far) {
			const v = s / Math.max(near, d);
			if (v > h) h = v;
			const cover = Math.min(1, r * r / Math.max(1, c * c)) + .02, front = c <= r || dx * fx + dz * fz > -.2 * c ? 1 : .5;
			seen += cover * front;
		}
		let e = Math.max(1, d - Math.min(lead, LEADMAX, d / 4));
		if (len2 > 0) {
			let t = (dx * ax + dz * az) / len2;
			t = t < 0 ? 0 : t > 1 ? 1 : t;
			const qx = dx - ax * t, qz = dz - az * t, q = Math.max(1, Math.sqrt(qx * qx + dy * dy + qz * qz) - r);
			if (q < e) e = q;
		}
		if (e <= far) {
			const v = s / Math.max(near, e);
			if (v > a) a = v;
		}
	}
	out[0] = a;
	out[1] = h;
	out[2] = seen;
	return out;
}
/** Calls `mark(i)` for each texture of layer L that holds many pictures in one: leaves and shop signs. */
function atlases(L, mark) {
	(L.textures ?? []).forEach((t, i) => {
		if ((t.kind ?? "color") === "color" && /atlas|^signs\//i.test(t.name ?? "")) mark(i);
	});
	for (const m of L.materials ?? []) {
		const i = m.tex?.color;
		if (i >= 0 && (m.family === "foliage" || m.family === 3)) mark(i);
	}
}
/** Lowers the largest class each texture may take. */
function capTextures(texs, P) {
	for (const t of texs) if (t.cls >= 0) t.cls = Math.min(t.cls, t.atlas ? P.atlas : P.tex);
}
/** Steps the governor may take on top of the fixed scale. */
const steps = (lods, base) => lods.filter((s) => s === 1 || s * base <= 3.000001);
/**
* Reach of a cell under the fixed scale `base` and the governor's `s`. `c.ends` already holds `base`.
* Before its bands are known, room is left for anchors outside the cell.
*/
function reachAt(c, s, base) {
	if (c.ends === void 0) return Math.min(c.reach, c.reach / (base * s) + 16);
	return c.ends * base >= 1e9 ? c.reach : Math.min(c.reach, c.ends / s + c.past);
}
/**
* Fits the planner's tables to preset P before the governor is made. Levels appear sooner under `base`, so their
* textures are wanted from nearer; far edges stay, to be safe. Returns a function that wraps the governor.
*/
function fitPlan(P, base, texs, tell) {
	capTextures(texs, P);
	if (!(base > 1)) return (gov) => gov;
	for (const t of texs) for (const S of t.spots ?? []) for (let i = 0; i < S.length; i += 7) S[i + 6] /= base;
	return (gov) => {
		const { keep, ready } = gov;
		const known = (c) => {
			if (c.ends === void 0 || c.presetTold) return;
			c.presetTold = true;
			const r = reachAt(c, 1, base);
			if (r < reachAt({ reach: c.reach }, 1, base)) tell({
				op: "reach",
				id: c.id,
				r
			});
		};
		gov.keep = (c) => {
			const k = keep(c);
			known(c);
			return k;
		};
		gov.ready = (c) => {
			ready(c);
			known(c);
		};
		return gov;
	};
}
// scale-index.js
const IDLE$8 = 0;
/** Furthest the planner looks ahead, and how far the eye may move before the candidates are gathered again. */
const AHEAD$1 = 400, DRIFT = 128;
/** Below this many cells a plain scan is as good. */
const FEW = 2048;
/**
* Returns (x, z, opening) => the cells a plan at (x, z) must look at, in their original order: every cell that
* may come into reach, every cell not idle, and every cell an opening load may want.
*/
function nearby(cells, active, margin) {
	if (cells.length < FEW) return () => cells;
	const n = cells.length, X = new Float64Array(n), Z = new Float64Array(n), E = new Float64Array(n);
	cells.forEach((c, i) => {
		X[i] = c.x;
		Z[i] = c.z0;
		E[i] = c.half + c.reach + margin + AHEAD$1 + DRIFT + 1;
		c.slot = i;
	});
	const mark = new Uint8Array(n), ids = new Int32Array(n);
	const extra = [];
	let ax = NaN, az = NaN, base = [], list = [], held = null;
	function gather(x, z) {
		for (let k = 0; k < base.length; k++) mark[base[k]] = 0;
		base = [];
		ax = x;
		az = z;
		for (let i = 0; i < n; i++) if (Math.abs(x - X[i]) < E[i] && Math.abs(z - Z[i]) < E[i]) {
			base.push(i);
			mark[i] = 1;
		}
		list = base.map((i) => cells[i]);
		held = null;
	}
	return (x, z, O) => {
		if (!(Math.abs(x - ax) < DRIFT && Math.abs(z - az) < DRIFT)) gather(x, z);
		extra.length = 0;
		for (const c of active) if (c.slot !== void 0 && !mark[c.slot] && c.state !== IDLE$8) extra.push(c.slot);
		if (O?.holding) {
			for (let i = 0; i < n; i++) if (!mark[i] && cells[i].state === IDLE$8 && O.wants?.(cells[i])) extra.push(i);
		}
		if (!extra.length) return list;
		const key = extra.join();
		if (held?.key === key) return held.list;
		ids.set(base);
		ids.set(extra, base.length);
		const all = ids.subarray(0, base.length + extra.length).sort();
		held = {
			key,
			list: Array.from(all, (i) => cells[i])
		};
		return held.list;
	};
}
/**
* The models and textures that may be held, so that counting skips the rest of the map. `note(r)` must hear of
* every resource before it is acquired. Without `on` every resource is visited.
*/
function heldSet(models, texs, on) {
	if (!on) return {
		note() {},
		mark() {},
		models: () => models,
		texs: () => texs
	};
	const M = [], T = [];
	const add = (list, r) => {
		if (!r.noted) {
			r.noted = true;
			list.push(r);
		}
	};
	const prune = (list, keep) => {
		let w = 0;
		for (let i = 0; i < list.length; i++) {
			const r = list[i];
			if (keep(r)) list[w++] = r;
			else r.noted = false;
		}
		list.length = w;
		return list;
	};
	return {
		note(r) {
			add(r.type === "tex" ? T : M, r);
		},
		mark(m) {
			add(M, m);
		},
		models: () => prune(M, (m) => m.refs > 0 || m.in),
		texs: () => prune(T, (t) => t.refs > 0 || t.state === 1)
	};
}
// exitres-plan.js
/** Levels of detail by tier, finest first. */
const RANK = {
	full: 0,
	close: 0,
	near: 1,
	mid: 2,
	far: 3,
	distant: 4
};
/** Tiers that only add to another. */
const EXTRA = /* @__PURE__ */ new Set([
	"shadow",
	"roof",
	"detail"
]);
const rankOf = (e) => EXTRA.has(e.tier) ? -1 : RANK[e.tier] ?? 0;
const keysOf = (e) => [...new Set([...e.objects ?? [], ...e.iobjects ?? []].map((r) => r[0]))];
/**
* Returns find(keys), a Map of the cells holding the finest level of each key per layer to whether that cell holds
* nothing of anyone else's. `cells` is in the order of the layers' entries.
*/
function finder(layers, cells) {
	let index = null;
	const build = () => {
		index = /* @__PURE__ */ new Map();
		let i = 0;
		layers.forEach((L, l) => {
			for (const e of L.cells ?? []) {
				if (!(e.len > 0)) continue;
				const c = cells[i++], r = rankOf(e);
				if (r < 0 || !c || !(e.objects || e.iobjects)) continue;
				const keys = keysOf(e);
				for (const k of keys) {
					if (!/^[bho]:/.test(k)) continue;
					let m = index.get(k);
					if (!m) index.set(k, m = /* @__PURE__ */ new Map());
					const g = m.get(l), one = {
						c,
						keys
					};
					if (!g || r < g.r) m.set(l, {
						r,
						list: [one]
					});
					else if (r === g.r) g.list.push(one);
				}
			}
		});
	};
	return (keys) => {
		if (!index) build();
		const out = /* @__PURE__ */ new Map(), mine = new Set(keys);
		for (const k of keys) for (const g of index.get(k)?.values() ?? []) for (const o of g.list) out.set(o.c, o.keys.every((q) => mine.has(q) || !/^[bh]:/.test(q)));
		return out;
	};
}
/** `find(keys)` gives the cells to hold. */
function keeper$1(find, models) {
	const K = {
		on: false,
		at: null,
		cells: /* @__PURE__ */ new Map(),
		tex: /* @__PURE__ */ new Set(),
		stats: {
			holds: 0,
			cells: 0,
			tex: 0,
			live: 0
		},
		set(h) {
			K.cells = h?.keys?.length && h.at ? find(h.keys) : /* @__PURE__ */ new Map();
			K.on = K.cells.size > 0;
			K.at = K.on ? h.at : null;
			K.tex = /* @__PURE__ */ new Set();
			K.mine = /* @__PURE__ */ new Set();
			if (K.on) {
				K.stats.holds++;
				K.gather();
			}
			K.stats.cells = K.cells.size;
			K.stats.tex = K.tex.size;
			K.stats.live = 0;
		},
		has: (c) => K.on && K.cells.has(c),
		/** Whether a texture belongs to cells of the held building alone, which keep their detail longest. */
		own: (t) => K.on && K.mine.has(t.id),
		mine: /* @__PURE__ */ new Set(),
		/** Collects the textures of held cells, which models name only once decoded. */
		gather() {
			let live = 0;
			for (const [c, own] of K.cells) {
				if (c.state === 2) live++;
				const take = (i) => {
					K.tex.add(i);
					if (own) K.mine.add(i);
				};
				for (const i of c.list ?? []) take(i);
				for (const i of c.tex ?? []) take(i);
				for (const m of c.models ?? []) for (const i of models[m]?.tex ?? []) take(i);
			}
			K.stats.tex = K.tex.size;
			K.stats.live = live;
		}
	};
	return K;
}
/** Seconds the arenas must have had room. */
const STEADY = 2;
/** Share of the whole budget returned by a step, and kept free in the arenas. */
const STEP$1 = .02;
const MARGIN = .04;
/** Seconds a reading of the arenas holds. */
const FRESH = 3;
/** Metres between the player and the place of the last relapse. The one distance used here. */
const gap$1 = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
function crampRecovery(whole) {
	const st = {
		steps: 0,
		relapses: 0,
		tries: 0,
		wait: 6,
		room: 0,
		stopped: false
	};
	const place = {
		x: 0,
		z0: 0,
		half: 0
	};
	let quiet = 6, crampedAt = -1e9, steppedAt = -1e9, calm = -1, cap = whole, gave = false;
	let seen = null, seenAt = -1e9, cramps = -1, x = 0, z = 0;
	const forget = () => {
		quiet = 6;
		cap = whole;
		st.tries = 0;
		st.stopped = false;
	};
	function cramped(space, now, left) {
		if (gave && now - steppedAt <= 90) {
			cap = Math.max(left + whole * STEP$1, Math.min(cap, space - whole * STEP$1));
			quiet = Math.min(60, quiet * 2);
			st.relapses++;
			st.tries++;
			st.stopped = st.tries >= 3;
			place.x = x;
			place.z0 = z;
		}
		gave = false;
		calm = -1;
		crampedAt = now;
		st.wait = quiet;
	}
	return {
		stats: st,
		cramped,
		/** [bytes used, usable free bytes, cramps, bytes sent and not yet uploaded]. */
		told(r, now) {
			if (!Array.isArray(r) || r.length < 3 || !r.every(Number.isFinite)) return;
			if (cramps >= 0 && r[2] > cramps) {
				crampedAt = now;
				calm = -1;
			}
			cramps = r[2];
			seen = r;
			seenAt = now;
		},
		/** The budget at `now`. `held`: bytes the governor plans for. `owed`: of those, bytes still loading. */
		recover(space, now, held, owed, ex, ez) {
			x = ex;
			z = ez;
			if (st.tries && gap$1(place, x, z) > 250) {
				cap = whole;
				st.tries = 0;
				st.stopped = false;
			}
			if (gave && now - steppedAt > 90) {
				gave = false;
				if (space >= whole) forget();
			}
			if (space >= whole) return whole;
			if (st.stopped || !seen || now - seenAt > FRESH) return space;
			const limit = Math.min(whole, cap, held - owed - (seen[3] ?? 0) + seen[1] - whole * MARGIN);
			st.room = Math.max(0, limit - space);
			const to = Math.min(whole, space + whole * STEP$1);
			if (to > limit) {
				calm = -1;
				return space;
			}
			if (calm < 0) calm = now;
			if (now - crampedAt < quiet || now - calm < STEADY || now - steppedAt < 2) return space;
			steppedAt = now;
			gave = true;
			st.steps++;
			return to;
		}
	};
}
// roam-plan.js
const IDLE$7 = 0, LOADING$8 = 1, LIVE$9 = 2;
/** Share of each geometry arena filled; the rest absorbs fragmentation. */
const FILL = .9;
/** Share of the texture budget planned for, and the share below which trimming ends. */
const HIGH = .97, LOOSE$1 = .94;
/** Seconds looked ahead for texture detail, metres at most, and metres of slack all round. */
const SOON$1 = 3.5, FURTHEST = 80, REST = 6;
/**
* Hysteresis. A resident level is wanted until demand falls `STICK` times below it, counts `KEEP` times as much as
* one still to fetch, and under pressure a new level must be wanted `ENTER` times over.
*/
const STICK = 2, KEEP = 3, ENTER = 1.1;
/** Seconds before unneeded detail goes, and the share of the budget below which it stays. */
const PATIENCE$1 = 10, CALM$2 = .9;
/** Extra demand taken when a texture is raised, so that it is raised less often. */
const AHEAD = 1.3;
/** Raises under way at once, and raises and bytes per second. */
const FLYING$5 = 16, RATE$1 = 120, FLOW = 8e7;
/** Seconds between looks at demand, and metres moved before one is due. */
const EVERY$2 = 1, STEP = 5;
/** Steps by which level distances are drawn in when geometry runs short, before any cell is given up. */
const LODS = [
	1,
	1.15,
	1.3,
	1.5,
	1.75,
	2,
	2.4
];
/** While geometry is well inside its budget, cells stay this many metres, or this share of their reach, longer. */
const LINGER = 40, LINGER_SHARE = .1, ROOMY = .8;
/** How much nearer a waiting cell must be to displace a resident one. */
const SWAP = .8;
const chain$1 = (a0,a1)=>{return (__bc4.h=1,__bc4.c[0])(a0,a1)};
const BC$1 = CLASSES.map((_, c) => chain$1(c, false)), RAW$1 = CLASSES.map((_, c) => chain$1(c, true));
/** Bytes of one extension array, as roam-pool.js makes them. The first array of each class is sized to the opening view. */
const chunkFor = (budget, slots) => Math.max(12e6, Math.min(32e6, budget / Math.max(4, slots - 4)));
const chunkLayers = (chunk, per) => Math.max(1, Math.min(2048, Math.floor(chunk / per)));
const dist$2 = (c, x, z) => {
	const dx = Math.max(Math.abs(x - c.x) - c.half, 0), dz = Math.max(Math.abs(z - c.z0) - c.half, 0);
	return Math.sqrt(dx * dx + dz * dz);
};
const sum = (g) => g[0] * 32 + g[1] * 4 + g[2] * 64 + g[3] * 64;
/** Guessed arena use [verts, idx, clusters, insts] of a piece entry. */
function guessGeo(a0,a1){return (__bc4.h=1,__bc4.c[1])(a0,a1)}
/** Fastest real travel in m/s, metres a step may cover regardless, and the quickest gain in speed in m/s². */
const FASTEST = 90, NUDGE = 2.5, GAIN = 25;
/** Whether a step of `d` metres in `dt` seconds is a placement. */
const hopped = (d, dt) => d > NUDGE && d > FASTEST * Math.max(dt, 1 / 60);
/**
* Velocity of what the planner follows. A placement, whether by a settle or by a step no vehicle could make,
* counts as standing, so that being put somewhere loads nothing ahead.
*/
function tracker() {
	let x0 = 0, z0 = 0, t0 = -1, vx = 0, vz = 0, placed = 0;
	return {
		get placed() {
			return placed;
		},
		/** Returns [vx, vz]. */
		at(x, z, t, still, hop) {
			const dt = t - t0, dx = x - x0, dz = z - z0, d = Math.hypot(dx, dz);
			if (still || hop || t0 < 0 || dt < 0 || hopped(d, dt)) {
				if (!still && t0 >= 0) placed++;
				vx = vz = 0;
			} else if (dt > .001) {
				const k = 1 - Math.exp(-dt / .4);
				let ax = (dx / dt - vx) * k, az = (dz / dt - vz) * k;
				const a = Math.hypot(ax, az), most = GAIN * dt;
				if (a > most && Math.hypot(vx + ax, vz + az) > Math.hypot(vx, vz)) {
					ax *= most / a;
					az *= most / a;
				}
				vx += ax;
				vz += az;
			} else if (d > .01) return [vx, vz];
			x0 = x;
			z0 = z;
			t0 = t;
			return [vx, vz];
		}
	};
}
/**
* H: { cells, models, texs, active, start, stop, hurry, full, reload(t, done), lower(t, cls) | null, changed(), booting() }
* B: { box, speed, geo: [verts, idx, clusters, insts], tex: bytes, focal, fixed, plain }
*/
const governor = (H, B, cfg, opening = () => null) => cfg.homehop ? cfg.homehop.wrap(govern$1, H, B, cfg, opening, cfg.homehop) : govern$1(H, B, cfg, opening);
function govern$1(H, B, cfg, opening) {
	const coarse = (t) => !!opening()?.coarse?.(t);
	const { cells, models, texs, active } = H;
	const [x0, z0, x1, z1] = B.box ?? [
		-1e9,
		-1e9,
		1e9,
		1e9
	];
	const clampX = (x) => Math.min(x1, Math.max(x0, x)), clampZ = (z) => Math.min(z1, Math.max(z0, z));
	let budget = B.tex;
	const room = B.geo.map((n) => n * FILL), whole = (B.space ?? sum(B.geo)) * FILL;
	let space = whole;
	const uncramp = crampRecovery(whole);
	const st = {
		raised: 0,
		lowered: 0,
		shed: 0,
		held: 0,
		cut: 0,
		short: 0,
		late: 0,
		back: 0,
		jumps: 0,
		over: 0,
		geo: 0,
		peakGeo: 0,
		tex: 0,
		peakTex: 0,
		scale: 1,
		reach: 1,
		lod: 1,
		peakLod: 1,
		thinned: 0,
		partial: 0,
		whole: 0
	};
	const geo = [
		0,
		0,
		0,
		0
	], add = [
		0,
		0,
		0,
		0
	];
	const want = new Float32Array(texs.length), here = new Float32Array(texs.length), tw = new Float32Array(texs.length), th = new Float32Array(texs.length);
	let easedG = 0, flow = FLOW, eye = [
		0,
		0,
		0
	], ax = 0, az = 0, now = 0, focal = B.focal, k = 1, used = 0, reach = 1;
	let looked = -1e9, lx = 1e9, lz = 1e9, dirty = true, flying = 0, queue = [], credit = RATE$1, paid = 0, owed = false, mark = 0;
	let fix = 1, seenG = 0, seenR = 0;
	const seen = new Float32Array(texs.length), ts = new Float32Array(texs.length), vis = new Float32Array(texs.length).fill(1), got = [
		0,
		0,
		0
	];
	let lead = 0, fx = 0, fz = 0;
	const told = [];
	for (const t of texs) {
		t.mp = {
			to: Math.max(0, t.cls),
			cut: 0,
			busy: false,
			since: -1,
			late: false
		};
		if (t.spots && !t.whole) {
			const S = new Float32Array(t.spots.reduce((a, s) => a + s.length, 0));
			let o = 0;
			for (const s of t.spots) {
				S.set(s, o);
				o += s.length;
			}
			t.spots = S;
			told.push(t);
		} else t.spots = null;
	}
	const kindW = (t) => t.kind === "color" ? 1 : .8;
	const pin = keeper$1(finder(cfg.homehop?.layers ?? [], cells), models, texs), there = [
		0,
		0,
		0
	];
	st.exitres = pin.stats;
	function spot(t) {
		spotDemand(t.spots, eye[0], eye[1], eye[2], lead, fx, fz, got, ax, az);
		want[t.id] = got[0];
		here[t.id] = got[1];
		seen[t.id] = got[2];
		if (pin.on && pin.tex.has(t.id)) {
			spotDemand(t.spots, pin.at[0], pin.at[1], pin.at[2], lead, fx, fz, there);
			want[t.id] = Math.max(want[t.id], there[0]);
			here[t.id] = Math.max(here[t.id], there[1]);
			seen[t.id] = Math.max(seen[t.id], there[2]);
		}
	}
	/** Share of the trimming a texture takes: the least visible give way first. */
	const weigh = (t) => {
		vis[t.id] = kindW(t) * (.7 + .6 * Math.min(1, Math.sqrt(seen[t.id] / .5)));
	};
	const size = (t, c) => c < 0 ? 0 : (B.plain || (t.raw ?? t.want === "rgba") ? RAW$1 : BC$1)[c];
	const PER = B.plain ? RAW$1 : BC$1, CH = PER.map((p) => chunkLayers(B.chunk ?? chunkFor(B.tex, 24), p));
	const n = [
		0,
		0,
		0,
		0
	], m = [
		0,
		0,
		0,
		0
	];
	let extra = 0;
	const alloc = (N) => {
		let s = extra;
		for (let c = 0; c < 4; c++) if (N[c] > 0) s += (N[c] + CH[c] / 2) * PER[c];
		return s;
	};
	const tally = (N, t, c, d) => {
		if (c >= 0) N[c] += d;
	};
	const after = (c, to) => {
		n[c]--;
		n[to]++;
		const s = alloc(n);
		n[c]++;
		n[to]--;
		return s;
	};
	const clsOf = (t) => t.cls < 0 ? -1 : Math.min(t.cls, t.mp.to);
	const held = (t) => t.refs > 0 || t.state === LOADING$8;
	const need = (t, s = 1) => B.fixed || t.whole ? t.cls : Math.min(t.cls, classOf(want[t.id] * focal * s));
	/** How much it would show to give up class c of a texture. */
	const shows = (t, c) => (t.whole || pin.own(t) ? 8 : Math.min(6, want[t.id] * focal / CLASSES[c - 1])) * vis[t.id];
	/** The class a texture should have: what it needs, less the levels trimming took. */
	const goalOf = (t, s = 1) => {
		const c = need(t);
		return t.mp.cut ? Math.max(0, c - t.mp.cut) : s > 1 ? need(t, s) : c;
	};
	const gOf = (o, i) => i === 0 && !o.real ? o.g[0] * fix : o.g[i];
	function learn(o, g) {
		if (!o.real && o.g[0] > 0) {
			seenG += o.g[0];
			seenR += g[0];
			if (seenG > 1e5) fix = Math.min(1.6, Math.max(.4, seenR / seenG));
		}
		o.g = g;
		o.real = true;
	}
	const kept = heldSet(models, texs, !!H.tracks);
	function count() {
		geo.fill(0);
		used = 0;
		n.fill(0);
		extra = 0;
		for (const c of active) {
			if (c.state !== LOADING$8 && c.state !== LIVE$9) continue;
			const e = c.est ??= [
				0,
				0,
				0,
				0
			];
			for (let i = 0; i < 4; i++) geo[i] += e[i] = gOf(c, i);
			if (c.state === LOADING$8 && !c.piece && c.uses) for (const m of c.uses) {
				const M = models[m];
				if (!M.refs && M.mark !== mark) {
					M.mark = mark;
					for (let i = 0; i < 3; i++) geo[i] += gOf(M, i);
				}
			}
		}
		mark++;
		for (const m of kept.models()) {
			m.in = m.refs > 0;
			if (m.in) for (let i = 0; i < 3; i++) geo[i] += gOf(m, i);
		}
		for (const t of kept.texs()) if (held(t) && !t.mp.waiting) take(t, clsOf(t), 1);
	}
	function take(t, c, d) {
		if (c < 0) return;
		used += d * size(t, c);
		n[c] += d;
		if (!B.plain && (t.raw ?? t.want === "rgba")) extra += d * (RAW$1[c] - BC$1[c]);
	}
	const move = (t, c, to) => {
		take(t, c, -1);
		take(t, to, 1);
	};
	function cost(c) {
		for (let i = 0; i < 4; i++) add[i] = gOf(c, i);
		for (const m of c.uses ?? []) {
			const M = models[m];
			if (!M.refs) for (let i = 0; i < 3; i++) add[i] += gOf(M, i);
		}
		return add;
	}
	const fits = (a, share = 1) => sum(geo) + sum(a) <= space * share && (!a[3] || geo[3] + a[3] <= room[3]);
	const over = () => sum(geo) > space || geo[3] > room[3];
	let li = 0, shown = 1, lodAt = -1e9;
	const fixed = cfg.preset && B.base > 1 ? B.base : 0;
	const lods = H.lod ? fixed ? steps(LODS, fixed) : LODS : [1];
	/** Reach of a cell with level distances scaled by `s`. */
	const reachAt$1 = (c, s) => fixed ? reachAt(c, s, fixed) : s === 1 ? c.reach : Math.min(c.reach, c.ends === void 0 ? c.reach / s : c.ends / s + c.past);
	const R = (c) => reachAt$1(c, lods[li]);
	const rank = (c) => pin.has(c) ? 0 : c.d / Math.max(R(c), 1);
	const on = (c) => c.state === LOADING$8 || c.state === LIVE$9;
	function endsOf(c) {
		if (!c.band) return;
		let f = c.band.far;
		const I = c.band.inst;
		for (let i = 0; i < I.length; i += 2) {
			const M = I[i] < c.nModel ? models[c.modelBase + I[i]] : null;
			if (!M) continue;
			let top = 0;
			for (const l of M.levels) top = Math.max(top, Math.min(l.far > 0 ? l.far : 1e9, l.ends ?? 1e9));
			f = Math.max(f, Math.min(I[i + 1], top));
		}
		const b = c.band.box ?? [
			c.x,
			c.z0,
			c.x,
			c.z0
		];
		c.past = 8 + Math.hypot(Math.max(0, c.x - b[0] - c.half, b[2] - c.x - c.half), Math.max(0, c.z0 - b[1] - c.half, b[3] - c.z0 - c.half));
		c.ends = f * 1.1 / (B.base ?? 1);
		c.band = null;
	}
	const show = (s) => {
		if (s !== shown) {
			shown = s;
			H.lod(s);
		}
		st.lod = s;
		st.peakLod = Math.max(st.peakLod, s);
	};
	if (fixed && H.lod && cfg.preset.most) lods.splice(0, lods.length, ...LODS.filter((s) => s === 1 || s * fixed <= cfg.preset.most));
	/** Draws level distances in one step and lets go of cells that then show nothing. */
	function coarsen(keep) {
		if (li >= lods.length - 1 || opening()?.holding) return false;
		li++;
		lodAt = now;
		dirty = true;
		show(Math.max(shown, lods[li]));
		for (const c of [...active]) if (c !== keep && on(c) && c.d >= R(c) + cfg.margin && !opening()?.keeps?.(c) && !pin.has(c)) {
			if (H.stop(c) !== false) st.thinned++;
		}
		count();
		return true;
	}
	function look(all) {
		want.fill(0);
		here.fill(0);
		seen.fill(0);
		const [x, y, z] = eye;
		for (const c of active) {
			if (!c.rows || c.state !== LOADING$8 && c.state !== LIVE$9) continue;
			if (c.ix?.R !== c.rows) c.ix = index(c.rows);
			const I = c.ix, b = I.b;
			const d = Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));
			if (all || !(Math.hypot(x - I.x, y - I.y, z - I.z) < Math.max(1, (d - 40) * .1))) {
				scan(c.rows, x, y, z, ax, az, tw, th, ts);
				for (let i = 0; i < I.ids.length; i++) {
					const id = I.ids[i];
					I.w[i] = tw[id];
					I.h[i] = th[id];
					I.s[i] = ts[id];
					tw[id] = th[id] = ts[id] = 0;
				}
				I.x = x;
				I.y = y;
				I.z = z;
			}
			for (let i = 0; i < I.ids.length; i++) {
				const id = I.ids[i];
				if (I.w[i] > want[id]) want[id] = I.w[i];
				if (I.h[i] > here[id]) here[id] = I.h[i];
				seen[id] += I.s[i];
			}
		}
		if (pin.on) {
			pin.gather();
			for (const c of pin.cells.keys()) if (c.rows && on(c)) scan(c.rows, pin.at[0], pin.at[1], pin.at[2], 0, 0, want, here);
		}
		for (const t of told) if (t.refs > 0) spot(t);
		looked = now;
		lx = eye[0];
		lz = eye[2];
		dirty = false;
	}
	/** Rows of a cell once its models are measured. */
	function rowsOf(c) {
		if (!c.own) return;
		if (!c.inst?.length) {
			c.rows = c.own;
			return;
		}
		c.rows = place(c.own, c.inst, (i) => i < c.nModel ? models[c.modelBase + i]?.levels : null, c.grid);
	}
	function lower(t, to) {
		const c = clsOf(t);
		if (to >= c) return;
		move(t, c, to);
		t.mp.to = to;
		t.mp.since = -1;
		if (t.state !== LIVE$9) return;
		st.lowered++;
		if (H.lower) {
			if (!t.texLost) t.had = to;
			H.lower(t, to);
		} else if (!t.texLost) ask(t);
	}
	const heldOff = /* @__PURE__ */ new Set(), asks = /* @__PURE__ */ new WeakMap();
	function ask(t) {
		t.mp.busy = true;
		if (asks.get(t) === true) return;
		asks.set(t, true);
		queue.push(t);
	}
	/** Counts `t` at the class it shows. */
	function texKept(t) {
		const c = clsOf(t);
		if (c < 0 || !(t.had >= 0) || c === t.had || B.fixed) return;
		move(t, c, t.had);
		t.mp.to = t.had;
		t.mp.since = -1;
		t.mp.short = true;
	}
	/** A queued raise that cannot start now is given back, so that it is chosen again. */
	function putOff(t) {
		if (t.state !== LIVE$9 || t.had === clsOf(t)) return;
		texKept(t);
		heldOff.add(t);
		st.putOff = (st.putOff ?? 0) + 1;
	}
	function lookOff() {
		for (const t of heldOff) {
			if (t.state !== LIVE$9 || !t.refs) {
				heldOff.delete(t);
				continue;
			}
			if (coarse(t) || t.mp.busy) continue;
			heldOff.delete(t);
			if (t.had < 0 || B.fixed) {
				ask(t);
				pump();
			}
			owed = true;
		}
	}
	function landed(t) {
		if (t.state !== LIVE$9 || t.mp.owed || t.texLost) return;
		const c = clsOf(t);
		if (t.had === c) {
			t.mp.short = false;
			return;
		}
		if (t.had < 0 || t.had > c && !H.lower) {
			ask(t);
			return;
		}
		if (t.had > c) {
			H.lower(t, c);
			t.had = c;
			return;
		}
		texKept(t);
	}
	function pump() {
		const most = H.booting() ? 48 : FLYING$5;
		while (flying < most && queue.length) {
			const t = queue.shift();
			if (t.texLost || t.state !== LIVE$9 || t.had === clsOf(t) || coarse(t)) {
				t.mp.busy = false;
				asks.delete(t);
				if (!t.texLost) putOff(t);
				H.idle?.(t);
				continue;
			}
			flying++;
			H.raising?.(t);
			const mine = {};
			asks.set(t, mine);
			H.reload(t, () => {
				flying--;
				if (asks.get(t) === mine) {
					asks.delete(t);
					t.mp.busy = false;
					landed(t);
					H.idle?.(t);
				}
				owed = true;
				pump();
				H.changed();
			});
		}
	}
	const heapOf = () => {
		const heap = [];
		return {
			get size() {
				return heap.length;
			},
			push(v, t) {
				const e = [v, t];
				let i = heap.push(e) - 1;
				while (i) {
					const j = i - 1 >> 1;
					if (heap[j][0] <= v) break;
					heap[i] = heap[j];
					i = j;
				}
				heap[i] = e;
			},
			pop() {
				const top = heap[0], e = heap.pop();
				if (heap.length) {
					let i = 0;
					for (;;) {
						let j = 2 * i + 1;
						if (j >= heap.length) break;
						if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++;
						if (heap[j][0] >= e[0]) break;
						heap[i] = heap[j];
						i = j;
					}
					heap[i] = e;
				}
				return top;
			}
		};
	};
	/**
	* Chooses each texture's class. A resident level counts for more than one still to be fetched, so levels stay
	* put unless another texture needs the room clearly more. Over budget, levels go one at a time from whichever
	* texture shows it least.
	*/
	const setCut = (t, c) => {
		if (c < t.mp.cut) t.mp.freed = now;
		t.mp.cut = c;
	};
	function trim(live, hard) {
		m.fill(0);
		for (const t of live) tally(m, t, t.mp.need = need(t), 1);
		const full = alloc(m);
		st.demand = m.reduce((s, v, c) => s + v * PER[c], extra);
		const free = full <= budget * (k < 1 && !hard ? LOOSE$1 : HIGH);
		m.fill(0);
		for (const t of live) {
			const p = t.mp, c = clsOf(t), res = t.state === LIVE$9 || t.state === LOADING$8 && !p.waiting;
			p.res = res ? c : -1;
			let g = p.need;
			if (res && c > g && !hard) g = Math.min(c, need(t, STICK));
			else if (res && c < g && !hard && !free && need(t, 1 / ENTER) <= c) g = c;
			p.goal = g;
			tally(m, t, g, 1);
		}
		let sum = alloc(m);
		if (free && sum <= budget * HIGH) {
			for (const t of live) t.mp.cut = 0;
			k = 1;
			return;
		}
		const limit = budget * (free ? HIGH : .955);
		if (sum > budget * HIGH) {
			const H2 = heapOf(), score = (t, c) => shows(t, c) * (c <= t.mp.res ? KEEP : 1);
			for (const t of live) if (t.mp.goal > 0) H2.push(score(t, t.mp.goal), t);
			while (sum > limit && H2.size) {
				const t = H2.pop()[1], c = t.mp.goal--;
				m[c]--;
				m[c - 1]++;
				sum = alloc(m);
				if (c > 1) H2.push(score(t, c - 1), t);
			}
		}
		for (const t of live) setCut(t, Math.max(0, t.mp.need - t.mp.goal));
		k = free ? 1 : Math.min(.999, sum / full);
	}
	/** Brings what is held under `limit`, least visible first. */
	function squeeze(live, limit) {
		if (alloc(n) <= limit) return;
		const list = live.filter((t) => clsOf(t) > 0 && !t.mp.busy && !t.mp.waiting && !coarse(t));
		for (let round = 0; round < 3 && alloc(n) > limit; round++) {
			for (const t of list) t.mp.miss = clsOf(t) > 0 ? shows(t, clsOf(t)) : 1e400;
			list.sort((a, b) => a.mp.miss - b.mp.miss);
			for (const t of list) {
				if (alloc(n) <= limit) break;
				const c = clsOf(t), g = goalOf(t);
				if (c > 0 && (round > 0 || c > g)) lower(t, round > 0 ? c - 1 : g);
			}
		}
	}
	function choose(hard, keep) {
		if (B.fixed) return;
		const live = texs.filter((t) => t.refs > 0 && t.cls >= 0 && t.state !== 3);
		for (const t of live) weigh(t);
		trim(live, hard && !keep);
		const roomy = k === 1 && alloc(n) < budget * CALM$2;
		const ups = [], idle = [];
		for (const t of live) {
			const p = t.mp, c = clsOf(t), goal = p.goal;
			if (t.state === LOADING$8) {
				if (goal < c && !p.waiting) lower(t, goal);
				continue;
			}
			if (t.texLost) {
				if (t.state === LIVE$9 && !p.busy && !coarse(t) && goal < c) lower(t, goal);
				continue;
			}
			if (t.state !== LIVE$9 || p.busy || coarse(t)) continue;
			if ((p.hold > now || p.owed) && goal > c) continue;
			if (p.owed && goal < c && !H.lower) continue;
			const due = t.whole ? goal : Math.min(goal, classOf(here[t.id] * focal * .7));
			if (!hard && c < due) {
				if (!p.late) {
					p.late = true;
					st.late++;
					if (now - (p.freed ?? -99) < 3) st.back++;
				}
			} else p.late = false;
			if (p.hold > 0 && p.hold <= now) p.hold = 0;
			if (goal > c) {
				p.since = -1;
				ups.push(t);
				continue;
			}
			p.short = false;
			if (goal === c) {
				p.since = -1;
				continue;
			}
			if (p.cut) {
				lower(t, goal);
				continue;
			}
			if (p.since < 0) {
				p.since = now;
				p.spare = goal;
			}
			p.spare = Math.max(p.spare, goal);
			if (!roomy && now - p.since > PATIENCE$1) lower(t, p.spare);
			else idle.push(t);
		}
		squeeze(live, budget * .98);
		for (const t of ups) t.mp.miss = shows(t, clsOf(t) + 1) * (t.mp.late ? 4 : 1);
		ups.sort((a, b) => b.mp.miss - a.mp.miss);
		const dt = Math.max(0, now - paid);
		paid = now;
		credit = Math.min(240, credit + dt * RATE$1);
		flow = Math.min(FLOW * 2, flow + dt * FLOW);
		let left = hard ? 1e400 : Math.min(Math.floor(credit), RATE$1 - flying - queue.length);
		owed = false;
		let sorted = false;
		for (const t of ups) {
			if (left <= 0 || !hard && flow <= 0) {
				owed = true;
				break;
			}
			const c = clsOf(t), fitsIn = (q) => after(c, q) <= budget * HIGH, goal = t.mp.goal;
			let to = k < 1 || hard ? goal : Math.max(goal, need(t, AHEAD));
			if (to > goal && !fitsIn(to)) to = goal;
			if (!fitsIn(to)) {
				if (!sorted) {
					sorted = true;
					for (const o of idle) o.mp.miss = shows(o, clsOf(o));
					idle.sort((a, b) => b.mp.miss - a.mp.miss);
				}
				while (idle.length && !fitsIn(to)) {
					const o = idle.pop();
					if (o.mp.since >= 0 && !o.mp.busy) lower(o, o.mp.goal);
				}
				while (to > c && !fitsIn(to)) to--;
			}
			if (to <= c) continue;
			move(t, c, to);
			t.mp.to = to;
			st.raised++;
			left--;
			credit = Math.max(0, credit - 1);
			if (!hard) flow -= size(t, to) - size(t, c);
			ask(t);
		}
		H.chose?.();
		st.short = 0;
		for (const t of live) if (clsOf(t) < t.mp.need) st.short++;
		st.scale = +k.toFixed(3);
		pump();
	}
	const around = nearby(cells, active, cfg.margin);
	return {
		stats: st,
		note: kept.note,
		/** Holds the finest exterior of `h.keys` as seen from `h.at`, or lets go with null (exitres-plan.js). */
		exitres(h) {
			pin.set(h);
			owed = dirty = true;
			lx = 1e9;
		},
		/** Whether a live texture may change class. */
		moves: (t) => !B.fixed && t.cls >= 0,
		pending: () => flying + queue.length,
		raised: () => st.raised,
		texKept,
		/** Takes back a queued raise of lost `t`. */
		texUnqueue(t) {
			if (asks.get(t) !== true) return;
			asks.delete(t);
			queue = queue.filter((q) => q !== t);
			t.mp.busy = false;
		},
		texRoom: () => ({
			ok: alloc(n) <= budget * .98,
			used,
			freed: st.lowered + (st.unheld ?? 0)
		}),
		texLanded(t) {
			if (!asks.has(t) && !coarse(t)) {
				landed(t);
				if (queue.length) pump();
			}
		},
		texRetry() {
			owed = true;
			looked = -1e9;
		},
		texWhole(t) {
			if (t.state !== LIVE$9 || t.mp.busy) {
				H.unraised?.(t);
				return;
			}
			t.mp.busy = true;
			flying++;
			const mine = {};
			asks.set(t, mine);
			H.reload(t, () => {
				flying--;
				if (asks.get(t) === mine) {
					asks.delete(t);
					t.mp.busy = false;
					landed(t);
					H.idle?.(t);
				}
				owed = true;
				pump();
				H.changed();
			});
		},
		texHeld: coarse,
		/** A texture is about to load for the first time. */
		admit(t) {
			if (t.cls < 0) return;
			if (t.spots) spot(t);
			weigh(t);
			if (!t.mp.surveyed) t.mp.cut = 0;
			t.mp.surveyed = false;
			let c = goalOf(t);
			if (!B.fixed) for (; c > 0; c--) {
				n[c]++;
				const s = alloc(n);
				n[c]--;
				if (s <= budget * .98) break;
			}
			t.mp.to = c;
			t.mp.since = -1;
			t.mp.late = false;
			t.mp.busy = false;
			t.mp.short = false;
			if (asks.get(t) !== true) asks.delete(t);
			heldOff.delete(t);
			take(t, c, 1);
		},
		/** Failed `t` is read again for the users it has. */
		readmit(t) {
			if (t.cls < 0) return;
			take(t, clsOf(t), -1);
			t.mp.surveyed = false;
		},
		/** The class a texture should have on arrival. */
		landing(t, c) {
			return Math.min(c, clsOf(t));
		},
		settle(t) {
			if (t.had !== clsOf(t) || goalOf(t) > clsOf(t)) owed = true;
		},
		/** Bytes the banks need per byte planned for, copies and slack included. */
		overhead(o) {
			const b = (B.whole ?? B.tex) / Math.min(2.5, Math.max(1, o));
			if (Math.abs(b - budget) > budget * .05) {
				budget = b;
				owed = true;
			}
		},
		/** The arenas are too broken up for what was planned. */
		cramp() {
			const was = space;
			space = Math.max(whole * .8, space - whole * .04);
			uncramp.cramped(was, now, space);
			st.cramped = (st.cramped ?? 0) + 1;
			st.space = space;
			st.uncramp = uncramp.stats;
		},
		/** Room in the arenas, for giving back what cramp() took. */
		arena(r) {
			uncramp.told(r, now);
		},
		zoom(f) {
			if (f > 0 && Math.abs(f - focal) > focal * .1) {
				focal = f;
				owed = true;
			}
		},
		/** The renderer stored another class than asked. */
		kept(t, c) {
			if (t.state === LIVE$9 && !t.texLost) {
				t.had = t.mp.to = c;
				t.mp.hold = now + 10;
				st.refused = (st.refused ?? 0) + 1;
			}
		},
		/** The renderer could not lower a texture in place. */
		again(t) {
			if (t.texLost) return;
			if (t.state === LIVE$9 && !t.mp.busy) {
				t.had = -1;
				ask(t);
				pump();
			} else if (t.state === LIVE$9) t.had = -1;
		},
		/** A cell's geometry is in. */
		measured(c, r) {
			if (r.g) learn(c, r.g);
			if (r.ends && c.ends === void 0) c.band = r.ends;
			if (r.rows) {
				c.own = r.rows;
				c.inst = r.inst;
			}
			c.rows = c.own;
			if (c.own) scan(c.own, eye[0], eye[1], eye[2], ax, az, want, here);
		},
		/** Whether `c` is due from (x, z) at the present level distances. */
		wants: (c, x, z) => dist$2(c, x, z) < R(c),
		/** Chooses classes afresh, as at the end of a settle. */
		refresh() {
			count();
			look(true);
			choose(true);
			count();
		},
		/** A model's geometry is in. */
		model(m, got) {
			const g = [
				0,
				0,
				0,
				0
			];
			got.forEach((r, i) => {
				if (!r) return;
				if (r.rows) m.levels[i].rows = r.rows;
				if (r.ends) m.levels[i].ends = r.ends.far;
				if (r.g) for (let j = 0; j < 3; j++) g[j] += r.g[j];
			});
			if (got.some((r) => r?.g)) learn(m, g);
			for (const c of m.by ?? []) if (c.inst?.length && c.models.includes(m.id)) {
				const mine = [];
				for (let i = 0; i < c.inst.length; i += 7) if (c.modelBase + c.inst[i + 4] === m.id) for (let j = 0; j < 7; j++) mine.push(c.inst[i + j]);
				scan(place(/* @__PURE__ */ new Float32Array(0), mine, () => m.levels, c.grid), eye[0], eye[1], eye[2], ax, az, want, here);
			}
		},
		/** Whether missing levels of a model that cell c uses fit now. */
		modelRoom(c, g, counted) {
			if (opening?.()?.holding || H.full(c)) return false;
			if (reach < 1 && !pin.has(c) && rank(c) >= reach * .97) return false;
			if (!counted) count();
			return fits(g);
		},
		/** Level k of model m came back. */
		modelMend(m, k, r) {
			const l = m.levels[k];
			if (r.rows) l.rows = r.rows;
			if (r.ends) l.ends = r.ends.far;
			if (r.g && m.real) for (let i = 0; i < 3; i++) m.g[i] += r.g[i];
			for (const c of active) {
				if (!c.placed || !c.inst?.length || !c.models?.includes(m.id)) continue;
				rowsOf(c);
				if (c.rows) scan(c.rows, eye[0], eye[1], eye[2], ax, az, want, here);
			}
			dirty = owed = true;
		},
		/** The renderer holds nothing of level k of model m. */
		modelLost(m, k) {
			const g = m.levels[k].g;
			if (g && m.real) for (let i = 0; i < 3; i++) m.g[i] = Math.max(0, m.g[i] - g[i]);
		},
		uses(c, m) {
			(m.by ??= /* @__PURE__ */ new Set()).add(c);
		},
		/** Whether a cell whose real size is now known may stay. */
		keep(c) {
			if (c.counted) return true;
			c.counted = true;
			for (let i = 0; i < 4; i++) geo[i] += c.g[i] - (c.est?.[i] ?? 0);
			for (const i of c.models) {
				const M = models[i];
				if (M.g && !M.in) {
					M.in = true;
					kept.mark(M);
					for (let j = 0; j < 3; j++) geo[j] += gOf(M, j);
				}
			}
			if (sum(geo) <= space * 1.04 && geo[3] <= room[3] * 1.05) return true;
			count();
			if (sum(geo) <= space * 1.04 && geo[3] <= room[3] * 1.05) return true;
			endsOf(c);
			while (over() && coarsen(c)) if (c.d >= R(c) + cfg.margin && !pin.has(c)) {
				st.thinned++;
				return false;
			}
			if (!over()) return true;
			const V = [...active].filter((v) => v !== c && (v.state === LOADING$8 || v.state === LIVE$9) && rank(v) * SWAP > rank(c)).sort((p, q) => rank(q) - rank(p));
			while (V.length && over()) {
				for (let j = 0; j < 4 && V.length; j++) {
					const v = V.shift();
					if (H.stop(v) !== false) {
						reach = Math.min(reach, rank(v));
						st.cut++;
					}
				}
				count();
			}
			easedG = now;
			dirty = true;
			if (!over() || pin.has(c)) return true;
			reach = Math.max(.1, Math.min(reach, rank(c)));
			st.cut++;
			return false;
		},
		/** All of a cell's dependencies are known. */
		ready(c) {
			for (const m of c.models) models[m].by?.delete(c);
			c.uses = c.models;
			if (c.ends === void 0) endsOf(c);
			if (!c.placed || !c.rows || c.rows === c.own) {
				rowsOf(c);
				c.placed = true;
			}
			dirty = true;
		},
		gone(c) {
			st.unheld = (st.unheld ?? 0) + 1;
			c.counted = false;
			for (const m of c.models ?? []) models[m].by?.delete(c);
		},
		/** Whether `c` is within its own reach from the eye. */
		due: (c) => dist$2(c, eye[0], eye[2]) < R(c) + cfg.margin,
		/** Whether a cell must be measured. */
		fresh: (c) => !c.own,
		/** Chooses the shared scale before held-back textures load. */
		survey() {
			for (const c of active) if (c.state === LOADING$8 && c.inst?.length) rowsOf(c);
			look();
			const live = texs.filter((t) => t.refs > 0 && t.cls >= 0 && t.state !== 3);
			for (const t of live) weigh(t);
			if (!B.fixed) {
				trim(live, true);
				const mix = [
					0,
					0,
					0,
					0
				];
				for (const t of live) {
					if (t.mp.waiting) t.mp.surveyed = true;
					mix[goalOf(t)]++;
				}
				if (opening()?.holding) {
					const later = /* @__PURE__ */ new Set();
					for (const c of cells) if (c.list.length && dist$2(c, eye[0], eye[2]) < c.reach + cfg.margin) for (const i of c.list) {
						const t = texs[i];
						if (!t.refs && t.cls >= 0) later.add(t);
					}
					const more = [
						0,
						0,
						0,
						0
					];
					for (const t of later) {
						if (t.spots) spot(t);
						more[need(t)]++;
					}
					if (alloc(mix.map((v, c) => v + more[c])) <= budget * HIGH) for (let c = 0; c < 4; c++) mix[c] += more[c];
				}
				H.mix?.(mix);
			}
			count();
		},
		/** `survey` before the geometry is in, over what is held and `more`. Returns the textures it chose for. */
		foresee(more) {
			for (const c of active) if (c.state === LOADING$8 && c.inst?.length) rowsOf(c);
			look();
			const live = texs.filter((t) => t.refs > 0 && t.cls >= 0 && t.state !== 3), set = new Set(live), out = [];
			for (const t of more) if (!set.has(t) && t.cls >= 0 && t.state !== 3) {
				set.add(t);
				live.push(t);
				if (t.spots) spot(t);
			}
			for (const t of live) weigh(t);
			if (!B.fixed) {
				trim(live, true);
				for (const t of live) if (t.mp.waiting || t.state === IDLE$7 || t.parked) {
					t.mp.surveyed = true;
					out.push(t);
				}
			}
			count();
			return out;
		},
		/** Once everything asked for at a settle is in, shares the budget out again. */
		finish() {
			count();
			look(true);
			if (k < 1) {
				for (const t of texs) if (t.refs > 0 && t.state === LIVE$9 && t.cls >= 0 && !(t.lsoft && t.raw === void 0) && !t.mp.short && !t.mp.owed) t.mp.cut = Math.max(t.mp.cut, need(t) - clsOf(t));
			}
			choose(true, k < 1);
			count();
			report();
		},
		plan(x, y, z, vx, vz, t, { lead: secs, rate, jump, dir, hold }) {
			now = t;
			if (hold && !jump && looked > -1e8) [x, y, z] = eye;
			eye = [
				x,
				y,
				z
			];
			if (pin.on && Math.hypot(pin.at[0] - x, pin.at[2] - z) > 80) pin.set(null);
			if (jump) {
				st.jumps++;
				k = 1;
				reach = 1;
				for (const t of texs) t.mp.cut = 0;
				if (H.lod) {
					li = 0;
					show(1);
				}
			}
			let speed = Math.hypot(vx, vz);
			const moving = !hold && speed > .8 && secs > 0, ux = moving ? vx / speed : 0, uz = moving ? vz / speed : 0;
			speed = Math.min(speed, B.speed);
			const ahead = moving ? Math.min(speed * secs, 300) : 0, most = moving ? Math.min(speed * (secs + 6), 400) : 0, pace = Math.max(speed, 8);
			const soon = Math.min(speed * SOON$1, FURTHEST);
			lead = B.lead ?? REST;
			if (dir) {
				fx = dir[0];
				fz = dir[1];
			}
			ax = clampX(x + ux * soon) - x;
			az = clampZ(z + uz * soon) - z;
			if (!moving) ax = az = 0;
			const start = [], spare = [];
			if (space < whole) {
				let owed = 0;
				for (const c of active) if (c.state === LOADING$8) owed += sum(cost(c));
				space = uncramp.recover(space, now, sum(geo), owed, x, z);
				st.space = space;
			} else if (st.cramped) uncramp.recover(space, now, 0, 0, x, z);
			const roomy = li === 0 && reach === 1 && sum(geo) < space * ROOMY && geo[3] < room[3] * ROOMY;
			const O = opening();
			let some = around(x, z, O);
			if (pin.on) {
				const more = [...pin.cells.keys()].filter((c) => c.state === IDLE$7 && !some.includes(c));
				if (more.length) some = some.concat(more);
			}
			for (let i = 0; i < some.length; i++) {
				const c = some[i], far = R(c), edge = far + cfg.margin;
				const pinned = pin.has(c);
				if (!pinned && O?.holds?.(c)) continue;
				const wanted = pinned || !!O?.wants?.(c);
				if (!wanted && c.state === IDLE$7 && !O?.ahead?.(c) && (Math.abs(x - c.x) - c.half >= edge + most || Math.abs(z - c.z0) - c.half >= edge + most)) continue;
				const d = c.d = dist$2(c, x, z);
				let near = d, hit = d < edge || wanted ? 0 : -1, lag = 0;
				if (moving && d < edge + most) {
					lag = Math.min(6, 2 * c.weight / rate);
					const far = Math.min(most, ahead + speed * lag), steps = hit < 0 ? Math.ceil(far / 16) : 0;
					for (let s = 1; s <= steps; s++) {
						const a = far * s / steps, q = dist$2(c, clampX(x + ux * a), clampZ(z + uz * a));
						if (q < near) near = q;
						if (hit < 0 && q < edge) hit = a;
					}
				}
				if (hit < 0 && O?.ahead?.(c) && (c.state === IDLE$7 || li === 0 && reach === 1)) hit = 0;
				if (hit >= 0) {
					c.prio = d < far ? -20 + rank(c) : moving ? (hit + cfg.margin) / pace - lag : .5;
					if (c.state === IDLE$7) start.push(c);
					else if (c.state === LOADING$8) H.hurry(c);
				} else if (c.state !== IDLE$7) {
					const along = (c.x - x) * ux + (c.z0 - z) * uz;
					let keep = cfg.margin + (moving && along < 0 ? cfg.behind : cfg.keep);
					if (roomy) keep = Math.max(keep, cfg.margin + Math.max(LINGER, far * LINGER_SHARE));
					if (O?.keeps?.(c)) continue;
					if (near >= far + keep || jump) H.stop(c);
					else {
						c.slack = near - far;
						spare.push(c);
					}
				}
			}
			count();
			spare.sort((a, b) => b.slack - a.slack);
			let s0 = 0;
			const shed = () => {
				if (s0 >= spare.length) return false;
				for (let n = 0; n < 6 && s0 < spare.length; n++) if (H.stop(spare[s0++]) !== false) st.shed++;
				count();
				dirty = true;
				return true;
			};
			for (const c of start) {
				const r = O?.rank?.(c) ?? -1;
				if (O?.ahead?.(c) && c.d >= R(c) + cfg.margin) c.prio = -18 + Math.min(1, c.d / 400);
				else if (r >= 0 && c.prio < -18) c.prio = -20 + r * .3 + Math.min(1, c.d / 250) * .3;
			}
			if (O?.prio) for (const c of start) c.prio = O.prio(c) ?? c.prio;
			start.sort((a, b) => a.prio - b.prio);
			if (heldOff.size) lookOff();
			const due = jump || now - looked > EVERY$2 || Math.hypot(x - lx, z - lz) > STEP || (dirty || owed) && now - looked > .3;
			const hard = jump;
			const load = () => Math.max(sum(geo) / space, geo[3] / room[3]);
			while (over() && shed());
			while (over() && coarsen());
			if (over()) {
				const V = [...active].filter((c) => c.state === LOADING$8 || c.state === LIVE$9).sort((p, q) => rank(q) - rank(p));
				let i = 0;
				while (load() > .97 && i < V.length) {
					for (let j = 0; j < 4 && i < V.length; j++, i++) if (H.stop(V[i]) !== false) {
						reach = Math.min(reach, rank(V[i]));
						st.cut++;
					}
					count();
				}
				reach = Math.max(.1, reach);
				easedG = now;
				dirty = true;
			} else if (reach < 1 && now - easedG > 3 && load() < .9) {
				reach = Math.min(1, reach * 1.05);
				easedG = now - 2;
			} else if (li > 0 && reach === 1 && now - lodAt > 5 && shown === lods[li]) {
				let more = 0;
				for (const c of some) if (c.state === IDLE$7) {
					if (dist$2(c, x, z) < reachAt$1(c, lods[li - 1]) + cfg.margin) more += sum(cost(c));
				}
				if (sum(geo) + more < space * .92) {
					li--;
					lodAt = now;
				} else lodAt = now - 3;
			}
			st.held = 0;
			for (const c of start) {
				if (pin.has(c)) {
					if (H.full(c)) break;
					c.est = [
						0,
						1,
						2,
						3
					].map((i) => gOf(c, i));
					for (let i = 0; i < 4; i++) geo[i] += add[i];
					for (const m of c.uses ?? []) {
						models[m].in = true;
						kept.mark(models[m]);
					}
					H.start(c);
					continue;
				}
				const must = c.d < R(c) + cfg.margin || !!opening()?.wants?.(c);
				if (reach < 1 && (!must || rank(c) >= reach * .97)) {
					if (!O?.ahead?.(c) || must) st.held++;
					continue;
				}
				const share = must ? 1 : O?.ahead?.(c) ? .9 : .95;
				while (!fits(cost(c), share) && shed());
				if (must && c.d < R(c)) {
					while (!fits(cost(c)) && coarsen()) if (c.d >= R(c)) break;
				}
				if (c.d >= R(c) + cfg.margin && !opening()?.wants?.(c) && (must || c.d >= R(c) + cfg.margin + most) && !O?.ahead?.(c)) continue;
				if (!fits(cost(c), share)) {
					if (must || !O?.ahead?.(c)) st.held++;
					if (must && c.d < R(c)) {
						const V = [...active].filter((v) => (v.state === LOADING$8 || v.state === LIVE$9) && rank(v) * SWAP > rank(c)).sort((p, q) => rank(q) - rank(p));
						if (!V.length) {
							reach = Math.max(.1, Math.min(reach, rank(c)));
							easedG = now;
							continue;
						}
						while (V.length && !fits(cost(c))) {
							for (let j = 0; j < 3 && V.length; j++) {
								const v = V.shift();
								if (H.stop(v) !== false) {
									reach = Math.min(reach, rank(v));
									st.cut++;
								}
							}
							count();
						}
						easedG = now;
						dirty = true;
						if (!fits(cost(c))) {
							reach = Math.max(.1, Math.min(reach, rank(c)));
							continue;
						}
					} else continue;
				}
				if (H.full(c)) break;
				c.est = [
					0,
					1,
					2,
					3
				].map((i) => gOf(c, i));
				for (let i = 0; i < 4; i++) geo[i] += add[i];
				for (const m of c.uses ?? []) {
					models[m].in = true;
					kept.mark(models[m]);
				}
				H.start(c);
			}
			st.reach = +reach.toFixed(2);
			if (shown > lods[li]) {
				let wait = false;
				for (const c of active) if (c.state === LOADING$8 && c.d < R(c)) {
					wait = true;
					break;
				}
				if (!wait && !start.some((c) => c.state === IDLE$7 && c.d < R(c))) show(lods[li]);
			}
			if (due && !hold) {
				if (start.length) count();
				look(hard);
				choose(hard);
				count();
			} else if (start.length) count();
			if (over() || used > budget) st.over++;
			report();
		}
	};
	function report() {
		st.geo = sum(geo);
		st.peakGeo = Math.max(st.peakGeo, st.geo);
		st.tex = used;
		st.peakTex = Math.max(st.peakTex, used);
	}
}
govern$1 = landmarks(govern$1);
/** Metres for cells that no coarser level can stand in for. */
const BARE = 100;
/** Metres from the walls of a landmark within which its mid level is waited for. */
const MID = 100;
/** Metres from the walls within which the finest level of a landmark is always waited for. */
const BESIDE = 25;
const gap = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
/** Metres to the walls of a landmark, or to the edge of any other cell. */
const nearGap = wallGap;
/** Whether `c` is the mid level of a landmark, which stands in while its finest level loads. */
const midLevel = (c) => c.wallsRank > 0 && c.wallsRank < c.walls.levels - 1;
/** The shared index, or one of its own where the rule is off. */
function landingIndex(layers, cells = []) {
	if (cells.length) markLandmarkWalls(layers, cells);
	const I = coverOf() ?? coverIndex(layers);
	const halves = /* @__PURE__ */ new Map(), of = [];
	for (const c of I.cells) {
		const key = c.e.id !== void 0 ? `${c.layer.name}|${c.e.id}` : null;
		of.push(key);
		if (key) (halves.get(key) ?? halves.set(key, []).get(key)).push(c.id);
	}
	return {
		on: !!coverOf(),
		role: I.role,
		root: I.root,
		owners: I.owners,
		halves: (id) => halves.get(of[id]) ?? [],
		ground: (id) => !!I.cells[id]?.layer.ground,
		mids: cells.length ? landMids(I, cells) : null
	};
}
/** The landmark whose walls are nearest to (x, z). */
function nearestLandmark$1(cells, x, z, due) {
	let best = null, far = 1e400;
	for (const c of cells) {
		if (!c.walls || c.wallsRank !== 0 || !due(c)) continue;
		const d = wallGap(c, x, z);
		if (d < far) {
			far = d;
			best = c.walls;
		}
	}
	return best;
}
/**
* The cells a landing at (x, z) waits for. `due(c)`: whether `c` is in its own reach.
* Returns { coarse: Set, close: Set }.
*/
function landingSet(cells, index, x, z, due) {
	const coarse = /* @__PURE__ */ new Set(), close = /* @__PURE__ */ new Set();
	const add = (id) => {
		const c = cells[id];
		if (c && due(c)) coarse.add(c);
	};
	const nearest = nearestLandmark$1(cells, x, z, due);
	const fine = (c, d) => gap(c, x, z) <= 50 || d <= BESIDE || c.walls === nearest || c.walls.levels < 3;
	for (const c of cells) {
		const d = wallGap(c, x, z);
		if (d > 250 || !due(c)) continue;
		const role = index.role(c.id);
		if (role === "level") {
			const roots = index.root(c.id);
			for (const id of roots) add(id);
			if (!roots.length || roots.includes(c.id) || !index.on && d <= BARE) coarse.add(c);
		} else if (role === "alone" && d <= BARE) coarse.add(c);
		if (c.walls && !midLevel(c) && !fine(c, d)) continue;
		if (d <= 50 || d <= MID && midLevel(c)) close.add(c);
	}
	for (const c of [...close]) for (const id of index.owners(c.id)) for (const r of index.root(id)) add(r);
	for (const set of [coarse, close]) for (const c of [...set]) for (const id of index.halves(c.id)) if (due(cells[id])) set.add(cells[id]);
	index.mids?.add(close, x, z, due, index.long, coarse);
	for (const c of coarse) close.delete(c);
	return {
		coarse,
		close
	};
}
// steady-models.js
const LIVE$8 = 2, 
/** Milliseconds before the first try and the longest wait, tries of one model, and models tried at once. */
FIRST$4 = 2e3, LONGEST$5 = 3e4;
/** Tries of a level the host does not have. */
const FINAL = 1;
/** Milliseconds a model must have been whole before its tries are forgotten, and between looks at waiting models. */
const CALM$1 = 2e4, LOOK$2 = 1e3;
/** Longest wait between looks at waiting models while the player stands still. */
const STILL = 4e3;
const HOPELESS = /: 4(?!08|29)\d\d$|empty range/, GONE = "no longer wanted";
const waitFor = (n) => Math.min(LONGEST$5, FIRST$4 * 2 ** n);
/** Metres from (x, z) to cell c. The one place that measures it. */
const cellGap = (c, x, z) => (nearGap ?? gap)(c, x, z);
/** Metres from (x, z) to the nearest use of model m in cell c. */
function useGap(c, m, x, z) {
	const I = c.inst, k = m.id - c.modelBase;
	let d = 1e400;
	if (I) {
		for (let i = 0; i < I.length; i += 7) if (I[i + 4] === k) d = Math.min(d, Math.hypot(I[i] - x, I[i + 2] - z));
	}
	return d < 1e400 ? d : cellGap(c, x, z);
}
/**
* H: { models, texs, active, gov, guess(level), load(level, m, done), texOf(m, mats, into), acquire, release,
*      emit, eye(), changed(), frozen(), held(), owes(m, k), now?() }
*/
function modelMend(H) {
	const now = H.now ?? (() => performance.now());
	const owner = /* @__PURE__ */ new Map(), pieceOf = /* @__PURE__ */ new WeakMap(), broke = /* @__PURE__ */ new Map(), live = /* @__PURE__ */ new Map(), tries = /* @__PURE__ */ new WeakMap();
	const st = {
		failed: 0,
		refused: 0,
		asked: 0,
		mended: 0,
		gaveUp: 0,
		renewed: 0,
		waited: 0,
		owed: 0,
		timer: 0
	};
	let queued = false, timer = 0, due = 1e400, flying = 0, gen = 0, looked = -1e9, still = LOOK$2, owedGeo = [
		0,
		0,
		0,
		0
	];
	const gave = /* @__PURE__ */ new Set();
	for (const m of H.models) m.levels.forEach((l, k) => owner.set(l, [m, k]));
	function arm(at) {
		if (timer && due <= at) return;
		clearTimeout(timer);
		due = at;
		timer = setTimeout(run, Math.max(0, at - now()));
		timer.unref?.();
		st.timer = 1;
	}
	function disarm() {
		clearTimeout(timer);
		timer = 0;
		due = 1e400;
		st.timer = 0;
	}
	const count = () => {
		st.owed = 0;
		for (const e of live.values()) if (e.lost.size) st.owed++;
	};
	const triesOf = (m) => {
		const t = tries.get(m);
		if (t && (t.whole !== null && now() - t.whole > CALM$1 || t.away !== null && now() - t.away >= 6e4)) {
			tries.delete(m);
			if (t.away !== null) st.renewed++;
			return {
				n: 0,
				whole: null,
				away: null
			};
		}
		return t ?? {
			n: 0,
			whole: null,
			away: null
		};
	};
	const leave = (m) => {
		const t = tries.get(m);
		if (t) t.away ??= now();
	};
	const bound = (e) => [...e.lost.values()].every((w) => HOPELESS.test(w)) ? FINAL : 5;
	const reachOf = (m) => Math.min(250, Math.max(...m.levels.map((l) => l.far)));
	const inUse = (m) => m.state === LIVE$8 && !m.parked && m.refs > 0;
	/** Models that wait look again by themselves, since nothing may be planned while the player stands still. */
	function again() {
		if (H.frozen()) return;
		for (const [m, e] of live) if (e.waiting && inUse(m)) {
			arm(now() + still);
			return;
		}
	}
	function schedule(m, e) {
		const t = triesOf(m);
		if (!e.lost.size) {
			e.at = 0;
			e.waiting = false;
			e.gave = false;
			gave.delete(m);
			if (t.n) t.whole ??= now();
			count();
			return;
		}
		t.whole = null;
		if (t.n >= bound(e)) {
			if (!e.gave) {
				e.gave = true;
				st.gaveUp++;
			}
			gave.add(m);
			e.at = 0;
			e.waiting = false;
			count();
			return;
		}
		e.gave = false;
		gave.delete(m);
		e.at = now() + waitFor(t.n);
		e.waiting = false;
		count();
		if (!H.frozen()) arm(e.at);
	}
	function drop(m) {
		const e = live.get(m);
		if (!e) return;
		live.delete(m);
		gave.delete(m);
		leave(m);
		if (e.job) cancel(e);
		count();
		if (![...live.values()].some((o) => o.at && !o.waiting)) {
			disarm();
			queued = false;
			again();
		}
	}
	/** Follows models that gave up and stayed loaded, and gives their tries back after a long absence. */
	function follow() {
		if (!gave.size) return;
		const near = nearest(new Set([...gave].map((m) => m.id)));
		for (const m of [...gave]) {
			const e = live.get(m);
			if (!inUse(m) || !(near.get(m.id)?.d <= reachOf(m))) {
				leave(m);
				continue;
			}
			const t = triesOf(m);
			t.away = null;
			if (t.n < bound(e)) schedule(m, e);
		}
	}
	function cancel(e) {
		const j = e.job;
		e.job = null;
		j.dead = true;
		for (const r of j.reads) if (r) r.dead = true;
		for (const t of j.tex) H.release(H.texs[t]);
		j.tex = [];
		flying--;
		owedGeo = owedGeo.map((v, i) => Math.max(0, v - j.geo[i]));
		if (queued) arm(now());
	}
	function nearest(ids) {
		const [x, z] = H.eye(), out = /* @__PURE__ */ new Map();
		for (const c of H.active) {
			const uses = c.allModels ?? c.models;
			if (c.state !== LIVE$8 || !uses?.length) continue;
			for (const id of uses) {
				if (!ids.has(id)) continue;
				const d = useGap(c, H.models[id], x, z);
				if (!(out.get(id)?.d <= d)) out.set(id, {
					d,
					c
				});
			}
		}
		return out;
	}
	function run() {
		disarm();
		queued = false;
		if (H.frozen()) return;
		const t = now(), list = [], ids = /* @__PURE__ */ new Set();
		for (const [m, e] of live) {
			if (!e.at || e.job) continue;
			if (e.at > t) {
				arm(e.at);
				continue;
			}
			if (!inUse(m) || H.held() || [...e.lost.keys()].some((k) => H.owes(m, k))) {
				e.waiting = true;
				continue;
			}
			ids.add(m.id);
		}
		const near = ids.size ? nearest(ids) : null;
		for (const id of ids) {
			const m = H.models[id], e = live.get(m), n = near.get(id);
			if (!n || n.d > reachOf(m)) {
				leave(m);
				e.waiting = true;
				continue;
			}
			triesOf(m).away = null;
			list.push({
				m,
				e,
				...n
			});
		}
		list.sort((a, b) => a.d - b.d);
		let counted = false, began = false;
		for (const { m, e, c } of list) {
			if (flying >= 6) {
				queued = true;
				break;
			}
			const ks = [...e.lost.keys()].sort((a, b) => a - b), geo = [
				0,
				0,
				0,
				0
			];
			for (const k of ks) (m.levels[k].g ?? H.guess(m.levels[k])).forEach((v, i) => {
				geo[i] += v;
			});
			if (!H.gov.modelRoom(c, geo.map((v, i) => v + owedGeo[i]), counted)) {
				counted = true;
				if (!e.waiting) st.waited++;
				e.waiting = true;
				continue;
			}
			counted = began = true;
			e.waiting = false;
			start(m, e, ks, geo);
		}
		again();
		still = began ? LOOK$2 : Math.min(STILL, still * 2);
	}
	function start(m, e, ks, geo) {
		const t = triesOf(m);
		tries.set(m, {
			n: t.n + 1,
			whole: null,
			away: null
		});
		st.asked++;
		const j = e.job = {
			dead: false,
			reads: [],
			tex: [],
			geo
		};
		flying++;
		owedGeo = owedGeo.map((v, i) => v + geo[i]);
		e.at = 0;
		const got = [];
		let left = ks.length;
		const end = () => {
			if (j.dead) return;
			e.job = null;
			flying--;
			owedGeo = owedGeo.map((v, i) => Math.max(0, v - geo[i]));
			if (got.length) {
				got.sort((a, b) => a[0] - b[0]);
				m.tex = m.tex.concat(j.tex);
				j.tex = [];
				for (const [k, r] of got) {
					H.gov.modelMend(m, k, r);
					e.lost.delete(k);
					e.have.add(k);
				}
				st.mended += got.length;
				const levels = got.map(([k, r]) => ({
					piece: r.parts[0],
					near: m.levels[k].near,
					far: m.levels[k].far,
					k
				}));
				H.emit({
					op: "boot-levels",
					id: m.id,
					matBase: m.matBase,
					levels,
					size: levels.reduce((s, l) => s + l.piece.buf.byteLength, 0),
					tex: m.tex.slice(),
					mgen: e.gen
				}, ...levels.map((l) => l.piece.buf));
			}
			schedule(m, e);
			if (queued) arm(now());
			H.changed();
		};
		const landed = () => {
			const have = new Set(m.tex), more = /* @__PURE__ */ new Set();
			for (const [, r] of got) H.texOf(m, r.mats, more);
			j.tex = [...more].filter((x) => !have.has(x));
			let n = j.tex.length + 1;
			const one = () => {
				if (!--n) end();
			};
			for (const x of j.tex) H.acquire(H.texs[x], -19, one);
			one();
		};
		for (const k of ks) {
			const r = H.load(m.levels[k], m, (r, err) => {
				if (j.dead) return;
				if (r) got.push([k, r]);
				else e.lost.set(k, String(err ?? "failed"));
				broke.get(m)?.delete(k);
				if (!--left) landed();
			});
			j.reads.push(r);
		}
	}
	return {
		stats: st,
		/** What a read of a level gave. */
		read(src, r, err, by) {
			const o = owner.get(src);
			if (!o) return;
			const [m, k] = o;
			if (r) {
				pieceOf.set(r.parts[0], k);
				if (r.g) src.g = r.g;
				broke.get(m)?.delete(k);
			} else if (err !== GONE && !by?.ghost && m.refs > 0) {
				if (!broke.has(m)) broke.set(m, /* @__PURE__ */ new Map());
				broke.get(m).set(k, String(err ?? "failed"));
			}
		},
		/** Watches what goes to the renderer. */
		sent(cmd) {
			if (cmd.op === "cell" && !cmd.more && st.owed) {
				this.planned();
				return;
			}
			if (cmd.op === "boot-done" && st.owed) {
				this.planned(true);
				return;
			}
			if (cmd.op === "unmodel") {
				const m = H.models[cmd.id];
				drop(m);
				broke.delete(m);
				return;
			}
			if (cmd.op !== "model" && cmd.op !== "boot-levels") return;
			const m = H.models[cmd.id];
			if (cmd.op === "model") {
				drop(m);
				triesOf(m).away = null;
				live.set(m, {
					gen: ++gen,
					have: /* @__PURE__ */ new Set(),
					lost: /* @__PURE__ */ new Map(),
					at: 0,
					waiting: false,
					job: null,
					gave: false
				});
			}
			const e = live.get(m);
			if (!e) return;
			cmd.mgen = e.gen;
			for (const l of cmd.levels) {
				l.k ??= pieceOf.get(l.piece);
				if (l.k === void 0) continue;
				e.have.add(l.k);
				e.lost.delete(l.k);
			}
			const b = broke.get(m);
			if (b) {
				for (const [k, why] of b) if (!e.have.has(k) && !e.lost.has(k)) {
					e.lost.set(k, why);
					st.failed++;
				}
				broke.delete(m);
				if (!e.job) schedule(m, e);
			} else if (!e.job && !e.lost.size && (e.at || e.gave)) schedule(m, e);
			else if (!e.job && e.waiting) this.planned(true);
		},
		/** Model m is about to be loaded anew. */
		begins(m) {
			broke.delete(m);
		},
		/** The renderer refused levels ks of model id. */
		refused(id, g, ks) {
			const m = H.models[id], e = live.get(m);
			if (!e || e.gen !== g) return;
			for (const k of ks) {
				if (!e.have.delete(k)) continue;
				e.lost.set(k, "refused");
				H.gov.modelLost(m, k);
				st.refused++;
			}
			if (!e.job) schedule(m, e);
		},
		/** Model m was let go or kept for a return. */
		left(m) {
			if (live.has(m) && !inUse(m)) leave(m);
		},
		/** Model m is in use again. */
		back(m) {
			const e = live.get(m);
			if (!e || !inUse(m)) return;
			const was = tries.get(m)?.away != null;
			if (!was && !e.waiting) return;
			if (was) {
				const t = triesOf(m);
				t.away = null;
				if (e.gave && t.n < bound(e)) schedule(m, e);
			}
			if (e.waiting && !H.frozen()) {
				still = LOOK$2;
				arm(Math.max(e.at, now()));
			}
		},
		/** The governor planned: models that waited may be due now. */
		planned(force) {
			if (H.frozen()) return;
			const t = now();
			if (!force && t - looked < LOOK$2) {
				for (const [m, e] of live) if (e.waiting && inUse(m)) {
					arm(looked + LOOK$2);
					break;
				}
				return;
			}
			looked = t;
			follow();
			for (const [m, e] of live) if (e.at && !e.job && inUse(m)) arm(Math.max(e.at, t));
		},
		frozen(on) {
			if (on) disarm();
			else this.planned(true);
		}
	};
}
const libOf = (t) => Array.isArray(t?.lib) && typeof t.lib[0] === "string" && t.lib[0] ? t.lib : null;
const away = /* @__PURE__ */ new Map(), taken = /* @__PURE__ */ new WeakSet();
let over = null;
/** Sends this thread's reads of the away packs in `table` where they are kept, whichever reader asks. */
function takeAway(table, G = globalThis) {
	if (taken.has(table)) return;
	taken.add(table);
	for (const k in table) {
		const p = table[k];
		if (p[3]) away.set(p[0], awayUrl(p[3][0], p[3][1], p[0]));
	}
	if (away.size && G.fetch !== over) {
		const inner = G.fetch;
		G.fetch = over = awayGet((u, o) => inner.call(G, u, o), (u) => away.get(u));
	}
}
/** [address, offset, length] of a texture's range, or null. */
function locate(table, t) {
	const l = libOf(t);
	if (l && globalThis.__shipped) return globalThis.__shipped.lib(l[0], l[1] ?? 0, t.len);
	const p = l && table?.[l[0]];
	if (!p) return null;
	if (p[3]) takeAway(table);
	const inner = l[1] ?? 0, len = t.len > 0 ? t.len : p[2] - inner;
	return inner >= 0 && len > 0 && inner + len <= p[2] ? [
		p[0],
		p[1] + inner,
		len
	] : null;
}
// load-heal.js
/** Milliseconds before the first replacement and the longest wait. */
const FIRST$3 = 1e3, LONGEST$4 = 16e3, 
/** Milliseconds between looks, of silence before a worker counts as hung, to start, and without a finished job. */
LOOK$1 = 2e3, SILENT = 15e3;
const KILLED$1 = "worker: the job killed its decode workers";
const sources = /* @__PURE__ */ new WeakMap();
/** Notes where `bytes` were read, so that they can be read again. */
function noteSource(bytes, src) {
	if (bytes && src) sources.set(bytes, src);
}
const sourceOf = (bytes) => sources.get(bytes);
const keyOf = (j) => {
	const s = j.src, { type, cls, how, gpu } = j.job;
	return `${type} ${s.f}:${s.off}:${s.len}${type === "tex" ? ` ${cls} ${how?.keep ?? ""} ${how?.want ?? ""} ${gpu ? 1 : 0}` : ""}`;
};
/**
* H: { pool, jobs, spawn(slot), reread(src, owner, done), queue(j), dispatch(), cancelled(j), drop(j), changed() }.
* `spawn` returns the new worker or throws.
*/
function healer(H, clock = () => performance.now()) {
	const st = {
		lost: 0,
		hung: 0,
		replaced: 0,
		retired: 0,
		retried: 0,
		recovered: 0,
		killed: 0,
		givenUp: 0,
		waiting: 0
	};
	const due = /* @__PURE__ */ new Map(), killers = /* @__PURE__ */ new Set(), reading = /* @__PURE__ */ new Set();
	let timer = 0, dog = 0, looked = 0, longest = 0, pinged = false, lostAt = -1e400, wake = 0, verdicts = [];
	function arm() {
		clearTimeout(timer);
		timer = 0;
		let next = 1e400;
		for (const at of due.values()) next = Math.min(next, at);
		st.waiting = due.size;
		if (next === 1e400) return;
		timer = setTimeout(replace, Math.max(0, next - clock()));
		timer.unref?.();
	}
	function replace() {
		timer = 0;
		const now = clock();
		for (const [s, at] of [...due]) {
			if (at > now) continue;
			due.delete(s);
			s.total++;
			try {
				H.spawn(s);
			} catch {
				plan(s);
				continue;
			}
			st.replaced++;
		}
		arm();
		H.dispatch();
		H.changed();
	}
	function plan(s) {
		if (s.row >= 5 || s.total >= 12) {
			st.givenUp++;
			return;
		}
		due.set(s, clock() + Math.min(LONGEST$4, FIRST$3 * 2 ** s.row++));
	}
	function watch() {
		if (dog || !H.jobs.size) return;
		looked = clock();
		dog = setTimeout(look, LOOK$1);
		dog.unref?.();
	}
	function look() {
		dog = 0;
		const now = clock(), gap = now - looked;
		looked = now;
		const paused = gap > 5e3 ? gap : 0;
		for (const w of [...H.pool]) {
			if (!w.n) continue;
			if (paused) {
				w.heard += paused;
				w.moved += paused;
				continue;
			}
			if (!pinged) continue;
			const silent = now - w.heard, still = now - w.moved;
			if (silent > (w.alive ? Math.max(15e3, longest * 3) : 3e4) || still > Math.max(6e4, longest * 4)) {
				st.hung++;
				lose(w, "worker hung");
				continue;
			}
		}
		if (H.jobs.size) {
			dog = setTimeout(look, LOOK$1);
			dog.unref?.();
		}
	}
	function later() {
		if (wake) return;
		wake = setTimeout(() => {
			wake = 0;
			const now = clock(), left = [];
			for (const j of verdicts) {
				if (now - j.verdict < 500) {
					left.push(j);
					continue;
				}
				if (j.src) killers.add(keyOf(j));
				st.killed++;
				fail(j, `${KILLED$1}: ${j.err}`);
			}
			verdicts = left;
			if (left.length || now - lostAt < 500) later();
			H.dispatch();
			H.changed();
		}, 250);
		wake.unref?.();
	}
	function fail(j, err) {
		j.w = null;
		j.job.bytes = j.job.bitmap = null;
		j.done(null, err);
	}
	function again(j, err) {
		if (H.cancelled(j)) return H.drop(j);
		if (!j.src) return fail(j, err);
		j.w = null;
		j.lost = true;
		j.job.bytes = j.job.bitmap = null;
		let back = false;
		const r = H.reread(j.src, j.owner, (bytes, e) => {
			back = true;
			reading.delete(j);
			j.reread = null;
			if (H.cancelled(j)) return H.drop(j);
			if (!bytes) return fail(j, e ?? err);
			if (j.bitmap) {
				delete j.job.bitmap;
				delete j.job.w;
				delete j.job.h;
				j.job.gpu = j.bitmap = false;
			}
			j.job.bytes = bytes;
			st.retried++;
			H.queue(j);
			H.dispatch();
		});
		if (!back) {
			j.reread = r;
			reading.add(j);
		}
	}
	function lose(w, err) {
		const at = H.pool.indexOf(w);
		if (at < 0) return;
		H.pool.splice(at, 1);
		w.w.onmessage = w.w.onerror = w.w.onmessageerror = null;
		w.w.terminate();
		st.lost++;
		const held = [];
		for (const [id, j] of H.jobs) if (j.w === w) {
			H.jobs.delete(id);
			held.push(j);
		}
		w.n = 0;
		w.alone = false;
		plan(w.slot);
		arm();
		const now = clock(), together = now - lostAt < 500, blamed = w.alive || !pinged;
		lostAt = now;
		if (together) for (const j of verdicts.splice(0)) {
			j.losses--;
			again(j, `worker: ${j.err}`);
		}
		later();
		for (const j of held) {
			if (blamed && !together) {
				j.losses = (j.losses ?? 0) + 1;
				if (j.alone || j.losses >= 3) {
					j.verdict = now;
					j.err = err;
					j.w = null;
					j.job.bytes = j.job.bitmap = null;
					verdicts.push(j);
					continue;
				}
				j.suspect = true;
			} else if (together && blamed) {
				j.suspect = true;
				if ((j.shared = (j.shared ?? 0) + 1) > 3) {
					fail(j, `worker: ${err}`);
					continue;
				}
			}
			again(j, `worker: ${err}`);
		}
		if (!H.jobs.size) {
			clearTimeout(dog);
			dog = 0;
		}
		H.dispatch();
		H.changed();
	}
	return {
		stats: st,
		/** A worker that was given its tables. */
		joined(w, s = {
			row: 0,
			total: 0
		}) {
			w.slot = s;
			w.alive = w.alone = false;
			w.done = 0;
			w.heard = w.moved = clock();
		},
		/** Whether a replacement is on its way. */
		waiting: () => due.size > 0,
		/** Whether this job killed workers before. */
		killer: (j) => killers.size > 0 && !!j.src && killers.has(keyOf(j)),
		/** Whether `w` may take another job. */
		free: (w) => !w.alone,
		/** Whether `j` may go to `w`. */
		fits: (j, w) => !j.suspect || !w.n && clock() - lostAt >= 500 && !verdicts.length && !H.pool.some((o) => o.alone),
		sent(w, j) {
			const now = clock();
			j.alone = !!j.suspect;
			w.alone = j.alone;
			j.at = now;
			if (w.n === 1) {
				w.moved = now;
				if (w.alive) w.heard = now;
			}
			if (j.job.bitmap) j.bitmap = true;
			j.job.alive = LOOK$1;
			watch();
		},
		heard(w) {
			w.heard = clock();
			w.alive = pinged = true;
		},
		finished(w, j, ok) {
			const now = clock();
			w.heard = w.moved = now;
			w.alive = true;
			w.alone = false;
			if (ok) {
				longest = Math.min(SILENT, Math.max(longest, now - j.at));
				if (++w.done >= 16) w.slot.row = 0;
				if (j.lost) st.recovered++;
			}
			if (!H.jobs.size) {
				clearTimeout(dog);
				dog = 0;
			}
		},
		/** Gives up reading again for jobs nobody wants. */
		sweep() {
			for (const j of reading) {
				if (!j.reread || !H.cancelled(j)) continue;
				j.reread.dead = true;
				j.reread = null;
				reading.delete(j);
				H.drop(j);
			}
		},
		lose,
		/** Ends an idle worker on purpose. It does not count as lost and is not replaced. The last worker stays. */
		retire(w) {
			const at = H.pool.indexOf(w);
			if (at < 0 || w.n || H.pool.length < 2) return false;
			H.pool.splice(at, 1);
			w.w.onmessage = w.w.onerror = w.w.onmessageerror = null;
			w.w.terminate();
			st.retired++;
			return true;
		}
	};
}
new URL("../decode/decode.js", import.meta.url).href, Object.assign(() => {
	"use strict";
	const SLATE = 827608147, FC1 = 3228486;
	const LANES = 13;
	const STRIDE = [
		32,
		4,
		48,
		64
	], NAMES = [
		"vert",
		"index",
		"cluster",
		"inst"
	];
	const PREV = 0, NEAR = 1, PARA = 2, ECHO = 3, FLOW = 4, MID = 5, AXIS = 6;
	const FOLD = 4;
	async function init(_shared) {}
	/** `bytes`: the stored range. Returns what readPiece returns: { buf, vert, index, cluster, inst }. */
	async function decode(bytes, meta) {
		const b = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const h = new DataView(b.buffer, b.byteOffset, b.byteLength), magic = b.byteLength >= 8 ? h.getUint32(0, true) : 0;
		if (magic === FC1) {
			const n = h.getUint32(4, true);
			if (n > 2 ** 30) throw new Error("fc1: too large");
			return read(expand(await inflate(b.subarray(8), n)));
		}
		if (magic === SLATE) return read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
		return read((await inflate(b, meta?.raw)).buffer);
	}
	const zlib = globalThis.process?.getBuiltinModule?.("node:zlib");
	async function inflate(b, size) {
		if (zlib) {
			const o = zlib.inflateRawSync(b, { chunkSize: Math.max(size || 65536, 64) });
			return o.byteOffset === 0 && o.byteLength === o.buffer.byteLength ? new Uint8Array(o.buffer) : new Uint8Array(o);
		}
		const ds = new DecompressionStream("deflate-raw"), w = ds.writable.getWriter();
		w.write(b).catch(() => {});
		w.close().catch(() => {});
		const r = ds.readable.getReader();
		let out = new Uint8Array(size || b.byteLength * 4), at = 0;
		for (;;) {
			const { done, value } = await r.read();
			if (done) break;
			if (at + value.length > out.length) {
				const g = new Uint8Array(Math.max(out.length * 2, at + value.length));
				g.set(out.subarray(0, at));
				out = g;
			}
			out.set(value, at);
			at += value.length;
		}
		return at === out.length ? out : out.slice(0, at);
	}
	function read(buf) {
		const h = new Uint32Array(buf, 0, 4);
		if (h[0] !== SLATE) throw new Error("fc1: not a slate piece");
		const t = new Uint32Array(buf, 16, h[1] * 4), p = { buf };
		for (let k = 0; k < 4; k++) {
			p[NAMES[k]] = {
				off: 0,
				bytes: 0,
				count: 0
			};
			for (let i = 0; i < h[1]; i++) if (t[i * 4] === k + 1) p[NAMES[k]] = {
				off: t[i * 4 + 1],
				bytes: t[i * 4 + 2],
				count: t[i * 4 + 2] / STRIDE[k]
			};
		}
		return p;
	}
	function layout(counts) {
		const offs = [];
		let end = 80;
		for (let k = 0; k < 4; k++) {
			offs.push(end);
			end += counts[k] * STRIDE[k] + 15 & -16;
		}
		const out = new ArrayBuffer(end), H = new Uint32Array(out, 0, 20);
		H[0] = SLATE;
		H[1] = 4;
		H[2] = end;
		for (let k = 0; k < 4; k++) {
			H[4 + k * 4] = k + 1;
			H[5 + k * 4] = offs[k];
			H[6 + k * 4] = counts[k] * STRIDE[k];
		}
		return {
			out,
			offs
		};
	}
	class In {
		constructor(b, at = 0) {
			this.b = b;
			this.at = at;
		}
		u() {
			const b = this.b;
			let c = b[this.at++];
			if (c < 128) return c;
			let v = c & 127, s = 7;
			do {
				if (this.at >= b.length || s > 28) throw new Error("fc1: bad number");
				c = b[this.at++];
				v |= (c & 127) << s;
				s += 7;
			} while (c & 128);
			return v >>> 0;
		}
		s() {
			const v = this.u();
			return v >>> 1 ^ -(v & 1);
		}
		/** n signed values. */
		col(n, out) {
			const b = this.b, tag = b[this.at++];
			let at = this.at;
			if (n > 2 ** 27) throw new Error("fc1: bad column");
			const fresh = !out;
			if (fresh) out = new Int32Array(n);
			if (tag === 0) {
				if (!fresh) out.fill(0, 0, n);
				return out;
			}
			if (tag <= 4) {
				if (at + n * tag > b.length) throw new Error("fc1: short column");
				const o1 = at + n, o2 = o1 + n, o3 = o2 + n;
				if (tag === 1) for (let i = 0; i < n; i++) {
					const v = b[at + i];
					out[i] = v >>> 1 ^ -(v & 1);
				}
				else if (tag === 2) for (let i = 0; i < n; i++) {
					const v = b[at + i] | b[o1 + i] << 8;
					out[i] = v >>> 1 ^ -(v & 1);
				}
				else if (tag === 3) for (let i = 0; i < n; i++) {
					const v = b[at + i] | b[o1 + i] << 8 | b[o2 + i] << 16;
					out[i] = v >>> 1 ^ -(v & 1);
				}
				else for (let i = 0; i < n; i++) {
					const v = b[at + i] | b[o1 + i] << 8 | b[o2 + i] << 16 | b[o3 + i] << 24;
					out[i] = v >>> 1 ^ -(v & 1);
				}
				this.at = at + n * tag;
				return out;
			}
			if (tag === 6) {
				const v = this.s();
				out.fill(v, 0, n);
				return out;
			}
			for (let i = 0; i < n;) {
				let v = b[at++];
				if (v > 127) {
					let c = b[at++];
					v = v & 127 | (c & 127) << 7;
					if (c > 127) {
						c = b[at++];
						v |= (c & 127) << 14;
						if (c > 127) {
							c = b[at++];
							v |= (c & 127) << 21;
							if (c > 127) v |= b[at++] << 28;
						}
					}
				}
				if (v !== 0) {
					v = v - 1 | 0;
					out[i++] = v >>> 1 ^ -(v & 1);
					continue;
				}
				this.at = at;
				const k = this.u();
				at = this.at;
				if (k === 0xffffffff) {
					out[i++] = -0x80000000;
					continue;
				}
				const e = i + k + FOLD;
				if (e > n) throw new Error("fc1: bad run");
				if (!fresh) out.fill(0, i, e);
				i = e;
			}
			if (at > b.length) throw new Error("fc1: short column");
			this.at = at;
			return out;
		}
		/** n exact words. */
		words(n) {
			const c = this.col(n);
			let v = 0;
			for (let i = 0; i < n; i++) c[i] = v = v + c[i] | 0;
			return c;
		}
	}
	const unord = (o) => o < 0 ? o ^ 0x7fffffff : o;
	/**
	* For every vertex: A, a neighbour already known (the vertex before when there is none); B and C such that the
	* vertex is expected at A + B - C, or -1; and its role: 0 opens a loose triangle, 1 and 2 follow in it, 3 other.
	*/
	const pool = [];
	function scratch(i, n, T = Int32Array) {
		let a = pool[i];
		if (!a || a.length < n) a = pool[i] = new T(Math.max(n, 4096, (a?.length ?? 0) * 1.5 | 0));
		return a;
	}
	const release = () => {
		if (pool[0]?.length > 1 << 20) pool.length = 0;
	};
	const TK = /* @__PURE__ */ new Int32Array(2048), TO = /* @__PURE__ */ new Int32Array(2048), TG = /* @__PURE__ */ new Int32Array(2048);
	let tgen = 0;
	function topology(I, first, count, base, nc, nv) {
		const A = scratch(0, nv), B = scratch(1, nv), C = scratch(2, nv), R = scratch(3, nv, Uint8Array);
		B.fill(-1, 0, nv);
		C.fill(-1, 0, nv);
		const key = TK, opp = TO, gen = TG;
		let next = 0;
		for (let c = 0; c < nc; c++) {
			const f = first[c], e = f + count[c], o = base[c], g = ++tgen;
			for (let i = f; i < e; i += 3) {
				const x = o + I[i], y = o + I[i + 1], z = o + I[i + 2];
				if (x >= next) {
					A[next] = next ? next - 1 : -1;
					R[next++] = 0;
					if (y >= next) {
						A[next] = x;
						R[next++] = 1;
						if (z >= next) {
							A[next] = y;
							B[next] = x;
							R[next++] = 2;
						}
					} else if (z >= next) {
						A[next] = x;
						R[next++] = 3;
					}
				} else if (y >= next) {
					if (z >= next) {
						A[next] = x;
						R[next++] = 1;
						if (z >= next) {
							A[next] = y;
							B[next] = x;
							R[next++] = 2;
						}
					} else {
						A[next] = x;
						R[next++] = 3;
					}
				} else if (z >= next) {
					const k = I[i + 1] << 12 | I[i], s = Math.imul(k, 0x9e3779b1) >>> 21;
					A[next] = x;
					B[next] = y;
					R[next] = 3;
					if (gen[s] === g && key[s] === k) C[next] = opp[s];
					next++;
				}
				const i0 = I[i], i1 = I[i + 1], i2 = I[i + 2];
				let k = i0 << 12 | i1, s = Math.imul(k, 0x9e3779b1) >>> 21;
				key[s] = k;
				opp[s] = z;
				gen[s] = g;
				k = i1 << 12 | i2;
				s = Math.imul(k, 0x9e3779b1) >>> 21;
				key[s] = k;
				opp[s] = x;
				gen[s] = g;
				k = i2 << 12 | i0;
				s = Math.imul(k, 0x9e3779b1) >>> 21;
				key[s] = k;
				opp[s] = y;
				gen[s] = g;
			}
		}
		return {
			A,
			B,
			C,
			R
		};
	}
	/** Adds residuals in place for one lane under predictor `how`. */
	function undo(Q, n, how, t, flow) {
		const { A, B, C, R } = t;
		switch (how) {
			case PREV: {
				let p = Q[0];
				for (let v = 1; v < n; v++) Q[v] = p = Q[v] + p | 0;
				return;
			}
			case NEAR:
				for (let v = 1; v < n; v++) Q[v] = Q[v] + Q[A[v]] | 0;
				return;
			case PARA:
				for (let v = 1; v < n; v++) {
					const c = C[v];
					let a = Q[A[v]];
					if (c >= 0) a = a + Q[B[v]] - Q[c] | 0;
					Q[v] = Q[v] + a | 0;
				}
				return;
			case MID:
				for (let v = 1; v < n; v++) {
					const c = C[v], b = B[v], a = Q[A[v]];
					Q[v] = Q[v] + (c >= 0 ? a + Q[b] - Q[c] : b >= 0 ? a + Q[b] >> 1 : a) | 0;
				}
				return;
			case ECHO: {
				const echo = /* @__PURE__ */ new Int32Array(4);
				for (let v = 1; v < n; v++) {
					const c = C[v], a = Q[A[v]];
					if (c >= 0) Q[v] = Q[v] + a + Q[B[v]] - Q[c] | 0;
					else {
						const r = R[v], q = Q[v] + a + echo[r] | 0;
						Q[v] = q;
						echo[r] = q - a | 0;
					}
				}
				return;
			}
			case FLOW:
				flowLane(Q, Q, n, t, flow, false);
				return;
			case AXIS:
				axisLane(Q, Q, n, t, flow, false);
				return;
			default: throw new Error("fc1: bad predictor");
		}
	}
	/** A coordinate that follows position along the gradient last seen for its material and facing. */
	function flowLane(Q, D, n, t, flow, enc) {
		const { A, B, C } = t, { X, Y, Z, slot } = flow, G = new Float64Array(flow.slots * 3);
		if (enc && n) D[0] = Q[0];
		for (let v = 1; v < n; v++) {
			const a = A[v], c = C[v], g = slot[v] * 3;
			let p;
			if (c >= 0) p = Q[a] + Q[B[v]] - Q[c] | 0;
			else p = Q[a] + Math.round(G[g] * (X[v] - X[a]) + G[g + 1] * (Y[v] - Y[a]) + G[g + 2] * (Z[v] - Z[a])) | 0;
			let q;
			if (enc) {
				q = Q[v];
				D[v] = q - p | 0;
			} else q = Q[v] = p + D[v] | 0;
			const b = B[v];
			if (b >= 0 && c < 0) {
				const ux = X[a] - X[b], uy = Y[a] - Y[b], uz = Z[a] - Z[b], wx = X[v] - X[b], wy = Y[v] - Y[b], wz = Z[v] - Z[b];
				const uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, uw = ux * wx + uy * wy + uz * wz, det = uu * ww - uw * uw;
				if (det > 1e-6 * uu * ww) {
					const du = Q[a] - Q[b], dw = q - Q[b], s = (du * ww - dw * uw) / det, r = (dw * uu - du * uw) / det;
					G[g] = s * ux + r * wx;
					G[g + 1] = s * uy + r * wy;
					G[g + 2] = s * uz + r * wz;
				}
			}
		}
	}
	/**
	* A coordinate projected from one world axis. Each loose face names its axis, or keeps the last one used for its
	* facing; the offset from the projection is remembered per facing and axis.
	*/
	function axisLane(Q, D, n, t, flow, enc) {
		const { A, B, C, R } = t, P = [
			flow.X,
			flow.Y,
			flow.Z
		], { face, scale, dirs } = flow, k = flow.k;
		const last = /* @__PURE__ */ new Int8Array(6), off = /* @__PURE__ */ new Int32Array(42), seen = /* @__PURE__ */ new Uint8Array(42);
		for (let o = 0; o < 6; o++) last[o] = k ? o === 2 || o === 3 ? 5 : 3 : o < 2 ? o ? 5 : 6 : o < 4 ? 1 : o === 4 ? 1 : 2;
		let j = 0, d = 0, o = 0, start = 0, ax = P[0], f = 0;
		for (let v = 0; v < n; v++) {
			const a = A[v], c = C[v], r = R[v];
			let p;
			if (r === 0) {
				o = face[v];
				start = v;
				if (v + 1 < n && R[v + 1] === 1) {
					if (enc) {
						d = flow.choose(v, o, last[o]);
						dirs[j++] = d === last[o] ? 0 : d + 1;
					} else {
						const e = dirs[j++];
						d = e ? e - 1 : last[o];
					}
					last[o] = d;
				} else d = last[o];
				ax = P[d ? d - 1 >> 1 : 0];
				f = d ? (d & 1 ? 1 : -1) * scale[v] : 0;
				const m = o * 7 + d;
				p = d && seen[m] ? off[m] + Math.round(ax[v] * f) | 0 : a < 0 ? 0 : Q[a];
			} else if (c >= 0) p = Q[a] + Q[B[v]] - Q[c] | 0;
			else if (r === 1 && a !== start) {
				start = a;
				p = Q[a] + Math.round((ax[v] - ax[a]) * f) | 0;
			} else if (r === 3) p = Q[a] + Math.round((ax[v] - ax[a]) * f) | 0;
			else p = Q[start] + Math.round((ax[v] - ax[start]) * f) | 0;
			let q;
			if (enc) {
				q = Q[v];
				D[v] = q - p | 0;
			} else q = Q[v] = p + D[v] | 0;
			if (r === 0 && d) {
				const m = o * 7 + d;
				off[m] = q - Math.round(ax[v] * f) | 0;
				seen[m] = 1;
			}
		}
	}
	/** Which way a normal mostly faces, from its octahedral pair. */
	function facing(u, v, one) {
		let x = u / one, y = v / one;
		const z = 1 - Math.abs(x) - Math.abs(y);
		if (z < 0) {
			const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1);
			y = (1 - Math.abs(x)) * (y < 0 ? -1 : 1);
			x = a;
		}
		const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
		return ay > ax && ay > az ? y > 0 ? 2 : 3 : ax > az ? x > 0 ? 0 : 1 : z > 0 ? 4 : 5;
	}
	/** Gradient memory per material and facing. `rank` numbers the piece's materials. */
	function slots(rank, nm, nx, ny, one, n) {
		const slot = scratch(22, n);
		let lx = 1e9, ly = 0, f = 0;
		for (let v = 0; v < n; v++) {
			if (nx[v] !== lx || ny[v] !== ly) {
				lx = nx[v];
				ly = ny[v];
				f = facing(lx, ly, one);
			}
			slot[v] = rank[v] * 6 + f;
		}
		return {
			slot,
			slots: nm * 6
		};
	}
	function axes(rank, per, nx, ny, one, n) {
		const face = scratch(23, n, Uint8Array), scale = scratch(24, n, Float64Array);
		let lx = 1e9, ly = 0, f = 0;
		for (let v = 0; v < n; v++) {
			if (nx[v] !== lx || ny[v] !== ly) {
				lx = nx[v];
				ly = ny[v];
				f = facing(lx, ly, one);
			}
			face[v] = f;
			scale[v] = per[rank[v]];
		}
		return {
			face,
			scale
		};
	}
	const rankOf = /* @__PURE__ */ new Int32Array(65536);
	function indices(I, tc, ic, first, count, per, nc) {
		let j = 0;
		for (let c = 0; c < nc; c++) {
			let next = 0, x = 0, y = 0, z = 0;
			for (let i = first[c], e = i + count[c]; i < e; i += 3) {
				const k = tc[i / 3 | 0];
				let a, b, d;
				if (k === 0) {
					a = next;
					b = next + 1;
					d = next + 2;
					next += 3;
				} else if (k <= 3) {
					if (k === 1) {
						a = z;
						b = y;
					} else if (k === 2) {
						a = x;
						b = z;
					} else {
						a = y;
						b = x;
					}
					d = next++;
				} else {
					let q = ic[j++];
					a = q ? next - q : next++;
					q = ic[j++];
					b = q ? next - q : next++;
					q = ic[j++];
					d = q ? next - q : next++;
					if (!(a >= 0 && b >= 0 && d >= 0)) throw new Error("fc1: bad index");
				}
				if (next > per[c]) throw new Error("fc1: bad index");
				I[i] = x = a;
				I[i + 1] = y = b;
				I[i + 2] = z = d;
			}
			if (next !== per[c]) throw new Error("fc1: bad index");
		}
	}
	/** Corners that sit where an earlier one does: code 0 none, 1 the same distance back as before, else a change of it. */
	function weld(code, n) {
		let d = 0;
		for (let v = 0; v < n; v++) {
			const c = code[v];
			if (c === 0) {
				code[v] = -1;
				continue;
			}
			if (c !== 1) d += c > 0 ? c - 1 : c;
			if (d <= 0 || d > v) throw new Error("fc1: bad weld");
			code[v] = v - d;
		}
		return code;
	}
	function undoWeld(Q, n, how, t, W) {
		const { A, B, C } = t;
		for (let v = 1; v < n; v++) {
			const w = W[v];
			if (w >= 0) {
				Q[v] = Q[w];
				continue;
			}
			let a = Q[A[v]];
			if (how === PREV) a = Q[v - 1];
			else if (how === PARA) {
				const c = C[v];
				if (c >= 0) a = a + Q[B[v]] - Q[c] | 0;
			}
			Q[v] = Q[v] + a | 0;
		}
	}
	function merge(D, R, S0, S1, n) {
		let i = 0, j = 0;
		for (let v = 0; v < n; v++) {
			const k = R[v] ? 1 : 0;
			D[v] = k ? S1[j] : S0[i];
			j += k;
			i += 1 - k;
		}
	}
	function startsOf(R, n) {
		let s = 0;
		for (let v = 0; v < n; v++) if (!R[v]) s++;
		return s;
	}
	class Lanes {
		constructor(r, t, n) {
			this.r = r;
			this.t = t;
			this.n = n;
			this.how = new Uint8Array(LANES);
			this.starts = -1;
			for (let k = 0; k < LANES; k++) this.how[k] = r.u();
		}
		kind(k) {
			return this.how[k] & 15;
		}
		get(k, flow, W) {
			const r = this.r, n = this.n, h = this.how[k], D = scratch(4 + k, n);
			if (h & 16) {
				if (this.starts < 0) this.starts = startsOf(this.t.R, n);
				const s = this.starts, S0 = r.col(s, scratch(20, s)), S1 = r.col(n - s, scratch(21, n - s));
				merge(D, this.t.R, S0, S1, n);
			} else {
				if (r.b[r.at] === 0 && h <= PARA) {
					r.at++;
					D.fill(0, 0, n);
					return D;
				}
				r.col(n, D);
			}
			if (W) undoWeld(D, n, h & 15, this.t, W);
			else undo(D, n, h & 15, this.t, flow);
			return D;
		}
	}
	function putIds(vu, M, E, n) {
		for (let v = 0; v < n; v++) vu[v * 8 + 7] = M[v] & 65535 | E[v] << 16;
	}
	function putPos(vf, vu, X, Y, Z, s, n) {
		if (s) for (let v = 0, f = 0; v < n; v++, f += 8) {
			vf[f] = X[v] * s;
			vf[f + 1] = Y[v] * s;
			vf[f + 2] = Z[v] * s;
		}
		else for (let v = 0, f = 0; v < n; v++, f += 8) {
			vu[f] = unord(X[v]);
			vu[f + 1] = unord(Y[v]);
			vu[f + 2] = unord(Z[v]);
		}
	}
	function putTable(vu, at, tb, q, n) {
		for (let v = 0; v < n; v++) vu[v * 8 + at] = tb[q[v]];
	}
	function putNrm(vu, x, y, sh, n) {
		for (let v = 0; v < n; v++) vu[v * 8 + 3] = x[v] << sh & 65535 | y[v] << sh << 16;
	}
	const moreOf = /* @__PURE__ */ new Uint8Array(65536);
	function putNrmBy(vu, x, y, M, sh, n) {
		for (let v = 0; v < n; v++) {
			const m = moreOf[M[v] & 65535];
			x[v] <<= m;
			y[v] <<= m;
			vu[v * 8 + 3] = x[v] << sh & 65535 | y[v] << sh << 16;
		}
	}
	function getNrm(vu, x, y, n) {
		for (let v = 0; v < n; v++) {
			const w = vu[v * 8 + 3];
			x[v] = w << 16 >> 16;
			y[v] = w >> 16;
		}
	}
	function ranks(rank, M, n) {
		for (let v = 0; v < n; v++) rank[v] = rankOf[M[v] & 65535];
	}
	function putUv(vf, vu, U, W, steps, rank, n) {
		for (let v = 0; v < n; v++) {
			const s = steps[rank[v]];
			if (s) {
				vf[v * 8 + 4] = U[v] * s;
				vf[v * 8 + 5] = W[v] * s;
			} else {
				vu[v * 8 + 4] = unord(U[v]);
				vu[v * 8 + 5] = unord(W[v]);
			}
		}
	}
	function ungreen(a, b, c, n) {
		for (let v = 0; v < n; v++) {
			a[v] += b[v];
			c[v] += b[v];
		}
	}
	function putCol(vu, a, b, c, d, cs, n) {
		if (!cs) {
			for (let v = 0; v < n; v++) vu[v * 8 + 6] = a[v] | b[v] << 8 | c[v] << 16 | d[v] << 24;
			return;
		}
		const up = /* @__PURE__ */ new Uint8Array(256);
		for (let x = 0; x < 256 >> cs; x++) up[x] = x << cs | x >> 8 - 2 * cs;
		for (let v = 0; v < n; v++) vu[v * 8 + 6] = up[a[v]] | up[b[v]] << 8 | up[c[v]] << 16 | up[d[v]] << 24;
	}
	function vertices(r, t, nv, flags, vf, vu) {
		const L = new Lanes(r, t, nv), k5 = L.kind(5), k6 = L.kind(6);
		const M = L.get(11, null);
		putIds(vu, M, L.get(12, null), nv);
		const ps = flags & 2 ? 0 : 2 ** r.s();
		let X, Y, Z;
		if (flags & 64) {
			const W = weld(r.col(nv, scratch(30, nv)), nv);
			X = L.get(0, null, W);
			Y = L.get(1, null, W);
			Z = L.get(2, null, W);
		} else {
			X = L.get(0, null);
			Y = L.get(1, null);
			Z = L.get(2, null);
		}
		putPos(vf, vu, X, Y, Z, ps, nv);
		const flows = k5 === FLOW || k6 === FLOW, axial = k5 === AXIS || k6 === AXIS;
		const sh = r.u();
		let nx = null, ny = null, one = 32767;
		if (sh === 99) {
			putTable(vu, 3, r.words(r.u()), L.get(3, null), nv);
			if (flows || axial) {
				nx = scratch(26, nv);
				ny = scratch(27, nv);
				getNrm(vu, nx, ny, nv);
			}
		} else if (sh === 98) {
			const base = r.u(), n = r.u(), ms = r.words(n), ss = r.col(n);
			for (let i = 0; i < n; i++) moreOf[ms[i] & 65535] = ss[i];
			nx = L.get(3, null);
			ny = L.get(4, null);
			putNrmBy(vu, nx, ny, M, base, nv);
			for (let i = 0; i < n; i++) moreOf[ms[i] & 65535] = 0;
			one = 32767 >> base;
		} else {
			nx = L.get(3, null);
			ny = L.get(4, null);
			putNrm(vu, nx, ny, sh, nv);
			one = 32767 >> sh;
		}
		const nm = r.u(), mm = r.words(nm), me = r.col(nm), steps = new Float64Array(nm), rank = scratch(25, nv);
		for (let i = 0; i < nm; i++) {
			steps[i] = me[i] === 127 ? 0 : 2 ** me[i];
			rankOf[mm[i] & 65535] = i;
		}
		ranks(rank, M, nv);
		let flow = null, ax = null;
		if (flows) {
			const s = slots(rank, nm, nx, ny, one, nv);
			flow = {
				X,
				Y,
				Z,
				slot: s.slot,
				slots: s.slots
			};
		}
		if (axial) {
			const sc = r.col(nm), per = new Float64Array(nm);
			for (let i = 0; i < nm; i++) per[i] = sc[i] / 4096;
			const s = axes(rank, per, nx, ny, one, nv);
			ax = {
				X,
				Y,
				Z,
				face: s.face,
				scale: s.scale,
				k: 0,
				dirs: null
			};
		}
		let U, W;
		for (let k = 5; k < 7; k++) {
			let q;
			if (L.kind(k) === AXIS) {
				ax.k = k - 5;
				ax.dirs = r.col(r.u());
				q = L.get(k, ax);
			} else q = L.get(k, flow);
			if (k === 5) U = q;
			else W = q;
		}
		putUv(vf, vu, U, W, steps, rank, nv);
		if (flags & 32) {
			const n = r.u(), at = r.words(n), a = r.words(n), b = r.words(n);
			for (let i = 0; i < n; i++) {
				vu[at[i] * 8 + 4] = a[i];
				vu[at[i] * 8 + 5] = b[i];
			}
		}
		if (flags & 8) putTable(vu, 6, r.words(r.u()), L.get(7, null), nv);
		else {
			const cs = r.u(), a = L.get(7, null), b = L.get(8, null), c = L.get(9, null), d = L.get(10, null);
			if (cs & 8) ungreen(a, b, c, nv);
			putCol(vu, a, b, c, d, cs & 7, nv);
		}
	}
	/** Centred, scaled template coordinates. */
	function frame(uv, at, n, A, B) {
		let mu = 0, mv = 0;
		for (let i = 0; i < n; i++) {
			mu += uv[(at + i) * 2] / n;
			mv += uv[(at + i) * 2 + 1] / n;
		}
		let uu = 0, ww = 0;
		for (let i = 0; i < n; i++) {
			const a = uv[(at + i) * 2] - mu, b = uv[(at + i) * 2 + 1] - mv;
			uu += a * a;
			ww += b * b;
		}
		const su = Math.sqrt(uu / n) || 1, sv = Math.sqrt(ww / n) || 1;
		for (let i = 0; i < n; i++) {
			A[at + i] = (uv[(at + i) * 2] - mu) / su;
			B[at + i] = (uv[(at + i) * 2 + 1] - mv) / sv;
		}
	}
	function oct(x, y, z) {
		const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
		let u = x / s, v = y / s;
		if (z < 0) {
			const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1);
			v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1);
			u = a;
		}
		return Math.round(u * 32767) & 65535 | (Math.round(v * 32767) & 65535) << 16;
	}
	const NCH = 10;
	function cards(r, head, first, count, base, per, nc, vf, vu, I) {
		const { perC, nT, gOf } = head;
		const G = [];
		for (let g = 0, n = r.u(); g < n; g++) {
			const mat = r.u(), kind = r.u(), big = r.u(), size = r.u() / 65536, drop = r.u(), nq = r.u(), fq = r.u(), cardsN = r.u();
			G.push({
				mat,
				kind,
				big,
				step: Math.max(.002, size / 24),
				fs: size / fq,
				rs: size / 12,
				drop,
				nq,
				n: cardsN,
				top: 255 >> drop
			});
		}
		const tn = r.col(nT), ti = r.col(nT), tv = new Int32Array(nT + 1), tt = new Int32Array(nT + 1);
		for (let i = 0; i < nT; i++) {
			tv[i + 1] = tv[i] + tn[i];
			tt[i + 1] = tt[i] + ti[i];
		}
		const uv = r.words(tv[nT] * 2), tix = r.col(tt[nT]), A = new Float64Array(tv[nT]), B = new Float64Array(tv[nT]);
		for (let i = 0; i < nT; i++) frame(uv, tv[i], tn[i], A, B);
		let total = 0;
		for (const g of G) total += g.n;
		const which = r.col(total);
		for (const g of G) {
			const n = g.n;
			g.c = [
				r.words(n),
				r.words(n),
				r.words(n)
			];
			g.ax = [
				r.col(n),
				r.col(n),
				r.col(n),
				r.col(n),
				r.col(n),
				r.col(n)
			];
			g.res = g.big ? r.col(r.u()) : null;
			g.ch = g.kind === 2 ? [r.words(n)] : Array.from({ length: NCH }, () => r.words(n));
			if (g.kind === 1 && g.big) {
				g.sn = r.col(n * 6);
				g.sl = [r.col(n * 8), r.col(n * 8)];
			}
			g.at = 0;
			g.ri = 0;
			g.up = /* @__PURE__ */ new Uint8Array(256);
			for (let x = 0; x <= g.top; x++) g.up[x] = Math.round(x * 255 / g.top);
		}
		const F = /* @__PURE__ */ new Float64Array(9), L = /* @__PURE__ */ new Float64Array(8);
		let w = 0;
		for (let c = 0; c < nc; c++) {
			if (!perC[c]) continue;
			const g = G[gOf[c]];
			let v = per[c], i = first[c] + count[c];
			const end = v + perC[c];
			while (v < end) {
				const t = which[w++], k = g.at++, t0 = tv[t], n = tn[t];
				if (!(k < g.n) || v + n > end) throw new Error("fc1: bad card");
				for (let a = 0; a < 3; a++) {
					F[a * 3] = g.c[a][k] * g.step;
					F[a * 3 + 1] = g.ax[a * 2][k] * g.fs;
					F[a * 3 + 2] = g.ax[a * 2 + 1][k] * g.fs;
				}
				let nx = 0, ny = 1, nz = 0, nw = oct(0, 1, 0), col = -1, id = g.mat;
				if (g.kind === 2) id = g.mat | g.ch[0][k] << 26;
				else {
					nx = g.ch[0][k] / g.nq;
					ny = g.ch[1][k] / g.nq;
					nz = 1 - Math.abs(nx) - Math.abs(ny);
					const s = Math.max(-nz, 0);
					nx += nx >= 0 ? -s : s;
					ny += ny >= 0 ? -s : s;
					const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
					nx /= l;
					ny /= l;
					nz /= l;
					nw = oct(nx, ny, nz);
					for (let q = 0; q < 8; q++) L[q] = g.ch[q + 2][k];
					col = g.up[L[0]] | g.up[L[1]] << 8 | g.up[L[2]] << 16 | g.up[L[3]] << 24;
					id = g.mat | L[4] << 16 | L[5] << 20 | L[6] << 24 | L[7] << 28;
				}
				for (let j = 0; j < n; j++) {
					const a = A[t0 + j], b = B[t0 + j], f = (base[c] + v + j) * 8;
					let x = F[0] + F[1] * a + F[2] * b, y = F[3] + F[4] * a + F[5] * b, z = F[6] + F[7] * a + F[8] * b;
					if (g.big) {
						x += g.res[g.ri++] * g.rs;
						y += g.res[g.ri++] * g.rs;
						z += g.res[g.ri++] * g.rs;
					}
					vf[f] = x;
					vf[f + 1] = y;
					vf[f + 2] = z;
					vf[f + 4] = uv[(t0 + j) * 2] / 4096;
					vf[f + 5] = uv[(t0 + j) * 2 + 1] / 4096;
					if (g.big && g.kind === 1) {
						const s = g.sn, o = k * 6;
						vu[f + 3] = oct(nx + (s[o] * a + s[o + 1] * b) / 8, ny + (s[o + 2] * a + s[o + 3] * b) / 8, nz + (s[o + 4] * a + s[o + 5] * b) / 8);
						let cc = 0, e = g.mat;
						for (let q = 0; q < 8; q++) {
							const S = g.sl[q >> 2], p = k * 8 + (q & 3) * 2, top = q < 4 ? g.top : 15;
							let m = Math.round(L[q] + S[p] * a + S[p + 1] * b);
							m = m < 0 ? 0 : m > top ? top : m;
							if (q < 4) cc |= g.up[m] << q * 8;
							else e |= m << q * 4;
						}
						vu[f + 6] = cc;
						vu[f + 7] = e;
					} else {
						vu[f + 3] = nw;
						vu[f + 6] = col;
						vu[f + 7] = id;
					}
				}
				for (let j = tt[t]; j < tt[t + 1]; j++) I[i++] = v + tix[j];
				v += n;
			}
		}
	}
	function expand(b) {
		const r = new In(b);
		if (r.u() !== 1) throw new Error("fc1: unknown version");
		const nv = r.u(), ni = r.u(), nc = r.u(), nn = r.u(), flags = r.u();
		if (nv * 32 + ni * 4 + nc * 48 + nn * 64 > 2 ** 30) throw new Error("fc1: too large");
		const { out, offs } = layout([
			nv,
			ni,
			nc,
			nn
		]);
		const vf = new Float32Array(out, offs[0], nv * 8), vu = new Uint32Array(out, offs[0], nv * 8), I = new Uint32Array(out, offs[1], ni);
		const cf = new Float32Array(out, offs[2], nc * 12), cu = new Uint32Array(out, offs[2], nc * 12);
		const nu = new Int32Array(out, offs[3], nn * 16);
		const count = r.col(nc), per = r.col(nc), first = new Int32Array(nc), base = new Int32Array(nc);
		let head = null, gnv = nv, gni = ni;
		if (flags & 16) {
			head = {
				countC: r.col(nc),
				perC: r.col(nc),
				gOf: r.words(nc),
				nT: r.u(),
				first: new Int32Array(nc),
				base: new Int32Array(nc)
			};
			gnv = gni = 0;
		}
		for (let c = 0, f = 0, o = 0; c < nc; c++) {
			first[c] = f;
			base[c] = o;
			if (head) {
				head.first[c] = gni;
				head.base[c] = gnv;
				gni += count[c];
				gnv += per[c];
				f += head.countC[c];
				o += head.perC[c];
			}
			f += count[c];
			o += per[c];
			if (f > ni || o > nv || count[c] % 3) throw new Error("fc1: bad cluster");
		}
		const nt = r.u(), tab = [
			r.words(nt),
			r.words(nt),
			r.words(nt)
		], ti = r.words(nc);
		const ng = r.u(), gx = r.words(ng), gz = r.words(ng), gi = r.words(nc);
		const bs = flags & 4 ? null : 2 ** r.s(), bnd = [
			r.col(nc),
			r.col(nc),
			r.col(nc),
			r.col(nc)
		];
		const acc = [
			0,
			0,
			0
		];
		for (let c = 0; c < nc; c++) {
			const o = c * 12, t = ti[c], g = gi[c];
			for (let k = 0; k < 3; k++) {
				acc[k] = acc[k] + bnd[k][c] | 0;
				if (bs) cf[o + k] = acc[k] * bs;
				else cu[o + k] = unord(acc[k]);
			}
			if (bs) cf[o + 3] = bnd[3][c] * bs;
			else cu[o + 3] = unord(bnd[3][c]);
			cu[o + 4] = first[c];
			cu[o + 5] = count[c] + (head ? head.countC[c] : 0);
			cu[o + 6] = base[c];
			cu[o + 7] = tab[0][t];
			cu[o + 8] = tab[1][t];
			cu[o + 9] = tab[2][t];
			cu[o + 10] = gx[g];
			cu[o + 11] = gz[g];
		}
		const tc = r.col(gni / 3, scratch(28, gni / 3)), nic = r.u(), ic = r.col(nic, scratch(29, nic));
		if (nic > gni) throw new Error("fc1: bad index");
		const gf = head ? head.first : first, gb = head ? head.base : base;
		indices(I, tc, ic, gf, count, per, nc);
		if (gnv) vertices(r, topology(I, gf, count, gb, nc, gnv), gnv, flags, vf, vu);
		if (head) {
			for (let c = nc - 1; c >= 0; c--) {
				if (count[c]) I.copyWithin(first[c], gf[c], gf[c] + count[c]);
				if (per[c]) vu.copyWithin(base[c] * 8, gb[c] * 8, (gb[c] + per[c]) * 8);
			}
			cards(r, head, first, count, base, per, nc, vf, vu, I);
		}
		if (nn) {
			const ex = r.u(), ts = ex ? 0 : 2 ** r.s(), rs = ex ? 0 : 2 ** r.s(), nf = new Float32Array(out, offs[3], nn * 16);
			for (let k = 0; k < 16; k++) {
				const c = r.words(nn);
				if (!ex && k < 12) {
					const s = (k & 3) === 3 ? ts : rs;
					for (let i = 0; i < nn; i++) nf[i * 16 + k] = c[i] * s;
				} else for (let i = 0; i < nn; i++) nu[i * 16 + k] = ex && k < 12 ? unord(c[i]) : c[i];
			}
		}
		release();
		return out;
	}
	/** Shared with the encoder. */
	const internals = {
		FC1,
		LANES,
		PREV,
		NEAR,
		PARA,
		ECHO,
		FLOW,
		MID,
		AXIS,
		FOLD,
		topology,
		flowLane,
		axisLane,
		axes,
		slots,
		frame,
		oct,
		expand,
		read
	};
	return {
		get internals() {
			return internals;
		},
		get decode() {
			return decode;
		},
		get init() {
			return init;
		}
	};
}, { one: true });
const codecOf = (L, p) => L.codec && p.codec !== null ? String(L.codec) : "";
// land-wake.js
const LOADING$7 = 1;
/** Whether `r` is on its way: loading, or kept and waking. */
const coming = (r) => !!r && (r.state === LOADING$7 || !!r.waking);
function tex(t, p) {
	if (!coming(t)) return 0;
	let n = 0;
	if (p < t.prio) {
		t.prio = p;
		n++;
	}
	if (t.earlyBy && p < t.earlyBy.prio) {
		t.earlyBy.prio = p;
		n++;
	}
	return n;
}
/** Gives waking model or texture `r`, and the textures it waits for, priority `p`. Returns how many it raised. */
function hurryWaking(r, p, texs) {
	if (!r?.waking) return 0;
	if (r.type === "tex") return tex(r, p);
	let n = 0;
	if (p < r.prio) {
		r.prio = p;
		n++;
	}
	for (const g of r.tex ?? []) n += tex(texs[g], p);
	return n;
}
/** Hurries the waking models and textures of cell `c`. */
function hurryCell(c, p, texs, models) {
	let n = 0;
	for (const g of c.tex ?? []) n += tex(texs[g], p);
	for (const id of c.models ?? []) {
		const m = models[id];
		if (!m) continue;
		if (m.waking) n += hurryWaking(m, p, texs);
		else if (m.state === LOADING$7) for (const g of m.tex ?? []) n += tex(texs[g], p);
	}
	return n;
}
/** Priority of those raises, behind the coarse level and beside the nearest detail. */
const PRIO = -30;
const IDLE$6 = 0, LOADING$6 = 1, LIVE$7 = 2;
/** The cells of the landmark nearest to (x, z) among `set`, its finest level first. */
function nearestLandmark(set, x, z) {
	let best = null, d = 1e400;
	for (const c of set) {
		if (c.wallsRank !== 0) continue;
		const w = wallGap(c, x, z);
		if (w < d) {
			d = w;
			best = c.walls;
		}
	}
	if (!best) return [];
	return [...set].filter((c) => c.walls === best && c.wallsRank >= 0 && c.wallsRank < best.levels - 1).sort((a, b) => a.wallsRank - b.wallsRank);
}
/** K: { soft, back(t), uses(), waits() }. `back` returns a copy left behind to the usual raises. `soft` holds the copies that the landing keeps small. */
function sharpFirst(H, K) {
	let cells = [], timer = 0, flying = 0, owed = false, away = 60;
	const tried = /* @__PURE__ */ new Set(), hurried = /* @__PURE__ */ new Map(), freed = /* @__PURE__ */ new Set();
	const copy = (t) => t.state === LIVE$7 && t.lsoft && t.raw === void 0;
	function textures() {
		const out = /* @__PURE__ */ new Set(), uses = K.uses();
		for (const c of cells) {
			for (const g of c.tex ?? []) out.add(H.texs[g]);
			for (const g of c.list ?? []) out.add(H.texs[g]);
			for (const r of uses?.(c) ?? []) if (r.type === "tex") out.add(r);
		}
		return [...out].filter(copy).sort((a, b) => (b.kind === "color") - (a.kind === "color"));
	}
	const fineOwed = () => cells.some((c) => c.wallsRank === 0 && (c.state === LOADING$6 || c.state === IDLE$6 && K.waits(c)));
	function clear() {
		clearTimeout(timer);
		timer = 0;
		cells = [];
		owed = false;
		for (const [t, was] of hurried) if (t.prio === PRIO) t.prio = was;
		for (const t of freed) if (t.kind !== "color" && copy(t)) K.back?.(t);
		tried.clear();
		hurried.clear();
		freed.clear();
	}
	/** Whether the player is still beside the landmark. */
	function here() {
		if (!cells.length) return false;
		const [x, z] = H.eye();
		if (wallGap(cells[0], x, z) <= away) return true;
		clear();
		return false;
	}
	function look() {
		timer = 0;
		if (!here() || !H.gov?.refresh) return;
		const list = textures();
		if (!list.length) return;
		if (fineOwed()) {
			if (cells.some((c) => c.wallsRank === 0 && c.state === LOADING$6)) soon();
			return;
		}
		let now = false;
		for (const t of list) {
			if (K.soft.delete(t)) {
				H.opening()?.land?.low(t);
				freed.add(t);
				now = true;
			}
			if (t.prio > PRIO) {
				hurried.set(t, t.prio);
				t.prio = PRIO;
			}
		}
		if (now || owed) {
			owed = false;
			H.gov.refresh();
		}
		for (const t of list) {
			if (flying >= 8) break;
			if (t.mp.busy || tried.has(t) || !copy(t)) continue;
			if (!cells.some((c) => c.state === LIVE$7 && c.tex?.includes(t.id))) continue;
			tried.add(t);
			t.mp.busy = true;
			flying++;
			H.reload(t, () => {
				flying--;
				t.mp.busy = false;
				if (t.state === LIVE$7) H.gov.settle(t);
				if (copy(t) && t.kind !== "color") K.back?.(t);
				soon();
				H.changed();
			});
		}
		if (list.some((t) => !tried.has(t)) && cells.some((c) => c.state === LOADING$6)) soon();
	}
	function soon() {
		if (timer || !cells.length) return;
		timer = setTimeout(look, 100);
		timer.unref?.();
	}
	return {
		set(list, x, z) {
			clear();
			cells = list;
			if (!cells.length) return;
			away = Math.max(60, wallGap(cells[0], x, z) + 30);
			owed = true;
			soon();
		},
		clear,
		/** A copy arrived or a cell of the landing was planned. */
		soon() {
			if (here()) soon();
		},
		/** Puts the nearest landmark's copies at the head of `later`. */
		lead(later) {
			if (!here()) return;
			for (const t of freed) if (t.kind !== "color" && copy(t) && !t.mp.busy && !later.includes(t)) later.push(t);
			const mine = new Set(textures());
			const head = later.filter((t) => mine.has(t)), rest = later.filter((t) => !mine.has(t));
			later.splice(0, later.length, ...head, ...rest);
		}
	};
}
/** Metres from the opening point beyond which a settle leaves the opening load (boot-side.js). */
const AWAY = 80;
/** Milliseconds after a wait, and metres, within which another move shares its limit. */
const SAME$2 = 5e3, AREA = 150;
/** Seconds of downloading a landing may plan for. Beyond that textures come as their small copies first. */
const ROOM = 3, RATE = 6e6;
/** Metres within which the coarse level of every layer comes before all else. */
const STREET = 70;
/** Small copies replaced by their originals at once after a landing. */
const SHARPEN = 12;
/** Reads of a lean landing bridge short gaps only, so that the link carries what is needed. */
const TIGHT = {
	gap: 524288,
	most: 4e6,
	span: 2 << 20
};
/** Longest the neighbourhood keeps the link to itself after a capped wait, in ms. */
const TAIL = 1e4;
const IDLE$5 = 0, LOADING$5 = 1, LIVE$6 = 2;
/**
* H: { cells, models, texs, active, stop, hurry, changed, plan(), opening(), openGate(), margin, eye(), layers,
*      rate(), gov, read, decode, emit, settle, reload, mode, cached(t) }
*/
function landing(H) {
	const st = {
		landings: 0,
		capped: 0,
		ms: 0,
		left: 0,
		most: 0,
		held: 0,
		lean: 0,
		copies: 0,
		coarse: 0,
		close: 0,
		coarseLeft: 0,
		ids: []
	};
	let armed = false, home = null, at = null, over = false, t0 = 0, timer = 0, owed = 0, turn = 0, gave = 0, tail = false, planned = 0;
	let index = null, opened = false;
	const names = [];
	for (const L of H.layers ?? []) for (const c of L.cells ?? []) if (c.len > 0) names.push(L.name ?? "");
	let coarse = /* @__PURE__ */ new Set(), close = /* @__PURE__ */ new Set(), set = [], ended = -1e9, began = -1e9, fills = /* @__PURE__ */ new Set(), asked = false, root = [0, 0];
	const near = (c) => coarse.has(c) || close.has(c);
	const pick = (x, z) => landingSet(H.cells, index ??= landingIndex(H.layers, H.cells), x, z, (c) => gap(c, x, z) < c.reach + H.margin);
	const order = (c, x, z, first = coarse) => {
		const d = nearGap(c, x, z), kind = index.ground(c.id) ? 0 : /facade|hero/.test(names[c.id]) ? .5 : /trees/.test(names[c.id]) ? 1 : 1.5;
		return (first.has(c) ? d <= STREET ? -40 : -34 : d <= 20 ? -37 : -30) + kind + Math.min(.9, d / 250);
	};
	let inner = null, full = false;
	const view = {
		get holding() {
			return !!inner?.holding;
		},
		get active() {
			return !!inner?.active;
		},
		holds: (c) => c.state === IDLE$5 && (!near(c) || !opened && close.has(c) && nearGap(c, at[0], at[1]) > 20 && !midLevel(c) && !isLandMid(c)) || !!inner?.holds?.(c),
		wants: (c) => !!inner?.wants?.(c),
		keeps: (c) => !!inner?.keeps?.(c),
		ahead: (c) => !!inner?.ahead?.(c),
		rank: (c) => inner?.rank?.(c) ?? -1,
		prio: (c) => near(c) ? order(c, at[0], at[1]) : null,
		coarse: (t) => soft.has(t) || !!inner?.coarse?.(t)
	};
	let lean = false, sharpening = 0, fresh = false;
	const soft = /* @__PURE__ */ new Set(), later = [];
	/** Whether the neighbourhood of (x, z) would take too long to download whole. */
	function heavy(x, z) {
		const uses = H.opening()?.uses;
		if (!uses || !H.gov?.moves) return false;
		const seen = /* @__PURE__ */ new Set();
		let n = 0;
		const add = (r) => {
			if (seen.has(r) || r.state !== IDLE$5 || r.parked) return;
			seen.add(r);
			if (r.type === "tex") {
				if (!H.cached(r)) n += Math.max(0, r.len);
			} else for (const l of r.levels) n += l.len;
		};
		const want = pick(x, z);
		for (const c of [...want.coarse, ...want.close]) {
			if (c.state !== IDLE$5) continue;
			n += c.len;
			for (const g of c.list) add(H.texs[g]);
			for (const r of uses(c) ?? []) add(r);
		}
		return n > Math.min(H.rate(), RATE) * ROOM;
	}
	const copies = (t) => !!t.llow && t.cls > 0 && H.gov.moves(t) && !H.cached(t);
	function sharpen() {
		while (sharpening < SHARPEN && later.length && !at) {
			const t = later.shift();
			if (t.state !== LIVE$6 || t.raw !== void 0 || t.mp.busy) continue;
			t.mp.busy = true;
			sharpening++;
			H.reload(t, () => {
				sharpening--;
				t.mp.busy = false;
				if (t.state === LIVE$6) H.gov.settle(t);
				sharpen();
				H.changed();
			});
		}
	}
	const sharp = sharpFirst(H, {
		soft,
		back: (t) => {
			if (!later.includes(t)) later.push(t);
			if (!at) sharpen();
		},
		uses: () => H.opening()?.uses,
		waits: (c) => !!at && !over && wanted(c)
	});
	function hand() {
		for (const t of soft) {
			if (t.state !== LIVE$6 || t.raw !== void 0) continue;
			H.opening()?.land?.low(t);
			if (t.kind !== "color") later.push(t);
			fresh = true;
		}
		soft.clear();
		sharp.lead(later);
	}
	const wanted = (c) => H.gov?.wants ? H.gov.wants(c, at[0], at[1]) : gap(c, at[0], at[1]) < c.reach;
	const owes = (c) => c.state === LOADING$5 || fills.has(c) || c.state === LIVE$6 && !!c.models?.some((id) => fills.has(H.models[id]));
	/** Cells due here that are still idle: held back by the opening fill, or not yet asked for. */
	function idle() {
		const O = H.opening(), g = H.gov?.stats, short = !!g && (g.held > 0 || g.reach < 1);
		let held = 0, due = 0;
		for (const c of set) {
			if (c.state !== IDLE$5 || !wanted(c)) continue;
			if (!opened && close.has(c) && nearGap(c, at[0], at[1]) > 20 && !midLevel(c) && !isLandMid(c)) {
				held++;
				continue;
			}
			if (O?.holds?.(c)) held++;
			else if (!short) due++;
		}
		return [held, due];
	}
	const loading = () => {
		let n = 0;
		for (const c of set) if (c.state === LOADING$5) n++;
		return n;
	};
	function left() {
		let n = owed + loading();
		st.coarseLeft = 0;
		for (const c of coarse) if (owes(c)) st.coarseLeft++;
		if (!n) {
			if (!opened && at) {
				opened = true;
				H.plan();
				if (loading()) return loading();
			}
			const [held, due] = idle();
			n = held;
			if (due && !asked) {
				asked = true;
				H.plan();
				n += loading();
			}
		}
		return n;
	}
	const mids = () => {
		if (at && index.mids?.follow(close, set, st)) {
			asked = false;
			H.plan();
		}
	};
	const done = () => {
		owed--;
		H.changed();
	};
	function hurry(c) {
		const p = Math.min(-25, c.prio);
		const raise = (r) => {
			if (r.state === LOADING$5 && r.prio > p) r.prio = p;
		};
		for (const g of c.tex) raise(H.texs[g]);
		for (const id of c.models) {
			const m = H.models[id];
			if (m.state === LOADING$5) {
				raise(m);
				for (const g of m.tex) raise(H.texs[g]);
			}
		}
		hurryCell(c, p, H.texs, H.models);
	}
	/** Has the opening fill complete `o` now, under the fill's own rules. */
	function start(F, o) {
		if (!F.owes(o) || fills.has(o)) return;
		fills.add(o);
		owed++;
		const mine = turn, end = () => {
			if (mine !== turn) return;
			fills.delete(o);
			done();
		};
		L.urgent = true;
		const began = F.start(o, end);
		L.urgent = false;
		if (began) return;
		const poll = () => {
			if (mine === turn && F.owes(o) && (o.levels || o.state === LIVE$6 || o.state === LOADING$5)) {
				if (!o.levels && o.state === LIVE$6) hurry(o);
				setTimeout(poll, 100).unref?.();
			} else end();
		};
		poll();
	}
	function fill(F, c) {
		start(F, c);
		if (c.state === LIVE$6) hurry(c);
		for (const id of c.allModels) start(F, H.models[id]);
	}
	const L = {
		st,
		urgent: false,
		/** Play has begun: every settle from now on is a landing. */
		arm() {
			armed = true;
		},
		/** `on` while a settle asks for everything in reach, as settleFull does. */
		full(on) {
			full = on;
			if (on && at) finish();
		},
		/** Whoever waited has given up. */
		give() {
			if (at && !tail && !over) {
				clearTimeout(timer);
				over = true;
				gave = performance.now();
				st.capped++;
				H.openGate();
				H.changed();
			}
		},
		/** Whether a settle now waits only for its neighbourhood. */
		get on() {
			return !!at;
		},
		get lean() {
			return !!at && lean;
		},
		booting: () => !!H.booting?.(),
		settleAll: () => H.settleAll?.(),
		/** The reads to plan ahead for a landing at (x, z), from `around` of boot-keep.js. */
		ahead(around, x, z, usual) {
			if (!at && !this.takes(x, z)) return [around([x, z]), usual];
			const want = at ? {
				coarse,
				close
			} : pick(x, z);
			const list = around([x, z], (c) => want.coarse.has(c) || want.close.has(c) && (nearGap(c, x, z) <= 20 || midLevel(c) || isLandMid(c))).map((e) => e.of ? {
				src: e.src,
				rank: order(e.of, x, z, want.coarse) + e.rank * .001
			} : e);
			return this.leanAt(x, z) ? [list.map((e) => ({
				src: this.source(e.src),
				rank: e.rank
			})), TIGHT] : [list, TIGHT];
		},
		/** The opening load as the governor should see it. */
		view(O) {
			if (!at) return O;
			inner = O;
			return view;
		},
		/** Whether what lies around (x, z) is being fetched for a landing. */
		takes: (x, z) => !full && (armed || !!home && Math.hypot(x - home[0], z - home[1]) > AWAY),
		/** Whether a landing at (x, z) takes small copies of textures. */
		leanAt: (x, z) => at ? lean : heavy(x, z),
		/** What to fetch ahead for `src`. */
		source: (src) => src.type === "tex" && copies(src) ? src.llow : src,
		/** Loads `t` as its small copy when the landing is lean. */
		copy(t, whole) {
			if (!at || !lean || !copies(t)) return false;
			t.state = LOADING$5;
			t.gen = (t.gen ?? 0) + 1;
			const back = () => {
				if (!t.refs) {
					t.state = IDLE$5;
					t.wait = [];
					return;
				}
				whole();
			};
			H.read(t.llow, t, (bytes) => {
				if (!bytes) return back();
				const how = {
					mode: H.mode,
					mask: t.mask || 15,
					cut: t.cut,
					want: t.want === "rgba" ? "rgba" : "bc7",
					plain: false
				};
				H.decode({
					type: "tex",
					bytes,
					cls: 0,
					kind: t.kind,
					how
				}, t, (r) => {
					if (!r || r.bitmap) {
						r?.bitmap?.close();
						return back();
					}
					if (!t.refs) {
						t.state = IDLE$5;
						t.wait = [];
						return;
					}
					H.gov.admit(t);
					t.mp.to = 0;
					t.had = 0;
					t.raw = void 0;
					t.lsoft = true;
					soft.add(t);
					st.copies++;
					H.emit({
						op: "tex",
						id: t.id,
						cls: 0,
						low: true,
						kind: t.kind,
						users: t.packed ??= Int32Array.from(t.users),
						size: r.size,
						format: r.format,
						buf: r.buf,
						offs: r.offs
					}, r.buf);
					H.settle(t, LIVE$6);
					if (!at || tail) {
						hand();
						fresh = false;
						H.gov.refresh();
						sharpen();
					}
					sharp.soon();
				});
			});
			return true;
		},
		/** Before the governor plans a settle at (x, z). */
		begin(x, z) {
			home ??= [x, z];
			const O = H.opening();
			if (O?.holding || full) return;
			if (!armed && !(O?.active && Math.hypot(x - home[0], z - home[1]) > AWAY)) return;
			const again = at && Math.hypot(x - at[0], z - at[1]) < 30;
			const now0 = performance.now(), shared = (at && !tail || now0 - ended < SAME$2) && Math.hypot(x - root[0], z - root[1]) < AREA;
			at = [x, z];
			({coarse, close} = pick(x, z));
			sharp.set(nearestLandmark(close, x, z), x, z);
			opened = [...coarse].filter((c) => c.state !== LIVE$6 || index.on && !coverReady(c.id)).length <= coarse.size * .15;
			set = [...coarse, ...close];
			st.coarse = coarse.size;
			st.close = close.size;
			st.ids = [...coarse, ...[...close].filter((c) => c.wallsRank >= 0)].map((c) => c.id);
			index.mids?.begin(close, st);
			asked = false;
			if (again && !tail) return;
			if (again && now0 - ended < SAME$2) {
				tail = false;
				over = true;
				clearTimeout(timer);
				return;
			}
			turn++;
			over = tail = false;
			t0 = now0;
			st.landings++;
			st.gave = "";
			st.most = st.left = 0;
			fills = /* @__PURE__ */ new Set();
			owed = 0;
			if (!shared) {
				began = t0;
				gave = 0;
				root = [x, z];
			}
			hand();
			lean = heavy(x, z);
			if (lean) st.lean++;
			for (const c of [...H.active]) if (c.state === LOADING$5 && !near(c)) {
				H.stop(c);
				st.held++;
			}
			clearTimeout(timer);
			if (shared && gave) {
				over = true;
				return;
			}
			setTimeout(() => {
				if (at && !over) H.openGate();
			}, 2e3).unref?.();
			const soon = H.soon ?? 6e3, longest = H.longest ?? 11e3;
			const watch = () => {
				mids();
				const now = performance.now(), n = left(), spent = now - began;
				if (n) {
					for (const c of set) if (c.state === LOADING$5) {
						c.prio = Math.min(c.prio, order(c, at[0], at[1]));
						hurry(c);
					}
					H.opening()?.land?.wake?.();
				}
				for (const c of fills) if (c.state === LIVE$6 && !c.levels) hurry(c);
				const bare = st.coarseLeft > 0 || [...coarse].some((c) => c.state === IDLE$5 && wanted(c));
				if (!opened && (st.coarseLeft <= coarse.size * .3 || spent > 1500)) {
					opened = true;
					H.plan();
					return watch();
				}
				if (!n || spent < soon || bare && spent < longest) {
					timer = setTimeout(watch, Math.min(200, soon));
					timer.unref?.();
					return;
				}
				over = true;
				gave = now;
				st.capped++;
				st.left = n;
				st.gave = bare ? "coarse" : "detail";
				st.ms = Math.round(now - t0);
				H.openGate();
				H.changed();
			};
			timer = setTimeout(watch, Math.min(200, soon));
			timer.unref?.();
		},
		/** After the governor planned. */
		planned() {
			sharp.soon();
			if (!at) return;
			if (at && index.mids?.follow(close, set, st)) {
				asked = false;
				setTimeout(() => H.plan(), 0);
			}
			if (tail) {
				const [x, z] = H.eye();
				if (Math.hypot(x - at[0], z - at[1]) > 60) {
					clearTimeout(timer);
					finish();
					return;
				}
				for (const c of set) if (c.state === LOADING$5) {
					c.prio = order(c, at[0], at[1]);
					H.hurry(c);
				}
				return;
			}
			for (const c of set) {
				if (c.state !== LOADING$5) continue;
				c.prio = order(c, at[0], at[1]);
				H.hurry(c);
				hurryCell(c, Math.min(-25, c.prio), H.texs, H.models);
			}
			H.opening()?.land?.wake?.();
			const O = H.opening(), F = O?.active && O.land;
			if (F) {
				if (planned !== turn) {
					planned = turn;
					F.tight(true);
					F.plan(...L.ahead(F.around, at[0], at[1], TIGHT));
				}
				for (const c of set) if (c.allModels && (c.state === LIVE$6 || c.state === LOADING$5)) fill(F, c);
			}
		},
		/** Textures of the cells held back, so that the budget is shared out with them in mind. */
		later(uses) {
			const out = [];
			if (!at || !uses) return out;
			for (const c of H.cells) {
				if (c.state !== IDLE$5 || near(c) || gap(c, at[0], at[1]) >= c.reach + H.margin) continue;
				for (const g of c.list) out.push(H.texs[g]);
				for (const r of uses(c) ?? []) if (r.type === "tex") out.push(r);
			}
			return out;
		},
		/** What the settle still waits for. */
		pending() {
			if (over) return 0;
			mids();
			const n = left();
			st.left = n;
			st.most = Math.max(st.most, n);
			if (!n) st.ms = Math.round(performance.now() - t0);
			return n;
		},
		/** The settle is over: the rest follows, after what a capped wait left owing nearby. */
		end() {
			if (!at || tail) return;
			clearTimeout(timer);
			ended = performance.now();
			opened = true;
			sharp.soon();
			if (over && left()) {
				tail = true;
				const until = performance.now() + TAIL;
				const look = () => {
					if (performance.now() < until && left()) {
						timer = setTimeout(look, 200);
						timer.unref?.();
					} else finish();
				};
				look();
				return;
			}
			finish();
		}
	};
	function finish() {
		at = null;
		over = tail = lean = false;
		owed = 0;
		turn++;
		coarse = /* @__PURE__ */ new Set();
		close = /* @__PURE__ */ new Set();
		set = [];
		hand();
		H.opening()?.land?.tight(false);
		fills = /* @__PURE__ */ new Set();
		const k = turn;
		setTimeout(() => {
			if (k === turn) {
				H.plan();
				if (fresh) {
					fresh = false;
					H.gov.refresh();
				}
				sharpen();
			}
		}, 0);
	}
	return L;
}
// cuthop-plan.js
const IDLE$4 = 0, LOADING$4 = 1, FAILED$3 = 3;
/** Share of a settle's cells whose contents must be known ahead. */
const KNOWN = .9;
/** Metres within which a settle counts as the one expected. */
const SAME$1 = 60;
/** Whether the class of texture `t` is known without its geometry. */
const known = (t) => t.cls === 0 || t.cls > 0 && (!!t.spots || !!t.whole);
const none = () => {};
/** H: { active, texs, gov, acquire, release, startTex, gate(), opening(), eye() } */
function cuthop(H) {
	const st = {
		jumps: 0,
		early: 0,
		models: 0,
		held: 0,
		skipped: 0,
		expected: 0
	};
	let on = false, holds = [], marked = [];
	function end() {
		on = false;
		for (const t of marked) if (t.state === IDLE$4 || t.parked) t.mp.surveyed = false;
		marked = [];
		const was = holds;
		holds = [];
		for (const r of was) H.release(r);
	}
	const take = (r, prio) => {
		holds.push(r);
		H.acquire(r, prio, none);
	};
	return {
		stats: st,
		/** Whether `t` may start although the gate is shut. */
		passes: (t) => on && known(t),
		/** A settle after a jump has been planned and its gate shut. */
		begin() {
			end();
			const O = H.opening(), gate = H.gate();
			if (!gate || !O?.uses || O.active && !(H.land?.on && !O.holding) || !H.gov.foresee) return;
			const tex = /* @__PURE__ */ new Map(), mods = /* @__PURE__ */ new Map();
			let cells = 0, told = 0;
			const note = (m, r, p) => {
				if (r.state !== FAILED$3 && !(m.get(r) <= p)) m.set(r, p);
			};
			for (const c of H.active) {
				if (c.state !== LOADING$4 || c.piece) continue;
				cells++;
				for (const g of c.list) note(tex, H.texs[g], c.prio);
				const u = O.uses(c);
				if (!u) continue;
				told++;
				for (const r of u) note(r.type === "tex" ? tex : mods, r, c.prio);
			}
			if (!cells) return;
			if (told < cells * KNOWN && !H.land?.on) {
				st.skipped++;
				return;
			}
			st.jumps++;
			marked = H.gov.foresee(H.land?.on ? [...tex.keys(), ...H.land.later(O.uses)] : [...tex.keys()]);
			on = true;
			const wait = [];
			for (const t of gate.list) {
				if (!known(t)) {
					wait.push(t);
					continue;
				}
				t.mp.waiting = false;
				if (t.refs) {
					st.early++;
					H.startTex(t);
				} else {
					t.state = IDLE$4;
					t.wait = [];
				}
			}
			gate.list = wait;
			st.held += wait.length;
			for (const [m, p] of mods) if (m.state === IDLE$4 || m.parked) {
				st.models++;
				take(m, p - .01);
			}
			for (const [t, p] of tex) if ((t.state === IDLE$4 || t.parked) && known(t)) {
				st.early++;
				take(t, p);
			}
		},
		/** Whether this settle's known needs have been claimed early. */
		get on() {
			return on;
		},
		/** The settle is over, or another jump follows. */
		end,
		/** The player will shortly be moved to (x, z). */
		expect(x, z) {
			const O = H.opening(), [ex, ez] = H.eye();
			if (!O?.expect || O.active && !(H.land?.takes(x, z) && !O.holding) || H.gate() || !Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x - ex, z - ez) < SAME$1) return;
			if (O.expect(x, z)) st.expected++;
		}
	};
}
/** Adds the measures of the pieces in `cmds` to their transfer list. */
function moveAhead(cmds, move, packed) {
	let seen = null;
	const add = (a) => {
		if (!a?.buffer.byteLength) return;
		seen ??= new Set(move);
		if (!seen.has(a.buffer)) {
			seen.add(a.buffer);
			move.push(a.buffer);
		}
	};
	const one = (p) => {
		if (!p || p instanceof ArrayBuffer) return;
		add(p.ahead);
		add(p.aheadRuns);
		if (packed) add(p.geopack?.ahead);
	};
	for (const c of cmds) if (c.levels) for (const l of c.levels) one(l.piece);
	else one(c.piece);
}
/** Where the extents of the runs of a split piece are kept until the next piece is split. */
let now = /* @__PURE__ */ new Float32Array(4096), next = /* @__PURE__ */ new Float32Array(4096);
new Uint32Array(now.buffer);
new Uint32Array(next.buffer);
// homehop-keep.js
const IDLE$3 = 0, LIVE$5 = 2;
const chain = (c, plain) => {
	let n = 0;
	for (let e = CLASSES[c]; e >= 1; e >>= 1) n += plain ? e * e * 4 : Math.max(1, e >> 2) ** 2 * 16;
	return n;
};
const BC = CLASSES.map((_, c) => chain(c, false));
const RAW = CLASSES.map((_, c) => chain(c, true));
const geoBytes = (g) => g ? g[0] * 32 + g[1] * 4 + g[2] * 64 : 0;
/**
* Shares of each budget. `keep`: held between jumps. `rest`: in use and kept together between jumps.
* `pass`: the same while a jump finds out what the new place wants.
*/
const LIMITS = {
	tex: {
		keep: .08,
		rest: .5,
		pass: .75
	},
	geo: {
		keep: .1,
		rest: .6,
		pass: .75
	}
};
/** Milliseconds a jump may hold on to everything should it never finish, and the same for a placement nobody waits for. */
const PASSING = 1e4, LOOSE = 2e3;
/** Milliseconds between looks at what is kept in play. */
const EVERY = 1e3;
/** How widely a texture is used over the map: the ground its spots cover. */
function spread(t) {
	const S = t.spots;
	if (!S) return 1;
	let a = 0;
	for (let i = 0; i < S.length; i += 7) a += S[i + 3] * S[i + 3];
	return Math.sqrt(a);
}
/**
* G: the governor. H: its host. B: its config.
* K: { emit(c), acquire(r, prio, then), release(r), reload(t, done), gated(), opening() }.
*/
function keeper(G, H, B, cfg, K) {
	const L = cfg.homehopKeep ?? LIMITS;
	const texCap = B.tex, geoCap = B.space ?? geoBytes(B.geo);
	const texs = /* @__PURE__ */ new Map(), models = /* @__PURE__ */ new Map();
	let texHeld = 0, geoHeld = 0, saved = 0, passing = false, passTimer = 0, looked = 0, turn = 0, eye = [
		0,
		0,
		0
	], owed = 0;
	let later = [], ahead = null;
	const st = {
		reused: 0,
		raised: 0,
		savedMB: 0,
		texMB: 0,
		geoMB: 0
	};
	const got = [
		0,
		0,
		0
	];
	const sizeOf = (t, c) => (B.plain || t.raw ? RAW : BC)[c];
	const on = () => !K.opening()?.active;
	const mb = (b) => Math.round(b / 1e5) / 10;
	const report = () => {
		st.texMB = mb(texHeld);
		st.geoMB = mb(geoHeld);
		st.savedMB = mb(saved);
	};
	const demand = (t) => spotDemand(t.spots, eye[0], eye[1], eye[2], B.lead ?? 6, 0, -1, got)[0];
	function unpark(r) {
		if (r.type === "tex") {
			texHeld -= texs.get(r);
			texs.delete(r);
		} else {
			geoHeld -= models.get(r);
			models.delete(r);
		}
		r.parked = false;
	}
	function evict(r) {
		unpark(r);
		r.state = IDLE$3;
		r.parkTex = null;
		K.emit({
			op: r.type === "tex" ? "untex" : "unmodel",
			id: r.id
		});
	}
	/** Work saved per byte kept, favouring what is used widely, came back before and went lately. */
	function worth(r, bytes) {
		const back = 1 + Math.min(3, r.backs ?? 0), age = .6 ** Math.min(6, turn - r.left);
		if (r.type !== "tex") return back * age;
		r.spread ??= spread(r);
		return (passing && r.spots && demand(r) > 0 ? 100 : 1) * back * age * Math.log2(2 + r.spread) * Math.sqrt(BC[r.cls]) / Math.sqrt(bytes);
	}
	function trim(map, held, most) {
		if (held <= most) return;
		const list = [...map].map(([r, b]) => [
			worth(r, b),
			r,
			b
		]).sort((a, b) => a[0] - b[0]);
		for (const [, r, b] of list) {
			if (held <= most) break;
			evict(r);
			held -= b;
		}
	}
	/** Bytes the textures waiting at the gate will take. */
	function expected() {
		let n = 0;
		for (const t of H.texs) {
			if (!t.mp?.waiting || t.cls < 0) continue;
			n += BC[t.whole ? t.cls : t.spots && t.cls > 0 ? Math.min(t.cls, classOf(demand(t) * B.focal)) : 0];
		}
		return n;
	}
	/** What is held now, which the governor counts only later. */
	function held() {
		let tex = 0, geo = G.stats.geo, tight = false;
		for (const t of H.texs) if (t.refs > 0 && t.cls >= 0 && !t.mp.waiting) {
			tex += sizeOf(t, Math.min(t.cls, t.mp.to));
			if (t.mp.cut > 0) tight = true;
		}
		for (const m of H.models) if (m.refs > 0 && !m.in) geo += geoBytes(m.g);
		return {
			tex,
			geo,
			tight
		};
	}
	function fit() {
		const s = G.stats, tight = s.scale < 1 || s.reach < 1 || s.lod > 1 || s.held > 0 || !!ahead?.tight;
		const used = (ahead ? ahead.tex : s.tex) + (K.gated() && (passing || ahead) ? expected() : 0);
		const most = (o, cap, u) => tight ? 0 : passing ? cap * o.pass - u : Math.min(cap * o.keep, cap * o.rest - u);
		trim(texs, texHeld, Math.max(0, most(L.tex, texCap, used)));
		trim(models, geoHeld, Math.max(0, most(L.geo, geoCap, ahead ? ahead.geo : s.geo)));
		report();
	}
	function pass(ms) {
		passing = true;
		clearTimeout(passTimer);
		passTimer = setTimeout(() => {
			rest();
			H.changed();
		}, ms);
		passTimer.unref?.();
	}
	function rest() {
		clearTimeout(passTimer);
		passTimer = 0;
		passing = false;
		wakeLater();
		fit();
	}
	const keepable = (t) => t.cls >= 0 && t.had >= 0 && t.had === Math.min(t.cls, t.mp.to) && t.raw !== void 0 && !t.mp.busy && !t.mp.hold && !t.mp.owed && !K.opening()?.coarse?.(t);
	/** The last reference to live `r` goes. True when it is kept. */
	function park(r) {
		if (!on()) return false;
		r.parked = true;
		r.left = turn;
		if (r.type === "tex") {
			if (!keepable(r)) {
				r.parked = false;
				return false;
			}
			const b = sizeOf(r, r.had);
			texs.set(r, b);
			texHeld += b;
		} else {
			if (!r.got || !r.real || !r.levels.length) {
				r.parked = false;
				return false;
			}
			const b = geoBytes(r.g);
			models.set(r, b);
			geoHeld += b;
			const list = r.parkTex = r.tex;
			r.tex = [];
			for (const g of list) K.release(H.texs[g]);
		}
		if (!passing && (texHeld > texCap * L.tex.keep * 1.25 + 8e6 || geoHeld > geoCap * L.geo.keep * 1.25 + 4e6)) fit();
		return true;
	}
	function done(t) {
		const w = t.waking;
		t.waking = null;
		if (!t.refs) {
			t.refs = 1;
			K.release(t);
			return;
		}
		for (const f of w) f();
	}
	/** Brings a woken texture to the class a fresh load would have. */
	function settleTex(t, chosen) {
		const had = t.had;
		t.mp.surveyed = !!chosen;
		G.admit(t);
		const want = Math.min(t.cls, t.mp.to);
		if (want <= had) {
			if (want < had) {
				if (H.lower) {
					if (!t.texLost) t.had = want;
					H.lower(t, want);
				} else t.mp.to = had;
			}
			return done(t);
		}
		t.mp.busy = true;
		owed++;
		st.raised++;
		K.reload(t, () => {
			t.mp.busy = false;
			owed--;
			done(t);
			H.changed();
		});
	}
	function wakeLater() {
		if (!later.length) return;
		const l = later;
		later = [];
		for (const t of l) settleTex(t, false);
	}
	/** `r` is wanted again. */
	function wake(r, prio, then) {
		saved += (r.type === "tex" ? texs : models).get(r);
		unpark(r);
		r.refs = 1;
		r.prio = prio;
		r.backs = (r.backs ?? 0) + 1;
		G.note?.(r);
		st.reused++;
		r.waking = [then];
		if (r.type === "tex") {
			if (K.gated() && !r.spots && !r.whole) {
				r.mp.to = r.had;
				r.mp.surveyed = false;
				later.push(r);
				return;
			}
			return settleTex(r, K.gated() && r.mp.surveyed);
		}
		const list = r.tex = r.parkTex;
		r.parkTex = null;
		G.model?.(r, []);
		let n = list.length + 1;
		const one = () => {
			if (!--n) done(r);
		};
		for (const g of list) K.acquire(H.texs[g], prio, one);
		one();
	}
	return {
		stats: st,
		/** True when the acquisition was handled here. */
		acquire(r, prio, then) {
			if (r.parked) {
				wake(r, prio, then);
				return true;
			}
			if (r.waking) {
				r.refs++;
				hurryWaking(r, prio, H.texs);
				r.waking.push(then);
				return true;
			}
			return false;
		},
		/** True when the release was handled here. */
		release(r) {
			if (r.waking) {
				r.refs--;
				return true;
			}
			if (r.refs !== 1 || r.state !== LIVE$5) return false;
			r.refs = 0;
			if (park(r)) return true;
			r.refs = 1;
			return false;
		},
		pending: () => owed + later.length,
		/** Before the governor plans. */
		before(x, y, z, jump) {
			eye = [
				x,
				y,
				z
			];
			if (jump) ahead = null;
			if (!jump || !on()) return;
			turn++;
			pass(H.booting() ? PASSING : LOOSE);
		},
		after(jump) {
			const now = performance.now();
			if (jump || now - looked > EVERY) {
				looked = now;
				fit();
			}
		},
		/** The gate opened: everything the new place wants has been claimed. */
		opened() {
			ahead = null;
			wakeLater();
			if (passing) rest();
		},
		/** Nearly everything the new place wants has been claimed early and is loading. */
		claimed() {
			if (!passing) return;
			passing = false;
			clearTimeout(passTimer);
			passTimer = 0;
			ahead = held();
			fit();
		},
		/** A settle is over. */
		landed() {
			ahead = null;
			if (passing) rest();
			else fit();
		},
		/** The renderer ran short. */
		drop(r) {
			evict(r);
			report();
		},
		clear() {
			for (const r of [...texs.keys(), ...models.keys()]) evict(r);
			report();
		}
	};
}
// mqpool-retry.js
const LIVE$4 = 2;
/** Milliseconds before the first retry and the longest wait; retries under way at once. */
const FIRST$2 = 2e3, LONGEST$2 = 3e4, FLYING$2 = 8;
/** `again(t)` has the governor load t whole again, or let go of it if nothing uses it. `packs`: BC7 is available. */
function retries(again, stats = () => null, packs = false) {
	const waiting = /* @__PURE__ */ new Map();
	const tries = /* @__PURE__ */ new WeakMap();
	let timer = 0;
	function arm(ms) {
		if (timer) return;
		timer = setTimeout(run, ms);
		timer.unref?.();
	}
	function run() {
		timer = 0;
		const now = performance.now();
		let sent = 0, next = 1e400;
		for (const [t, { at, gen }] of waiting) {
			if (t.state !== LIVE$4 || t.gen !== gen || t.mp.busy) {
				waiting.delete(t);
				continue;
			}
			if (at > now) {
				next = Math.min(next, at - now);
				continue;
			}
			if (sent >= FLYING$2) {
				next = Math.min(next, 250);
				continue;
			}
			waiting.delete(t);
			sent++;
			again(t);
		}
		if (waiting.size) arm(Math.max(50, next));
	}
	return { 
	/** The renderer holds nothing of t. */
lost(t) {
		if (!t?.mp || t.state !== LIVE$4) return;
		const st = stats();
		if (st) st.lost = (st.lost ?? 0) + 1;
		t.had = -1;
		if (packs && t.raw) {
			t.want = "bc7";
			t.raw = false;
		}
		if (t.parked) {
			again(t);
			return;
		}
		const now = performance.now(), was = tries.get(t), n = was && now - was.at < LONGEST$2 * 2 ? was.n + 1 : 1;
		tries.set(t, {
			n,
			at: now
		});
		const ms = Math.min(LONGEST$2, FIRST$2 * 2 ** (n - 1));
		waiting.set(t, {
			at: now + ms,
			gen: t.gen
		});
		if (timer) {
			clearTimeout(timer);
			timer = 0;
		}
		arm(Math.min(ms, FIRST$2));
	} };
}
// steady-retry.js
const IDLE$2 = 0, LOADING$3 = 1, LIVE$3 = 2, FAILED$2 = 3, 
/** Milliseconds before the first retry and the longest wait, retries of one cell, and retries under way at once. */
FIRST$1 = 2e3, LONGEST$1 = 6e4;
/** Milliseconds between looks at retries under way, and how long one holds its place. */
const LOOK = 250, PLACE$1 = 15e3;
/** Metres beyond its reach that count as having left a cell, and the longest wait for a landing to end. */
const LEFT = 8, SETTLE = 15e3, 
/** Retries a refused cell gets once room has returned, and the first and longest wait before it may. */
ROOM_WAIT$1 = 4e3, ROOM_LONGEST = 6e4;
/** Metres from (x, z) to cell `c`. Every distance here goes through it. */
const retryGap = (c, x, z) => (nearGap ?? gap)(c, x, z);
const retryWait = (n) => Math.min(LONGEST$1, FIRST$1 * 2 ** n);
const bytesOf = (c) => c.g ? c.g[0] * 32 + c.g[1] * 4 + c.g[2] * 64 + c.g[3] * 64 : c.size ?? 0;
const roomOf = (s, geo, took) => ({
	geo,
	space: s.space ?? 0,
	reach: s.reach ?? 1,
	lod: s.lod ?? 1,
	held: s.held ?? 0,
	took
});
/** Whether the governor has more room now than in `was`, enough for a cell of `bytes`. */
function roomReturned(was, now, bytes) {
	const need = Math.max(bytes, was.geo * .02, 1);
	return was.geo - now.geo >= need || now.space - was.space >= need || now.reach > was.reach || now.lod < was.lod || was.held > 0 && !now.held || now.took > was.took;
}
/** K: { plan(), emit }. `opening` gives the staged first load. */
function steadyRetry(G, H, K, cfg = {}, opening = () => null, clock = () => performance.now()) {
	const st = {
		failed: 0,
		refused: 0,
		retried: 0,
		recovered: 0,
		waiting: 0,
		gaveUp: 0,
		resumed: 0,
		timer: false
	};
	const due = /* @__PURE__ */ new Map(), tries = /* @__PURE__ */ new Map(), flying = /* @__PURE__ */ new Map();
	const margin = cfg.margin ?? 16;
	let timer = 0, timerAt = 1e400, x = 0, z = 0, vx = 0, vz = 0, queued = false, stopped = false, marked = false, settling = -1, took = 0;
	const near = (c) => {
		const edge = c.reach + margin;
		if (retryGap(c, x, z) < edge || opening()?.wants?.(c) || G.landmarkWants?.(c)) return true;
		return (vx !== 0 || vz !== 0) && retryGap(c, x + vx * 3, z + vz * 3) < edge;
	};
	const left = (c) => retryGap(c, x, z) >= c.reach + margin + LEFT && !near(c);
	/** A settle that is under way does not wait for retries. */
	const settles = (now) => {
		if (!H.booting?.()) {
			settling = -1;
			return false;
		}
		if (settling < 0) settling = now;
		return now - settling < SETTLE;
	};
	const broken = (c) => c.state === FAILED$2 || c.state === LIVE$3 && coverRefused(c.id);
	const whole = (c) => c.state === LIVE$3 && !coverRefused(c.id);
	const stop = () => {
		clearTimeout(timer);
		timer = 0;
		timerAt = 1e400;
		st.timer = false;
	};
	const arm = (ms) => {
		if (stopped) return;
		const at = clock() + ms;
		if (timer && timerAt <= at) return;
		clearTimeout(timer);
		timerAt = at;
		st.timer = true;
		timer = setTimeout(look, Math.max(0, ms));
		timer.unref?.();
	};
	/** Gives back what a refused cell holds. The coarser level is drawn in its place. */
	function drop(c) {
		if (H.stop(c) === false) return;
		c.state = FAILED$2;
		H.active.add(c);
		K.emit?.({
			op: "cover-fail",
			id: c.id
		});
	}
	function started(t) {
		if (!t.sent) return;
		t.sent = false;
		t.n++;
		st.retried++;
	}
	function held(c, t, now) {
		started(t);
		t.cut = false;
		if (!t.ok) {
			t.ok = now;
			st.recovered++;
		}
		if (c.retrying && (!coverOf() || coverReady(c.id))) {
			c.retrying = false;
			if (t.refused) took++;
		}
	}
	/** Retries under way do not count, so that one refused again is not taken for room. */
	function room() {
		let geo = 0;
		for (const c of H.active) {
			if (c.state !== LOADING$3 && c.state !== LIVE$3) continue;
			const t = tries.get(c);
			if (!t?.refused || t.ok) geo += bytesOf(c);
		}
		return roomOf(G.stats, geo, took);
	}
	function note(c) {
		if (stopped || due.get(c)?.gen === c.gen || !broken(c)) return;
		due.delete(c);
		const refused = c.state === LIVE$3, now = clock();
		if (!marked && nearGap && K.layers) {
			marked = true;
			landingIndex(K.layers, H.cells);
		}
		flying.delete(c);
		let t = tries.get(c);
		if (t?.ok && now - t.ok > 12e4) t = null;
		if (!t) tries.set(c, t = {
			n: 0,
			ok: 0,
			most: 5,
			rounds: 0,
			was: null,
			refused: false,
			out: false,
			sent: false,
			counted: 0,
			seen: false,
			cut: false
		});
		else if (t.ok) {
			if (refused) st.recovered--;
			t.ok = 0;
		}
		started(t);
		t.cut = false;
		if (refused) {
			if (!(t.counted & 2)) st.refused++;
			t.counted |= 2;
			if (coverOf()) {
				drop(c);
				t.dropped = c.gen;
			}
		} else {
			if (!(t.counted & 1)) st.failed++;
			t.counted |= 1;
		}
		t.refused = refused;
		if (t.n >= t.most) {
			if (!t.out) {
				t.out = true;
				st.gaveUp++;
			}
			if (refused) {
				t.seen ||= near(c);
				t.was = room();
				t.until = now + Math.min(ROOM_LONGEST, ROOM_WAIT$1 * 2 ** t.rounds);
			}
			return;
		}
		const ms = retryWait(t.rounds ? t.n - t.most + 2 : t.n);
		due.set(c, {
			at: now + ms,
			gen: c.gen
		});
		st.waiting = due.size;
		if (near(c)) {
			t.seen = true;
			arm(ms);
		}
	}
	function look() {
		stop();
		const now = clock();
		let alone = false, next = 1e400;
		for (const [c, at] of flying) {
			const t = tries.get(c);
			if (c.state === LOADING$3 && now - at < PLACE$1) {
				alone ||= t.refused;
				continue;
			}
			flying.delete(c);
			if (broken(c)) note(c);
			else if (whole(c)) held(c, t, now);
			else t.cut = true;
		}
		const list = [], wait = settles(now);
		for (const [c, d] of due) {
			if (!broken(c) || d.gen !== c.gen) {
				due.delete(c);
				continue;
			}
			if (!near(c)) continue;
			if (d.at <= now && !wait) list.push(c);
		}
		list.sort((a, b) => retryGap(a, x, z) - retryGap(b, x, z) || b.reach - a.reach);
		const sent = [];
		for (const c of list) {
			if (flying.size >= 4) break;
			const t = tries.get(c);
			if (t.refused && t.n > 0 && alone) continue;
			if (H.stop(c) === false) {
				due.set(c, {
					at: now + FIRST$1,
					gen: c.gen
				});
				continue;
			}
			due.delete(c);
			alone ||= t.refused;
			c.retrying = t.sent = t.seen = true;
			flying.set(c, now);
			sent.push(c);
		}
		if (sent.length) {
			K.plan?.();
			for (const c of sent) {
				const t = tries.get(c);
				if (!t || !flying.has(c)) continue;
				if (c.state === IDLE$2) {
					flying.delete(c);
					continue;
				}
				started(t);
				if (broken(c)) note(c);
				else if (whole(c)) {
					flying.delete(c);
					held(c, t, now);
				}
			}
		}
		st.waiting = due.size;
		if (flying.size) next = LOOK;
		for (const [c, d] of due) if (near(c) && (d.at > now || !flying.size)) next = Math.min(next, Math.max(wait ? LOOK : 0, d.at - now));
		if (next < 1e400) arm(next);
		H.changed?.();
	}
	/** A refused cell whose tries were used up gets a few more once room has returned. */
	function resume(c, t, now) {
		const is = room();
		t.was.geo = Math.max(t.was.geo, is.geo);
		t.was.space = Math.min(t.was.space, is.space);
		t.was.reach = Math.min(t.was.reach, is.reach);
		t.was.lod = Math.max(t.was.lod, is.lod);
		t.was.held = Math.max(t.was.held, is.held);
		if (now < t.until || !near(c) || !roomReturned(t.was, is, bytesOf(c))) return;
		t.was = null;
		t.out = false;
		t.rounds++;
		t.most = t.n + 2;
		st.resumed++;
		due.set(c, {
			at: now,
			gen: c.gen
		});
	}
	/** Forgets what the player left, and wakes what came into reach. */
	function sweep() {
		if (!tries.size) return;
		const now = clock();
		let awake = flying.size > 0;
		for (const [c, t] of tries) {
			if (flying.has(c)) continue;
			if (c.state === IDLE$2 && !near(c)) {
				tries.delete(c);
				due.delete(c);
				c.retrying = false;
				continue;
			}
			if (t.seen && broken(c) && left(c)) {
				t.n = t.rounds = 0;
				t.most = 5;
				t.was = null;
				t.out = t.seen = t.sent = false;
				due.set(c, {
					at: now,
					gen: c.gen
				});
			}
			if (whole(c)) {
				if (t.sent || t.cut) held(c, t, now);
				if (c.retrying && (!coverOf() || coverReady(c.id))) {
					c.retrying = false;
					if (t.refused) took++;
				}
				if (t.ok && now - t.ok > 12e4) {
					tries.delete(c);
					c.retrying = false;
				}
				continue;
			}
			if (c.state === LOADING$3) {
				started(t);
				continue;
			}
			if (t.out && t.was && broken(c)) resume(c, t, now);
			if (broken(c) && due.get(c)?.gen !== c.gen && !t.out) note(c);
			const d = due.get(c);
			if (!d) continue;
			if (!broken(c) || d.gen !== c.gen) {
				due.delete(c);
				continue;
			}
			if (near(c)) {
				awake = t.seen = true;
				arm(Math.max(0, d.at - now));
			}
		}
		st.waiting = due.size;
		if (!awake) stop();
	}
	const { plan, gone } = G;
	G.plan = (px, py, pz, ux, uz, ...rest) => {
		x = px;
		z = pz;
		vx = ux ?? 0;
		vz = uz ?? 0;
		const r = plan(px, py, pz, ux, uz, ...rest);
		sweep();
		return r;
	};
	if (gone) G.gone = (c) => {
		gone(c);
		const gen = c.gen;
		queueMicrotask(() => {
			if (c.gen === gen && c.state === FAILED$2 && tries.get(c)?.dropped !== gen) note(c);
		});
	};
	coverOnRefused((ids) => {
		let any = false;
		for (const id of ids) {
			const c = H.cells[id];
			if (c?.state !== LIVE$3 || !coverRefused(id)) continue;
			note(c);
			any = true;
		}
		if (any && !queued) {
			queued = true;
			queueMicrotask(() => {
				queued = false;
				K.plan?.();
				H.changed?.();
			});
		}
	});
	G.stats.retry = st;
	return {
		stats: st,
		look,
		note,
		stop() {
			stopped = true;
			stop();
			due.clear();
			tries.clear();
			flying.clear();
		}
	};
}
// homehop-sight.js
const INF = 1e9;
/** Rays per full turn, and the metres at which a ray's horizon is kept. */
const RAYS = 128, STEPS = [
	0,
	8,
	16,
	24,
	32,
	48,
	64,
	80,
	100,
	125,
	150,
	180,
	220,
	260,
	320,
	400,
	500,
	650,
	800,
	1e3,
	1400,
	2e3
];
const TURN = 2 * Math.PI / RAYS;
/** Side of the tiles large cells are judged in, and of the grid roofs are kept in. */
const TILE = 40, GRID = 64;
/** Longest shadow followed from a caster out of sight. */
const SHADE = 50;
/**
* How tall the content of a cell stands above the ground, how far off it is worth waiting for, and how far it may
* reach past the cell's square. `tall` content stands as high as the buildings there, and `one` marks a cell that
* holds a single building.
*/
function kindOf(layer = "", tier = "", half = 64) {
	const L = String(layer), T = String(tier);
	if (/road|ground|terrain|pave/.test(L)) return {
		h: 3,
		far: T === "near" || T === "detail" ? 300 : INF,
		pad: 4
	};
	if (/flora|plant|mulch|growth|clutter|grass/.test(T) || /detail/.test(L)) return {
		h: 2,
		far: 60,
		pad: 0
	};
	if (/tree|veg/.test(L)) return {
		h: 18,
		far: INF,
		pad: 6,
		casts: true
	};
	if (/sign/.test(L)) return {
		h: 8,
		far: 100,
		pad: 4
	};
	if (/furn|prop/.test(L)) return {
		h: T === "distant" ? 12 : 6,
		far: T === "distant" ? 400 : 140,
		pad: 4
	};
	if (/hero|landmark|shop/.test(L)) return half < 32 ? {
		h: 25,
		far: INF,
		pad: 20,
		tall: true,
		one: true,
		casts: true
	} : {
		h: 25,
		far: INF,
		pad: 8,
		tall: true,
		casts: true
	};
	if (/facade|build|house/.test(L)) return {
		h: 12,
		far: INF,
		pad: 6,
		tall: true,
		casts: true
	};
	return {
		h: 12,
		far: 250,
		pad: 12,
		casts: true
	};
}
/** For each ray, the steepest slope hidden at each step. */
function horizon(e, walls) {
	const n = STEPS.length, H = new Float32Array(RAYS * n).fill(-1e9), open = new Uint8Array(RAYS), step = TURN;
	const mid = Math.atan2(e.dz, e.dx);
	for (let r = 0; r < RAYS; r++) {
		const a = (r + .5) * step - Math.PI;
		let d = Math.abs(a - mid) % (2 * Math.PI);
		if (d > Math.PI) d = 2 * Math.PI - d;
		open[r] = e.half >= Math.PI || d <= e.half + step ? 1 : 0;
	}
	for (let w = 0; w < walls.length; w += 5) {
		const ax = walls[w] - e.x, az = walls[w + 1] - e.z, bx = walls[w + 2] - e.x, bz = walls[w + 3] - e.z, top = walls[w + 4] - e.y;
		const a0 = Math.atan2(az, ax);
		let da = Math.atan2(bz, bx) - a0;
		if (da > Math.PI) da -= 2 * Math.PI;
		else if (da < -Math.PI) da += 2 * Math.PI;
		const lo = da < 0 ? a0 + da : a0, span = Math.abs(da);
		const ex = bx - ax, ez = bz - az;
		for (let k = Math.ceil((lo + Math.PI) / step - .5); (k + .5) * step - Math.PI <= lo + span; k++) {
			const r = (k % RAYS + RAYS) % RAYS;
			if (!open[r]) continue;
			const a = (k + .5) * step - Math.PI, cx = Math.cos(a), cz = Math.sin(a), den = cx * ez - cz * ex;
			if (Math.abs(den) < 1e-9) continue;
			const t = (ax * ez - az * ex) / den;
			if (t <= .5) continue;
			const s = stepAt(t) + 1, v = top / t;
			if (s < n && v > H[r * n + s]) H[r * n + s] = v;
		}
	}
	for (let r = 0; r < RAYS; r++) {
		if (!open[r]) continue;
		for (let s = 1; s < n; s++) if (H[r * n + s - 1] > H[r * n + s]) H[r * n + s] = H[r * n + s - 1];
	}
	return {
		...e,
		H,
		open
	};
}
const stepAt = (d) => {
	let s = 0;
	while (s < STEPS.length - 1 && STEPS[s + 1] <= d) s++;
	return s;
};
/** Whether any of the box shows from eye `e`. */
function shows(e, x0, z0, x1, z1, top) {
	const n = STEPS.length, step = TURN;
	const near = Math.hypot(Math.max(x0 - e.x, 0, e.x - x1), Math.max(z0 - e.z, 0, e.z - z1));
	if (near < 2) return true;
	const far = Math.hypot(Math.max(Math.abs(x0 - e.x), Math.abs(x1 - e.x)), Math.max(Math.abs(z0 - e.z), Math.abs(z1 - e.z)));
	const mid = Math.atan2((z0 + z1) / 2 - e.z, (x0 + x1) / 2 - e.x);
	let lo = 0, hi = 0;
	for (let i = 0; i < 4; i++) {
		let d = Math.atan2((i & 2 ? z1 : z0) - e.z, (i & 1 ? x1 : x0) - e.x) - mid;
		if (d > Math.PI) d -= 2 * Math.PI;
		else if (d < -Math.PI) d += 2 * Math.PI;
		if (d < lo) lo = d;
		if (d > hi) hi = d;
	}
	const up = top - e.y, slope = up / (up > 0 ? near : Math.max(far, 1)), s = stepAt(near);
	const k0 = Math.floor((mid + lo + Math.PI) / step), k1 = Math.min(k0 + RAYS - 1, Math.floor((mid + hi + Math.PI) / step));
	for (let k = k0; k <= k1; k++) {
		const r = (k % RAYS + RAYS) % RAYS;
		if (e.open[r] && slope > e.H[r * n + s]) return true;
	}
	return false;
}
/** The highest roof over a rectangle. */
function roofsOf(R) {
	const grid = /* @__PURE__ */ new Map(), key = (i, j) => i * 65536 + j;
	for (let o = 0; o < R.length; o += 5) for (let i = Math.floor(R[o] / GRID); i <= Math.floor(R[o + 2] / GRID); i++) for (let j = Math.floor(R[o + 1] / GRID); j <= Math.floor(R[o + 3] / GRID); j++) {
		const k = key(i, j), l = grid.get(k);
		if (l) l.push(o);
		else grid.set(k, [o]);
	}
	/** The smallest building around (x, z). */
	const under = (x, z) => {
		let best = -1, area = INF;
		for (const o of grid.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) ?? []) {
			const a = (R[o + 2] - R[o]) * (R[o + 3] - R[o + 1]);
			if (a < area && R[o] - 2 <= x && R[o + 2] + 2 >= x && R[o + 1] - 2 <= z && R[o + 3] + 2 >= z) {
				best = o;
				area = a;
			}
		}
		return best < 0 ? null : [
			R[best] - 4,
			R[best + 1] - 4,
			R[best + 2] + 4,
			R[best + 3] + 4,
			R[best + 4] + 4
		];
	};
	const over = (x0, z0, x1, z1) => {
		let top = -1e9;
		for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) {
			const l = grid.get(key(i, j));
			if (l) {
				for (const o of l) if (R[o + 4] > top && R[o] < x1 && R[o + 2] > x0 && R[o + 1] < z1 && R[o + 3] > z0) top = R[o + 4];
			}
		}
		return top;
	};
	return {
		under,
		over
	};
}
function sight(view) {
	const walls = view.walls ?? [], [ax, ay, az] = view.at, ground = view.ground ?? ay - 2.5, { under, over } = roofsOf(view.roofs ?? []);
	const eyes = view.eyes.map(([x, y, z, dx, dz, half]) => horizon({
		x,
		y,
		z,
		dx,
		dz,
		half
	}, walls));
	const s = view.sun ?? [
		0,
		1,
		0
	], sh = Math.hypot(s[0], s[2]);
	const lean = sh > .001 && s[1] > .05 ? Math.min(3, sh / s[1]) : 0, sx = sh > .001 ? -s[0] / sh : 0, sz = sh > .001 ? -s[2] / sh : 0;
	const gap = (x0, z0, x1, z1) => Math.hypot(Math.max(x0 - ax, 0, ax - x1), Math.max(z0 - az, 0, az - z1));
	const seen = (x0, z0, x1, z1, top) => {
		for (const e of eyes) if (shows(e, x0, z0, x1, z1, top)) return true;
		return false;
	};
	return {
		/** Whether something around (x, y, z) within `r` may show. */
		spot: (x, y, z, r) => gap(x - r, z - r, x + r, z + r) < 24 || seen(x - r, z - r, x + r, z + r, y + r),
		/** Distance to the nearest part of cell `c` that may show, or -1. `kind` comes from `kindOf`. */
		cell(c, kind) {
			const pad = kind.pad, B = kind.one ? under(c.x, c.z0) : null;
			const [x0, z0, x1, z1] = B ?? [
				c.x - c.half - pad,
				c.z0 - c.half - pad,
				c.x + c.half + pad,
				c.z0 + c.half + pad
			], d = gap(x0, z0, x1, z1);
			if (d < 24) return d;
			if (d > kind.far) return -1;
			const n = B ? 1 : Math.max(1, Math.min(10, Math.round((x1 - x0) / TILE))), w = (x1 - x0) / n, h = (z1 - z0) / n;
			let best = INF;
			for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
				const u = x0 + i * w, v = z0 + j * h, q = gap(u, v, u + w, v + h);
				if (q > kind.far || q >= best) continue;
				const top = B ? B[4] : kind.tall ? Math.max(ground + kind.h, over(u, v, u + w, v + h)) : ground + kind.h;
				if (seen(u, v, u + w, v + h, top)) {
					best = q;
					continue;
				}
				if (kind.casts && lean && q < 120 && q + 100 < best) {
					const len = Math.min(SHADE, (top - ground) * lean), ox = sx * len, oz = sz * len;
					if (seen(u + Math.min(0, ox), v + Math.min(0, oz), u + w + Math.max(0, ox), v + h + Math.max(0, oz), ground + 1)) best = q + 100;
				}
			}
			return best < INF ? best : -1;
		}
	};
}
// homehop-plan.js
const IDLE$1 = 0, LOADING$2 = 1, LIVE$2 = 2;
/** Metres from the planned landing within which a settle belongs to it. */
const SAME = 40;
/**
* The rest follows in waves, so that reads travel together: cells and bytes of cells in a wave, and milliseconds
* before the next may start. Indoors the waves are small; once the player is out they are larger.
*/
const INSIDE = {
	cells: 16,
	bytes: 12e5,
	every: 900
}, OUTSIDE = {
	cells: 24,
	bytes: 2e6,
	every: 600
};
/** Milliseconds between looks while the rest follows, and the longest it waits to be told to begin. */
const TICK = 100, PATIENCE = 3e4;
/** Priority of what follows, behind anything needed now. */
const LATER$1 = 1.5;
const dist$1 = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0));
/** `make(H, B, cfg, opening)` builds the governor. `K`: { layers, plan() }. Returns that governor with `homehop` on it. */
function homehop(make, H, B, cfg, opening, K) {
	let kinds = null;
	const kind = (c) => {
		if (!kinds) {
			kinds = [];
			for (const L of K.layers) for (const e of L.cells ?? []) if (e.len > 0) kinds.push(kindOf(L.name, e.tier, (e.size ?? 128) / 2));
		}
		return kinds[c.id] ?? kindOf("", "", c.half);
	};
	const st = {
		trips: 0,
		first: 0,
		later: 0,
		left: 0,
		soft: 0,
		phase: ""
	};
	let next = null, S = null, at = null, phase = "", out = false, landed = false, eager = false, timer = 0, wave = -1e9, patience = PATIENCE, eye = [
		0,
		0,
		0
	];
	let later = /* @__PURE__ */ new Set(), going = /* @__PURE__ */ new Set(), open = /* @__PURE__ */ new Set(), soft = /* @__PURE__ */ new Set(), seenTex = /* @__PURE__ */ new Map();
	const to = (p) => {
		phase = st.phase = p;
	};
	/** Whether nothing of a texture shows from inside. */
	function unseen(t) {
		let v = seenTex.get(t);
		if (v !== void 0) return v;
		v = false;
		if (t.spots && !t.whole && t.cls > 0) {
			const P = t.spots, [x, y, z] = at;
			v = true;
			for (let i = 0; i < P.length; i += 7) {
				const d = Math.max(1, Math.hypot(P[i] - x, P[i + 1] - y, P[i + 2] - z) - P[i + 3]);
				if (d > P[i + 5] || classOf(P[i + 4] / Math.max(P[i + 6], d) * B.focal) === 0) continue;
				if (S.spot(P[i], P[i + 1], P[i + 2], P[i + 3])) {
					v = false;
					break;
				}
			}
		}
		seenTex.set(t, v);
		return v;
	}
	/** Whether a raise of `t` waits until the rest follows. */
	const waits = (t) => {
		if (phase !== "hold" && phase !== "wait" || !(t.had >= 0) || !unseen(t)) return false;
		soft.add(t);
		return true;
	};
	const O = {
		get holding() {
			return !!opening()?.holding;
		},
		get active() {
			return !!opening()?.active;
		},
		holds: (c) => later.has(c) && !open.has(c) || !!opening()?.holds?.(c),
		wants: (c) => !!opening()?.wants?.(c),
		keeps: (c) => !!opening()?.keeps?.(c),
		ahead: (c) => !later.has(c) && !!opening()?.ahead?.(c),
		rank: (c) => opening()?.rank?.(c) ?? -1,
		prio: (c) => opening()?.prio?.(c) ?? null,
		coarse: (t) => !!opening()?.coarse?.(t) || waits(t)
	};
	const start = (c) => {
		if (open.delete(c)) {
			c.prio = LATER$1 + Math.min(.9, c.d / 1e3);
			going.add(c);
		}
		later.delete(c);
		H.start(c);
	};
	const G = make({
		...H,
		start
	}, B, cfg, () => phase ? O : opening());
	const { plan, admit, finish, survey, cramp, kept, again } = G;
	G.stats.homehop = st;
	const keep = K.acquire && !B.fixed && B.retain ? keeper(G, H, B, cfg, {
		...K,
		opening
	}) : null;
	if (keep) {
		st.keep = keep.stats;
		G.survey = () => {
			survey();
			keep.opened();
		};
		G.cramp = () => {
			keep.clear();
			cramp();
		};
		G.kept = (t, c) => {
			keep.clear();
			kept(t, c);
		};
		G.again = (t) => {
			if (t.parked) keep.drop(t);
			else again(t);
		};
	}
	const retry = retries((t) => G.again(t), () => G.stats, !B.plain);
	G.lost = (t) => {
		keep?.clear();
		retry.lost(t);
	};
	const retryLost = retry.lost;
	retry.lost = (t) => {
		if (t.parked || !K.lost) return retryLost(t);
		G.stats.lost = (G.stats.lost ?? 0) + 1;
		if (!B.plain && t.raw) {
			t.want = "bc7";
			t.raw = false;
		}
		K.lost(t);
	};
	function end() {
		clearTimeout(timer);
		timer = 0;
		to("");
		st.left = 0;
		S = null;
		out = landed = eager = false;
		later = /* @__PURE__ */ new Set();
		going = /* @__PURE__ */ new Set();
		open = /* @__PURE__ */ new Set();
		soft = /* @__PURE__ */ new Set();
		seenTex = /* @__PURE__ */ new Map();
	}
	function begin(view) {
		end();
		at = view.at;
		S = sight(view);
		patience = view.patience ?? PATIENCE;
		let first = 0;
		for (const c of H.cells) {
			if (dist$1(c, at[0], at[2]) >= c.reach + cfg.margin) continue;
			if (S.cell(c, kind(c)) >= 0) first++;
			else later.add(c);
		}
		to("hold");
		st.trips++;
		st.first = first;
		st.later = st.left = later.size;
	}
	/** Lets the next few cells through. */
	function feed() {
		clearTimeout(timer);
		timer = 0;
		if (phase === "wait") {
			to("fill");
			for (const t of soft) if (t.state === LIVE$2) {
				t.mp.late = true;
				G.settle(t);
			}
			soft.clear();
		}
		if (phase !== "fill") return;
		let n = 0, bytes = 0;
		for (const c of going) if (c.state === LOADING$2) {
			n++;
			bytes += c.len;
		} else going.delete(c);
		const due = [];
		for (const c of later) {
			if (c.state !== IDLE$1) {
				later.delete(c);
				continue;
			}
			const d = dist$1(c, eye[0], eye[2]);
			if (d < c.reach + cfg.margin) due.push([d / Math.max(c.reach, 1), c]);
		}
		st.left = due.length + n;
		if (!st.left) {
			end();
			H.changed();
			return;
		}
		const most = out ? OUTSIDE : INSIDE, now = performance.now();
		if (n <= most.cells / 4 && bytes < most.bytes / 2 && now - wave >= most.every && due.length) {
			wave = now;
			due.sort((a, b) => a[0] - b[0]);
			for (const [, c] of due) {
				if (n >= most.cells || bytes >= most.bytes) break;
				open.add(c);
				n++;
				bytes += c.len;
			}
			K.plan();
			for (const c of open) later.delete(c);
			open.clear();
		}
		if (phase === "fill") timer = setTimeout(feed, TICK);
	}
	function rest() {
		if (phase !== "hold") return;
		to("wait");
		timer = setTimeout(feed, eager || out ? 0 : patience);
	}
	G.plan = (x, y, z, vx, vz, t, o) => {
		eye = [
			x,
			y,
			z
		];
		keep?.before(x, y, z, o.jump);
		if (next) {
			const v = next;
			next = null;
			if (Math.hypot(v.at[0] - x, v.at[2] - z) < SAME && !opening()?.holding) begin(v);
			else end();
		} else if (phase && (o.jump || landed && H.booting())) end();
		const r = plan(x, y, z, vx, vz, t, o);
		keep?.after(o.jump);
		return r;
	};
	G.admit = (t) => {
		admit(t);
		if (phase !== "hold" || !G.moves(t)) return;
		if (t.mp.to > 0 && unseen(t)) {
			t.mp.to = 0;
			soft.add(t);
			st.soft++;
		}
	};
	G.finish = () => {
		finish();
		keep?.landed();
		rest();
	};
	G.homehop = {
		/**
		* `view` for the settle about to come; `landed` when that settle is over; `go` lets the rest follow; `out`
		* hurries it once the player has stepped outside; `end` drops the plan.
		*/
		tell(m) {
			if (m.view) next = m.view;
			if (m.landed) {
				next = null;
				if (phase) {
					rest();
					landed = true;
				}
			}
			if (m.out !== void 0 && phase) {
				out = !!m.out;
				if (out && phase !== "hold") feed();
			}
			if (m.go && phase) {
				eager = true;
				if (phase === "wait") feed();
			}
			if (m.end) {
				next = null;
				if (phase) {
					end();
					K.plan();
				}
			}
			H.changed();
		},
		/** Cells still to follow, or while settling textures being raised. */
		owed: (booting) => booting ? keep?.pending() ?? 0 : phase === "wait" || phase === "fill" ? Math.max(1, st.left - going.size) : 0,
		claimed: () => keep?.claimed(),
		acquire: (r, prio, then) => !!keep?.acquire(r, prio, then),
		release: (r) => !!keep?.release(r),
		/** While the rest follows, two decode workers do it, or half of them once the player is out. */
		rests: (pool, w) => phase === "fill" && !w.n && pool.length > 2 && pool.indexOf(w) >= (out ? Math.max(2, pool.length >> 1) : 2)
	};
	steadyRetry(G, H, K, cfg, opening);
	return G;
}
// near-tex-retry.js
const LOADING$1 = 1, LIVE$1 = 2, FAILED$1 = 3, 
/** Milliseconds before the first retry and the longest wait, retries of one texture, and retries under way at once. */
FIRST = 1e3, LONGEST = 16e3;
/** Milliseconds a texture has to hold before an earlier failure is forgotten. */
const RECOVERED = 6e4;
/** Milliseconds before a retry that had to wait is looked at again. */
const LATER = 250, 
/** Milliseconds before a retry that ran out of tries for lack of room may start again, and how often it may. */
ROOM_WAIT = 1e4;
/** Milliseconds a retry may hold its place among those under way. */
const PLACE = 15e3, BACKED = 5e3;
/** What the decode pool answers for a texture that keeps killing its workers. */
const KILLED = "worker: the job killed its decode workers";
/** Metres from (x, z) to cell `c`. The one distance these retries use: to the walls of a landmark where that is known. */
const texGap = (c, x, z) => (nearGap ?? gap)(c, x, z);
const backoff = (n) => Math.min(LONGEST, FIRST * 2 ** n);
/** Textures that two or more levels of one landmark share, so that losing one hides all of those levels. */
function sharedTex(layers, cells) {
	const out = /* @__PURE__ */ new Set(), by = /* @__PURE__ */ new Map();
	let i = 0;
	for (const L of layers) for (const e of L.cells ?? []) {
		if (!(e.len > 0)) continue;
		const c = cells[i++];
		if (!c || !/hero|landmark/.test(L.name ?? "") || e.id === void 0 || /shadow/.test(e.tier ?? "")) continue;
		const key = `${L.name}|${String(e.id).replace(/\.[^.]+$/, "")}`;
		let g = by.get(key);
		if (!g) by.set(key, g = /* @__PURE__ */ new Map());
		if (!g.has(e.tier)) g.set(e.tier, /* @__PURE__ */ new Set());
		for (const t of c.list ?? []) g.get(e.tier).add(t);
	}
	for (const g of by.values()) {
		const seen = /* @__PURE__ */ new Set();
		for (const l of g.values()) for (const t of l) {
			if (seen.has(t)) out.add(t);
			seen.add(t);
		}
	}
	return out;
}
/**
* H: { active, models, eye(), gov(), margin(), read(t), reload(t, done), plan(), changed(), waits(), coarse(t), shared(), restore(t), wanted(c) }
* `read(t)` loads failed `t` again for the users it has. `waits()` is true while nothing should be retried.
*/
function texRetries(H, clock = () => performance.now()) {
	const st = {
		failed: 0,
		raises: 0,
		lost: 0,
		retried: 0,
		recovered: 0,
		gaveUp: 0,
		waited: 0,
		again: 0,
		waiting: 0,
		flying: 0,
		timers: 0,
		tracked: 0,
		parked: 0
	};
	const due = /* @__PURE__ */ new Map(), flying = /* @__PURE__ */ new Map(), past = /* @__PURE__ */ new WeakMap(), parked = /* @__PURE__ */ new Map();
	let timer = 0, timerAt = 1e400;
	const report = () => {
		st.waiting = due.size;
		st.flying = flying.size;
		st.timers = timer ? 1 : 0;
		st.parked = parked.size;
		st.tracked = due.size + flying.size + parked.size;
		H.changed();
	};
	const disarm = () => {
		if (timer) clearTimeout(timer);
		timer = 0;
		timerAt = 1e400;
	};
	const arm = (at) => {
		if (timer && timerAt <= at) return;
		disarm();
		timerAt = at;
		timer = setTimeout(look, Math.max(0, at - clock()));
		timer.unref?.();
	};
	const rearm = () => {
		let at = 1e400;
		for (const d of due.values()) if (!d.away && !d.asked) at = Math.min(at, d.at);
		if (at === 1e400) disarm();
		else arm(at);
	};
	const hold = (t, on) => {
		if (t.mp) t.mp.owed = on;
	};
	function schedule(t, kind, err) {
		const now = clock(), was = past.get(t), on = was && (was.open || now - was.at < RECOVERED);
		const n = on ? was.n : 0, rounds = on ? was.rounds : 0;
		flying.delete(t);
		due.delete(t);
		parked.delete(t);
		past.set(t, {
			n,
			rounds,
			at: now,
			open: true,
			hurried: !!on && was.hurried
		});
		if (kind !== "read") hold(t, true);
		const hopeless = err === "empty range" || t.len === 0 || String(err).startsWith(KILLED);
		if (n >= 6 || hopeless) {
			st.gaveUp++;
			t.texGaveUp = true;
			if (kind === "lost" && !hopeless && rounds < 3) parked.set(t, {
				at: now + ROOM_WAIT * 2 ** rounds,
				room: H.room?.()
			});
			report();
			return;
		}
		due.set(t, {
			kind,
			at: now + backoff(n),
			since: now + backoff(n),
			gen: t.gen,
			away: false,
			asked: false
		});
		rearm();
		report();
	}
	/** Distance of each texture in `ids` to the player. Textures used only out of reach are left out. */
	function gaps(ids) {
		const [x, z] = H.eye(), margin = H.margin(), out = /* @__PURE__ */ new Map(), seen = /* @__PURE__ */ new Set();
		const note = (id, d) => {
			if (!ids.has(id)) return;
			seen.add(id);
			if (Number.isFinite(d) && d < (out.get(id) ?? 1e400)) out.set(id, d);
		};
		for (const c of H.active) {
			if (c.state !== LOADING$1 && c.state !== LIVE$1) continue;
			const g = texGap(c, x, z), d = g < c.reach + margin || H.wanted?.(c) ? g : 1e400;
			for (const id of c.tex ?? []) note(id, d);
			for (const m of c.models ?? []) for (const id of H.models[m].tex ?? []) note(id, d);
		}
		for (const id of ids) if (!seen.has(id)) out.set(id, 0);
		return out;
	}
	const stuck = (t, d) => t.refs > 0 && (d.kind === "read" ? t.state === FAILED$1 && t.gen === d.gen : t.state === LIVE$1 && (d.kind !== "lost" || !!t.texLost));
	function start(t) {
		const p = past.get(t);
		p.n++;
		p.at = clock();
		flying.set(t, p.at);
		st.retried++;
	}
	function retryRead(t) {
		start(t);
		t.had = -1;
		if (t.mp) t.mp.busy = false;
		H.read(t);
	}
	function retryRaise(t, d) {
		const G = H.gov();
		hold(t, false);
		if (!G) {
			start(t);
			H.reload(t);
			return false;
		}
		if (H.whole(t)) {
			start(t);
			H.reload(t);
			return false;
		}
		d.asked = true;
		return true;
	}
	function look() {
		timer = 0;
		timerAt = 1e400;
		try {
			run();
		} finally {
			rearm();
			report();
		}
	}
	function run() {
		const now = clock(), ready = [];
		for (const [t, d] of due) {
			if (!stuck(t, d)) {
				drop(t, d);
				continue;
			}
			if (d.asked && !t.mp.busy) {
				due.delete(t);
				hold(t, false);
				continue;
			}
			if (!d.asked && d.at <= now) ready.push(t);
		}
		for (const [t, at] of flying) {
			if (t.state === LOADING$1 || t.mp?.busy) continue;
			if (now - at < LATER) continue;
			if (t.state === FAILED$1) schedule(t, "read");
			else if (t.texLost) schedule(t, "lost");
			else flying.delete(t);
		}
		if (ready.length && H.waits()) {
			for (const t of ready) due.get(t).at = now + LATER;
			rearm();
			return;
		}
		let ask = false;
		if (ready.length) {
			const at = gaps(new Set(ready.map((t) => t.id)));
			const [x, z] = H.eye();
			const shared = H.shared?.(), rank = (t) => due.get(t).kind === "raise" ? 2 : shared?.has(t.id) ? 0 : 1;
			ready.sort((a, b) => rank(a) - rank(b) || (at.get(a.id) ?? 1e400) - (at.get(b.id) ?? 1e400));
			let open = 4;
			for (const at of flying.values()) if (now - at < PLACE) open--;
			for (const d of due.values()) if (d.asked) open--;
			for (const t of ready) {
				const d = due.get(t);
				d.away = !Number.isFinite(at.get(t.id));
				if (d.away) {
					d.x = x;
					d.z = z;
					d.users = t.refs;
					continue;
				}
				if (d.kind === "lost" && t.mp?.busy) H.unqueue?.(t);
				if (t.mp?.busy || d.kind === "raise" && H.coarse(t)) {
					if (!d.busy) {
						d.busy = true;
						st.waited++;
					}
					d.at = now + LATER;
					continue;
				}
				if (open <= 0 || d.kind === "raise" && H.backed?.() && now - d.since < BACKED) {
					d.at = now + LATER;
					continue;
				}
				open--;
				if (d.kind === "read") {
					due.delete(t);
					retryRead(t);
				} else if (d.kind === "lost") {
					due.delete(t);
					start(t);
					H.restore(t);
				} else if (retryRaise(t, d)) ask = true;
				else due.delete(t);
			}
		}
		if (ask) {
			H.gov().texRetry();
			H.plan();
			for (const [t, d] of due) if (d.asked && !t.mp.busy) {
				d.asked = false;
				d.at = now + LATER;
				hold(t, true);
			}
		}
	}
	/** Lost textures that ran out of tries get another round once the renderer has room again. */
	function roomBack() {
		const now = clock(), room = H.room?.();
		if (!room) return;
		let any = false;
		for (const [t, k] of parked) {
			if (!t.texLost || !t.refs || t.state !== LIVE$1) {
				parked.delete(t);
				any = true;
				continue;
			}
			if (now < k.at || !room.ok || !(room.freed > k.room.freed || room.used < k.room.used)) continue;
			parked.delete(t);
			const p = past.get(t);
			p.n = 0;
			p.rounds++;
			delete t.texGaveUp;
			due.set(t, {
				kind: "lost",
				at: now,
				gen: t.gen,
				away: false,
				asked: false
			});
			st.again++;
			any = true;
		}
		if (!any) return;
		rearm();
		report();
	}
	/** One retry worked, so the others may too. Each texture is hurried once, so that a run of failures keeps its tries. */
	function hurry(t) {
		const soon = clock() + FIRST;
		for (const [q, d] of due) {
			const p = past.get(q);
			if (q === t || d.kind === "lost" || d.away || d.asked || d.at <= soon || p.hurried) continue;
			p.hurried = true;
			d.at = soon;
		}
	}
	function drop(t, d) {
		due.delete(t);
		if (d.kind !== "read") hold(t, false);
	}
	function forget(t) {
		const d = due.get(t);
		if (d) drop(t, d);
		flying.delete(t);
		parked.delete(t);
		hold(t, false);
		past.delete(t);
		delete t.texGaveUp;
		delete t.texLost;
		if (t.mp) delete t.mp.owed;
		rearm();
		report();
	}
	return {
		stats: st,
		/** The read of `t` failed. */
		failed(t, err) {
			st.failed++;
			if (t.refs > 0) schedule(t, "read", err);
			else forget(t);
		},
		/** A reload of live `t` failed. `t` still shows what it showed. */
		unraised(t, err) {
			if (t.texLost) {
				if (t.refs > 0) schedule(t, "lost", err);
				else forget(t);
				return;
			}
			st.raises++;
			H.gov()?.texKept(t);
			if (t.refs > 0) schedule(t, "raise", err);
			else forget(t);
		},
		/** The renderer holds nothing of live `t`. */
		lost(t) {
			st.lost++;
			t.texLost = true;
			t.had = -1;
			if (t.refs > 0) schedule(t, "lost");
			else forget(t);
		},
		/** The governor is about to start a reload of `t`. */
		raising(t) {
			if (!due.get(t)?.asked) return false;
			due.delete(t);
			start(t);
			report();
			return true;
		},
		/** The governor chose. What it left as it was is left to it. */
		chose() {
			let any = false;
			for (const [t, d] of due) {
				if (!d.asked || t.mp.busy) continue;
				due.delete(t);
				hold(t, false);
				any = true;
			}
			if (!any) return;
			if (due.size) arm(clock());
			report();
		},
		/** A read or reload of `t` arrived. */
		landed(t) {
			delete t.texLost;
			if (flying.has(t)) hold(t, false);
			if (!flying.delete(t)) {
				const d = due.get(t);
				if (!d && !t.texGaveUp) return;
				if (d) drop(t, d);
				hold(t, false);
				delete t.texGaveUp;
			}
			parked.delete(t);
			const p = past.get(t);
			if (p) {
				p.open = false;
				p.at = clock();
			}
			st.recovered++;
			hurry(t);
			if (due.size) arm(clock());
			report();
		},
		/** A reload of `t` ended without arriving or failing. */
		ended(t) {
			if (!flying.delete(t)) return;
			const p = past.get(t);
			if (p && p.n > 0) p.n--;
			if (t.refs > 0 && t.state === LIVE$1) {
				hold(t, true);
				due.set(t, {
					kind: t.texLost ? "lost" : "raise",
					at: clock() + LATER,
					since: clock() + LATER,
					gen: t.gen,
					away: false,
					asked: false
				});
			} else {
				forget(t);
				return;
			}
			rearm();
			report();
		},
		/** Nothing uses `t` any more. */
		gone(t) {
			if (due.has(t) || flying.has(t) || past.has(t) || t.mp?.owed || t.texLost) forget(t);
		},
		/** Retries put off for distance are looked at again once the player has moved. */
		/** The reload of `t` is over. */
		idle(t) {
			const d = due.get(t);
			if (d?.busy && !d.away) {
				d.busy = false;
				d.at = clock();
				arm(d.at);
			} else if (d?.asked && !t.mp?.busy) {
				due.delete(t);
				hold(t, false);
				arm(clock());
				report();
			}
		},
		moved() {
			if (parked.size) roomBack();
			if (!due.size) return;
			const [x, z] = H.eye();
			let any = false;
			for (const [t, d] of due) if (d.away && (Math.hypot(x - d.x, z - d.z) >= 8 || t.refs !== d.users)) {
				d.away = false;
				any = true;
			}
			if (any) rearm();
		}
	};
}
// load-plan.js
let opening = null;
const pace = tracker();
let holding = false, dir = null, gov = null, leapt = false, ey = 0, settling = false;
const tables = [], coded = [];
const SPAN = 4 << 20, DRIVE_SPAN = 1 << 20, READS = 6, HOLD = 192 << 20, URGENT = 2.5, CALM = 2 << 20;
const IDLE = 0, LOADING = 1, LIVE = 2, FAILED = 3;
const SLOTS = [
	"color",
	"normal",
	"orm",
	"emissive"
];
let staged = null, hop = null;
let cfg, mode;
let land = null, landDue = false;
const plainRoom = [
	false,
	false,
	false,
	false
];
const cells = [], models = [], texs = [], files = [];
let matTex;
const active = /* @__PURE__ */ new Set();
const S = {
	gpuMs: 0,
	gpuTex: 0,
	refused: 0,
	worstDb: 99,
	fetched: 0,
	requests: 0,
	ranges: 0,
	waste: 0,
	workerMs: 0,
	chainMs: 0,
	failed: 0,
	added: 0,
	dropped: 0,
	texels: 0,
	held: 0,
	planMs: 0,
	latency: .5,
	rate: 6e6
};
const fileIds = /* @__PURE__ */ new Map();
function file(a0){return (__bc2.h=1,__bc2.c[0])(a0)}
const KIND = {
	color: "color",
	colour: "color",
	srgb: "color",
	albedo: "color",
	basecolor: "color",
	emissive: "color",
	normal: "normal",
	orm: "orm",
	data: "orm",
	linear: "orm"
};
const USE = [
	"color",
	"normal",
	"orm",
	"color"
];
/** Channels each material slot may read. */
const READS_MASK = [
	15,
	3,
	7,
	7
];
const wantOf = (a0)=>{return (__bc2.h=1,__bc2.c[1])(a0)};
/** Where a range named in a layer lies now: ranges of another build's files were copied into one pack. */
function where(a0,a1,a2,a3){return (__bc2.h=1,__bc2.c[2])(a0,a1,a2,a3)}
function build(a0){return (__bc2.h=1,__bc2.c[3])(a0)}
/** Textures the materials of a decoded piece use. */
function texOf(owner, mats, into) {
	for (const m of mats) if (m < owner.nMat) for (let s = 0; s < 4; s++) {
		const g = matTex[(owner.matBase + m) * 4 + s];
		if (g >= 0) into.add(g);
	}
	return into;
}
let out = [], move = [], queued = false, ack = 0;
let unapplied = 0;
function emit(c, ...bufs) {
	out.push(c);
	unapplied += c.size ?? 0;
	for (const b of bufs) move.push(b);
	if (cfg?.geopack) {
		for (const p of c.levels ? c.levels.map((l) => l.piece) : [c.piece]) if (p?.geopack) for (const a of [
			p.geopack.words,
			p.geopack.idx,
			p.geopack.rec,
			p.geopack.dir
		]) move.push(a.buffer);
	}
	flushSoon();
}
function flushSoon() {
	if (!queued) {
		queued = true;
		setTimeout(flush, booting ? 8 : 0);
	}
}
function flush() {
	if (guard) S.coverKept = coverStats().kept;
	queued = false;
	let pending = up.pending();
	if (cfg.mips) S.raised = up.raised();
	if (gov?.homehop) pending += gov.homehop.owed(booting);
	for (const c of active) if (c.state === LOADING) pending++;
	if (gov && settling && !pending) {
		settling = false;
		gov.finish();
		pending = up.pending();
	}
	if (gov && !booting) pending -= up.pending();
	moveAhead(out, move, !!cfg?.geopack);
	postMessage({
		cmds: out,
		ack,
		pending,
		stats: {
			...S,
			speed,
			lead: leadNow
		}
	}, move);
	out = [];
	move = [];
}
function fail(what, err) {
	S.failed++;
	if (S.failed <= 8) emit({
		op: "error",
		msg: `load: ${what}: ${err}`
	});
}
let reads = [], busy = 0, flying = 0, pumpTimer = 0, holdUntil = 0, open = false, linkFrom = 0, linkBytes = 0;
function read(src, owner, done) {
	if (src.len === 0) {
		queueMicrotask(() => done(null, "empty range"));
		return null;
	}
	const r = {
		f: src.f,
		off: src.off,
		len: src.len,
		owner,
		done,
		dead: false
	};
	reads.push(r);
	if (holdUntil && owner.prio <= URGENT) {
		clearTimeout(pumpTimer);
		pumpTimer = 0;
	}
	pumpSoon();
	return r;
}
function pumpSoon(ms = 0) {
	if (!pumpTimer) pumpTimer = setTimeout(() => {
		pumpTimer = 0;
		pump();
	}, ms);
}
function pump() {
	if (busy >= READS) return;
	reads = reads.filter((r) => !r.dead);
	if (!reads.length) {
		open = false;
		holdUntil = 0;
		return;
	}
	while (busy < READS && reads.length) {
		let best = 0;
		for (let i = 1; i < reads.length; i++) if (reads[i].owner.prio < reads[best].owner.prio) best = i;
		const head = reads[best];
		if (unapplied > HOLD && head.owner.prio > -10 && !booting) return;
		if (!booting && speed > 1 && head.owner.prio > URGENT && flying > CALM) return;
		if (!open && !booting && speed > 1 && head.owner.prio > URGENT && cfg.batch > 0) {
			const now = performance.now();
			if (!holdUntil) holdUntil = now + cfg.batch;
			if (now < holdUntil) {
				pumpSoon(holdUntil - now);
				return;
			}
			open = true;
		}
		holdUntil = 0;
		const group = [head], span = booting ? SPAN : DRIVE_SPAN;
		let lo = head.off, hi = head.off + head.len;
		head.taken = true;
		if (head.len > 0) {
			const same = reads.filter((r) => r.f === head.f && r.len > 0).sort((a, b) => a.off - b.off);
			const join = (r) => {
				const a = Math.min(lo, r.off), b = Math.max(hi, r.off + r.len);
				if (r.off > hi + cfg.gap || r.off + r.len < lo - cfg.gap || b - a > span) return false;
				r.taken = true;
				group.push(r);
				lo = a;
				hi = b;
				return true;
			};
			const i = same.indexOf(head);
			for (let k = i + 1; k < same.length && join(same[k]); k++);
			for (let k = i - 1; k >= 0 && join(same[k]); k--);
		}
		reads = reads.filter((r) => !r.taken);
		fetchGroup(head.f, lo, hi, group);
	}
	if (!reads.length) open = false;
}
async function fetchRange(url, lo, hi, whole) {
	for (let i = 0;; i++) try {
		S.requests++;
		const r = await fetch(url, whole ? {} : { headers: { range: `bytes=${lo}-${hi - 1}` } });
		if (!r.ok) {
			const e = /* @__PURE__ */ new Error(`${url}: ${r.status}`);
			e.final = r.status < 500 && r.status !== 429;
			throw e;
		}
		const b = await r.arrayBuffer();
		S.fetched += b.byteLength;
		if (whole) return b;
		if (r.status === 200) return b.slice(lo, hi);
		if (b.byteLength !== hi - lo) throw new Error(`${url}: short read`);
		return b;
	} catch (e) {
		if (e.final || i >= 2) throw e;
		await new Promise((ok) => setTimeout(ok, 150 * (i + 1)));
	}
}
async function fetchGroup(f, lo, hi, group) {
	if (!busy++) {
		linkFrom = performance.now();
		linkBytes = 0;
	}
	S.ranges += group.length;
	const whole = group[0].len < 0, span = whole ? 0 : hi - lo;
	flying += span;
	try {
		const b = await fetchRange(files[f], lo, hi, whole);
		linkBytes += b.byteLength;
		const took = (performance.now() - linkFrom) / 1e3;
		if (linkBytes > 1e6 && took > .05) {
			S.rate += (Math.min(2e8, Math.max(1e6, linkBytes / took)) - S.rate) * .3;
			linkFrom = performance.now();
			linkBytes = 0;
		}
		let used = 0;
		for (const r of group) {
			used += whole ? b.byteLength : r.len;
			if (r.dead) continue;
			r.done(group.length === 1 ? b : b.slice(r.off - lo, r.off - lo + r.len));
		}
		S.waste += Math.max(0, b.byteLength - used);
	} catch (e) {
		for (const r of group) if (!r.dead) r.done(null, e.message);
	}
	busy--;
	flying -= span;
	pump();
}
const KEPT = 64e6, images = /* @__PURE__ */ new Map();
let keptBytes = 0;
function keepImage(t, b) {
	if (images.has(t) || b.byteLength > KEPT / 8) return;
	images.set(t, b.slice(0));
	keptBytes += b.byteLength;
	for (const [o, v] of images) {
		if (keptBytes <= KEPT) break;
		images.delete(o);
		keptBytes -= v.byteLength;
	}
}
const stash = (t, bytes) => {
	if (bytes && kept(t) < t.cls) keepImage(t, bytes);
};
function readImage(t, done) {
	if (!gov) return read(t, t, done);
	const b = images.get(t);
	if (b) {
		images.delete(t);
		images.set(t, b);
		queueMicrotask(() => done(b.slice(0)));
		return null;
	}
	const take = (bytes, err) => {
		stash(t, bytes);
		done(bytes, err);
	};
	if (t.early) {
		if (t.earlyBy && t.prio < t.earlyBy.prio) t.earlyBy.prio = t.prio;
		t.early.push(take);
		return null;
	}
	return read(t, t, take);
}
/** Fetches an image while the geometry that decides its size is on its way. */
let aheadBytes = 0;
/** Keeps the owner of the read `early` is about to make, so that it can be hurried. */
function keepEarly(t) {
	const next = read;
	read = (src, by, done) => {
		read = next;
		t.earlyBy = by;
		return next(src, by, (bytes, err) => {
			if (t.earlyBy === by) t.earlyBy = null;
			done(bytes, err);
		});
	};
}
function early(t, prio) {
	if (t.earlyBy && prio < t.earlyBy.prio) t.earlyBy.prio = prio;
	if (t.state !== IDLE || t.early || images.has(t) || aheadBytes > KEPT) return;
	keepEarly(t);
	const w = t.early = [], n = Math.max(0, t.len);
	aheadBytes += n;
	read(t, { prio }, (bytes, err) => {
		t.early = null;
		if (!w.length) {
			if (!bytes) {
				aheadBytes -= n;
				return;
			}
			keepImage(t, bytes);
			setTimeout(() => aheadBytes -= n, 2e3);
			return;
		}
		aheadBytes -= n;
		const copies = w.map((_, i) => bytes && i ? bytes.slice(0) : bytes);
		w.forEach((f, i) => f(copies[i], err));
	});
}
const pool = [], jobs = /* @__PURE__ */ new Map();
const geoQ = [], texQ = [];
let jobId = 0;
const heal = healer({
	pool,
	jobs,
	spawn: (s) => spawnOne(s),
	reread: (src, owner, done) => src.type === "tex" ? readImage(src, done) : read(src, owner, done),
	queue: (j) => (j.job.type === "piece" ? geoQ : texQ).push(j),
	dispatch: () => dispatch(),
	cancelled: (j) => !!j.cancelled?.(),
	drop: (j) => j.done(null, "cancelled"),
	changed: () => flushSoon()
});
S.heal = heal.stats;
function spawnOne(s) {
	const w = {
		w: new Worker(new URL("./load-work.js", new URL("./load-plan.js", import.meta.url).href), { type: "module" }),
		n: 0,
		since: 0
	};
	w.w.onmessage = ({ data }) => {
		if (data.pong) return heal.heard(w);
		const j = jobs.get(data.id), now = performance.now();
		if (!j || j.w !== w) return data.bitmap?.close();
		jobs.delete(data.id);
		w.n--;
		S.workerMs += now - w.since;
		w.since = now;
		S.chainMs += data.chainMs ?? 0;
		heal.finished(w, j, !data.error);
		j.done(data.error ? null : data, data.error);
		dispatch();
	};
	w.w.onerror = (e) => {
		e.preventDefault();
		heal.lose(w, e.message);
	};
	w.w.onmessageerror = () => heal.lose(w, "unreadable answer");
	const post = w.w.postMessage.bind(w.w);
	w.w.postMessage = (m, ...r) => {
		if (m.id !== void 0) heal.sent(w, jobs.get(m.id));
		return post(m, ...r);
	};
	coded.forEach((spec, codec) => w.w.postMessage({
		type: "codec",
		codec,
		spec
	}));
	tables.forEach((table, layer) => {
		if (table) w.w.postMessage({
			type: "table",
			layer,
			table
		});
	});
	heal.joined(w, s);
	pool.push(w);
	return w;
}
function spawn(n) {
	for (let i = 0; i < n; i++) spawnOne();
}
const lost = (j) => j.lost;
function decode(job, owner, done, cancelled) {
	if (cfg.wcrown && job.type === "piece" && owner?.levels) {
		const k = cfg.wcrown.find(([a, b]) => owner.id >= a && owner.id < b);
		if (k) job.wcrown = k[2];
	}
	if (cfg.gl?.codec && job.how) job.how.codec = cfg.gl.codec;
	const j = {
		job,
		owner,
		done,
		src: sourceOf(job.bytes) ?? (owner?.type === "tex" ? owner : null),
		cancelled
	};
	if (heal.killer(j)) {
		job.bitmap?.close();
		return queueMicrotask(() => done(null, KILLED$1));
	}
	(job.type === "piece" ? geoQ : texQ).push(j);
	dispatch();
}
const dispatch0 = dispatch;
dispatch = () => {
	if (!pool.length) {
		if (!heal.waiting()) return dispatch0();
		for (const q of [geoQ, texQ]) for (let i = q.length - 1; i >= 0; i--) if (q[i].cancelled?.()) q.splice(i, 1)[0].done(null, "cancelled");
		return;
	}
	if (!pool.some((w) => w.alone) && !geoQ.some(lost) && !texQ.some(lost)) return dispatch0();
	const held = [], suspects = [];
	for (const q of [geoQ, texQ]) {
		let k = 0;
		for (const j of q) if (j.lost && j.cancelled?.()) j.done(null, "cancelled");
		else if (j.suspect) suspects.push(j);
		else q[k++] = j;
		q.length = k;
	}
	suspects.sort((a, b) => a.owner.prio - b.owner.prio);
	const one = suspects[0], free = one && pool.find((w) => heal.fits(one, w));
	if (free) {
		suspects.shift();
		free.since = performance.now();
		one.job.id = ++jobId;
		one.w = free;
		jobs.set(jobId, one);
		free.n++;
		if (one.job.gpu && !onGpu(one.job.how)) one.job.gpu = false;
		free.w.postMessage(one.job, [one.job.bytes ?? one.job.bitmap]);
	}
	const kept = suspects.length && !pool.some((w) => w.alone) ? pool.find((w) => !w.n) ?? pool.find(heal.free) : null;
	for (const w of pool) if (w.alone || w === kept) {
		held.push([w, 2 - w.n]);
		w.n = 2;
	}
	try {
		dispatch0();
	} finally {
		for (const [w, k] of held) w.n -= k;
		for (const j of suspects) (j.job.type === "piece" ? geoQ : texQ).push(j);
	}
};
function take(q) {
	if (q === geoQ && !booting) q = decodeSoon(geoQ, texQ);
	let b = 0;
	for (let i = 1; i < q.length; i++) if (q[i].owner.prio < q[b].owner.prio) b = i;
	const j = q[b];
	q[b] = q[q.length - 1];
	q.pop();
	return j;
}
function dispatch() {
	if (!pool.length) {
		for (const j of [...geoQ.splice(0), ...texQ.splice(0)]) j.done(null, "no decode worker");
		return;
	}
	for (const w of pool) while (w.n < 2 && (geoQ.length || texQ.length)) {
		if (gov?.homehop?.rests(pool, w)) break;
		const j = take(geoQ.length ? geoQ : texQ);
		if (!w.n) w.since = performance.now();
		j.job.id = ++jobId;
		j.w = w;
		jobs.set(jobId, j);
		w.n++;
		if (j.job.gpu && !onGpu(j.job.how)) j.job.gpu = false;
		w.w.postMessage(j.job, [j.job.bytes ?? j.job.bitmap]);
	}
}
function loadPiece(src, owner, done, split = 0, known = false) {
	const gen = src.gen, cell = src.modelBase !== void 0 && src.state === LOADING && !src.piece;
	const h = read(src, owner, (bytes, err) => {
		if (!bytes) return done(null, err);
		noteSource(bytes, src);
		const job = {
			type: "piece",
			bytes,
			raw: src.raw,
			split,
			geopack: cfg.geopack
		};
		if (src.codec !== void 0) {
			job.codec = src.codec;
			job.meta = src.meta;
		}
		const cover = coverJob(src);
		if (cover) job.cover = cover;
		if (gov && !known) {
			job.layer = src.layer;
			job.grid = src.grid;
			if (src.told) job.told = true;
		}
		decode(job, owner, cell ? (r, e) => {
			if (e !== "cancelled") done(r, e);
			else if (src.read === h) src.read = null;
		} : done, cell ? () => src.gen !== gen : null);
	});
	return h;
}
let gpu = null, gpuOpen = false, gpuBusy = 0, gpuBytes = 0, gpuWait = null, gpuSeen = 0;
const gpuJobs = /* @__PURE__ */ new Map();
function openGpu() {
	if (!cfg.gpu || mode !== "auto" && mode !== "bc7") return;
	gpu = new Worker(new URL("./load-gpu.js", new URL("./load-plan.js", import.meta.url).href), { type: "module" });
	let opened;
	gpuWait = new Promise((ok) => opened = ok);
	const lose = (why) => {
		opened();
		gpuWait = null;
		gpuOpen = false;
		if (why) S.gpuError = why;
		for (const [id, j] of gpuJobs) {
			gpuJobs.delete(id);
			j.again();
		}
		gpuBusy = gpuBytes = 0;
		gpu?.terminate();
		gpu = null;
	};
	gpu.onerror = (e) => {
		e.preventDefault();
		lose("gpu worker failed");
	};
	const dog = setInterval(() => {
		if (!gpu) clearInterval(dog);
		else if (gpuBusy && cfg.gpu !== 2 && performance.now() - gpuSeen > 5e3) lose("gpu encoder stalled");
	}, 1e3);
	gpu.onmessage = ({ data }) => {
		gpuSeen = performance.now();
		if ("opened" in data) {
			gpuOpen = data.opened;
			opened();
			gpuWait = null;
			if (!gpuOpen) lose();
			else closeGpu();
			return;
		}
		if (data.gpuMs !== void 0) {
			S.gpuMs += data.gpuMs;
			closeGpu();
			return;
		}
		const j = gpuJobs.get(data.id);
		gpuJobs.delete(data.id);
		gpuBusy--;
		gpuBytes -= j.size;
		if (data.retry) {
			gpuOpen = false;
			S.gpuError = data.why;
			j.cpu(data.retry);
			return;
		}
		S.gpuTex++;
		j.done(data);
	};
	gpu.postMessage({
		open: true,
		force: cfg.gpu === 2
	});
	if (cfg.gpu !== 2) setTimeout(() => {
		if (gpuWait) {
			opened();
			gpuWait = null;
		}
	}, 1500);
}
function closeGpu() {
	if (gpu && !booting && !staged?.active && !gpuBusy && !gpuWait) {
		gpu.postMessage({ close: true });
		gpu = null;
		gpuOpen = false;
	}
}
const onGpu = (how) => (gpuOpen || gpuWait) && (booting || staged?.active) && !how.cut && how.want !== "rgba" && (cfg.gpu === 2 || gpuBytes < 256e6);
let gate = null;
function openGate() {
	if (!gate) return;
	const g = gate;
	gate = null;
	clearTimeout(g.timer);
	gov.survey();
	for (const t of g.list) {
		t.mp.waiting = false;
		if (t.refs) startTex(t);
		else {
			t.state = IDLE;
			t.wait = [];
		}
	}
	flushSoon();
}
function checkGate() {
	if (!gate) return;
	for (const c of active) if (c.state === LOADING && (!c.piece || c.models.some((m) => models[m].state === LOADING && !models[m].got))) return;
	openGate();
}
function acquire(r, prio, then) {
	if (gov?.homehop?.acquire(r, prio, then)) return;
	if (!r.refs++) gov?.note(r);
	if (gate && r.type === "tex" && r.state === IDLE && !hop?.passes(r)) {
		r.prio = prio;
		r.wait.push(then);
		r.state = LOADING;
		r.mp.waiting = true;
		gate.list.push(r);
		return;
	}
	if (r.state === IDLE) {
		r.prio = prio;
		r.wait.push(then);
		(r.type === "tex" ? startTex : startModel)(r);
		return;
	}
	if (r.earlyBy && prio < r.earlyBy.prio) r.earlyBy.prio = prio;
	if (prio < r.prio) {
		r.prio = prio;
		if (r.type !== "tex") {
			for (const t of r.tex) if (prio < texs[t].prio) texs[t].prio = prio;
		}
	}
	if (r.state === LOADING) r.wait.push(then);
	else then();
}
function settle(r, state) {
	r.state = state;
	const w = r.wait;
	r.wait = [];
	if (state === LIVE && r.type === "tex") texRetry.landed(r);
	for (const f of w) f();
	if (!r.refs) {
		r.refs = 1;
		release(r);
	}
}
/** Cells carry the hysteresis, so what no cell uses goes at once. A load still running finishes first. */
function release(r) {
	if (gov?.homehop?.release(r)) {
		if (r.parked && r.type === "tex") texRetry.gone(r);
		return;
	}
	if (--r.refs > 0 || r.state === LOADING) return;
	if (r.state === LIVE) emit({
		op: r.type === "tex" ? "untex" : "unmodel",
		id: r.id
	});
	r.state = IDLE;
	if (r.type === "tex") {
		texRetry.gone(r);
		delete r.shown;
	}
	if (r.type !== "tex") {
		for (const t of r.tex) release(texs[t]);
		r.tex = [];
	}
}
let up = promoter({
	texs,
	live: (t) => t.state === LIVE,
	reload: (t, end) => startTex(t, end),
	changed: () => flushSoon()
});
const texRetry = texRetries({
	active,
	models,
	eye: () => [ex, ez],
	gov: () => gov,
	margin: () => cfg.margin,
	plan: () => {
		if (!frozen) plan();
	},
	changed: () => flushSoon(),
	waits: () => frozen || !!gate,
	backed: () => unapplied > HOLD,
	coarse: (t) => !!(gov?.texHeld ? gov.texHeld(t) : opening?.coarse?.(t)),
	whole: (t) => !gov.moves(t) || t.had < 0 || t.raw === void 0 && t.kind !== "color",
	shared: () => shared ??= sharedTex(cfg.homehop?.layers ?? [], cells),
	wanted: (c) => !!opening?.wants?.(c) || !!gov?.landmarkKeeps?.(c, ex, ez),
	restore: texRestore,
	unqueue: (t) => gov?.texUnqueue(t),
	room: () => gov?.texRoom(),
	read(t) {
		if (unapplied > HOLD) t.prio = Math.min(t.prio, -10);
		gov?.readmit(t);
		startTex(t);
	},
	reload(t) {
		if (unapplied > HOLD) t.prio = Math.min(t.prio, -10);
		if (gov) gov.texWhole(t);
		else {
			t.mp.busy = true;
			startTex(t, () => {
				t.mp.busy = false;
				if (t.state === LIVE) up.settle(t);
				flushSoon();
			});
		}
	}
});
let shared = null;
S.texRetry = texRetry.stats;
const forgetImage = (t) => {
	const b = images.get(t);
	if (b) {
		images.delete(t);
		keptBytes -= b.byteLength;
	}
};
/** With `again`, replaces a live texture by one of another class. */
function startTex(t, again, whole) {
	if (!again) {
		gov?.admit(t);
		t.state = LOADING;
	}
	whole ||= t.shown !== void 0;
	const gen = t.gen = (t.gen ?? 0) + 1;
	let keep = kept(t);
	const dropped = () => {
		if (again) {
			if (t.gen === gen && t.state === LIVE) return false;
			if (t.gen === gen) texRetry.ended(t);
			again();
			again = () => {};
			return true;
		}
		if (t.refs) return false;
		t.state = IDLE;
		t.wait = [];
		texRetry.gone(t);
		return true;
	};
	readImage(t, (bytes, err) => {
		if (dropped()) return;
		if (gov) keep = kept(t);
		const unwanted = () => !!again && (t.gen !== gen || t.state !== LIVE);
		const done = (r, e) => {
			if (gov && r && t.cls >= 0) keep = gov.landing(t, keep);
			if (r?.only && (keep < r.cls || t.had !== r.cls - r.only)) r = {
				...r,
				stale: true
			};
			if (r && t.mp && keep < r.cls) return fit(r, keep).then((q) => land(q), (x) => {
				r.bitmap?.close();
				land(null, x);
			});
			land(r, e);
		};
		const land = (r, e) => {
			if (dropped()) {
				r?.bitmap?.close();
				return;
			}
			if (r?.stale) {
				if (keep === t.had) {
					texRetry.ended(t);
					again();
					if (!t.mp?.busy) texRetry.idle(t);
					return;
				}
				return startTex(t, again, true);
			}
			if (!r && bytes) forgetImage(t);
			if (!r && again) {
				if (t.had < 0 && t.shown >= 0 && !t.texLost) t.had = t.shown;
				texRetry.unraised(t, e);
				again();
				if (!t.mp?.busy) texRetry.idle(t);
				return;
			}
			if (!r) {
				fail(`texture ${files[t.f]}@${t.off}`, e);
				texRetry.failed(t, e);
				return settle(t, FAILED);
			}
			if (gov && t.cls < 0) {
				t.cls = r.cls;
				t.mp.to = r.cls;
			}
			if (gov) t.raw = !!r.bitmap || !r.format.startsWith("bc");
			if (t.mp) t.had = r.cls;
			else t.cls = r.cls;
			if (again) {
				if (t.texLost) {
					t.mp.short = true;
					gov?.texRetry();
				}
				texRetry.landed(t);
			}
			delete t.shown;
			S.texels += r.w * r.h;
			if (r.db) {
				if (r.db < 36) {
					S.refused++;
					t.want = "rgba";
				} else if (r.db < S.worstDb) S.worstDb = r.db;
			}
			if (gov && r.db >= 36 && !t.want) t.want = "bc7";
			const c = {
				op: "tex",
				id: t.id,
				cls: r.cls,
				kind: t.kind,
				users: t.packed ??= Int32Array.from(t.users),
				size: r.size
			};
			if (r.only) {
				c.only = r.only;
				gov.stats.partial++;
			}
			if (r.bitmap) {
				c.bitmap = r.bitmap;
				emit(c, r.bitmap);
			} else {
				c.format = r.format;
				c.buf = r.buf;
				c.offs = r.offs;
				if (r.spare) {
					c.spare = r.spare;
					emit(c, r.buf, r.spare.buf);
				} else emit(c, r.buf);
			}
			if (again) {
				again();
				if (gov && t.state === LIVE && !t.mp.busy) gov.texLanded(t);
				if (!t.mp?.busy) texRetry.idle(t);
				return;
			}
			settle(t, LIVE);
			if (t.mp) up.settle(t);
		};
		if (!bytes) return done(null, err);
		const how = {
			mode,
			mask: t.mask || 15,
			cut: t.cut,
			want: t.want,
			plain: t.cls < 0 ? plainRoom.every(Boolean) : plainRoom[keep],
			spare: true,
			...t.mp && { keep }
		};
		if (gov && again && !whole && cfg.roam.part && t.raw === false && t.had >= 0 && t.had < keep && (t.want === "bc7" || mode === "bc7" || !how.plain)) {
			how.only = keep - t.had;
			how.want = "bc7";
		}
		if (!onGpu(how)) return decode({
			type: "tex",
			bytes,
			cls: t.cls,
			kind: t.kind,
			how
		}, t, done, unwanted);
		decode({
			type: "tex",
			bytes,
			cls: t.cls,
			kind: t.kind,
			how,
			gpu: true
		}, t, async (r, e) => {
			if (!r) return done(null, e);
			if (!r.gpu) return done(r);
			if (gpuWait) await gpuWait;
			const cpu = (bitmap) => decode({
				type: "tex",
				bitmap,
				cls: r.cls,
				w: r.w,
				h: r.h,
				kind: t.kind,
				how
			}, t, done, unwanted);
			if (dropped()) {
				r.bitmap.close();
				return;
			}
			if (!gpuOpen) return cpu(r.bitmap);
			const id = ++jobId;
			if (!gpuBusy++) gpuSeen = performance.now();
			gpuBytes += r.size;
			gpuJobs.set(id, {
				done,
				cpu,
				size: r.size,
				again: () => read(t, t, (b, err) => b ? decode({
					type: "tex",
					bytes: b,
					cls: r.cls,
					kind: t.kind,
					how
				}, t, done, unwanted) : done(null, err))
			});
			gpu.postMessage({
				id,
				bitmap: r.bitmap,
				cls: r.cls,
				edge: CLASSES[r.cls],
				w: r.w,
				h: r.h,
				kind: t.kind,
				how
			}, [r.bitmap]);
		}, unwanted);
	});
}
/** Loads `t` again where the renderer holds nothing of it, coarse while it is held coarse. */
function texRestore(t) {
	const whole = () => {
		if (gov) gov.texWhole(t);
		else {
			t.mp.busy = true;
			startTex(t, () => {
				t.mp.busy = false;
				if (t.state === LIVE) up.settle(t);
				flushSoon();
			});
		}
	};
	if (unapplied > HOLD) t.prio = Math.min(t.prio, -10);
	if (!opening?.restore) return whole();
	t.mp.busy = true;
	if (!opening.restore(t, (ok) => {
		t.mp.busy = false;
		if (t.state !== LIVE) {
			texRetry.gone(t);
			return;
		}
		if (ok) {
			texRetry.landed(t);
			t.mp.short = true;
		}
		if (!t.texLost) {
			gov?.settle(t);
			flushSoon();
			return;
		}
		if (ok === false) {
			whole();
			return;
		}
		texRetry.ended(t);
	})) {
		t.mp.busy = false;
		whole();
	}
}
/** The renderer threw on a reload of `t` and kept class `cls`. */
function texThrew(t, cls) {
	if (t.state !== LIVE || !t.mp) return;
	t.had = cls;
	if (!t.mp.busy) texRetry.unraised(t, "upload failed");
	flushSoon();
}
function startModel(m) {
	m.state = LOADING;
	const got = new Array(m.levels.length);
	let left = m.levels.length;
	const finish = () => {
		m.tex = [...got.reduce((s, g) => g ? texOf(m, g.mats, s) : s, /* @__PURE__ */ new Set())];
		if (gov) {
			m.got = true;
			gov.model(m, got);
		}
		let n = m.tex.length + 1;
		const one = () => {
			if (--n) return;
			if (!m.refs) {
				for (const t of m.tex) release(texs[t]);
				m.tex = [];
				m.state = IDLE;
				m.wait = [];
				return;
			}
			const levels = [];
			got.forEach((g, i) => {
				if (g) levels.push({
					piece: g.parts[0],
					near: m.levels[i].near,
					far: m.levels[i].far
				});
			});
			if (cfg.cover && !levels.length && m.levels.length) emit({
				op: "cover-fail",
				model: m.id
			});
			emit({
				op: "model",
				id: m.id,
				matBase: m.matBase,
				levels,
				size: levels.reduce((s, l) => s + l.piece.buf.byteLength, 0),
				...cfg.cover && { tex: m.tex.slice() }
			}, ...levels.map((l) => l.piece.buf));
			settle(m, LIVE);
		};
		for (const t of m.tex) acquire(texs[t], m.prio, one);
		one();
		checkGate();
	};
	if (!left) return finish();
	m.levels.forEach((l, i) => loadPiece(l, m, (r, e) => {
		if (r) got[i] = r;
		else fail(`model ${m.id}`, e);
		if (!--left) finish();
	}, 0, !!m.real));
}
function startCell(c) {
	c.state = LOADING;
	c.t0 = performance.now();
	c.jumped = speed <= 1;
	c.batched = c.prio > URGENT;
	active.add(c);
	const gen = ++c.gen;
	const later = !!gov && !c.told && gov.fresh(c);
	c.tex = later ? [] : c.list;
	c.models = [];
	c.left = 1;
	c.piece = null;
	const one = () => {
		if (gen !== c.gen || --c.left) return;
		if (gov) {
			if (!gov.keep(c)) {
				stopCell(c);
				flushSoon();
				return;
			}
			gov.ready(c);
		}
		S.held -= c.size;
		if (!booting && !c.jumped) {
			const l = Math.min(4, Math.max(0, (performance.now() - c.t0 - (c.batched ? cfg.batch : 0)) / 1e3));
			S.latency += (l - S.latency) * (l > S.latency ? .15 : .05);
		}
		c.state = LIVE;
		S.added++;
		const parts = c.piece, k = parts.length;
		let first = 0;
		parts.forEach((piece, i) => {
			emit({
				op: "cell",
				id: c.id,
				piece,
				matBase: c.matBase,
				modelBase: c.modelBase,
				size: piece.buf.byteLength,
				more: i < k - 1,
				...c.tagged && {
					tagged: coverTags(c),
					first
				},
				...cfg.cover && i === k - 1 && {
					tex: c.tex.slice(),
					gen: coverGen(c.id)
				}
			}, piece.buf);
			first += piece.cluster.count;
		});
		c.piece = null;
		if (deferred && S.held <= HOLD) {
			deferred = false;
			plan();
		}
	};
	c.left += c.tex.length;
	for (const t of c.tex) acquire(texs[t], c.prio, one);
	if (later && (booting || c.prio < 0) && !land?.lean) for (const t of c.list) early(texs[t], c.prio);
	c.read = loadPiece(c, { get prio() {
		return c.prio - .02;
	} }, (r, e) => {
		c.read = null;
		if (gen !== c.gen) return;
		if (!r) {
			fail(`cell ${c.id}`, e);
			if (cfg.cover) emit({
				op: "cover-fail",
				id: c.id
			});
			dropDeps(c);
			c.state = FAILED;
			flushSoon();
			checkGate();
			return;
		}
		c.piece = r.parts;
		c.size = r.size;
		S.held += r.size;
		if (!c.coverSeen || c.coverSeen !== r.parts) coverDone(c, r);
		if (gov) gov.measured(c, r);
		const have = new Set(c.tex), more = [...texOf(c, r.mats, later ? new Set(c.list) : /* @__PURE__ */ new Set())].filter((t) => !have.has(t));
		c.tex = more.length ? c.tex.concat(more) : c.tex;
		c.models = [...r.models].filter((m) => m < c.nModel).map((m) => c.modelBase + m);
		if (gov) for (const m of c.models) gov.uses(c, models[m]);
		c.left += more.length + c.models.length;
		for (const t of more) acquire(texs[t], c.prio, one);
		for (const m of c.models) acquire(models[m], c.prio - .01, one);
		one();
		checkGate();
	}, booting ? 0 : cfg.split, !!gov && !!c.real);
}
function dropDeps(c) {
	gov?.gone(c);
	for (const t of c.tex) release(texs[t]);
	for (const m of c.models) release(models[m]);
	c.tex = c.models = [];
}
function stopCell(c) {
	c.gen++;
	if (c.state === LIVE) {
		emit({
			op: "uncell",
			id: c.id,
			...cfg.cover && { gen: coverGen(c.id) }
		});
		coverGone(c.id);
		S.dropped++;
		dropDeps(c);
	} else if (c.state === LOADING) {
		if (c.read) c.read.dead = true;
		heal.sweep();
		if (!pool.length && heal.waiting()) queueMicrotask(dispatch);
		if (c.piece) S.held -= c.size;
		c.piece = null;
		dropDeps(c);
	}
	c.state = IDLE;
	active.delete(c);
}
let deferred = false, guard = null;
const stopAny = stopCell;
stopCell = (c) => gov?.landmarkKeeps?.(c, ex, ez) ? false : stopAny(c);
let ex = 0, ez = 0, et = -1, vx = 0, vz = 0, speed = 0, leadNow = 0, booting = true, frozen = false;
function dist(c, x, z) {
	const dx = Math.max(Math.abs(x - c.x) - c.half, 0), dz = Math.max(Math.abs(z - c.z0) - c.half, 0);
	return Math.sqrt(dx * dx + dz * dz);
}
function track(x, z, t, jump) {
	const dt = t - et, d = Math.hypot(x - ex, z - ez);
	if (jump || et < 0 || dt < 0) vx = vz = 0;
	else if (dt > .001) {
		const k = 1 - Math.exp(-dt / .4);
		vx += ((x - ex) / dt - vx) * k;
		vz += ((z - ez) / dt - vz) * k;
	} else if (d < .01) {
		vx *= .5;
		vz *= .5;
	}
	ex = x;
	ez = z;
	et = t;
	speed = Math.hypot(vx, vz);
}
function plan() {
	const t0 = performance.now();
	leadNow = cfg.lead > 0 ? Math.min(Math.max(8, cfg.lead), Math.max(cfg.lead, S.latency * 2.5)) : 0;
	if (gov) {
		const fresh = leapt && booting && !gate;
		if (leapt) hop?.end();
		if (leapt && booting) {
			settling = true;
			if (!gate && !cfg.roam.fixed) gate = {
				list: [],
				timer: setTimeout(openGate, 8e3)
			};
		}
		if (booting && landDue) {
			landDue = false;
			land?.begin(ex, ez);
		}
		gov.plan(ex, ey, ez, vx, vz, et, {
			lead: leadNow,
			rate: S.rate,
			jump: leapt,
			dir,
			hold: holding && !booting
		});
		leapt = false;
		texRetry.moved();
		land?.planned();
		if (fresh && gate && hop) {
			hop.begin();
			if (hop.on) gov.homehop?.claimed?.();
		}
		checkGate();
		if (holdUntil) {
			clearTimeout(pumpTimer);
			pumpTimer = 0;
			pumpSoon();
		}
		S.planMs += performance.now() - t0;
		S.roam = gov.stats;
		flushSoon();
		return;
	}
	const moving = speed > 1 && cfg.lead > 0, ahead = moving ? Math.min(speed * leadNow, 300) : 0, most = moving ? Math.min(speed * (leadNow + 8), 400) : 0;
	const ux = moving ? vx / speed : 0, uz = moving ? vz / speed : 0;
	const start = [], pace = Math.max(speed, 8);
	for (let i = 0; i < cells.length; i++) {
		const c = cells[i], d = dist(c, ex, ez), edge = c.reach + cfg.margin;
		let near = d, hit = d < edge ? 0 : -1, cost = 0;
		if (moving && d < edge + most) {
			cost = Math.min(8, 2 * c.weight / S.rate);
			const far = Math.min(most, ahead + speed * cost), steps = Math.ceil(far / 16);
			for (let s = 1; s <= steps; s++) {
				const a = far * s / steps, q = dist(c, ex + ux * a, ez + uz * a);
				if (q < near) near = q;
				if (hit < 0 && q < edge) hit = a;
			}
		}
		if (hit >= 0) {
			c.prio = d < c.reach ? -20 + d / Math.max(c.reach, 1) : moving ? (hit + cfg.margin) / pace - cost : .5;
			if (c.state === IDLE) start.push(c);
			else if (c.state === LOADING) {
				for (const t of c.tex) if (c.prio < texs[t].prio) texs[t].prio = c.prio;
				for (const m of c.models) if (c.prio < models[m].prio) {
					models[m].prio = c.prio;
					for (const t of models[m].tex) if (c.prio < texs[t].prio) texs[t].prio = c.prio;
				}
			}
		} else if (c.state !== IDLE) {
			const along = (c.x - ex) * ux + (c.z0 - ez) * uz;
			const keep = cfg.margin + (moving && along < 0 ? cfg.behind : cfg.keep);
			if (near >= c.reach + keep) (guard ?? stopCell)(c);
		}
	}
	start.sort((a, b) => a.prio - b.prio);
	texRetry.moved();
	for (const c of start) {
		if (S.held > HOLD && c.prio > -10) {
			deferred = true;
			break;
		}
		startCell(c);
	}
	if (holdUntil) {
		clearTimeout(pumpTimer);
		pumpTimer = 0;
		pumpSoon();
	}
	S.planMs += performance.now() - t0;
	flushSoon();
}
/** Roaming takes its velocity from real travel only: a settle or a hop is a placement. */
function follow(m) {
	[vx, vz] = pace.at(m.x, m.z, m.t, m.jump || booting, m.hop);
	speed = Math.hypot(vx, vz);
	gov.stats.placed = pace.placed;
}
function govern(layers) {
	const B = cfg.roam;
	let ci = 0, mi = 0;
	const fitted = cfg.preset ? fitPlan(cfg.preset, B.base, texs, emit) : null;
	for (const L of layers) {
		for (const m of L.models ?? []) {
			const g = models[mi++].g = [
				0,
				0,
				0,
				0
			];
			for (const l of m.levels ?? []) if (l.len > 0) guessGeo(l, cfg.geopack).forEach((v, i) => g[i] += v);
		}
		for (const c of L.cells ?? []) if (c.len > 0) {
			const C = cells[ci++];
			C.g = guessGeo(c, cfg.geopack);
			C.grid = Math.max(48, (c.size ?? 128) / 3);
		}
	}
	if (cfg.preset) leanPlan(cfg.preset, B, texs);
	if (cfg.wallsFirst) markWalls(layers, cells);
	const hurry = (c) => {
		for (const t of c.tex) if (c.prio < texs[t].prio) texs[t].prio = c.prio;
		for (const m of c.models) if (c.prio < models[m].prio) {
			models[m].prio = c.prio;
			for (const t of models[m].tex) if (c.prio < texs[t].prio) texs[t].prio = c.prio;
		}
		if (!c.piece && !c.tex.length && c.read && c.prio < -20.05 && c.prio > -21 && !land?.lean) for (const i of c.list) early(texs[i], c.prio);
		for (const i of c.list) {
			const t = texs[i];
			if (t.earlyBy && c.prio < t.earlyBy.prio) t.earlyBy.prio = c.prio;
			if ((t.state === LOADING || t.earlyBy) && c.prio < t.prio) t.prio = c.prio;
		}
	};
	cfg.homehop = {
		wrap: afterLandings(homehop, () => land),
		layers,
		plan: () => {
			if (!frozen) plan();
		},
		emit: (c) => emit(c),
		acquire: (r, p, f) => acquire(r, p, f),
		release: (r) => release(r),
		reload: (t, f) => startTex(t, f),
		gated: () => !!gate,
		lost: (t) => {
			if (t.state === LIVE) texRetry.lost(t);
		}
	};
	const stop0 = stopCell;
	if (guard) stopCell = guard;
	gov = up = governor({
		cells,
		models,
		texs,
		active,
		hurry,
		tracks: true,
		start: startCell,
		stop: stopCell,
		changed: flushSoon,
		booting: () => booting,
		reload: (t, done) => {
			t.prio = Math.min(t.prio, 1);
			startTex(t, done);
		},
		raising: (t) => {
			if (texRetry.raising(t) && unapplied > HOLD) t.prio = Math.min(t.prio, -10);
		},
		chose: texRetry.chose,
		unraised: texRetry.ended,
		idle: texRetry.idle,
		full: (c) => {
			if (S.held > HOLD && c.prio > -10) {
				deferred = true;
				return true;
			}
			return false;
		},
		mix: (n) => emit({
			op: "mix",
			n
		}),
		lod: B.lod ? (s) => emit({
			op: "lod",
			s
		}) : null,
		lower: B.lower ? (t, cls) => emit({
			op: "lower",
			id: t.id,
			cls
		}) : null
	}, B, cfg, () => land ? land.view(opening) : opening);
	stopCell = stop0;
	if (fitted) fitted(gov);
	if (!cfg.gl) gov.stats.landing = (land = landing({
		cells,
		models,
		texs,
		active,
		stop: stopCell,
		hurry,
		changed: flushSoon,
		plan: () => {
			if (!frozen) plan();
		},
		opening: () => opening,
		openGate,
		margin: cfg.margin,
		eye: () => [ex, ez],
		layers,
		rate: () => S.rate,
		moved: () => S.fetched + S.added + S.texels + S.workerMs,
		gov,
		mode,
		read: (s, o, f) => read(s, o, f),
		decode,
		emit: (c, b) => emit(c, b),
		settle,
		reload: (t, f) => {
			t.prio = Math.min(t.prio, 1);
			startTex(t, f);
		},
		cached: (t) => images.has(t),
		booting: () => booting,
		settleAll() {
			if (settling && gov) {
				openGate();
				settling = false;
				gov.finish();
			}
		}
	})).st;
	if (cfg.cuthop) {
		hop = cuthop({
			active,
			texs,
			gov,
			land,
			acquire,
			release,
			startTex: (t) => startTex(t),
			gate: () => gate,
			opening: () => opening,
			eye: () => [ex, ez]
		});
		S.cuthop = hop.stats;
	}
}
onmessage = ({ data: m }) => {
	switch (m.op) {
		case "homehop":
			gov?.homehop?.tell(m);
			break;
		case "land":
			if (m.leave) land?.give();
			else if (m.full !== void 0) land?.full(m.full);
			else land?.arm();
			break;
		case "exitres":
			gov?.exitres?.(m.hold);
			if (gov && !frozen) plan();
			break;
		case "zoom":
			gov?.zoom(m.focal);
			if (gov && !frozen) plan();
			break;
		case "retex":
			if (gov && m.whole) gov.stats.whole++;
			if (m.lost) {
				delete texs[m.id].shown;
				if (gov) gov.lost?.(texs[m.id]);
				else if (texs[m.id].mp && texs[m.id].state === LIVE) texRetry.lost(texs[m.id]);
			} else if (m.threw) texThrew(texs[m.id], m.cls);
			else {
				if (m.cls >= 0) texs[m.id].shown = m.cls;
				gov?.again(texs[m.id]);
			}
			break;
		case "kept":
			delete texs[m.id].shown;
			gov?.kept(texs[m.id], m.cls);
			break;
		case "cuthop":
			if (!frozen && !booting) hop?.expect(m.x, m.z);
			break;
		case "model-lost":
			models2?.refused(m.id, m.gen, m.ks);
			break;
		case "cramped":
			gov?.cramp();
			if (gov && !frozen) plan();
			break;
		case "mips":
			up.raise(m);
			break;
		case "init": {
			cfg = m.cfg;
			mode = cfg.mode;
			const { table, bases } = build(m.layers);
			coverBegin(m.layers, !!cfg.cover);
			coverBegin$1(m.layers, cells, cfg);
			guard = cfg.cover ? coverGuard(cells, (c) => stopCell(c), () => [ex, ez], (c) => c.reach) : null;
			if (cfg.roam) {
				govern(m.layers);
				ey = m.y ?? 0;
				dir = m.dir ?? null;
				leapt = true;
			}
			if (gov && !cfg.gl) S.models = (models2 = modelMend({
				models,
				texs,
				active,
				gov,
				guess: (l) => guessGeo(l, cfg.geopack),
				load: (l, m, f) => {
					m.prio = Math.min(m.prio, -19);
					return loadPiece(l, m, f);
				},
				texOf,
				acquire: (r, p, f) => acquire(r, p, f),
				release: (r) => release(r),
				emit: (c, ...b) => emit(c, ...b),
				eye: () => [ex, ez],
				changed: flushSoon,
				frozen: () => frozen,
				held: () => booting || !!staged?.holding,
				owes: (m, k) => !!staged?.owesModel?.(m, k)
			})).stats;
			spawn(cfg.workers);
			openGpu();
			const geo = new Float32Array(cells.length * 4);
			cells.forEach((c, i) => geo.set([
				c.x,
				c.z0,
				c.half,
				cfg.preset && cfg.roam.base > 1 ? reachAt(c, 1, cfg.roam.base) : c.reach
			], i * 4));
			postMessage({
				init: true,
				table,
				bases,
				geo,
				counts: {
					materials: matTex.length / 4,
					models: models.length,
					textures: texs.length,
					cells: cells.length
				}
			}, [table.buffer, geo.buffer]);
			track(m.x, m.z, m.t, true);
			if (gov) pace.at(m.x, m.z, m.t, true);
			plan();
			break;
		}
		case "eye":
			if (!frozen) {
				landDue = booting;
				track(m.x, m.z, m.t, m.jump);
				if (gov) {
					follow(m);
					ey = m.y ?? ey;
					dir = m.dir ?? dir;
					holding = !!m.hold;
					if (m.over) gov.overhead(m.over);
					if (m.arena) gov.arena?.(m.arena);
					if (m.jump) leapt = true;
				}
				plan();
			}
			ack = m.seq;
			flushSoon();
			break;
		case "boot":
			booting = m.on;
			if (!m.on) hop?.end();
			if (!m.on && m.left && gov) {
				openGate();
				settling = false;
				gov.finish();
			}
			if (!m.on) {
				landDue = false;
				if (land?.on && settling && gov) {
					openGate();
					settling = false;
					gov.finish();
				}
				land?.end();
			}
			if (!m.on && cfg.freeze) frozen = true;
			if (!m.on) models2?.planned(true);
			if (!m.on) S.rate = Math.min(S.rate, 6e6);
			closeGpu();
			pumpSoon();
			break;
		case "freeze":
			frozen = m.on;
			models2?.frozen(frozen);
			if (!m.on) {
				vx = vz = speed = 0;
				et = -1;
			}
			break;
		case "cover":
			coverTold(m);
			if (guard) flushSoon();
			break;
		case "took":
			unapplied -= m.bytes;
			if (reads.length) pumpSoon();
	}
};
let models2 = null;
const piece0 = loadPiece, emit0 = emit, model0 = startModel, plan0 = plan, release0 = release, acquire0 = acquire;
loadPiece = (src, owner, done, split, known) => piece0(src, owner, models2 && src.modelBase === void 0 ? (r, e) => {
	models2.read(src, r, e, owner);
	done(r, e);
} : done, split, known);
emit = (c, ...b) => {
	models2?.sent(c);
	emit0(c, ...b);
};
startModel = (m) => {
	models2?.begins(m);
	model0(m);
};
release = (m) => {
	release0(m);
	if (models2 && m.levels && !m.refs) {
		if (!m.parked) models2.begins(m);
		models2.left(m);
	}
};
acquire = (r, p, f) => {
	acquire0(r, p, f);
	if (models2 && r.levels) models2.back(r);
};
plan = () => {
	plan0();
	models2?.planned();
};
const unstaged = onmessage;
onmessage = (e) => {
	const m = e.data;
	if (m.op === "init" && m.cfg.opening) {
		const K = hookPlan(bootPlan, m.cfg.opening, {
			read,
			release,
			acquire,
			startTex,
			startModel,
			startCell,
			stopCell,
			loadPiece,
			emit,
			flush,
			plan,
			checkGate
		}, {
			cells,
			models,
			texs,
			files,
			S,
			active,
			mode: m.cfg.mode,
			kept,
			moves: (t) => !!m.cfg.opening.moves && !!t.mp,
			up: () => up,
			matTex: () => matTex,
			file,
			decode,
			texOf,
			settle,
			fail,
			changed: flushSoon,
			eye: () => [ex, ez],
			ended: () => closeGpu(),
			get land() {
				return land;
			},
			cached: (t) => typeof images !== "undefined" && images.has(t),
			backed: () => unapplied > HOLD
		});
		({read, release, startTex, startModel, startCell, stopCell, loadPiece, emit, flush, plan} = K.W);
		const inner = read;
		read = K.W.read = (src, owner, done) => inner(src, owner, (b, e) => {
			noteSource(b, src);
			done(b, e);
		});
		plan = () => {
			staged = K.begin(m.layers);
			plan = K.W.plan;
			if (typeof opening !== "undefined") opening = staged;
			plan();
		};
		onmessage = (x) => {
			if (K.message(x.data)) ack = x.data.seq;
			else unstaged(x);
		};
	}
	unstaged(e);
};

;__bcr[0]=1;
