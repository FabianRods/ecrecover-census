# Services

Independent, fixed-scope measurement and security review work. No custody, no token sales, no guarantees — a defined deliverable, a fixed price, and the method published with the result.

**Contact:** fabianrods420@gmail.com · [github.com/FabianRods](https://github.com/FabianRods)

---

## 1. Private wallet security review — for individuals

For people holding meaningful value in self-custody who want a second pair of eyes. Delivered in 48 hours, in English or Spanish, paid in USDT (or ETH).

**Never share your seed phrase or private key with anyone — including me. This review does not require it.** Anyone who asks is committing fraud.

| | Basic — $120 | Full — $300 |
|---|---|---|
| Public-address exposure review (on-chain, permissionless) | ✓ | ✓ |
| Token allowances / approvals audit (`permit`, ERC-20 approvals, Permit2) | ✓ | ✓ |
| Counterparty & contract interaction map | — | ✓ |
| Hardware / multisig setup review (guided checklist) | — | ✓ |
| Seed-handling hygiene review (process only, no secrets) | checklist | guided, 60 min |
| Incident-response plan (what to do in 15 minutes if compromised) | — | ✓ |
| Written report (PDF/Markdown) | 2–3 pages | 5–8 pages |
| Delivery | 48 h | 72 h |

**Process:** 50% upfront → public-address review begins → written report → balance on delivery. If I find nothing wrong, the report says so and shows the evidence. That is a valid outcome, not a failure to upsell you.

**Limits:** I do not recover lost keys, I do not trade or manage funds, and I cannot certify that a wallet is "safe" — only that specific, observable risks were checked with a stated method.

---

## 2. Cryptographic dependency measurement — for protocols and MSPs

A reproducible census of where a protocol (or a portfolio of client wallets) depends on a specific cryptographic primitive — `ecrecover`, ECDSA signature schemes, a given precompile, a given multisig implementation — with concentration and value-at-risk floors.

This is the work behind [`ecrecover-census`](README.md): 746,493 deployed contracts measured, 85% of the surface in two implementations, ~$278M measured inside one multisig family.

| Pilot — $900 | Full — $2,500 |
|---|---|
| One chain, one primitive, one snapshot block | Multi-primitive or multi-chain |
| Detector + calibration against known live code | + proxy-delegated exposure attempt |
| Contract counts by unit (code object / deployment / call site) | + value-in-risk by asset (top stablecoins + native) |
| Top implementations identified and verified on-chain | + recency / deployment-flow trend |
| Written report with error budget | + reproducible repo handed over |
| 5–7 days | 2–3 weeks |

**Deliverables are always:** the dataset, the code, the calibration evidence, and the limits. If a claim in the report cannot be reproduced from the repo, it does not go in the report.

**Useful for:** DORA/NIS2 cryptographic inventories, treasury risk reviews, PQ migration planning, and any "how exposed are we, really?" question that currently gets answered with a percentage pulled from a dashboard.

---

## 3. Independent verification — replicate a number someone is quoting

A vendor, a dashboard, or an internal team tells you "X% of contracts use Y" or "our exposure is $Z". I re-derive it from public data with a declared method and tell you whether it holds.

- Fixed price: **$400** for a single claim, 3–5 days.
- Output: replication report + the discrepancy, if any, with the exact step where the original number diverges (denominator, sample, pattern-matching, stale dump).
- Best for investment committees, governance delegates, and anyone signing off on a risk figure.

---

## Terms (all services)

- **Payment:** USDT (preferred) or ETH. 50% upfront, balance on delivery. No hourly billing.
- **Confidentiality:** wallet reviews stay private; measurement work is published by default unless you pay for an embargoed/private version.
- **No custody, ever.** I never receive keys, seeds, or funds beyond the agreed fee.
- **Limits are stated in the deliverable**, including what was *not* measured. A clean result is reported as clean.
- **Scope changes** are priced before they start. No surprise invoices.

## Track record, concretely

- [`ecrecover-census`](README.md) — full census + identification + value measurement, calibration and tooling bugs disclosed. Repo: https://github.com/FabianRods/ecrecover-census
- PQC programme/adoption analysis (NIST IR 8547, CNSA 2.0, chain migration plans) — research notes available on request.

---

*Independent work. Not affiliated with the Ethereum Foundation, Uniswap, BitGo, or any protocol measured.*
