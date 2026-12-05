# Wallet review — report template (worked example structure)

> Fill every section. Write "not checked — out of scope" rather than omitting a section.
> Never record seed phrases, keys, passwords, or device identifiers in this document.

---

## 0. Header

- Client alias: `________` (no real name required)
- Date / timezone: `________`
- Tier: Basic ($120) / Full ($300)
- Scope: public addresses reviewed: `0x…` (list)
- Out of scope: seed handling details, other chains unless listed
- Method note: this review uses only public on-chain data + process questions. No secrets were requested or received.

## 1. Executive summary (5 lines max)

- Overall posture: `Strong / Adequate / Weak / Critical`
- Top 3 risks, one line each:
  1. …
  2. …
  3. …
- Single most important next action: …

## 2. Address & exposure map

| Address (short) | Role | Chains seen | First seen | Last active | Notes |
|---|---|---|---|---|---|
| `0x12…ab` | main EOA | Ethereum | 2023-… | … | … |

- Dust / drainer interaction history: yes/no + evidence (tx hashes)
- Address reuse across identities (exchange deposits from main wallet): yes/no

## 3. Approvals & permits (the part most people miss)

- Active ERC-20 approvals (spender, amount/type, last used):
- Permit2 allowances: unlimited / limited
- `permit` signatures observed on-chain (ERC-2612): yes/no
- Approvals to dead/unknown contracts: count + list
- Risk rating: `Low / Medium / High` + why

> Note: an unlimited approval to a compromised or obsolete spender is equivalent to giving away the balance, without touching the key. This is the most common real-world drain path.

## 4. Counterparty & contract risk

- Protocols interacted with (top 5 by tx count/value):
- Any interaction with: mixers, sanctioned-address clusters (screened how?), unknown `ecrecover`-only verifiers, unaudited forks
- Bridged funds: which bridges (multisig signature schemes noted)

## 5. Key management process (Full tier)

Checklist only — evidence is attestation, not secrets:

- [ ] Hardware wallet, genuine device, firmware current
- [ ] Seed generated on-device, never photographed/cloud-backed
- [ ] Backup: location separated from device, material documented, restoration tested
- [ ] PIN/passphrase policy
- [ ] Multisig threshold appropriate to value (≥2-of-3 above $X)
- [ ] Co-signers are independent people/devices, not same household copies
- [ ] Dead-man / inheritance plan exists (documented, legal advice separate)

## 6. Findings

### F-01 — [Title: actor + action + consequence]
- **Evidence:** tx hash / on-chain query / checklist item
- **Risk:** what an attacker gains, from what position
- **Fix:** concrete step, in order
- **Severity:** Critical / High / Medium / Low / Info (+ one-line justification)

*(repeat per finding; "none" is an acceptable section)*

## 7. Incident-response card (Full tier; Basic gets the 5-line version)

1. Revoke approvals: revoke.cash (verify URL manually) — order matters, drainers first.
2. Move funds to a fresh wallet generated offline.
3. Do NOT reuse the compromised address for anything.
4. Preserve tx hashes; report to exchange compliance if funds touched a CEX.
5. Rotate every password/email that the wallet touched.

## 8. Limits of this review

- Public data only; off-chain behaviour (devices, people) attested, not observed.
- Snapshot at date above; approvals and counterparties change.
- Not financial advice; not a guarantee of safety.

## 9. Reproducibility

- Queries/endpoints used: `eth_getBalance`, Multicall3, token `allowance()` calls, explorer labels (cited per item).
- Blocks: latest at scan time (record the number here: `________`).
