# Draft — post for the EIP-8151 / ethereum-magicians discussion thread

> Purpose: offer the missing prevalence data for EIP-8151, as a measurement. Not a vulnerability report, not a headline. Keep the vendor name out of the title, keep the method first.

---

## Measuring `ecrecover` prevalence: 746,493 deployed contracts, 1.07% of all deployments

EIP-8151 restricts `ecrecover` for accounts with code, and its own Security Considerations acknowledge that contracts implementing ECDSA recovery in application-level code **bypass the precompile** and remain uncovered. The discussion thread has asked more than once for the missing half of that sentence: *how much surface does the restriction actually cover?*

I measured it. Method, tooling, negative results and the bugs I found in my own code are all published, because a number without an error bar is not worth much.

### Headline

Over all Ethereum contracts deployed up to block **21,850,000** (2025-02-15):

| Metric | Value |
|---|---|
| Deployed contracts whose runtime bytecode calls `0x01` | **746,493** |
| Share of all deployments (69,788,231) | **1.07%** |
| Distinct bytecodes involved | **53,770** |
| Total static call sites | **760,814** |

**Why now.** After the NSA/CISA/ONCD advisory of 2026-12-02 the question stopped being academic. The advisory names no algorithm and no curve, and states the discoveries *"do not present an immediate and widespread threat"* — yet the market reaction has been severe. Whatever the underlying advance turns out to be, the deployed-contract count below is the same number it was before the advisory: it is a property of code already on chain, not of the news cycle.

### Method in brief

The public dump `Zellic/all-ethereum-contracts` (1,539,859 distinct bytecodes) was scanned with a stack-simulating EVM disassembler. A call is reported only when the destination operand at depth 2 is literally `1`.

Byte-pattern matching is not usable here, and it is worth stating the measured reason: in Permit2 the substring `6001` appears **16 times for 1 real call**; in Safe 1.3.0, **82 times for 2**. Any prevalence figure obtained by substring search is inflated by roughly an order of magnitude.

The detector was calibrated before any aggregate was produced: against Permit2, live code (`eth_getCode`, 9,152 bytes) and the dump agree exactly — 1 call site, pc 8478, sequence `PUSH1 0x01` → `GAS` → `STATICCALL`.

### Distribution — the part I did not expect

**85% of the surface is two immutable implementations.** 404,300 deployments of the Uniswap V2 Pair bytecode (where `ecrecover` serves `permit` only) and 230,946 deployments of a BitGo `WalletSimple` multisig implementation (where `ecrecover` is the authorization root for `sendMultiSig`).

Both were confirmed byte-for-byte against live chain code. Three further implementations (17,653 / 4,194 / 2,631 deployments) are not yet identified.

If the goal of the restriction is prioritisation rather than completeness, this distribution matters more than the total: auditing two bytecodes covers 85% of the surface.

### What this measurement does not cover

- **Proxies** — `ecrecover` lives in the implementation and is invisible through EIP-1167/EIP-1967.
- **6,567,761 call destinations** could not be resolved statically and are unclassified.
- **Pure-Solidity ECDSA** — precisely the case EIP-8151 says it cannot reach.
- **No selfdestruct handling**, **no L2**, and **nothing after 2025-02-15**.

Every count here is therefore a floor.

### Offer

Full dataset, tooling and method notes are available. If useful to the authors, I can:

- extend coverage to the present (needs a BigQuery run against `crypto_ethereum.contracts`),
- quantify the proxy-delegated exposure,
- attempt the pure-Solidity case, which is a different problem and likely needs bytecode heuristics rather than stack analysis.

I am not claiming a vulnerability here: this maps an architectural dependency on public data. ECDSA on secp256k1 is not broken today, and nothing in this post changes that.
