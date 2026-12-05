# Measuring `ecrecover` exposure on Ethereum

**An independent measurement of how many deployed contracts depend on the `ecrecover` precompile — the surface that EIP-8151 tries to restrict and that nobody had quantified.**

> **This is a measurement, not a vulnerability report.** Every figure below comes from public on-chain data. No exploit is demonstrated or implied. ECDSA on secp256k1 is not broken today.

---

## Headline

| Metric | Value |
|---|---|
| Deployed addresses whose runtime bytecode calls the `ecrecover` precompile (`0x01`) | **746,493** |
| Share of all deployed contracts (69,788,231) | **1.07%** |
| Distinct bytecodes involved | **53,770** |
| Total static call sites across those deployments | **760,814** |
| Coverage | all Ethereum contracts up to block **21,850,000** (2025-02-15) |

**And the distribution is the point:** **85% of that surface sits in just two immutable implementations** — 404,300 Uniswap V2 pairs and 230,946 BitGo `WalletSimple` multisig wallets.

In the second one, `ecrecover` is not an auxiliary permission. It is **the root of trust of the custodian**: `sendMultiSig` verifies co-signer ECDSA signatures to move funds.

**Measured value inside those 230,946 multisig wallets: ~$278M** (111,916.84 ETH + 62.4M USDT + 58.8M USDC, spot price 2026-12-05T04:16Z).

> **Context (2026-12-05):** this measurement landed in the middle of a market event. After the NSA/CISA/ONCD advisory of 2026-12-02, Bitcoin fell **−13.8% in 24 h to $44,584** (24 h low $42,000), and ETH traded at $1,402. The advisory named no algorithm or asset; the link to crypto came from a Cloudflare CEO post, and the circulating "P-256 is broken" claim traces to an unverified rumour that OpenAI denied — no paper exists. Espresso Systems released a working hash-based post-quantum signature scheme for Bitcoin **without a soft fork**, while BIP-360 remains a draft.
> Full timeline, verified figures and what this does **not** imply: [`CONTEXT-2026-12-05.md`](CONTEXT-2026-12-05.md).

---

## Why this matters

EIP-8151 (`Account Code Restricted ecRecover`) restricts `ecrecover` for accounts with code — and its own text admits that contracts implementing ECDSA in pure Solidity **bypass the precompile** and stay uncovered. What it never had is a number for how much surface it does cover.

Neither did anyone else. Before this work, the only public figures were proxies:

- *"4.958% of transactions touch `0x01`"* (sample, 2023)
- *"15,383 of 918,964 contracts verify signatures"* (1.7%, multi-chain sample)
- *">10% of all transactions"* (aggregated, not isolated to `ecrecover`)

None isolated the contract. This does.

---

## Method in one paragraph

A public dump of every deployed Ethereum contract (`Zellic/all-ethereum-contracts`, 6.4 GB compressed → 19.4 GB of bytecode CSV) was scanned with a **stack-simulating EVM detector** that reports a call only when the destination operand at depth 2 is literally `1`. No byte-pattern matching: in Permit2 the raw pattern `6001` appears **16 times for 1 real call**, and in Safe 1.3.0 it appears 82 times for 2. Detected bytecodes were joined to deployments with DuckDB, then identified by selector extraction, binary strings, and **byte-for-byte comparison against live chain code**. Value was measured across all 230,946 multisig addresses with **Multicall3**.

Full detail, including the three bugs I found in my own tooling: [`METHOD.md`](METHOD.md).

---

## Verification, not assertion

The detector was calibrated against **Permit2** (`0x000000000022D473030F116dDEE9F6B43aC78BA3`) before any aggregate number was produced:

- live code via `eth_getCode`: **9,152 bytes**
- detector output: **1 call site at pc 8478**
- disassembly at that pc: `PUSH1 0x01` (8475) → `GAS` (8477) → `STATICCALL` (8478)
- the same bytecode in the dump: `{"calls":1,"pcs":[8478],"size":9152}`

And the two dominant bytecodes were confirmed against the chain:

| Artifact | Confirmation |
|---|---|
| Uniswap V2 Pair bytecode | the USDC/WETH pair `0xB4e16d...` returns **11,293 bytes that match byte-for-byte** |
| BitGo `WalletSimple` bytecode | 6 sample addresses, **6/6 return the same 3,575 bytes** |

---

## Results

- [`RESULTS.md`](RESULTS.md) — full tables: distribution, top implementations, recency, value.
- [`data/hits.jsonl`](data/hits.jsonl) — the 53,822 flagged bytecodes with their call-site program counters.
- [`data/value-final.json`](data/value-final.json) — value measurement output.
- [`POST-ethresear.md`](POST-ethresear.md) — draft post for the EIP-8151 discussion thread.
- [`SERVICES.md`](SERVICES.md) — fixed-scope measurement and wallet-review offers, with prices.
- [`WALLET-REPORT-TEMPLATE.md`](WALLET-REPORT-TEMPLATE.md) — the deliverable format used for private wallet reviews.

---

## Limits (stated up front, because they bound every number)

These are **floors**, not ceilings:

1. **Proxies are invisible.** `ecrecover` lives in the implementation; an EIP-1167 or EIP-1967 proxy does not show it.
2. **Static call sites only.** 6,567,761 call destinations could not be resolved statically (runtime-computed addresses, forwarders, multicalls) and were left unclassified.
3. **Pure-Solidity ECDSA is not counted** — the exact blind spot EIP-8151 itself names.
4. **No selfdestruct / metamorphic handling** — the dump does not include it.
5. **No L2.** Different precompiles and containers. Do not extrapolate.
6. **The dump ends 2025-02-15.** Everything deployed after that is outside coverage.
7. **Value measured for 3 assets only** (ETH, USDT, USDC) and for wallets in the dump, so the $278M is a floor on both axes.
8. **`ecrecover` ≠ ECDSA validation.** The precompile also serves other constructions. One flag is reported; the second one is future work.

---

## Reproduce

```bash
# 1) fetch the dump (6.4 GB)
huggingface-cli download Zellic/all-ethereum-contracts --repo-type dataset --local-dir zellic
tar -xf zellic/bytecodes.zip && tar -xf zellic/contracts.zip

# 2) calibrate first — never publish an aggregate you have not validated
node src/calibrate2.mjs

# 3) scan (73.8 s for 1,539,859 bytecodes on a laptop-class machine)
node src/detect-ecrecover.mjs bytecodes.csv hits.jsonl

# 4) join bytecode -> deployed addresses (69.8M rows, DuckDB)
python src/join.py

# 5) identify + verify against live chain
node src/identify.mjs && node src/verify2.mjs

# 6) value of the multisig implementation (Multicall3, 684 s)
node src/full-value.mjs
```

---

## What I do

I build measurement pipelines for on-chain questions that nobody has answered yet, and I state the limits of what I measured.

If you need a cryptographic-dependency inventory, an exposure map for a protocol, or an independent check of a risk number someone is quoting — that is the work. See [`SERVICES.md`](SERVICES.md) for fixed-scope offers and prices.

**Method, negative results and tooling bugs are disclosed on purpose:** a measurement is only worth what its error bars are worth.

**Contact:** fabianrods420@gmail.com · [github.com/FabianRods](https://github.com/FabianRods)

---

*Independent research. Data sources: `Zellic/all-ethereum-contracts`, public JSON-RPC endpoints, Multicall3, 4byte directory, Binance/CoinGecko price feeds. No affiliation with Zellic, Uniswap, or BitGo.*
