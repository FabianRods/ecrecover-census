// full-value.mjs — mide ETH, USDT y USDC de las 230.946 wallets BitGo via Multicall3
import fs from 'node:fs';

const MC = '0xcA11bde05977b3631167028862bE2a173976CA11';
const RPCS = ['https://ethereum-rpc.publicnode.com', 'https://eth-mainnet.public.blastapi.io', 'https://gateway.tenderly.co/public/mainnet'];

const ASSETS = [
  { sym: 'ETH', kind: 'native', dec: 18 },
  { sym: 'USDT', kind: 'erc20', addr: '0xdAC17F958D2ee523a2206206994597C13D831ec7', dec: 6 },
  { sym: 'USDC', kind: 'erc20', addr: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', dec: 6 }
];

const pad32 = h => h.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const word = n => BigInt(n).toString(16).padStart(64, '0');

function encodeAggregate3(calls) {
  const n = calls.length;
  const tuples = calls.map(c => {
    const d = c.data.replace(/^0x/, '');
    const dl = d.length / 2;
    const padded = d.padEnd(Math.ceil(dl / 32) * 64, '0');
    return pad32(c.target) + word(0) + word(0x60) + word(dl) + padded;
  });
  const heads = []; let off = n * 32;
  for (const t of tuples) { heads.push(word(off)); off += t.length / 2; }
  return '0x82ad56cb' + word(0x20) + word(n) + heads.join('') + tuples.join('');
}

function decodeResults(hex) {
  const b = hex.replace(/^0x/, '');
  const rd = i => b.slice(i * 64, i * 64 + 64);
  const arrOff = Number(BigInt('0x' + rd(0))) / 32;
  const n = Number(BigInt('0x' + rd(arrOff)));
  const out = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const tOff = arrOff + 1 + Number(BigInt('0x' + rd(arrOff + 1 + i))) / 32;
    if (BigInt('0x' + rd(tOff)) === 0n) continue;
    const bytesRel = Number(BigInt('0x' + rd(tOff + 1))) / 32;
    const lenPos = tOff + bytesRel;
    const len = Number(BigInt('0x' + rd(lenPos)));
    out[i] = len === 0 ? 0n : BigInt('0x' + rd(lenPos + 1));
  }
  return out;
}

let rpcIdx = 0;
async function ethCall(data, attempt = 0) {
  const url = RPCS[attempt % RPCS.length];
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 40000);
    const res = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: MC, data }, 'latest'] }),
      signal: ctrl.signal
    });
    clearTimeout(t);
    if (res.status === 429) { await new Promise(r => setTimeout(r, 2500 + attempt * 1000)); return ethCall(data, attempt + 1); }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    if (j.error) throw new Error(j.error.message);
    return j.result;
  } catch (e) {
    if (attempt < 6) { await new Promise(r => setTimeout(r, 1000 * (attempt + 1))); return ethCall(data, attempt + 1); }
    throw e;
  }
}

const addrs = fs.readFileSync('bitgo-addrs.txt', 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const CKPT = 'value-partial.jsonl';
const done = new Map();
if (fs.existsSync(CKPT)) {
  for (const l of fs.readFileSync(CKPT, 'utf8').split(/\r?\n/)) {
    if (!l) continue;
    try { const o = JSON.parse(l); done.set(o.a, o); } catch { }
  }
}
console.log(`checkpoint: ${done.size} / ${addrs.length}`);
const pending = addrs.filter(a => !done.has(a));

const CHUNK = 150;              // 150 direcciones x 3 activos = 450 subllamadas por eth_call
const CHUNKS = Math.ceil(pending.length / CHUNK);
console.log(`pendientes: ${pending.length} (${CHUNKS} llamadas)`);

const log = fs.createWriteStream(CKPT, { flags: 'a' });
const totals = { ETH: 0n, USDT: 0n, USDC: 0n };
const holders = { ETH: 0, USDT: 0, USDC: 0 };
const t0 = Date.now();
let failChunks = 0, i = 0, nulls = 0;

for (let s = 0; s < pending.length; s += CHUNK) {
  const chunk = pending.slice(s, s + CHUNK);
  const calls = [], meta = [];
  for (const a of chunk) {
    for (const asset of ASSETS) {
      if (asset.kind === 'native') calls.push({ target: MC, data: '0x4d2301cc' + pad32(a) });
      else calls.push({ target: asset.addr, data: '0x70a08231' + pad32(a) });
      meta.push({ a, sym: asset.sym });
    }
  }
  try {
    const res = decodeResults(await ethCall(encodeAggregate3(calls)));
    // acumular POR DIRECCION (bug corregido: antes se asignaba el total del chunk a una sola)
    const byAddr = new Map();
    for (const a of chunk) byAddr.set(a, { ETH: 0n, USDT: 0n, USDC: 0n });
    for (let k = 0; k < meta.length; k++) {
      const v = res[k];
      const { a, sym } = meta[k];
      if (v === null) { nulls++; continue; }   // sub-llamada fallida: NO es saldo cero
      if (v > 0n) { totals[sym] += v; holders[sym]++; }
      byAddr.get(a)[sym] += v;
    }
    for (const a of chunk) {
      const r = byAddr.get(a);
      log.write(JSON.stringify({ a, ETH: r.ETH.toString(), USDT: r.USDT.toString(), USDC: r.USDC.toString() }) + '\n');
    }
  } catch {
    failChunks++;
  }
  i += CHUNK;
  if (i % 15000 < CHUNK) {
    const secs = ((Date.now() - t0) / 1000).toFixed(0);
    console.error(`[${secs}s] ${i}/${pending.length} chunks_ok=${i / CHUNK - failChunks} fallidos=${failChunks} ETH=${(Number(totals.ETH) / 1e18).toFixed(3)}`);
  }
  await new Promise(r => setTimeout(r, 120));
}
log.end();

// precios
let px = { ETH: 0 };
try {
  const r = await fetch('https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT');
  px.ETH = Number((await r.json()).price) || 0;
} catch { }
console.log('\n=== VALOR TOTAL (censo completo de 230.946 wallets BitGo) ===');
console.log(`ETH : ${(Number(totals.ETH) / 1e18).toFixed(4)} ETH   (holders: ${holders.ETH})   @ $${px.ETH}`);
console.log(`USDT: ${(Number(totals.USDT) / 1e6).toLocaleString()} USDT   (holders: ${holders.USDT})`);
console.log(`USDC: ${(Number(totals.USDC) / 1e6).toLocaleString()} USDC   (holders: ${holders.USDC})`);
const usd = (Number(totals.ETH) / 1e18) * px.ETH + Number(totals.USDT) / 1e6 + Number(totals.USDC) / 1e6;
console.log(`\nTOTAL en USD: ~$${usd.toLocaleString(undefined, { maximumFractionDigits: 0 })}`);
console.log(`fallidos: ${failChunks} chunks; segundos: ${((Date.now() - t0) / 1000).toFixed(0)}`);

fs.writeFileSync('value-final.json', JSON.stringify({
  totalUSD: usd, ethPrice: px.ETH,
  eth: (Number(totals.ETH) / 1e18), usdt: Number(totals.USDT) / 1e6, usdc: Number(totals.USDC) / 1e6,
  holders, scanned: done.size + pending.length - failChunks * CHUNK, failChunks
}, null, 2));

