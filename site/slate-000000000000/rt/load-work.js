/* boot bundle */
// ship-read.js
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const rotl = (x, r) => x << r | x >>> 32 - r;
const mix = (h) => {
	h = Math.imul(h ^ h >>> 16 | 0, 0x85ebca6b);
	h = Math.imul(h ^ h >>> 13 | 0, 0xc2b2ae35);
	return h ^ h >>> 16 | 0;
};
/** src/core/pack-slots.ts `checksum`. */
const PIECE = 16384, piece$1 = new Int32Array(PIECE), pieceBytes = new Uint8Array(piece$1.buffer);
function checksum(u) {
	const len = u.byteLength, n = len >>> 2, whole = n & -4, off = u.byteOffset & 3, step = off ? PIECE : whole || 4;
	const w = off ? piece$1 : new Int32Array(u.buffer, u.byteOffset, n);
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
const GAP = 131072, MOST$4 = 16 << 20, KEEP = 48 << 20, WAIT = 8, STREAMS = 8;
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
const inflate$1 = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
const plain = async (u, codec, size) => {
	if (!codec) return u;
	if (codec !== "d" && codec !== "z") throw fault(`unknown codec ${codec}`);
	let b;
	try {
		b = await inflate$1(u);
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
function gate(stats) {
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
function store(urls, get, stats, wait = 0, slot = gate(stats)) {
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
			if (g && g.u === u && at - g.hi <= GAP && at + n - g.lo <= MOST$4) {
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
const CELL$2 = 7, ROW$1 = 4, SUMLEN = 10;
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
		const o = i * CELL$2;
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
			const m = a + b >> 1, o = m * CELL$2;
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
			for (let i = find(k, lo), e = first[k + 1]; i < e && C[i * CELL$2] < hi; i++) out.push(cell(i));
			return out;
		},
		/** [address, offset] of one plain cell holding all of [off, off + len), or null. */
		place(f, off, len) {
			const k = at.get(f);
			if (k === void 0 || !(len > 0)) return null;
			const i = find(k, off), o = i * CELL$2;
			if (i >= first[k + 1] || codecs[C[o + 5]] || off < C[o] || off + len > C[o] + C[o + 4]) return null;
			return [C[o + 6], C[o + 2] + off - C[o]];
		},
		/** Calls `file` and `lib` for every plain cell and library range, keeping no copy of them. */
		plain(file, lib) {
			for (let o = 0; o < C.length; o += CELL$2) if (!codecs[C[o + 5]]) file(C[o + 6], C[o + 2], C[o + 3]);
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
			const A = (j) => j < total ? C[j * CELL$2 + 2] : L[(j - total) * ROW$1 + 3], N = (j) => j < total ? C[j * CELL$2 + 3] : L[(j - total) * ROW$1 + 1];
			for (let k = 0; k < names.length; k++) for (let i = first[k]; i < first[k + 1]; i++) if (!codecs[C[i * CELL$2 + 5]]) {
				owner[i] = k;
				by[C[i * CELL$2 + 6]].push(i);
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
							C[j * CELL$2]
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
	const { root, urls, addrs, outside } = T, V = view(T.flat), slot = gate(stats), read = store(urls, get, stats, WAIT, slot);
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
					if (held <= KEEP) break;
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
		if (to - from <= MOST$4 || list.length < 2) {
			const b = await slot(() => checked(get, url, from, to, list, stats));
			if (lo === from && hi === to && b.byteLength === b.buffer.byteLength) return b.buffer;
			const out = b.buffer.slice(b.byteOffset + lo - from, b.byteOffset + hi - from);
			free(b);
			return out;
		}
		const runs = [];
		let g = null;
		for (const x of list) if (g && (x[0] < g.hi || x[0] + x[1] - g.lo <= MOST$4)) {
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
function listen(takes = () => false, G = globalThis) {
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
const AWAY = "https://uiuc-assets.chokshi.org/";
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
	return AWAY;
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
listen(takes);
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
/** Families 16-255 belong to ultra plugins; a material may name its family by number. */
/** Texture array classes: square edge in texels. */
const CLASSES = [
	256,
	512,
	1024,
	2048
];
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
function octEncode(x, y, z) {
	const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
	let u = x / s, v = y / s;
	if (z < 0) {
		const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1), b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1);
		u = a;
		v = b;
	}
	return (Math.round(u * 32767) & 65535 | (Math.round(v * 32767) & 65535) << 16) >>> 0;
}
/** Tight box of one cluster. out: [cx, cy, cz, r, ext] with ext = half extents as 3 x unorm8 of r. */
function bounds(vf, si, first, n, base, out) {
	let x0 = 1e400, y0 = 1e400, z0 = 1e400, x1 = -1e400, y1 = -1e400, z1 = -1e400;
	for (let i = first, e = first + n; i < e; i++) {
		const v = (base + si[i]) * 8, x = vf[v], y = vf[v + 1], z = vf[v + 2];
		if (x < x0) x0 = x;
		if (x > x1) x1 = x;
		if (y < y0) y0 = y;
		if (y > y1) y1 = y;
		if (z < z0) z0 = z;
		if (z > z1) z1 = z;
	}
	const cx = Math.fround((x0 + x1) / 2), cy = Math.fround((y0 + y1) / 2), cz = Math.fround((z0 + z1) / 2);
	const eps = .005 + Math.max(Math.abs(cx), Math.abs(cy), Math.abs(cz)) * 2e-6;
	const ex = Math.max(x1 - cx, cx - x0) + eps, ey = Math.max(y1 - cy, cy - y0) + eps, ez = Math.max(z1 - cz, cz - z0) + eps;
	const r = Math.fround(Math.sqrt(ex * ex + ey * ey + ez * ez) * 1.0001), k = 255 / r;
	out[0] = cx;
	out[1] = cy;
	out[2] = cz;
	out[3] = r;
	out[4] = Math.min(255, Math.ceil(ex * k)) | Math.min(255, Math.ceil(ey * k)) << 8 | Math.min(255, Math.ceil(ez * k)) << 16;
	return out;
}
// big-cells-kept.js
let split$2 = null, splitOf$1 = null, splitN = 0;
/** Forgets the split piece. */
function keptNone() {
	split$2 = splitOf$1 = null;
	splitN = 0;
}
/** Whether `out` is the split piece of `src` that kept its indices. */
const keptBy = (src, out) => out === split$2 && splitOf$1 === src;
/** How many leading indices of `out` are those of `src`. */
function keptCount(src, out) {
	if (out === src) return src.index.count;
	if (keptBy(src, out)) return Math.min(splitN, src.index.count);
	const n = Math.min(src.index.count, out.index.count);
	const a = new Uint32Array(src.buf, src.index.off, n), b = new Uint32Array(out.buf, out.index.off, n);
	let i = 0;
	while (i < n && a[i] === b[i]) i++;
	return i;
}
/** Whether the first `n` indices from `f` are the same in both. */
function sameIndices(a, b, f, n) {
	if (f + n > a.length || f + n > b.length) return false;
	for (let i = f; i < f + n; i++) if (a[i] !== b[i]) return false;
	return true;
}
// big-cells-records.js
/** first, count, base, top, cx, cy, cz, r, packed extents, 1 when one material. */
const W$1 = 10;
/** Extents of each material run, in the order of `runs`. */
function runExtents(p, R) {
	const nc = p.cluster.count, out = new Float32Array((R.length - nc - 2 >> 1) * 8), u = new Uint32Array(out.buffer);
	const si = new Uint32Array(p.buf, p.index.off, p.index.count), su = new Uint32Array(p.buf, p.cluster.off, nc * 12), vf = new Float32Array(p.buf, p.vert.off, p.vert.count * 8);
	let k = 0;
	for (let c = 0; c < nc; c++) {
		const a = R[c + 1], z = R[c + 2], o = c * 12, stop = su[o + 4] + su[o + 5] - su[o + 5] % 3, base = su[o + 6];
		for (let r = a; r < z; r += 2) {
			const e = r + 2 < z ? R[r + 3] : stop;
			let x0 = 1e400, y0 = 1e400, z0 = 1e400, x1 = -1e400, y1 = -1e400, z1 = -1e400, top = 0;
			for (let i = R[r + 1]; i < e; i++) {
				if (si[i] > top) top = si[i];
				const v = (base + si[i]) * 8, x = vf[v], y = vf[v + 1], w = vf[v + 2];
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (y < y0) y0 = y;
				if (y > y1) y1 = y;
				if (w < z0) z0 = w;
				if (w > z1) z1 = w;
			}
			out[k++] = x0;
			out[k++] = y0;
			out[k++] = z0;
			out[k++] = x1;
			out[k++] = y1;
			out[k++] = z1;
			u[k++] = top;
		}
	}
	return out;
}
/** For the decode worker: gives each decoded piece its cluster measures and adds them to the transfer list. */
function measureAhead(parts, move) {
	for (const p of parts) {
		const nc = p.cluster.count, nv = p.vert.count;
		if (!nc || !p.index.count) continue;
		try {
			const si = new Uint32Array(p.buf, p.index.off, p.index.count), su = new Uint32Array(p.buf, p.cluster.off, nc * 12);
			const sv = new Uint32Array(p.buf, p.vert.off, nv * 8), vf = new Float32Array(p.buf, p.vert.off, nv * 8);
			const u = new Uint32Array(nc * W$1), f = new Float32Array(u.buffer), bb = /* @__PURE__ */ new Float64Array(6);
			let ok = true;
			for (let c = 0; c < nc && ok; c++) {
				const o = c * 12, t = c * W$1, a = su[o + 4], n = su[o + 5] - su[o + 5] % 3, b = su[o + 6];
				u[t] = a;
				u[t + 1] = n;
				u[t + 2] = b;
				if (!n) continue;
				let top = 0;
				for (let i = a; i < a + n; i++) if (si[i] > top) top = si[i];
				if (a + n > si.length || b + top >= nv) {
					ok = false;
					break;
				}
				const m = sv[(b + si[a]) * 8 + 7] & 65535;
				let one = 1;
				for (let i = a + 3; i < a + n; i += 3) if ((sv[(b + si[i]) * 8 + 7] & 65535) !== m) {
					one = 0;
					break;
				}
				bounds(vf, si, a, n, b, bb);
				u[t + 3] = top;
				f[t + 4] = bb[0];
				f[t + 5] = bb[1];
				f[t + 6] = bb[2];
				f[t + 7] = bb[3];
				u[t + 8] = bb[4];
				u[t + 9] = one;
			}
			if (!ok) continue;
			p.ahead = u;
			p.aheadPacked = !!p.geopack;
			move.push(u.buffer);
			if (p.runs) {
				p.aheadRuns = runExtents(p, p.runs);
				move.push(p.aheadRuns.buffer);
			}
		} catch {}
	}
}
/** Where the extents of the runs of a split piece are kept until the next piece is split. */
let now$1 = /* @__PURE__ */ new Float32Array(4096), next$1 = /* @__PURE__ */ new Float32Array(4096), nowU = new Uint32Array(now$1.buffer), nextU = new Uint32Array(next$1.buffer), split$1 = null, splitOf = null;
/** `out` is the split piece with runs `R`, or null when its extents were not kept. */
function splitDone(p, out, R) {
	splitOf = out ? p === split$1 ? splitOf : p : null;
	split$1 = out;
	if (!out) return;
	const f = now$1, u = nowU;
	now$1 = next$1;
	nowU = nextU;
	next$1 = f;
	nextU = u;
}
const NEW = 0x40000000, PAL = 0x80000000, BOTH = 0xc0000000;
const FLOAT = [
	true,
	true,
	true,
	false,
	true,
	true,
	false,
	false
];
const width = (x) => 32 - Math.clz32(x);
const low = (x) => x ? 31 - Math.clz32(x & -x) : 0;
const words = (bits) => bits + 31 >> 5;
const N = 1024;
const col = new Uint32Array(N), colf = new Float32Array(col.buffer), alt = new Uint32Array(N);
const codes = new Uint32Array(8 * N), pick2 = new Uint16Array(N);
const keys = /* @__PURE__ */ new Uint32Array(2048), slot = /* @__PURE__ */ new Uint32Array(2048);
const desc = /* @__PURE__ */ new Uint32Array(8), bases = /* @__PURE__ */ new Uint32Array(8);
const pal$1 = new Uint32Array(8 * N), pal2 = new Uint32Array(N), palN = /* @__PURE__ */ new Int32Array(8), palW = /* @__PURE__ */ new Int32Array(8), palHead = /* @__PURE__ */ new Uint32Array(8);
const fu = /* @__PURE__ */ new Float32Array(1), uu = new Uint32Array(fu.buffer);
let gen$1 = 0, bits = 0;
const POW = Float64Array.from({ length: 256 }, (_, i) => 2 ** (i - 128));
/** Distinct values of `a` into `T` from `t`, their indices into `c`. Returns the count, or 0 past `most`. */
function distinct(a, n, most, T, t, c, o) {
	if (most < 2) return 0;
	if ((gen$1 += 1024) > 0xfffff000) {
		slot.fill(0);
		gen$1 = 1024;
	}
	const g = gen$1;
	let k = 0, last = (a[0] ^ 1) >>> 0, at = 0;
	for (let i = 0; i < n; i++) {
		const v = a[i];
		if (v !== last) {
			let h = Math.imul(v, 0x9e3779b1) >>> 21;
			for (;;) {
				const e = slot[h];
				if (e < g) {
					if (k === most) return 0;
					keys[h] = v;
					slot[h] = g + k;
					T[t + k] = v;
					at = k++;
					break;
				}
				if (keys[h] === v) {
					at = e - g;
					break;
				}
				h = h + 1 & 2047;
			}
			last = v;
		}
		c[o + i] = at;
	}
	return k;
}
/** Most palette entries of `each` bits that can beat `cost` bits. */
const afford = (cost, each, n) => Math.min(n - 1, 511, Math.floor((cost - 2 * n) / each));
function put$1(out, o, b, v, w) {
	const j = o + (b >>> 5), s = b & 31;
	out[j] |= v << s;
	if (s + w > 32) out[j + 1] |= v >>> 32 - s;
}
const NONE$1 = 999;
let gLo = 0, gHi = 0;
/** Exponent of the coarsest binary grid that holds the column exactly; `gLo` and `gHi` bound the column on it. */
function gridOf(n, U, o) {
	let e = NONE$1, lo = colf[0], hi = lo;
	for (let i = 0; i < n; i++) {
		const v = U[o + i], m = v & 0x7fffffff;
		if (m === 0) {
			if (v !== 0) return NONE$1;
		} else {
			const x = m >>> 23;
			if (x === 0 || x === 255) return NONE$1;
			const l = m | 8388608, g = x - 119 - Math.clz32(l & -l);
			if (g < e) e = g;
		}
		uu[0] = v;
		const f = fu[0];
		if (f < lo) lo = f;
		else if (f > hi) hi = f;
	}
	if (e < -60 || e > 60) return NONE$1;
	const inv = POW[128 - e];
	gLo = lo * inv;
	gHi = hi * inv;
	if (gLo < -8388608 || gHi > 8388607) return NONE$1;
	return e;
}
function set(f, w, d, base, pn = 0, pw = 32, head = 0) {
	desc[f] = bits | w << 8 | d;
	bases[f] = base;
	palN[f] = pn;
	palW[f] = pw;
	palHead[f] = head;
	bits += w;
}
/** Tries a palette of whole words. */
function whole$2(f, n, cost) {
	const k = distinct(col, n, afford(cost, 32, n), pal$1, f * N, codes, f * N);
	if (!k || width(k - 1) * n + 32 * k >= cost) return false;
	set(f, width(k - 1), PAL, 0, k);
	return true;
}
function floatField(f, n, w) {
	const c = f * N, all = distinct(col, n, afford(w * n, 1, n), pal$1, c, codes, c);
	const e = all ? gridOf(all, pal$1, c) : gridOf(n, col, 0);
	if (e === NONE$1) {
		if (!all || all > afford(w * n, 32, n) || width(all - 1) * n + 32 * all >= w * n) return false;
		set(f, width(all - 1), PAL, 0, all);
		return true;
	}
	const a = gLo, gw = width(gHi - a), g = (a & 0xffffff | e + 127 << 24) >>> 0, inv = POW[128 - e];
	const cost = Math.min(gw, w) * n;
	const k = all && all <= afford(cost - 32, gw, n) ? all : 0;
	if (k && width(k - 1) * n + 32 * (1 + words(k * gw)) < cost) {
		for (let i = 0; i < k; i++) {
			uu[0] = pal$1[c + i];
			pal$1[c + i] = fu[0] * inv - a;
		}
		set(f, width(k - 1), BOTH, gw << 16, k, gw, g);
		return true;
	}
	if (gw >= w) return false;
	if (all) {
		for (let i = 0; i < all; i++) {
			uu[0] = pal$1[c + i];
			pal$1[c + i] = fu[0] * inv - a;
		}
		for (let i = c; i < c + n; i++) codes[i] = pal$1[codes[i] + c];
	} else for (let i = 0; i < n; i++) codes[c + i] = colf[i] * inv - a;
	set(f, gw, NEW, g);
	return true;
}
function halves$1(n, w) {
	const f = 3, c = f * N, flip = 0x80008000;
	let o = 0;
	for (let i = 0; i < n; i++) o |= col[i];
	const s = low((o | o >>> 16) & 65535);
	let x0 = 65536, x1 = 0, y0 = 65536, y1 = 0;
	for (let i = 0; i < n; i++) {
		const v = col[i] ^ flip, x = (v & 65535) >>> s, y = v >>> 16 + s;
		if (x < x0) x0 = x;
		if (x > x1) x1 = x;
		if (y < y0) y0 = y;
		if (y > y1) y1 = y;
	}
	const wx = width(x1 - x0), lw = wx + width(y1 - y0);
	if (whole$2(f, n, Math.min(w, lw) * n)) return true;
	if (lw >= w) return false;
	for (let i = 0; i < n; i++) {
		const v = col[i] ^ flip;
		codes[c + i] = ((v & 65535) >>> s) - x0 | (v >>> 16 + s) - y0 << wx;
	}
	set(f, lw, NEW | wx << 14 | s << 19, (x0 << s | y0 << 16 + s) ^ flip);
	return true;
}
function colours(n, w) {
	const f = 6, c = f * N;
	let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0, a0 = 255, a1 = 0;
	for (let i = 0; i < n; i++) {
		const v = col[i], r = v & 255, g = v >>> 8 & 255, b = v >>> 16 & 255, a = v >>> 24;
		if (r < r0) r0 = r;
		if (r > r1) r1 = r;
		if (g < g0) g0 = g;
		if (g > g1) g1 = g;
		if (b < b0) b0 = b;
		if (b > b1) b1 = b;
		if (a < a0) a0 = a;
		if (a > a1) a1 = a;
		alt[i] = v & 0xffffff;
	}
	const wr = width(r1 - r0), wg = width(g1 - g0), wb = width(b1 - b0), wa = width(a1 - a0), lw = wr + wg + wb + wa;
	let cost = Math.min(w, lw) * n, k = distinct(col, n, afford(cost, 32, n), pal$1, c, codes, c);
	if (k && width(k - 1) * n + 32 * k < cost) cost = width(k - 1) * n + 32 * k;
	else k = 0;
	if (wa && wr + wg + wb) {
		const k2 = distinct(alt, n, afford(cost - wa * n, 24, n), pal2, 0, pick2, 0), iw = width(k2 - 1);
		if (k2 && (iw + wa) * n + 32 * words(k2 * 24) < cost) {
			for (let i = 0; i < k2; i++) pal$1[c + i] = pal2[i];
			for (let i = 0; i < n; i++) codes[c + i] = pick2[i] | (col[i] >>> 24) - a0 << iw;
			set(f, iw + wa, BOTH | wa << 14, a0 << 24, k2, 24);
			return true;
		}
	}
	if (k) {
		set(f, width(k - 1), PAL, 0, k);
		return true;
	}
	if (lw >= w) return false;
	const sb = wr + wg, sa = sb + wb;
	for (let i = 0; i < n; i++) {
		const v = col[i];
		codes[c + i] = (v & 255) - r0 | (v >>> 8 & 255) - g0 << wr | (v >>> 16 & 255) - b0 << sb | (v >>> 24) - a0 << sa;
	}
	set(f, lw, NEW | wr << 14 | wg << 18 | wb << 22 | wa << 26, r0 | g0 << 8 | b0 << 16 | a0 << 24);
	return true;
}
/** Most words a block of `n` vertices can take. */
const room = (n) => 16 + n * 8 + 16;
function field(src, first, n, f) {
	const v0 = src[first * 8 + f];
	let lo = v0, hi = v0, diff = 0;
	col[0] = v0;
	for (let i = 1, p = first * 8 + 8 + f; i < n; i++, p += 8) {
		const v = col[i] = src[p];
		if (v < lo) lo = v;
		else if (v > hi) hi = v;
		diff |= v ^ v0;
	}
	if (diff === 0) {
		set(f, 0, 0, v0);
		return;
	}
	let sh = low(diff), w = width(hi - lo >>> sh), base = lo;
	if (w === 32) {
		base = 0;
		sh = 0;
	}
	if (FLOAT[f] ? floatField(f, n, w) : f === 6 ? colours(n, w) : f === 3 ? halves$1(n, w) : whole$2(f, n, w * n)) return;
	for (let i = 0, c = f * N; i < n; i++) codes[c + i] = col[i] - base >>> sh;
	set(f, w, sh << 16, base);
}
function emit(out, o, off, w, c, n) {
	for (let i = 0, b = off; i < n; i++, b += bits) {
		const v = codes[c + i], j = o + (b >>> 5), s = b & 31;
		out[j] |= v << s;
		if (s + w > 32) out[j + 1] |= v >>> 32 - s;
	}
}
/** Packs vertices [first, first + n) of `src` at word `at` of `out`, which must be zero there. Returns words used. */
function packBlock(src, first, n, out, at) {
	bits = 0;
	for (let f = 0; f < 8; f++) field(src, first, n, f);
	const o = at + 16;
	let end = o + words(bits * n);
	for (let f = 0; f < 8; f++) {
		const D = desc[f], off = D & 255, w = D >>> 8 & 63, c = f * N, k = palN[f];
		out[at + f] = D;
		out[at + 8 + f] = k ? bases[f] | end - at : bases[f];
		if (w) emit(out, o, off, w, c, n);
		if (!k) continue;
		if (FLOAT[f] && D & 0x40000000) out[end++] = palHead[f];
		const pw = palW[f];
		if (pw === 32) for (let i = 0; i < k; i++) out[end + i] = pal$1[c + i];
		else for (let i = 0; i < k; i++) put$1(out, end, i * pw, pal$1[c + i], pw);
		end += words(k * pw);
	}
	out[at] |= bits << 21;
	return end - at;
}
const seen$2 = /* @__PURE__ */ new Int16Array(2048), mark = /* @__PURE__ */ new Uint32Array(2048);
let turn = 0;
/** Vertices left by the last `weld`, and where each source vertex went. */
const welded = new Uint32Array(N * 8), weldMap = new Uint16Array(N);
/** Gathers the distinct vertices among [first, first + n) of `src` in order of first use. Returns how many. */
function weld(src, first, n) {
	if (++turn === 0xffffffff) {
		mark.fill(0);
		turn = 1;
	}
	const g = turn;
	let k = 0;
	for (let i = 0, s = first * 8; i < n; i++, s += 8) {
		const x = src[s], y = src[s + 1], z = src[s + 2];
		let h = Math.imul(Math.imul(x ^ Math.imul(y, 0x85ebca6b), 0x9e3779b1) ^ z ^ src[s + 3], 0x9e3779b1) >>> 21;
		for (;;) {
			if (mark[h] !== g) {
				mark[h] = g;
				seen$2[h] = i;
				if (k !== i) for (let j = 0; j < 8; j++) welded[k * 8 + j] = src[s + j];
				weldMap[i] = k++;
				break;
			}
			const o = (first + seen$2[h]) * 8;
			if (src[o] === x && src[o + 1] === y && src[o + 2] === z) {
				let j = 3;
				while (j < 8 && src[o + j] === src[s + j]) j++;
				if (j === 8) {
					if (k === i) welded.set(src.subarray(first * 8, s));
					weldMap[i] = weldMap[seen$2[h]];
					break;
				}
			}
			h = h + 1 & 2047;
		}
	}
	return k;
}
let counted = 0;
/**
* Words the earlier packing would have taken beyond `used` for this block, scaled up from the blocks measured.
* That packing knew plain offsets, and palettes of whole words for fields 3, 6 and 7.
*/
function saved(src, first, n, used) {
	if (counted++ % 8) return 0;
	let b = 0, p = 0;
	for (let f = 0; f < 8; f++) {
		const v0 = src[first * 8 + f];
		let lo = v0, hi = v0, diff = 0;
		for (let i = 0, s = first * 8 + f; i < n; i++, s += 8) {
			const v = col[i] = src[s];
			if (v < lo) lo = v;
			else if (v > hi) hi = v;
			diff |= v ^ v0;
		}
		let w = width(hi - lo >>> low(diff));
		if (w && (f === 3 || f > 5)) {
			const k = distinct(col, n, Math.min(255, Math.floor(w * n / 32)), pal$1, 0, codes, 0);
			if (k && width(k - 1) * n + 32 * k < w * n) {
				w = width(k - 1);
				p += k;
			}
		}
		b += w;
	}
	return (16 + words(b * n) + p - used) * 8;
}
// big-cells-relay.js
const WIDE$1 = 0x80000000, WELDED$1 = 0x80000000, R5$1 = 5, H = 4;
/** [records, blocks, 0, 0], [first, count, base, top, own] per record, start of each block's welds, welds in pairs. */
function aheadOf(R, dir, maps) {
	const nr = R.length / R5$1, nd = dir.length / 3;
	let nw = 0;
	for (let k = 0; k < nd; k++) if (dir[k * 3 + 1] >= WELDED$1) nw += dir[k * 3 + 1] & 0x7fffffff;
	const at = H + R.length, out = new Uint32Array(at + nd + (nw + 1 >> 1)), w = new Uint16Array(out.buffer, (at + nd) * 4, nw);
	out[0] = nr;
	out[1] = nd;
	for (let i = 0; i < R.length; i++) out[H + i] = R[i];
	let o = 0;
	for (let k = 0; k < nd; k++) {
		out[at + k] = o;
		if (dir[k * 3 + 1] < WELDED$1) continue;
		const n = dir[k * 3 + 1] & 0x7fffffff;
		w.set(maps.get(dir[k * 3]).subarray(0, n), o);
		o += n;
	}
	return out;
}
/** What `pre` kept, or null. */
function aheadRead(pre) {
	const a = pre?.ahead;
	if (!a?.length || a[1] * 3 !== pre.dir.length) return null;
	const nr = a[0], nd = a[1], at = H + nr * R5$1;
	const R = a.subarray(H, at), starts = a.subarray(at, at + nd), w = new Uint16Array(a.buffer, a.byteOffset + (at + nd) * 4);
	const byBase = /* @__PURE__ */ new Map();
	for (let k = 0; k < nd; k++) byBase.set(pre.dir[k * 3], k);
	return {
		R,
		nr,
		byBase,
		bytes: new Uint8Array(pre.idx.buffer, pre.idx.byteOffset, pre.idx.byteLength),
		welds: (k) => w.subarray(starts[k], starts[k] + (pre.dir[k * 3 + 1] & 0x7fffffff))
	};
}
/**
* Records of a split piece, as layout() lists them. Records that stayed whole are copied. `was` gets, per record,
* the kept record it copies, or -1. `kept` leading indices are unchanged, and `old` holds the indices before the split.
*/
function relayRecords(I, C, nv, A, was, kept = 0, old = null) {
	const R = [];
	let k = 0;
	for (let c = 0; c < C.length; c += 12) {
		const f = C[c + 4], n = C[c + 5] - C[c + 5] % 3, b = C[c + 6];
		if (!n) continue;
		let hit = -1;
		if (n <= 384) for (let j = k, e = Math.min(A.nr, k + 8); j < e; j++) {
			const q = j * R5$1;
			if (A.R[q] === f && A.R[q + 1] === n && A.R[q + 2] === b && !A.R[q + 4] && (f + n <= kept || old && sameIndices(old, I, f, n))) {
				hit = j;
				k = j + 1;
				break;
			}
		}
		if (hit >= 0) {
			R.push(f, n, b, A.R[hit * R5$1 + 3], 0);
			was.push(hit);
			continue;
		}
		let m = 0;
		for (let i = f; i < f + n; i++) if (I[i] > m) m = I[i];
		if (n > 384 || m > 1023) for (let j = 0; j < n; j += 384) {
			R.push(f + j, Math.min(384, n - j), b, 0, 1);
			was.push(-1);
		}
		else {
			R.push(f, n, b, m, b + m >= nv ? 1 : 0);
			was.push(-1);
		}
	}
	return R;
}
/** Copies the indices of kept record `j` to byte `o` of `i8`. Returns the next byte. */
function relayCopy(A, pre, j, n, rec, q, i8, o) {
	const e = pre.rec[j * 2], s = (e & 0x7fffffff) >>> 0;
	if (e & WIDE$1) {
		o = o + 1 & -2;
		rec[q] = (o | WIDE$1) >>> 0;
		if (n > 64) i8.set(A.bytes.subarray(s, s + n * 2), o);
		else for (let i = 0, z = n * 2; i < z; i++) i8[o + i] = A.bytes[s + i];
		return o + n * 2;
	}
	rec[q] = o;
	if (n > 128) i8.set(A.bytes.subarray(s, s + n), o);
	else for (let i = 0; i < n; i++) i8[o + i] = A.bytes[s + i];
	return o + n;
}
// big-cells-plan.js
const R = {
	A: null,
	was: [],
	records: null
};
/** Wraps layout(p, pre, reuse) so that it takes the piece split from as a fourth argument. */
function aheadLayout(layout, records) {
	let from = null;
	const run = (p, pre, reuse = false, src0 = from, ...rest) => {
		const A = aheadRead(pre), was = [];
		if (!A) return layout(p, pre, reuse, ...rest);
		const outer = { ...R };
		Object.assign(R, {
			A,
			was,
			records: (I, C, nv) => relayRecords(I, C, nv, A, was, src0 ? keptCount(src0, p) : 0, src0 ? new Uint32Array(src0.buf, src0.index.off, src0.index.count) : null)
		});
		try {
			return layout(p, pre, reuse, ...rest);
		} finally {
			Object.assign(R, outer);
		}
	};
	const listed = (I, C, nv, ...rest) => (R.records ?? records)(I, C, nv, ...rest);
	return {
		run,
		listed,
		now: R,
		from(src) {
			const was = from;
			from = src;
			return was;
		}
	};
}
/** Where each block of `A` is listed. */
function relayedAt(A) {
	return {
		set() {},
		get: (b) => A.byBase.has(b) ? A.byBase.get(b) * 3 : void 0
	};
}
// geopack-codec.js
/** Words `prepack` lays out in, copied out before the next piece. */
let pool = null, pooled = 0;
/** A growing, zeroed run of words. */
var Words = class {
	constructor(n, from, reuse) {
		if (reuse) {
			if (!pool || pool.length < n) pool = new Uint32Array(Math.max(n, 65536));
			else pool.fill(0, 0, pooled);
			pooled = 0;
		}
		this.a = reuse ? pool : from ?? new Uint32Array(n);
		this.n = from?.length ?? 0;
		this.full = !!from;
		this.reuse = reuse;
		this.saved = 0;
	}
	/** Packs a block and notes what that saves. `was` holds its `m` vertices before welding. */
	add(src, first, n, was = src, w0 = first, m = n) {
		const at = this.put(src, first, n);
		if (this.reuse) this.saved += saved(was, w0, m, this.n - at);
		return at;
	}
	put(src, first, n) {
		if (this.full || this.n + room(n) > this.a.length) {
			const g = new Uint32Array(this.a.length * 2 + room(n));
			g.set(this.a.subarray(0, this.n));
			this.a = g;
			this.full = false;
			if (this.reuse) pool = g;
		}
		const at = this.n;
		this.n += packBlock(src, first, n, this.a, at);
		if (this.reuse) pooled = Math.min(this.a.length, this.n + 2);
		return at;
	}
};
const R5 = 5;
/** The records the renderer makes of a piece's clusters, five numbers each: first, count, base, top, own. */
function records(I, C, nv) {
	const R = [];
	for (let c = 0; c < C.length; c += 12) {
		const f = C[c + 4], n = C[c + 5] - C[c + 5] % 3, b = C[c + 6];
		if (!n) continue;
		let m = 0;
		for (let i = f; i < f + n; i++) if (I[i] > m) m = I[i];
		if (n > 384 || m > 1023) for (let k = 0; k < n; k += 384) R.push(f + k, Math.min(384, n - k), b, 0, 1);
		else R.push(f, n, b, m, b + m >= nv ? 1 : 0);
	}
	return R;
}
const views = (p) => [
	new Uint32Array(p.buf, p.vert.off, p.vert.count * 8),
	new Uint32Array(p.buf, p.index.off, p.index.count),
	new Uint32Array(p.buf, p.cluster.off, p.cluster.count * 12)
];
const WIDE = 0x80000000;
const WELDED = 0x80000000;
/**
* Lays out one upload: vertex words, index words and, per cluster record in the renderer's order,
* [byte offset of its indices (WIDE set for 16-bit ones), word offset of its block].
* dir lists the shared blocks as [base, count, offset], with WELDED set in the count of a block that held repeated
* vertices. Where those went is worked out again when a layout is reused, which costs less than keeping it.
* `pre` is an earlier layout of the same vertices.
*/
function layout$1(p, pre, reuse = false) {
	const [src, I, C] = views(p), nv = p.vert.count, R = records(I, C, nv), nr = R.length / R5;
	const span = /* @__PURE__ */ new Map(), { A, was } = relaying.now;
	let total = 0, bytes = 0;
	for (let r = 0; r < R.length; r += R5) {
		bytes += R[r + 1] * 2 + 2;
		if (R[r + 4]) continue;
		const b = R[r + 2], n = R[r + 3] + 1, had = span.get(b) ?? 0;
		if (n > had) {
			span.set(b, n);
			total += n - had;
		}
	}
	const shared = total <= nv * 1.5 + 1024;
	if (!shared) span.clear();
	const at = A ? relayedAt(A) : /* @__PURE__ */ new Map();
	let W, fresh = 0;
	if (pre && shared) {
		W = new Words(0, pre.words);
		for (let k = 0; k < pre.dir.length; k += 3) at.set(pre.dir[k], k);
	} else W = new Words((shared ? total : 0) * 4 + span.size * 16 + 9e3, null, reuse);
	const dir = new Uint32Array(span.size * 3), block = /* @__PURE__ */ new Map(), maps = /* @__PURE__ */ new Map();
	let k = 0;
	for (const [b, n] of span) {
		const h = at.get(b), had = h === void 0 ? 0 : pre.dir[h + 1] & 0x7fffffff;
		let o, map = null;
		if (h !== void 0 && had >= n) {
			o = pre.dir[h + 2];
			if (pre.dir[h + 1] >= WELDED) {
				if (A) map = A.welds(h / 3);
				else {
					weld(src, b, had);
					map = weldMap.slice(0, had);
				}
			}
		} else {
			const u = weld(src, b, n);
			if (u < n) {
				o = W.add(welded, 0, u, src, b, n);
				map = weldMap.slice(0, n);
			} else o = W.add(src, b, n);
			fresh += n;
		}
		if (map) maps.set(b, map);
		dir[k++] = b;
		dir[k++] = (Math.max(n, had) | (map ? WELDED : 0)) >>> 0;
		dir[k++] = o;
		block.set(b, o);
	}
	const rec = new Uint32Array(nr * 2), idx = new Uint32Array(bytes + 3 >> 2), i8 = new Uint8Array(idx.buffer), i16 = new Uint16Array(idx.buffer);
	let o = 0, own = null;
	for (let r = 0, q = 0; r < R.length; r += R5, q += 2) {
		const f = R[r], n = R[r + 1], b = R[r + 2];
		if (A && shared && was[r / R5] >= 0) {
			rec[q + 1] = block.get(b);
			o = relayCopy(A, pre, was[r / R5], n, rec, q, i8, o);
			continue;
		}
		let top = R[r + 3], list = I, l0 = f;
		if (R[r + 4] || !shared) {
			own ??= {
				v: /* @__PURE__ */ new Uint32Array(3072),
				l: /* @__PURE__ */ new Uint32Array(384)
			};
			const map = /* @__PURE__ */ new Map();
			for (let i = 0; i < n; i++) {
				const x = I[f + i];
				let l = map.get(x);
				if (l === void 0) {
					l = map.size;
					map.set(x, l);
					const s = (b + x) * 8;
					for (let j = 0; j < 8; j++) own.v[l * 8 + j] = src[s + j] ?? 0;
				}
				own.l[i] = l;
			}
			top = map.size - 1;
			list = own.l;
			l0 = 0;
			rec[q + 1] = W.add(own.v, 0, map.size);
			fresh += map.size;
		} else {
			rec[q + 1] = block.get(b);
			const map = maps.get(b);
			if (map) {
				own ??= {
					v: /* @__PURE__ */ new Uint32Array(3072),
					l: /* @__PURE__ */ new Uint32Array(384)
				};
				top = 0;
				for (let i = 0; i < n; i++) {
					const l = own.l[i] = map[I[f + i]];
					if (l > top) top = l;
				}
				list = own.l;
				l0 = 0;
			}
		}
		if (top > 255) {
			o = o + 1 & -2;
			rec[q] = (o | WIDE) >>> 0;
			for (let i = 0; i < n; i++) i16[(o >> 1) + i] = list[l0 + i];
			o += n * 2;
		} else {
			rec[q] = o;
			for (let i = 0; i < n; i++) i8[o + i] = list[l0 + i];
			o += n;
		}
	}
	const g = {
		words: W.a.subarray(0, W.n),
		idx: idx.subarray(0, o + 3 >> 2),
		rec,
		dir,
		fresh,
		saved: W.saved * 4
	};
	if (reuse && shared && !pre) g.ahead = aheadOf(R, dir, maps);
	return g;
}
/** Lays out freshly decoded pieces off the main thread and adds the result to the transfer list. */
function prepack(parts, move) {
	for (const p of parts) {
		if (!p.cluster.count) continue;
		try {
			const g = layout$1(p, null, true);
			p.geopack = {
				words: g.words.slice(),
				idx: g.idx.slice(),
				rec: g.rec,
				dir: g.dir,
				fresh: 0,
				saved: g.saved
			};
			for (const a of [
				p.geopack.words,
				p.geopack.idx,
				g.rec,
				g.dir
			]) move.push(a.buffer);
			if (g.ahead) {
				p.geopack.ahead = g.ahead;
				move.push(g.ahead.buffer);
			}
		} catch {}
	}
	if (pool?.length > 1 << 18) pool = null;
	return move;
}
const relaying = aheadLayout(layout$1, records);
records = relaying.listed;
layout$1 = relaying.run;
relaying.from;
/** 32-byte units a layout takes, with two spare words because the shader reads one past the last. */
const units = (g) => g.words.length ? Math.ceil((g.words.length + 2) / 8) : 0;
const MOST$3 = 384;
/** Grows a typed array. */
var Buf = class {
	constructor(T, n) {
		this.T = T;
		this.a = new T(Math.max(n, 64));
		this.n = 0;
	}
	room(k) {
		if (this.n + k > this.a.length) {
			const b = new this.T(Math.max(this.a.length * 2, this.n + k));
			b.set(this.a);
			this.a = b;
		}
	}
	view() {
		return this.a.subarray(0, this.n);
	}
};
/**
* `opt`: { kinds: Uint8Array, most: indices per cluster }.
* Returns a new piece, or `p` itself when there is nothing worth regrouping.
*/
/** Regroups the result of a decode job. */
function regrouped([r, move], j) {
	if (j.split || r.parts.length !== 1) return [r, move];
	const p = r.parts[0], q = regroup(p, { kinds: j.wcrown });
	if (q === p) return [r, move];
	const G = p.geopack, old = /* @__PURE__ */ new Set([p.buf, ...G ? [
		G.words,
		G.idx,
		G.rec,
		G.dir
	].map((a) => a.buffer) : []]);
	r.parts = [q];
	const next = [q.buf, ...move.filter((b) => !old.has(b))];
	if (j.geopack) prepack(r.parts, next);
	if (r.g) r.g[2] = Math.ceil((q.geopack ? q.geopack.rec.length / 2 : q.cluster.count) * 1.15);
	return [r, next];
}
function regroup(p, opt) {
	try {
		return build(p, opt);
	} catch {
		return p;
	}
}
function build(p, opt) {
	const nv = p.vert.count, nc = p.cluster.count;
	if (nc < 4 || p.inst.count || !nv) return p;
	const U = new Uint32Array(p.buf, p.vert.off, nv * 8), F = new Float32Array(p.buf, p.vert.off, nv * 8);
	const I = new Uint32Array(p.buf, p.index.off, p.index.count);
	const K = new Uint32Array(p.buf, p.cluster.off, nc * 12);
	const K_ = opt.kinds, most = opt.most ?? MOST$3;
	const groups = /* @__PURE__ */ new Map(), keep = [];
	for (let c = 0; c < nc * 12; c += 12) {
		const f = K[c + 4], n = K[c + 5] - K[c + 5] % 3, b = K[c + 6], pass = K[c + 7];
		if (!n) continue;
		const mat = U[(b + I[f]) * 8 + 7] & 65535, kind = K_[mat] ?? 0;
		let ok = kind > 0 && pass <= 1 && n <= MOST$3;
		for (let i = f; ok && i < f + n; i++) if ((U[(b + I[i]) * 8 + 7] & 65535) !== mat) ok = false;
		if (!ok) {
			keep.push(c);
			continue;
		}
		const key = `${mat}|${pass}|${K[c + 8]}|${K[c + 9]}`;
		let g = groups.get(key);
		if (!g) groups.set(key, g = {
			c,
			kind,
			list: [],
			n: 0
		});
		g.list.push(c);
		g.n += n;
	}
	for (const [key, g] of groups) if (g.list.length < 4) {
		keep.push(...g.list);
		groups.delete(key);
	}
	if (!groups.size) return p;
	const bb = /* @__PURE__ */ new Float64Array(6), box = [
		1e9,
		1e9,
		1e9,
		-1e9,
		-1e9,
		-1e9
	];
	for (let c = 0; c < nc * 12; c += 12) {
		const f = K[c + 4], n = K[c + 5] - K[c + 5] % 3;
		if (!n) continue;
		if (n > MOST$3) return p;
		bounds(F, I, f, n, K[c + 6], bb);
		for (let a = 0; a < 3; a++) {
			const m = Math.fround(bb[a]), r = Math.fround(bb[3]);
			box[a] = Math.min(box[a], m - r);
			box[a + 3] = Math.max(box[a + 3], m + r);
		}
	}
	const OV = new Buf(Uint32Array, nv * 8 + 4096), OI = new Buf(Uint32Array, I.length + 1024), OK = new Buf(Uint32Array, nc * 12 + 1200);
	const map = new Int32Array(nv).fill(-1);
	let OF = new Float32Array(OK.a.buffer);
	const used = new Int32Array(MOST$3);
	let nu = 0;
	/** Writes one cluster from absolute indices `T[s..e)`. */
	const emit = (c, T, s, e) => {
		const base = OV.n >> 3, first = OI.n;
		OI.room(e - s);
		OV.room((e - s) * 8);
		OK.room(12);
		let lo0 = 1e400, lo1 = 1e400, lo2 = 1e400, hi0 = -1e400, hi1 = -1e400, hi2 = -1e400;
		for (let i = s; i < e; i++) {
			const v = T[i];
			let l = map[v];
			if (l < 0) {
				l = map[v] = (OV.n >> 3) - base;
				used[nu++] = v;
				const o = v * 8;
				for (let j = 0; j < 8; j++) OV.a[OV.n++] = U[o + j];
				const x = F[o], y = F[o + 1], z = F[o + 2];
				if (x < lo0) lo0 = x;
				if (x > hi0) hi0 = x;
				if (y < lo1) lo1 = y;
				if (y > hi1) hi1 = y;
				if (z < lo2) lo2 = z;
				if (z > hi2) hi2 = z;
			}
			OI.a[OI.n++] = l;
		}
		for (let i = 0; i < nu; i++) map[used[i]] = -1;
		nu = 0;
		const o = OK.n;
		OK.a.set(K.subarray(c, c + 12), o);
		OK.n += 12;
		if (OF.buffer !== OK.a.buffer) OF = new Float32Array(OK.a.buffer);
		const of = OF;
		of[o] = (lo0 + hi0) / 2;
		of[o + 1] = (lo1 + hi1) / 2;
		of[o + 2] = (lo2 + hi2) / 2;
		of[o + 3] = Math.hypot(hi0 - lo0, hi1 - lo1, hi2 - lo2) / 2 + .01;
		OK.a[o + 4] = first;
		OK.a[o + 5] = e - s;
		OK.a[o + 6] = base;
		of[o + 10] = of[o];
		of[o + 11] = of[o + 2];
	};
	const tmp = new Uint32Array(MOST$3);
	for (const c of keep.sort((a, b) => a - b)) {
		const f = K[c + 4], n = K[c + 5] - K[c + 5] % 3, b = K[c + 6];
		for (let i = 0; i < n; i++) tmp[i] = b + I[f + i];
		emit(c, tmp, 0, n);
		OK.a.set(K.subarray(c, c + 4), OK.n - 12);
		OK.a[OK.n - 2] = K[c + 10];
		OK.a[OK.n - 1] = K[c + 11];
	}
	for (const g of groups.values()) {
		const T = new Uint32Array(g.n);
		let at = 0;
		for (const c of g.list) {
			const f = K[c + 4], n = K[c + 5] - K[c + 5] % 3, b = K[c + 6];
			for (let i = 0; i < n; i++) T[at++] = b + I[f + i];
		}
		split(T, F, most, g.kind, (A, s, e) => emit(g.c, A, s, e));
	}
	const out = readPiece(writePiece({
		vert: OV.view(),
		index: OI.view(),
		cluster: OK.view()
	}));
	out.wcBox = box;
	return out;
}
/** Splits triangles into compact runs of at most `most` indices, keeping connected leaves and cards whole. */
function split(T, F, most, kind, put) {
	const nt = T.length / 3;
	if (!nt) return;
	const nv = F.length >> 3;
	const par = new Int32Array(nv).fill(-1);
	const find = (x) => {
		while (par[x] !== x) {
			par[x] = par[par[x]];
			x = par[x];
		}
		return x;
	};
	for (let i = 0; i < T.length; i++) par[T[i]] = T[i];
	if (kind !== 1) for (let i = 0; i < T.length; i += 3) {
		const a = find(T[i]);
		par[find(T[i + 1])] = a;
		par[find(T[i + 2])] = a;
	}
	const id = new Int32Array(nv).fill(-1), of = new Int32Array(nt), size = new Int32Array(nt * 2);
	let nu = 0;
	for (let t = 0; t < nt; t++) {
		const r = kind === 1 ? -1 : find(T[t * 3]);
		let u = r < 0 ? -1 : id[r];
		if (u < 0) {
			u = nu++;
			if (r >= 0) id[r] = u;
		}
		of[t] = u;
		size[u]++;
	}
	const big = Uint8Array.from(size.subarray(0, nu), (n) => n > 24 ? 1 : 0);
	size.fill(0);
	for (let t = 0; t < nt; t++) {
		if (big[of[t]]) of[t] = nu++;
		size[of[t]]++;
	}
	const start = new Int32Array(nu + 1);
	for (let u = 0; u < nu; u++) start[u + 1] = start[u] + size[u];
	const fill = start.slice(0, nu), tri = new Int32Array(nt), C = new Float32Array(nu * 3);
	for (let t = 0; t < nt; t++) {
		const u = of[t];
		tri[fill[u]++] = t;
		for (let k = 0; k < 3; k++) {
			const o = T[t * 3 + k] * 8;
			C[u * 3] += F[o];
			C[u * 3 + 1] += F[o + 1];
			C[u * 3 + 2] += F[o + 2];
		}
	}
	const lo = [
		1e400,
		1e400,
		1e400
	], hi = [
		-1e400,
		-1e400,
		-1e400
	];
	let live = 0;
	for (let u = 0; u < nu; u++) {
		if (!size[u]) continue;
		live++;
		const k = 1 / (size[u] * 3);
		for (let j = 0; j < 3; j++) {
			const v = C[u * 3 + j] *= k;
			if (v < lo[j]) lo[j] = v;
			if (v > hi[j]) hi[j] = v;
		}
	}
	const sc = [
		0,
		1,
		2
	].map((j) => 1023 / Math.max(hi[j] - lo[j], 1e-6));
	const keys = new Float64Array(live);
	for (let u = 0, i = 0; u < nu; u++) {
		if (!size[u]) continue;
		const m = (spread((C[u * 3] - lo[0]) * sc[0]) | spread((C[u * 3 + 1] - lo[1]) * sc[1]) << 1 | spread((C[u * 3 + 2] - lo[2]) * sc[2]) << 2) >>> 0;
		keys[i++] = m * 4194304 + u;
	}
	keys.sort();
	const L = new Int32Array(live), pre = new Int32Array(live + 1);
	for (let i = 0; i < live; i++) {
		L[i] = keys[i] % 4194304;
		pre[i + 1] = pre[i] + size[L[i]];
	}
	const out = new Uint32Array(T.length), cap = Math.floor(most / 3);
	let w = 0;
	const go = (a, b) => {
		const n = pre[b] - pre[a];
		if (n <= cap) {
			const s = w;
			for (let i = a; i < b; i++) for (let j = start[L[i]]; j < start[L[i] + 1]; j++) {
				const t = tri[j] * 3;
				out[w++] = T[t];
				out[w++] = T[t + 1];
				out[w++] = T[t + 2];
			}
			put(out, s, w);
			return;
		}
		const parts = Math.ceil(n / cap), want = pre[a] + Math.floor(parts / 2) / parts * n;
		let x = a + 1, y = b - 1;
		while (x < y) {
			const h = x + y >> 1;
			if (pre[h] < want) x = h + 1;
			else y = h;
		}
		go(a, x);
		go(x, b);
	};
	go(0, live);
}
function spread(v) {
	v &= 1023;
	v = (v | v << 16) & 50331903;
	v = (v | v << 8) & 50393103;
	v = (v | v << 4) & 51130563;
	return (v | v << 2) & 0x9249249;
}
// load-bc7.js
const ENC = "AGFzbQEAAAABPwlgAAF/YAV/f39/fwBgBX9/f398AGACf38AYAF/AGAHf39/f39/fwF/YAR/f39/AGAFf39/f38Bf2ACf38BfwMMCwABAgMEBQYHAQgDBAUBcAEBAQUDAQACBggBfwFBoKYECwcaAwZtZW1vcnkCAARoZWFwAAAGZW5jb2RlAAEKh5MCCw4AQaCmhIAAQQ9qQXBxC4GuAQ8BfwR7AX8SexR/BHwBfxZ8An8Cfg1/AX0EewF/AXsjgICAgABB0ABrIgUkgICAgAACQEEALQCQiICAAA0AQQD9DAAVK0AAAAAAAAAAAAAAAAD9CwSwjICAAEEAQQI2AqCMgIAA/QwMAAAADQAAAA4AAAAPAAAAIQb9DAgAAAAJAAAACgAAAAsAAAAhB/0MBAAAAAUAAAAGAAAABwAAACEI/QwAAAAAAQAAAAIAAAADAAAAIQlBgH4hCgNAIApBwI6AgABq/QwDAwMDAwMDAwMDAwMDAwMD/QwCAAAAAgAAAAIAAAACAAAAIgv9DFQAAABUAAAAVAAAAFQAAAAiDCAJ/bEB/aABIAn9Ov0MAQAAAAEAAAABAAAAAQAAACIN/U4iDv0MrAAAAKwAAACsAAAArAAAACIPIAn9sQH9oAEgDv0bA0GAiICAAGogDv0bAkGAiICAAGogDv0bAUGAiICAAGogDv0bAEGAiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgCf2xAf2gAf06/VIiECALIAwgCP2xAf2gASAI/TogDf1OIg4gDyAI/bEB/aABIA79GwNBgIiAgABqIA79GwJBgIiAgABqIA79GwFBgIiAgABqIA79GwBBgIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAj9sQH9oAH9Ov1SIhH9hgEgCyAMIAf9sQH9oAEgB/06IA39TiIOIA8gB/2xAf2gASAO/RsDQYCIgIAAaiAO/RsCQYCIgIAAaiAO/RsBQYCIgIAAaiAO/RsAQYCIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAH/bEB/aAB/Tr9UiISIAsgDCAG/bEB/aABIAb9OiAN/U4iDiAPIAb9sQH9oAEgDv0bA0GAiICAAGogDv0bAkGAiICAAGogDv0bAUGAiICAAGogDv0bAEGAiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgBv2xAf2gAf06/VIiDP2GAf1m/QwAAQAAAAEAAAABAAAAAQAAIg4gCf2xASAQ/RsDQYCIgIAAaiAQ/RsCQYCIgIAAaiAQ/RsBQYCIgIAAaiAQ/RsAQYCIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAJ/bEB/aAB/TogDiAI/bEBIBH9GwNBgIiAgABqIBH9GwJBgIiAgABqIBH9GwFBgIiAgABqIBH9GwBBgIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAj9sQH9oAH9Ov0NAAQIDBAUGBwAAAAAAAAAACAOIAf9sQEgEv0bA0GAiICAAGogEv0bAkGAiICAAGogEv0bAUGAiICAAGogEv0bAEGAiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgB/2xAf2gAf06IhD9GwD9FwggEP0bAf0XCSAQ/RsC/RcKIBD9GwP9FwsgDiAG/bEBIAz9GwNBgIiAgABqIAz9GwJBgIiAgABqIAz9GwFBgIiAgABqIAz9GwBBgIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAb9sQH9oAH9OiIQ/RsA/RcMIBD9GwH9Fw0gEP0bAv0XDiAQ/RsD/RcP/VL9CwQAIAn9DBAAAAAQAAAAEAAAABAAAAAiEP2uASEJIAggEP2uASEIIAcgEP2uASEHIAYgEP2uASEGIApBEGoiCg0AC0EA/QwACRIbJS43QAAAAAAAAAAA/QsE4JCAgABBAEEDNgLQkICAAEEAQQM6AMCOgIAA/QwMAAAADQAAAA4AAAAPAAAAIQb9DAgAAAAJAAAACgAAAAsAAAAhB/0MBAAAAAUAAAAGAAAABwAAACEI/QwAAAAAAQAAAAIAAAADAAAAIQlBgQIhCgNAIApBwIyAgABq/QwHBwcHBwcHBwcHBwcHBwcH/QwGAAAABgAAAAYAAAAGAAAAIhP9DAUAAAAFAAAABQAAAAUAAAAiFP0MBAAAAAQAAAAEAAAABAAAACIV/QwDAAAAAwAAAAMAAAADAAAAIhYgC/0MJAAAACQAAAAkAAAAJAAAACIPIAn9sQH9oAEgCf06IA39TiIR/QxIAAAASAAAAEgAAABIAAAAIhcgCf2xAf2gASAR/RsDQYSIgIAAaiAR/RsCQYSIgIAAaiAR/RsBQYSIgIAAaiAR/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAJ/bEB/aAB/Tr9UiIR/QxsAAAAbAAAAGwAAABsAAAAIhggCf2xAf2gASAR/RsDQYSIgIAAaiAR/RsCQYSIgIAAaiAR/RsBQYSIgIAAaiAR/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAJ/bEB/aAB/Tr9UiIR/QyUAAAAlAAAAJQAAACUAAAAIhkgCf2xAf2gASAR/RsDQYSIgIAAaiAR/RsCQYSIgIAAaiAR/RsBQYSIgIAAaiAR/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAJ/bEB/aAB/Tr9UiIR/Qy4AAAAuAAAALgAAAC4AAAAIhogCf2xAf2gASAR/RsDQYSIgIAAaiAR/RsCQYSIgIAAaiAR/RsBQYSIgIAAaiAR/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAJ/bEB/aAB/Tr9UiIR/QzcAAAA3AAAANwAAADcAAAAIhsgCf2xAf2gASAR/RsDQYSIgIAAaiAR/RsCQYSIgIAAaiAR/RsBQYSIgIAAaiAR/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAJ/bEB/aAB/Tr9UiIR/Qz/AAAA/wAAAP8AAAD/AAAAIhz9TiATIBQgFSAWIAsgDyAI/bEB/aABIAj9OiAN/U4iEiAXIAj9sQH9oAEgEv0bA0GEiICAAGogEv0bAkGEiICAAGogEv0bAUGEiICAAGogEv0bAEGEiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgCP2xAf2gAf06/VIiEiAYIAj9sQH9oAEgEv0bA0GEiICAAGogEv0bAkGEiICAAGogEv0bAUGEiICAAGogEv0bAEGEiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgCP2xAf2gAf06/VIiEiAZIAj9sQH9oAEgEv0bA0GEiICAAGogEv0bAkGEiICAAGogEv0bAUGEiICAAGogEv0bAEGEiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgCP2xAf2gAf06/VIiEiAaIAj9sQH9oAEgEv0bA0GEiICAAGogEv0bAkGEiICAAGogEv0bAUGEiICAAGogEv0bAEGEiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgCP2xAf2gAf06/VIiEiAbIAj9sQH9oAEgEv0bA0GEiICAAGogEv0bAkGEiICAAGogEv0bAUGEiICAAGogEv0bAEGEiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgCP2xAf2gAf06/VIiEiAc/U79hgEgEyAUIBUgFiALIA8gB/2xAf2gASAH/TogDf1OIgwgFyAH/bEB/aABIAz9GwNBhIiAgABqIAz9GwJBhIiAgABqIAz9GwFBhIiAgABqIAz9GwBBhIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAf9sQH9oAH9Ov1SIgwgGCAH/bEB/aABIAz9GwNBhIiAgABqIAz9GwJBhIiAgABqIAz9GwFBhIiAgABqIAz9GwBBhIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAf9sQH9oAH9Ov1SIgwgGSAH/bEB/aABIAz9GwNBhIiAgABqIAz9GwJBhIiAgABqIAz9GwFBhIiAgABqIAz9GwBBhIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAf9sQH9oAH9Ov1SIgwgGiAH/bEB/aABIAz9GwNBhIiAgABqIAz9GwJBhIiAgABqIAz9GwFBhIiAgABqIAz9GwBBhIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAf9sQH9oAH9Ov1SIgwgGyAH/bEB/aABIAz9GwNBhIiAgABqIAz9GwJBhIiAgABqIAz9GwFBhIiAgABqIAz9GwBBhIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAf9sQH9oAH9Ov1SIgwgHP1OIBMgFCAVIBYgCyAPIAb9sQH9oAEgBv06IA39TiIPIBcgBv2xAf2gASAP/RsDQYSIgIAAaiAP/RsCQYSIgIAAaiAP/RsBQYSIgIAAaiAP/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAG/bEB/aAB/Tr9UiIPIBggBv2xAf2gASAP/RsDQYSIgIAAaiAP/RsCQYSIgIAAaiAP/RsBQYSIgIAAaiAP/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAG/bEB/aAB/Tr9UiIPIBkgBv2xAf2gASAP/RsDQYSIgIAAaiAP/RsCQYSIgIAAaiAP/RsBQYSIgIAAaiAP/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAG/bEB/aAB/Tr9UiIPIBogBv2xAf2gASAP/RsDQYSIgIAAaiAP/RsCQYSIgIAAaiAP/RsBQYSIgIAAaiAP/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAG/bEB/aAB/Tr9UiIPIBsgBv2xAf2gASAP/RsDQYSIgIAAaiAP/RsCQYSIgIAAaiAP/RsBQYSIgIAAaiAP/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAG/bEB/aAB/Tr9UiIPIBz9Tv2GAf1mIA4gCf2xASAR/RsDQYSIgIAAaiAR/RsCQYSIgIAAaiAR/RsBQYSIgIAAaiAR/RsAQYSIgIAAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQFBAv2rASAJ/bEB/aAB/TogDiAI/bEBIBL9GwNBhIiAgABqIBL9GwJBhIiAgABqIBL9GwFBhIiAgABqIBL9GwBBhIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAj9sQH9oAH9Ov0NAAQIDBAUGBwAAAAAAAAAACAOIAf9sQEgDP0bA0GEiICAAGogDP0bAkGEiICAAGogDP0bAUGEiICAAGogDP0bAEGEiICAAGr9BwAA/VQAAAH9VAAAAv1UAAAD/YkB/akBQQL9qwEgB/2xAf2gAf06IhH9GwD9FwggEf0bAf0XCSAR/RsC/RcKIBH9GwP9FwsgDiAG/bEBIA/9GwNBhIiAgABqIA/9GwJBhIiAgABqIA/9GwFBhIiAgABqIA/9GwBBhIiAgABq/QcAAP1UAAAB/VQAAAL9VAAAA/2JAf2pAUEC/asBIAb9sQH9oAH9OiIR/RsA/RcMIBH9GwH9Fw0gEf0bAv0XDiAR/RsD/RcP/VL9CwAAIAkgEP2uASEJIAggEP2uASEIIAcgEP2uASEHIAYgEP2uASEGIApBEGoiCkGBBEcNAAtBACEdQQD9DAAECQ0RFRoeIiYrLzM3PED9CwTQioCAAEEAQQQ2AsCKgIAAQQBBBzoAwZCAgAADQEEIIR5BASEfQQAhCgNAIB8gCiAfQQJ2IB5yQf8BcSAdayIgICBBH3UiIHMgIGsgCkECdiAKQQN0ckH/AXEgHWsiICAgQR91IiBzICBrSRshCiAfQQFqIR8gHkEIaiIeQYACRw0ACyAdQfCQgIAAaiAKQQJ2IApBA3RyOgAAIB1BAWoiHUGAAkcNAAtBACEdA0BBBCEeQQEhH0EAIQoDQCAfIAogH0EEdiAeckH/AXEgHWsiICAgQR91IiBzICBrIApBBHYgCkECdHJB/wFxIB1rIiAgIEEfdSIgcyAga0kbIQogH0EBaiEfIB5BBGoiHkGAAkcNAAsgHUHwkoCAAGogCkEEdiAKQQJ0cjoAACAdQQFqIh1BgAJHDQALQQAhHQNAQQIhHkEBIR9BACEKA0AgHyAKIB9BBnYgHnJB/wFxIB1rIiAgIEEfdSIgcyAgayAKQQZ2IApBAXRyQf8BcSAdayIgICBBH3UiIHMgIGtJGyEKIB9BAWohHyAeQQJqIh5BgAJHDQALIB1B8JSAgABqIApBBnYgCkEBdHI6AAAgHUEBaiIdQYACRw0AC0EAQcCKgIAANgK0iICAAEEAQQQ2ArCIgIAAQQBBAToAkIiAgABBAEHAioCAADYCxImAgABBAEEENgLAiYCAAEEA/QwAAAAAAQAAAAIAAAADAAAAIgb9CwSgiICAAEEAIAb9CwSwiYCAAAsCQCADQQNqQQJ1IiFBAUgNACACQQNqQQJ1IiJBAUgNACACQX9qISMgA0F/aiEkIAJBDGwhJSACQQN0ISYgAkECdCEnIAVBMGohKEEAISn9DAAAAAAAAAAAAAAAAAAAAAAiBiEHIAYhCCAGIQkDQCApQQJ0IgogJCAKIANIGyACbCEqIApBA3IiHyAkIB8gA0gbIAJsISsgCkECciIfICQgHyADSBsgAmwhLCAKQQFyIh8gJCAfIANIGyACbCEtIAogAmwhLiAKQQRqIANKIS9BACEwA0ACQAJAIDBBAnQiCkEEaiACSg0AIC8NACABIAogLmpBAnRqIgr9AAAAIRggCiAlav0AAAAhGSAKICZq/QAAACEaIAogJ2r9AAAAIRsMAQsgASAKQQNyIh8gIyAfIAJIGyIfICtqQQJ0aiABIApBAnIiHiAjIB4gAkgbIh4gK2pBAnRqIAEgCkEBciIdICMgHSACSBsiHSArakECdGogASAKICMgCiACSBsiCiArakECdGr9CQAA/VYAAAH9VgAAAv1WAAADIRkgASAfICxqQQJ0aiABIB4gLGpBAnRqIAEgHSAsakECdGogASAKICxqQQJ0av0JAAD9VgAAAf1WAAAC/VYAAAMhGiABIB8gLWpBAnRqIAEgHiAtakECdGogASAdIC1qQQJ0aiABIAogLWpBAnRq/QkAAP1WAAAB/VYAAAL9VgAAAyEbIAEgHyAqakECdGogASAeICpqQQJ0aiABIB0gKmpBAnRqIAEgCiAqakECdGr9CQAA/VYAAAH9VgAAAv1WAAADIRgLAkACQCAwIClyRQ0AIBogB/1RIBkgBv1R/VAgGyAJ/VH9UCAYIAj9Uf1Q/VNFDQELQQAgGCAG/Q0AAQIDAAECAwABAgMAAQIDIgYgGP1RIAYgG/1R/VAgBiAZ/VH9UCAGIBr9Uf1QIgYgBiAG/Q0ICQoLDA0ODwABAgMEBQYH/VAiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9UP0bACIKQYCAgAhJIiA2AuCKgIAAAkACQCAKDQBBAEIANwOQi4CAAEEAQgA3A7iLgIAAQQBCADcD4IuAgABBAEIANwOIjICAAEEAIBj9GwAiCkH/AXG4OQPwioCAAEEAIApBGHa4OQOIi4CAAEEAIApBCHZB/wFxuDkD+IqAgABBACAKQRB2Qf8Bcbg5A4CLgIAARAAAAAAAAAAAITFEAAAAAAAAAAAhMkQAAAAAAAAAACEzRAAAAAAAAAAAITQMAQtBACAZ/Qz/AAAA/wAAAP8AAAD/AAAAIgb9TiIL/QsEoJeAgABBACAaIAb9TiIN/QsEkJeAgABBACAbIAb9TiIO/QsEgJeAgABBACAYIAb9TiIQ/QsE8JaAgABBACANIAv9hQEiB/0LBJCZgIAAQQAgECAO/YUBIgj9CwSAmYCAAEEAIBlBCP2tASAG/U4iEf0LBOCXgIAAQQAgGkEI/a0BIAb9TiIS/QsE0JeAgABBACAbQQj9rQEgBv1OIgz9CwTAl4CAAEEAIBhBCP2tASAG/U4iD/0LBLCXgIAAQQAgGUEQ/a0BIAb9TiIT/QsEoJiAgABBACAaQRD9rQEgBv1OIhT9CwSQmICAAEEAIBtBEP2tASAG/U4iFf0LBICYgIAAQQAgGEEQ/a0BIAb9TiIW/QsE8JeAgABBACASIBH9hQEiBv0LBLCZgIAAQQAgDyAM/YUBIgn9CwSgmYCAAEEAIA0gC/2uASAO/a4BIBD9rgEiCyALIAv9DQgJCgsMDQ4PAAECAwQFBgf9rgEiCyALIAv9DQQFBgcAAQIDDA0ODwgJCgv9rgEiDf1aAvCYgIAAAEEAIBIgEf2uASAM/a4BIA/9rgEiCyALIAv9DQgJCgsMDQ4PAAECAwQFBgf9rgEiCyALIAv9DQQFBgcAAQIDDA0ODwgJCgv9rgEiC/1aAvSYgIAAAEEAIA39GwAiCrdEAAAAAAAAsD+iOQPwioCAAEEAIAv9GwAiH7dEAAAAAAAAsD+iOQP4ioCAAEEAIBQgE/2uASAV/a4BIBb9rgEiCyALIAv9DQgJCgsMDQ4PAAECAwQFBgf9rgEiCyALIAv9DQQFBgcAAQIDDA0ODwgJCgv9rgEiC/0bACIet0QAAAAAAACwP6I5A4CLgIAAQQAgC/1aAviYgIAAAEEAIBYgFf2FASIL/QsEwJmAgABBACAUIBP9hQEiDf0LBNCZgIAAQQAgGEEY/a0BIg79CwSwmICAAEEAIBtBGP2tASIQ/QsEwJiAgABBACAaQRj9rQEiEf0LBNCYgIAAQQAgGUEY/a0BIhL9CwTgmICAAEEAIBEgEv2uASAQ/a4BIA79rgEiDCAMIAz9DQgJCgsMDQ4PAAECAwQFBgf9rgEiDCAMIAz9DQQFBgcAAQIDDA0ODwgJCgv9rgEiDP1aAvyYgIAAAEEAIAz9GwAiHbdEAAAAAAAAsD+iOQOIi4CAAEEAIA4gEP2FASIO/QsE4JmAgABBACARIBL9hQEiEP0LBPCZgIAAIAogCmwhNQJAAkAgIA0AQQAgCCAJ/boBIAcgBv26Af2uASIRIBEgEf0NCAkKCwwNDg8AAQIDBAUGB/2uASIRIBEgEf0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAfIApsa7dEAAAAAAAAsD+iIjE5A7CLgIAAQQAgCCAI/boBIAcgB/26Af2uASIRIBEgEf0NCAkKCwwNDg8AAQIDBAUGB/2uASIRIBEgEf0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCA1a7dEAAAAAAAAsD+iOQOQi4CAAEEAIAggC/26ASAHIA39ugH9rgEiESARIBH9DQgJCgsMDQ4PAAECAwQFBgf9rgEiESARIBH9DQQFBgcAAQIDDA0ODwgJCgv9rgH9GwBBBHQgHiAKbGu3RAAAAAAAALA/oiI2OQPQi4CAAEEAIDE5A5iLgIAAQQAgCCAO/boBIAcgEP26Af2uASIHIAcgB/0NCAkKCwwNDg8AAQIDBAUGB/2uASIHIAcgB/0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAdIApsa7dEAAAAAAAAsD+iIjE5A/CLgIAAQQAgNjkDoIuAgABBACAJIAv9ugEgBiAN/boB/a4BIgcgByAH/Q0ICQoLDA0ODwABAgMEBQYH/a4BIgcgByAH/Q0EBQYHAAECAwwNDg8ICQoL/a4B/RsAQQR0IB4gH2xrt0QAAAAAAACwP6IiNjkD2IuAgABBACAJIAn9ugEgBiAG/boB/a4BIgcgByAH/Q0ICQoLDA0ODwABAgMEBQYH/a4BIgcgByAH/Q0EBQYHAAECAwwNDg8ICQoL/a4B/RsAQQR0IB8gH2xrt0QAAAAAAACwP6IiMzkDuIuAgABBACAxOQOoi4CAAEEAIAkgDv26ASAGIBD9ugH9rgEiBiAGIAb9DQgJCgsMDQ4PAAECAwQFBgf9rgEiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9rgH9GwBBBHQgHyAdbGu3RAAAAAAAALA/oiIxOQP4i4CAAEEAIDY5A8CLgIAAQQAgCyAO/boBIA0gEP26Af2uASIGIAYgBv0NCAkKCwwNDg8AAQIDBAUGB/2uASIGIAYgBv0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAeIB1sa7dEAAAAAAAAsD+iIjY5A4CMgIAAQQAgCyAL/boBIA0gDf26Af2uASIGIAYgBv0NCAkKCwwNDg8AAQIDBAUGB/2uASIGIAYgBv0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAeIB5sa7dEAAAAAAAAsD+iIjI5A+CLgIAAQQAgMTkDyIuAgAAgDiAO/boBIBAgEP26Af2uASIGIAYgBv0NCAkKCwwNDg8AAQIDBAUGB/2uASIGIAYgBv0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAdIB1sa7dEAAAAAAAAsD+iITEMAQtBAEIANwOoi4CAAEEA/QwAAAAAAAAAAAAAAAAAAAAA/QsE8IuAgABBAEIANwOAjICAAEEAQgA3A8iLgIAAQQAgCCAJ/boBIAcgBv26Af2uASIOIA4gDv0NCAkKCwwNDg8AAQIDBAUGB/2uASIOIA4gDv0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAfIApsa7dEAAAAAAAAsD+iIjE5A7CLgIAAQQAgCCAI/boBIAcgB/26Af2uASIOIA4gDv0NCAkKCwwNDg8AAQIDBAUGB/2uASIOIA4gDv0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCA1a7dEAAAAAAAAsD+iOQOQi4CAAEEAIAggC/26ASAHIA39ugH9rgEiByAHIAf9DQgJCgsMDQ4PAAECAwQFBgf9rgEiByAHIAf9DQQFBgcAAQIDDA0ODwgJCgv9rgH9GwBBBHQgHiAKbGu3RAAAAAAAALA/oiI2OQPQi4CAAEEAIDE5A5iLgIAAQQAgCSAL/boBIAYgDf26Af2uASIHIAcgB/0NCAkKCwwNDg8AAQIDBAUGB/2uASIHIAcgB/0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAeIB9sa7dEAAAAAAAAsD+iIjE5A9iLgIAAQQAgCSAJ/boBIAYgBv26Af2uASIGIAYgBv0NCAkKCwwNDg8AAQIDBAUGB/2uASIGIAYgBv0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAfIB9sa7dEAAAAAAAAsD+iIjM5A7iLgIAAQQAgNjkDoIuAgABBACAxOQPAi4CAAEEAIAsgC/26ASANIA39ugH9rgEiBiAGIAb9DQgJCgsMDQ4PAAECAwQFBgf9rgEiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9rgH9GwBBBHQgHiAebGu3RAAAAAAAALA/oiIyOQPgi4CAAEQAAAAAAAAAACE2RAAAAAAAAAAAITELQQAgMTkDiIyAgABBACA2OQPoi4CAAEEAKwOQi4CAACE0CwJAAkAgNCAzoCAyoCAxoCI3RAAAAAAAAAAAYQ0AQQArA+iLgIAAIThBACsDqIuAgAAhOUEAKwOgi4CAACE6QQArA8iLgIAAITtBACsDwIuAgAAhPEEAKwOYi4CAACE9QQBBAUECQQNEAAAAAAAA8D8QgoCAgABEAAAAAAAAAAAhPkEAQQArA/CKgIAAIj9BACsDgJqAgAAiNkEA/QAEsJeAgABBACsDkJqAgAAiQEQAAAAAAACQQKL8AiIKQf//A3H9ESIG/boBQQD9AATwloCAACA2RAAAAAAAAJBAovwCIh9B//8Dcf0RIgf9ugH9rgFBAP0ABPCXgIAAQQArA6CagIAAIkFEAAAAAAAAkECi/AIiHkH//wNx/REiCP26Af2uAUEA/QAEsJiAgABBACsDsJqAgAAiQkQAAAAAAACQQKL8AiIdQf//A3H9ESIJ/boB/a4BIgtBAP0ABMCXgIAAIAb9ugFBAP0ABICXgIAAIAf9ugH9rgFBAP0ABICYgIAAIAj9ugH9rgFBAP0ABMCYgIAAIAn9ugH9rgEiDf24AUEA/QAE0JeAgAAgBv26AUEA/QAEkJeAgAAgB/26Af2uAUEA/QAEkJiAgAAgCP26Af2uAUEA/QAE0JiAgAAgCf26Af2uASIOQQD9AATgl4CAACAG/boBQQD9AASgl4CAACAH/boB/a4BQQD9AASgmICAACAI/boB/a4BQQD9AATgmICAACAJ/boB/a4BIgf9uAH9uAEiBiAGIAb9DQgJCgsMDQ4PAAECAwQFBgf9uAEiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9uAH9GwC3ID8gH7eiRAAAAAAAAAAAoEEAKwP4ioCAACJDIAq3oqBBACsDgIuAgAAiRCAet6KgQQArA4iLgIAAIkUgHbeioCJGoUQAAAAAAABQP6IiR6KgIkg5A+CagIAAQQAgPyA2IAsgDf22ASAOIAf9tgH9tgEiBiAGIAb9DQgJCgsMDQ4PAAECAwQFBgf9tgEiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9tgH9GwC3IEahRAAAAAAAAFA/oiJGoqAiPzkDwJqAgABBACBDIEAgR6KgIkk5A+iagIAAQQAgQyBAIEaioCJDOQPImoCAAEEAIEQgQSBHoqAiSjkD8JqAgABBACBEIEEgRqKgIkQ5A9CagIAAQQAgRSBCIEeioCJLOQP4moCAAEEAIEUgQiBGoqAiRjkD2JqAgABEAAAAAAAAAAAhRwJAID9EAAAAAAAAAABlDQBEAAAAAADgb0AhRyA/RAAAAAAA4G9AZg0AID8hRwsgBSBH/AIiCkH+AXFBAXIiHzYCQCAFIApBAWpB/gNxIgpB/gEgCkH+AUkbIgo2AgACQCBDRAAAAAAAAAAAZQ0ARAAAAAAA4G9AIT4gQ0QAAAAAAOBvQGYNACBDIT4LIDMgQKIhPyA9IDaiIUMgPSBAoiE9IDQgNqIhRSAFID78AiIeQf4BcUEBciIdNgJEIAUgHkEBakH+A3EiHkH+ASAeQf4BSRsiHjYCBEQAAAAAAAAAACEzRAAAAAAAAAAAITQCQCBERAAAAAAAAAAAZQ0ARAAAAAAA4G9AITQgREQAAAAAAOBvQGYNACBEITQLIEMgP6AhPyA8IEGiIUMgRSA9oCE9IDogQaIhRCA8IECiITwgOiA2oiE6IAUgNPwCIiBB/gFxQQFyIjU2AkggBSAgQQFqQf4DcSIgQf4BICBB/gFJGyIgNgIIAkAgRkQAAAAAAAAAAGUNAEQAAAAAAOBvQCEzIEZEAAAAAADgb0BmDQAgRiEzCyA/IEOgIUYgOyBCoiE/ID0gRKAhPSA5IEKiIUMgOiA8oCE6IDIgQaIhPCA7IECiITsgOSA2oiE5IAUgM/wCIkxBAWpB/gNxIk1B/gEgTUH+AUkbIk02AgwgBSBMQf4BcUEBciJMNgJMQQAgBUHAAGogBSAftyBHoSIyIDKiIB23ID6hIjIgMqKgIDW3IDShIjIgMqKgIEy3IDOhIjIgMqKgIAq3IEehIjIgMqIgHrcgPqEiMiAyoqAgILcgNKEiMiAyoqAgTbcgM6EiMiAyoqBjG/0AAwD9CwO4iICAAEQAAAAAAAAAACEyRAAAAAAAAAAAITMCQCBIRAAAAAAAAAAAZQ0ARAAAAAAA4G9AITMgSEQAAAAAAOBvQGYNACBIITMLIEYgP6AhNCA9IEOgIT4gOiA8oCFHIDggQqIhRiA5IDugITkgOCBBoiE4IAUgM/wCIgpB/gFxQQFyIh82AkAgBSAKQQFqQf4DcSIKQf4BIApB/gFJGyIKNgIAAkAgSUQAAAAAAAAAAGUNAEQAAAAAAOBvQCEyIElEAAAAAADgb0BmDQAgSSEyCyBAIDSiIUAgNiA+oiE0IEcgRqAhPiA5IDigIUcgMSBCoiFGIAUgMvwCIh5B/gFxQQFyIh02AkQgBSAeQQFqQf4DcSIeQf4BIB5B/gFJGyIeNgIERAAAAAAAAAAAITFEAAAAAAAAAAAhNgJAIEpEAAAAAAAAAABlDQBEAAAAAADgb0AhNiBKRAAAAAAA4G9AZg0AIEohNgsgNCBAoCFAIEEgPqIhQSBHIEagITQgBSA2/AIiIEH+AXFBAXIiNTYCSCAFICBBAWpB/gNxIiBB/gEgIEH+AUkbIiA2AggCQCBLRAAAAAAAAAAAZQ0ARAAAAAAA4G9AITEgS0QAAAAAAOBvQGYNACBLITELIEEgQKAhQCBCIDSiIUEgBSAx/AIiTEEBakH+A3EiTUH+ASBNQf4BSRsiTTYCDCAFIExB/gFxQQFyIkw2AkxBACAFQcAAaiAFIB+3IDOhIkIgQqIgHbcgMqEiQiBCoqAgNbcgNqEiQiBCoqAgTLcgMaEiQiBCoqAgCrcgM6EiQiBCoiAetyAyoSJCIEKioCAgtyA2oSI2IDaioCBNtyAxoSIxIDGioGMbIgopAwAiTjcDyIiAgABBACAKKQMIIk83A9CIgIAAIE+nQQAoAsCIgIAAIgprIh9B//8DcSFQIE6nQQAoAriIgIAAIh5rIh1B//8DcSFRQQ9BgAJBACgCtIiAgAAiUigCACJTQQRGIlQbIVVBACgCxIiAgAAiIEEGdEEgciFWIApBBnRBIHIhV0EAKAK8iICAACI1QQZ0QSByIVggHkEGdEEgciFZQQAoAtSIgIAAICBrIkxB//8DcSFaQQAoAsyIgIAAIDVrIk1B//8DcSFbAkACQCBMIExsIB8gH2wgTSBNbCAdIB1sampqIlwNAEMAAAAAIV0MAQsgVbcgXLejtiFdCyBBIECgIUIgUP0RIREgUf0RIRIgVv0RIRwgV/0RIV4gWP0RIV8gWf0RIWAgWv0RIQwgW/0RIQ8gIP0RIRMgCv0RIRQgNf0RIRUgHv0RIRZBACEKQQAoAqCIgIAAIjVBBnRB8JaAgABqIR9BACgCpIiAgAAiTEEGdEHwloCAAGohHkEAKAKoiICAACJNQQZ0QfCWgIAAaiEdQQAoAqyIgIAAIlBBBnRB8JaAgABqISAgVf0RIQcgXf0TIRf9DAAAAAAAAAAAAAAAAAAAAAAiCCEGA0AgBSAKaiAXICAgCmr9AAQAIBP9sQEgDP26ASAdIApq/QAEACAU/bEBIBH9ugEgHiAKav0ABAAgFf2xASAP/boBIB8gCmr9AAQAIBb9sQEgEv26Af2uAf2uAf2uAf36Af3mAf0MAAAAPwAAAD8AAAA/AAAAPyIN/eQBIgn9DG8SA7tvEgO7bxIDu28SA7siDv3kAf34ASAI/bgBIAf9tgEiC/0LBAAgCyAJ/QxvEgM7bxIDO28SAztvEgM7IhD95AH9+AEgCP24ASAH/bYB/VEgBv1QIQYgCkEQaiIKQcAARw0ACwJAAkAgBv1TRQ0AQaCIgIAAIFwQg4CAgABBACgCrIiAgAAhUEEAKAKoiICAACFNQQAoAqSIgIAAIUxBACgCoIiAgAAhNUEAKAK0iICAACFSDAELAkAgVA0AIAX9AAQAIAX9AAQQ/YUBIQYCQAJAIFNBAkYiCg0AIAb9DBIAEgASABIAEgASABIAEgD9Mf0MAQABAAEAAQABAAEAAQABAP1OIAb9DDYANgA2ADYANgA2ADYANgD9Mf2RASAG/QxaAFoAWgBaAFoAWgBaAFoA/TH9kQEgBv0MgACAAIAAgACAAIAAgACAAP0x/ZEBIAb9DKYApgCmAKYApgCmAKYApgD9Mf2RASEH/QzuAO4A7gDuAO4A7gDuAO4AIQj9DMoAygDKAMoAygDKAMoAygAhCQwBCyAG/QwqACoAKgAqACoAKgAqACoA/TH9DAEAAQABAAEAAQABAAEAAQD9TiEH/QzWANYA1gDWANYA1gDWANYAIQj9DIAAgACAAIAAgACAAIAAgAAhCQtBACAHIAYgCf0x/ZEBIAYgCP0x/ZEBIgb9qgH9CwTwiICAAEEAIAb9qQH9CwTgiICAACAF/QAEICAF/QAEMP2FASEGAkACQCAKDQAgBv0MEgASABIAEgASABIAEgASAP0x/QwBAAEAAQABAAEAAQABAAEA/U4gBv0MNgA2ADYANgA2ADYANgA2AP0x/ZEBIAb9DFoAWgBaAFoAWgBaAFoAWgD9Mf2RASAG/QyAAIAAgACAAIAAgACAAIAA/TH9kQEgBv0MpgCmAKYApgCmAKYApgCmAP0x/ZEBIQf9DO4A7gDuAO4A7gDuAO4A7gAhCP0MygDKAMoAygDKAMoAygDKACEJDAELIAb9DCoAKgAqACoAKgAqACoAKgD9Mf0MAQABAAEAAQABAAEAAQABAP1OIQf9DNYA1gDWANYA1gDWANYA1gAhCP0MgACAAIAAgACAAIAAgACAACEJC0EAIAcgBiAJ/TH9kQEgBiAI/TH9kQEiBv2qAf0LBJCJgIAAQQAgBv2pAf0LBICJgIAADAELQQAgBf0ABAD9CwTgiICAAEEAICj9AAQA/QsEkImAgABBACAFQSBq/QAEAP0LBICJgIAAQQAgBUEQav0ABAD9CwTwiICAAAtBAEEAKAKsiICAAEEGdCIKQaCXgIAAav0ABAAgUkEQav0ABAAiB0EA/QAEkImAgAD9DACAgIAAgICAAICAgACAgIAiYf1QIhP9DiIIIAz9ugEgHP2uAUEG/a0B/bEB/Qz//wAA//8AAP//AAD//wAAIgb9TiIJIAn9ugFBACgCqIiAgABBBnQiH0Ggl4CAAGr9AAQAIAggEf26ASBe/a4BQQb9rQH9sQEgBv1OIgkgCf26AUEAKAKkiICAAEEGdCIeQaCXgIAAav0ABAAgCCAP/boBIF/9rgFBBv2tAf2xASAG/U4iCSAJ/boBQQAoAqCIgIAAQQZ0QaCXgIAAav0ABAAgCCAS/boBIGD9rgFBBv2tAf2xASAG/U4iCCAI/boBIApBkJeAgABq/QAEACAHQQD9AASAiYCAACBh/VAiFP0OIgggDP26ASAc/a4BQQb9rQH9sQEgBv1OIgkgCf26ASAfQZCXgIAAav0ABAAgCCAR/boBIF79rgFBBv2tAf2xASAG/U4iCSAJ/boBIB5BkJeAgABq/QAEACAIIA/9ugEgX/2uAUEG/a0B/bEBIAb9TiIJIAn9ugEgNUEGdCIKQZCXgIAAav0ABAAgCCAS/boBIGD9rgFBBv2tAf2xASAG/U4iCCAI/boBIFBBBnQiH0GAl4CAAGr9AAQAIAdBAP0ABPCIgIAAIGH9UCIL/Q4iCCAM/boBIBz9rgFBBv2tAf2xASAG/U4iCSAJ/boBIE1BBnQiHkGAl4CAAGr9AAQAIAggEf26ASBe/a4BQQb9rQH9sQEgBv1OIgkgCf26ASBMQQZ0Ih1BgJeAgABq/QAEACAIIA/9ugEgX/2uAUEG/a0B/bEBIAb9TiIJIAn9ugEgCkGAl4CAAGr9AAQAIAggEv26ASBg/a4BQQb9rQH9sQEgBv1OIgggCP26ASAfQfCWgIAAav0ABAAgB0EA/QAE4IiAgAAgYf1QIhX9DiIHIAz9ugEgHP2uAUEG/a0B/bEBIAb9TiIIIAj9ugEgHkHwloCAAGr9AAQAIAcgEf26ASBe/a4BQQb9rQH9sQEgBv1OIgggCP26ASAdQfCWgIAAav0ABAAgByAP/boBIF/9rgFBBv2tAf2xASAG/U4iCCAI/boBIApB8JaAgABq/QAEACAHIBL9ugEgYP2uAUEG/a0B/bEBIAb9TiIHIAf9ugH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgEiByAHIAf9DQgJCgsMDQ4PAAECAwQFBgf9rgEiByAHIAf9DQQFBgcAAQIDDA0ODwgJCgv9rgEiB/1aAqCJgIAAAAJAIAf9GwAiTEEBTg0AQaCIgIAAEISAgIAADAILQaCIgIAAIU0CQEEAKAK0iICAAEEQav0ABAAiByAL/Q4iCSAJ/boBIAcgFf0OIgsgC/26Af2uASAHIBT9DiIIIAj9ugH9rgEgByAT/Q4iByAH/boB/a4BIhEgESAR/Q0ICQoLDA0ODwABAgMEBQYH/a4BIhEgESAR/Q0EBQYHAAECAwwNDg8ICQoL/a4B/RsAQQR0IAkgC/2uASAI/a4BIAf9rgEiESARIBH9DQgJCgsMDQ4PAAECAwQFBgf9rgEiESARIBH9DQQFBgcAAQIDDA0ODwgJCgv9rgH9GwAiNSA1bGsiCkGsAkgNAAJAQQAoArCIgIAAIh5BAUgNACAIIAf9hQEhCCALIAn9hQEhCUQAAAAAAABQQCAKt6MhQCA1t0QAAAAAAABQP6IhQUHAmoCAACEKQaCIgIAAIR8DQCAKIB8oAgAiHUECdEHwmICAAGooAgAiILdEAAAAAAAAsD+iIEEgQCAIIB1BBXQiHUGQmYCAAGr9AAQA/boBIAkgHUGAmYCAAGr9AAQA/boB/a4BIgcgByAH/Q0ICQoLDA0ODwABAgMEBQYH/a4BIgcgByAH/Q0EBQYHAAECAwwNDg8ICQoL/a4B/RsAQQR0ICAgNWxrt6IiMaKhIjY5AwAgCkEgaiAxIDagOQMAIB9BBGohHyAKQQhqIQogHkF/aiIeDQALC0QAAAAAAAAAACExRAAAAAAAAAAAITYCQEEAKwPAmoCAACJARAAAAAAAAAAAZQ0ARAAAAAAA4G9AITYgQEQAAAAAAOBvQGYNACBAITYLIAUgNvwCIgpB/gFxQQFyIh82AkAgBSAKQQFqQf4DcSIKQf4BIApB/gFJGyIKNgIAAkBBACsDyJqAgAAiQEQAAAAAAAAAAGUNAEQAAAAAAOBvQCExIEBEAAAAAADgb0BmDQAgQCExCyAFIDH8AiIeQf4BcUEBciIdNgJEIAUgHkEBakH+A3EiHkH+ASAeQf4BSRsiHjYCBEQAAAAAAAAAACFARAAAAAAAAAAAIUECQEEAKwPQmoCAACIyRAAAAAAAAAAAZQ0ARAAAAAAA4G9AIUEgMkQAAAAAAOBvQGYNACAyIUELIAUgQfwCIiBB/gFxQQFyIjU2AkggBSAgQQFqQf4DcSIgQf4BICBB/gFJGyIgNgIIAkBBACsD2JqAgAAiMkQAAAAAAAAAAGUNAEQAAAAAAOBvQCFAIDJEAAAAAADgb0BmDQAgMiFACyAFIED8AiJSQQFqQf4DcSJVQf4BIFVB/gFJGyJVNgIMIAUgUkH+AXFBAXIiUjYCTEEAIAVBwABqIAUgH7cgNqEiMiAyoiAdtyAxoSIyIDKioCA1tyBBoSIyIDKioCBStyBAoSIyIDKioCAKtyA2oSI2IDaiIB63IDGhIjEgMaKgICC3IEGhIjEgMaKgIFW3IEChIjEgMaKgYxv9AAMA/QsDyImAgABEAAAAAAAAAAAhMUQAAAAAAAAAACE2AkBBACsD4JqAgAAiQEQAAAAAAAAAAGUNAEQAAAAAAOBvQCE2IEBEAAAAAADgb0BmDQAgQCE2CyAFIDb8AiIKQf4BcUEBciIfNgJAIAUgCkEBakH+A3EiCkH+ASAKQf4BSRsiCjYCAAJAQQArA+iagIAAIkBEAAAAAAAAAABlDQBEAAAAAADgb0AhMSBARAAAAAAA4G9AZg0AIEAhMQsgBSAx/AIiHkH+AXFBAXIiHTYCRCAFIB5BAWpB/gNxIh5B/gEgHkH+AUkbIh42AgREAAAAAAAAAAAhQEQAAAAAAAAAACFBAkBBACsD8JqAgAAiMkQAAAAAAAAAAGUNAEQAAAAAAOBvQCFBIDJEAAAAAADgb0BmDQAgMiFBCyAFIEH8AiIgQf4BcUEBciI1NgJIIAUgIEEBakH+A3EiIEH+ASAgQf4BSRsiIDYCCAJAQQArA/iagIAAIjJEAAAAAAAAAABlDQBEAAAAAADgb0AhQCAyRAAAAAAA4G9AZg0AIDIhQAsgBSBA/AIiUkEBakH+A3EiVUH+ASBVQf4BSRsiVTYCDCAFIFJB/gFxQQFyIlI2AkxBACAFQcAAaiAFIB+3IDahIjIgMqIgHbcgMaEiMiAyoqAgNbcgQaEiMiAyoqAgUrcgQKEiMiAyoqAgCrcgNqEiNiA2oiAetyAxoSIxIDGioCAgtyBBoSIxIDGioCBVtyBAoSIxIDGioGMb/QADAP0LA9iJgIAAQQAoAsyJgIAAIQoCQEEAKALIiYCAACIfQQAoAriIgIAARw0AIApBACgCvIiAgABHDQBBACgC0ImAgABBACgCwIiAgABHDQBBACgC1ImAgABBACgCxIiAgABHDQBBACgC2ImAgABBACgCyIiAgABHDQBBACgC3ImAgABBACgCzIiAgABHDQBBACgC4ImAgABBACgC0IiAgABHDQBBACgC5ImAgABBACgC1IiAgABGDQELQQ9BgAJBACgCxImAgAAiVSgCACJiQQRGIlMbIVAgCkEGdEEgciFcIB9BBnRBIHIhVkEAKALUiYCAACIeQQZ0QSByIVdBACgC5ImAgAAgHmsiHUH//wNxIVhBACgC0ImAgAAiIEEGdEEgciFZQQAoAuCJgIAAICBrIjVB//8DcSFaQQAoAtyJgIAAIAprIk1B//8DcSFbQQAoAtiJgIAAIB9rIlJB//8DcSFUAkACQCAdIB1sIDUgNWwgTSBNbCBSIFJsampqIlENAEMAAAAAIV0MAQsgULcgUbejtiFdCyBc/REhXiBW/REhXyBX/REhYCBY/REhEiBZ/REhYyBa/REhDCBb/REhDyBU/REhEyAK/REhFCAf/REhFSAe/REhFiAg/REhF0EAIQpBACgCsImAgAAiNUEGdEHwloCAAGohH0EAKAK0iYCAACJNQQZ0QfCWgIAAaiEeQQAoAriJgIAAIlJBBnRB8JaAgABqIR1BACgCvImAgAAiXEEGdEHwloCAAGohICBQ/REhCCBd/RMhHP0MAAAAAAAAAAAAAAAAAAAAACIJIQcDQCAFIApqIBwgICAKav0ABAAgFv2xASAS/boBIB0gCmr9AAQAIBf9sQEgDP26ASAeIApq/QAEACAU/bEBIA/9ugEgHyAKav0ABAAgFf2xASAT/boB/a4B/a4B/a4B/foB/eYBIA395AEiCyAO/eQB/fgBIAn9uAEgCP22ASIR/QsEACARIAsgEP3kAf34ASAJ/bgBIAj9tgH9USAH/VAhByAKQRBqIgpBwABHDQALAkACQCAH/VNFDQBBsImAgAAgURCDgICAAEEAKAK8iYCAACFcQQAoAriJgIAAIVJBACgCtImAgAAhTUEAKAKwiYCAACE1QQAoAsSJgIAAIVUMAQsCQCBTDQAgBf0ABAAgBf0ABBD9hQEhBwJAAkAgYkECRiIKDQAgB/0MEgASABIAEgASABIAEgASAP0x/QwBAAEAAQABAAEAAQABAAEA/U4gB/0MNgA2ADYANgA2ADYANgA2AP0x/ZEBIAf9DFoAWgBaAFoAWgBaAFoAWgD9Mf2RASAH/QyAAIAAgACAAIAAgACAAIAA/TH9kQEgB/0MpgCmAKYApgCmAKYApgCmAP0x/ZEBIQj9DO4A7gDuAO4A7gDuAO4A7gAhCf0MygDKAMoAygDKAMoAygDKACELDAELIAf9DCoAKgAqACoAKgAqACoAKgD9Mf0MAQABAAEAAQABAAEAAQABAP1OIQj9DNYA1gDWANYA1gDWANYA1gAhCf0MgACAAIAAgACAAIAAgACAACELC0EAIAggByAL/TH9kQEgByAJ/TH9kQEiB/2qAf0LBICKgIAAQQAgB/2pAf0LBPCJgIAAIAX9AAQgIAX9AAQw/YUBIQcCQAJAIAoNACAH/QwSABIAEgASABIAEgASABIA/TH9DAEAAQABAAEAAQABAAEAAQD9TiAH/Qw2ADYANgA2ADYANgA2ADYA/TH9kQEgB/0MWgBaAFoAWgBaAFoAWgBaAP0x/ZEBIAf9DIAAgACAAIAAgACAAIAAgAD9Mf2RASAH/QymAKYApgCmAKYApgCmAKYA/TH9kQEhCP0M7gDuAO4A7gDuAO4A7gDuACEJ/QzKAMoAygDKAMoAygDKAMoAIQsMAQsgB/0MKgAqACoAKgAqACoAKgAqAP0x/QwBAAEAAQABAAEAAQABAAEA/U4hCP0M1gDWANYA1gDWANYA1gDWACEJ/QyAAIAAgACAAIAAgACAAIAAIQsLQQAgCCAHIAv9Mf2RASAHIAn9Mf2RASIH/aoB/QsEoIqAgABBACAH/akB/QsEkIqAgAAMAQtBACAF/QAEAP0LBPCJgIAAQQAgKP0ABAD9CwSgioCAAEEAIAVBIGr9AAQA/QsEkIqAgABBACAFQRBq/QAEAP0LBICKgIAAC0EAQQAoAryJgIAAQQZ0IgpBoJeAgABq/QAEACBVQRBq/QAEACIHQQD9AASgioCAACBh/VD9DiIIIBL9ugEgYP2uAUEG/a0B/bEBIAb9TiIJIAn9ugFBACgCuImAgABBBnQiH0Ggl4CAAGr9AAQAIAggDP26ASBj/a4BQQb9rQH9sQEgBv1OIgkgCf26AUEAKAK0iYCAAEEGdCIeQaCXgIAAav0ABAAgCCAP/boBIF79rgFBBv2tAf2xASAG/U4iCSAJ/boBQQAoArCJgIAAQQZ0QaCXgIAAav0ABAAgCCAT/boBIF/9rgFBBv2tAf2xASAG/U4iCCAI/boBIApBkJeAgABq/QAEACAHQQD9AASQioCAACBh/VD9DiIIIBL9ugEgYP2uAUEG/a0B/bEBIAb9TiIJIAn9ugEgH0GQl4CAAGr9AAQAIAggDP26ASBj/a4BQQb9rQH9sQEgBv1OIgkgCf26ASAeQZCXgIAAav0ABAAgCCAP/boBIF79rgFBBv2tAf2xASAG/U4iCSAJ/boBIDVBBnQiCkGQl4CAAGr9AAQAIAggE/26ASBf/a4BQQb9rQH9sQEgBv1OIgggCP26ASBcQQZ0Ih9BgJeAgABq/QAEACAHQQD9AASAioCAACBh/VD9DiIIIBL9ugEgYP2uAUEG/a0B/bEBIAb9TiIJIAn9ugEgUkEGdCIeQYCXgIAAav0ABAAgCCAM/boBIGP9rgFBBv2tAf2xASAG/U4iCSAJ/boBIE1BBnQiHUGAl4CAAGr9AAQAIAggD/26ASBe/a4BQQb9rQH9sQEgBv1OIgkgCf26ASAKQYCXgIAAav0ABAAgCCAT/boBIF/9rgFBBv2tAf2xASAG/U4iCCAI/boBIB9B8JaAgABq/QAEACAHQQD9AATwiYCAACBh/VD9DiIHIBL9ugEgYP2uAUEG/a0B/bEBIAb9TiIIIAj9ugEgHkHwloCAAGr9AAQAIAcgDP26ASBj/a4BQQb9rQH9sQEgBv1OIgggCP26ASAdQfCWgIAAav0ABAAgByAP/boBIF79rgFBBv2tAf2xASAG/U4iCCAI/boBIApB8JaAgABq/QAEACAHIBP9ugEgX/2uAUEG/a0B/bEBIAb9TiIGIAb9ugH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgH9rgEiBiAGIAb9DQgJCgsMDQ4PAAECAwQFBgf9rgEiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9rgEiBv1aArCKgIAAACAG/RsAIgogTCAKIExIIgobIUxBsImAgABBoIiAgAAgChshTQsCQAJAAkACQCBMQYEBSA0AIDcgQqEgTLdEMzMzMzMz4z+iZEUNAEEAIR9BACsDuIuAgAAhMQJAAkBBACsDkIuAgAAiQEQAAAAAAAAAAGUiHkUNAEF/IQpEAAAAAAAA8L8hQQwBC0QAAAAAAAAAACE2AkAgMUQAAAAAAAAAAGRFDQBBACsDmIuAgAAiNiA2oiBAIDGioyI2RAAAAAAAAAAAIDZEAAAAAAAAAABkGyE2CwJAQQArA+CLgIAAIkFEAAAAAAAAAABkRQ0AQQArA6CLgIAAIkIgQqIgQCBBoqMiQSA2IEEgNmQbITYLAkBBACsDiIyAgAAiQUQAAAAAAAAAAGRFDQBBACsDqIuAgAAiQiBCoiBAIEGioyJBIDYgQSA2ZBshNgsgQEQAAAAAAADwPyA2oaIiNkQAAAAAAADwvyA2RAAAAAAAAPC/ZCIKGyFBQQBBfyAKGyEKQQEhHwsCQAJAIDFEAAAAAAAAAABlRQ0AQQArA+CLgIAAITYMAQtEAAAAAAAAAAAhQgJAIEBEAAAAAAAAAABkRQ0AQQArA7CLgIAAIjYgNqIgQCAxoqMiNkQAAAAAAAAAACA2RAAAAAAAAAAAZBshQgsCQEEAKwPgi4CAACI2RAAAAAAAAAAAZEUNAEEAKwPAi4CAACIyIDKiIDEgNqKjIjIgQiAyIEJkGyFCCwJAQQArA4iMgIAAIjJEAAAAAAAAAABkRQ0AQQArA8iLgIAAIjMgM6IgMSAyoqMiMiBCIDIgQmQbIUILIDFEAAAAAAAA8D8gQqGiIkIgQSBCIEFkIh0bIUFBASAKIB0bIQogH0EBaiEfCwJAAkAgNkQAAAAAAAAAAGVFDQBBACsDiIyAgAAhQgwBC0QAAAAAAAAAACEyAkAgQEQAAAAAAAAAAGRFDQBBACsD0IuAgAAiQiBCoiBAIDaioyJCRAAAAAAAAAAAIEJEAAAAAAAAAABkGyEyCwJAIDFEAAAAAAAAAABkRQ0AQQArA9iLgIAAIkIgQqIgMSA2oqMiQiAyIEIgMmQbITILAkBBACsDiIyAgAAiQkQAAAAAAAAAAGRFDQBBACsD6IuAgAAiMyAzoiA2IEKioyIzIDIgMyAyZBshMgsgNkQAAAAAAADwPyAyoaIiMiBBIDIgQWQiHRshQUECIAogHRshCiAfQQFqIR8LAkAgQkQAAAAAAAAAAGUNAEQAAAAAAAAAACEyAkAgQEQAAAAAAAAAAGRFDQBBACsD8IuAgAAiMiAyoiBAIEKioyIyRAAAAAAAAAAAIDJEAAAAAAAAAABkGyEyCwJAIDFEAAAAAAAAAABkRQ0AQQArA/iLgIAAIjMgM6IgMSBCoqMiMyAyIDMgMmQbITILAkAgNkQAAAAAAAAAAGRFDQBBACsDgIyAgAAiMyAzoiA2IEKioyIzIDIgMyAyZBshMgtBAyAKIEJEAAAAAAAA8D8gMqGiIEFkGyEKIB9BAWohHwsgH0ECSQ0AAkAgTEGBCkkNACAADQQLIAVBAEEDIAobIh82AgAgBUEDQQIgCkECRhsiHTYCCCAFQQNBASAKQQFGGyIgNgIEQcCfgIAAQdCggIAAIAogCkEFdCIeQYCZgIAAav0ABAAiByAeQZCZgIAAav0ABAAiCP2XASIGIAYgBv0NCAkKCwwNDg8AAQIDBAUGB/2XASIGIAYgBv0NBAUGBwABAgMMDQ4PCAkKC/2XASIGIAZBEP2tAf2XAf0ZACAHIAj9mQEiBiAGIAb9DQgJCgsMDQ4PAAECAwQFBgf9mQEiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9mQEiBiAGQRD9rQH9mQH9GQBBoIyAgABBABCFgICAACEeIB8gICAdIApEAAAAAAAAAAAQgoCAgAAgHyAgIB0gChCGgICAAEGAm4CAAEGQnICAAEGgjICAAEHwlICAACAFEIeAgIAAIR8gCkEBakEAIApBA0gbISACQCAeKAKAASI1IB8oAoABIlJqIh0gTCAdIExIIh0bIkxBgQ9IDQBB4KGAgABB8KKAgAAgCiAeKAIYIB4oAihBoIyAgABB0JCAgAAgUiA1SiI1G0HwkoCAABCFgICAACEKQQAgHygCGLc5A8CagIAAQQAgHygCKLc5A+CagIAAQQAgH0EcaigCALc5A8iagIAAQQAgH0EsaigCALc5A+iagIAAQQAgH0EgaigCALc5A9CagIAAQQAgH0EwaigCALc5A/CagIAAQaCdgIAAQbCegIAAQdCQgIAAQaCMgIAAIDUbQfCQgIAAIAUQh4CAgAAhUiAKKAKAASBSKAKAAWogTEgNAwsgHQ0BCyBNEISAgIAADAQLICBBBnRBIHIgHyAeQQdBCBCIgICAAAwDCyAgQQV0IDVBB3RyQRByIFIgCkEFQQYQiICAgAAMAgsgTRCEgICAAEQAAAAAAADwfyFBAkAgHg0AQQNBAUECQQBEAAAAAAAAAAAQgoCAgAAgNyBAoUEAKwOAmoCAACI2IDZBACsDiIyAgAAiQqJBACsDkJqAgAAiQUEAKwP4i4CAAKKgQQArA6CagIAAIjJBACsDgIyAgACioKIgQSA2QQArA8iLgIAAoiBBQQArA7iLgIAAIjGioCAyQQArA8CLgIAAoqCioCAyIDZBACsD6IuAgACiIEFBACsD2IuAgACioCAyQQArA+CLgIAAIjaioKKgIkGhIEAgQaBEuB6F61G4nj+ioCJARAAAAAAAAPB/IEBEAAAAAAAA8H9jGyFBC0EAIQoCQCAxRAAAAAAAAAAAZQ0AQQBBA0ECQQFEAAAAAAAAAAAQgoCAgAAgNyAxoUEAKwOAmoCAACI2IDZBACsDkIuAgACiQQArA5CagIAAIkBBACsDqIuAgACioEEAKwOgmoCAACIyQQArA6CLgIAAoqCiIEAgNkEAKwPwi4CAAKIgQEEAKwOIjICAACJCoqAgMkEAKwOAjICAAKKgoqAgMiA2QQArA9CLgIAAoiBAQQArA+iLgIAAoqAgMkEAKwPgi4CAACI2oqCioCJAoSAxIECgRLgehetRuJ4/oqAiMSBBIDEgQWMiChshQQsCQCA2RAAAAAAAAAAAZQ0AQQBBAUEDQQJEAAAAAAAAAAAQgoCAgAAgNyA2oUEAKwOAmoCAACIxIDFBACsDkIuAgACiQQArA5CagIAAIkBBACsDmIuAgACioEEAKwOgmoCAACIyQQArA6iLgIAAoqCiIEAgMUEAKwOwi4CAAKIgQEEAKwO4i4CAAKKgIDJBACsDyIuAgACioKKgIDIgMUEAKwPwi4CAAKIgQEEAKwP4i4CAAKKgIDJBACsDiIyAgAAiQqKgoqAiMaEgNiAxoES4HoXrUbieP6KgIjEgQSAxIEFjIh8bIUFBAiAKIB8bIQoLAkAgQkQAAAAAAAAAAGUNAEEAQQFBAkEDRAAAAAAAAAAAEIKAgIAAQQMgCiA3IEKhQQArA4CagIAAIjEgMUEAKwOQi4CAAKJBACsDkJqAgAAiNkEAKwOYi4CAAKKgQQArA6CagIAAIkBBACsDoIuAgACioKIgNiAxQQArA7CLgIAAoiA2QQArA7iLgIAAoqAgQEEAKwPAi4CAAKKgoqAgQCAxQQArA9CLgIAAoiA2QQArA9iLgIAAoqAgQEEAKwPgi4CAAKKgoqAiMaEgQiAxoES4HoXrUbieP6KgIEFjGyEKCyAFQQBBAyAKGyIfNgIAIAVBA0ECIApBAkYbIh42AgggBUEDQQEgCkEBRhsiHTYCBEHAn4CAAEHQoICAACAKIApBBXQiIEGAmYCAAGr9AAQAIgcgIEGQmYCAAGr9AAQAIgj9lwEiBiAGIAb9DQgJCgsMDQ4PAAECAwQFBgf9lwEiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9lwEiBiAGQRD9rQH9lwH9GQAiICAHIAj9mQEiBiAGIAb9DQgJCgsMDQ4PAAECAwQFBgf9mQEiBiAGIAb9DQQFBgcAAQIDDA0ODwgJCgv9mQEiBiAGQRD9rQH9mQH9GQAiNUGgjICAAEEAEIWAgIAAIU0gHyAdIB4gCkQAAAAAAAAAABCCgICAACAfIB0gHiAKEIaAgIAAQYCbgIAAQZCcgIAAQaCMgIAAQfCUgIAAIAUQh4CAgAAhHyAKQQFqQQAgCkEDSRshHgJAIE0oAoABIB8oAoABaiIdIExODQAgHkEGdEEgciAfIE1BB0EIEIiAgIAAIB0hTAtB4KGAgABB8KKAgAAgCiAgIDVBoIyAgABB8JKAgAAQhYCAgAAhHUGApICAAEGQpYCAACAKICAgNUHQkICAAEHwkoCAABCFgICAACEKQQAgHygCGLc5A8CagIAAQQAgHygCKLc5A+CagIAAQQAgH0EcaigCALc5A8iagIAAQQAgH0EsaigCALc5A+iagIAAQQAgH0EgaigCALc5A9CagIAAQQAgH0EwaigCALc5A/CagIAAQaCdgIAAQbCegIAAQdCQgIAAQfCQgIAAIAUQh4CAgAAhIAJAIB0oAoABICAoAoABaiI1IExODQAgHkEFdEGQAXIgICAdQQVBBhCIgICAACA1IUwLQQAgHygCGLc5A8CagIAAQQAgHygCKLc5A+CagIAAQQAgHygCHLc5A8iagIAAQQAgHygCLLc5A+iagIAAQQAgHygCILc5A9CagIAAQQAgHygCMLc5A/CagIAAQaCdgIAAQbCegIAAQaCMgIAAQfCQgIAAIAUQh4CAgAAhHyAKKAKAASAfKAKAAWogTE4NASAeQQV0QRByIB8gCkEFQQYQiICAgAAMAQtEAAAAAAAAAAAhMUQAAAAAAAAAACE2AkBBACsD8IqAgAAiQEQAAAAAAAAAAGUNAEQAAAAAAOBvQCE2IEBEAAAAAADgb0BmDQAgQCE2CyAFIDb8AiIKQf4BcUEBciIfNgJAIAUgCkEBakH+A3EiCkH+ASAKQf4BSRsiCjYCAAJAQQArA/iKgIAAIkBEAAAAAAAAAABlDQBEAAAAAADgb0AhMSBARAAAAAAA4G9AZg0AIEAhMQsgBSAx/AIiHkH+AXFBAXIiHTYCRCAFIB5BAWpB/gNxIh5B/gEgHkH+AUkbIh42AgREAAAAAAAAAAAhQEQAAAAAAAAAACFBAkBBACsDgIuAgAAiQkQAAAAAAAAAAGUNAEQAAAAAAOBvQCFBIEJEAAAAAADgb0BmDQAgQiFBCyAFIEH8AiIgQf4BcUEBciI1NgJIIAUgIEEBakH+A3EiIEH+ASAgQf4BSRsiIDYCCAJAQQArA4iLgIAAIkJEAAAAAAAAAABlDQBEAAAAAADgb0AhQCBCRAAAAAAA4G9AZg0AIEIhQAsgBSBA/AIiTEEBakH+A3EiTUH+ASBNQf4BSRsiTTYCDCAFIExB/gFxQQFyIkw2AkxBACAFQcAAaiAFIB+3IDahIkIgQqIgHbcgMaEiQiBCoqAgNbcgQaEiQiBCoqAgTLcgQKEiQiBCoqAgCrcgNqEiNiA2oiAetyAxoSIxIDGioCAgtyBBoSIxIDGioCBNtyBAoSIxIDGioGMb/QADAP0LA7iIgIAAQQD9DAAAAAAAAAAAAAAAAAAAAAAiBv0LBICJgIAAQQAgBv0LBPCIgIAAQQAgBv0LBOCIgIAAQQAgBv0LBJCJgIAAQQBBAP0AA7iIgIAA/QsDyIiAgABBoIiAgAAQhICAgAALIBshCSAYIQggGiEHIBkhBgsgBEEAKQOQjICAADcAACAEQQApA5iMgIAANwAIIARBEGohBCAwQQFqIjAgIkcNAAsgKUEBaiIpICFHDQALCyAFQdAAaiSAgICAAAueBgcBfAF/AXwBfwF8AX8PfCADQQV0IANBA3QiA2pBkIuAgABqKwMAIASiIQUgAkEFdEGQi4CAAGoiBiADaisDACAEoiEHIAFBBXRBkIuAgABqIgggA2orAwAgBKIhCSAAQQV0QZCLgIAAaiIKIANqKwMAIASiIQsgBiACQQN0IgNqKwMAIQwgCCADaisDACENIAogA2orAwAhDiAKIAFBA3QiA2orAwAhBAJAAkAgCiAAQQN0aisDACIPIAggA2orAwAiEGZFDQAgDyAMZkUNACALIREgDiESIAQhEyAPIRQgDyAFZg0BCwJAIBAgDGZFDQAgCSERIA0hEiAQIRMgBCEUIBAgBWYNAQsgDiALIAwgBWYiAxshFCANIAkgAxshEyAMIAcgAxshEiAHIAUgAxshEQtBACAJIAUgEaIgByASoiAJIBOiIAsgFKKgoKAiFUQAAAAAAADwPyALIBGiIA4gEqIgBCAToiAPIBSioKCgIhaZIhcgCSARoiANIBKiIBAgE6IgBCAUoqCgoCIYmSIZIBcgGWQbIhcgByARoiAMIBKiIA0gE6IgDiAUoqCgoCITmSIRIBWZIhIgESASZBsiESAXIBFkGyIRo0QAAAAAAADwPyARRAAAAAAAAAAAYhsiEaIiEqIgDSATIBGiIhOiIBAgGCARoiIUoiAEIBYgEaIiEaKgoKAiEEQAAAAAAADwPyALIBKiIA4gE6IgBCAUoiAPIBGioKCgIg+ZIgQgEJkiECAEIBBkGyIEIAcgEqIgDCAToiANIBSiIA4gEaKgoKAiDZkiDiAFIBKiIAcgE6IgCSAUoiALIBGioKCgIgmZIgsgDiALZBsiCyAEIAtkGyIEo0QAAAAAAADwPyAERAAAAAAAAAAAYhsiBKIiC0QAAAAAAADwPyAJIASiIg4gDqIgDSAEoiIJIAmiIAsgC6IgDyAEoiILIAuioKCgnyIEo0QAAAAAAADwPyAERAAAAAAAAAAAYhsiBKI5A5CagIAAQQAgCyAEojkDgJqAgABBACAJIASiOQOgmoCAAEEAIA4gBKI5A7CagIAAC9QZAwZ/BnwLeyOAgICAAEEQayECAkACQAJAIAAoAhAiA0EBSA0AQQAhBAJAAkAgA0EESQ0AIABBKGohBSACIQYgA0H8////B3EiBCEHA0AgBiAF/QACACAFQXBq/QACAP2xAf0LBAAgBkEQaiEGIAVBEGohBSAHQXxqIgcNAAsgAyAERg0BCyADIARrIQcgBEECdCIGIABqQShqIQUgAiAGaiEGA0AgBiAFKAIAIAVBcGooAgBrNgIAIAVBBGohBSAGQQRqIQYgB0F/aiIHDQALCwJAIANBBEcNAAJAAkAgAQ0ARAAAAAAAAAAAIQgMAQtEAAAAAAAALkAgAbejIQgLIAggAigCALeiIgkgACgCGLeiIAggAigCBLeiIgogAEEcaigCALeioCAIIAIoAgi3oiILIABBIGooAgC3oqAhDCAIIAIoAgwiBbeiIQ0CQEEAKALgioCAAEUgBUEAR3IiBkEBRw0AIAwgDSAAQSRqKAIAt6KgIQwLIABBwABqIQdEAAAAAAAA4D8gDKEhDCAAKAIIQQZ0QfCWgIAAaiECIAAoAgRBBnRB8JaAgABqIQMgACgCAEEGdEHwloCAAGohAUEAIQUDQCAJIAEgBWooAgC3oiAKIAMgBWooAgC3oqAgCyACIAVqKAIAt6KgIQgCQCAGRQ0AIAggDSAFIAAoAgxBBnRqQfCWgIAAaigCALeioCEICyAHIAVqQQBEAAAAAAAALkAgDCAIoCIIIAhEAAAAAAAALkBmG/wCIAhEAAAAAAAAAABjGzYCACAFQQRqIgVBwABHDQAMBAsLIAAoAhQoAgBBfmohBSADQQFHDQEgBUGBAmxBwIyAgABqIQVEAAAAAAAAAAAhCAJAIAIoAgAiBkUNAEQAAAAAAABwQCAGt6MhCAsgAEHAAGogBUEARAAAAAAAAHBAIAggACgCAEEGdCIGQfCWgIAAaigCACAAKAIYIgdrt6JEAAAAAAAA4D+gIgkgCUQAAAAAAABwQGYb/AIgCUQAAAAAAAAAAGMbai0AADYCACAAIAVBAEQAAAAAAABwQCAIIAZB9JaAgABqKAIAIAdrt6JEAAAAAAAA4D+gIgkgCUQAAAAAAABwQGYb/AIgCUQAAAAAAAAAAGMbai0AADYCRCAAIAVBAEQAAAAAAABwQCAIIAZB+JaAgABqKAIAIAdrt6JEAAAAAAAA4D+gIgkgCUQAAAAAAABwQGYb/AIgCUQAAAAAAAAAAGMbai0AADYCSCAAIAVBAEQAAAAAAABwQCAIIAZB/JaAgABqKAIAIAdrt6JEAAAAAAAA4D+gIgkgCUQAAAAAAABwQGYb/AIgCUQAAAAAAAAAAGMbai0AADYCTCAAQdAAaiAFQQBEAAAAAAAAcEAgCCAGQYCXgIAAaigCACAHa7eiRAAAAAAAAOA/oCIJIAlEAAAAAAAAcEBmG/wCIAlEAAAAAAAAAABjG2otAAA2AgAgACAFQQBEAAAAAAAAcEAgCCAGQYSXgIAAaigCACAHa7eiRAAAAAAAAOA/oCIJIAlEAAAAAAAAcEBmG/wCIAlEAAAAAAAAAABjG2otAAA2AlQgACAFQQBEAAAAAAAAcEAgCCAGQYiXgIAAaigCACAHa7eiRAAAAAAAAOA/oCIJIAlEAAAAAAAAcEBmG/wCIAlEAAAAAAAAAABjG2otAAA2AlggACAFQQBEAAAAAAAAcEAgCCAGQYyXgIAAaigCACAHa7eiRAAAAAAAAOA/oCIJIAlEAAAAAAAAcEBmG/wCIAlEAAAAAAAAAABjG2otAAA2AlwgAEHgAGogBUEARAAAAAAAAHBAIAggBkGQl4CAAGooAgAgB2u3okQAAAAAAADgP6AiCSAJRAAAAAAAAHBAZhv8AiAJRAAAAAAAAAAAYxtqLQAANgIAIAAgBUEARAAAAAAAAHBAIAggBkGUl4CAAGooAgAgB2u3okQAAAAAAADgP6AiCSAJRAAAAAAAAHBAZhv8AiAJRAAAAAAAAAAAYxtqLQAANgJkIAAgBUEARAAAAAAAAHBAIAggBkGYl4CAAGooAgAgB2u3okQAAAAAAADgP6AiCSAJRAAAAAAAAHBAZhv8AiAJRAAAAAAAAAAAYxtqLQAANgJoIAAgBUEARAAAAAAAAHBAIAggBkGcl4CAAGooAgAgB2u3okQAAAAAAADgP6AiCSAJRAAAAAAAAHBAZhv8AiAJRAAAAAAAAAAAYxtqLQAANgJsIABB8ABqIAVBAEQAAAAAAABwQCAIIAZBoJeAgABqKAIAIAdrt6JEAAAAAAAA4D+gIgkgCUQAAAAAAABwQGYb/AIgCUQAAAAAAAAAAGMbai0AADYCACAAIAVBAEQAAAAAAABwQCAIIAZBpJeAgABqKAIAIAdrt6JEAAAAAAAA4D+gIgkgCUQAAAAAAABwQGYb/AIgCUQAAAAAAAAAAGMbai0AADYCdCAAIAVBAEQAAAAAAABwQCAIIAZBqJeAgABqKAIAIAdrt6JEAAAAAAAA4D+gIgkgCUQAAAAAAABwQGYb/AIgCUQAAAAAAAAAAGMbai0AADYCeCAAIAVBAEQAAAAAAABwQCAIIAZBrJeAgABqKAIAIAdrt6JEAAAAAAAA4D+gIgggCEQAAAAAAABwQGYb/AIgCEQAAAAAAAAAAGMbai0AADYCfA8LIAAoAhQoAgBBfmohBQsCQAJAIAENAEQAAAAAAAAAACEIDAELRAAAAAAAAHBAIAG3oyEICyAAQcAAaiAFQYECbEHAjICAAGoiBf0MAAAAAAAAAAAAAAAAAAAAACIORAAAAAAAAOA/IAggAigCBCIHIABBHGooAgBsIAIoAgAiAyAAKAIYbGogAigCCCIBIABBIGooAgBsareiof0UIg8gCP0UIhAgACgCBEEGdCIGQfCWgIAAav0ABAAgB/0RIhH9tQEgACgCAEEGdCIHQfCWgIAAav0ABAAgA/0RIhL9tQH9rgEgACgCCEEGdCICQfCWgIAAav0ABAAgAf0RIhP9tQH9rgEiFP3+Af3yAf3wASIV/QwAAAAAAABwQAAAAAAAAHBAIhb99gEiF/0hAPwC/REgF/0hAfwC/RwBIA8gECAUIA/9DQgJCgsMDQ4PAAECAwABAgP9/gH98gH98AEiFyAW/fYBIhT9IQD8Av0cAiAU/SEB/AL9HAMgFf0MAAAAAAAAAAAAAAAAAAAAACIU/UkgFyAU/Un9DQABAgMICQoLEBESExgZGhv9UiIV/RsDaiAFIBX9GwJqIAUgFf0bAWogBSAV/RsAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQH9CwIAIABB0ABqIAUgDiAPIBAgBkGAl4CAAGr9AAQAIBH9tQEgB0GAl4CAAGr9AAQAIBL9tQH9rgEgAkGAl4CAAGr9AAQAIBP9tQH9rgEiFf3+Af3yAf3wASIXIBb99gEiGP0hAPwC/REgGP0hAfwC/RwBIA8gECAVIA/9DQgJCgsMDQ4PAAECAwABAgP9/gH98gH98AEiFSAW/fYBIhj9IQD8Av0cAiAY/SEB/AL9HAMgFyAU/UkgFSAU/Un9DQABAgMICQoLEBESExgZGhv9UiIV/RsDaiAFIBX9GwJqIAUgFf0bAWogBSAV/RsAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQH9CwIAIABB4ABqIAUgDiAPIBAgBkGQl4CAAGr9AAQAIBH9tQEgB0GQl4CAAGr9AAQAIBL9tQH9rgEgAkGQl4CAAGr9AAQAIBP9tQH9rgEiFf3+Af3yAf3wASIXIBb99gEiGP0hAPwC/REgGP0hAfwC/RwBIA8gECAVIA/9DQgJCgsMDQ4PAAECAwABAgP9/gH98gH98AEiFSAW/fYBIhj9IQD8Av0cAiAY/SEB/AL9HAMgFyAU/UkgFSAU/Un9DQABAgMICQoLEBESExgZGhv9UiIV/RsDaiAFIBX9GwJqIAUgFf0bAWogBSAV/RsAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQH9CwIAIABB8ABqIAUgDiAPIBAgBkGgl4CAAGr9AAQAIBH9tQEgB0Ggl4CAAGr9AAQAIBL9tQH9rgEgAkGgl4CAAGr9AAQAIBP9tQH9rgEiEf3+Af3yAf3wASISIBb99gEiE/0hAPwC/REgE/0hAfwC/RwBIA8gECARIA/9DQgJCgsMDQ4PAAECAwABAgP9/gH98gH98AEiDyAW/fYBIhD9IQD8Av0cAiAQ/SEB/AL9HAMgEiAU/UkgDyAU/Un9DQABAgMICQoLEBESExgZGhv9UiIP/RsDaiAFIA/9GwJqIAUgD/0bAWogBSAP/RsAav0HAAD9VAAAAf1UAAAC/VQAAAP9iQH9qQH9CwIACwvzBgUBewN/CH4CewF/AkACQCAAQcAAav0ABAAiAf0bACAAQRRqKAIAKAIAIgJBf2oiA3UiBA0AIABBMGooAgBBAXWsIgVCFoggAEEsaigCAEEBdawiBkIkiCAAKAIoQQF1rCIHQjKIIAAoAhhBAXWsIghCOYiEIABBHGooAgBBAXWsIglCK4iEhCAAQSBqKAIAQQF1rCIKQh2IhIQgAEEkaigCAEEBdawiC0IPiIQhDCAIQgeGIAdCDoaEIAlCFYaEIAZCHIaEIApCI4aEIAVCKoaEIAtCMYaEQsAAhCEGIABBNGooAgBBAXWsIQUMAQsCQCAEQQFGDQAgAEEwaigCAEEBdawiBkIWiCAAQSxqKAIAQQF1rCIHQiSIIAAoAihBAXWsIghCMoggCEI5iIQgB0IriISEIAZCHYiEhCAAQTRqKAIAQQF1rCIFQg+IhCEMIAhCB4YgCEIOhoQgB0IVhoQgB0IchoQgBkIjhoQgBkIqhoQgBUIxhoRCwACEIQYMAQsgAEEgaigCAEEBdawiBUIWiCAAQRxqKAIAQQF1rCIGQiSIIAAoAhhBAXWsIgdCMoggACgCKEEBdawiCEI5iIQgAEEsaigCAEEBdawiCUIriISEIABBMGooAgBBAXWsIgpCHYiEhCAAQTRqKAIAQQF1rCILQg+IhCEMIAhCB4YgB0IOhoQgCUIVhoQgBkIchoQgCkIjhoQgBUIqhoQgC0IxhoRCwACEIQYgAEEkaigCAEEBdawhBQtBACAAQShBGCAEG2o1AgBCP4YgBUI4hiAGhIQ3A5CMgIAAQQAgAEHQAGr9AAQAQX8gAnRBf3NBACAEG/0RIg39USIOIA5BIP3NASAC/csB/VAiDv0bAiACQQF0Ig90IA79GwByrSACQQJ0rYYgDSAB/VEiASABQSD9zQEgAv3LAf1QIgH9GwIgD3QgAf0bAHKthCAAQeAAav0ABAAgDf1RIgEgAUEg/c0BIAL9ywH9UCIB/RsCIA90IAH9GwByrSACQQN0rYaEIABB8ABq/QAEACAN/VEiDSANQSD9zQEgAv3LAf1QIg39GwIgD3QgDf0bAHKtIAJBDGythoQiBkIBiEJ/IAOthiIHgyAGIAdCf4WDhEIBhiAFQgiIIAyEIABBGEEoIARBAUYbajUCAEIBg4SENwOYjICAAAuLBwYBfwV7AX8CfAF/AnwgAUEBNgIQIABBATYCECABIAU2AhQgASACNgIAIAAgBTYCFCAAIAI2AgACQAJAIAYNACAAIAM2AhggAEEYaiEHDAELIAAgBiADai0AADYCGCAAQRhqIQcgBiAEai0AACEECyAAIAQ2AigCQAJAIABBARCJgICAAEEBSA0AIAAoAhRBEGr9AAQAIgggAEHQAGr9AAQA/QwAgICAAICAgACAgIAAgICAIgn9UP0OIgogCv26ASAIIAD9AARAIAn9UP0OIgsgC/26Af2uASAIIABB4ABq/QAEACAJ/VD9DiIMIAz9ugH9rgEgCCAAQfAAav0ABAAgCf1Q/Q4iCCAI/boB/a4BIgkgCSAJ/Q0ICQoLDA0ODwABAgMEBQYH/a4BIgkgCSAJ/Q0EBQYHAAECAwwNDg8ICQoL/a4B/RsAQQR0IAogC/2uASAM/a4BIAj9rgEiCSAJIAn9DQgJCgsMDQ4PAAECAwQFBgf9rgEiCSAJIAn9DQQFBgcAAQIDDA0ODwgJCgv9rgH9GwAiDSANbGsiBEGsAkgNAAJAIAAoAhAiAkEBSA0AIAwgCP2FASEJIAsgCv2FASEKRAAAAAAAAFBAIAS3oyEOIA23RAAAAAAAAFA/oiEPQcCagIAAIQQgACEFA0AgBCAFKAIAIgNBAnRB8JiAgABqKAIAIhC3RAAAAAAAALA/oiAPIA4gCSADQQV0IgNBkJmAgABq/QAEAP26ASAKIANBgJmAgABq/QAEAP26Af2uASIIIAggCP0NCAkKCwwNDg8AAQIDBAUGB/2uASIIIAggCP0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bAEEEdCAQIA1sa7eiIhGioSISOQMAIARBIGogESASoDkDACAFQQRqIQUgBEEIaiEEIAJBf2oiAg0ACwtBAEH/AUEAKwPAmoCAACIRRAAAAAAAAOA/oPwCIBFEAAAAAADgb0BmGyARRAAAAAAAAAAAZRshBAJAIAZFDQAgBiAEai0AACEECyABIAQ2AhhBAEH/AUEAKwPgmoCAACIRRAAAAAAAAOA/oPwCIBFEAAAAAADgb0BmGyARRAAAAAAAAAAAZRshBQJAIAZFDQAgBiAFai0AACEFCyABIAU2AigCQCAEIAcoAgBHDQAgBSAAKAIoRg0BCyABQQEQiYCAgAAgACgCgAFIDQELIAAhAQsgAQugBw0BfAF/AXwBfwF7An8BewJ/AXsBfAF/BHsEfEEAIABBA3RB8IqAgABqKwMAIgQgA0EGdCIFQfCWgIAAav0ABABBACsDsJqAgAAiBkQAAAAAAACQQKL8AiIHQf//A3H9ESII/boBIAJBBnQiCUHwloCAAGr9AAQAQQArA6CagIAARAAAAAAAAJBAovwCIgpB//8Dcf0RIgv9ugEgAUEGdCIMQfCWgIAAav0ABABBACsDkJqAgABEAAAAAAAAkECi/AIiDUH//wNx/REiDv26ASAAQQZ0IgBB8JaAgABq/QAEAEEAKwOAmoCAACIPRAAAAAAAAJBAovwCIhBB//8Dcf0RIhH9ugH9rgH9rgH9rgEiEiAFQYCXgIAAav0ABAAgCP26ASAJQYCXgIAAav0ABAAgC/26ASAMQYCXgIAAav0ABAAgDv26ASAAQYCXgIAAav0ABAAgEf26Af2uAf2uAf2uASIT/bgBIAVBkJeAgABq/QAEACAI/boBIAlBkJeAgABq/QAEACAL/boBIAxBkJeAgABq/QAEACAO/boBIABBkJeAgABq/QAEACAR/boB/a4B/a4B/a4BIhQgBUGgl4CAAGr9AAQAIAj9ugEgCUGgl4CAAGr9AAQAIAv9ugEgDEGgl4CAAGr9AAQAIA79ugEgAEGgl4CAAGr9AAQAIBH9ugH9rgH9rgH9rgEiC/24Af24ASIIIAggCP0NCAkKCwwNDg8AAQIDBAUGB/24ASIIIAggCP0NBAUGBwABAgMMDQ4PCAkKC/24Af0bALcgBCAQt6JEAAAAAAAAAACgIAFBA3RB8IqAgABqIgUrAwAgDbeioCACQQN0QfCKgIAAaisDACIVIAq3oqAgA0EDdEHwioCAAGorAwAiFiAHt6KgIhehRAAAAAAAAFA/oiIYIA+ioDkD4JqAgABBACAEIA8gEiAT/bYBIBQgC/22Af22ASIIIAggCP0NCAkKCwwNDg8AAQIDBAUGB/22ASIIIAggCP0NBAUGBwABAgMMDQ4PCAkKC/22Af0bALcgF6FEAAAAAAAAUD+iIheioDkDwJqAgABBACAFKwMAIgQgGEEAKwOQmoCAACIPoqA5A+iagIAAQQAgBCAXIA+ioDkDyJqAgABBACAVIBhBACsDoJqAgAAiBKKgOQPwmoCAAEEAIBUgFyAEoqA5A9CagIAAQQAgFiAYIAaioDkD+JqAgABBACAWIBcgBqKgOQPYmoCAAAu7BgYBfwV7AX8CfAJ/AnwgAUEDNgIQIABBAzYCECABIAQoAgAiBTYCACAAIAU2AgAgASAEKAIEIgU2AgQgACAFNgIEIAEgAjYCFCABIAQoAggiBDYCCCAAIAI2AhQgACAENgIIIAAgAxCKgICAAAJAAkAgAEEDEImAgIAAQQFIDQAgACgCFEEQav0ABAAiBiAAQdAAav0ABAD9DACAgIAAgICAAICAgACAgIAiB/1Q/Q4iCCAI/boBIAYgAP0ABEAgB/1Q/Q4iCSAJ/boB/a4BIAYgAEHgAGr9AAQAIAf9UP0OIgogCv26Af2uASAGIABB8ABq/QAEACAH/VD9DiIGIAb9ugH9rgEiByAHIAf9DQgJCgsMDQ4PAAECAwQFBgf9rgEiByAHIAf9DQQFBgcAAQIDDA0ODwgJCgv9rgH9GwBBBHQgCCAJ/a4BIAr9rgEgBv2uASIHIAcgB/0NCAkKCwwNDg8AAQIDBAUGB/2uASIHIAcgB/0NBAUGBwABAgMMDQ4PCAkKC/2uAf0bACILIAtsayIEQawCSA0AAkAgACgCECIFQQFIDQAgCiAG/YUBIQcgCSAI/YUBIQhEAAAAAAAAUEAgBLejIQwgC7dEAAAAAAAAUD+iIQ1BwJqAgAAhBCAAIQIDQCAEIAIoAgAiDkECdEHwmICAAGooAgAiD7dEAAAAAAAAsD+iIA0gDCAHIA5BBXQiDkGQmYCAAGr9AAQA/boBIAggDkGAmYCAAGr9AAQA/boB/a4BIgYgBiAG/Q0ICQoLDA0ODwABAgMEBQYH/a4BIgYgBiAG/Q0EBQYHAAECAwwNDg8ICQoL/a4B/RsAQQR0IA8gC2xrt6IiEKKhIhE5AwAgBEEgaiAQIBGgOQMAIAJBBGohAiAEQQhqIQQgBUF/aiIFDQALCyABIAMQioCAgAACQCABKAIYIAAoAhhHDQAgAUEcaigCACAAQRxqKAIARw0AIAFBIGooAgAgAEEgaigCAEcNACABKAIoIAAoAihHDQAgAUEsaigCACAAQSxqKAIARw0AIAFBMGooAgAgAEEwaigCAEYNAQsgAUEDEImAgIAAIAAoAoABSA0BCyAAIQELIAELohEGAXsEfwN+A38DewF+QQAgAUEoQRggAUHAAGr9AAQAIgX9GwAgAUEUaigCACgCACIGQX9qIgd1IggbaigCAEEIIANrIgl1rCIKQjiIIgs3A5iMgIAAQQAgCkIIhiAArIQiCjcDkIyAgAAgAUEYQSggCEEBRhtqKAIAIAl1rCEMIANBCGohDSACQRRqKAIAKAIAIQACQAJAAkAgA0E4SA0AIAwgA0FIaq2GIQwMAQtBACAKIAwgDa2GhCIKNwOQjICAACANRQ0BIAxBOCADa62IIQwLQQAgCyAMhCILNwOYjICAAAsgAUEsQRwgCBtqKAIAIAl1rCEMAkACQAJAIA0gA2oiDUHAAEgNACAMIA1BQGqthiEMDAELQQAgCiAMIA2thoQiCjcDkIyAgAAgDUUNASAMQcAAIA1rrYghDAtBACALIAyEIgs3A5iMgIAACyABQRxBLCAIQQFGG2ooAgAgCXWsIQwCQAJAAkAgDSADaiINQcAASA0AIAwgDUFAaq2GIQwMAQtBACAKIAwgDa2GhCIKNwOQjICAACANRQ0BIAxBwAAgDWutiCEMC0EAIAsgDIQiCzcDmIyAgAALIAJBwABqIQ4gAUEwQSAgCBtqKAIAIAl1rCEMAkACQAJAIA0gA2oiDUHAAEgNACAMIA1BQGqthiEMDAELQQAgCiAMIA2thoQiCjcDkIyAgAAgDUUNASAMQcAAIA1rrYghDAtBACALIAyEIgs3A5iMgIAACyAAQX9qIQ8gDv0ABAAhECABQSBBMCAIQQFGG2ooAgAgCXWsIQwCQAJAAkAgDSADaiIJQcAASA0AIAwgCUFAaq2GIQwMAQtBACAKIAwgCa2GhCIKNwOQjICAACAJRQ0BIAxBwAAgCWutiCEMC0EAIAsgDIQiCzcDmIyAgAALIAJBKEEYIBD9GwAgD3UiDRtqKAIAQQggBGsiDnWsIQwCQAJAAkAgCSADaiIDQT9KDQBBACAKIAwgA62GhCIKNwOQjICAACADRQ0CIAxBwAAgA2utiCEMDAELIAwgA0FAaq2GIQwLQQAgCyAMhCILNwOYjICAAAsgAkEYQSggDUEBRhtqKAIAIA51rCEMAkACQAJAIAMgBGoiA0HAAEgNACAMIANBQGqthiEMDAELQQAgCiAMIAOthoQiCjcDkIyAgAAgA0UNASAMQcAAIANrrYghDAtBACALIAyEIgs3A5iMgIAACyADIARqIQMCQAJAAkAgBkEDRw0AIAJB0ABq/QAEAEF/IAB0QX9zQQAgDRv9ESIR/VEiEiASQSD9zQEgAP3LAf1QIhL9GwIgAEEBdCIGdCAS/RsAcq0gAEECdK2GIBEgEP1RIhAgEEEg/c0BIAD9ywH9UCIQ/RsCIAZ0IBD9GwByrYQgAkHgAGr9AAQAIBH9USIQIBBBIP3NASAA/csB/VAiEP0bAiAGdCAQ/RsAcq0gAEEDdK2GhCACQfAAav0ABAAgEf1RIhAgEEEg/c0BIAD9ywH9UCIQ/RsCIAZ0IBD9GwByrSAAQQxsrYaEIgxCAYhCfyAPrYYiE4MgDCATQn+Fg4QhDAJAAkACQCADQT9KDQBBACAKIAwgA62GhCIKNwOQjICAACADRQ0CIAxBwAAgA2utiCEMDAELIAwgA0FAaq2GIQwLQQAgCyAMhCILNwOYjICAAAsgAUHQAGr9AAQAQQdBACAIG/0RIhD9USIRIBFBHf3NAf0M+P////j////4////+P///yIR/U79UCIS/RsCQQZ0IBL9GwByrUIMhiABQeAAav0ABAAgEP1RIhIgEkEd/c0BIBH9Tv1QIhL9GwJBBnQgEv0bAHKtQhiGhCABQfAAav0ABAAgEP1RIhIgEkEd/c0BIBH9Tv1QIhL9GwJBBnQgEv0bAHKtQiSGhCAQIAX9USIQIBBBHf3NASAR/U79UCIQ/RsCQQZ0IBD9GwByrSIMhEIBiEL8//////////8AgyAMQgODhCEMAkAgA0EgSg0AQQAgCiAMIANBH2oiAa2GhDcDkIyAgAAgAUUNAyALIAxBISADa62IhCELDAILIAsgDCADQV9qrYaEIQsMAQsgAUHQAGr9AAQAQX8gBnRBf3NBACAIG/0RIhH9USISIBJBIP3NASAG/csB/VAiEv0bAiAGQQF0Igh0IBL9GwByrSAGQQJ0rYYgESAF/VEiBSAFQSD9zQEgBv3LAf1QIgX9GwIgCHQgBf0bAHKthCABQeAAav0ABAAgEf1RIgUgBUEg/c0BIAb9ywH9UCIF/RsCIAh0IAX9GwByrSAGQQN0rYaEIAFB8ABq/QAEACAR/VEiBSAFQSD9zQEgBv3LAf1QIgX9GwIgCHQgBf0bAHKtIAZBDGythoQiDEIBiEJ/IAethiITgyAMIBNCf4WDhCEMAkACQAJAIANBP0oNAEEAIAogDCADrYaEIgo3A5CMgIAAIANFDQIgDEHAACADa62IIQwMAQsgDCADQUBqrYYhDAtBACALIAyEIgs3A5iMgIAACyACQdAAav0ABABBfyAAdEF/c0EAIA0b/REiBf1RIhEgEUEg/c0BIAD9ywH9UCIR/RsCIABBAXQiAXQgEf0bAHKtIABBAnSthiAFIBD9USIQIBBBIP3NASAA/csB/VAiEP0bAiABdCAQ/RsAcq2EIAJB4ABq/QAEACAF/VEiECAQQSD9zQEgAP3LAf1QIhD9GwIgAXQgEP0bAHKtIABBA3SthoQgAkHwAGr9AAQAIAX9USIQIBBBIP3NASAA/csB/VAiEP0bAiABdCAQ/RsAcq0gAEEMbK2GhCIMQgGIQn8gD62GIhODIAwgE0J/hYOEIQwCQAJAIANBIEoNAEEAIAogDCADQR9qIgGthoQ3A5CMgIAAIAFFDQMgDEEhIANrrYghCgwBCyAMIANBX2qthiEKCyALIAqEIQsLQQAgCzcDmIyAgAALC5MSBgR/AX0LfwV7AX8DeyOAgICAAEGAAmsiAiSAgICAAEEPQYACIAAoAhQiAygCACIEQQRGGyEFQwAAAAAhBkEAIQcCQAJAIAFBAU4NAEEAIQgMAQsgAEEoaiEJQQAhCCACQcAAaiEKIAJBgAFqIQsgAkHAAWohDCABIQ0DQCAMIAlBcGooAgAiDv0R/QsEACALIAkoAgAgDmsiD0H//wNx/RH9CwQAIAogDkEGdEEgcv0R/QsEACAJQQRqIQkgDEEQaiEMIAtBEGohCyAKQRBqIQogDyAPbCAIaiEIIA1Bf2oiDQ0ACwJAIAgNAEEAIQgMAQsgBbcgCLejtiEGCyAAQQhqIRAgAUF/aiIJQX5xIQ0gCUEBcSERIAX9ESESIAb9EyET/QwAAAAAAAAAAAAAAAAAAAAAIRQgAv0ABIABIRUgAv0ABMABIRYgACgCAEEGdCEFIAFBAkghFwNAIAUgB0EEdCILakHwloCAAGr9AAQAIBb9sQEgFf26ASEYAkAgFw0AQQEhCQJAIAFBAkYNAEEAIQkgECEKQQAhDANAIAooAgBBBnQgC2pB8JaAgABq/QAEACACQcABaiAJaiIOQSBq/QAEAP2xASACQYABaiAJaiIPQSBq/QAEAP26ASAKQXxqKAIAQQZ0IAtqQfCWgIAAav0ABAAgDkEQav0ABAD9sQEgD0EQav0ABAD9ugEgGP2uAf2uASEYIApBCGohCiAJQSBqIQkgDSAMQQJqIgxHDQALIAxBAWohCQsgEUUNACAAIAlBAnRqKAIAQQZ0IAtqQfCWgIAAav0ABAAgAkHAAWogCUEEdCIJav0ABAD9sQEgAkGAAWogCWr9AAQA/boBIBj9rgEhGAsgAiALaiATIBj9+gH95gH9DAAAAD8AAAA/AAAAPwAAAD/95AEiGf0MbxIDu28SA7tvEgO7bxIDu/3kAf34Af0MAAAAAAAAAAAAAAAAAAAAACIY/bgBIBL9tgEiGv0LBAAgGiAZ/QxvEgM7bxIDO28SAztvEgM7/eQB/fgBIBj9uAEgEv22Af1RIBT9UCEUIAdBAWoiB0EERw0ACwJAAkAgFP1TRQ0AIAAgCBCDgICAACAAKAIUIQMMAQsCQCAEQQRHDQAgAEHAAGogAv0ABAD9CwQAIABB8ABqIAJBMGr9AAQA/QsEACAAQeAAaiACQSBq/QAEAP0LBAAgAEHQAGogAkEQav0ABAD9CwQADAELIAL9AAQAIAL9AAQQ/YUBIRQCQAJAIARBAkYNACAU/QwSABIAEgASABIAEgASABIA/TH9DAEAAQABAAEAAQABAAEAAQD9TiAU/Qw2ADYANgA2ADYANgA2ADYA/TH9kQEgFP0MWgBaAFoAWgBaAFoAWgBaAP0x/ZEBIBT9DIAAgACAAIAAgACAAIAAgAD9Mf2RASAU/QymAKYApgCmAKYApgCmAKYA/TH9kQEhEv0M7gDuAO4A7gDuAO4A7gDuACEZ/QzKAMoAygDKAMoAygDKAMoAIRoMAQsgFP0MKgAqACoAKgAqACoAKgAqAP0x/QwBAAEAAQABAAEAAQABAAEA/U4hEv0M1gDWANYA1gDWANYA1gDWACEZ/QyAAIAAgACAAIAAgACAAIAAIRoLIAAgEiAUIBr9Mf2RASAUIBn9Mf2RASIU/aoB/QsEUCAAIBT9qQH9CwRAIAL9AAQgIAL9AAQw/YUBIRQCQAJAIARBAkYNACAU/QwSABIAEgASABIAEgASABIA/TH9DAEAAQABAAEAAQABAAEAAQD9TiAU/Qw2ADYANgA2ADYANgA2ADYA/TH9kQEgFP0MWgBaAFoAWgBaAFoAWgBaAP0x/ZEBIBT9DIAAgACAAIAAgACAAIAAgAD9Mf2RASAU/QymAKYApgCmAKYApgCmAKYA/TH9kQEhEv0M7gDuAO4A7gDuAO4A7gDuACEZ/QzKAMoAygDKAMoAygDKAMoAIRoMAQsgFP0MKgAqACoAKgAqACoAKgAqAP0x/QwBAAEAAQABAAEAAQABAAEA/U4hEv0M1gDWANYA1gDWANYA1gDWACEZ/QyAAIAAgACAAIAAgACAAIAAIRoLIAAgEiAUIBr9Mf2RASAUIBn9Mf2RASIU/aoB/QsEcCAAIBT9qQH9CwRgCwJAIAFBAUgNACADQRBq/QAEACIaIAD9AARA/QwAgICAAICAgACAgIAAgICAIhP9UP0OIRn9DAAAAAAAAAAAAAAAAAAAAAAhGCACQYABaiEJIAJBwABqIQogACELIAEhDANAIAsoAgBBBnRB8JaAgABq/QAEACAZIAn9AAQA/boBIAr9AAQA/a4BQQb9rQH9sQH9DP//AAD//wAA//8AAP//AAAiFP1OIhIgEv26ASAY/a4BIRggC0EEaiELIApBEGohCiAJQRBqIQkgDEF/aiIMDQALIBogAEHQAGr9AAQAIBP9UP0OIRkgAkGAAWohCSACQcAAaiEKIAAhCyABIQwDQCALKAIAQQZ0QYCXgIAAav0ABAAgGSAJ/QAEAP26ASAK/QAEAP2uAUEG/a0B/bEBIBT9TiISIBL9ugEgGP2uASEYIAtBBGohCyAKQRBqIQogCUEQaiEJIAxBf2oiDA0ACyAaIABB4ABq/QAEACAT/VD9DiEZIAJBgAFqIQkgAkHAAGohCiAAIQsgASEMA0AgCygCAEEGdEGQl4CAAGr9AAQAIBkgCf0ABAD9ugEgCv0ABAD9rgFBBv2tAf2xASAU/U4iEiAS/boBIBj9rgEhGCALQQRqIQsgCkEQaiEKIAlBEGohCSAMQX9qIgwNAAsgGiAAQfAAav0ABAAgE/1Q/Q4hGSACQYABaiEJIAJBwABqIQogACELA0AgCygCAEEGdEGgl4CAAGr9AAQAIBkgCf0ABAD9ugEgCv0ABAD9rgFBBv2tAf2xASAU/U4iEiAS/boBIBj9rgEhGCALQQRqIQsgCkEQaiEKIAlBEGohCSABQX9qIgENAAsLIAAgGCAYIBj9DQgJCgsMDQ4PAAECAwQFBgf9rgEiGCAYIBj9DQQFBgcAAQIDDA0ODwgJCgv9rgEiGP1aAoABACACQYACaiSAgICAACAY/RsAC+EFAgF8AX9BAEH/AUEAKwPAmoCAACICRAAAAAAAAOA/oPwCIAJEAAAAAADgb0BmGyACRAAAAAAAAAAAZRshAwJAAkAgAUUNACAAIAEgA2otAAA2AhggACABQQBB/wFBACsD4JqAgAAiAkQAAAAAAADgP6D8AiACRAAAAAAA4G9AZhsgAkQAAAAAAAAAAGUbai0AADYCKCAAQRxqIAFBAEH/AUEAKwPImoCAACICRAAAAAAAAOA/oPwCIAJEAAAAAADgb0BmGyACRAAAAAAAAAAAZRtqLQAANgIAIABBLGogAUEAQf8BQQArA+iagIAAIgJEAAAAAAAA4D+g/AIgAkQAAAAAAOBvQGYbIAJEAAAAAAAAAABlG2otAAA2AgAgAEEgaiABQQBB/wFBACsD0JqAgAAiAkQAAAAAAADgP6D8AiACRAAAAAAA4G9AZhsgAkQAAAAAAAAAAGUbai0AADYCACABQQBB/wFBACsD8JqAgAAiAkQAAAAAAADgP6D8AiACRAAAAAAA4G9AZhsgAkQAAAAAAAAAAGUbai0AACEBDAELIAAgAzYCGCAAQQBB/wFBACsD4JqAgAAiAkQAAAAAAADgP6D8AiACRAAAAAAA4G9AZhsgAkQAAAAAAAAAAGUbNgIoIABBHGpBAEH/AUEAKwPImoCAACICRAAAAAAAAOA/oPwCIAJEAAAAAADgb0BmGyACRAAAAAAAAAAAZRs2AgAgAEEsakEAQf8BQQArA+iagIAAIgJEAAAAAAAA4D+g/AIgAkQAAAAAAOBvQGYbIAJEAAAAAAAAAABlGzYCACAAQSBqQQBB/wFBACsD0JqAgAAiAkQAAAAAAADgP6D8AiACRAAAAAAA4G9AZhsgAkQAAAAAAAAAAGUbNgIAQQBB/wFBACsD8JqAgAAiAkQAAAAAAADgP6D8AiACRAAAAAAA4G9AZhsgAkQAAAAAAAAAAGUbIQELIABBMGogATYCAAsLEwEAQYAICwwAFStAAAkSGyUuN0A=";
const AID = "AGFzbQEAAAABFANgAAF/YAR/f39/AGAFf39/f38AAwYFAAEAAAIEBQFwAQEBBQMBAAIGCAF/AUGguAQLBy4GBm1lbW9yeQIABGhlYXAAAAZkZWNvZGUAAQNsaW4AAgNlbmMAAwVoYWx2ZQAECuIoBQ4AQaC4hIAAQQ9qQXBxC/IdBg9/An4MfwV+BH8ReyOAgICAAEGgAWsiBCSAgICAAAJAIAJBAUgNACABQQFIDQAgBEEwaiEFIARBIGohBiAEQRBqIQdBACEIIARBOGohCSAEQShqIQoDQCAIIAFsIQsgCEEDciIMIAFsIQ0gCEECciIOIAFsIQ8gCEEBciIQIAFsIRFBACESA0AgACkACCETAkACQCAAKQAAIhSnIhVB/wBxQcAARg0AAkACQCAVQT9xQSBGDQACQCAVQR9xQRBGDQAgCUKAgYKEiJCgwIB/NwMAIAVCgIGChIiQoMCAfzcDACAKQoCBgoSIkKDAgH83AwAgBkKAgYKEiJCgwIB/NwMAIARBGGpCgIGChIiQoMCAfzcDACAHQoCBgoSIkKDAgH83AwAgBEKAgYKEiJCgwIB/NwMIIARCgIGChIiQoMCAfzcDAAwEC0EFIRYgFUEFdiEXQQYhGAJAIBRCgAGDQgBRDQBBMiEZQQAhGkHRACEbQQEhHEECIR1BgIiAgAAhHkEDIR9BhIiAgAAhIAwCC0HRACEZQQEhGkEyIRtBACEcQQMhHUGEiICAACEeQQIhH0GAiICAACEgDAELIBVBBnYhF0HhACEZQcIAIRtBASEcQQIhH0GAiICAACEgQQghGEEHIRZBgIiAgAAhHkECIR1BASEaCyATQsAAIBatIiFCAYYiIkIIfCIjICJ8IiQgInwiJX1C/v///w+DhiAUICWIhKdBfyAYdEF/cyImcSInIBhBAXRBeGoiKHYgJ0EIIBhrIil0ciEnIBNBwAAgGCAlp2oiGGuthiAUIBitiISnICZxIhggKHYgGCApdHIhKCATQgGGIiUgJEJ/hYYgFCAkiISnQX8gFnRBf3MiGHEiKUEIIBZrIiZ0Qf4BcSApIBZBAXRBeGoiFnZy/REhKiATQsAAICQgIXwiJH2GIBQgJIiEpyAYcSIpICZ0Qf4BcSApIBZ2cv0RISsgFUEIdiAYcSIVICZ0Qf4BcSAVIBZ2cv0RISwgE0I4ICJ9hiAUICOIhKcgGHEiFSAmdEH+AXEgFSAWdnL9ESEtICUgIUJ/hUI3g4YgFCAhQgiEiISnIBhxIhUgJnRB/gFxIBUgFnZy/REhLiAlICMgIXwiIUI/hYYgFCAhiISnIBhxIhUgJnRB/gFxIBUgFnZy/REhL0H/ASAXQQNxIiZBA3RBeGoiFnRBf3P9ESEwIARB4ABqIRVBASAfdCIXIRgDQCAVIC8gIP1cAAD9iQH9qQEiMf21Af0MQAAAAEAAAABAAAAAQAAAACIyIDH9sQEiMyAt/bUB/a4BQQL9qwH9DIAAAACAAAAAgAAAAIAAAAD9rgH9DAD///8A////AP///wD////9TiAuIDH9tQEgMyAs/bUB/a4B/QwgAAAAIAAAACAAAAAgAAAAIjT9rgFBBv2sAf1QICsgMf21ASAzICr9tQH9rgFBCv2rAf0MAIAAAACAAAAAgAAAAIAAAP2uAf0MAAD//wAA//8AAP//AAD///1O/VAiMSAW/a0BQRj9qwEgMSAw/U79UCAxICYb/QsEACAVQRBqIRUgIEEEaiEgIBhBfGoiGA0ACyAWQRggJhshGCAoQf8Bcf0RITMgJ0H/AXH9ESEqIARBwABqISBBASAddCImIRUDQCAgIDMgHv1cAAD9iQH9qQEiMf21ASAyIDH9sQEgKv21Af2uASA0/a4BQQb9rAEgGP2rAf0LBAAgIEEQaiEgIB5BBGohHiAVQXxqIhUNAAsCQAJAIBwNACATQcAAIBtrrYYgFCAbrYiEISEMAQsgEyAbQUBqrYghIQsgIUF/IB9Bf2p0QX9zrSIiQn+Fg0IBhiAhICKDhCEhAkACQCAaDQAgE0HAACAZa62GIBQgGa2IhCETDAELIBMgGUFAaq2IIRMLIAQgBEHAAGogJkF/aiIeIBNBfyAdQX9qdEF/c60iFEJ/hYNCAYYgEyAUg4QiFKdxQQJ0aigCACAEQeAAaiAXQX9qIiAgIadxQQJ0aigCAHI2AgAgBCAEQcAAaiAeIBQgHa0iE4giIqdxQQJ0aigCACAEQeAAaiAgICEgH60iFIgiIadxQQJ0aigCAHI2AgQgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AgggBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AgwgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AhAgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AhQgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AhggBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AhwgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AiAgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AiQgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AiggBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AiwgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AjAgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AjQgBCAEQcAAaiAeICIgE4giIqdxQQJ0aigCACAEQeAAaiAgICEgFIgiIadxQQJ0aigCAHI2AjggBCAEQcAAaiAeICIgE4incUECdGooAgAgBEHgAGogICAhIBSIp3FBAnRqKAIAcjYCPAwBCyAEIBRCG4inQf4BcSATpyIeQQFxIiBy/REiMf0MEQAAABUAAAAaAAAAHgAAACIz/bUBIBVBFHZB/gFxIBRCP4inIhhy/REiMv0MLwAAACsAAAAmAAAAIgAAACI0/bUB/a4BQQL9qwH9DIAAAACAAAAAgAAAAIAAAAAiKv2uAf0MAP///wD///8A////AP///yIr/U4gFUENdkH+AXEgIHL9ESIsIDP9tQEgFUEGdkH+AXEgGHL9ESItIDT9tQH9rgH9DCAAAAAgAAAAIAAAACAAAAAiLv2uAUEG/awB/VAgFEIpiKdB/gFxICBy/REiLyAz/bUBIBRCIoinQf4BcSAYcv0RIjAgNP21Af2uAUEK/asB/QwAgAAAAIAAAACAAAAAgAAAIjX9rgH9DAAA//8AAP//AAD//wAA//8iNv1O/VAgFEI3iKdB/gFxICBy/REiNyAz/bUBIBRCMIinQf4BcSAYcv0RIjMgNP21Af2uAUES/asB/QwAAIAAAACAAAAAgAAAAIAAIjT9rgH9DAAAAP8AAAD/AAAA/wAAAP8iOP1O/VD9CwRwIAQgMf0MAAAAAAQAAAAJAAAADQAAACI5/bUBIDL9DEAAAAA8AAAANwAAADMAAAAiOv21Af2uAUEC/asBICr9rgEgK/1OICwgOf21ASAtIDr9tQH9rgEgLv2uAUEG/awB/VAgLyA5/bUBIDAgOv21Af2uAUEK/asBIDX9rgEgNv1O/VAgNyA5/bUBIDMgOv21Af2uAUES/asBIDT9rgEgOP1O/VD9CwRgIAQgMf0MMwAAADcAAAA8AAAAQAAAACI5/bUBIDL9DA0AAAAJAAAABAAAAAAAAAAiOv21Af2uAUEC/asBICr9rgEgK/1OICwgOf21ASAtIDr9tQH9rgEgLv2uAUEG/awB/VAgLyA5/bUBIDAgOv21Af2uAUEK/asBIDX9rgEgNv1O/VAgNyA5/bUBIDMgOv21Af2uAUES/asBIDT9rgEgOP1O/VD9CwSQASAEIDH9DCIAAAAmAAAAKwAAAC8AAAAiOf21ASAy/QweAAAAGgAAABUAAAARAAAAIjH9tQH9rgFBAv2rASAq/a4BICv9TiAsIDn9tQEgLSAx/bUB/a4BIC79rgFBBv2sAf1QIC8gOf21ASAwIDH9tQH9rgFBCv2rASA1/a4BIDb9Tv1QIDcgOf21ASAzIDH9tQH9rgFBEv2rASA0/a4BIDj9Tv1Q/QsEgAEgBCAEQeAAaiAeQQF0QRxxaigCADYCACAEIARB4ABqIB5BAnZBPHFqKAIANgIEIAQgBEHgAGogHkEGdkE8cWooAgA2AgggBCAEQeAAaiAeQQp2QTxxaigCADYCDCAEIARB4ABqIB5BDnZBPHFqKAIANgIQIAQgBEHgAGogHkESdkE8cWooAgA2AhQgBCAEQeAAaiAeQRZ2QTxxaigCADYCGCAEIARB4ABqIB5BGnZBPHFqKAIANgIcIAQgBEHgAGogE0IgiKdBD3FBAnRqKAIANgIgIAQgBEHgAGogE0IkiKdBD3FBAnRqKAIANgIkIAQgBEHgAGogE0IoiKdBD3FBAnRqKAIANgIoIAQgBEHgAGogE0IsiKdBD3FBAnRqKAIANgIsIAQgBEHgAGogE0IwiKdBD3FBAnRqKAIANgIwIAQgBEHgAGogE0I0iKdBD3FBAnRqKAIANgI0IAQgBEHgAGogE0I4iKdBD3FBAnRqKAIANgI4IAQgBEHgAGogE0I8iKdBAnRqKAIANgI8CyADIAsgEmpBAnRqIAQgASASayIeQQQgHkEESBtBAnQiHvwKAAACQCAQIAJODQAgAyARIBJqQQJ0aiAHIB78CgAAIA4gAk4NACADIA8gEmpBAnRqIAYgHvwKAAAgDCACTg0AIAMgDSASakECdGogBSAe/AoAAAsgAEEQaiEAIBJBBGoiEiABSA0ACyAIQQRqIgggAkgNAAsLIARBoAFqJICAgIAACwgAQZCIgIAACwgAQZCYgIAAC8oKAgt/BXsCQCACQQF2QQEgAkEBSiICGyIFRQ0AIAFBAXYiBkEBIAFBAUoiBxshCCABQQJ0QQAgAhsiCSAHQQJ0IgpqIQsgAUEDdCEMAkAgAw0AAkAgAUECSA0AIAZB/P///wNxIQ1BACEOIAhBBEkhDwNAIAAgDCAObGohAQJAAkAgD0UNAEEAIQIMAQtBBCECA0AgBCAB/QAAACIQIAH9AAAQIhH9DQABAgMICQoLEBESExgZGhsiEv2JASAQIBH9DQQFBgcMDQ4PFBUWFxwdHh8iEP2JAf2OASABIAlqIgP9AAAAIhEgA/0AABAiE/0NAAECAwgJCgsQERITGBkaGyIU/YkB/Y4BIBEgE/0NBAUGBwwNDg8UFRYXHB0eHyIR/YkB/Y4B/QwCAAIAAgACAAIAAgACAAIAIhP9jgFBAv2NASAS/YoBIBD9igH9jgEgFP2KAf2OASAR/YoB/Y4BIBP9jgFBAv2NAf1m/QsAACAEQRBqIQQgAUEgaiEBIAJBBGoiAiAITQ0ACyANIQILAkAgCCACTQ0AIAggAmshBgNAIAQgAS0AACABIApqIgItAABqIAEgCWoiAy0AAGogASALaiIHLQAAakECakECdjoAACAEIAEtAAEgAkEBai0AAGogA0EBai0AAGogB0EBai0AAGpBAmpBAnY6AAEgBCABLQACIAJBAmotAABqIANBAmotAABqIAdBAmotAABqQQJqQQJ2OgACIAQgAS0AAyACQQNqLQAAaiADQQNqLQAAaiAHQQNqLQAAakECakECdjoAAyAEQQRqIQQgAUEIaiEBIAZBf2oiBg0ACwsgDkEBaiIOIAVHDQAMAwsLQQAhDgNAIAAgDCAObGohASAIIQYDQCAEIAEtAAAgASAKaiICLQAAaiABIAlqIgMtAABqIAEgC2oiBy0AAGpBAmpBAnY6AAAgBCABLQABIAJBAWotAABqIANBAWotAABqIAdBAWotAABqQQJqQQJ2OgABIAQgAS0AAiACQQJqLQAAaiADQQJqLQAAaiAHQQJqLQAAakECakECdjoAAiAEIAEtAAMgAkEDai0AAGogA0EDai0AAGogB0EDai0AAGpBAmpBAnY6AAMgBEEEaiEEIAFBCGohASAGQX9qIgYNAAsgDkEBaiIOIAVHDQAMAgsLIAhFDQBBACEOA0AgACAMIA5saiEBIAghBgNAIAQgAS0AAEEDdEGQiICAAGorAwAgASAKaiICLQAAQQN0QZCIgIAAaisDAKAgASAJaiIDLQAAQQN0QZCIgIAAaisDAKAgASALaiIHLQAAQQN0QZCIgIAAaisDAKBEAAAAAAAAkECiRAAAAAAAAOA/oPwCQZCYgIAAai0AADoAACAEIAEtAAFBA3RBkIiAgABqKwMAIAJBAWotAABBA3RBkIiAgABqKwMAoCADQQFqLQAAQQN0QZCIgIAAaisDAKAgB0EBai0AAEEDdEGQiICAAGorAwCgRAAAAAAAAJBAokQAAAAAAADgP6D8AkGQmICAAGotAAA6AAEgBCABLQACQQN0QZCIgIAAaisDACACQQJqLQAAQQN0QZCIgIAAaisDAKAgA0ECai0AAEEDdEGQiICAAGorAwCgIAdBAmotAABBA3RBkIiAgABqKwMAoEQAAAAAAACQQKJEAAAAAAAA4D+g/AJBkJiAgABqLQAAOgACIAQgAS0AAyACQQNqLQAAaiADQQNqLQAAaiAHQQNqLQAAakECakECdjoAAyAEQQRqIQQgAUEIaiEBIAZBf2oiBg0ACyAOQQFqIg4gBUcNAAsLCwsTAQBBgAgLDAAVK0AACRIbJS43QA==";
// gl-blocks.js
const px = /* @__PURE__ */ new Uint8Array(64);
function gather(d, e, bx, by) {
	if (e >= 4) for (let y = 0; y < 4; y++) {
		const o = ((by * 4 + y) * e + bx * 4) * 4;
		for (let i = 0; i < 16; i++) px[y * 16 + i] = d[o + i];
	}
	else for (let i = 0; i < 16; i++) {
		const o = ((i >> 2) % e * e + (i & 3) % e) * 4;
		for (let c = 0; c < 4; c++) px[i * 4 + c] = d[o + c];
	}
}
const c565 = (r, g, b) => (r * 31 + 127) / 255 << 11 | (g * 63 + 127) / 255 << 5 | (b * 31 + 127) / 255;
const pal = /* @__PURE__ */ new Float32Array(12);
const put = (i, c) => {
	const r = c >> 11, g = c >> 5 & 63, b = c & 31;
	pal[i * 3] = r << 3 | r >> 2;
	pal[i * 3 + 1] = g << 2 | g >> 4;
	pal[i * 3 + 2] = b << 3 | b >> 2;
};
function bc3(out, o) {
	let lo = 255, hi = 0;
	for (let i = 3; i < 64; i += 4) {
		const a = px[i];
		if (a < lo) lo = a;
		if (a > hi) hi = a;
	}
	out[o] = hi;
	out[o + 1] = lo;
	if (hi === lo) out.fill(0, o + 2, o + 8);
	else {
		const k = 7 / (hi - lo);
		for (let h = 0; h < 2; h++) {
			let bits = 0;
			for (let i = 0; i < 8; i++) {
				const q = Math.round((px[(h * 8 + i) * 4 + 3] - lo) * k);
				bits |= (q === 7 ? 0 : q === 0 ? 1 : 8 - q) << i * 3;
			}
			out[o + 2 + h * 3] = bits;
			out[o + 3 + h * 3] = bits >> 8;
			out[o + 4 + h * 3] = bits >> 16;
		}
	}
	let mr = 0, mg = 0, mb = 0;
	for (let i = 0; i < 64; i += 4) {
		mr += px[i];
		mg += px[i + 1];
		mb += px[i + 2];
	}
	mr /= 16;
	mg /= 16;
	mb /= 16;
	let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
	for (let i = 0; i < 64; i += 4) {
		const r = px[i] - mr, g = px[i + 1] - mg, b = px[i + 2] - mb;
		rr += r * r;
		rg += r * g;
		rb += r * b;
		gg += g * g;
		gb += g * b;
		bb += b * b;
	}
	let ax = rr + 1, ay = gg + 1, az = bb + 1;
	if (rg < 0) ax = -ax;
	if (gb < 0) az = -az;
	for (let n = 0; n < 4; n++) {
		const x = rr * ax + rg * ay + rb * az, y = rg * ax + gg * ay + gb * az, z = rb * ax + gb * ay + bb * az, m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
		if (m < 1e-6) break;
		ax = x / m;
		ay = y / m;
		az = z / m;
	}
	const l = 1 / (Math.hypot(ax, ay, az) || 1);
	ax *= l;
	ay *= l;
	az *= l;
	let t0 = 1e9, t1 = -1e9;
	for (let i = 0; i < 64; i += 4) {
		const t = (px[i] - mr) * ax + (px[i + 1] - mg) * ay + (px[i + 2] - mb) * az;
		if (t < t0) t0 = t;
		if (t > t1) t1 = t;
	}
	const inset = (t1 - t0) / 16;
	t0 += inset;
	t1 -= inset;
	const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v) | 0;
	let c0 = c565(cl(mr + ax * t1), cl(mg + ay * t1), cl(mb + az * t1)), c1 = c565(cl(mr + ax * t0), cl(mg + ay * t0), cl(mb + az * t0));
	if (c0 < c1) {
		const t = c0;
		c0 = c1;
		c1 = t;
	}
	out[o + 8] = c0;
	out[o + 9] = c0 >> 8;
	out[o + 10] = c1;
	out[o + 11] = c1 >> 8;
	let idx = 0;
	if (c0 !== c1) {
		put(0, c0);
		put(1, c1);
		const dr = pal[0] - pal[3], dg = pal[1] - pal[4], db = pal[2] - pal[5], k = 3 / (dr * dr + dg * dg + db * db);
		for (let i = 0; i < 16; i++) {
			const q = Math.round(((px[i * 4] - pal[3]) * dr + (px[i * 4 + 1] - pal[4]) * dg + (px[i * 4 + 2] - pal[5]) * db) * k);
			idx |= (q >= 3 ? 0 : q <= 0 ? 1 : q === 2 ? 2 : 3) << i * 2;
		}
	}
	out[o + 12] = idx;
	out[o + 13] = idx >>> 8;
	out[o + 14] = idx >>> 16;
	out[o + 15] = idx >>> 24;
}
const MOD = [
	2,
	8,
	5,
	17,
	9,
	29,
	13,
	42,
	18,
	60,
	24,
	80,
	33,
	106,
	47,
	183
];
const EAC = [
	-3,
	-6,
	-9,
	-15,
	2,
	5,
	8,
	14
];
const mean = /* @__PURE__ */ new Float32Array(6);
const q5 = (v) => Math.round(v * 31 / 255), x5 = (v) => v << 3 | v >> 2;
function eac(out, o) {
	let lo = 255, hi = 0;
	for (let i = 3; i < 64; i += 4) {
		const a = px[i];
		if (a < lo) lo = a;
		if (a > hi) hi = a;
	}
	const mul = Math.max(1, Math.min(15, Math.ceil((hi - lo) / 29)));
	const base = Math.max(0, Math.min(255, Math.round((lo + hi) / 2)));
	out[o] = base;
	out[o + 1] = mul << 4;
	let acc = 0, n = 0, w = o + 2;
	for (let p = 0; p < 16; p++) {
		const a = px[((p & 3) * 4 + (p >> 2)) * 4 + 3];
		let best = 0, err = 1e9;
		for (let k = 0; k < 8; k++) {
			const e = Math.abs(base + EAC[k] * mul - a);
			if (e < err) {
				err = e;
				best = k;
			}
		}
		acc = acc << 3 | best;
		n += 3;
		if (n >= 8) {
			n -= 8;
			out[w++] = acc >> n;
			acc &= (1 << n) - 1;
		}
	}
}
function halves(flip) {
	mean.fill(0);
	for (let i = 0; i < 16; i++) {
		const s = (flip ? i >> 3 : i >> 1 & 1) * 3;
		mean[s] += px[i * 4];
		mean[s + 1] += px[i * 4 + 1];
		mean[s + 2] += px[i * 4 + 2];
	}
	for (let i = 0; i < 6; i++) mean[i] /= 8;
}
function etc(out, o) {
	halves(0);
	const d0 = Math.abs(mean[0] - mean[3]) + Math.abs(mean[1] - mean[4]) + Math.abs(mean[2] - mean[5]);
	halves(1);
	const flip = Math.abs(mean[0] - mean[3]) + Math.abs(mean[1] - mean[4]) + Math.abs(mean[2] - mean[5]) > d0 ? 1 : 0;
	if (!flip) halves(0);
	const B = [
		0,
		0,
		0,
		0,
		0,
		0
	];
	let diff = true;
	for (let c = 0; c < 3; c++) {
		const d = q5(mean[c + 3]) - q5(mean[c]);
		if (d < -4 || d > 3) diff = false;
	}
	for (let c = 0; c < 3; c++) if (diff) {
		const a = q5(mean[c]), b = q5(mean[c + 3]);
		out[o + c] = a << 3 | b - a & 7;
		B[c] = x5(a);
		B[c + 3] = x5(b);
	} else {
		const a = Math.round(mean[c] / 17), b = Math.round(mean[c + 3] / 17);
		out[o + c] = a << 4 | b;
		B[c] = a * 17;
		B[c + 3] = b * 17;
	}
	let msb = 0, lsb = 0;
	const tab = [0, 0];
	for (let s = 0; s < 2; s++) {
		const r = B[s * 3], g = B[s * 3 + 1], b = B[s * 3 + 2];
		let spread = 0;
		for (let i = 0; i < 16; i++) if ((flip ? i >> 3 : i >> 1 & 1) === s) spread += Math.abs((px[i * 4] - r + px[i * 4 + 1] - g + px[i * 4 + 2] - b) / 3);
		spread /= 8;
		let t = 0;
		while (t < 7 && (MOD[t * 2] + MOD[t * 2 + 1]) / 2 < spread) t++;
		tab[s] = t;
		const mid = (MOD[t * 2] + MOD[t * 2 + 1]) / 2;
		for (let i = 0; i < 16; i++) {
			if ((flip ? i >> 3 : i >> 1 & 1) !== s) continue;
			const d = (px[i * 4] - r + px[i * 4 + 1] - g + px[i * 4 + 2] - b) / 3, p = (i & 3) * 4 + (i >> 2);
			if (d < 0) msb |= 1 << p;
			if (Math.abs(d) > mid) lsb |= 1 << p;
		}
	}
	out[o + 3] = tab[0] << 5 | tab[1] << 2 | (diff ? 2 : 0) | flip;
	out[o + 4] = msb >> 8;
	out[o + 5] = msb;
	out[o + 6] = lsb >> 8;
	out[o + 7] = lsb;
}
/** Encodes a square RGBA8 level of edge `e` into `out`. */
function encodeBlocks(codec, d, e, out) {
	const n = Math.max(1, e >> 2);
	let o = 0;
	for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++, o += 16) {
		gather(d, e, bx, by);
		if (codec === "bc3") bc3(out, o);
		else {
			eac(out, o);
			etc(out, o + 8);
		}
	}
	return out;
}
// load-tex.js
const LIN = Float32Array.from({ length: 256 }, (_, i) => {
	const c = i / 255;
	return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});
const RAW = Float32Array.from({ length: 256 }, (_, i) => i / 255);
const SRGB = Uint8Array.from({ length: 4097 }, (_, i) => {
	const v = i / 4096;
	return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
});
const PLAIN = Uint8Array.from({ length: 4097 }, (_, i) => Math.round(i / 4096 * 255));
const FORMAT = {
	rgba: "rgba8unorm",
	bc7: "bc7-rgba-unorm"
};
const levelBytes = (e, f) => f === "rgba" ? e * e * 4 : Math.max(1, e >> 2) ** 2 * 16;
function layout(edge, f) {
	const offs = [0];
	for (let e = edge; e >= 1; e >>= 1) offs.push(offs[offs.length - 1] + levelBytes(e, f));
	const buf = new ArrayBuffer(offs[offs.length - 1]);
	return {
		format: FORMAT[f],
		buf,
		offs,
		view: (l) => new Uint8Array(buf, offs[l], offs[l + 1] - offs[l])
	};
}
const STRIP = 1 << 19;
function kernel(code) {
	const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
	const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
	const base = x.heap(), to = base + STRIP;
	const need = to + STRIP - x.memory.buffer.byteLength;
	if (need > 0) x.memory.grow(Math.ceil(need / 65536));
	return {
		x,
		base,
		to,
		mem: new Uint8Array(x.memory.buffer)
	};
}
let enc, aid;
function kernels() {
	if (aid !== void 0) return;
	try {
		enc = kernel(ENC);
		aid = kernel(AID);
		new Float64Array(aid.x.memory.buffer, aid.x.lin(), 256).set(LIN);
		new Uint8Array(aid.x.memory.buffer, aid.x.enc(), 4097).set(SRGB);
	} catch {
		enc = aid = null;
	}
}
/** Runs f over strips of `step` input rows, each step giving `per` bytes. */
function strips(k, src, line, rows, step, per, out, f) {
	const band = Math.min(rows, Math.max(step, Math.floor(STRIP / Math.max(line, per / step) / step) * step));
	for (let y = 0, o = 0; y < rows; y += band) {
		const n = Math.min(band, rows - y), len = Math.min(Math.ceil(n / step) * per, out.length - o);
		k.mem.set(src.subarray(y * line, (y + n) * line), k.base);
		f(k.base, n, k.to);
		out.set(k.mem.subarray(k.to, k.to + len), o);
		o += len;
	}
	return out;
}
function encodeBC7(d, w, h, apart, out) {
	kernels();
	const per = Math.max(1, w >> 2) * 16;
	return strips(enc, d, w * 4, h, 4, per, out ?? new Uint8Array(per * Math.ceil(h / 4)), (a, n, o) => enc.x.encode(apart ? 1 : 0, a, w, n, o));
}
function decodeBC7(b, w, h = w) {
	kernels();
	return strips(aid, b, (w >> 2) * 16, h >> 2, 1, w * 16, new Uint8Array(w * h * 4), (a, n, o) => aid.x.decode(a, w, n * 4, o));
}
/** Fidelity in dB of the worst channel in `mask`. With `covered`, colour counts as far as alpha shows it. */
function fidelity(want, got, mask, covered) {
	let r = 0, g = 0, b = 0, a = 0, e;
	for (let i = 0; i < want.length; i += 4) {
		const k = covered ? want[i + 3] / 255 : 1;
		e = (want[i] - got[i]) * k;
		r += e * e;
		e = (want[i + 1] - got[i + 1]) * k;
		g += e * e;
		e = (want[i + 2] - got[i + 2]) * k;
		b += e * e;
		e = want[i + 3] - got[i + 3];
		a += e * e;
	}
	const worst = Math.max(mask & 1 ? r : 0, mask & 2 ? g : 0, mask & 4 ? b : 0, mask & 8 ? a : 0) / Math.max(1, want.length / 4);
	return worst > 0 ? 10 * Math.log10(65025 / worst) : 99;
}
/** Fidelity of BC7 on strips from across the image, an eighth of its rows. */
function trial(d, e, apart, mask, covered) {
	const n = 8, rows = e >> 6, s = new Uint8Array(n * rows * e * 4);
	for (let k = 0; k < n; k++) {
		const y = Math.floor((k + .5) / n * (e - rows + 1)) & -4;
		s.set(d.subarray(y * e * 4, (y + rows) * e * 4), k * rows * e * 4);
	}
	return fidelity(s, decodeBC7(encodeBC7(s, e, n * rows, apart), e, n * rows), mask, covered);
}
/** Half-size level. With `cover`, colour is weighted by alpha so clear texels leave no fringe. */
function halve$1(d, e, srgb, cover, out) {
	const h = e >> 1;
	if (!cover && aid) return strips(aid, d, e * 4, e, 2, h * 4, out, (a, n, o) => aid.x.halve(a, e, n, srgb ? 1 : 0, o));
	const L = srgb ? LIN : RAW, E = srgb ? SRGB : PLAIN, row = e * 4;
	for (let y = 0, o = 0; y < h; y++) for (let x = 0, i = y * 2 * row; x < h; x++, i += 8, o += 4) {
		const j = i + row, a0 = d[i + 3], a1 = d[i + 7], a2 = d[j + 3], a3 = d[j + 7], a = a0 + a1 + a2 + a3;
		if (cover && a) {
			const s = 4096 / a;
			for (let c = 0; c < 3; c++) out[o + c] = E[(L[d[i + c]] * a0 + L[d[i + 4 + c]] * a1 + L[d[j + c]] * a2 + L[d[j + 4 + c]] * a3) * s + .5 | 0];
		} else if (srgb) for (let c = 0; c < 3; c++) out[o + c] = E[(L[d[i + c]] + L[d[i + 4 + c]] + L[d[j + c]] + L[d[j + 4 + c]]) * 1024 + .5 | 0];
		else for (let c = 0; c < 3; c++) out[o + c] = d[i + c] + d[i + 4 + c] + d[j + c] + d[j + 4 + c] + 2 >> 2;
		out[o + 3] = a + 2 >> 2;
	}
	return out;
}
/** Fills clear texels from the coarser level, which a canvas leaves black. */
function bleed(L, e) {
	const top = L[L.length - 1];
	if (!top[3]) {
		const d = L[0];
		let r = 0, g = 0, b = 0, a = 0;
		for (let i = 0; i < d.length; i += 4) {
			const c = d[i + 3];
			r += d[i] * c;
			g += d[i + 1] * c;
			b += d[i + 2] * c;
			a += c;
		}
		if (a) {
			top[0] = r / a;
			top[1] = g / a;
			top[2] = b / a;
		}
	}
	for (let l = L.length - 2; l >= 0; l--) {
		const d = L[l], up = L[l + 1], w = e >> l, hw = w >> 1;
		for (let y = 0, o = 0; y < w; y++) for (let x = 0; x < w; x++, o += 4) if (!d[o + 3]) {
			const q = ((y >> 1) * hw + (x >> 1)) * 4;
			d[o] = up[q];
			d[o + 1] = up[q + 1];
			d[o + 2] = up[q + 2];
		}
	}
}
const hist = /* @__PURE__ */ new Int32Array(256), BAYER = [
	0,
	8,
	2,
	10,
	12,
	4,
	14,
	6,
	3,
	11,
	1,
	9,
	15,
	7,
	13,
	5
];
/** Keeps the share of texels passing the cutout test, so foliage holds its density with distance. */
function keepCoverage(d, w, edge, want) {
	hist.fill(0);
	for (let i = 3; i < d.length; i += 4) hist[d[i]]++;
	const goal = want * (d.length >> 2);
	let at = 255, n = 0;
	while (at > 0 && n + hist[at] < goal) n += hist[at--];
	const lo = Math.max(1, Math.ceil(edge / 3)), hi = Math.min(254, edge * 2);
	at = at > hi ? hi + 1 : Math.max(at, lo);
	n = 0;
	for (let a = at + 1; a < 256; a++) n += hist[a];
	const part = hist[at] ? (goal - n) / hist[at] : 0, k = edge / at;
	for (let i = 0, o = 3; o < d.length; i++, o += 4) {
		const a = d[o];
		if (!a) continue;
		const pass = a > at || a === at && (at > hi || (BAYER[(i % w & 3) + (((i / w | 0) & 3) << 2)] + .5) / 16 < part);
		d[o] = pass ? Math.min(255, Math.max(edge, a * k + .5 | 0)) : Math.max(1, Math.min(edge - 1, a * k | 0));
	}
}
/**
* d: RGBA8 of edge x edge.
* o.mode: 'rgba', 'bc7' (always) or 'auto'. o.mask: channels read. o.cut: alpha threshold, 0 if none.
* o.want: 'bc7' | 'rgba' asked for by the baker. o.plain: whether plain texels may be kept beside BC7.
* o.spare: add BC7 blocks to a plain result. o.drop: top levels left out. o.only: levels encoded from there.
* Returns { format, buf, offs, db }.
*/
function buildChain(d, edge, kind, o) {
	kernels();
	const srgb = kind === "color", mask = o.mask ?? 15;
	let alpha = false;
	for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) {
		alpha = true;
		break;
	}
	const cover = srgb && alpha && (mask & 8) !== 0;
	let f = "rgba", db = 0;
	if ((enc || o.codec) && o.mode === "bc7") f = "bc7";
	else if (enc && o.mode === "auto") {
		if (o.want) f = o.want;
		else if (!o.plain) f = "bc7";
		else {
			db = trial(d, edge, !srgb, mask, cover);
			f = db >= 36 ? "bc7" : "rgba";
		}
		if (!o.plain) f = "bc7";
	}
	const bc = f !== "rgba", out = layout(edge, f), L = [];
	if (bc) L.push(d);
	else {
		L.push(out.view(0));
		L[0].set(d);
	}
	const last = o.only && !cover && bc ? (o.drop ?? 0) + o.only : 99;
	for (let l = 1, e = edge; e > 1 && l < last; l++, e >>= 1) L.push(halve$1(L[l - 1], e, srgb, cover, bc ? new Uint8Array(e * e) : out.view(l)));
	if (cover) {
		bleed(L, edge);
		const t = Math.ceil((o.cut ?? 0) * 255 - 1e-6);
		if (t > 1 && t < 255) {
			let n = 0;
			for (let i = 3; i < L[0].length; i += 4) if (L[0][i] >= t) n++;
			const want = n / (edge * edge);
			if (want > 0 && want < 1) for (let l = 1; edge >> l >= 8; l++) keepCoverage(L[l], edge >> l, t, want);
		}
	}
	const end = o.only ? Math.min(L.length, (o.drop ?? 0) + o.only) : L.length;
	const pack = (to) => {
		for (let l = o.drop ?? 0; l < end; l++) o.codec ? encodeBlocks(o.codec, L[l], edge >> l, to.view(l)) : encodeBC7(L[l], edge >> l, edge >> l, !srgb, to.view(l));
		return {
			format: to.format,
			buf: to.buf,
			offs: to.offs
		};
	};
	if (bc) return {
		...pack(out),
		db
	};
	const r = {
		format: out.format,
		buf: out.buf,
		offs: out.offs,
		db
	};
	if (enc && o.mode === "auto" && o.spare) r.spare = pack(layout(edge, "bc7"));
	return r;
}
/** `depth` of a pipeline, moved toward the eye. */
const 
// steady-paving-ground.js
CELL$1 = 8, SAMPLES = 12;
/** The bounds of the 8 m squares under `piece`, then [i, j, y] of those under the faces whose material `of` marks. */
function groundSamples(piece, of, matBase = 0) {
	const { buf, cluster: K } = piece;
	const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, K.off, K.count * 12), sf = new Float32Array(buf, K.off, K.count * 12);
	const sv = new Uint16Array(buf, piece.vert.off, piece.vert.count * 16), vf = new Float32Array(buf, piece.vert.off, piece.vert.count * 8);
	const runs = piece.runs?.[0] === K.count ? piece.runs : null;
	let x0 = 1e400, z0 = 1e400, x1 = -1e400, z1 = -1e400;
	for (let o = 0; o < su.length; o += 12) {
		if (su[o + 7] !== 0 || su[o + 5] < 3) continue;
		const s = sf[o + 3];
		x0 = Math.min(x0, sf[o] - s);
		x1 = Math.max(x1, sf[o] + s);
		z0 = Math.min(z0, sf[o + 2] - s);
		z1 = Math.max(z1, sf[o + 2] + s);
	}
	if (!(x1 >= x0 && z1 >= z0)) return /* @__PURE__ */ new Float32Array(0);
	const ox = Math.max(-2e3, Math.floor(x0 / CELL$1)), oz = Math.max(-2e3, Math.floor(z0 / CELL$1));
	const w = Math.min(2e3, Math.floor(x1 / CELL$1)) - ox + 1, d = Math.min(2e3, Math.floor(z1 / CELL$1)) - oz + 1;
	if (w <= 0 || d <= 0) return /* @__PURE__ */ new Float32Array(0);
	const h = new Float32Array(w * d).fill(-1e400);
	let n = 0;
	const put = (i, j, y) => {
		if (i < 0 || j < 0 || i >= w || j >= d) return;
		const k = j * w + i;
		if (h[k] === -1e400) n++;
		if (y > h[k]) h[k] = y;
	};
	for (let c = 0; c < K.count; c++) {
		const o = c * 12, m = su[o + 5];
		if (su[o + 7] !== 0 || m < 3) continue;
		const f = su[o + 4], b = su[o + 6], s = sf[o + 3];
		let from = f, to = f + m - 2;
		if (runs) {
			let r = runs[c + 1];
			const end = runs[c + 2];
			while (r < end && !of[matBase + runs[r]]) r += 2;
			if (r >= end) continue;
			from = runs[r + 1];
			let l = end - 2;
			while (l > r && !of[matBase + runs[l]]) l -= 2;
			if (l + 2 < end) to = Math.min(to, runs[l + 3]);
		}
		const most = Math.max(SAMPLES, 8 * (s / CELL$1 + 1) ** 2);
		const step = 3 * Math.max(1, Math.floor((to - from) / 3 / most));
		for (let i = from; i < to; i += step) {
			const a = b + si[i];
			if (!of[matBase + sv[a * 16 + 14]]) continue;
			const p = a * 8, q = (b + si[i + 1]) * 8, r = (b + si[i + 2]) * 8;
			const ax = vf[p], ay = vf[p + 1], az = vf[p + 2], bx = vf[q], by = vf[q + 1], bz = vf[q + 2], cx = vf[r], cy = vf[r + 1], cz = vf[r + 2];
			const ux = bx - ax, uz = bz - az, vx = cx - ax, vz = cz - az, det = ux * vz - vx * uz;
			if (det > -1e-6) continue;
			put(Math.floor((ax + bx + cx) / 3 / CELL$1) - ox, Math.floor((az + bz + cz) / 3 / CELL$1) - oz, (ay + by + cy) / 3);
			if (det > -64) continue;
			const inv = 1 / det, uy = by - ay, vy = cy - ay;
			const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - CELL$1 / 2) / CELL$1) - oz), j1 = Math.min(d - 1, Math.floor((Math.max(az, bz, cz) - CELL$1 / 2) / CELL$1) - oz);
			for (let j = j0; j <= j1; j++) {
				const mz = (j + oz) * CELL$1 + CELL$1 / 2;
				let lo = 1e400, hi = -1e400;
				if (az <= mz !== bz <= mz) {
					const x = ax + (mz - az) / (bz - az) * ux;
					lo = x;
					hi = x;
				}
				if (bz <= mz !== cz <= mz) {
					const x = bx + (mz - bz) / (cz - bz) * (cx - bx);
					if (x < lo) lo = x;
					if (x > hi) hi = x;
				}
				if (cz <= mz !== az <= mz) {
					const x = cx + (mz - cz) / (az - cz) * (ax - cx);
					if (x < lo) lo = x;
					if (x > hi) hi = x;
				}
				if (lo > hi) continue;
				const z = mz - az, i1 = Math.min(w - 1, Math.floor((hi - CELL$1 / 2) / CELL$1 + .001) - ox);
				for (let k = Math.max(0, Math.ceil((lo - CELL$1 / 2) / CELL$1 - .001) - ox); k <= i1; k++) {
					const x = (k + ox) * CELL$1 + CELL$1 / 2 - ax;
					put(k, j, ay + ((x * vz - vx * z) * uy + (ux * z - x * uz) * vy) * inv);
				}
			}
		}
	}
	const out = new Float32Array(n * 3 + 4);
	out[0] = ox;
	out[1] = oz;
	out[2] = ox + w - 1;
	out[3] = oz + d - 1;
	for (let k = 0, t = 4; k < h.length; k++) {
		if (h[k] === -1e400) continue;
		out[t++] = ox + k % w;
		out[t++] = oz + Math.floor(k / w);
		out[t++] = h[k];
	}
	return out;
}
/** Lowest vertex of `piece` around each 8 m square, for pieces that load before the ground. */
function localFeet(piece) {
	const { buf, cluster: K } = piece;
	const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
	const vf = new Float32Array(buf, piece.vert.off, piece.vert.count * 8), low = /* @__PURE__ */ new Map();
	const key = (i, j) => (i + 4096) * 8192 + j + 4096;
	for (let o = 0; o < su.length; o += 12) {
		if (su[o + 7] !== 0) continue;
		const f = su[o + 4], e = f + su[o + 5], b = su[o + 6];
		for (let i = f; i < e; i++) {
			const a = (b + si[i]) * 8, k = key(Math.floor(vf[a] / CELL$1), Math.floor(vf[a + 2] / CELL$1)), y = vf[a + 1];
			if (!(low.get(k) <= y)) low.set(k, y);
		}
	}
	const out = new Float32Array(low.size * 3);
	let t = 0;
	for (const [k, y] of low) {
		out[t++] = Math.floor(k / 8192) - 4096;
		out[t++] = k % 8192 - 4096;
		out[t++] = y;
	}
	return out;
}
/** The triangles of `piece` whose material `of` marks, nine numbers each. */
function waterTris(piece, of, matBase = 0) {
	const { buf, cluster: K } = piece;
	const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
	const sv = new Uint16Array(buf, piece.vert.off, piece.vert.count * 16), vf = new Float32Array(buf, piece.vert.off, piece.vert.count * 8);
	const runs = piece.runs?.[0] === K.count ? piece.runs : null, out = [];
	for (let c = 0; c < K.count; c++) {
		const o = c * 12, f = su[o + 4], e = f + su[o + 5] - 2, b = su[o + 6];
		if ((su[o + 7] & 3) === 3 || su[o + 5] < 3) continue;
		if (runs) {
			let r = runs[c + 1];
			const end = runs[c + 2];
			while (r < end && !of[matBase + runs[r]]) r += 2;
			if (r >= end) continue;
		}
		for (let i = f; i < e; i += 3) {
			const a = b + si[i];
			if (!of[matBase + sv[a * 16 + 14]]) continue;
			const p = a * 8, q = (b + si[i + 1]) * 8, r = (b + si[i + 2]) * 8;
			if (Math.abs((vf[q] - vf[p]) * (vf[r + 2] - vf[p + 2]) - (vf[r] - vf[p]) * (vf[q + 2] - vf[p + 2])) < 1e-6) continue;
			out.push(vf[p], vf[p + 1], vf[p + 2], vf[q], vf[q + 1], vf[q + 2], vf[r], vf[r + 1], vf[r + 2]);
		}
	}
	return Float32Array.from(out);
}
/** Whether the triangle at `i` faces up. */
function facesUp(vf, si, i, base) {
	const a = (base + si[i]) * 8, b = (base + si[i + 1]) * 8, c = (base + si[i + 2]) * 8;
	const ux = vf[b] - vf[a], uy = vf[b + 1] - vf[a + 1], uz = vf[b + 2] - vf[a + 2], vx = vf[c] - vf[a], vy = vf[c + 1] - vf[a + 1], vz = vf[c + 2] - vf[a + 2];
	const y = uz * vx - ux * vz;
	return y > 0 && y * y > .64 * ((uy * vz - uz * vy) ** 2 + y * y + (ux * vy - uy * vx) ** 2);
}
const squareOf = (i, j) => (i + 4096) * 8192 + j + 4096;
/** Highest named paving of `p` in 4 m squares. */
function namedHeights(p, matBase, named, tail = null) {
	const { buf, cluster: K } = p, out = /* @__PURE__ */ new Map();
	const si = new Uint32Array(buf, p.index.off, p.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
	const sv = new Uint16Array(buf, p.vert.off, p.vert.count * 16), vf = new Float32Array(buf, p.vert.off, p.vert.count * 8);
	const put = (i, j, y) => {
		const k = squareOf(i, j);
		if (!(out.get(k) >= y)) out.set(k, y);
	};
	for (let c = 0; c < K.count; c++) {
		const o = c * 12, f = su[o + 4], e = f + su[o + 5] - 2, b = su[o + 6];
		if (su[o + 7] !== 0 || su[o + 5] < 3) continue;
		const from = tail && tail[c * 2] >= 0 ? f + su[o + 5] - su[o + 5] % 3 - tail[c * 2 + 1] * 3 : f;
		for (let i = from; i < e; i += 3) {
			const a = b + si[i];
			if (!named[matBase + sv[a * 16 + 14]] || !facesUp(vf, si, i, b)) continue;
			const p0 = a * 8, q = (b + si[i + 1]) * 8, r = (b + si[i + 2]) * 8;
			const ax = vf[p0], ay = vf[p0 + 1], az = vf[p0 + 2], ux = vf[q] - ax, uz = vf[q + 2] - az, vx = vf[r] - ax, vz = vf[r + 2] - az;
			for (let k = 0; k < 3; k++) {
				const t = (b + si[i + k]) * 8;
				put(Math.floor(vf[t] / 4), Math.floor(vf[t + 2] / 4), vf[t + 1]);
			}
			const det = ux * vz - vx * uz;
			if (det > -8) continue;
			const x0 = Math.floor((ax + Math.min(0, ux, vx)) / 4), x1 = Math.floor((ax + Math.max(0, ux, vx)) / 4);
			const z0 = Math.floor((az + Math.min(0, uz, vz)) / 4), z1 = Math.floor((az + Math.max(0, uz, vz)) / 4);
			for (let j = z0; j <= z1; j++) for (let k = x0; k <= x1; k++) {
				const x = k * 4 + 2 - ax, z = j * 4 + 2 - az, u = (x * vz - vx * z) / det, v = (ux * z - x * uz) / det;
				if (u >= 0 && v >= 0 && u + v <= 1) put(k, j, ay + u * (vf[q + 1] - ay) + v * (vf[r + 1] - ay));
			}
		}
	}
	return out;
}
/** Whether the cluster at `o` keeps its triangles together in one record. */
const whole$1 = (si, su, o) => {
	const f = su[o + 4], n = su[o + 5] - su[o + 5] % 3;
	if (n > 384) return false;
	for (let i = f; i < f + n; i++) if (si[i] > 1023) return false;
	return true;
};
/** In the decode worker. Moves the triangles that can be paving to the end of each cluster: level faces from the
* highest down, then laid paving. `kinds` holds the kind of each material of the layer. Returns false when none can, null when clusters share indices. */
function paveAhead(p, kinds) {
	const { buf, cluster: K } = p;
	const si = new Uint32Array(buf, p.index.off, p.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
	const sv = new Uint16Array(buf, p.vert.off, p.vert.count * 16), vf = new Float32Array(buf, p.vert.off, p.vert.count * 8);
	let any = false;
	for (let i = 14; i < sv.length && !any; i += 16) any = kinds[sv[i]] > 0;
	if (!any) return false;
	const used = new Uint8Array(si.length);
	for (let o = 0; o < su.length; o += 12) {
		const f = su[o + 4], e = f + su[o + 5];
		if (e > si.length) return null;
		for (let i = f; i < e; i++) {
			if (used[i]) return null;
			used[i] = 1;
		}
	}
	const tail = new Int32Array(K.count * 2), low = new Float32Array(K.count).fill(1e400), at = new Uint32Array(K.count + 1), order = [], copy = /* @__PURE__ */ new Uint32Array(384), key = /* @__PURE__ */ new Float32Array(128), seq = [];
	let foot = 1e400, moved = false;
	for (let c = 0; c < K.count; c++) {
		const o = c * 12, f = su[o + 4], n = su[o + 5] - su[o + 5] % 3, b = su[o + 6];
		at[c] = order.length;
		if (su[o + 7] !== 0 || n < 3) continue;
		let w = 0, laid = 0, prev = -1;
		const ok = whole$1(si, su, o);
		seq.length = 0;
		for (let i = 0; i < n; i += 3) {
			const x = (b + si[f + i]) * 8, y = (b + si[f + i + 1]) * 8, z = (b + si[f + i + 2]) * 8, m = sv[x * 2 + 14];
			const bottom = Math.min(vf[x + 1], vf[y + 1], vf[z + 1]);
			if (bottom < foot) foot = bottom;
			if (m !== prev) {
				prev = m;
				if (order.indexOf(m, at[c]) < 0) order.push(m);
			}
			if (!ok) continue;
			const kind = kinds[m];
			let up = false;
			if (kind === 1) {
				up = true;
				laid++;
				key[i / 3] = -1e400;
			} else if (kind && facesUp(vf, si, f + i, b)) {
				up = true;
				key[i / 3] = (vf[x + 1] + vf[y + 1] + vf[z + 1]) / 3;
				if (key[i / 3] < low[c]) low[c] = key[i / 3];
			}
			if (up) seq.push(i / 3);
			else {
				copy[w++] = si[f + i];
				copy[w++] = si[f + i + 1];
				copy[w++] = si[f + i + 2];
			}
		}
		if (!ok) {
			tail[c * 2] = -1;
			order.length = at[c];
			continue;
		}
		if (!seq.length) {
			order.length = at[c];
			continue;
		}
		tail[c * 2] = seq.length;
		tail[c * 2 + 1] = laid;
		if (seq.length === laid && w === 0) {
			if (order.length - at[c] === 1) order.length = at[c];
			continue;
		}
		seq.sort((s, t) => key[s] === key[t] ? s - t : key[t] - key[s]);
		for (const t of seq) {
			copy[w++] = si[f + t * 3];
			copy[w++] = si[f + t * 3 + 1];
			copy[w++] = si[f + t * 3 + 2];
		}
		for (let i = 0; i < n; i++) si[f + i] = copy[i];
		moved = true;
	}
	at[K.count] = order.length;
	return {
		tail,
		low,
		at,
		order: Uint16Array.from(order),
		foot,
		moved
	};
}
/** In the decode worker. `ahead` is { kinds, ground } of the layer of `parts`. */
function prepareAhead(parts, ahead, move, water = ahead.water ? null : void 0) {
	if (water === null) try {
		water = waterTris(parts[0], ahead.water);
	} catch {
		water = void 0;
	}
	for (const p of parts) {
		if (!p.cluster.count || !p.index.count) continue;
		try {
			const out = {
				indices: p.index.count,
				clusters: p.cluster.count
			};
			if (ahead.ground) {
				out.ground = groundSamples(p, ahead.ground);
				move.push(out.ground.buffer);
			}
			if (water) {
				out.water = water.slice();
				move.push(out.water.buffer);
			}
			if (ahead.kinds) {
				const s = paveAhead(p, ahead.kinds);
				if (s) {
					Object.assign(out, s);
					move.push(s.tail.buffer, s.low.buffer, s.at.buffer, s.order.buffer);
					if (ahead.kinds.some((k) => k === 3)) {
						out.feet = localFeet(p);
						move.push(out.feet.buffer);
					}
					if (ahead.named) {
						const m = namedHeights(p, 0, ahead.named, s.tail);
						out.named = new Float64Array(m.size * 2);
						let k = 0;
						for (const [q, y] of m) {
							out.named[k++] = q;
							out.named[k++] = y;
						}
						move.push(out.named.buffer);
					}
				} else if (s === false) out.none = true;
			}
			p.paving = out;
		} catch {}
	}
}
// load-split.js
/** Returns [piece] when the piece is small or its clusters are not laid out in order. */
function splitPiece$1(p, most) {
	const n = p.cluster.count;
	if (p.buf.byteLength <= most * 1.5 || n < 2) return [p];
	const C = new Uint32Array(p.buf, p.cluster.off, n * 12), I = new Uint32Array(p.buf, p.index.off, p.index.count);
	for (let i = 12; i < C.length; i += 12) if (C[i + 4] < C[i - 8] + C[i - 7] || C[i + 6] < C[i - 6]) return [p];
	const parts = Math.ceil(p.buf.byteLength / most), step = p.buf.byteLength / parts;
	const cuts = [0];
	for (let c = 1; c < n; c++) if (C[c * 12 + 6] * 32 + C[c * 12 + 4] * 4 >= step * cuts.length && C[c * 12 + 6] > C[(c - 1) * 12 + 6]) cuts.push(c);
	cuts.push(n);
	const out = [], bytes = new Uint8Array(p.buf);
	for (let k = 0; k + 1 < cuts.length; k++) {
		const a = cuts[k], b = cuts[k + 1], last = b === n;
		const v0 = k ? C[a * 12 + 6] : 0, v1 = last ? p.vert.count : C[b * 12 + 6];
		const i0 = k ? C[a * 12 + 4] : 0, i1 = last ? p.index.count : C[b * 12 + 4];
		const cl = C.slice(a * 12, b * 12);
		for (let i = 0; i < cl.length; i += 12) {
			const f = cl[i + 4], e = f + cl[i + 5], base = cl[i + 6];
			if (e > i1) return [p];
			for (let j = f; j < e; j++) if (base + I[j] >= v1) return [p];
			cl[i + 4] = f - i0;
			cl[i + 6] = base - v0;
		}
		out.push(readPiece(writePiece({
			vert: bytes.subarray(p.vert.off + v0 * 32, p.vert.off + v1 * 32),
			index: bytes.subarray(p.index.off + i0 * 4, p.index.off + i1 * 4),
			cluster: cl,
			inst: last ? bytes.subarray(p.inst.off, p.inst.off + p.inst.bytes) : void 0
		})));
	}
	return out;
}
// mqapack.js
/** `r` and `move` of a model decoded without packing. `usage` measures laid-out parts. */
function crownOnce([r, move], j, usage, regroup = regrouped) {
	const out = regroup([r, move], j), [o, list] = out;
	if (!j.geopack) return out;
	if (!o.parts[0].geopack) prepack(o.parts, list);
	if (o.g) o.g = usage(o.parts);
	return out;
}
// \0boot-dyn
const made = { [new URL("../decode/decode.js", import.meta.url).href]: Object.assign(() => {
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
}, { one: true }) }, inst = {};
const __bootDyn = (base, what, table) => {
	let u;
	try {
		u = new URL(String(what), base).href;
	} catch {
		return import(
			/* @vite-ignore */
			what
);
	}
	const hit = table[u];
	if (hit) return hit();
	const make = made[u.split("?")[0]];
	if (make) return Promise.resolve().then(() => inst[make.one ? u.split("?")[0] : u] ??= make());
	return import(
		/* @vite-ignore */
		u
);
};
function asPiece(r) {
	if (r && r.buf && r.vert && r.cluster) {
		const p = readPiece(r.buf);
		for (const k in SEC) if ((r[k]?.count ?? 0) !== p[k].count || p[k].count && r[k].off !== p[k].off) throw new Error(`decoded ${k} disagrees with its buffer`);
		return p;
	}
	return readPiece(r);
}
async function fetchAll(url) {
	const r = await fetch(url);
	if (!r.ok) throw new Error(`${url}: ${r.status}`);
	return r.arrayBuffer();
}
/** Opens the decoder of one layer. */
async function openCodec({ name, urls, shared, layer }, load = (u) => __bootDyn(new URL("./load-codec.js", import.meta.url).href, u, {}), get = fetchAll) {
	let M, why;
	for (const u of urls) try {
		M = await load(`${u}?layer=${encodeURIComponent(layer)}`);
		break;
	} catch (e) {
		why = e;
	}
	if (!M) throw new Error(`codec ${name}: ${why?.message ?? "no decoder"}`);
	if (typeof M.decode !== "function") throw new Error(`codec ${name}: decode() is not exported`);
	const table = shared ? await get(shared) : void 0;
	await M.init?.(table);
	return async (bytes, meta) => asPiece(await M.decode(bytes, meta));
}
// load-reopen.js
/** Milliseconds before the first retry and the longest wait. */
const LONGEST = 8e3;
/** Browsers remember a failed import of an address, so each try asks at another. */
const again = (spec, n) => n ? {
	...spec,
	urls: spec.urls.map((u) => `${u}?layer=${encodeURIComponent(spec.layer)}&again=${n}&`)
} : spec;
/** `open` is openCodec of load-codec.js. */
function reopeners(open, clock = () => performance.now()) {
	const all = /* @__PURE__ */ new Map(), stats = {
		failed: 0,
		retried: 0,
		recovered: 0,
		gaveUp: 0
	};
	function attempt(c) {
		const tries = c.opens ? 0 : 4;
		c.p = (async () => {
			for (let i = 0;; i++) {
				if (c.opens) stats.retried++;
				try {
					const d = await open(again(c.spec, c.opens++));
					if (c.opens > 1) stats.recovered++;
					c.err = null;
					return d;
				} catch (e) {
					c.err = e ?? /* @__PURE__ */ new Error("decoder did not open");
					stats.failed++;
					if (i >= tries || c.opens >= 10) break;
					await new Promise((ok) => setTimeout(ok, Math.min(LONGEST, 500 * 2 ** i)));
				}
			}
			c.p = null;
			c.next = clock() + LONGEST * (c.opens - 4);
			if (c.opens >= 10) stats.gaveUp++;
			throw c.err;
		})();
		return c.p;
	}
	return {
		stats,
		add(id, spec) {
			all.set(id, {
				spec,
				p: null,
				opens: 0,
				next: 0,
				err: null
			});
		},
		async decode(id, bytes, meta) {
			const c = all.get(id);
			if (!c) throw new Error("unknown codec");
			if (!c.p) {
				if (c.err && (c.opens >= 10 || clock() < c.next)) throw c.err;
				attempt(c);
			}
			return (await c.p)(bytes, meta);
		}
	};
}
const OPEN = 1e9;
const ANISO = 8;
/** Share of the mapped area allowed to be stretched further than the value kept. */
const STRAY = .02;
const BINS = 96, LOW = -6, PER = 8;
const binOf = (s) => Math.max(0, Math.min(95, Math.ceil((Math.log2(s) - LOW) * PER)));
const valOf = (b) => 2 ** (b / PER + LOW);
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
				if (acc >= r.sum * STRAY) break;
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
/**
* Rows of piece `p`. `M` is the layer's material table. `grid` 0 measures a model in its own frame.
* Returns { rows, inst }.
*/
function measure(p, M, grid) {
	const f = new Float32Array(p.buf, p.vert.off, p.vert.count * 8), u = new Uint32Array(p.buf, p.vert.off, p.vert.count * 8);
	const I = new Uint32Array(p.buf, p.index.off, p.index.count);
	const cf = new Float32Array(p.buf, p.cluster.off, p.cluster.count * 12), cu = new Uint32Array(p.buf, p.cluster.off, p.cluster.count * 12);
	const R = new Rows(grid), nm = M.length / 6, held = [];
	for (let c = 0; c < cu.length; c += 12) {
		if ((cu[c + 7] & 3) === 3) continue;
		const first = cu[c + 4], end = first + cu[c + 5], base = cu[c + 6];
		const near = Math.max(0, cf[c + 8] || 0), far = cf[c + 9] > 0 ? cf[c + 9] : OPEN, gx = grid ? cf[c + 10] : 0, gz = grid ? cf[c + 11] : 0;
		let lastM = -1, lastK = -1;
		held.length = 0;
		for (let i = first; i + 2 < end; i += 3) {
			const a = (base + I[i]) * 8, m = u[a + 7] & 65535;
			if (m >= nm) continue;
			const t = m * 6;
			if (M[t + 2] < 0 && M[t + 3] < 0 && M[t + 4] < 0 && M[t + 5] < 0) continue;
			const b = (base + I[i + 1]) * 8, d = (base + I[i + 2]) * 8;
			const x0 = f[a], y0 = f[a + 1], z0 = f[a + 2];
			const e1x = f[b] - x0, e1y = f[b + 1] - y0, e1z = f[b + 2] - z0, e2x = f[d] - x0, e2y = f[d + 1] - y0, e2z = f[d + 2] - z0;
			const u1 = (f[b + 4] - f[a + 4]) * M[t], v1 = (f[b + 5] - f[a + 5]) * M[t + 1], u2 = (f[d + 4] - f[a + 4]) * M[t], v2 = (f[d + 5] - f[a + 5]) * M[t + 1];
			const det = u1 * v2 - u2 * v1, ad = Math.abs(det);
			const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, area = Math.sqrt(nx * nx + ny * ny + nz * nz);
			if (!(area > 1e-8) || !(ad > 1e-12)) continue;
			const k = 1 / det;
			const tx = (v2 * e1x - v1 * e2x) * k, ty = (v2 * e1y - v1 * e2y) * k, tz = (v2 * e1z - v1 * e2z) * k;
			const bx = (u1 * e2x - u2 * e1x) * k, by = (u1 * e2y - u2 * e1y) * k, bz = (u1 * e2z - u2 * e1z) * k;
			const A = tx * tx + ty * ty + tz * tz, B = bx * bx + by * by + bz * bz, C = tx * bx + ty * by + tz * bz, h = (A - B) / 2;
			const big = Math.sqrt((A + B) / 2 + Math.sqrt(h * h + C * C));
			const s = Math.min(big, area / ad / big * ANISO);
			if (!(s > 0)) continue;
			const bin = binOf(s), w = area;
			const lx = Math.min(x0, f[b], f[d]), hx = Math.max(x0, f[b], f[d]), ly = Math.min(y0, f[b + 1], f[d + 1]), hy = Math.max(y0, f[b + 1], f[d + 1]), lz = Math.min(z0, f[b + 2], f[d + 2]), hz = Math.max(z0, f[b + 2], f[d + 2]);
			const put = (cx, cz, X0, Z0, X1, Z1) => {
				const key = grid ? Math.floor(cx / grid) * 65536 + Math.floor(cz / grid) : 0;
				if (m !== lastM || key !== lastK) {
					lastM = m;
					lastK = key;
					held.length = 0;
					for (let q = 2; q < 6; q++) {
						const id = M[t + q];
						if (id >= 0 && (q === 2 || id !== M[t + 2])) held.push(R.at(id, cx, cz, near, far, gx, gz));
					}
				}
				for (let q = 0; q < held.length; q++) {
					const r = held[q];
					R.grow(r, X0, ly, Z0, X1, hy, Z1);
					r.bins[bin] += w;
					r.sum += w;
					if (bin > r.top) r.top = bin;
				}
			};
			const span = Math.max(hx - lx, hz - lz);
			if (!grid || span <= grid || span > grid * 16) {
				put((lx + hx) / 2, (lz + hz) / 2, lx, lz, hx, hz);
				continue;
			}
			for (let gi = Math.floor(lx / grid); gi <= Math.floor(hx / grid); gi++) for (let gj = Math.floor(lz / grid); gj <= Math.floor(hz / grid); gj++) put((gi + .5) * grid, (gj + .5) * grid, Math.max(lx, gi * grid), Math.max(lz, gj * grid), Math.min(hx, (gi + 1) * grid), Math.min(hz, (gj + 1) * grid));
		}
	}
	const n = grid ? p.inst.count : 0, inst = new Float32Array(n * 7);
	if (n) {
		const F = new Float32Array(p.buf, p.inst.off, n * 16), U = new Uint32Array(p.buf, p.inst.off, n * 16);
		for (let i = 0; i < n; i++) {
			const o = i * 16, q = i * 7;
			inst[q] = F[o + 3];
			inst[q + 1] = F[o + 7];
			inst[q + 2] = F[o + 11];
			inst[q + 3] = Math.max(Math.hypot(F[o], F[o + 4], F[o + 8]), Math.hypot(F[o + 1], F[o + 5], F[o + 9]), Math.hypot(F[o + 2], F[o + 6], F[o + 10]));
			inst[q + 4] = U[o + 12];
			inst[q + 5] = Math.max(0, F[o + 14] || 0);
			inst[q + 6] = F[o + 15] > 0 ? F[o + 15] : OPEN;
		}
	}
	return {
		rows: R.done(),
		inst
	};
}
/** The distance beyond which nothing of a piece shows, for its own clusters and per model ([model, far, ...]), and the box [x0, z0, x1, z1] of the points it is measured from. */
function reachOf(p) {
	const cf = new Float32Array(p.buf, p.cluster.off, p.cluster.count * 12), cu = new Uint32Array(p.buf, p.cluster.off, p.cluster.count * 12);
	let far = 0;
	const box = [
		1e400,
		1e400,
		-1e400,
		-1e400
	];
	const hold = (x, z) => {
		if (x < box[0]) box[0] = x;
		if (z < box[1]) box[1] = z;
		if (x > box[2]) box[2] = x;
		if (z > box[3]) box[3] = z;
	};
	for (let c = 0; c < cu.length; c += 12) if (cu[c + 5]) {
		far = Math.max(far, cf[c + 9] > 0 ? cf[c + 9] : OPEN);
		hold(cf[c + 10], cf[c + 11]);
	}
	const n = p.inst.count, by = /* @__PURE__ */ new Map();
	if (n) {
		const F = new Float32Array(p.buf, p.inst.off, n * 16), U = new Uint32Array(p.buf, p.inst.off, n * 16);
		for (let i = 0; i < n * 16; i += 16) {
			const f = F[i + 15] > 0 ? F[i + 15] : OPEN, m = U[i + 12];
			if (!(by.get(m) >= f)) by.set(m, f);
			hold(F[i + 3], F[i + 11]);
		}
	}
	return {
		far: Math.min(far, OPEN),
		inst: [...by].flat(),
		box
	};
}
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
const grow$1 = (a, n) => {
	if (n <= a.length) return a;
	const x = new a.constructor(Math.max(n, a.length * 2));
	x.set(a);
	return x;
};
const whole = (n) => n - n % 3;
let now = /* @__PURE__ */ new Uint32Array(16384), nowLen = 0;
/** Writes the runs of `piece` into `now`. False when a cluster reaches outside the piece. */
function survey(piece) {
	const { buf } = piece, nc = piece.cluster.count, nv = piece.vert.count;
	const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, piece.cluster.off, nc * 12), sv = new Uint16Array(buf, piece.vert.off, nv * 16);
	lent = null;
	splitDone(null, null, null);
	keptNone();
	let R = now = grow$1(now, nc + 2), w = nc + 2;
	R[0] = nc;
	for (let c = 0; c < nc; c++) {
		R[c + 1] = w;
		const o = c * 12;
		if ((su[o + 7] & 3) > 1) continue;
		const f = su[o + 4], e = f + whole(su[o + 5]), base = su[o + 6];
		if (e > si.length) return false;
		let prev = -1;
		for (let i = f; i < e; i += 3) {
			const v = base + si[i];
			if (v >= nv) return false;
			const m = sv[v * 16 + 14];
			if (m !== prev) {
				prev = m;
				if (w + 2 > R.length) R = now = grow$1(R, w + 2);
				R[w++] = m;
				R[w++] = i;
			}
		}
	}
	R[nc + 1] = w;
	nowLen = w;
	return true;
}
/** For the decode worker: gives each decoded piece its runs and adds them to the transfer list. */
function prepare(parts, move) {
	for (const p of parts) {
		if (!p.cluster.count || !p.index.count) continue;
		try {
			if (!survey(p)) continue;
			p.runs = now.slice(0, nowLen);
			move.push(p.runs.buffer);
		} catch {}
	}
}
let lent = null;
(/* @__PURE__ */ new Int8Array(65536)).fill(-1);
// big-cells-cut.js
function cutAhead(split) {
	return function(piece, ...rest) {
		if (!piece || piece instanceof ArrayBuffer || !("ahead" in piece || "aheadRuns" in piece)) return split.call(this, piece, ...rest);
		const p = { ...piece };
		delete p.ahead;
		delete p.aheadRuns;
		return split.call(this, p, ...rest);
	};
}
// steady-cover-split.js
/** Metres a triangle may reach over a border without being cut. */
const SNAP = .01;
const MOST = 384;
let map = /* @__PURE__ */ new Int32Array(4096), seen$1 = /* @__PURE__ */ new Int32Array(4096), gen = 0;
const grow = (a, n) => {
	if (n <= a.length) return a;
	const b = new a.constructor(Math.max(n, a.length * 2));
	b.set(a);
	return b;
};
function unOct(w, out) {
	let u = (w << 16 >> 16) / 32767, v = (w >> 16) / 32767;
	const z = 1 - Math.abs(u) - Math.abs(v);
	if (z < 0) {
		const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1), b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1);
		u = a;
		v = b;
	}
	const l = Math.hypot(u, v, z) || 1;
	out[0] = u / l;
	out[1] = v / l;
	out[2] = z / l;
}
/** Rects in a grid, each list ascending. */
function index(rects, spill = 0) {
	const n = rects.length, R = new Float64Array(n * 4);
	let x0 = 1e400, z0 = 1e400, x1 = -1e400, z1 = -1e400, live = 0;
	for (let i = 0; i < n; i++) {
		const r = rects[i] ?? [], a = Math.fround(+r[0]), b = Math.fround(+r[1]), c = Math.fround(+r[2]), d = Math.fround(+r[3]);
		if (!(c > a && d > b) || !Number.isFinite(a + b + c + d)) {
			R.set([
				1e400,
				1e400,
				-1e400,
				-1e400
			], i * 4);
			continue;
		}
		R.set([
			a,
			b,
			c,
			d
		], i * 4);
		x0 = Math.min(x0, a);
		z0 = Math.min(z0, b);
		x1 = Math.max(x1, c);
		z1 = Math.max(z1, d);
		live++;
	}
	const side = live > 8 ? Math.min(64, Math.ceil(Math.sqrt(live))) : 1;
	const sx = live ? (x1 - x0) / side : 1, sz = live ? (z1 - z0) / side : 1;
	const ix = (x) => Math.max(0, Math.min(side - 1, Math.floor((x - x0) / sx))), iz = (z) => Math.max(0, Math.min(side - 1, Math.floor((z - z0) / sz)));
	const cells = Array.from({ length: side * side }, () => []);
	for (let i = 0; i < n; i++) {
		if (!(R[i * 4 + 2] > R[i * 4])) continue;
		for (let j = iz(R[i * 4 + 1] - SNAP); j <= iz(R[i * 4 + 3] + SNAP); j++) for (let k = ix(R[i * 4] - SNAP); k <= ix(R[i * 4 + 2] + SNAP); k++) cells[j * side + k].push(i);
	}
	const stamp = new Int32Array(n);
	let gen = 0;
	const inside = (x, z) => {
		if (!live || x < x0 || x > x1 || z < z0 || z > z1) return -1;
		const l = cells[iz(z) * side + ix(x)];
		let edge = -1;
		for (let k = 0; k < l.length; k++) {
			const i = l[k], o = i * 4;
			if (x < R[o] || x > R[o + 2] || z < R[o + 1] || z > R[o + 3]) continue;
			if (x < R[o + 2] && z < R[o + 3]) return i;
			if (edge < 0) edge = i;
		}
		return edge;
	};
	return {
		R,
		/** Rect of a point. The far border belongs to it where no other rect begins there. */
		at(x, z) {
			const i = inside(x, z);
			if (i >= 0 || !spill || !live) return i;
			let best = -1, bd = spill;
			for (let k = 0; k < n; k++) {
				const o = k * 4, d = Math.hypot(Math.max(R[o] - x, 0, x - R[o + 2]), Math.max(R[o + 1] - z, 0, z - R[o + 3]));
				if (d <= bd && (best < 0 || d < bd)) {
					best = k;
					bd = d;
				}
			}
			return best;
		},
		near(a, b, c, d, out) {
			out.length = 0;
			if (!live || c < x0 || a > x1 || d < z0 || b > z1) return out;
			const i0 = ix(a), i1 = ix(c), j0 = iz(b), j1 = iz(d);
			gen++;
			for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
				const l = cells[j * side + i];
				for (let k = 0; k < l.length; k++) {
					const r = l[k], o = r * 4;
					if (stamp[r] === gen) continue;
					stamp[r] = gen;
					if (c >= R[o] - .01 && a <= R[o + 2] + .01 && d >= R[o + 1] - .01 && b <= R[o + 3] + .01) out.push(r);
				}
			}
			if (i0 !== i1 || j0 !== j1) out.sort((p, q) => p - q);
			return out;
		}
	};
}
const W = 5;
/** Cuts `poly` at axis = at. Both halves share the cut points, computed the same way from either side. */
function halve(poly, axis, at, lo, hi) {
	const n = poly.length / W;
	for (let k = 0; k < n; k++) {
		const a = k * W, b = (k + 1) % n * W, da = poly[a + axis] - at, db = poly[b + axis] - at;
		if (da <= 0) for (let j = 0; j < W; j++) lo.push(poly[a + j]);
		if (da >= 0) for (let j = 0; j < W; j++) hi.push(poly[a + j]);
		if (da < 0 && db > 0 || da > 0 && db < 0) {
			const flip = da > db, p = flip ? b : a, q = flip ? a : b;
			const t = (at - poly[p + axis]) / (poly[q + axis] - poly[p + axis]);
			for (let j = 0; j < 4; j++) {
				const v = j === axis ? at : poly[p + j] + (poly[q + j] - poly[p + j]) * t;
				lo.push(v);
				hi.push(v);
			}
			lo.push(-1);
			hi.push(-1);
		}
	}
}
/** Area of a polygon in the barycentric plane, so that upright triangles count. */
function area(poly) {
	let s = 0;
	const n = poly.length / W;
	for (let k = 1; k + 1 < n; k++) s += (poly[k * W + 2] - poly[2]) * (poly[(k + 1) * W + 3] - poly[3]) - (poly[(k + 1) * W + 2] - poly[2]) * (poly[k * W + 3] - poly[3]);
	return Math.abs(s);
}
/** Whether the box of a triangle or cluster reaches into rect o. One lying along a border counts. */
function reaches(R, o, x0, z0, x1, z1) {
	const x = x1 - x0 <= .02 ? x1 >= R[o] - .01 && x0 <= R[o + 2] + .01 : x1 > R[o] + .01 && x0 < R[o + 2] - .01;
	const z = z1 - z0 <= .02 ? z1 >= R[o + 1] - .01 && z0 <= R[o + 3] + .01 : z1 > R[o + 1] + .01 && z0 < R[o + 3] - .01;
	return x && z;
}
/** Splits `poly` into the part inside rect o and the parts outside it. */
function cutOut(poly, R, o, out) {
	let rest = poly;
	for (let k = 0; k < 4; k++) {
		const axis = k & 1, at = R[o + k], lo = [], hi = [];
		let min = 1e400, max = -1e400;
		for (let j = axis; j < rest.length; j += W) {
			min = Math.min(min, rest[j]);
			max = Math.max(max, rest[j]);
		}
		if (k < 2 ? min >= at - .01 : max <= at + .01) continue;
		if (k < 2 ? max <= at + .01 : min >= at - .01) {
			out.push(rest);
			return null;
		}
		halve(rest, axis, at, lo, hi);
		const outside = k < 2 ? lo : hi;
		rest = k < 2 ? hi : lo;
		if (outside.length >= 15 && area(outside) > 1e-7) out.push(outside);
		if (rest.length < 15 || area(rest) <= 1e-7) return null;
	}
	return rest;
}
function groupsOf(of, n) {
	const at = new Int32Array(n + 1);
	for (let i = 0; i < of.length; i++) if (of[i] >= 0) at[of[i] + 1]++;
	for (let i = 0; i < n; i++) at[i + 1] += at[i];
	const list = new Int32Array(at[n]), fill = at.slice(0, n);
	for (let i = 0; i < of.length; i++) if (of[i] >= 0) list[fill[of[i]]++] = i;
	return {
		at,
		list
	};
}
/** `tagged` of a piece whose cluster c became the clusters start[c] .. start[c + 1]. */
function retag(tagged, start, first = 0) {
	if (!tagged) return tagged ?? null;
	const n = start.length - 1, end = (c) => start[Math.max(0, Math.min(n, c - first))];
	const objects = (tagged.objects ?? []).map((r) => {
		if (!Array.isArray(r) || !Number.isInteger(r[1]) || !Number.isInteger(r[2])) return r;
		const a = end(r[1]), b = end(r[1] + r[2]), q = r.slice();
		q[1] = a;
		q[2] = b - a;
		return q;
	}).filter((r) => !Array.isArray(r) || r[2] > 0);
	return {
		...tagged,
		objects
	};
}
function owned(rows, owners, n, first) {
	if (!owners || !Array.isArray(rows)) return null;
	const get = owners instanceof Map ? (k) => owners.get(k) : (k) => Object.hasOwn(owners, k) ? owners[k] : void 0;
	let out = null;
	for (const r of rows) {
		if (!Array.isArray(r)) continue;
		const o = get(r[0]);
		if (!Number.isInteger(o)) continue;
		out ??= new Int32Array(n).fill(-2);
		for (let k = Math.max(0, r[1] - first), e = Math.min(n, r[1] + r[2] - first); k < e; k++) out[k] = o;
	}
	return out;
}
function splitPiece(piece, rects, opts = {}) {
	const raw = piece instanceof ArrayBuffer, p = raw ? readPiece(piece) : piece;
	const list = rects ?? [], spill = opts.spill ?? 0, X = index(list, spill), R = X.R;
	const nc = p.cluster.count, ni = p.inst.count;
	const tagged = opts.tagged ?? p.tagged ?? null, first = opts.first ?? 0;
	const ownC = owned(tagged?.objects, opts.owners, nc, first), ownI = owned(tagged?.iobjects, opts.owners, ni, 0);
	const minNear = opts.minNear ?? -1e400;
	let nGroups = list.length;
	if (ownC) {
		for (let i = 0; i < nc; i++) if (ownC[i] >= nGroups) nGroups = ownC[i] + 1;
	}
	const ofI = new Int32Array(ni);
	if (ni) {
		const f = new Float32Array(p.buf, p.inst.off, ni * 16);
		for (let i = 0; i < ni; i++) ofI[i] = ownI && ownI[i] !== -2 ? ownI[i] : X.at(f[i * 16 + 3], f[i * 16 + 11]);
	}
	const cu = new Uint32Array(p.buf, p.cluster.off, nc * 12), cf = new Float32Array(p.buf, p.cluster.off, nc * 12);
	const si = new Uint32Array(p.buf, p.index.off, p.index.count);
	const vu = new Uint32Array(p.buf, p.vert.off, p.vert.count * 8), vf = new Float32Array(p.buf, p.vert.off, p.vert.count * 8);
	const whole = new Int32Array(nc), start = new Int32Array(nc + 1);
	const cand = [], tc = [], near = /* @__PURE__ */ new Map();
	let cut = false;
	const triOwner = (a, b, c) => {
		const ax = vf[a * 8], az = vf[a * 8 + 2], bx = vf[b * 8], bz = vf[b * 8 + 2], cx = vf[c * 8], cz = vf[c * 8 + 2];
		const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
		let other = false, hit = -1;
		for (let k = 0; k < cand.length; k++) {
			const r = cand[k], o = r * 4;
			if (x0 >= R[o] - .01 && z0 >= R[o + 1] - .01 && x1 <= R[o + 2] + .01 && z1 <= R[o + 3] + .01) return r;
			if (reaches(R, o, x0, z0, x1, z1)) {
				hit = r;
				break;
			}
		}
		if (hit < 0) return X.at((ax + bx + cx) / 3, (az + bz + cz) / 3);
		tc.length = 0;
		for (let k = 0; k < cand.length; k++) {
			const r = cand[k], o = r * 4;
			if (x1 >= R[o] - .01 && x0 <= R[o + 2] + .01 && z1 >= R[o + 1] - .01 && z0 <= R[o + 3] + .01) {
				tc.push(r);
				if (r !== hit) other = true;
			}
		}
		if (spill && !other && X.at(ax, az) === hit && X.at(bx, bz) === hit && X.at(cx, cz) === hit) return hit;
		return -2;
	};
	for (let c = 0; c < nc; c++) {
		const o = c * 12, f0 = cu[o + 4], n = cu[o + 5] - cu[o + 5] % 3, base = cu[o + 6];
		let w;
		if (ownC && ownC[c] !== -2) w = ownC[c];
		else if (cf[o + 8] < minNear) w = -1;
		else if (opts.anchor && (Math.abs(cf[o + 10] - opts.anchor[0]) > .01 || Math.abs(cf[o + 11] - opts.anchor[1]) > .01)) w = -1;
		else if (opts.whole) w = X.at(cf[o + 10], cf[o + 11]);
		else if (!n) w = X.at(cf[o], cf[o + 2]);
		else {
			let x0 = 1e400, z0 = 1e400, x1 = -1e400, z1 = -1e400;
			for (let t = 0; t < n; t++) {
				const v = (base + si[f0 + t]) * 8, x = vf[v], z = vf[v + 2];
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (z < z0) z0 = z;
				if (z > z1) z1 = z;
			}
			X.near(x0, z0, x1, z1, cand);
			w = -1;
			for (let k = 0; k < cand.length; k++) {
				const r = cand[k], q = r * 4;
				if (x0 >= R[q] - .01 && z0 >= R[q + 1] - .01 && x1 <= R[q + 2] + .01 && z1 <= R[q + 3] + .01) {
					w = r;
					break;
				}
				if (reaches(R, q, x0, z0, x1, z1)) {
					w = -2;
					break;
				}
			}
			if (w === -1 && (cand.length || spill)) w = -2;
			if (w === -2) {
				let one = -3;
				for (let t = 0; t < n; t += 3) {
					const r = triOwner(base + si[f0 + t], base + si[f0 + t + 1], base + si[f0 + t + 2]);
					if (r === -2 || one !== -3 && r !== one) {
						one = -2;
						break;
					}
					one = r;
				}
				w = one;
				if (w === -2) near.set(c, cand.slice());
			}
		}
		whole[c] = w;
		if (w === -2) cut = true;
	}
	if (!cut) {
		for (let c = 0; c <= nc; c++) start[c] = c;
		const res = {
			piece,
			of: whole,
			ofI,
			from: start.slice(0, nc),
			tagged: tagged && first ? retag(tagged, start, first) : tagged,
			groups: groupsOf(whole, nGroups)
		};
		if (opts.geopack && !p.geopack) {
			prepack([p], []);
			if (raw) res.geopack = p.geopack;
		}
		return res;
	}
	let ov = new Uint32Array(Math.max(1024, Math.ceil(p.vert.count * 1.2)) * 8), ovf = new Float32Array(ov.buffer), nv = 0;
	let oi = new Uint32Array(Math.max(1024, Math.ceil(p.index.count * 1.2))), ni2 = 0;
	let oc = new Uint32Array(Math.max(16, nc * 2) * 12), ocf = new Float32Array(oc.buffer), nk = 0;
	let of = new Int32Array(Math.max(16, nc * 2)), from = new Int32Array(of.length);
	const roomV = (k) => {
		if ((nv + k) * 8 > ov.length) {
			ov = grow(ov, (nv + k) * 8);
			ovf = new Float32Array(ov.buffer);
		}
	};
	const roomC = () => {
		if ((nk + 1) * 12 > oc.length) {
			oc = grow(oc, (nk + 1) * 12);
			ocf = new Float32Array(oc.buffer);
		}
		of = grow(of, nk + 1);
		from = grow(from, nk + 1);
	};
	map = grow(map, p.vert.count);
	seen$1 = grow(seen$1, p.vert.count);
	const emit = (c, r, vb, ib, pad) => {
		roomC();
		const o = c * 12, t = nk * 12;
		for (let k = 0; k < 12; k++) oc[t + k] = cu[o + k];
		oc[t + 4] = ib;
		oc[t + 5] = ni2 - ib;
		oc[t + 6] = vb;
		let x0 = 1e400, y0 = 1e400, z0 = 1e400, x1 = -1e400, y1 = -1e400, z1 = -1e400;
		for (let v = vb * 8; v < nv * 8; v += 8) {
			const x = ovf[v], y = ovf[v + 1], z = ovf[v + 2];
			if (x < x0) x0 = x;
			if (x > x1) x1 = x;
			if (y < y0) y0 = y;
			if (y > y1) y1 = y;
			if (z < z0) z0 = z;
			if (z > z1) z1 = z;
		}
		const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
		let rr = 0;
		for (let v = vb * 8; v < nv * 8; v += 8) {
			const x = ovf[v] - mx, y = ovf[v + 1] - my, z = ovf[v + 2] - mz, l = x * x + y * y + z * z;
			if (l > rr) rr = l;
		}
		ocf[t] = mx;
		ocf[t + 1] = my;
		ocf[t + 2] = mz;
		ocf[t + 3] = Math.sqrt(rr) + pad;
		of[nk] = r;
		from[nk] = c;
		nk++;
	};
	const n0 = [
		0,
		0,
		0
	], n1 = [
		0,
		0,
		0
	], n2 = [
		0,
		0,
		0
	];
	const blend = (a, b, c, u, v) => {
		const w = 1 - u - v, t = nv * 8;
		roomV(1);
		for (const k of [
			0,
			1,
			2,
			4,
			5
		]) ovf[t + k] = vf[a * 8 + k] * w + vf[b * 8 + k] * u + vf[c * 8 + k] * v;
		const na = vu[a * 8 + 3], nb = vu[b * 8 + 3], nd = vu[c * 8 + 3];
		if (na === nb && nb === nd) ov[t + 3] = na;
		else {
			unOct(na, n0);
			unOct(nb, n1);
			unOct(nd, n2);
			const x = n0[0] * w + n1[0] * u + n2[0] * v, y = n0[1] * w + n1[1] * u + n2[1] * v, z = n0[2] * w + n1[2] * u + n2[2] * v;
			ov[t + 3] = Math.abs(x) + Math.abs(y) + Math.abs(z) > 1e-6 ? octEncode(x, y, z) : na;
		}
		const ka = vu[a * 8 + 6], kb = vu[b * 8 + 6], kc = vu[c * 8 + 6];
		if (ka === kb && kb === kc) ov[t + 6] = ka;
		else {
			let col = 0;
			for (let s = 0; s < 32; s += 8) col |= Math.max(0, Math.min(255, Math.round((ka >>> s & 255) * w + (kb >>> s & 255) * u + (kc >>> s & 255) * v))) << s;
			ov[t + 6] = col >>> 0;
		}
		ov[t + 7] = vu[a * 8 + 7];
		return nv++;
	};
	const bins = /* @__PURE__ */ new Map(), binList = [], cuts = /* @__PURE__ */ new Map(), order = [];
	const bin = (r) => {
		let b = bins.get(r);
		if (!b) {
			bins.set(r, b = {
				r,
				tris: []
			});
			binList.push(b);
		}
		return b;
	};
	const fan = (r, poly, a, b, c) => {
		const B = bin(r).tris, src = [
			a,
			b,
			c
		];
		for (let k = 1; k + 1 < poly.length / W; k++) {
			const i = k * W, j = i + W;
			const s = (poly[i + 2] - poly[2]) * (poly[j + 3] - poly[3]) - (poly[j + 2] - poly[2]) * (poly[i + 3] - poly[3]);
			if (Math.abs(s) < 1e-8) continue;
			B.push(-1 - a, b, c);
			for (const q of [
				0,
				i,
				j
			]) B.push(poly[q + 4] >= 0 ? src[poly[q + 4]] : -1, poly[q + 2], poly[q + 3], poly[q], poly[q + 1]);
		}
	};
	for (let c = 0; c < nc; c++) {
		start[c] = nk;
		const o = c * 12, f0 = cu[o + 4], n = cu[o + 5] - cu[o + 5] % 3, base = cu[o + 6];
		if (whole[c] !== -2) {
			roomC();
			oi = grow(oi, ni2 + n);
			const vb = nv, ib = ni2, t = nk * 12;
			let top = 0;
			for (let k = 0; k < n; k++) if (si[f0 + k] > top) top = si[f0 + k];
			if (n && top < 1024 && base + top < p.vert.count) {
				roomV(top + 1);
				ov.set(vu.subarray(base * 8, (base + top + 1) * 8), nv * 8);
				oi.set(si.subarray(f0, f0 + n), ni2);
				nv += top + 1;
				ni2 += n;
			} else {
				roomV(n);
				gen++;
				for (let k = 0; k < n; k++) {
					const v = base + si[f0 + k];
					if (seen$1[v] !== gen) {
						seen$1[v] = gen;
						map[v] = nv - vb;
						for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
						nv++;
					}
					oi[ni2++] = map[v];
				}
			}
			for (let k = 0; k < 12; k++) oc[t + k] = cu[o + k];
			oc[t + 4] = ib;
			oc[t + 5] = n;
			oc[t + 6] = vb;
			of[nk] = whole[c];
			from[nk] = c;
			nk++;
			continue;
		}
		bins.clear();
		binList.length = 0;
		const own = near.get(c);
		cand.length = 0;
		for (let k = 0; k < own.length; k++) cand.push(own[k]);
		let rr = 0;
		for (let t = 0; t < n; t += 3) {
			const a = base + si[f0 + t], b = base + si[f0 + t + 1], d = base + si[f0 + t + 2];
			for (let k = 0; k < 3; k++) {
				const v = (base + si[f0 + t + k]) * 8, x = vf[v] - cf[o], y = vf[v + 1] - cf[o + 1], z = vf[v + 2] - cf[o + 2], l = x * x + y * y + z * z;
				if (l > rr) rr = l;
			}
			const r = triOwner(a, b, d);
			if (r !== -2) {
				bin(r).tris.push(a, b, d);
				continue;
			}
			let rest = [[
				vf[a * 8],
				vf[a * 8 + 2],
				0,
				0,
				0,
				vf[b * 8],
				vf[b * 8 + 2],
				1,
				0,
				1,
				vf[d * 8],
				vf[d * 8 + 2],
				0,
				1,
				2
			]];
			for (let k = 0; k < tc.length && rest.length; k++) {
				const next = [];
				for (const poly of rest) {
					const inside = cutOut(poly, R, tc[k] * 4, next);
					if (inside) fan(tc[k], inside, a, b, d);
				}
				rest = next;
			}
			for (const poly of rest) {
				let x = 0, z = 0;
				const m = poly.length / W;
				for (let k = 0; k < m; k++) {
					x += poly[k * W];
					z += poly[k * W + 1];
				}
				fan(X.at(x / m, z / m), poly, a, b, d);
			}
		}
		const pad = Math.max(0, cf[o + 3] - Math.sqrt(rr));
		for (const { r, tris } of binList) {
			if (!tris.length) continue;
			let vb = nv, ib = ni2;
			gen++;
			cuts.clear();
			order.length = 0;
			let count = 0;
			for (let t = 0; t < tris.length;) {
				const whole3 = tris[t] >= 0;
				for (let k = 0; k < 3; k++) {
					const v = whole3 ? tris[t + k] : tris[t + 3 + k * 5];
					if (v >= 0 && seen$1[v] !== gen) {
						seen$1[v] = gen;
						order.push(v);
					}
				}
				count += 3;
				t += whole3 ? 3 : 18;
			}
			const sorted = Int32Array.from(order).sort();
			oi = grow(oi, ni2 + count);
			if (count <= MOST) {
				roomV(order.length);
				for (let k = 0; k < sorted.length; k++) {
					const v = sorted[k];
					map[v] = k;
					for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
					nv++;
				}
			} else gen++;
			for (let t = 0; t < tris.length;) {
				if (ni2 - ib + 3 > MOST) {
					emit(c, r, vb, ib, pad);
					vb = nv;
					ib = ni2;
					gen++;
					cuts.clear();
				}
				roomV(4);
				if (tris[t] >= 0) {
					for (let k = 0; k < 3; k++) {
						const v = tris[t + k];
						if (seen$1[v] !== gen) {
							seen$1[v] = gen;
							map[v] = nv - vb;
							for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
							nv++;
						}
						oi[ni2++] = map[v];
					}
					t += 3;
					continue;
				}
				const a = -1 - tris[t], b = tris[t + 1], d = tris[t + 2];
				const flat = vu[a * 8 + 7] === vu[b * 8 + 7] && vu[a * 8 + 7] === vu[d * 8 + 7];
				for (let k = 0; k < 3; k++) {
					const q = t + 3 + k * 5, v = tris[q];
					if (v >= 0) {
						if (seen$1[v] !== gen) {
							seen$1[v] = gen;
							map[v] = nv - vb;
							for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
							nv++;
						}
						if (!flat && k === 0 && vu[v * 8 + 7] !== vu[a * 8 + 7]) {
							for (let j = 0; j < 8; j++) ov[nv * 8 + j] = vu[v * 8 + j];
							ov[nv * 8 + 7] = vu[a * 8 + 7];
							oi[ni2++] = nv++ - vb;
						} else oi[ni2++] = map[v];
					} else {
						const u = tris[q + 1], w = tris[q + 2];
						const key = u === 0 ? `${Math.min(a, d)},${Math.max(a, d)}` : w === 0 ? `${Math.min(a, b)},${Math.max(a, b)}` : Math.abs(u + w - 1) < 1e-9 ? `${Math.min(b, d)},${Math.max(b, d)}` : "";
						const id = key && `${key},${tris[q + 3]},${tris[q + 4]},${vu[a * 8 + 7]}`;
						const had = id ? cuts.get(id) : void 0;
						if (had !== void 0) {
							oi[ni2++] = had;
							continue;
						}
						const e = blend(a, b, d, u, w);
						ovf[e * 8] = tris[q + 3];
						ovf[e * 8 + 2] = tris[q + 4];
						if (id) cuts.set(id, e - vb);
						oi[ni2++] = e - vb;
					}
				}
				t += 18;
			}
			emit(c, r, vb, ib, pad);
		}
		if (nk === start[c]) {
			roomC();
			const t = nk * 12;
			for (let k = 0; k < 12; k++) oc[t + k] = cu[o + k];
			oc[t + 4] = ni2;
			oc[t + 5] = 0;
			oc[t + 6] = nv;
			of[nk] = X.at(cf[o], cf[o + 2]);
			from[nk] = c;
			nk++;
		}
	}
	start[nc] = nk;
	const buf = writePiece({
		vert: ov.subarray(0, nv * 8),
		index: oi.subarray(0, ni2),
		cluster: oc.subarray(0, nk * 12),
		inst: new Uint8Array(p.buf, p.inst.off, ni * 64)
	});
	const moved = retag(tagged, start, first);
	of = of.slice(0, nk);
	from = from.slice(0, nk);
	let out = buf;
	if (!raw) {
		out = {
			...p,
			...readPiece(buf)
		};
		delete out.geopack;
		delete out.runs;
		delete out.paving;
		if (p.geopack || opts.geopack) prepack([out], []);
		if (p.runs) prepare([out], []);
		if (p.tagged) out.tagged = moved;
	}
	const res = {
		piece: out,
		of,
		ofI,
		from,
		tagged: moved,
		groups: groupsOf(of, nGroups)
	};
	if (raw && opts.geopack) {
		const q = readPiece(buf);
		prepack([q], []);
		res.geopack = q.geopack;
	}
	return res;
}
splitPiece = cutAhead(splitPiece);
/**
* For the decode worker. `cover` is { rects, ...opts }. Returns the split piece and what describes it.
* A failure leaves the piece whole, so that it still loads.
*/
function coverPiece(p, cover) {
	const t = performance.now();
	try {
		const r = splitPiece(p, cover.rects, cover);
		return {
			piece: r.piece,
			cover: r,
			ms: performance.now() - t
		};
	} catch (e) {
		return {
			piece: p,
			cover: null,
			error: String(e?.message ?? e),
			ms: performance.now() - t
		};
	}
}
/** Gives each part of a split piece its own `cover` and adds those arrays to the transfer list. */
function coverParts(parts, cover, rects, move, ids = null) {
	let at = 0;
	for (const q of parts) {
		const n = q.cluster.count;
		const of = cover.of.slice(at, at + n), from = cover.from.slice(at, at + n);
		const ofI = q.inst.count ? cover.ofI.slice(0, q.inst.count) : /* @__PURE__ */ new Int32Array(0);
		const groups = groupsOf(of, rects);
		q.cover = {
			of,
			ofI,
			from,
			groups,
			ids
		};
		move.push(of.buffer, ofI.buffer, from.buffer, groups.at.buffer, groups.list.buffer);
		at += n;
	}
}
// load-work.js
async function inflate(bytes, raw) {
	const r = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
	let out = new Uint8Array(raw || bytes.byteLength * 4), at = 0;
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
	return at === out.length ? out.buffer : out.buffer.slice(0, at);
}
const seen = /* @__PURE__ */ new Uint8Array(65536);
const decodePiece = piece;
piece = (j) => j.wcrown ? decodePiece({
	...j,
	geopack: false
}).then((o) => crownOnce(o, j, usage, regrouped)) : decodePiece(j);
/** Compression is read from the bytes, since the flag differs between versions of the baker. */
const coded = reopeners(openCodec), tables = [];
/** Arena use of decoded parts: [verts, idx, clusters, insts]. */
function usage(parts) {
	const g = [
		0,
		0,
		0,
		0
	];
	for (const q of parts) {
		const G = q.geopack;
		g[0] += G ? units(G) : q.vert.count;
		g[1] += G ? G.idx.length : q.index.count + 1 >> 1;
		g[2] += Math.ceil((G ? G.rec.length / 2 : q.cluster.count) * 1.15);
		g[3] += q.inst.count;
	}
	return g;
}
async function piece({ bytes, raw, split, geopack, codec, meta, layer, grid, told, cover }) {
	const paving = cover?.paving;
	if (paving && cover.uncut && Object.keys(cover).length === 2) cover = null;
	let p;
	if (codec !== void 0) p = await coded.decode(codec, bytes, meta);
	else p = readPiece(bytes.byteLength >= 16 && new Uint32Array(bytes, 0, 1)[0] === 827608147 ? bytes : await inflate(bytes, raw));
	const buf = p.buf;
	const s = new Uint16Array(buf, p.vert.off, p.vert.count * 16), mats = [];
	let last = -1;
	for (let i = 14; i < s.length; i += 16) {
		const m = s[i];
		if (m !== last) {
			last = m;
			if (!seen[m]) {
				seen[m] = 1;
				mats.push(m);
			}
		}
	}
	for (const m of mats) seen[m] = 0;
	const u = new Uint32Array(buf, p.inst.off, p.inst.count * 16), models = /* @__PURE__ */ new Set();
	for (let i = 12; i < u.length; i += 16) models.add(u[i]);
	const seenBy = layer !== void 0 && !told ? measure(p, tables[layer], grid) : null;
	const ends = layer !== void 0 ? reachOf(p) : null;
	const cut = cover ? coverPiece(p, cover) : null;
	if (cut) p = cut.piece;
	const water = paving?.water ? waterTris(p, paving.water) : void 0;
	const parts = split ? splitPiece$1(p, split) : [p];
	const out = {
		parts,
		size: p.buf.byteLength,
		mats: Uint32Array.from(mats),
		models: Uint32Array.from(models)
	};
	const ahead = [];
	if (paving) prepareAhead(parts, paving, ahead, water);
	const move = geopack ? prepack(parts, parts.map((q) => q.buf)) : parts.map((q) => q.buf);
	move.push(...ahead);
	if (cut?.cover) {
		coverParts(parts, cut.cover, cut.cover.groups.at.length - 1, move, cover.ids ?? null);
		out.cover = {
			tagged: cut.cover.tagged,
			ms: cut.ms
		};
	} else if (cut) out.coverError = cut.error;
	if (seenBy) {
		Object.assign(out, seenBy);
		move.push(seenBy.rows.buffer, seenBy.inst.buffer);
	}
	if (layer !== void 0) {
		out.g = usage(parts);
		out.ends = ends;
	}
	return [out, move];
}
const OPT = {
	premultiplyAlpha: "none",
	colorSpaceConversion: "none"
};
const sized = (b, e) => b.width === e && b.height === e ? b : createImageBitmap(b, {
	...OPT,
	resizeWidth: e,
	resizeHeight: e,
	resizeQuality: "high"
}).finally(() => b.close());
/** Straight-alpha pixels exactly as decoded, where the browser lends them. */
async function exact(b) {
	let f;
	try {
		f = new VideoFrame(b, { timestamp: 0 });
		const k = f.format, solid = k === "RGBX" || k === "BGRX", n = b.width * b.height * 4;
		if (!solid && k !== "RGBA" && k !== "BGRA" || f.allocationSize() !== n) return null;
		const d = new Uint8Array(n);
		await f.copyTo(d);
		if (k[0] === "B") {
			const u = new Uint32Array(d.buffer);
			for (let i = 0; i < u.length; i++) {
				const v = u[i];
				u[i] = v & 0xff00ff00 | (v & 255) << 16 | v >>> 16 & 255;
			}
		}
		if (solid) for (let i = 3; i < n; i += 4) d[i] = 255;
		return d;
	} catch {
		return null;
	} finally {
		f?.close();
	}
}
const PROBE = [
	200,
	40,
	90,
	255,
	13,
	201,
	77,
	128,
	100,
	150,
	60,
	64,
	30,
	90,
	250,
	0
];
let lends;
const canLend = () => lends ??= (async () => {
	if (typeof VideoFrame === "undefined") return false;
	const b = await createImageBitmap(new ImageData(new Uint8ClampedArray(PROBE), 2, 2), OPT), d = await exact(b);
	b.close();
	return !!d && PROBE.every((v, i) => d[i] === v);
})().catch(() => false);
let pad;
async function pixels(b, e) {
	if (await canLend()) {
		const d = await exact(b);
		if (d) return d;
	}
	if (!pad) pad = new OffscreenCanvas(e, e).getContext("2d", { willReadFrequently: true });
	if (pad.canvas.width !== e) pad.canvas.width = pad.canvas.height = e;
	else pad.clearRect(0, 0, e, e);
	pad.drawImage(b, 0, 0);
	const d = pad.getImageData(0, 0, e, e).data;
	if (e > 1024) pad.canvas.width = pad.canvas.height = 1;
	return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
}
async function texture({ bytes, bitmap, cls, kind, how, gpu, w, h }) {
	let b = bitmap ?? await createImageBitmap(new Blob([bytes]), OPT);
	w ??= b.width;
	h ??= b.height;
	if (cls < 0) cls = classOf(Math.max(w, h));
	const e = CLASSES[cls];
	b = await sized(b, e);
	if (how.mode === "bitmap" || gpu) return [{
		cls,
		w,
		h,
		bitmap: b,
		size: e * e * 4,
		gpu
	}, [b]];
	const d = await pixels(b, e);
	b.close();
	const t = performance.now();
	const drop = Math.max(0, Math.min(cls, cls - (how.keep ?? cls)));
	let c = trim(buildChain(d, e, kind, drop ? {
		...how,
		drop
	} : how), drop);
	if (how.only && c.format.startsWith("bc")) {
		const n = c.offs[how.only];
		c = {
			...c,
			buf: c.buf.slice(0, n),
			offs: c.offs.slice(0, how.only + 1),
			only: how.only
		};
	}
	cls -= drop;
	return [{
		cls,
		w,
		h,
		...c,
		size: c.buf.byteLength,
		chainMs: performance.now() - t
	}, c.spare ? [c.buf, c.spare.buf] : [c.buf]];
}
let beating = 0, working = 0;
function beat(ms) {
	postMessage({ pong: true });
	working++;
	if (!beating) {
		beating = setInterval(() => postMessage({ pong: true }), ms);
		beating.unref?.();
	}
}
function rested() {
	if (!--working) {
		clearInterval(beating);
		beating = 0;
	}
}
onmessage = async ({ data: j }) => {
	if (j.type === "codec") return coded.add(j.codec, j.spec);
	if (j.type === "table") {
		tables[j.layer] = j.table;
		return;
	}
	if (j.alive) beat(j.alive);
	const t = performance.now();
	try {
		const [r, move] = await (j.type === "piece" ? piece(j) : texture(j)).finally(j.alive ? rested : void 0);
		r.id = j.id;
		r.ms = performance.now() - t;
		if (j.type === "piece") prepare(r.parts, move);
		if (j.type === "piece") measureAhead(r.parts, move);
		postMessage(r, move);
	} catch (err) {
		postMessage({
			id: j.id,
			error: String(err?.message ?? err) || "unreadable",
			ms: performance.now() - t
		});
	}
};
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) postMessage({ pong: true });
