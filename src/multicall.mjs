// multicall.mjs — mide ETH + stablecoins de una muestra de wallets BitGo usando Multicall3.
// Multicall3: 0xcA11bde05977b3631167028862bE2a173976CA11
import fs from 'node:fs';

const MC = '0xcA11bde05977b3631167028862bE2a173976CA11';
const RPCS = ['https://ethereum-rpc.publicnode.com', 'https://eth-mainnet.public.blastapi.io', 'https://gateway.tenderly.co/public/mainnet'];

const TOKENS = [
  { sym: 'USDC', addr: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', dec: 6 },
  { sym: 'USDT', addr: '0xdAC17F958D2ee523a2206206994597C13D831ec7', dec: 6 },
  { sym: 'DAI',  addr: '0x6B175474E89094C44Da98b954EedeAC495271d0F', dec: 18 },
  { sym: 'WETH', addr: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', dec: 18 },
  { sym: 'WBTC', addr: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', dec: 8 }
];

const pad32 = h => h.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const word = n => BigInt(n).toString(16).padStart(64, '0');

// ABI: aggregate3(Call[]) con Call = (address target, bool allowFailure, bytes callData)
function encodeAggregate3(calls) {
  const n = calls.length;
  // construir cada tuple
  const tuples = calls.map(c => {
    const dataHex = c.data.replace(/^0x/, '');
    const dataLen = dataHex.length / 2;
    const padded = dataHex.padEnd(Math.ceil(dataLen / 32) * 64, '0');
    // tuple: target, allowFailure, offsetToBytes(=0x60), bytesLen, data...
    return pad32(c.target) + word(c.allowFailure ? 1 : 0) + word(0x60) + word(dataLen) + padded;
  });
  // head del array: n offsets (relativos al inicio del area de tuples)
  const tupleHeads = [];
  let offset = n * 32;
  for (const t of tuples) {
    tupleHeads.push(word(offset));
    offset += t.length / 2;
  }
  const arrayBody = word(n) + tupleHeads.join('') + tuples.join('');
  // encoding global: offset a array (0x20) + arrayBody
  return '0x82ad56cb' + word(0x20) + arrayBody;
}

function decodeResults(hex) {
  const b = hex.replace(/^0x/, '');
  const rd = i => b.slice(i * 64, i * 64 + 64);
  // returns (bool success, bytes returnData)[]  -> array dinamico
  const arrOff = Number(BigInt('0x' + rd(0))) / 32;
  const n = Number(BigInt('0x' + rd(arrOff)));
  const out = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const tOff = arrOff + 1 + Number(BigInt('0x' + rd(arrOff + 1 + i))) / 32;
    const success = BigInt('0x' + rd(tOff)) !== 0n;
    if (!success) continue;
    // tuple = (bool success, bytes returnData): el offset a bytes esta en tOff+1
    const bytesRel = Number(BigInt('0x' + rd(tOff + 1))) / 32;
    const lenPos = tOff + bytesRel;
    const len = Number(BigInt('0x' + rd(lenPos)));
    if (len === 0) { out[i] = 0n; continue; }
    out[i] = BigInt('0x' + rd(lenPos + 1));
  }
  return out;
}

let rpcIdx = 0;
async function ethCall(data, attempt = 0) {
  const url = RPCS[rpcIdx++ % RPCS.length];
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 30000);
    const res = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: MC, data }, 'latest'] }),
      signal: ctrl.signal
    });
    clearTimeout(t);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    if (j.error) throw new Error(j.error.message);
    return j.result;
  } catch (e) {
    if (attempt < 5) { await new Promise(r => setTimeout(r, 800 * (attempt + 1))); return ethCall(data, attempt + 1); }
    throw e;
  }
}

// ---------- self-test ----------
console.log('self-test: balance USDC de Binance hot wallet');
{
  const target = '0x28C6c06298d514Db089934071355E5743bf21d60';
  const usdc = TOKENS[0].addr;
  const data = encodeAggregate3([{ target: usdc, allowFailure: true, data: '0x70a08231' + pad32(target) }]);
  const r = decodeResults(await ethCall(data));
  console.log('  USDC =', r[0] === null ? 'null' : (Number(r[0]) / 1e6).toLocaleString());
}

// ---------- muestra ----------
const addrs = fs.readFileSync('bitgo-addrs.txt', 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const N = Math.min(Number(process.argv[2] || 3000), addrs.length);
// muestra determinista: cada k-esimo
const step = Math.floor(addrs.length / N);
const sample = [];
for (let i = 0; i < addrs.length && sample.length < N; i += step) sample.push(addrs[i]);
console.log(`\nmuestra: ${sample.length} de ${addrs.length} (1 cada ${step})`);

const PER_CALL = 300;
const sums = { ETH: 0n, USDC: 0n, USDT: 0n, DAI: 0n, WETH: 0n, WBTC: 0n };
const holders = { ETH: 0, USDC: 0, USDT: 0, DAI: 0, WETH: 0, WBTC: 0 };
const topHold = [];

for (let s = 0; s < sample.length; s += PER_CALL) {
  const chunk = sample.slice(s, s + PER_CALL);
  const calls = [];
  const meta = [];
  for (const a of chunk) {
    calls.push({ target: MC, allowFailure: true, data: '0x4d2301cc' + pad32(a) }); // getEthBalance
    meta.push({ a, sym: 'ETH' });
    for (const t of TOKENS) {
      calls.push({ target: t.addr, allowFailure: true, data: '0x70a08231' + pad32(a) });
      meta.push({ a, sym: t.sym });
    }
  }
  const res = decodeResults(await ethCall(encodeAggregate3(calls)));
  for (let i = 0; i < meta.length; i++) {
    const v = res[i];
    if (v === null || v === 0n) continue;
    const { a, sym } = meta[i];
    sums[sym] += v; holders[sym]++;
    if (sym !== 'ETH') topHold.push([sym, a, v]);
  }
  process.stderr.write(`\r${Math.min(s + PER_CALL, sample.length)}/${sample.length}`);
  await new Promise(r => setTimeout(r, 250));
}

const fmt = (v, d) => (Number(v) / 10 ** d).toLocaleString(undefined, { maximumFractionDigits: 8 });
console.log('\n\n=== RESULTADO EN LA MUESTRA ===');
console.log(`ETH  : ${fmt(sums.ETH, 18)}  (holders: ${holders.ETH})`);
for (const t of TOKENS) console.log(`${t.sym.padEnd(5)}: ${fmt(sums[t.sym], t.dec)}  (holders: ${holders[t.sym]})`);

topHold.sort((x, y) => (y[2] > x[2] ? 1 : -1));
console.log('\ntop 10 posiciones en la muestra:');
for (const [sym, a, v] of topHold.slice(0, 10)) {
  const t = TOKENS.find(x => x.sym === sym);
  console.log(`  ${fmt(v, t.dec).padStart(14)} ${sym}  ${a}`);
}

const factor = addrs.length / sample.length;
console.log(`\nfactor de extrapolacion: x${factor.toFixed(1)}`);
console.log('extrapolacion (ESTIMACION, no censo):');
console.log(`  ETH  : ~${(Number(sums.ETH) / 1e18 * factor).toFixed(2)}`);
for (const t of TOKENS) console.log(`  ${t.sym.padEnd(5)}: ~${(Number(sums[t.sym]) / 10 ** t.dec * factor).toFixed(0)}`);

fs.writeFileSync('muestra-resultado.json', JSON.stringify({
  sample: sample.length, total: addrs.length, factor,
  sums: Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, v.toString()])),
  holders
}, null, 2));

