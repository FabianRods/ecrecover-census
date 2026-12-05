// calibrate2.mjs — depuracion del detector contra contratos conocidos.
import { analyze } from './detect-ecrecover.mjs';

const TARGETS = [
  // Permit2 de Uniswap: usa ecrecover via ECDSA.recover
  '0x000000000022D473030F116dDEE9F6B43aC78BA3'
];
const RPCS = [
  'https://ethereum-rpc.publicnode.com',
  'https://1rpc.io/eth',
  'https://eth.drpc.org',
  'https://rpc.flashbots.net'
];

async function getCode(addr) {
  for (const url of RPCS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [addr, 'latest'] })
      });
      const j = await res.json();
      if (j.result && j.result.length > 10) return { url, hex: j.result };
    } catch { /* siguiente */ }
  }
  return null;
}

// disasm minimo alrededor de un pc
function around(buf, pc, span = 40) {
  const out = [];
  let i = Math.max(0, pc - span);
  while (i <= pc && i < buf.length) {
    const op = buf[i];
    if (op >= 0x60 && op <= 0x7f) {
      const k = op - 0x5f;
      const imm = buf.subarray(i + 1, Math.min(i + 1 + k, buf.length)).toString('hex');
      out.push(`${i}: PUSH${k} 0x${imm}`);
      i += k + 1;
    } else {
      const name = op === 0x5b ? 'JUMPDEST' : op === 0xf1 ? 'CALL' : op === 0xfa ? 'STATICCALL'
        : op === 0xf4 ? 'DELEGATECALL' : op === 0x5a ? 'GAS' : op === 0x50 ? 'POP'
        : op === 0x80 ? 'DUP1' : op === 0x90 ? 'SWAP1' : op.toString(16);
      out.push(`${i}: ${name}`);
      i++;
    }
  }
  return out.slice(-14).join('\n    ');
}

for (const addr of TARGETS) {
  const got = await getCode(addr);
  if (!got) { console.log(`no pude obtener ${addr}`); continue; }
  const code = got.hex.replace(/^0x/, '');
  const buf = Buffer.from(code, 'hex');
  console.log(`\n=== ${addr} ===`);
  console.log(`rpc: ${got.url}`);
  console.log(`bytes: ${buf.length}`);
  console.log(`patron crudo "6001": ${(code.match(/6001/g) || []).length}`);
  const r = analyze(buf);
  console.log(`detector -> calls=${r.callSites} unknown=${r.callSitesUnknown}`);
  console.log(`pcs: ${r.seen.join(', ')}`);
  for (const pc of r.seen.slice(0, 3)) {
    console.log(`  contexto en ${pc}:`);
    console.log('    ' + around(buf, pc));
  }
}
