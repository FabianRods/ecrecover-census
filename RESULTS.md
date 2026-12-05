# RESULTS

All figures on this page derive from `data/hits.jsonl` and `data/value-final.json`. Coverage: Ethereum up to block **21,850,000** (2025-02-15), unless stated otherwise.

---

## 1. Totals

| Metric | Value |
|---|---|
| Deployments (addresses) in dump | 69,788,231 |
| Distinct bytecodes in dump | 1,539,859 |
| Distinct bytecodes calling `0x01` | **53,822** detected / **53,770** matched in join |
| **Deployed addresses calling `0x01`** | **746,493** |
| Share of all deployments | **1.07%** |
| Total static call sites | **760,814** |
| Unresolvable call destinations (all contracts) | 6,567,761 |

The 52-bytecode gap between detected and matched is expected: a handful of bytecodes in `bytecodes.csv` have no row in `contracts.csv` (no successful deployment recorded).

---

## 2. Call sites per bytecode

| Call sites | Bytecodes |
|---|---|
| 1 | **48,597** |
| 2 | 3,526 |
| 3 | 1,035 |
| 4 | 318 |
| 5 | 119 |
| 6 | 77 |
| 7 | 44 |
| 8 | 17 |
| 9 | 43 |
| 10 | 7 |
| 11 | 9 |
| 12 | 4 |

**90% of implementations have exactly one call site.** The long tail (many call sites) is rare: libraries, multisigs, verifiers.

---

## 3. Concentration — the finding that matters

| Deployments | Call sites | Size | Identity |
|---|---|---|---|
| **404,300** | 1 | 11,293 B | **Uniswap V2 Pair** |
| **230,946** | 1 | 3,575 B | **BitGo `WalletSimple` multisig** |
| 17,653 | 1 | — | (not yet identified) |
| 4,194 | 1 | — | (not yet identified) |
| 2,631 | 1 | — | (not yet identified) |

**The top two account for 635,246 of 746,493 deployments — 85.1% of the entire surface.**

### Why each is different

**Uniswap V2 Pair.** `ecrecover` serves `permit` (ERC-2612) only. Exposure is **allowances**: a forged signature enables `transferFrom` over approved balances. The contract is immutable — no proxy, no admin.

**BitGo `WalletSimple`.** `ecrecover` is the **authorization root**: `sendMultiSig` / `sendMultiSigToken` verify co-signer ECDSA signatures to move funds (2-of-3 by default per BitGo's own docs). A forged signature does not approve a spend — it **breaks the multisig**. Immutable by design (v2/v4).

---

## 4. Recency (within dataset coverage)

| Deployments since block | Approx. date | Deployments with `ecrecover` |
|---|---|---|
| 21,000,000 | 2025 (to Feb 15) | **26,922** |
| 20,000,000 | 2024–2025 | 86,931 |
| 19,000,000 | 2024 | 121,704 |
| 0 | all | 746,493 |

New contracts were still being deployed with `ecrecover` at the rate of several thousand per month when the dataset closes.

---

## 5. Value inside the BitGo implementation

Full census of all **230,946** addresses, via Multicall3, 2026-12-05. Zero failed chunks.

| Asset | Total | Holders |
|---|---|---|
| ETH | **111,916.84** | 93,414 |
| USDT | **62,418,829** | 573 |
| USDC | **58,835,733** | 646 |

At ETH = $1,400.19 (Binance, cross-checked with CoinGecko), snapshot **2026-12-05T04:16Z**:

| Component | USD |
|---|---|
| ETH | ~$156.7 M |
| USDT | $62.4 M |
| USDC | $58.8 M |
| **Total** | **~$278 M** |

> **The USD figure is a spot snapshot and moves with price.** It was taken hours after Bitcoin fell 13.8% in 24 h (see [`CONTEXT-2026-12-05.md`](CONTEXT-2026-12-05.md)). The durable results are the **contract counts and the 85% concentration**, which are price-independent.

**Reading:** ~93,400 of these wallets hold ETH (mostly dust after sweeps); the money is concentrated in **573 USDT holders and 646 USDC holders**. The custodial value does not sit in ETH dust — it sits in stablecoins.

This is a **floor**: only 3 assets measured, and only wallets present in the 2025-02-15 dump.

### Cross-validation of the method

Multicall3 `getEthBalance` was validated against direct `eth_getBalance` on 8 randomly chosen addresses: **8/8 matched exactly, to the wei** (`src/verify-mc.mjs`, reproducible).

A second, independent sweep using batched `eth_getBalance` (2,310 batches of 100) reported a lower total — **98,934.90 ETH across 178,746 successfully scanned addresses** — because **52,200 addresses failed** in that run. It is consistent with the Multicall3 result once coverage is accounted for, and one address matched exactly in both.

### Concentration inside the multisig implementation

| Holder | ETH | Share of the ETH total |
|---|---|---|
| `0xbd02c51150a4ab6ce97b9de2025644594f3e75b8` | **41,925.16** | **~37%** |

Confirmed by three independent RPC endpoints. A single custodial address accounts for more than a third of the ETH in the entire implementation — the same concentration pattern seen at the bytecode level, one layer down.

### Correction note (2026-12-05)

An earlier checkpoint file written by this pipeline attributed each chunk's totals to a single address, which made a per-address cross-check look like a discrepancy in the totals. The bug was in the **row-writing**, not in the summation; it is fixed in `src/full-value.mjs`, and the totals above were re-verified against direct RPC calls. See [`METHOD.md`](METHOD.md) §9.

---

## 6. Raw artifacts

| File | Contents |
|---|---|
| `data/hits.jsonl` | 53,822 lines: `{"h": code_hash, "calls": N, "pcs": [...], "size": bytes}` |
| `data/value-final.json` | totals, holder counts, ETH price used |
| `data/muestra-resultado.json` | 3,000-address sample run (used to validate the pipeline before the full scan) |
| `data/selectors-*.txt` | selector lists for the two dominant bytecodes |
| `data/bytecode-*.hex` | the two dominant bytecodes, extracted from the dump |

---

## 7. What is still unidentified

Three implementations with 17,653 / 4,194 / 2,631 deployments remain unnamed in §3. Identifying them is the obvious next step, and the tooling for it (`src/identify.mjs` + `src/verify2.mjs`) already exists.

Not measured at all — and each is a separate project:

- contracts using **pure-Solidity ECDSA** (the blind spot EIP-8151 names),
- **proxy-delegated** exposure,
- **L2** equivalents,
- **other chains** (the same method applies to any EVM chain with the same dump construction).
