<p align="center">
  <img src="web/public/og-image.png" alt="DEADFALL — Confidential 4×4 Tactical Heist on Zama FHEVM" width="100%" />
</p>

<h1 align="center">DEADFALL</h1>

<p align="center">
  <strong>Confidential 4×4 Tactical Heist on Zama FHEVM (Ethereum Sepolia)</strong><br />
  <em>Submission for Zama Developer Program Mainnet Season 5: Confidential Gaming</em>
</p>

<p align="center">
  <a href="https://playdeadfall.vercel.app">
    <img src="https://img.shields.io/badge/Live_App-playdeadfall.vercel.app-E5A00D?style=for-the-badge" alt="Live App" />
  </a>
  <a href="https://sepolia.etherscan.io/address/0x776e87BF6d04D71CD49eceA5F34B6F98eFf44DbF#code">
    <img src="https://img.shields.io/badge/Sepolia_v3-Verified_Contracts-22B573?style=for-the-badge&logo=ethereum&logoColor=white" alt="Verified on Sepolia" />
  </a>
  <img src="https://img.shields.io/badge/Zama_FHEVM-0.13.4-121721?style=for-the-badge" alt="Zama FHEVM 0.13.4" />
  <img src="https://img.shields.io/badge/ERC--7984-dCHIP-121721?style=for-the-badge" alt="ERC-7984 Confidential Token" />
  <img src="https://img.shields.io/badge/FHEVM_Tests-12%2F12_Passing-22B573?style=for-the-badge" alt="12/12 FHEVM Tests Passing" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-BSD--3--Clause--Clear-121721?style=for-the-badge" alt="BSD-3-Clause-Clear License" />
  </a>
</p>

> **Nobody knows the board. Raid paths stay encrypted. Triggered traps disarm silently inside encrypted state. Every raid computes private homomorphic Proximity Sonar (`0–4` adjacent armed traps), reveals only reached tiles exclusively to the raider's wallet, and proves post-game fairness on-chain via Zama KMS threshold signatures.**

DEADFALL is an asynchronous, confidential 4×4 tactical heist game built on **Ethereum Sepolia** using **Zama FHEVM** (`@fhevm/solidity@0.13.4`), **OpenZeppelin Confidential Contracts** (`ERC7984`), and **Zama SDK v3** (`@zama-fhe/sdk@3.9.2` + `@zama-fhe/react-sdk@3.9.2`).

---

## Live Preview

<table>
  <tr>
    <td width="44%" valign="top">
      <img src="docs/gameplay-sonar.png" alt="DEADFALL Tactical Cockpit — Proximity Sonar, Core 33% Lock, Aegis Shield, and Rival Raid" />
      <p align="center"><sub><b>Tactical Heist Cockpit</b> — Encrypted 4-step path, Aegis Shield, Minesweeper-style Proximity Sonar (<code>≤2</code> rival-aware), docked Core Zone odds (<code>33%</code>), and Rival Raid ciphertext rotation.</sub></p>
    </td>
    <td width="40%" valign="top">
      <img src="docs/xray-mutation.png" alt="DEADFALL Ciphertext X-Ray — Live Sepolia ACL Opacity Proof and Vault Handles" />
      <p align="center"><sub><b>Live Sepolia ACL Opacity Proof</b> — Zero-gas live queries against Zama's Sepolia ACL proving <code>Creator = DENIED (false)</code>, <code>Deadfall.sol = ALLOWED (true)</code>, and contract-only handles.</sub></p>
    </td>
    <td width="16%" valign="top">
      <img src="docs/kms-audit-mobile.png" alt="DEADFALL Mobile KMS Fairness Audit — Vault 04 ARCHIVE" />
      <p align="center"><sub><b>Mobile KMS Proof</b> — Verified 4×4 truth map + Etherscan tx links at <code>390px</code>.</sub></p>
    </td>
  </tr>
</table>

---

## Judge Quick-Start (Play & Verify in 60 Seconds)

### Option A — Live Ethereum Sepolia Testnet (Zero-Gas Inspection + Full E2E Play)
1. **Verify Live Confidentiality Without Even Connecting a Wallet:** Open **[playdeadfall.vercel.app](https://playdeadfall.vercel.app)**, select **`03 · BLACKBOX`**, click **X-Ray**, and press **`Verify ACL`**. The app queries Zama's live Sepolia ACL contract (`0xf0Ff...433D`) at zero gas, proving on-chain that `Deadfall.sol` has compute rights while **even the vault creator is denied decryption** on `coreMask` and `potBalance` — right above the real chronological **`trapMask` Handle Mutation Chain** across consecutive Sepolia raids.
2. **Verify Cryptographic Fairness:** Select **`04 · ARCHIVE`** and click **Inspect KMS Fairness Proof** to view the on-chain `FHE.checkSignatures` truth map (`A1` disarmed on Raid #0, Core at `C3`, distinct winner `0x6987...7477`) with direct Etherscan proof transaction links.
3. **Connect & Claim Confidential Stakes:** Click **Connect Wallet** (EIP-6963 browser wallets or Reown WalletConnect v2 QR) on **Ethereum Sepolia** (`chainId: 11155111`), then click **Claim 500 Free dCHIP** to mint `500` encrypted `ERC-7984` `dCHIP` via `DeadfallChip.faucet()`.
4. **Plot & Execute an Encrypted Raid:** Select any live vault such as **`03 · BLACKBOX`** (or spawn your own zero-human **Genesis RNG** vault in **Create Vault**), tap, drag, or use `WASD`/Arrow keys to plot **4 connected tiles** from any outer edge plate into the green 2×2 **Core Zone** (`B2`–`C3`), optionally arm **Aegis Shield** (`+50%` stake to absorb and disarm 1 trap), and click **Authorize & Breach**.
5. **Decrypt Personal Intel & Proximity Sonar:** Once confirmed, click **Decrypt Intel** directly above the board to sign an explicit EIP-712 permit (with automatic Sepolia coprocessor retry) and reveal *only* the tiles you reached plus your private **Proximity Sonar** badge (`0–4` nearby armed traps; a `0` reading automatically marks all orthogonal neighbors **`SAFE`**).

### Option B — Instant Zero-Gas Sim Range (+ Rival Raider)
Click **Sim Range** in the top bar to play unlimited local rounds with bit-for-bit `Deadfall.sol` parity — complete with the **Sonar Deduction Lens** (`SAFE` neighbor marking, hover `+` orthogonal reticle, and rival-aware `≤N` staleness), live **Core Zone odds lock** (`25% → 33% → 50% → 100%`), persistent bankroll, step-by-step combat playback, and a **Rival Raid** simulator that demonstrates asynchronous blind trap mutations in 10 seconds.

---

## Why DEADFALL Cannot Exist Without FHE

| Approach | Why It Breaks DEADFALL |
| --- | --- |
| **Transparent EVM** | Board traps, Core location, player routes, shield usage, and pot sizes are public on Etherscan — first observer solves every vault in 1 tx. |
| **Commit-Reveal** | Requires an online dealer who holds the plaintext board. Cannot silently mutate traps across asynchronous strangers or compute private per-raider Proximity Sonar without leaking the board. |
| **ZK Proofs Alone** | ZK proves statements about a witness a prover *knows*. In **Genesis Mode**, zero humans know the board; across both modes, independent raiders mutate a shared encrypted `trapMask` without knowing each other's paths. |
| **Zama FHEVM (DEADFALL)** | On-chain `FHE.randEuint8(4/16)` spawns zero-human boards; branchless `euint16` math mutates `trapMask`, refunds late/unfunded raiders atomically, and computes private `euint8` Proximity Sonar (`0–4`); `FHE.allow` isolates per-raider intel; `FHE.makePubliclyDecryptable` + `FHE.checkSignatures` proves post-game fairness on-chain. |

---

## Architecture

```
                         ┌──────────────────────────────────────────────┐
                         │      Next.js 16 + @zama-fhe/react-sdk v3     │
                         │   Breach · Create Vault · Live ACL X-Ray     │
                         │   Sonar Deduction Lens · Sim Rival · Mobile  │
                         └──────────────────────┬───────────────────────┘
                                                │ TFHE WASM Encrypt / EIP-712 Permit
                                                ▼
┌──────────────────────┐    confidential    ┌───────────────────────────────────────────┐
│    DeadfallChip      │◄───TransferFrom────┤              Deadfall.sol (v3)            │
│   (ERC-7984 dCHIP)   │───confidential────►│  • Genesis Vaults (native FHE.randEuint8) │
│  6 decimals · faucet │     Transfer       │  • Architect Vaults (no creator self-raid)│
└──────────────────────┘                    │  • Branchless 4-step raid + Aegis Shield  │
                                            │  • Persistent mutating encrypted trapMask │
                                            │  • Homomorphic Proximity Sonar (0–4)      │
                                            │  • Seed solvency + atomic late refund     │
                                            │  • Selective per-raider FHE.allow intel   │
                                            │  • Deduplicated KMS FHE.checkSignatures   │
                                            └────────────────────┬──────────────────────┘
                                                                 │ uses
                                                                 ▼
                                            ┌───────────────────────────────────────────┐
                                            │               GridMath.sol                │
                                            │  Pure branchless euint16 bitmask math     │
                                            │  0xF99F perimeter · 0x0660 core · sonar   │
                                            └───────────────────────────────────────────┘
```

### Core Smart Contracts
- [`GridMath.sol`](contracts/contracts/GridMath.sol): Branchless 4×4 `euint16` bitmask helpers (`isOneHot`, `isPerimeter`, `isInner`, `isOrthogonallyAdjacent`, `countAdjacentBits`, `bitMaskFromIndex4`, `innerCoreFromIndex2`).
- [`DeadfallChip.sol`](contracts/contracts/DeadfallChip.sol): OpenZeppelin `ERC7984` confidential game token (`dCHIP`, 6 decimals) with a 1-click Sepolia `faucet()` (`500 dCHIP`).
- [`Deadfall.sol`](contracts/contracts/Deadfall.sol): Core heist engine supporting Mode A (Genesis zero-human RNG vaults via `FHE.randEuint8(4)` / `FHE.randEuint8(16)`), Mode B (Architect player-built encrypted vaults with `CreatorCannotRaidArchitectVault` guard), single-transaction 4-step branchless raids with Aegis Shield absorption, homomorphic Proximity Sonar (`sonarTile`, `sonarTraps`), public `seedFunded` solvency verification, atomic late-raider & unfunded-vault fee refunds, race-proof `finalizeCrack` vs `triggerExpiryAudit`, and deduplicated KMS signature-verified audits (`verifyVaultAudit`).

### Repository Layout
```
├── contracts/
│   ├── contracts/         # GridMath.sol, DeadfallChip.sol, Deadfall.sol (v3)
│   ├── deploy/            # 01_deploy_deadfall.ts (Sepolia deployment)
│   ├── deployments/       # sepolia.json (live verified v3 contract manifest)
│   ├── tasks/             # seedVaults.ts (30d Genesis + BLACKBOX raids + KMS-audited Archive)
│   └── test/              # Deadfall.test.ts (12 automated FHEVM test suites + HCU check)
├── web/
│   ├── public/            # Brand vectors, PWA icons, OG & Twitter cards
│   └── src/
│       ├── app/           # Next.js 16 App Router, Wagmi + Zama v3 providers, SEO metadata
│       ├── components/    # BreachBoard, VaultLobby, ArchitectStudio, CiphertextXRayDrawer, FairnessAuditModal, TopBar, WalletControl
│       ├── hooks/         # useDeadfallData (useSepoliaWallet, Blockscout+RPC logs, retryCoprocessor, waitForSuccessReceipt)
│       └── lib/           # contracts.ts (typed parseAbi + Zama ACL ABI), grid.ts, simEngine.ts, storage.ts, sfx.ts, check.ts
├── docs/                  # Live gameplay, ACL X-Ray, and mobile KMS audit screenshots
└── LICENSE                # BSD-3-Clause-Clear
```

---

## Confidentiality Matrix

| State / Input | Type | Encrypted? | Who Can Decrypt (Active Vault) | Post-Crack / Expiry Audit |
| --- | --- | --- | --- | --- |
| `vault.initialTrapMask` | `euint16` | Yes | **Zero humans** in Genesis (`allowThis` only); Creator knows own input in Architect (barred from raiding) | `makePubliclyDecryptable` → `FHE.checkSignatures` |
| `vault.trapMask` (mutating) | `euint16` | Yes | **Zero humans** (`allowThis` only; mutates blindly on every raid) | `makePubliclyDecryptable` → `FHE.checkSignatures` |
| `vault.coreMask` | `euint16` | Yes | **Zero humans** in Genesis (`allowThis` only); Creator barred from raiding in Architect | `makePubliclyDecryptable` → `FHE.checkSignatures` |
| `vault.potBalance` | `euint64` | Yes | **Zero humans** (`allowThis` only; freshly re-wrapped on creation) | Remains confidential (`ERC7984` payout) |
| `vault.seedFunded` | `ebool` | Yes | Publicly decryptable (1-bit creator solvency flag) | Proves seed pot funded without revealing pot size |
| `raid.steps[0..3]` | `externalEuint16[4]` | Yes | Never stored; evaluated ephemerally | Never revealed |
| `raid.useShield` | `externalEbool` | Yes | Never stored; fee computed via `FHE.select` | Never revealed |
| `raid.intelTraps` / `intelSafe` | `euint16` | Yes | **Raider wallet ONLY** (`FHE.allow`) | Remains private to raider |
| `raid.sonarTile` / `sonarTraps` | `euint16` / `euint8` | Yes | **Raider wallet ONLY** (`FHE.allow`) | Homomorphic `0–4` neighbor trap count at final tile |
| `raid.survivedSteps` / `pathValid` | `euint8` / `ebool` | Yes | **Raider wallet ONLY** (`FHE.allow`) | Remains private to raider |
| `raid.won` | `ebool` | Yes | Raider + publicly decryptable (single bit) | Verified via `FHE.checkSignatures` in `finalizeCrack` |
| `dCHIP` balances & payouts | `euint64` | Yes | Token holder only (via EIP-712 permit) | Confidential end-to-end |

---

## Fairness & Verifiable Randomness

- **Native Bounded On-Chain FHE RNG:** Genesis Vaults derive the hidden Core via `FHE.randEuint8(4)` mapped uniformly onto `{B2, C2, B3, C3}` (`0x0660`), and draw up to 5 traps via `FHE.randEuint8(16)` (exact power-of-2 upper bounds = zero modulo bias), stripping any Core overlap branchlessly.
- **Anti-Grief Architect Validation:** Architect Vaults validate `encCore` is 1-hot inside `0x0660` (malformed cores fall back branchlessly to uniform on-chain FHE RNG), filter non-1-hot traps, strip Core overlap, and block creator self-raiding (`CreatorCannotRaidArchitectVault`).
- **KMS-Signed Post-Game Truth Map:** Once cracked (`finalizeCrack`) or expired (`triggerExpiryAudit`), `Deadfall.sol` marks `[initialTrapMask, trapMask, coreMask]` publicly decryptable. Calling `verifyVaultAudit` enforces threshold KMS signatures via `FHE.checkSignatures` on-chain (automatically deduplicating to a 2-handle proof on 0-raid expiries) before permanently recording the plaintext board.

---

## Measured FHEVM HCU Budget (v3)

Measured via `@fhevm/hardhat-plugin-v3`'s `fhevm.computeTransactionHCU()` against Zama's protocol caps (**20,000,000 global HCU**, **5,000,000 sequential HCU depth**):

| Operation | Global HCU | % of 20M Cap | Sequential HCU Depth | % of 5M Cap |
| --- | ---: | ---: | ---: | ---: |
| `createGenesisVault` | `2,123,624` | 10.6% | `369,032` | 7.4% |
| `createArchitectVault` | `3,378,336` | 16.9% | `383,000` | 7.7% |
| `raidVault` (4-step + shield + atomic refund + ERC-7984 payout + Proximity Sonar) | `7,609,532` | **38.0%** | `1,543,032` | **30.9%** |

**Key HCU & Gas Optimizations:**
- Balanced binary `OR` / `AND` trees in `GridMath.isOrthogonallyAdjacent` and `_validatePath`, plus a balanced addition tree in `GridMath.countAdjacentBits`, deliver homomorphic Proximity Sonar at **30.9% sequential HCU depth**.
- Unrolled 4-step simulation exploits geometric invariants (Step 0 is perimeter-only and can never hit the inner Core; Steps 0–1 enter with `won == false`; Step 3 skips dead `alive`/`shieldActive` updates).
- Algebraic XOR identities (`safeStep = active ^ hitTrap`, `survived = active ^ fatalHit`, `updatedTraps ^= hitTrapBit`) reuse a single `FHE.select` per step for both persistent trap disarming and personal trap intel recording.

---

## Deployed Sepolia Contracts (v3 — Source-Verified)

All contracts are live and source-verified on **Ethereum Sepolia** (`chainId: 11155111`):

| Contract | Sepolia Address | Verified Source |
| --- | --- | --- |
| `DeadfallChip` (`dCHIP`, ERC-7984) | `0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D` | [Etherscan ↗](https://sepolia.etherscan.io/address/0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D#code) |
| `Deadfall` (Core Heist Engine v3) | `0x776e87BF6d04D71CD49eceA5F34B6F98eFf44DbF` | [Etherscan ↗](https://sepolia.etherscan.io/address/0x776e87BF6d04D71CD49eceA5F34B6F98eFf44DbF#code) · [Blockscout ↗](https://eth-sepolia.blockscout.com/address/0x776e87BF6d04D71CD49eceA5F34B6F98eFf44DbF#code) · [Sourcify ↗](https://sourcify.dev/server/repo-ui/11155111/0x776e87BF6d04D71CD49eceA5F34B6F98eFf44DbF) |

### Live Sepolia Vaults (v3 Deployment)
- **Vault #0 (`01 · CITADEL`) — Genesis RNG (KMS-Verified):** `10 dCHIP` entry / `100 dCHIP` pot — cracked on Raid #0 (`C2` Core, `B2` trap disarmed) and permanently verified on-chain via `FHE.checkSignatures` ([spawn tx ↗](https://sepolia.etherscan.io/tx/0xcc7de4c5740db94eba303b11d15e9cfca68c7131436a3c1ef4208e317c2276ad))
- **Vault #1 (`02 · MERIDIAN`) — Genesis RNG (KMS-Verified):** `25 dCHIP` entry / `250 dCHIP` pot — cracked on Raid #1 (`C3` Core, `A1` trap disarmed) with verified KMS truth map ([spawn tx ↗](https://sepolia.etherscan.io/tx/0x1f7f1d94cddf226e5b6f8b7fb3043b99d5f24890ffda5ab910e914e628f9efe5))
- **Vault #2 (`03 · BLACKBOX`) — Active Genesis RNG (Live `trapMask` handle mutations, 30-day window through Jan 8, 2027):** `50 dCHIP` entry / `500+ dCHIP` pot ([spawn tx ↗](https://sepolia.etherscan.io/tx/0x6200520aed79ba299216841f07e79caadb7985c07fac4f636bec122105c28b63) · [raid #0 ↗](https://sepolia.etherscan.io/tx/0x2f104aa151e338bf52b1109b2683e821429637d70674eea4241cd78d04cabf63) · [raid #1 ↗](https://sepolia.etherscan.io/tx/0x75fb7df2ce9310288ad67eace2fcdefecead33bef90c753e81cdd9cd747158fb))
- **Vault #3 (`04 · ARCHIVE`) — KMS-Audited Architect Showcase:** Created by deployer, raided & cracked by a distinct wallet (`0x6987...7477`), and verified via Zama KMS + `FHE.checkSignatures` ([finalizeCrack tx ↗](https://sepolia.etherscan.io/tx/0xcd748fc1060a815e0d38136fa8b54d77e1c2a5d6e4eaec61e9f9e3325a11b9f5) · [verifyVaultAudit tx ↗](https://sepolia.etherscan.io/tx/0x39c447387945ff43958e239110bf7b3e8c03f028782593c49f0f5ff65cf433f9)) — `initialTraps = 0x4243`, `remainingTraps = 0x4242` (`A1` disarmed on Raid #0), `core = 0x0400` (`C3`).
- **Vault #4 (`05 · GENESIS 05`) — Expired Genesis Vault (Ready for Permissionless Expiry Audit):** Demonstrates permissionless `triggerExpiryAudit` + deduplicated 2-handle KMS verification (`initialTrapMask == trapMask` on 0-raid expiry). Anyone can also spawn fresh 30-day **Genesis RNG** or **Custom Board** vaults at any time via **Create Vault**.

---

## Local Development & Testing

**Prerequisite:** **Node.js `>= 22.10`** (required by Hardhat v3 and native Node TypeScript runner).

### 1. Smart Contracts & FHEVM Test Suite (`/contracts`)
```bash
cd contracts
npm install
npm run compile
npm test
```

All **12 automated FHEVM test suites** pass, verifying:
1. Faucet + Operator + Genesis Spawn (zero-bias RNG, zero core/trap overlap, zero human ACL)
2. Architect Vault + Full Winning Raid (confidential jackpot transfer, post-win step halting)
3. Shield Absorption + Persistent Mutating Traps across consecutive asynchronous raiders
4. ACL Isolation (Raider B blocked from decrypting Raider A's intel; active vault masks locked)
5. Anti-Cheat Path Validation (teleports, non-perimeter entry, multi-bit masks fail branchlessly)
6. Silent-Zero `ERC7984` Transfer Protection (unpaid raiders cannot win, mutate traps, or extract intel)
7. Double-Crack Race Protection (second raid on already-cracked vault gets `won == false` and **100% atomic fee refund**)
8. Provable Fairness Audit (`finalizeCrack`, 3-handle & deduplicated 2-handle `verifyVaultAudit`, tamper revert, expiry refund)
9. Encrypted Proximity Sonar (exact orthogonal trap counts `0–4`, edge non-wrap, live post-disarm drop `2 → 1`, ACL isolation, unpaid zero-leakage guard)
10. Unfunded-Seed Honeypot Guard & Pot ACL (`seedFunded == false` publicly decryptable, victim refunded 100%, creator blocked from decrypting `potBalance`)
11. Expiry vs FinalizeCrack Race & Architect Self-Raid Guard (`CreatorCannotRaidArchitectVault`, winner credit preserved post-expiry, `VaultAlreadyFinalized` guard)
12. Malformed Architect Inputs, Shield+Core 1-Raid Win, Backtrack Revisit, Row-Wrap Cheat & Custom Error Reverts

### 2. Deploy & Seed on Sepolia
```bash
cd contracts
cp .env.example .env
# Populate SEPOLIA_RPC_URL, SEPOLIA_PRIVATE_KEY, and optional ETHERSCAN_API_KEY
npm run deploy:sepolia
npm run seed:sepolia
```

### 3. Frontend (`/web`)
```bash
cd web
npm install
cp .env.example .env.local
# Live Sepolia v3 addresses are preconfigured in .env.example
npm run check      # Logic, Sonar Deduction Lens, storage ordering, Rival AI & v3 ABI check
npm run typecheck  # Strict TypeScript check
npm run dev        # Local dev server at http://localhost:3000
```

---

## Security & Protocol Hardening (10-Lens Audit)
- **Zero `@zama-fhe/relayer-sdk`:** Built exclusively on `@zama-fhe/sdk@3.9.2`, `@zama-fhe/react-sdk@3.9.2`, `@fhevm/solidity@0.13.4`, and `@fhevm/hardhat-plugin-v3@0.13.1`.
- **Silent-Zero ERC-7984 & Seed Solvency Guards:** Both vault seeding (`seedFunded`) and raid fees (`paidEnough`) verify `FHE.eq(actualTransferred, expected)`. Unfunded decoy vaults and already-cracked vaults branchlessly **refund 100% of raid fees atomically** in the single payout transfer (zero honeypot EV, zero stranded funds).
- **Strict `allowThis`-Only Pot & Board Isolation:** `potBalance` is freshly re-wrapped via `FHE.add(actualSeed, 0)` on creation so the creator's `ERC7984` transfer ACL never leaks decrypt rights over the vault pot.
- **Race-Proof Settlement & Deduplicated KMS Audits:** `finalizeCrack` preserves winner attribution even if `triggerExpiryAudit` settles first, and `verifyVaultAudit` deduplicates identical `initialTrapMask == trapMask` handles on 0-raid expiries so KMS batch proofs never fail.
- **Resilient Sepolia UX:** Uses `useAccount().chainId` for real multi-chain wrong-network detection, verifies `receipt.status === "success"` on every write, wraps FHE decrypt/KMS flows in smart retry backoff for Sepolia coprocessor latency, and merges Blockscout's unpruned event API with fresh RPC logs so historical handle mutation chains never vanish.

---

## License

Licensed under the [BSD-3-Clause-Clear License](LICENSE) — aligned with Zama FHEVM open-source licensing.
