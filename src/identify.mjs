// identify.mjs — extrae los bytecodes dominantes del dump y sus selectores,
// para identificar que implementacion son sin depender de Etherscan.

import fs from 'node:fs';
import readline from 'node:readline';

const TARGETS = new Set([
  '5b83bdbcc56b2e630f2807bbadd2b0c21619108066b92a58de081261089e9ce5',
  '3980451255e493e58008161f3645447b7f50756ea57a9af29b3dae54da936f0d'
]);

const found = new Map();

const rl = readline.createInterface({
  input: fs.createReadStream('bytecodes.csv', { highWaterMark: 1 << 22 }),
  crlfDelay: Infinity
});

for await (const line of rl) {
  if (found.size === TARGETS.size) break;
  const i = line.indexOf(',');
  if (i < 0) continue;
  let h = line.slice(0, i).trim().replace(/^"|"$/g, '').replace(/^0x/, '').replace(/^\\x/, '');
  if (!TARGETS.has(h)) continue;
  let code = line.slice(i + 1).trim().replace(/^"|"$/g, '').replace(/^0x/, '').replace(/^\\x/, '');
  found.set(h, code);
  console.error(`encontrado ${h} (${code.length / 2} bytes)`);
}
rl.close();

for (const [h, code] of found) {
  const buf = Buffer.from(code, 'hex');
  console.log(`\n=== ${h} ===`);
  console.log(`bytes: ${buf.length}`);

  // selectores candidatos: PUSH4 (0x63) + 4 bytes
  const sel = new Map();
  for (let i = 0; i < buf.length - 4; i++) {
    if (buf[i] === 0x63) {
      const s = buf.subarray(i + 1, i + 5).toString('hex');
      if (s === 'ffffffff' || s === '00000000') continue;
      if (!sel.has(s)) sel.set(s, 0);
      sel.set(s, sel.get(s) + 1);
    }
  }
  const list = [...sel.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(x => x[0]);
  console.log(`selectores PUSH4 unicos: ${sel.size}`);
  console.log(`top: ${list.join(' ')}`);

  // firmas de eventos/errores conocidas: 0x08c379a0 = Error(string)
  console.log(`tiene Error(string) 08c379a0: ${code.includes('08c379a0')}`);
  console.log(`tiene Panic(0x4e487b71): ${code.includes('4e487b71')}`);

  // marcadores de proxy
  console.log(`minimal proxy EIP-1167: ${code.startsWith('363d3d373d3d3d363d73')}`);
  console.log(`tiene ERC1967 impl slot: ${code.includes('360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc')}`);

  fs.writeFileSync(`bytecode-${h.slice(0, 8)}.hex`, code);
  fs.writeFileSync(`selectors-${h.slice(0, 8)}.txt`, list.join('\n'));
}

// resolver selectores contra 4byte.directory
async function lookup(sig) {
  try {
    const r = await fetch(`https://www.4byte.directory/api/v1/signatures/?hex_signature=0x${sig}`, { headers: { accept: 'application/json' } });
    if (!r.ok) return null;
    const j = await r.json();
    const hit = (j.results || [])[0];
    return hit ? hit.text_signature : null;
  } catch { return null; }
}

console.log('\n=== resolucion de selectores (4byte) ===');
for (const h of found.keys()) {
  const sels = fs.readFileSync(`selectors-${h.slice(0, 8)}.txt`, 'utf8').split('\n').filter(Boolean).slice(0, 14);
  console.log(`\n-- ${h.slice(0, 8)} --`);
  for (const s of sels) {
    const name = await lookup(s);
    if (name) console.log(`  0x${s}  ${name}`);
    else console.log(`  0x${s}  (sin resolver)`);
    await new Promise(r => setTimeout(r, 120));
  }
}
