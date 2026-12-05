# DEADFALL — Confidential 4×4 Heist Protocol

**Submission for Zama Developer Program Mainnet Season 5: Confidential Gaming**

> **Nobody knows the board. Raid paths stay encrypted. Triggered traps disarm silently inside encrypted state. Dying decrypts only the tiles you stepped on—exclusively to your wallet.**

DEADFALL is an asynchronous, confidential 4×4 tactical heist game built on **Zama FHEVM** (`@fhevm/solidity@0.13.4`), **OpenZeppelin Confidential Contracts** (`ERC7984`), and **Zama SDK v3** (`@zama-fhe/sdk@3.9.2` + `@zama-fhe/react-sdk@3.9.2`).

---

## Why DEADFALL Cannot Exist Without FHE

| Alternative | Why It Breaks DEADFALL |
| --- | --- |
| **Transparent EVM** | Board traps, core location, player routes, shield usage, and pot sizes are public on Etherscan—first viewer solves in 1 tx. |
| **Commit-Reveal** | Requires a trusted dealer or interactive reveals. An honest board cannot mutate silently across independent, asynchronous raiders without revealing the full layout. |
| **ZK Proofs Alone** | ZK proves statements about a witness someone *knows*. In **Genesis Mode**, zero humans hold the board witness; across both modes, consecutive unknown raiders mutate a shared hidden `trapMask` without knowing each other's moves. |
| **Zama FHEVM (DEADFALL)** | On-chain FHE randomness (`FHE.randEuint8()`) generates a zero-human board; branchless `euint16` bitmask simulation mutates `trapMask` across asynchronous raids; `FHE.allow` grants selective personal intel only for reached tiles; `FHE.makePubliclyDecryptable` + `FHE.checkSignatures` proves fairness post-crack/expiry. |

---

## Architecture

```
                         ┌──────────────────────────────────────────┐
                         │    Next.js 16 + @zama-fhe/react-sdk v3   │
                         │  Breach Board · Architect Studio · X-Ray │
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

### Core Contracts
- [GridMath.sol](contracts/contracts/GridMath.sol): Branchless 4×4 `euint16` bitmask helpers (`isOneHot`, `isPerimeter`, `isInner`, `isOrthogonallyAdjacent`, `bitMaskFromIndex4`, `innerCoreFromIndex2`).
- [DeadfallChip.sol](contracts/contracts/DeadfallChip.sol): OpenZeppelin `ERC7984` confidential game token (`dCHIP`, 6 decimals) with a 1-click Sepolia `faucet()` (`500 dCHIP`).
- [Deadfall.sol](contracts/contracts/Deadfall.sol): Core heist engine supporting Mode A (Genesis zero-human RNG vaults), Mode B (Architect player-built encrypted vaults), single-transaction 4-step branchless raids with Aegis Shield absorption, ERC-7984 silent-zero payment verification, double-crack race protection, and two-step KMS signature-verified fairness audits (`finalizeCrack`, `triggerExpiryAudit`, `verifyVaultAudit`).

---

## Confidentiality Matrix

| State / Input | Type | Encrypted? | Who Can Decrypt (Active Vault) | Post-Crack / Expiry Audit |
| --- | --- | --- | --- | --- |
| `vault.initialTrapMask` | `euint16` | Yes | **Zero humans** (`allowThis` only) | `makePubliclyDecryptable` -> `FHE.checkSignatures` |
| `vault.trapMask` (mutating) | `euint16` | Yes | **Zero humans** (`allowThis` only) | `makePubliclyDecryptable` -> `FHE.checkSignatures` |
| `vault.coreMask` | `euint16` | Yes | **Zero humans** (`allowThis` only) | `makePubliclyDecryptable` -> `FHE.checkSignatures` |
| `vault.potBalance` | `euint64` | Yes | **Zero humans** (`allowThis` only) | Remains confidential (`ERC7984` payout) |
| `raid.steps[0..3]` | `externalEuint16[4]` | Yes | Never stored; evaluated ephemerally | Never revealed |
| `raid.useShield` | `externalEbool` | Yes | Never stored; fee computed via `FHE.select` | Never revealed |
| `raid.intelTraps` / `intelSafe` | `euint16` | Yes | **Raider wallet ONLY** (`FHE.allow`) | Remains private to raider |
| `raid.survivedSteps` / `pathValid` | `euint8` / `ebool` | Yes | **Raider wallet ONLY** (`FHE.allow`) | Remains private to raider |
| `raid.won` | `ebool` | Yes | Raider + publicly decryptable (single bit) | Verified via `FHE.checkSignatures` in `finalizeCrack` |
| `dCHIP` balances & payouts | `euint64` | Yes | Token holder only (via EIP-712 permit) | Confidential end-to-end |

---

## Measured FHEVM HCU Budget

Measured directly via `@fhevm/hardhat-plugin-v3`'s `fhevm.computeTransactionHCU()` against Zama's protocol limits (**20,000,000 global HCU**, **5,000,000 sequential HCU depth**):

| Operation | Global HCU | % of 20M Cap | Sequential HCU Depth | % of 5M Cap |
| --- | ---: | ---: | ---: | ---: |
| `createGenesisVault` | `2,182,624` | 10.9% | `369,032` | 7.4% |
| `createArchitectVault` | `3,127,336` | 15.6% | `383,000` | 7.7% |
| `raidVault` (full 4-step + shield + ERC-7984 transfer + payout) | `6,643,438` | **33.2%** | `1,568,032` | **31.4%** |

**Key HCU & Gas Optimizations:**
- Balanced binary `OR` / `AND` trees in `GridMath.isOrthogonallyAdjacent` and `_validatePath` minimize sequential HCU depth.
- Unrolled 4-step simulation exploits geometric invariants (Step 0 is perimeter-only and can never hit the inner Core; Steps 0–1 enter with `won == false`; Step 3 skips dead `alive`/`shieldActive` updates).
- Algebraic XOR identities (`safeStep = active ^ hitTrap`, `survived = active ^ fatalHit`, `updatedTraps ^= hitTrapBit`) reuse a single `FHE.select` per step for both persistent trap disarming and personal trap intel recording.

---

## Deployed Sepolia Contracts (Verified)

All contracts are live and source-verified on **Ethereum Sepolia** (`chainId: 11155111`):

| Contract | Sepolia Address | Etherscan (Verified Source) |
| --- | --- | --- |
| `DeadfallChip` (`dCHIP`, ERC-7984) | `0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D` | [View Verified Code ↗](https://sepolia.etherscan.io/address/0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D#code) |
| `Deadfall` (Core Heist Engine) | `0x3Cb0AAf9B09FD0bC3506b271deE536F21f794749` | [View Verified Code ↗](https://sepolia.etherscan.io/address/0x3Cb0AAf9B09FD0bC3506b271deE536F21f794749#code) |

### Live Seeded Sepolia Vaults (Ready to Play & Audit)
- **Vault #0 — Genesis (Rookie):** `10 dCHIP` entry / `100 dCHIP` seed pot · Zero-human on-chain FHE RNG ([tx ↗](https://sepolia.etherscan.io/tx/0xb01c6e323c733c650261ed084d715e2007d88e1c58b91605a2551201e0b3239d))
- **Vault #1 — Genesis (Shadow):** `25 dCHIP` entry / `250 dCHIP` seed pot · Zero-human on-chain FHE RNG ([tx ↗](https://sepolia.etherscan.io/tx/0x5750993cf5f5ba71c29897a5159e240867da067509c81f6f0cef354f479a20fb))
- **Vault #2 — Genesis (Black-Site):** `50 dCHIP` entry / `500 dCHIP` seed pot · Zero-human on-chain FHE RNG ([tx ↗](https://sepolia.etherscan.io/tx/0xb7e62bfd516aa770452b4c0305c156fb1aaccdbe51cb0384313121437a20b46a))
- **Vault #3 — Audited Showcase Vault:** Pre-cracked & cryptographically verified via Zama KMS + `FHE.checkSignatures` (`status = AUDITED`, `initialTraps = 0x4243`, `remainingTraps = 0x4242` proving tile `A1` trap disarmed during Raid #0, `core = 0x0400` at tile `C3`).

---

## Local Development & Verification

### 1. Smart Contracts & FHEVM Test Suite (`/contracts`)
```bash
cd contracts
npm install
npm run compile
npm test
```

All 8 automated FHEVM test suites verify:
1. Faucet + Operator + Genesis Spawn (zero-bias RNG, zero core/trap overlap, zero human ACL)
2. Architect Vault + Full Winning Raid (confidential jackpot transfer, post-win step halting)
3. Shield Absorption + Persistent Mutating Traps across consecutive asynchronous raiders
4. ACL Isolation (Raider B blocked from decrypting Raider A's intel; active vault masks locked)
5. Anti-Cheat Path Validation (teleports, non-perimeter entry, multi-bit masks fail branchlessly)
6. Silent-Zero `ERC7984` Transfer Protection (unpaid raiders cannot win, mutate traps, or extract intel)
7. Double-Crack Race Protection (second winning raid on already-cracked vault receives `0` payout)
8. Provable Fairness Audit (`finalizeCrack`, `verifyVaultAudit`, tampered cleartext revert, expiry refund)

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
# Populate NEXT_PUBLIC_CHIP_ADDRESS and NEXT_PUBLIC_DEADFALL_ADDRESS
npm run dev
```

---

## Security & Cryptographic Checklist
- **Zero `@zama-fhe/relayer-sdk`:** Built exclusively on `@zama-fhe/sdk@3.9.2`, `@zama-fhe/react-sdk@3.9.2`, `@fhevm/solidity@0.13.4`, and `@fhevm/hardhat-plugin-v3@0.13.1`.
- **Silent-Zero ERC-7984 Guard:** Every `confidentialTransferFrom` captures `actualTransferred` and gates raid execution on `FHE.eq(actualTransferred, expectedFee)`.
- **Explicit Permit Gating:** Frontend never triggers unsolicited wallet EIP-712 prompts on mount (`useHasPermit` + explicit user click via `useGrantPermit`).
- **Checks-Effects-Interactions + `ReentrancyGuard`:** Vault state and raid records commit before external `confidentialTransfer` calls.
