<p align="center">
  <img src="web/public/og-image.png" alt="DEADFALL — Confidential 4×4 Tactical Heist on Zama FHEVM" width="100%" />
</p>

# DEADFALL — Confidential 4×4 Tactical Heist

**Submission for Zama Developer Program Mainnet Season 5: Confidential Gaming**

**Live App (Ethereum Sepolia):** https://playdeadfall.vercel.app  
**Verified Contracts:** [`DeadfallChip` ↗](https://sepolia.etherscan.io/address/0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D#code) · [`Deadfall` ↗](https://sepolia.etherscan.io/address/0x267D9380f6b6c811A59c886C392aF77fD4a6EA3a#code)

> **Nobody knows the board. Raid paths stay encrypted. Triggered traps disarm silently inside encrypted state. Every raid returns private homomorphic Proximity Sonar (`0–4` nearby armed traps) and reveals only the tiles you stepped on—exclusively to your wallet.**

DEADFALL is an asynchronous, confidential 4×4 tactical heist game built on **Ethereum Sepolia** with **Zama FHEVM** (`@fhevm/solidity@0.13.4`), **OpenZeppelin Confidential Contracts** (`ERC7984`), and **Zama SDK v3** (`@zama-fhe/sdk@3.9.2` + `@zama-fhe/react-sdk@3.9.2`).

---

## Judge Quick-Start (Play & Verify in 60 Seconds)

### Option A — Live Sepolia Testnet
1. **Connect Wallet** (EIP-6963 browser wallets or Reown WalletConnect v2 QR) on **Ethereum Sepolia** (`chainId: 11155111`).
2. **Claim Free Confidential Stakes:** Click **Claim 500 Free dCHIP** (or `+ 500` in the top bar) to mint `500` encrypted `ERC-7984` `dCHIP` via `DeadfallChip.faucet()`.
3. **Plot Your Encrypted Breach Vector:** Pick `01 · CITADEL` (Genesis RNG), tap or drag **4 connected tiles** starting on any outer edge heading into the green 2×2 **Core Zone** (`B2`–`C3`), and optionally toggle **Aegis Shield** (`+50%` stake to absorb and disarm 1 Deadfall).
4. **Inspect Live Ciphertexts:** Click **X-Ray** to see live Sepolia `bytes32` handles (`initialTrapMask`, `trapMask`, `coreMask`, `potBalance`) locked to `Contract Only`.
5. **Execute & Decrypt Personal Intel:** Click **Authorize & Breach** → confirm tx → click **Decrypt Intel** directly above the board to grant an explicit EIP-712 permit and reveal *only* the tiles you reached.
6. **Verify Cryptographic Fairness:** Select **`04 · ARCHIVE`** (a pre-cracked & audited Sepolia vault) and click **KMS Proof** to inspect the on-chain `FHE.checkSignatures` proof showing `A1` disarmed during Raid #0 and the hidden Core proven at `C3`.

### Option B — Zero-Gas Sim Range (+ Asynchronous Rival Simulator)
Click **Sim Range** in the top bar to play unlimited local rounds with bit-for-bit `Deadfall.sol` parity—complete with **Proximity Sonar**, **Core Zone probability lock** (`25% → 50% → 100%`), step-by-step playback, and a **Rival Raid** simulator that lets you experience asynchronous encrypted trap mutations and ciphertext handle rotation solo in 10 seconds.

---

## Why DEADFALL Cannot Exist Without FHE

| Alternative | Why It Breaks DEADFALL |
| --- | --- |
| **Transparent EVM** | Board traps, core coordinates, player raid routes, shield usage, and pot sizes are public on Etherscan—first viewer solves every vault in 1 tx. |
| **Commit-Reveal** | Requires a trusted dealer or interactive reveals. An honest board cannot mutate silently across independent, asynchronous raiders without revealing the rest of the board. |
| **ZK Proofs Alone** | ZK proves statements about a witness someone *knows*. In **Genesis Mode**, zero humans hold the board witness; across both modes, consecutive unknown raiders mutate a shared hidden `trapMask` without knowing each other's paths. |
| **Zama FHEVM (DEADFALL)** | On-chain FHE randomness (`FHE.randEuint8()`) spawns zero-human boards; branchless `euint16` bitmask math mutates `trapMask` across asynchronous raids; `FHE.allow` grants selective personal intel only for reached tiles; `FHE.makePubliclyDecryptable` + `FHE.checkSignatures` proves fairness post-crack/expiry. |

---

## Architecture

```
                         ┌──────────────────────────────────────────┐
                         │    Next.js 16 + @zama-fhe/react-sdk v3   │
                         │  Breach Ops · Architect Studio · X-Ray   │
                         │      Sim Range · EIP-6963 Wallet HUD     │
                         └────────────────────┬─────────────────────┘
                                              │ TFHE WASM Encrypt / EIP-712 Permit
                                              ▼
┌──────────────────────┐    confidential    ┌─────────────────────────────────────────┐
│    DeadfallChip      │◄───TransferFrom────┤               Deadfall.sol              │
│   (ERC-7984 dCHIP)   │───confidential────►│  • Genesis Vaults (zero-bias FHE RNG)   │
│  6 decimals · faucet │     Transfer       │  • Architect Vaults (encrypted builder) │
└──────────────────────┘                    │  • Branchless 4-step raid engine        │
                                            │  • Persistent mutating trapMask         │
                                            │  • Selective per-raider FHE.allow intel │
                                            │  • KMS FHE.checkSignatures fairness     │
                                            └────────────────────┬────────────────────┘
                                                                 │ uses
                                                                 ▼
                                            ┌─────────────────────────────────────────┐
                                            │              GridMath.sol               │
                                            │  Pure branchless euint16 bitmask math   │
                                            │  0xF99F perimeter · 0x0660 inner core   │
                                            └─────────────────────────────────────────┘
```

### Core Smart Contracts
- [GridMath.sol](contracts/contracts/GridMath.sol): Branchless 4×4 `euint16` bitmask helpers (`isOneHot`, `isPerimeter`, `isInner`, `isOrthogonallyAdjacent`, `bitMaskFromIndex4`, `innerCoreFromIndex2`).
- [DeadfallChip.sol](contracts/contracts/DeadfallChip.sol): OpenZeppelin `ERC7984` confidential game token (`dCHIP`, 6 decimals) with a 1-click Sepolia `faucet()` (`500 dCHIP`).
- [Deadfall.sol](contracts/contracts/Deadfall.sol): Core heist engine supporting Mode A (Genesis zero-human RNG vaults), Mode B (Architect player-built encrypted vaults), single-transaction 4-step branchless raids with Aegis Shield absorption, ERC-7984 silent-zero payment verification, double-crack race protection, and two-step KMS signature-verified fairness audits (`finalizeCrack`, `triggerExpiryAudit`, `verifyVaultAudit`).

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

- **Zero-Bias On-Chain RNG:** Genesis Vaults derive the hidden Core using `FHE.and(FHE.randEuint8(), 3)` mapped onto the 4 inner tiles `{B2, C2, B3, C3}` (`0x0660`), and draw up to 5 traps using `FHE.and(FHE.randEuint8(), 15)` (exact power-of-2 bitmasks = zero modulo bias), stripping any Core overlap branchlessly.
- **Anti-Grief Architect Validation:** Architect Vaults validate `encCore` is 1-hot and inside `0x0660`; malformed cores branchlessly fall back to uniform on-chain FHE RNG so an Architect can never deploy an unsolvable board.
- **KMS-Signed Post-Game Truth Map:** Once cracked (`finalizeCrack`) or expired (`triggerExpiryAudit`), `Deadfall.sol` calls `FHE.makePubliclyDecryptable` on `[initialTrapMask, trapMask, coreMask]`. Anyone can fetch threshold KMS signatures off-chain and call `verifyVaultAudit`, which enforces `FHE.checkSignatures` on-chain before permanently recording the plaintext board (tampered cleartexts revert).

---

## Measured FHEVM HCU Budget

Measured directly via `@fhevm/hardhat-plugin-v3`'s `fhevm.computeTransactionHCU()` against Zama's protocol caps (**20,000,000 global HCU**, **5,000,000 sequential HCU depth**):

| Operation | Global HCU | % of 20M Cap | Sequential HCU Depth | % of 5M Cap |
| --- | ---: | ---: | ---: | ---: |
| `createGenesisVault` | `2,182,624` | 10.9% | `369,032` | 7.4% |
| `createArchitectVault` | `3,127,336` | 15.6% | `383,000` | 7.7% |
| `raidVault` (full 4-step + shield + ERC-7984 payout + Proximity Sonar) | `7,637,566` | **38.2%** | `1,568,032` | **31.4%** |

**Key HCU & Gas Optimizations:**
- Balanced binary `OR` / `AND` trees in `GridMath.isOrthogonallyAdjacent` and `_validatePath` minimize sequential HCU depth.
- Unrolled 4-step simulation exploits geometric invariants (Step 0 is perimeter-only and can never hit the inner Core; Steps 0–1 enter with `won == false`; Step 3 skips dead `alive`/`shieldActive` updates).
- Algebraic XOR identities (`safeStep = active ^ hitTrap`, `survived = active ^ fatalHit`, `updatedTraps ^= hitTrapBit`) reuse a single `FHE.select` per step for both persistent trap disarming and personal trap intel recording.

---

## Deployed Sepolia Contracts (Source-Verified)

All contracts are live and source-verified on **Ethereum Sepolia** (`chainId: 11155111`):

| Contract | Sepolia Address | Etherscan (Verified Source) |
| --- | --- | --- |
| `DeadfallChip` (`dCHIP`, ERC-7984) | `0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D` | [View Verified Code ↗](https://sepolia.etherscan.io/address/0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D#code) |
| `Deadfall` (Core Heist Engine) | `0x267D9380f6b6c811A59c886C392aF77fD4a6EA3a` | [View Verified Code ↗](https://sepolia.etherscan.io/address/0x267D9380f6b6c811A59c886C392aF77fD4a6EA3a#code) |

### Live Seeded Sepolia Vaults (Ready to Play & Audit)
- **Vault #0 (`01 · CITADEL`) — Genesis RNG:** `10 dCHIP` entry / `100 dCHIP` seed pot ([tx ↗](https://sepolia.etherscan.io/tx/0xd9a245caeca1c5fa9c4daa5ef213d55fc284e759889e17f421dd2a09029045f5))
- **Vault #1 (`02 · MERIDIAN`) — Genesis RNG:** `25 dCHIP` entry / `250 dCHIP` seed pot ([tx ↗](https://sepolia.etherscan.io/tx/0x4efa4284d9c708e0cce1c43736092997311e3657b05707ea450d9659ff4c51c9))
- **Vault #2 (`03 · BLACKBOX`) — Genesis RNG (Active with 2 live encrypted raids):** `50 dCHIP` entry / `500+ dCHIP` pot ([tx ↗](https://sepolia.etherscan.io/tx/0xa2e7985cc51cd9036aa14aac1130d1acb026ef63467ab0f28c6f21995d1eff61))
- **Vault #3 (`04 · ARCHIVE`) — Audited Showcase Vault:** Pre-cracked & cryptographically verified on Sepolia via Zama KMS + `FHE.checkSignatures` (`status = AUDITED`, `initialTraps = 0x4243`, `remainingTraps = 0x4242` proving tile `A1` disarmed during Raid #0, `core = 0x0400` at tile `C3`).

---

## Local Development & Testing

### 1. Smart Contracts & FHEVM Test Suite (`/contracts`)
```bash
cd contracts
npm install
npm run compile
npm test
```

All 9 automated FHEVM test suites pass, verifying:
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
# Default Sepolia addresses are preconfigured in .env.example
npm run dev
```

---

## Security & Protocol Checklist
- **Zero `@zama-fhe/relayer-sdk`:** Built exclusively on `@zama-fhe/sdk@3.9.2`, `@zama-fhe/react-sdk@3.9.2`, `@fhevm/solidity@0.13.4`, and `@fhevm/hardhat-plugin-v3@0.13.1`.
- **Silent-Zero ERC-7984 Guard:** Every `confidentialTransferFrom` captures `actualTransferred` and gates raid execution on `FHE.eq(actualTransferred, expectedFee)`; the frontend also detects uninitialized `0` balance handles and prompts 1-click faucet minting before any raid tx.
- **Explicit Permit Gating:** Frontend never triggers unsolicited wallet EIP-712 prompts on mount (`useHasPermit` + explicit user click via `useGrantPermit`).
- **Checks-Effects-Interactions + `ReentrancyGuard`:** Vault state and raid records commit before external `confidentialTransfer` calls.
