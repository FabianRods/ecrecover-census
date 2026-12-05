// detect-ecrecover.mjs
// Detector de llamadas al precompilado de ecrecover (direccion 0x01) en bytecode EVM,
// por SIMULACION DE PILA. No usa busqueda de patrones de bytes: eso da ~41 falsos
// positivos por hit (Safe 1.3.0: 82 apariciones de 6001 vs 2 llamadas reales).
//
// Uso: node detect-ecrecover.mjs <archivo.csv> [salida.jsonl]
// CSV esperado: dos columnas (hash, bytecode_hex). Se detecta el header.

import fs from 'node:fs';
import readline from 'node:readline';

// ---- tabla de efecto en pila: pops, pushes ----
const POP = new Uint8Array(256);
const PUSH = new Uint8Array(256);

function set(op, pops, pushes) { POP[op] = pops; PUSH[op] = pushes; }

// aritmetica / logica (3,1) y (2,1) y (1,1)
for (const op of [0x01,0x02,0x03,0x04,0x05,0x06,0x07,0x0a,0x0b,0x10,0x11,0x12,0x13,0x14,0x16,0x17,0x18,0x1a,0x1b,0x1c,0x1d]) set(op,2,1);
set(0x08,3,1); set(0x09,3,1);
set(0x15,1,1); set(0x19,1,1);
set(0x20,2,1);            // KECCAK256
set(0x30,0,1);            // ADDRESS
set(0x31,1,1);            // BALANCE
set(0x32,0,1);            // ORIGIN
set(0x33,0,1);            // CALLER
set(0x34,0,1);            // CALLVALUE
set(0x35,1,1);            // CALLDATALOAD
set(0x36,0,1);            // CALLDATASIZE
set(0x37,3,0);            // CALLDATACOPY
set(0x38,0,1);            // CODESIZE
set(0x39,3,0);            // CODECOPY
set(0x3a,0,1);            // GASPRICE
set(0x3b,1,1);            // EXTCODESIZE
set(0x3c,4,0);            // EXTCODECOPY
set(0x3d,0,1);            // RETURNDATASIZE
set(0x3e,3,0);            // RETURNDATACOPY
set(0x3f,1,1);            // EXTCODEHASH
set(0x40,1,1);            // BLOCKHASH
for (const op of [0x41,0x42,0x43,0x44,0x45,0x46,0x47,0x48,0x4a]) set(op,0,1);
set(0x49,1,1);            // BLOBHASH
set(0x50,1,0);            // POP
set(0x51,1,1);            // MLOAD
set(0x52,2,0);            // MSTORE
set(0x53,2,0);            // MSTORE8
set(0x54,1,1);            // SLOAD
set(0x55,2,0);            // SSTORE
set(0x56,1,0);            // JUMP
set(0x57,2,0);            // JUMPI
set(0x58,0,1);            // PC
set(0x59,0,1);            // MSIZE
set(0x5a,0,1);            // GAS
set(0x5b,0,0);            // JUMPDEST
set(0x5c,1,1);            // TLOAD
set(0x5d,2,0);            // TSTORE
set(0x5e,3,0);            // MCOPY
set(0x5f,0,1);            // PUSH0
set(0xa0,2,0); set(0xa1,3,0); set(0xa2,4,0); set(0xa3,5,0); set(0xa4,6,0); // LOG0-4
set(0xf0,3,1);            // CREATE
set(0xf1,7,1);            // CALL      <- addr = stack[-2]
set(0xf2,7,1);            // CALLCODE  <- addr = stack[-2]
set(0xf3,2,0);            // RETURN
set(0xf4,6,1);            // DELEGATECALL <- addr = stack[-2]
set(0xf5,4,1);            // CREATE2
set(0xfa,6,1);            // STATICCALL   <- addr = stack[-2]
set(0xfd,2,0);            // REVERT
set(0xfe,0,0);            // INVALID
set(0xff,1,0);            // SELFDESTRUCT

const MAXSTACK = 1024;
const CALL_OPS = new Set([0xf1, 0xf2, 0xf4, 0xfa]);

// Marcadores de pila: 1 = literal 1, -1 = constante conocida distinta de 1, 0 = desconocido
export function analyze(buf) {
  const st = new Int8Array(MAXSTACK + 64);
  let sp = 0;
  let callSites = 0;      // llamadas al precompilado 0x01
  let callSitesUnknown = 0; // llamadas a direccion no resoluble
  const seen = [];        // pcs de llamadas a 0x01

  let pc = 0;
  const n = buf.length;
  while (pc < n) {
    const op = buf[pc];
    if (op >= 0x60 && op <= 0x7f) {
      // PUSH1..PUSH32
      const k = op - 0x5f;
      let val = -1; // constante
      if (k === 1) {
        val = (pc + 1 < n && buf[pc + 1] === 1) ? 1 : -1;
      }
      if (k <= 32 && pc + k < n) {
        // si k>1 y todos los bytes salvo el ultimo son 0 y el ultimo es 1 -> tambien es 1
        if (k > 1 && val === -1) {
          let ok = true;
          for (let i = 1; i < k; i++) { if (buf[pc + i] !== 0) { ok = false; break; } }
          if (ok && buf[pc + k] === 1) val = 1;
        }
      }
      if (sp < MAXSTACK) st[sp++] = val;
      pc += k + 1;
      continue;
    }
    if (op >= 0x80 && op <= 0x8f) {
      const d = op - 0x7f;
      if (sp >= d && sp < MAXSTACK) st[sp] = st[sp - d], sp++;
      else if (sp < d) { sp = 0; }
      pc++;
      continue;
    }
    if (op >= 0x90 && op <= 0x9f) {
      const d = op - 0x8f;
      if (sp > d) { const t = st[sp - 1]; st[sp - 1] = st[sp - 1 - d]; st[sp - 1 - d] = t; }
      else { sp = 0; }
      pc++;
      continue;
    }

    if (CALL_OPS.has(op)) {
      if (sp >= 2) {
        const addr = st[sp - 2];
        if (addr === 1) { callSites++; seen.push(pc); }
        else if (addr === 0) { callSitesUnknown++; }
      } else { sp = 0; }
    }

    const p = POP[op];
    const q = PUSH[op];
    if (p > sp) { sp = 0; } // underflow -> reiniciar (conservador)
    else { sp -= p; }
    for (let i = 0; i < q; i++) { if (sp < MAXSTACK) st[sp++] = 0; }
    pc++;
  }
  return { callSites, callSitesUnknown, seen };
}

// ---------------- runner ----------------
export async function main() {
const [, , input, outPath] = process.argv;
if (!input) { console.error('uso: node detect-ecrecover.mjs <csv> [jsonl]'); process.exit(2); }

const out = outPath ? fs.createWriteStream(outPath) : null;
const rl = readline.createInterface({ input: fs.createReadStream(input, { highWaterMark: 1 << 22 }), crlfDelay: Infinity });

let rows = 0, withCalls = 0, totalCallSites = 0, totalUnknown = 0, headerFound = false;
let hashIdx = 0, codeIdx = 1;

const t0 = Date.now();
for await (let line of rl) {
  if (!line) continue;
  if (!headerFound) {
    headerFound = true;
    const low = line.toLowerCase();
    if (low.includes('hash') || low.includes('bytecode') || low.includes('code')) {
      const cols = line.split(',').map(s => s.trim().replace(/^"|"$/g, '').toLowerCase());
      const hi = cols.findIndex(c => c.includes('hash'));
      const cand = cols
        .map((c, i) => ({ c, i }))
        .filter(o => !o.c.includes('hash') && (o.c.includes('bytecode') || o.c === 'code' || o.c.includes('runtime')));
      if (hi >= 0) hashIdx = hi;
      if (cand.length) codeIdx = cand[0].i;
      else codeIdx = hi === 0 ? 1 : 0;
      console.error(`[header] cols=${cols.join('|')} hashIdx=${hashIdx} codeIdx=${codeIdx}`);
      continue;
    }
  }
  rows++;
  const parts = line.split(',');
  if (parts.length < 2) continue;
  let h = parts[hashIdx] ?? '';
  let code = parts[codeIdx] ?? '';
  h = h.trim().replace(/^"|"$/g, '').replace(/^0x/, '').replace(/^\\x/, '');
  code = code.trim().replace(/^"|"$/g, '').replace(/^0x/, '').replace(/^\\x/, '');
  if (!code || (code.length & 1)) continue;
  let buf;
  try { buf = Buffer.from(code, 'hex'); } catch { continue; }
  const r = analyze(buf);
  totalUnknown += r.callSitesUnknown;
  if (r.callSites > 0) {
    withCalls++; totalCallSites += r.callSites;
    if (out) out.write(JSON.stringify({ h, calls: r.callSites, pcs: r.seen.slice(0, 12), size: buf.length }) + '\n');
  }
  if (rows % 200000 === 0) {
    const s = ((Date.now() - t0) / 1000).toFixed(0);
    console.error(`[${s}s] rows=${rows} withCalls=${withCalls} callSites=${totalCallSites}`);
  }
}

if (out) out.end();
const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log(JSON.stringify({ rows, withCalls, totalCallSites, totalUnknownAddrCalls: totalUnknown, seconds: secs }, null, 2));
}

if (process.argv[1] && process.argv[1].includes('detect-ecrecover')) main();
