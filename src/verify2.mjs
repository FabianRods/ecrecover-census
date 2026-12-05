// verify2.mjs — verifica las muestras del bytecode multisig contra la cadena
import fs from 'node:fs';

const RPCS = ['https://ethereum-rpc.publicnode.com', 'https://1rpc.io/eth', 'https://eth.drpc.org', 'https://rpc.flashbots.net'];

async function getCode(addr) {
  for (const url of RPCS) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [addr, 'latest'] }) });
      const j = await res.json();
      if (j.result && j.result.length > 10) return j.result.replace(/^0x/, '').toLowerCase();
    } catch { }
  }
  return null;
}

const target = fs.readFileSync('bytecode-39804512.hex', 'utf8').trim().toLowerCase();
const addrs = fs.readFileSync('muestras-multisig.txt', 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);

console.log(`objetivo: ${target.length / 2} bytes`);
let ok = 0;
for (const a of addrs) {
  const c = await getCode(a);
  if (!c) { console.log(`  ${a}: sin codigo en el RPC (puede estar autodestruido o RPC bloqueando)`); continue; }
  const m = c === target;
  if (m) ok++;
  console.log(`  ${a}: ${c.length / 2} bytes  coincide=${m}`);
  await new Promise(r => setTimeout(r, 300));
}
console.log(`\ncoincidencias: ${ok}/${addrs.length}`);
