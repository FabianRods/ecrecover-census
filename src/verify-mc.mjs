// verify-mc.mjs — valida Multicall3 contra eth_getBalance directo en direcciones al azar
import fs from 'node:fs';

const MC = '0xcA11bde05977b3631167028862bE2a173976CA11';
const RPC = 'https://ethereum-rpc.publicnode.com';
const pad32 = h => h.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const word = n => BigInt(n).toString(16).padStart(64, '0');

function enc(calls) {
  const n = calls.length;
  const tuples = calls.map(c => {
    const d = c.data.replace(/^0x/, ''); const dl = d.length / 2;
    const padded = d.padEnd(Math.ceil(dl / 32) * 64, '0');
    return pad32(c.target) + word(0) + word(0x60) + word(dl) + padded;
  });
  const heads = []; let off = n * 32;
  for (const t of tuples) { heads.push(word(off)); off += t.length / 2; }
  return '0x82ad56cb' + word(0x20) + word(n) + heads.join('') + tuples.join('');
}
function dec(hex) {
  const b = hex.replace(/^0x/, ''); const rd = i => b.slice(i * 64, i * 64 + 64);
  const arrOff = Number(BigInt('0x' + rd(0))) / 32;
  const n = Number(BigInt('0x' + rd(arrOff)));
  const out = [];
  for (let i = 0; i < n; i++) {
    const tOff = arrOff + 1 + Number(BigInt('0x' + rd(arrOff + 1 + i))) / 32;
    if (BigInt('0x' + rd(tOff)) === 0n) { out.push(null); continue; }
    const rel = Number(BigInt('0x' + rd(tOff + 1))) / 32;
    const lenPos = tOff + rel;
    const len = Number(BigInt('0x' + rd(lenPos)));
    out.push(len === 0 ? 0n : BigInt('0x' + rd(lenPos + 1)));
  }
  return out;
}
async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

const addrs = fs.readFileSync('bitgo-addrs.txt', 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
// 8 al azar, determinista
const picks = [];
for (let i = 0; i < 8; i++) picks.push(addrs[(i * 6151 + 17) % addrs.length]);

const calls = picks.map(a => ({ target: MC, data: '0x4d2301cc' + pad32(a) }));
const mcRes = dec(await rpc('eth_call', [{ to: MC, data: enc(calls) }, 'latest']));

let agree = 0;
for (let i = 0; i < picks.length; i++) {
  const direct = BigInt(await rpc('eth_getBalance', [picks[i], 'latest']));
  const viaMc = mcRes[i];
  const same = viaMc !== null && viaMc === direct;
  if (same) agree++;
  console.log(`${picks[i]}  mc=${viaMc === null ? 'null' : (Number(viaMc) / 1e18).toFixed(6)}  directo=${(Number(direct) / 1e18).toFixed(6)}  ${same ? 'OK' : 'DIFIERE'}`);
  await new Promise(r => setTimeout(r, 250));
}
console.log(`\ncoincidencias: ${agree}/${picks.length}`);
