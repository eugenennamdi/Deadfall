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
  <a href="https://sepolia.etherscan.io/address/0x267D9380f6b6c811A59c886C392aF77fD4a6EA3a#code">
    <img src="https://img.shields.io/badge/Sepolia-Verified_Contracts-22B573?style=for-the-badge&logo=ethereum&logoColor=white" alt="Verified on Sepolia" />
  </a>
  <img src="https://img.shields.io/badge/Zama_FHEVM-0.13.4-121721?style=for-the-badge" alt="Zama FHEVM 0.13.4" />
  <img src="https://img.shields.io/badge/ERC--7984-dCHIP-121721?style=for-the-badge" alt="ERC-7984 Confidential Token" />
  <img src="https://img.shields.io/badge/FHEVM_Tests-9%2F9_Passing-22B573?style=for-the-badge" alt="9/9 FHEVM Tests Passing" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-BSD--3--Clause--Clear-121721?style=for-the-badge" alt="BSD-3-Clause-Clear License" />
  </a>
</p>

> **Nobody knows the board. Raid paths stay encrypted. Triggered traps disarm silently inside encrypted state. Every raid computes private homomorphic Proximity Sonar (`0–4` adjacent armed traps) and reveals only the tiles you stepped on—exclusively to your wallet.**

DEADFALL is an asynchronous, confidential 4×4 tactical heist game built on **Ethereum Sepolia** using **Zama FHEVM** (`@fhevm/solidity@0.13.4`), **OpenZeppelin Confidential Contracts** (`ERC7984`), and **Zama SDK v3** (`@zama-fhe/sdk@3.9.2` + `@zama-fhe/react-sdk@3.9.2`).

---

## Live Preview

<table>
  <tr>
    <td width="50%">
      <img src="docs/gameplay-sonar.png" alt="DEADFALL Tactical Gameplay — Proximity Sonar, Core Zone 50% Lock, Aegis Shield, and Rival Raid" />
      <p align="center"><sub><b>Tactical Heist Cockpit</b> — Encrypted 4-step path, Aegis Shield, Minesweeper-style Proximity Sonar (<code>0–4</code>), live Core Zone odds lock (<code>50%</code>), and Rival Raid mutation log.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/xray-mutation.png" alt="DEADFALL Ciphertext X-Ray — Live Sepolia bytes32 handles and On-Chain trapMask Handle Mutation Chain" />
      <p align="center"><sub><b>Ciphertext X-Ray (Live Sepolia)</b> — Contract-only <code>bytes32</code> handles and real chronological <code>trapMask</code> handle mutations verified directly from Sepolia event logs.</sub></p>
    </td>
  </tr>
</table>

---

## Judge Quick-Start (Play & Verify in 60 Seconds)

### Option A — Live Ethereum Sepolia Testnet
1. **Open [playdeadfall.vercel.app](https://playdeadfall.vercel.app)** and click **Connect Wallet** (EIP-6963 browser wallets or Reown WalletConnect v2 QR) on **Ethereum Sepolia** (`chainId: 11155111`).
2. **Claim Free Confidential Stakes:** Click **Claim 500 Free dCHIP** (or `+ 500` in the top bar) to mint `500` encrypted `ERC-7984` `dCHIP` via `DeadfallChip.faucet()`.
3. **Plot Your Encrypted Route:** Select `01 · CITADEL` (Genesis RNG), tap, drag, or use `WASD`/Arrow keys to plot **4 connected tiles** starting on any outer edge plate heading into the green 2×2 **Core Zone** (`B2`–`C3`), and optionally toggle **Aegis Shield** (`+50%` stake to absorb and disarm 1 Deadfall).
4. **Execute & Decrypt Personal Intel:** Click **Authorize & Breach** → confirm tx → click **Decrypt Intel** directly above the board to sign an explicit EIP-712 permit and reveal *only* the tiles you reached plus your private **Proximity Sonar** badge (`0–4` nearby armed traps).
5. **Inspect Live Handle Mutations:** Select **`03 · BLACKBOX`** and click **X-Ray** to see live Sepolia `bytes32` handles (`Locked · Contract Only`) and the real chronological **`trapMask` Handle Mutation Chain** across consecutive encrypted raids.
6. **Verify Cryptographic Fairness:** Select **`04 · ARCHIVE`** (a pre-cracked & audited Sepolia vault) and click **Inspect KMS Fairness Proof** to view the on-chain `FHE.checkSignatures` proof verifying that `A1` disarmed during Raid #0 and the hidden Core sat at `C3` all along.

### Option B — Instant Zero-Gas Sim Range (+ Rival Raider)
Click **Sim Range** in the top bar to play unlimited local rounds with bit-for-bit `Deadfall.sol` parity—complete with **Proximity Sonar**, live **Core Zone odds lock** (`25% → 33% → 50% → 100%`), step-by-step playback, and a **Rival Raid** simulator that lets a solo evaluator experience asynchronous encrypted trap mutations and ciphertext handle rotations in 10 seconds.

---

## Why DEADFALL Cannot Exist Without FHE

| Approach | Why It Breaks DEADFALL |
| --- | --- |
| **Transparent EVM** | Board traps, core location, player routes, shield usage, and pot sizes are public on Etherscan—first viewer solves every vault in 1 tx. |
| **Commit-Reveal** | Requires an online dealer who knows the board. Cannot silently mutate traps across asynchronous strangers or compute private per-raider proximity sonar without leaking the board. |
| **ZK Proofs Alone** | ZK proves statements about a witness a prover *knows*. In **Genesis Mode**, zero humans know the board; across both modes, independent raiders mutate a shared encrypted `trapMask` without knowing each other's paths. |
| **Zama FHEVM (DEADFALL)** | On-chain `FHE.randEuint8()` spawns zero-human boards; branchless `euint16` math mutates `trapMask` and computes private `euint8` Proximity Sonar (`0–4`); `FHE.allow` isolates per-raider intel; `FHE.makePubliclyDecryptable` + `FHE.checkSignatures` proves post-game fairness on-chain. |

---

## Architecture

```
                         ┌──────────────────────────────────────────────┐
                         │      Next.js 16 + @zama-fhe/react-sdk v3     │
                         │   Breach · Create Vault · Ciphertext X-Ray   │
                         │   Proximity Sonar · Sim Rival · Wallet HUD   │
                         └──────────────────────┬───────────────────────┘
                                                │ TFHE WASM Encrypt / EIP-712 Permit
                                                ▼
┌──────────────────────┐    confidential    ┌───────────────────────────────────────────┐
│    DeadfallChip      │◄───TransferFrom────┤                Deadfall.sol               │
│   (ERC-7984 dCHIP)   │───confidential────►│  • Genesis Vaults (zero-bias FHE RNG)     │
│  6 decimals · faucet │     Transfer       │  • Architect Vaults (encrypted builder)   │
└──────────────────────┘                    │  • Branchless 4-step raid + Aegis Shield  │
                                            │  • Persistent mutating encrypted trapMask │
                                            │  • Homomorphic Proximity Sonar (0–4)      │
                                            │  • Selective per-raider FHE.allow intel   │
                                            │  • KMS FHE.checkSignatures fairness audit │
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
- [`Deadfall.sol`](contracts/contracts/Deadfall.sol): Core heist engine supporting Mode A (Genesis zero-human RNG vaults), Mode B (Architect player-built encrypted vaults), single-transaction 4-step branchless raids with Aegis Shield absorption, homomorphic Proximity Sonar (`sonarTile`, `sonarTraps`), ERC-7984 silent-zero payment guards, double-crack race protection, and two-step KMS signature-verified audits (`finalizeCrack`, `triggerExpiryAudit`, `verifyVaultAudit`).

### Repository Layout
```
├── contracts/
│   ├── contracts/         # GridMath.sol, DeadfallChip.sol, Deadfall.sol
│   ├── deploy/            # 01_deploy_deadfall.ts (Sepolia deployment)
│   ├── deployments/       # sepolia.json (live verified contract manifest)
│   ├── tasks/             # seedVaults.ts (Genesis + KMS-audited Archive seeding)
│   └── test/              # Deadfall.test.ts (9 automated FHEVM test suites + HCU check)
├── web/
│   ├── public/            # Brand vectors, PWA icons, OG & Twitter cards
│   └── src/
│       ├── app/           # Next.js 16 App Router, Wagmi + Zama v3 providers, SEO metadata
│       ├── components/    # BreachBoard, VaultLobby, ArchitectStudio, CiphertextXRayDrawer, FairnessAuditModal, TopBar, WalletControl
│       ├── hooks/         # useDeadfallData (vaults, handles, activity mutation chain, faucet, operator)
│       └── lib/           # contracts.ts (typed parseAbi), grid.ts, simEngine.ts, storage.ts, sfx.ts, check.ts
├── docs/                  # Live gameplay & X-Ray screenshots
└── LICENSE                # BSD-3-Clause-Clear
```

---

## Confidentiality Matrix

| State / Input | Type | Encrypted? | Who Can Decrypt (Active Vault) | Post-Crack / Expiry Audit |
| --- | --- | --- | --- | --- |
| `vault.initialTrapMask` | `euint16` | Yes | **Zero humans** (`allowThis` only) | `makePubliclyDecryptable` → `FHE.checkSignatures` |
| `vault.trapMask` (mutating) | `euint16` | Yes | **Zero humans** (`allowThis` only) | `makePubliclyDecryptable` → `FHE.checkSignatures` |
| `vault.coreMask` | `euint16` | Yes | **Zero humans** (`allowThis` only) | `makePubliclyDecryptable` → `FHE.checkSignatures` |
| `vault.potBalance` | `euint64` | Yes | **Zero humans** (`allowThis` only) | Remains confidential (`ERC7984` payout) |
| `raid.steps[0..3]` | `externalEuint16[4]` | Yes | Never stored; evaluated ephemerally | Never revealed |
| `raid.useShield` | `externalEbool` | Yes | Never stored; fee computed via `FHE.select` | Never revealed |
| `raid.intelTraps` / `intelSafe` | `euint16` | Yes | **Raider wallet ONLY** (`FHE.allow`) | Remains private to raider |
| `raid.sonarTile` / `sonarTraps` | `euint16` / `euint8` | Yes | **Raider wallet ONLY** (`FHE.allow`) | Homomorphic `0–4` neighbor trap count at final tile |
| `raid.survivedSteps` / `pathValid` | `euint8` / `ebool` | Yes | **Raider wallet ONLY** (`FHE.allow`) | Remains private to raider |
| `raid.won` | `ebool` | Yes | Raider + publicly decryptable (single bit) | Verified via `FHE.checkSignatures` in `finalizeCrack` |
| `dCHIP` balances & payouts | `euint64` | Yes | Token holder only (via EIP-712 permit) | Confidential end-to-end |

---

## Fairness & Verifiable Randomness

- **Zero-Bias On-Chain RNG:** Genesis Vaults derive the hidden Core using `FHE.and(FHE.randEuint8(), 3)` mapped onto `{B2, C2, B3, C3}` (`0x0660`), and draw up to 5 traps using `FHE.and(FHE.randEuint8(), 15)` (exact power-of-2 bitmasks = zero modulo bias), stripping any Core overlap branchlessly.
- **Anti-Grief Architect Validation:** Architect Vaults validate `encCore` is 1-hot inside `0x0660`; malformed cores branchlessly fall back to uniform on-chain FHE RNG so an Architect can never create an unsolvable board.
- **KMS-Signed Post-Game Truth Map:** Once cracked (`finalizeCrack`) or expired (`triggerExpiryAudit`), `Deadfall.sol` marks `[initialTrapMask, trapMask, coreMask]` publicly decryptable. Calling `verifyVaultAudit` enforces threshold KMS signatures via `FHE.checkSignatures` on-chain before permanently recording the plaintext board (any tampered cleartext reverts).

---

## Measured FHEVM HCU Budget

Measured via `@fhevm/hardhat-plugin-v3`'s `fhevm.computeTransactionHCU()` against Zama's protocol caps (**20,000,000 global HCU**, **5,000,000 sequential HCU depth**):

| Operation | Global HCU | % of 20M Cap | Sequential HCU Depth | % of 5M Cap |
| --- | ---: | ---: | ---: | ---: |
| `createGenesisVault` | `2,182,624` | 10.9% | `369,032` | 7.4% |
| `createArchitectVault` | `3,127,336` | 15.6% | `383,000` | 7.7% |
| `raidVault` (4-step + shield + ERC-7984 payout + Proximity Sonar) | `7,637,566` | **38.2%** | `1,568,032` | **31.4%** |

**Key HCU & Gas Optimizations:**
- Balanced binary `OR` / `AND` trees in `GridMath.isOrthogonallyAdjacent` and `_validatePath`, plus a balanced addition tree in `GridMath.countAdjacentBits`, add homomorphic Proximity Sonar with **zero increase in sequential HCU depth** (`1.57M / 5M`).
- Unrolled 4-step simulation exploits geometric invariants (Step 0 is perimeter-only and can never hit the inner Core; Steps 0–1 enter with `won == false`; Step 3 skips dead `alive`/`shieldActive` updates).
- Algebraic XOR identities (`safeStep = active ^ hitTrap`, `survived = active ^ fatalHit`, `updatedTraps ^= hitTrapBit`) reuse a single `FHE.select` per step for both persistent trap disarming and personal trap intel recording.

---

## Deployed Sepolia Contracts (Source-Verified)

All contracts are live and source-verified on **Ethereum Sepolia** (`chainId: 11155111`):

| Contract | Sepolia Address | Verified Source |
| --- | --- | --- |
| `DeadfallChip` (`dCHIP`, ERC-7984) | `0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D` | [Etherscan ↗](https://sepolia.etherscan.io/address/0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D#code) |
| `Deadfall` (Core Heist Engine v2) | `0x267D9380f6b6c811A59c886C392aF77fD4a6EA3a` | [Etherscan ↗](https://sepolia.etherscan.io/address/0x267D9380f6b6c811A59c886C392aF77fD4a6EA3a#code) · [Blockscout ↗](https://eth-sepolia.blockscout.com/address/0x267D9380f6b6c811A59c886C392aF77fD4a6EA3a#code) · [Sourcify ↗](https://sourcify.dev/server/repo-ui/11155111/0x267D9380f6b6c811A59c886C392aF77fD4a6EA3a) |

### Live Seeded Sepolia Vaults (Ready to Play & Audit)
- **Vault #0 (`01 · CITADEL`) — Genesis RNG:** `10 dCHIP` entry / `100+ dCHIP` pot ([spawn tx ↗](https://sepolia.etherscan.io/tx/0xd9a245caeca1c5fa9c4daa5ef213d55fc284e759889e17f421dd2a09029045f5))
- **Vault #1 (`02 · MERIDIAN`) — Genesis RNG:** `25 dCHIP` entry / `250 dCHIP` pot ([spawn tx ↗](https://sepolia.etherscan.io/tx/0x4efa4284d9c708e0cce1c43736092997311e3657b05707ea450d9659ff4c51c9))
- **Vault #2 (`03 · BLACKBOX`) — Genesis RNG (Active with live `trapMask` handle mutations):** `50 dCHIP` entry / `500+ dCHIP` pot ([spawn tx ↗](https://sepolia.etherscan.io/tx/0xa2e7985cc51cd9036aa14aac1130d1acb026ef63467ab0f28c6f21995d1eff61) · [raid #0 ↗](https://sepolia.etherscan.io/tx/0x95a8ef445ddfe645f094e10d946e2b14c447a946b47a387989606b12c87abfa3) · [raid #1 ↗](https://sepolia.etherscan.io/tx/0x58572214f3387648be89d0a1b3a9f1c33ad4c9d3c8e7b0d35cf9cd5afb1a831b))
- **Vault #3 (`04 · ARCHIVE`) — KMS-Audited Showcase Vault:** Pre-cracked & cryptographically verified on Sepolia via Zama KMS + `FHE.checkSignatures` ([KMS audit tx ↗](https://sepolia.etherscan.io/tx/0x2e750c349f98aaab98fe70a56f9485c6064145afc04a6546c1bb3f9ae1fc8ac2)) — `initialTraps = 0x4243`, `remainingTraps = 0x4242` (proving tile `A1` disarmed during Raid #0), `core = 0x0400` (`C3`).

---

## Local Development & Testing

### 1. Smart Contracts & FHEVM Test Suite (`/contracts`)
```bash
cd contracts
npm install
npm run compile
npm test
```

All **9 automated FHEVM test suites** pass, verifying:
1. Faucet + Operator + Genesis Spawn (zero-bias RNG, zero core/trap overlap, zero human ACL)
2. Architect Vault + Full Winning Raid (confidential jackpot transfer, post-win step halting)
3. Shield Absorption + Persistent Mutating Traps across consecutive asynchronous raiders
4. ACL Isolation (Raider B blocked from decrypting Raider A's intel; active vault masks locked)
5. Anti-Cheat Path Validation (teleports, non-perimeter entry, multi-bit masks fail branchlessly)
6. Silent-Zero `ERC7984` Transfer Protection (unpaid raiders cannot win, mutate traps, or extract intel)
7. Double-Crack Race Protection (second winning raid on already-cracked vault receives `0` payout)
8. Provable Fairness Audit (`finalizeCrack`, `verifyVaultAudit`, tampered cleartext revert, expiry refund)
9. Encrypted Proximity Sonar (exact orthogonal trap counts `0–4`, edge non-wrap, live post-disarm drop `2 → 1`, ACL isolation, unpaid zero-leakage guard)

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
# Live Sepolia v2 addresses are preconfigured in .env.example
npm run check      # Logic, Proximity Sonar, Rival AI & ABI selector self-check
npm run typecheck  # Strict TypeScript check
npm run dev        # Local dev server at http://localhost:3000
```

---

## Security & Protocol Checklist
- **Zero `@zama-fhe/relayer-sdk`:** Built exclusively on `@zama-fhe/sdk@3.9.2`, `@zama-fhe/react-sdk@3.9.2`, `@fhevm/solidity@0.13.4`, and `@fhevm/hardhat-plugin-v3@0.13.1`.
- **Silent-Zero ERC-7984 Guard:** Every `confidentialTransferFrom` captures `actualTransferred` and gates raid execution on `FHE.eq(actualTransferred, expectedFee)`; the frontend also detects uninitialized `0` balance handles and prompts 1-click faucet minting before any raid tx.
- **Explicit Permit Gating:** Frontend never triggers unsolicited wallet EIP-712 prompts on mount (`useHasPermit` + explicit user click via `useGrantPermit`).
- **Checks-Effects-Interactions + `ReentrancyGuard`:** Vault state and raid records commit before external `confidentialTransfer` calls.

---

## License

Licensed under the [BSD-3-Clause-Clear License](LICENSE) — aligned with Zama FHEVM open-source licensing.
