// lab11/ck-codec.js: PURE (browser + Node) codec for the orb's PRECOMPUTED CHECKPOINTS (the timeline's exact seek: see TIMELINE-README.md "Checkpoints").
//  encode(tree) -> { j, bin }: a snapshot tree (what timeline-ff.js pageSnapshot returns: plain objects / arrays / typed arrays / Set / Map / numbers / strings / undefined) as a JSON text plus ONE binary blob
//    that holds every typed array (little-endian, 8-byte aligned). Lossless: doubles round-trip exactly (JSON shortest repr), typed arrays are copied byte for byte, `undefined`, NaN, +-Infinity and -0 are tagged,
//    and an object that is reachable twice (an engine event that is also in the debug ledger; a cycle) stays ONE object ({"$id":n,"v":..} / {"$r":n}), as snapshot.js deepClone keeps it. A function is a bug here (a closure cannot ship): encode throws.
//  decode(j, bin) -> tree (fresh objects; class instances come back as plain objects, which every restore path copies INTO the live object).
//  stateHash(tree): FNV-1a 64-bit over the canonical text + bytes (event ids 'e<n>' come from a process-wide counter, so they are normalised): the test compares a seek against the straight replay by this.
//  pack(list) / unpack(buf): a SHARD = several checkpoints in one buffer { head JSON length, head JSON [{ t, jl, bl }], then for each: JSON bytes, pad to 8, binary }; the file is gzipped by the exporter.
const TA = { f32: Float32Array, f64: Float64Array, u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, i32: Int32Array, u8c: Uint8ClampedArray };
const TAN = new Map(Object.entries(TA).map(([k, C]) => [C, k]));
export function encode(root) {
  const count = new Map(); const pass1 = (x) => { if (x === null || typeof x !== 'object') { if (typeof x === 'function') throw new Error('ck-codec: a function in the snapshot'); return; } const n = count.get(x) || 0; count.set(x, n + 1); if (n) return;
    if (ArrayBuffer.isView(x)) return; if (Array.isArray(x)) { for (const v of x) pass1(v); return; } if (x instanceof Set) { for (const v of x) pass1(v); return; } if (x instanceof Map) { for (const [k, v] of x) { pass1(k); pass1(v); } return; } for (const k of Object.keys(x)) pass1(x[k]); };
  pass1(root);
  const ids = new Map(), parts = []; let off = 0;
  const num = (x) => (Number.isFinite(x) ? (Object.is(x, -0) ? { $n: '-0' } : x) : { $n: x !== x ? 'NaN' : x > 0 ? 'Inf' : '-Inf' });
  const enc = (x) => {
    if (x === undefined) return { $u: 1 }; if (x === null) return null; if (typeof x === 'number') return num(x); if (typeof x !== 'object') { if (typeof x === 'function') throw new Error('ck-codec: a function in the snapshot'); return x; }
    if (ids.has(x)) return { $r: ids.get(x) };
    const shared = count.get(x) > 1; let id; if (shared) { id = ids.size; ids.set(x, id); }
    let v;
    if (ArrayBuffer.isView(x)) { const nm = TAN.get(x.constructor); if (!nm) throw new Error('ck-codec: typed array ' + x.constructor.name); const bytes = new Uint8Array(x.buffer, x.byteOffset, x.byteLength); off = (off + 7) & ~7; v = { $t: nm, o: off, n: x.length }; parts.push([off, bytes]); off += bytes.byteLength; }
    else if (Array.isArray(x)) v = x.map(enc);
    else if (x instanceof Set) v = { $s: [...x].map(enc) };
    else if (x instanceof Map) v = { $m: [...x].map(([k, w]) => [enc(k), enc(w)]) };
    else { v = {}; for (const k of Object.keys(x)) { if (k.charCodeAt(0) === 36) throw new Error('ck-codec: key ' + k); v[k] = enc(x[k]); } }
    return shared ? { $id: id, v } : v;
  };
  const tree = enc(root), bin = new Uint8Array((off + 7) & ~7); for (const [o, b] of parts) bin.set(b, o);
  return { j: JSON.stringify(tree), bin };
}
export function decode(j, bin) {
  const reg = new Map(); const buf = bin.buffer, bo = bin.byteOffset;
  const typed = (v) => { const C = TA[v.$t], bytes = C.BYTES_PER_ELEMENT * v.n, a = new C(v.n); new Uint8Array(a.buffer).set(new Uint8Array(buf, bo + v.o, bytes)); return a; };
  const dec = (x, into) => {
    if (x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) { const a = into || new Array(x.length); for (let i = 0; i < x.length; i++) a[i] = dec(x[i]); return a; }
    if ('$r' in x) return reg.get(x.$r);
    if ('$u' in x) return undefined; if ('$n' in x) return x.$n === 'NaN' ? NaN : x.$n === 'Inf' ? Infinity : x.$n === '-Inf' ? -Infinity : -0;
    if ('$t' in x) return typed(x);
    if ('$id' in x) { const v = x.v; let o; if (Array.isArray(v)) { o = new Array(v.length); reg.set(x.$id, o); return dec(v, o); } if (v && typeof v === 'object' && '$t' in v) { o = typed(v); reg.set(x.$id, o); return o; }
      if (v && typeof v === 'object' && '$s' in v) { o = new Set(); reg.set(x.$id, o); for (const e of v.$s) o.add(dec(e)); return o; } if (v && typeof v === 'object' && '$m' in v) { o = new Map(); reg.set(x.$id, o); for (const [k, w] of v.$m) o.set(dec(k), dec(w)); return o; }
      o = {}; reg.set(x.$id, o); for (const k of Object.keys(v)) o[k] = dec(v[k]); return o; }
    if ('$s' in x) { const s = new Set(); for (const e of x.$s) s.add(dec(e)); return s; } if ('$m' in x) { const m = new Map(); for (const [k, w] of x.$m) m.set(dec(k), dec(w)); return m; }
    const o = {}; for (const k of Object.keys(x)) o[k] = dec(x[k]); return o;
  };
  return dec(JSON.parse(j));
}
export function stateHash(tree) {
  const { j, bin } = encode(tree); let h1 = 0x811c9dc5 | 0, h2 = 0x01000193 ^ 0x5bd1e995;   // two 32-bit FNV lanes
  const s = j.replace(/"(?:[a-z]+:)?e\d+"/g, '"e#"'); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 + c, 2246822519) ^ (h2 >>> 13); }
  for (let i = 0; i < bin.length; i++) { h1 = Math.imul(h1 ^ bin[i], 16777619); h2 = Math.imul(h2 + bin[i], 2246822519) ^ (h2 >>> 13); }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + '-' + s.length + '-' + bin.length;
}
const te = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, td = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
export function pack(list) {   // list: [{ t, j, bin }]
  const items = list.map((c) => ({ t: c.t, jb: c.jb || te.encode(c.j), bin: c.bin })), head = te.encode(JSON.stringify(items.map((c) => ({ t: c.t, jl: c.jb.length, bl: c.bin.length }))));
  let n = 8 + head.length; n = (n + 7) & ~7; for (const c of items) { n += c.jb.length; n = (n + 7) & ~7; n += c.bin.length; }
  const out = new Uint8Array(n), dv = new DataView(out.buffer); dv.setUint32(0, head.length, true); out.set(head, 8); let o = (8 + head.length + 7) & ~7;
  for (const c of items) { out.set(c.jb, o); o += c.jb.length; o = (o + 7) & ~7; out.set(c.bin, o); o += c.bin.length; } return out;
}
export function unpack(buf) {   // -> [{ t, snap (decoded tree) }], decoded lazily: [{ t, get() }]
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), hl = dv.getUint32(0, true), head = JSON.parse(td.decode(buf.subarray(8, 8 + hl))); let o = (8 + hl + 7) & ~7; const out = [];
  for (const h of head) { const jb = buf.subarray(o, o + h.jl); o += h.jl; o = (o + 7) & ~7; const bn = buf.subarray(o, o + h.bl); o += h.bl; out.push({ t: h.t, jb, bin: bn, get: () => decode(td.decode(jb), bn) }); }   // jb / bin: the raw bytes (the thinner re-packs without decoding)
  return out;
}
