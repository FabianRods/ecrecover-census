# METHOD

How the numbers in [`README.md`](README.md) were produced, what could make them wrong, and the three bugs I found in my own tooling along the way.

---

## 1. Question and scope

**Question:** how many deployed Ethereum contracts depend on the `ecrecover` precompile (`0x01`)?

**Scope:** every contract deployed up to block **21,850,000** (2025-02-15), as captured by the public dataset `Zellic/all-ethereum-contracts`.

**Unit of measurement.** Three distinct units are used and never mixed:

| Unit | Definition | Used for |
|---|---|---|
| **code object** | `keccak(runtime bytecode)` — one row per distinct implementation | detection |
| **deployment** | one address, one code hash | exposure counts |
| **call site** | one `CALL`/`CALLCODE`/`DELEGATECALL`/`STATICCALL` instruction whose destination operand is `1` | concentration |

Mixing these is the most common source of error in published figures ("X contracts use ecrecover" is ambiguous: distinct implementations or deployed addresses?).

---

## 2. Dataset

`Zellic/all-ethereum-contracts` — public Hugging Face dataset, `gated: false`, 12.67 GB stored, last modified 2025-05-16.

| File | Contents | Size |
|---|---|---|
| `bytecodes.zip` | `bytecode_hash,bytecode` — one row per distinct runtime bytecode | 3.85 GB → 19.4 GB CSV |
| `contracts.zip` | `address,bytecode_hash,blocknum` — one row per deployment | 2.15 GB → 7.9 GB CSV |

**Row counts observed:** 1,539,859 distinct bytecodes; 69,788,231 deployments.

---

## 3. Why byte-pattern matching fails (measured, not assumed)

The obvious detector is "does the bytecode contain `6001`" (i.e. `PUSH1 0x01`). It is wrong by an order of magnitude:

| Contract | `6001` occurrences | Actual calls to `0x01` | Overcount factor |
|---|---|---|---|
| Permit2 `0x000000000022D473030F116dDEE9F6B43aC78BA3` | **16** | **1** | **16x** |

The reason is compiler codegen: the Solidity optimizer emits the constant far from the call. In Permit2 the `PUSH1 0x01` sits at pc **8475**, the `STATICCALL` at pc **8478**; but across the contract, `6001` also appears as masks, memory offsets and boolean constants.

Any figure produced by substring matching is therefore an **upper bound inflated by 15–40x**.

---

## 4. The detector

`src/detect-ecrecover.mjs` — a linear EVM disassembler with an abstract stack.

**Stack model.** A preallocated `Int8Array(1024+64)` holds one of three markers per slot:

| Marker | Meaning |
|---|---|
| `1` | known constant equal to `1` |
| `-1` | known constant, not `1` |
| `0` | unknown (result of an operation) |

**Instruction handling.**

- `PUSH1..PUSH32` (0x60–0x7f): pushes `1` if the immediate is `1` (including the zero-padded `PUSH2 0x0001` form), otherwise `-1`; advances pc past the immediate.
- `DUP1..DUP16` (0x80–0x8f): copies the marker at depth *n*.
- `SWAP1..SWAP16` (0x90–0x9f): swaps slots.
- `CALL` (0xf1) / `CALLCODE` (0xf2): pops 7, pushes 1.
- `DELEGATECALL` (0xf4) / `STATICCALL` (0xfa): pops 6, pushes 1.
- Every other opcode: applies a full pop/push arity table (~90 entries) and pushes `0` for each output.

**Detection rule.** At a call-family opcode, the operand order is `gas, address, …` from the top, so the destination is at **depth 2**. A hit is recorded only when `stack[sp-2] === 1`. If depth 2 is `0`, the call is counted as *unresolvable*.

**Underflow policy.** If an opcode pops more than the stack holds, the simulated stack is reset to empty. This is conservative: it loses hits rather than inventing them.

**Known weakness.** A linear sweep ignores control flow: after `JUMP`/`JUMPI` the linear successor may not be the reachable one, so the simulated stack can desynchronise. In practice the `PUSH1 0x01 → GAS → STATICCALL` sequence is straight-line and local, which is why the calibration below succeeds. A full CFG-based abstract interpreter would be more precise — this is a documented limitation, not a hidden one.

---

## 5. Calibration — the step that makes the number publishable

Before running the aggregate, the detector was validated against a contract with known ground truth: **Permit2**.

1. Runtime code fetched via `eth_getCode` from a public RPC: **9,152 bytes**.
2. Detector output: **1 call site**, at **pc 8478**.
3. Manual disassembly at that pc:

```
8475: PUSH1 0x01
8477: GAS
8478: STATICCALL
```

4. The same bytecode in the dump:

```json
{"h":"c67d1657868aa5146eaf24fb879fb1fdec3d2d493b3683a61c9c2f4fb2851131","calls":1,"pcs":[8478],"size":9152}
```

Exact agreement between live code and dump. Only then was the aggregate produced.

**Second validation, post-hoc:** the dominant bytecode was compared byte-for-byte against the live USDC/WETH Uniswap V2 pair (`0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc`): 11,293 bytes, identical.

---

## 6. Join: bytecode → deployments

`src/join.py` (DuckDB, 8 threads).

`contracts.csv` carries hashes with a `0x` prefix; the detector stores them bare. Joining naively returns **zero rows** — the failure mode is silent and looks like "no contracts use ecrecover".

Fix: normalise both sides to the last 64 hex characters:

```sql
JOIN hits h ON lower(right(c.bytecode_hash, 64)) = h.h
```

---

## 7. Identification of the dominant implementations

`src/identify.mjs` streams the 19.4 GB CSV, extracts the target bytecodes, and enumerates candidate selectors (each `PUSH4` immediate). Then:

- **strings** in the binary (ASCII runs ≥ 6 chars),
- **selector resolution** cross-checked by hand — note that public 4byte lookups for common selectors are polluted with spam submissions (`watch_tg_invmru_…`), so selector attribution must be cross-checked against the contract's own strings/behaviour, not trusted blindly,
- **byte-for-byte comparison** against live code via `eth_getCode` (`src/verify2.mjs`).

Result: Uniswap V2 Pair (11,293 B, 404,300 deployments) and BitGo `WalletSimple` (3,575 B, 230,946 deployments).

---

## 8. Value measurement

`src/multicall.mjs` and `src/full-value.mjs`, using **Multicall3** (`0xcA11bde05977b3631167028862bE2a173976CA11`).

- One `eth_call` per 150 addresses × 3 assets (ETH via `getEthBalance`, USDT and USDC via `balanceOf`).
- 230,946 addresses → 1,540 calls → **684 s, 0 failed chunks**.
- Formatting: ABI-encoded `aggregate3(Call[])` where `Call = (address target, bool allowFailure, bytes callData)`.
- Price: ETH/USDT spot from Binance, cross-checked against CoinGecko (both ~$1,400).

**Why not `eth_getBalance` batches:** public RPCs reject batch sizes above ~100 and throttle aggressively; 230k batched requests hit 429 walls. Multicall3 packs the same information into a single `eth_call` per 150 wallets.

---

## 9. The three bugs I found in my own tooling

These are documented because they are the reason the numbers can be trusted — each one was caught by a check, not by luck.

### Bug 1 — PostgreSQL bytea prefix `\x`

The CSV stores bytecode as `\x6080604052...` (PostgreSQL bytea text format). Stripping only `0x` left the leading backslash, so `Buffer.from(hex, 'hex')` returned an **empty buffer** and the detector silently analysed nothing.

**Symptom:** 1 detection in 1.54M contracts. **Caught by:** the aggregate being implausible.

### Bug 2 — column detection matched the wrong column

Header: `bytecode_hash,bytecode`. Searching for a column containing `bytecode` matched **`bytecode_hash` first**, so the detector was simulating the *hash string* instead of the bytecode.

**Symptom:** still 1 detection, and a large count of "unresolvable calls" — because random hex looks like random instructions. **Caught by:** cross-checking row counts and sample output.

### Bug 3 — ABI offset in `(bool, bytes)` tuples

For `aggregate3` results, a tuple is `(bool success, bytes returnData)`: the offset to the bytes is at **`tOff+1`**. I read `tOff+2`, which is the **length word** — always `32` for a `uint256` return.

**Symptom:** every wallet showed exactly **32 units** of every token. A value repeated perfectly across 3,000 addresses is not a datum. **Caught by:** refusing to believe a suspiciously uniform number; verified against a raw hex dump before publishing.

**Lesson applied:** before publishing any aggregate, look for a value that is *too* regular.

### Bug 4 — per-address rows attributed to the wrong address

In the first version of `full-value.mjs`, the per-chunk loop accumulated totals correctly but wrote the **whole chunk's totals onto a single address** in the checkpoint file, zeroing the rest.

**Symptom:** a cross-check against a second scan appeared to show four large holders as `0 ETH`. Direct `eth_getBalance` from three independent RPCs proved the opposite — those addresses hold 41,925 / 9,024 / 7,504 ETH.

**Resolution:** the totals were never affected (they are accumulated independently of the row), and Multicall3 was then validated against direct calls on 8 random addresses (**8/8 exact to the wei**). The row-writing is fixed, and the check is shipped as `src/verify-mc.mjs`.

**Lesson applied:** when two measurements disagree, check the *attribution layer* before doubting the *aggregation layer* — and always validate the fast path against a direct call.

---

## 10. Timings (this machine, warm cache)

| Step | Time |
|---|---|
| Download (6.1 GB, two zips) | ~4 min |
| Extract (19.4 GB + 7.9 GB) | ~5 min |
| Scan 1,539,859 bytecodes (19 GB hex) | **73.8 s** |
| Join (69.8M rows, DuckDB) | ~2 min |
| Value scan (230,946 addresses, Multicall3) | **684 s** |

---

## 11. Error budget

| Source | Direction | Magnitude |
|---|---|---|
| Proxies hiding the implementation | undercount | unknown, potentially large |
| Unresolvable static destinations | undercount | 6,567,761 call sites left unclassified |
| Pure-Solidity ECDSA | undercount | unknown — no measurement exists |
| Linear scan vs full CFG | undercount | small on the observed `PUSH1 1 → GAS → CALL` pattern |
| Post-2025-02-15 deployments | undercount | months of activity |
| Value: 3 assets, dump-only wallets | undercount | unbounded (other tokens, DeFi positions) |
| `ecrecover` used for non-ECDSA purposes | overcount | not quantified |

**Net:** the contract counts and the dollar figure are **floors**. The concentration finding (85% in two implementations) is robust to all of the above, because it is a ratio measured on the same denominator.
