
import { MODE, SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import { emblemTag } from '../fixes/emblem.ts';
import { bend } from '../curve.ts';
import { MeshBuf } from '../mesh.ts';
import * as D from './_city-0-kit.ts';

type Font = Record<string, [number, number[], string, string]>;
const SERIF: Font = {
  ' ': [37, [], '', ''],
  'A': [100, [20,-3], 'B_BFB5BDB5A_CmA_CmBDCfBECaBJBxCoBuCoBpCaBHBJBCBEA7BDA7A_BbA_BbBDBWBDBUBHBbBbB5BbB1BjBeBjBqCB', 'UVSQOPLMNJHIFDEABCSTULNOWHJCDFGHWOQLACFKLQFGAQRKTAGRSKUTGVKSWUGJKVVWJ'],
  'B': [94, [22,-17], 'BPCaBPBKBLBEBEBDBEA_B5A_CFBCCPBHCWBRCYBeCWBnCSBuCFB3CMB8CQCFCQCSCMCbCDChB2ClBEClBEChBLCgBmBIBmCcBqCcB1CYB4CRB4CIB1B9BvB5BoB4BoBzBxByB5BuB9BmB-BcB8BSB4BMBwBI', 'defXAWVTUZRSaPQbMNiKLHIkkGHWCEECDBWAfgdXVASTVbOPjJKEFWCWBcdgSVXbNOjkImWFghcSXYLMilmFMbcSYZFGlchMaRZGklPabQRaIJjhiMKij'],
  'C': [109, [31], 'ClBRCjBrCgBrCaBWCRBLCCBGByBIBpBOBkBWBfBjBeBvBhCIBlCRBtCZB8CfCLCcCVCVCdCEChCEChCfCKCmBxCnBcCfBNCRBGCBBFBqBKBYBXBJBqA_CEA9CYBD', 'EFdHbcJZaLXYNOVPTUQRSDBCKLYSTQDABTPQeADOPUDEeUVOdeEVWNGdFMNWcdGWXMcGHXLMIbHYZKabIJKZIJa'],
  'E': [89, [32], 'CNA_CUBfCQBfCKBSCCBKB5BIBmBIBmBtB6BsCABnCBBfCFBfCFCDCBCDCAB7B6B3BmB2BmCcCACcCGCWCHCMCLCMCLCpB8ClBEClBEChBLCgBPCaBPBKBLBEBEBDBEA_', 'defaYZTUVOMNJKLDBCGdfRXYVWTLMODABGcdYaRSTWLOJEADWXSIJOFAEXRSOPIGAFabRQIPfAGQRbQHIHcGbcQQcH'],
  'I': [56, [16], 'BPCaBPBKBLBEBEBDBEA_BwA_BwBDBpBEBmBKBmCaBpCgBwChBwClBEClBEChBLCg', 'PNOKLMHFGCDEMNPEFHMPKEHCAKPBCHAJKHIBBJAJBI'],
  'L': [87, [19], 'CNA_CUBfCQBfCKBSCCBKB5BIBmBIBmCaBpCgBwChBwClBEClBEChBLCgBPCaBPBKBLBEBEBDBEA_', 'QRSNLMIJKDBCGQSKLNDABGPQKNIEADOINFAEOHIGAFPHOSAGPGH'],
  'M': [132, [26], 'CsCnCpCnCBBgBYCnBVCnBJBJBFBEA9BDA9A_BcA_BcBDBYBDBVBHBaB2B7A8B_A8CCBICbB3CgBHCeBDCZBDCZA_DEA_DEBDC8BEC4BK', 'YWXTUVQOPLJKGHINDERABYTVCOQGIJVWYJLGSTYMGLYZSMFGRSZNFMZAREFNBCRCDNQRCNOC'],
  'N': [120, [24], 'BkBLBkB_CmA9CqA9CoBOCoCbCsCgCzChCzClCHClCHChCOCgCSCbCSBlBPCoBMCoBOCWBOBJBKBEBDBDBDA_BvA_BvBDBnBE', 'XVWSTUQOPLJKGHIECDUVXBOQIJLNCEUXSILGRSXMGLXARMFGBRANFMQRBEFNNOBBCN'],
  'R': [104, [37], 'BPCaBPBKBMBEBFBDBFA_BxA_BxBDBqBEBmBKBmCcBtCcB1CbB6CXB-CGB5B4ByB0BoB0BoBwBwBrB-BNCEBGCNBBCsA_CsBDClBECeBKCMBlCDBtCPB0CVCBCWCQCPCcCHCiB7ClBFClBFChBMCg', 'kijMghNdeObcUZaYWXZUVbOPPQRHFGCDEJhiefNVWYRSPEFHikJcdNVYZPSbEHCTUaSTbICHabTIBCcNOABIMNfIJAfgMkAJhLMhJKhKL'],
  'S': [81, [38], 'BmCnBaCmBQCgBKCYBICNBJCBBOB5ByBeB3BYB3BQByBJBqBGBgBGBYBJBSBOBOBXBOBgBKBgBGBTBHBGBQBABgA9BwA-B8BDCFBMCKBbCJBlCEBvBgCIBaCQBbCWBeCbBsCfB3CaB7CWB8COCACOCCCm', 'ijkIZaIYZKWXNUVOPSPQRdEFdDEfABglAkliabHLVWRSPcdFBCflhiaHISTOFGclghTUOfgAUNOefCVMNCDeVLMDdeWKLGHcJKXbcHXYJJYI'],
  'T': [94, [22], 'CaCMCaCpCICmBQCmBBCpBBCMBFCNBGCWBLCbBiCdBiBKBeBEBXBDBXA_CDA_CDBDB8BEB5BKB5CdCQCbCVCWCWCN', 'AUVQOPLMNHFGBUANOQHEFTUBNQLIEHBCTKLQDEISTCQRKIJDJSCSKRCDJSJK'],
  'U': [114, [34], 'BuChBuClBEClBEChBKChBNCdBNBhBPBWBXBJBkBAB3A9CMA_CYBHChBWCjBhCjCdCmChCtChCtClCNClCNChCUChCXCcCWBdCUBTCPBMCIBIB_BGB2BGBvBKBoBSBlBcBkCcBnCh', 'VTUQRSXYNZaLdJKfGHgFGECDhABSTQfHIBChVQTEhCPQVFhEVWPFghOPWfgGWXOIefNOXIJeMNYJdeYZMKcdLMZbcKbLaKLb'],
};

const SANS: Font = {
  ' ': [38, [], '', ''],
  'C': [98, [31], 'B2A9CFA-CQBCCZBIChBQCSBfCLBYCEBVB6BTBxBUBmBbBfBlBdBwBeB8BiCFBpCMB0CQB_CRCJCNCSCFChCUCSChB_CmBpClBXCbBKCMBFB4BHBiBQBQBZBHBiBC', 'KcdLbcOYZPXYRSVSTUGEFHBCIABcKLNOZUVSDEGBHIVWRCDGQRWGHCWXQJAIXPQeAJYOPJKeZaNdeKMNaMbLabM'],
  'I': [45, [4], 'BKClBKA_BiA_BiCl', 'ACDCAB'],
  'a': [84, [24,-7], 'B2BGB2A_CLA_CLBwCJB7CECEB6CMBnCPBWCNBHCFBPB0BbB6BoB7BwB4B0BuBaBtBMBoBHBhBEBaBFBQBIBIBRBBBeA-BrA_B0BfBzBWBqBPBeBRBbBVBcBbBfBe', 'aWXcUVcRSdQRdPQRcdLJKLHINFGOYDABCVWbSTcVbcePdIJLMNGZACcTUOPeLMHCDZabWeYOGHMXAaEFNAZaNOEYZDDEO'],
  'c': [80, [29], 'BqA-B4A_CCBDCJBJCPBTB9BdB1BUBpBSBiBWBdBdBbBlBcBuBeBzBkB4BqB7BzB6B5B2B9BwCPB6CLCCCECIBzCPBiCOBTCHBJB7BEBsBFBbBMBNBaBC', 'JabKZaNWXOVWSTQQRSDEFGBCHABIJbXYMTUQFGDCDGPQUBGHUVPcAHVOPHIcNOWbcIXMNaJKLMYLZKYZL'],
  'e': [86, [25,-5], 'BbBfCSBfCSBsCOB6CJCCB_CKBzCOBmCPBcCMBRCFBJB7BFByBDBkBFBZBMBNBTBGBdBBBoA-B1A-CCBCCNBLCBBaB3BTBqBSBhBWBbBuBgB4BrB8B2B4B8Bu', 'AdZWUVWSTXQRYOPAMNJKaaIJbGHdDEFGcdABTUWXRSNOAZaKEFcBCdSWXdCDEcdYQXbcGPQYHIbYAOIabZMAKLZLMZ'],
  'i': [41, [8,4], 'BUCXBfCaBiCkBeCuBUCxBKCuBGCkBKCaBJCOBJA_BgA_BgCO', 'AGHGEFECDCABAEGEAC.ACDCAB'],
  'l': [41, [4], 'BJCrBJA_BgA_BgCr', 'ACDCAB'],
  'n': [94, [18], 'BJCOBJA_BgA_BhBuBmB2BwB6B6B3B-BvB-A_CVA_CVB0CSB-CMCGCECMB6CPBrCNBfCGBfCO', 'AQRNOGGMNHKLHIJDBCDQAFGOJKHABDGHLEQDLMGFQEOPFPQF'],
  'r': [58, [11], 'BJCOBJA_BgA_BhBuBkByBpB3B4B4B4CPBpCNBfCGBfCO', 'AJKGHIIFGDBCDJAIJFABDJEFEJD'],
  's': [72, [32], 'BgA-BtA_B3BCB_BHCEBPCFBcB_BnB1BtBeBxBaB1BdB7BmB8ByB7B8B2CECIB_CKBsCPBaCOBNCIBFB-BEBwBKBlBUBgBsBbBvBZBwBWBrBSBgBRBUBTBJBZBCBHBOBB', 'cefecdJUVJTUKRSMPQPNOFGYZEFZCDbABbcfVWJLQRPMNGHYaBCfAbIJWQLMabBRKLCZaJKSDEZSTJFYZWXIXYHHIX'],
  't': [59, [21], 'BkA-BwA_B6BDB0BVBuBSBoBSBkBVBjBaBiB7B1B7B1COBiCOBiCfBLCfBLCOBACOBAB7BLB7BMBXBQBJBXBC', 'GTUHRSRPQOMNLJKECDUAFGSTROPOLMLIJBCEIOROILEFBRHIABFSGHFGU'],
  'u': [93, [19], 'BmA-BzA_B-BGB-A_CUA_CUCOB9COB8BfB3BWBtBTBlBVBgBdBfCOBICOBIBeBLBSBPBKBUBEBcBA', 'KQRLPQMNOOLMHFGCDEJABRSKOPLHCESAKQKLEFHJKAICHBCJJCI'],
};

const SERIF_LO: Font = {
  ' ': [37, [], '', ''],
  'A': [100, [10,-3], 'B9BKB3A9CoA9BsCqBGBKA5A9BcA9BVBHBcBZB4BZBzBlBgBlBqB9', 'KLIEHIHFGCABIJKHEFJACCDMILEKJCMELMKCMDE'],
  'B': [94, [11,-6,-4], 'BNCaBNBKBDA9B5A9CRBHCaBeCJB3CSCICNCcB3CmBDCnBnBJBnByBuBxB6BqB8BYB2BNBnB5BnCbBrCbB3CG', 'NRMBLMSJKUHIPEFLBCMABURNRAMUGHCDLNOUSAROPFQLDIJUKASDEQTJSEPQUJTFGOUOG'],
  'C': [109, [16], 'CmBQClBtCfBtCSBNBzBJBlBXBfBvBuCYCLCbCiCDCiCgBxCoBMCSBEBmBZBFCHA8', 'FNOHLMKIJABCLIKCDALHIDPAGHMEPDMNGOPENFGOEF'],
  'E': [89, [18], 'COA9CWBgCBBMBnBJBnBrB6BrCGBeCGCFB6B4BnB3BnCbB_CaCNCLCNCrBDCnBNCaBNBLBDA9', 'DQRKNONLMIGHCABNKLIFGDACOPKJFIRADJKPJEFEQDPQJJQE'],
  'I': [56, [8], 'BNCZBNBKBDA9ByA9BnBKBnCZByCnBDCn', 'FGHECDHAFEBCBFAFBE'],
  'L': [87, [10], 'COA9CWBgCBBMBnBJBnCaByCnBDCnBNCaBNBLBDA9', 'DIJEFGCABGHEDACIEHJADIDE'],
  'M': [132, [14], 'CuCpCBBjBUCpBIBKA8A9BeA9BXBHBbByCAA6CaByCeBHCXA9DGA9C6BK', 'NLMGEFNKLGDEJKNHDGNAJHCDBJABCHBIJHIB'],
  'N': [120, [12], 'BlBLBlB8CsA7CpCaC0CnCFCnCQCbCQBoBKCpBMBKBBA9BwA9', 'JKLGEFLAJGDEBJAHDGBIJHCDHIBBCH'],
  'R': [104, [13,-4], 'BOCZBOBKBDA9ByA9BoBJBoBuCEBECuA9CHBtCXCCCQCeB7CnBDCnBoB1BoCbBzCaB7B_', 'OLMQJKIGHQNFECDQIJFGIEBCFIQFBEKPQNBFKLPABNLOPNOAMAO'],
  'S': [81, [16], 'BPChBGCNBMB4B1BXBxBKBfBIBJBiBFBFBgA7CABDCLBbCFBwBbCRBuCdCBCNCECo', 'PNODKLEIJFGHMBCNPAHIFMNAIEFABMDEJLMCJKDCDL'],
  'T': [94, [12], 'CcCKCcCrA_CrA_CKBLCaBgCbBgBKBWA9CFA9B6BKB6CbCPCa', 'JHIECDBLAJGHFCEKLBKGJBCKKFGFKC'],
  'U': [114, [17], 'BvCnBCCnBMCcBNBYBhBACJA9CiBTClCcCuCnCMCnCVCcCVBfCPBPCBBHBvBMBmBcBmCc', 'KIJPDECABKHICQALHKPQCLGHCDPMGLEOPFGMNOEMNFEFN'],
};

const SANS_LO: Font = {
  ' ': [38, [], '', ''],
  'C': [98, [15], 'B2A8CQBBCjBQCSBhB3BUBgBmBfB7BqCLB_CQCSCDCjCUB_CnBWCcBEB4BPBP', 'FNOHLMIJKBCDEABKLIDEBLHIOAEGHMEFOMNGGNF'],
  'I': [45, [4], 'BJCmBJA-BjA-BjCm', 'ACDCAB'],
  'a': [84, [13,-4], 'BzBvBKBnBDBYBJBGBaA9B1BECMA-CMB0CCCHBlCQBFCFBPByBmB6BzBeByBWBeBSBdBb', 'MKLMIJOFGDEPCDPQBCJKMNOGFPEPQCAIMFOPABQHIAGHNQNAHAN'],
  'c': [80, [14], 'BqA9CCBCCQBTB9BeBuBTBdBdBkB3ByB5B9BuCQB6BzCQBTCIBDBsBLBM', 'FMNGKLHIJBCDEABJKHDEBKGHFAELMGNAFMFG'],
  'e': [86, [14,-3], 'BcBeCTBeCOB9B9CMBjCPBMCCBDBsBFBWBVBEBuA9CGBDCPBLCBBbBsBTBcBvBrB7B7Bv', 'AQOKLMNJKAHIOFGPDEQBCBQAKMNCDQIJNDPQNAIEFPGHAFOPAOG'],
  'i': [41, [4,4], 'BUCWBjCkBUCyBFCkBICPBIA-BhA-BhCP', 'ACDCAB.ACDCAB'],
  'l': [41, [4], 'BICsBIA-BhA-BhCs', 'ACDCAB'],
  'n': [94, [13], 'BICPBIA-BhA-BiBtBwB5B9BuB9A-CWA-CWB0CNCHB7CQBgCIBgCP', 'ALMEFJFHIHFGDBCDLAIJFABDJKEELDKLE'],
  'r': [58, [8], 'BICPBIA-BhA-BiBtB5B3B5CQBgCIBgCP', 'AGHGEFDBCDGAGDEABD'],
  's': [72, [14], 'BgA9B4BBCFBOCABoBbB2B8B1CFCIB_CLBaCPBEB-BJBkBvBWBJBaBABG', 'AMNEJKEFHHFGLCDLABALMHIEBCLIJEDELKLE'],
  't': [59, [15], 'BkA9B7BDB0BXBjBaBjB6B2B6B2CPBjCPBjCgBKCgBKCPA_CPA_B6BKB6BPBJ', 'DNONLMKIJHFGABCNKLKHIHEFCDAEKNKEHOADNDE'],
  'u': [93, [12], 'BmA9B9BEB9A-CVA-CVCPB8CPB7BgBtBUBhBfBgCPBHCPBKBR', 'IKLKIJGEFBCDHILGBDLAHDEGABHHBG'],
};

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CODE = new Map([...ALPHA].map((c, i) => [c, i]));
const num = (c: string) => CODE.get(c)!;

interface Glyph { adv: number; shapes: { pts: number[]; rings: number[]; tris: number[] }[] }
const decoded = new Map<Font, Map<string, Glyph>>();
function glyph(f: Font, ch: string): Glyph {
  let m = decoded.get(f);
  if (!m) decoded.set(f, (m = new Map()));
  let g = m.get(ch);
  if (g) return g;
  const [adv, rings, pts, idx] = f[ch];
  g = { adv: adv / 100, shapes: [] };
  const groups = idx.split('.');
  let r = 0, p = 0;
  while (r < rings.length) {
    const sh = { pts: [] as number[], rings: [] as number[], tris: [...groups[g.shapes.length]].map(num) };
    do {
      const n = Math.abs(rings[r++]);
      sh.rings.push(n);
      for (let i = 0; i < n * 2; i++, p += 2) sh.pts.push(((num(pts[p]) << 6) + num(pts[p + 1]) - 64) / 100);
    } while (r < rings.length && rings[r] < 0);
    g.shapes.push(sh);
  }
  m.set(ch, g);
  return g;
}

const plain = (c: number): Surf => ({ s: SURF.plain, c });
const MAGENTA = plain(0xe0105c), RED = plain(0xe0102e), GOLD = plain(0xd8a83a);
const FRAME = plain(0xe8eaea), STONE: Surf = { s: SURF.dressed, c: 0xcfc6b8 };
const LOUVER = plain(0x3a3938), BLADE = plain(0x2c2b2a), VENT = plain(0x1e1d1c), TRANSOM = plain(0xc4d0dc), SHADE = plain(0xb4b8ba);
const STACK = plain(0xc4c9c8), RAIL = plain(0x3c3e40);

interface Pen { k: MassSite; e: Edge; o: number; deep: boolean; tag: number }

const sideOf = (f: Surf): Surf => plain(shade(f.c, 0.5));
const CELL = 400;

function pen(k: MassSite, e: Edge, o: number): Pen {
  const id = k.kit.id('carle-south-letters', { ...k.detail.style.win, mode: MODE.punched, floorH: CELL, w: CELL, h: CELL, sill: 0, recess: 0, cols: 1, rows: 1,
    trimBits: 0, frameW: 0.05, seed: 3, lit: 0, band: 0, glass: 0x808080, group: 1, lift: 0, uneven: 0, splay: 0, slab: undefined });
  return { k, e, o, deep: !k.lod, tag: id > 0 ? emblemTag(id) : 0 };
}
function face(p: Pen, f: Surf) {
  if (p.tag) p.k.m.paint(plain(f.c), p.tag, CELL); else p.k.m.paint(plain(f.c));
}
function vert(p: Pen, s: number, y: number, o: number) {
  const e = p.e, c = p.tag ? CELL / 2 : 0, q = p.tag ? 0.2 : 1;
  return p.k.m.v(e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o, e.nx, 0, e.nz, c + s * q, c + y * q);
}
function quad(p: Pen, s0: number, s1: number, y0: number, y1: number, o: number) {
  p.k.m.q(vert(p, s0, y0, o), vert(p, s1, y0, o), vert(p, s1, y1, o), vert(p, s0, y1, o));
}
function cheek(p: Pen, s0: number, y0: number, s1: number, y1: number, o: number) {
  const e = p.e, l = Math.hypot(s1 - s0, y1 - y0) || 1, t = (y1 - y0) / l, u = (s0 - s1) / l;
  p.k.m.faceTo([at(e, s0, y0, 0), at(e, s1, y1, 0), at(e, s1, y1, o), at(e, s0, y0, o)], e.tx * t, u, e.tz * t);
}
function slab(p: Pen, f: Surf, s0: number, s1: number, y0: number, y1: number, o = p.o) {
  const m = p.k.m;
  face(p, f);
  quad(p, s0, s1, y0, y1, o);
  if (!p.deep) return;
  m.paint(sideOf(f));
  cheek(p, s0, y0, s1, y0, o); cheek(p, s1, y0, s1, y1, o); cheek(p, s1, y1, s0, y1, o); cheek(p, s0, y1, s0, y0, o);
}

const width = (f: Font, text: string, h: number) => [...text].reduce((w, c) => w + glyph(f, c).adv, 0) * h;
function line(p: Pen, f: Font, ink: Surf, text: string, s: number, y: number, h: number) {
  const m = p.k.m, back = sideOf(ink);
  for (const c of text) {
    const g = glyph(f, c);
    for (const sh of g.shapes) {
      const X = (i: number) => s + sh.pts[i * 2] * h, Y = (i: number) => y + sh.pts[i * 2 + 1] * h;
      face(p, ink);
      const v0 = m.nv;
      for (let i = 0; i < sh.pts.length / 2; i++) vert(p, X(i), Y(i), p.o);
      for (let i = 0; i < sh.tris.length; i += 3) m.tri(v0 + sh.tris[i], v0 + sh.tris[i + 1], v0 + sh.tris[i + 2]);
      if (!p.deep) continue;
      m.paint(back);
      let a = 0;
      for (const n of sh.rings) {
        for (let i = 0; i < n; i++) { const i0 = a + i, i1 = a + ((i + 1) % n); cheek(p, X(i0), Y(i0), X(i1), Y(i1), p.o); }
        a += n;
      }
    }
    s += g.adv * h;
  }
  return s;
}

function cross(p: Pen, ink: Surf, s1: number, cy: number, h: number) {
  const pitch = h / 7, bar = p.k.lod ? pitch * 0.9 : pitch * 0.8, w = h * 1.2, arm = w * 0.27;
  for (let i = -3; i <= 3; i++) {
    const cut = Math.abs(i) > 1 ? arm : 0, y = cy + i * pitch;
    slab(p, ink, s1 - w + cut, s1 - cut, y - bar / 2, y + bar / 2);
  }
}

function stroke(p: Pen, f: Surf, a: number[], c: number[], b: number[], w: number, o: number) {
  const n = p.k.lod ? 4 : 10, m = p.k.m, lo: number[][] = [], hi: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const x = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], y = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1];
    const dx = u * (c[0] - a[0]) + t * (b[0] - c[0]), dy = u * (c[1] - a[1]) + t * (b[1] - c[1]), l = Math.hypot(dx, dy);
    const r = (w * (0.15 + 0.85 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.05)))) / 2 / l;
    lo.push([x + dy * r, y - dx * r]); hi.push([x - dy * r, y + dx * r]);
  }
  ribbon(p, f, lo, hi, o);
  if (p.deep) { m.paint(sideOf(f)); cheek(p, lo[n][0], lo[n][1], hi[n][0], hi[n][1], o); }
}
function ribbon(p: Pen, f: Surf, lo: number[][], hi: number[][], o: number) {
  const m = p.k.m;
  face(p, f);
  for (let i = 0; i + 1 < lo.length; i++) {
    m.q(vert(p, lo[i][0], lo[i][1], o), vert(p, lo[i + 1][0], lo[i + 1][1], o), vert(p, hi[i + 1][0], hi[i + 1][1], o), vert(p, hi[i][0], hi[i][1], o));
  }
  if (!p.deep) return;
  m.paint(sideOf(f));
  for (let i = 0; i + 1 < lo.length; i++) {
    cheek(p, lo[i][0], lo[i][1], lo[i + 1][0], lo[i + 1][1], o);
    cheek(p, hi[i + 1][0], hi[i + 1][1], hi[i][0], hi[i][1], o);
  }
}

function spot(k: MassSite, x: number, z: number): [Wall, number] | undefined {
  let best: [Wall, number] | undefined, d = 1.5;
  for (const w of k.detail.walls) {
    const e = w.e, s = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, off = Math.abs((x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz);
    if (s > 0 && s < e.len && off < d && e.len > 6) { d = off; best = [w, s]; }
  }
  return best;
}

function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
  const m = k.m;
  m.wall(e, s0, s1, y0, y1, s0, y0, o1);
  if (!(skip & 2)) m.faceTo([at(e, s0, y1, o0), at(e, s1, y1, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], 0, 1, 0);
  if (!(skip & 1)) m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s0, y0, o1)], 0, -1, 0);
  if (!(skip & 4)) m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, o1), at(e, s0, y1, o1), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  if (!(skip & 8)) m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s1, y1, o1), at(e, s1, y1, o0)], e.tx, 0, e.tz);
}
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod) flat(k, e, s0, s1, y0, y1, Math.max(d, 0.04)); else block(k, e, s0, s1, y0, y1, 0, d);
}

function glassAt(k: MassSite, o: D.Opening, from: number) {
  const m = k.m;
  if (!m.facade?.whole) return 0;
  const e = o.wall.e, f = m.f, idx = m.idx;
  const s = o.s0 + Math.min(o.width * 0.37, 1.1), y = o.y0 + o.height * 0.41;
  const X = (i: number) => (f[i] - e.a[0]) * e.tx + (f[i + 2] - e.a[1]) * e.tz;
  let best = -Infinity;
  for (let i = from; i < m.ni; i += 3) {
    const a = idx[i] * 10;
    if (f[a + 3] * e.nx + f[a + 5] * e.nz < 0.99) continue;
    const off = (f[a] - e.a[0]) * e.nx + (f[a + 2] - e.a[1]) * e.nz;
    if (off < -0.7 || off > 0.02 || off <= best) continue;
    const b = idx[i + 1] * 10, c = idx[i + 2] * 10;
    if (Math.min(f[a + 1], f[b + 1], f[c + 1]) > y || Math.max(f[a + 1], f[b + 1], f[c + 1]) < y) continue;
    const xa = X(a), xb = X(b), xc = X(c);
    if (Math.min(xa, xb, xc) > s || Math.max(xa, xb, xc) < s) continue;
    const ya = f[a + 1], yb = f[b + 1], yc = f[c + 1];
    const u = (xb - xa) * (y - ya) - (s - xa) * (yb - ya), v = (xc - xb) * (y - yb) - (s - xb) * (yc - yb), w = (xa - xc) * (y - yc) - (s - xc) * (ya - yc);
    if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) best = off;
  }
  return best > -Infinity ? best : 0;
}

function mullion(k: MassSite, e: Edge, g: number, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod) flat(k, e, s0, s1, y0, y1, 0.05);
  else block(k, e, s0, s1, y0, y1, g, g + d + (g < -0.05 ? 0.08 : 0), s1 - s0 > y1 - y0 ? 12 : 3);
}

function words(p: Pen, f: Font, ink: Surf, text: string, s: number, y: number, h: number) {
  face(p, ink);
  for (const w of text.split(' ')) {
    const l = width(f, w, h);
    quad(p, s + h * 0.08, s + l - h * 0.08, y + h * 0.1, y + h * 0.85, p.o);
    s += l + width(f, ' ', h);
  }
  return s;
}

function mills(k: MassSite) {
  const hit = spot(k, 1058.6, -936.5);
  if (!hit) return;
  const [w, mid] = hit, f = k.lod ? SERIF_LO : SERIF, H = 0.86, h = 0.54, y = k.model.base + 3.56;
  const p = pen(k, w.e, k.lod ? 0.15 : 0.13);
  const rest = 'BREAST CANCER INSTITUTE', R = 0.47, gap = 0.18;
  const total = R * 2 + gap + width(f, 'MILLS', H) + gap + width(f, rest, h);
  const cx = mid - total / 2 + R, cy = y + H / 2, y2 = y + (H - h) / 2 + 0.03;
  if (k.lod > 1) {
    face(p, GOLD); quad(p, cx - R * 0.8, cx + R * 0.8, cy - R * 0.8, cy + R * 0.8, p.o);
    words(p, f, MAGENTA, rest, words(p, f, MAGENTA, 'MILLS', cx + R + gap, y, H), y2, h);
    return;
  }
  const n = k.lod ? 10 : 24, out: number[][] = [], inn: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    out.push([cx + Math.cos(t) * R, cy + Math.sin(t) * R]); inn.push([cx + Math.cos(t) * R * 0.78, cy + Math.sin(t) * R * 0.78]);
  }
  ribbon(p, GOLD, out, inn, p.o - 0.04);
  const q = (x: number, v: number) => [cx + x * R, cy + v * R];
  stroke(p, MAGENTA, q(-1.5, -0.02), q(-0.2, 0.45), q(0.55, -0.95), 0.2, p.o + 0.01);
  stroke(p, MAGENTA, q(-0.85, 0.15), q(0.3, 0.8), q(1.0, -0.15), 0.17, p.o + 0.02);

  let s = line(p, f, MAGENTA, 'MILLS', cx + R + gap, y, H) + gap;
  const end = line(p, f, MAGENTA, rest, s, y2, h);
  s -= 0.04;
  slab(p, MAGENTA, s, end, y2 + h + 0.07, y2 + h + 0.12, p.o - 0.05);
  slab(p, MAGENTA, s, end, y2 - 0.12, y2 - 0.07, p.o - 0.05);
}

function course(k: MassSite, surf: Surf, y0: number, y1: number, d: number) {
  k.m.paint(surf);
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    const e = w.e;
    for (const r of w.runs) {
      if (r.hide > y0 + 0.05) continue;
      const a = r.s0 < 0.01 ? -d : r.s0, b = r.s1 > e.len - 0.01 ? e.len + d : r.s1;
      if (k.lod) flat(k, e, a, b, y0, y1, Math.max(d, 0.05));
      else block(k, e, a, b, y0, y1, -d, d, 12);
    }
  }
}

function lobby(k: MassSite, from: number) {
  const m = k.m, base = k.model.base;
  course(k, STONE, base + 3.0, base + 3.25, 0.04);
  course(k, STONE, base + 4.72, k.top + 0.02, 0.07);
  if (k.lod > 1) return;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.nz < 0.5 && !(e.nx < -0.5 && e.a[0] > 1080)) continue;
    const ws = D.windows(k, w).sort((a, b) => a.s0 - b.s0);
    let seat: number | undefined;
    ws.forEach((o, i) => {
      const y = o.y1 - 0.72, g = (seat ??= glassAt(k, o, from));
      m.paint(TRANSOM);
      mullion(k, e, g, o.s0, o.s1, y - 0.13, y + 0.13, 0.05);
      m.paint(FRAME);
      if (o.width > 5) mullion(k, e, g, o.s - 0.08, o.s + 0.08, o.y0, o.y1, 0.04);
      if (!k.lod) {
        mullion(k, e, g, o.s0, o.s1, y - 0.62, y - 0.54, 0.03);
        mullion(k, e, g, o.s0, o.s1, o.y0, o.y0 + 0.1, 0.04);
      }
      m.paint(STONE);
      bar(k, e, o.s0 - 0.06, o.s1 + 0.06, o.y0 - 0.12, o.y0, 0.08);
      const next = ws[i + 1];
      if (next && next.s0 - o.s1 < 2.5) bar(k, e, o.s1, next.s0, y - 0.13, y + 0.13, 0.03);
    });
  }
}

const FIN = 0.85, SPANDREL = 0.5;
const BRIDGE = { x0: 1028.3, x1: 1031.6, y0: 6.7, y1: 10.6 };

interface Grid { w: Wall; cols: [number, number][]; rows: [number, number][]; fins: [number, number][]; foot: number }

function gridOf(k: MassSite): Grid | undefined {
  const w = k.detail.walls.find((q) => q.e.nz < -0.9 && q.e.len > 40);
  if (!w) return;
  const ws = D.windows(k, w);
  if (!ws.length) return;
  const rows: [number, number][] = [];
  for (const o of ws) if (!rows.some((r) => Math.abs(r[0] - o.y0) < 0.1)) rows.push([o.y0, o.y1]);
  rows.sort((a, b) => a[0] - b[0]);
  const top = rows[rows.length - 1][0];
  const cols = ws.filter((o) => Math.abs(o.y0 - top) < 0.1).sort((a, b) => a.s0 - b.s0).map((o): [number, number] => [o.s0, o.s1]);
  const fins: [number, number][] = [[0, cols[0][0]]];
  for (let i = 1; i < cols.length; i++) fins.push([cols[i - 1][1], cols[i][0]]);
  fins.push([cols[cols.length - 1][1], w.e.len]);
  return { w, cols, rows, fins, foot: Math.min(k.mass.y0, k.mass.foot) - 0.5 };
}

function grid(k: MassSite, from: number) {
  const G = gridOf(k);
  if (!G) return;
  const { w, cols, rows, fins, foot } = G, e = w.e, m = k.m, skin = w.style.wall, top = k.top;
  const joint: Surf = plain(shade(skin.c, 0.82));
  const along = (x: number) => (x - e.a[0]) / e.tx;
  const b0 = Math.min(along(BRIDGE.x0), along(BRIDGE.x1)), b1 = Math.max(along(BRIDGE.x0), along(BRIDGE.x1));
  const by0 = k.model.base + BRIDGE.y0, by1 = k.model.base + BRIDGE.y1;

  m.paint(skin);
  for (const [a, b] of fins) {
    if (k.lod > 1) { block(k, e, a, b, foot, top, 0, FIN, 1); continue; }
    block(k, e, a, b, foot, top, 0, FIN, 1);
  }
  const edges: [number, number][] = [[foot, rows[0][0]]];
  for (let i = 1; i < rows.length; i++) edges.push([rows[i - 1][1], rows[i][0]]);
  edges.push([rows[rows.length - 1][1], top]);
  if (k.lod > 1) {
    const [y0, y1] = edges[edges.length - 1];
    block(k, e, 0, e.len, y0, y1, 0, SPANDREL, 13);
    return;
  }
  const ws = D.windows(k, w);
  const g = k.lod ? 0 : glassAt(k, ws[ws.length - 1], from);
  m.paint(RAIL);
  for (const o of ws) mullion(k, e, g, o.s0, o.s1, o.y0 + 0.72, o.y0 + 0.82, 0.05);
  for (const [c0, c1] of cols) {
    edges.forEach(([y0, y1], i) => {
      const cut = c0 < b1 && c1 > b0 && y1 > by0 && y0 < by1;
      const parts: [number, number, number][] = cut ? [[c0, b0, 4], [b1, c1, 8]] : [[c0, c1, 12]];
      for (const [a, b, skip] of parts) {
        if (b - a < 0.2) continue;
        m.paint(skin);
        const sill = !k.lod && i < edges.length - 1;
        block(k, e, a, b, y0, y1, 0, SPANDREL, skip | (i ? 0 : 1) | (sill ? 2 : 0));
        if (k.lod) continue;
        if (sill) m.faceTo([at(e, a, y1, SPANDREL), at(e, b, y1, SPANDREL), at(e, b, y1 + 0.05, 0), at(e, a, y1 + 0.05, 0)], e.nx * 0.1, 1, e.nz * 0.1);
        if (k.close && !cut && i > 0 && i < edges.length - 1) {
          m.paint(joint);
          const c = (a + b) / 2;
          flat(k, e, c - 0.012, c + 0.012, y0, y1, SPANDREL + 0.006);
        }
      }
    });
  }
}

const LOUVERS = [5.3, 9.0, 12.7, 16.4, 20.1], LH = 1.35, LS0 = 9.3, LS1 = 13.7;

function louvers(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, base = k.model.base;
  for (const l of LOUVERS) {
    const y0 = base + l, y1 = y0 + LH;
    if (k.lod) {
      m.paint(k.lod > 1 ? VENT : { s: SURF.louver, c: 0x3c3b3a });
      flat(k, e, LS0, LS1, y0, y1, k.lod > 1 ? 0.12 : 0.05);
      continue;
    }
    m.paint(VENT); flat(k, e, LS0, LS1, y0, y1, 0.02);
    const t = 0.08, o = 0.11;
    m.paint(LOUVER);
    block(k, e, LS0, LS1, y1 - t, y1, 0, o); block(k, e, LS0, LS1, y0, y0 + t, 0, o);
    block(k, e, LS0, LS0 + t, y0 + t, y1 - t, 0, o, 3); block(k, e, LS1 - t, LS1, y0 + t, y1 - t, 0, o, 3);
    m.paint(BLADE);
    const n = k.close ? 11 : 7, pitch = (LH - 2 * t) / n;
    for (let i = 0; i < n; i++) {
      const y = y0 + t + i * pitch;
      m.faceTo([at(e, LS0 + t, y + 0.01, o - 0.02), at(e, LS1 - t, y + 0.01, o - 0.02), at(e, LS1 - t, y + pitch, 0.03), at(e, LS0 + t, y + pitch, 0.03)], e.nx, 0.7, e.nz);
    }
  }
  if (!k.close) return;
  m.paint(plain(shade(w.style.wall.c, 0.62)));
  for (const l of [7.9, 11.6, 15.3, 19.0]) flat(k, e, l > 14 ? 9.1 : 0.3, e.len - 0.05, base + l, base + l + 0.035, 0.008);
}

function slot(k: MassSite) {
  const hit = spot(k, 995.4, -974);
  if (!hit) return;
  const e = hit[0].e, m = k.m, s1 = e.len - 0.12, s0 = s1 - 0.55, y0 = Math.min(k.mass.y0, k.mass.foot) - 0.3, y1 = k.top - 0.02;
  m.paint(k.lod > 1 ? VENT : { s: SURF.louver, c: 0x34322f });
  flat(k, e, s0, s1, y0, y1, k.lod > 1 ? 0.12 : 0.03);
  if (k.lod) return;
  m.paint(LOUVER);
  block(k, e, s0 - 0.06, s0, y0, y1, 0, 0.09, 1); block(k, e, s1, s1 + 0.06, y0, y1, 0, 0.09, 1);
}

function tower(k: MassSite, from: number) {
  grid(k, from);
  slot(k);
  const hit = spot(k, 991.6, -965);
  if (!hit) return;
  louvers(k, hit[0]);
}

function core(k: MassSite) {
  const hit = spot(k, 1036.5, -948.6);
  if (!hit || k.lod > 1) return;
  const [w, s] = hit, y = k.model.base + 30.6;
  k.m.paint(VENT); flat(k, w.e, s - 0.25, s + 0.25, y, y + 1.2, 0.04);
}

function cancer(k: MassSite) {
  const hit = spot(k, 1121.3, -974.25);
  if (hit) {
    const [w, mid] = hit, f = k.lod ? SANS_LO : SANS, H = 0.9, text = 'Carle Cancer Institute';
    const p = pen(k, w.e, k.lod ? 0.15 : 0.13), mark = H * 0.9, lead = mark * 1.2 - 0.15;
    const s = mid - (lead + width(f, text, H)) / 2, y = k.model.base + 11.8;
    const q = { ...p, o: p.o + 0.04 };
    if (k.lod > 1) {
      face(q, RED); quad(q, s, s + mark * 1.2, y + 0.2, y + H - 0.2, q.o);
      words(p, f, RED, text, s + lead, y, H);
    } else {
      line(p, f, RED, text, s + lead, y, H);
      cross(q, RED, s + mark * 1.2, y + H / 2, mark);
    }
  }
  if (k.lod > 1) return;
  shades(k, k.detail.walls);
  for (const A of k.detail.arcs ?? []) {
    const m = new MeshBuf(1024);
    shades({ ...k, m }, [{ ...A.wall, arc: undefined }]);
    if (m.ni) bend(A, m, k.m);
  }
}

function shades(k: MassSite, walls: Wall[]) {
  for (const o of D.windows(k, walls, { where: (x) => x.zone === 'top' })) {
    const e = o.wall.e, y = o.y1 - Math.min(o.height * 0.25, 0.6) - 0.02, a = o.s0 - 0.2, b = o.s1 + 0.2, d = 0.85;
    const n = Math.max(1, o.win?.group ?? 4);
    k.m.paint(SHADE);
    if (k.lod) {
      flat(k, e, a, b, y - 0.08, y + 0.08, d);
      const q: P3[] = [at(e, a, y, 0), at(e, b, y, 0), at(e, b, y, d), at(e, a, y, d)];
      k.m.faceTo(q, 0, -1, 0); k.m.faceTo(q, 0, 1, 0);
      continue;
    }
    block(k, e, a, b, y - 0.07, y + 0.07, d - 0.07, d);
    k.m.faceTo([at(e, a, y - 0.07, d - 0.07), at(e, b, y - 0.07, d - 0.07), at(e, b, y + 0.07, d - 0.07), at(e, a, y + 0.07, d - 0.07)], -e.nx, 0, -e.nz);
    block(k, e, a, b, y - 0.05, y + 0.05, 0, 0.08);
    if (k.close) for (let i = 1; i <= 4; i++) { const c = 0.08 + i * 0.145 - 0.03; block(k, e, a, b, y - 0.02, y + 0.03, c - 0.05, c + 0.05, 12); }
    else block(k, e, a, b, y - 0.02, y + 0.03, 0.08, d - 0.07, 12);
    for (let i = 0; i <= n; i++) {
      const s = o.s0 + (o.width * i) / n;
      block(k, e, s - 0.035, s + 0.035, y - 0.08, y + 0.01, 0, d - 0.05, 2);
      block(k, e, s - 0.05, s + 0.05, y - 0.4, y - 0.08, 0, 0.06, 2);
    }
  }
}

function service(k: MassSite) {
  const base = k.model.base;
  course(k, STONE, base + 5.3, base + 5.6, 0.04);
  if (k.lod < 2) course(k, STONE, base + 0.7, base + 0.82, 0.015);
}

function stacks(k: MassSite) {
  const b = k.mass.box, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, y = k.mass.y1, top = k.model.base + 19.3;
  const n = [14, 8, 6][k.lod] ?? 6;
  for (const dx of [-1.15, 1.15]) {
    const x = cx + dx;
    if (k.lod) { k.m.paint(STACK).cyl(x, y, cz, 0.8, 0.8, top - y, n); continue; }
    k.m.paint(STACK).cyl(x, y, cz, 0.7, 0.7, top - 1.8 - y, n, false);
    k.m.cyl(x, top - 1.8, cz, 0.7, 0.85, 0.15, n, false);
    k.m.cyl(x, top - 1.65, cz, 0.85, 0.85, 1.65, n, false);
    k.m.paint(VENT).cyl(x, top - 0.1, cz, 0.8, 0.8, 0.05, n, true);
  }
}

export default {
  id: 'osm:way/724636544',
  keepCorrections: true,
  style(st, { mass }) {
    if (mass.part !== 0 || !st.ground) return;
    const h = (st.ground.h + st.floors * st.floorH) / (st.floors + 1);
    st.floors += 1; st.floorH = h; st.ground = undefined;
    st.win = { ...st.win, floorH: h };
  },
  draw(k) {
    const from = k.m.facade?.whole ? Math.max(0, k.m.ni - 3 * 60000) : 0;
    switch (k.mass.part) {
      case 0: tower(k, from); break;
      case 1: core(k); break;
      case 2: cancer(k); break;
      case 3: service(k); break;
      case 4: mills(k); lobby(k, from); break;
      case 7: stacks(k); break;
    }
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const G = gridOf(k);
    if (G) for (const [a, b] of G.fins) k.m.ebox(G.w.e, a, b, G.foot, k.top, 0, FIN, 1);
  },
} satisfies Site;
