// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {
    FHE,
    ebool,
    euint8,
    euint16,
    euint64,
    externalEbool,
    externalEuint16
} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {GridMath} from "./GridMath.sol";

/// @title Deadfall
/// @notice Asynchronous confidential 4x4 heist game on Zama FHEVM.
///         Encrypted boards (Genesis zero-knowledge RNG or Architect custom), encrypted
///         4-step raid paths + Aegis Shield, persistent mutating encrypted traps, homomorphic
///         Proximity Sonar (0-4 adjacent traps), selective per-raider ACL intel, confidential
///         ERC-7984 stakes with solvency & late-raider refund guards, and KMS-verified audits.
contract Deadfall is ZamaEthereumConfig, ReentrancyGuard {
    enum VaultMode {
        GENESIS,
        ARCHITECT
    }

    enum VaultStatus {
        ACTIVE,
        CRACKED_PENDING_AUDIT,
        EXPIRED_PENDING_AUDIT,
        AUDITED
    }

    struct Vault {
        uint256 id;
        VaultMode mode;
        VaultStatus status;
        address creator;
        uint64 entryFee;
        uint64 shieldFee;
        uint64 declaredSeedPot;
        uint64 createdAt;
        uint64 expiresAt;
        uint32 raidCount;
        address publicWinner;
        uint256 winningRaidId;
        uint16 revealedInitialTraps;
        uint16 revealedRemainingTraps;
        uint16 revealedCore;
        // Confidential on-chain state (`allowThis` only until post-crack / post-expiry audit)
        euint16 initialTrapMask;
        euint16 trapMask;
        euint16 coreMask;
        euint64 potBalance;
        ebool isCracked;
        ebool seedFunded;
    }

    struct VaultSummary {
        uint256 id;
        VaultMode mode;
        VaultStatus status;
        address creator;
        uint64 entryFee;
        uint64 shieldFee;
        uint64 declaredSeedPot;
        uint64 createdAt;
        uint64 expiresAt;
        uint32 raidCount;
        address publicWinner;
        uint256 winningRaidId;
        uint16 revealedInitialTraps;
        uint16 revealedRemainingTraps;
        uint16 revealedCore;
    }

    struct VaultHandles {
        bytes32 initialTrapMask;
        bytes32 trapMask;
        bytes32 coreMask;
        bytes32 potBalance;
        bytes32 isCracked;
        bytes32 seedFunded;
    }

    struct RaidRecord {
        uint256 raidId;
        uint256 vaultId;
        address raider;
        uint64 timestamp;
        ebool won;
        ebool pathValid;
        euint8 survivedSteps;
        euint16 intelTraps;
        euint16 intelSafe;
        euint16 sonarTile;
        euint8 sonarTraps;
    }

    struct SimResult {
        ebool alive;
        ebool shieldActive;
        ebool won;
        euint16 updatedTraps;
        euint16 intelTraps;
        euint16 intelSafe;
        euint16 lastTile;
        euint8 survivedSteps;
        euint8 sonarTraps;
        euint16 coreMask;
        euint16 zero16;
    }

    struct NewVaultData {
        VaultMode mode;
        address creator;
        uint64 entryFee;
        uint64 declaredSeedPot;
        uint64 duration;
        euint16 trapMask;
        euint16 coreMask;
        euint64 potBalance;
        ebool seedFunded;
    }

    uint64 public constant MIN_DURATION = 60;
    uint64 public constant MAX_DURATION = 30 days;

    IERC7984 public immutable chip;
    uint256 public vaultCount;

    mapping(uint256 => Vault) private _vaults;
    mapping(uint256 => RaidRecord[]) private _vaultRaids;
    mapping(uint256 => mapping(address => uint256[])) private _raiderVaultRaidIds;

    error InvalidChipAddress();
    error InvalidVaultParams();
    error VaultNotFound(uint256 vaultId);
    error VaultNotActive(uint256 vaultId);
    error VaultExpired(uint256 vaultId);
    error VaultNotExpired(uint256 vaultId);
    error RaidNotFound(uint256 vaultId, uint256 raidId);
    error RaidDidNotWin();
    error VaultNotPendingAudit(uint256 vaultId);
    error CreatorCannotRaidArchitectVault();
    error VaultAlreadyFinalized(uint256 vaultId);

    event VaultCreated(
        uint256 indexed vaultId,
        VaultMode mode,
        address indexed creator,
        uint64 entryFee,
        uint64 shieldFee,
        uint64 expiresAt,
        bytes32 trapMaskHandle,
        bytes32 coreMaskHandle,
        bytes32 potBalanceHandle,
        bytes32 seedFundedHandle
    );

    event RaidExecuted(
        uint256 indexed vaultId,
        uint256 indexed raidId,
        address indexed raider,
        bytes32 wonHandle,
        bytes32 pathValidHandle,
        bytes32 survivedStepsHandle,
        bytes32 intelTrapsHandle,
        bytes32 intelSafeHandle,
        bytes32 updatedTrapMaskHandle
    );

    event VaultCrackFinalized(
        uint256 indexed vaultId,
        uint256 indexed raidId,
        address indexed winner
    );

    event VaultExpiryAuditTriggered(uint256 indexed vaultId, address indexed triggeredBy);

    event VaultAudited(
        uint256 indexed vaultId,
        uint16 initialTraps,
        uint16 remainingTraps,
        uint16 coreMask
    );

    constructor(address chipAddress) {
        if (chipAddress == address(0)) revert InvalidChipAddress();
        chip = IERC7984(chipAddress);
    }

    // -------------------------------------------------------------------------
    // Vault Creation
    // -------------------------------------------------------------------------

    /// @notice Mode A: Spawns a Genesis Vault whose Core and up to 5 Deadfall traps are
    ///         generated entirely inside encrypted on-chain state (zero humans hold the map).
    function createGenesisVault(
        uint64 entryFee,
        uint64 seedPot,
        uint64 duration
    ) external nonReentrant returns (uint256 vaultId) {
        _validateVaultParams(entryFee, seedPot, duration);

        euint64 expectedSeed = FHE.asEuint64(seedPot);
        euint64 actualSeed = _pullConfidentialFee(msg.sender, expectedSeed);
        ebool seedFunded = FHE.eq(actualSeed, expectedSeed);
        (euint16 coreMask, euint16 trapMask) = _generateGenesisBoard();

        vaultId = _storeVault(
            NewVaultData({
                mode: VaultMode.GENESIS,
                creator: msg.sender,
                entryFee: entryFee,
                declaredSeedPot: seedPot,
                duration: duration,
                trapMask: trapMask,
                coreMask: coreMask,
                potBalance: actualSeed,
                seedFunded: seedFunded
            })
        );
    }

    /// @notice Mode B: Spawns an Architect Vault with a player-encrypted Core and up to 5 encrypted traps.
    /// @dev Malformed cores branchlessly fall back to a uniform random inner tile; non-1-hot traps are ignored.
    function createArchitectVault(
        externalEuint16 encCore,
        externalEuint16[5] calldata encTraps,
        bytes calldata inputProof,
        uint64 entryFee,
        uint64 seedPot,
        uint64 duration
    ) external nonReentrant returns (uint256 vaultId) {
        _validateVaultParams(entryFee, seedPot, duration);

        euint16 coreMask = _importArchitectCore(encCore, inputProof);
        euint16 trapMask = _importArchitectTraps(encTraps, inputProof, coreMask);
        euint64 expectedSeed = FHE.asEuint64(seedPot);
        euint64 actualSeed = _pullConfidentialFee(msg.sender, expectedSeed);
        ebool seedFunded = FHE.eq(actualSeed, expectedSeed);

        vaultId = _storeVault(
            NewVaultData({
                mode: VaultMode.ARCHITECT,
                creator: msg.sender,
                entryFee: entryFee,
                declaredSeedPot: seedPot,
                duration: duration,
                trapMask: trapMask,
                coreMask: coreMask,
                potBalance: actualSeed,
                seedFunded: seedFunded
            })
        );
    }

    // -------------------------------------------------------------------------
    // Core Encrypted Heist Execution
    // -------------------------------------------------------------------------

    /// @notice Executes a single-transaction encrypted 4-step raid against an active vault.
    /// @dev Completely branchless over all encrypted values: validates 1-hot orthogonal path from perimeter,
    ///      verifies ERC-7984 silent-zero payment & creator seed solvency, simulates trap disarming + Aegis Shield
    ///      + Proximity Sonar, atomically refunds late raiders if already cracked or unfunded, pays jackpot on
    ///      first crack, and seals selective ACL intel to caller.
    function raidVault(
        uint256 vaultId,
        externalEuint16[4] calldata encSteps,
        externalEbool encUseShield,
        bytes calldata inputProof
    ) external nonReentrant returns (uint256 raidId) {
        if (vaultId >= vaultCount) revert VaultNotFound(vaultId);
        Vault storage vault = _vaults[vaultId];
        if (vault.status != VaultStatus.ACTIVE) revert VaultNotActive(vaultId);
        if (block.timestamp >= vault.expiresAt) revert VaultExpired(vaultId);
        if (vault.mode == VaultMode.ARCHITECT && msg.sender == vault.creator) {
            revert CreatorCannotRaidArchitectVault();
        }

        euint16[4] memory steps;
        for (uint256 k = 0; k < 4; k++) {
            steps[k] = FHE.fromExternal(encSteps[k], inputProof);
        }
        ebool useShield = FHE.fromExternal(encUseShield, inputProof);

        (euint64 actualTransferred, ebool paidEnough) = _collectRaidFee(vault, useShield);
        ebool pathValid = _validatePath(steps);

        ebool vaultOpen = FHE.and(vault.seedFunded, FHE.not(vault.isCracked));
        SimResult memory sim = _simulateRaid(
            steps,
            useShield,
            FHE.and(FHE.and(paidEnough, pathValid), vaultOpen),
            vault.trapMask,
            vault.coreMask
        );

        raidId = _commitRaidAndPayout(vaultId, vault, sim, pathValid, actualTransferred, vaultOpen);
    }

    // -------------------------------------------------------------------------
    // Two-Step Cryptographic Crack Finalization & Fairness Audit
    // -------------------------------------------------------------------------

    /// @notice Finalizes a winning raid using a KMS public decryption proof of `raid.won`,
    ///         unlocking the vault's encrypted board masks for verifiable fairness audit.
    /// @dev Also permitted if expiry settled before finalization (when `publicWinner == address(0)`),
    ///      ensuring expiry can never erase a proven winner's on-chain credit.
    function finalizeCrack(
        uint256 vaultId,
        uint256 raidId,
        bool clearWon,
        bytes calldata decryptionProof
    ) external nonReentrant {
        if (vaultId >= vaultCount) revert VaultNotFound(vaultId);
        Vault storage vault = _vaults[vaultId];
        if (vault.publicWinner != address(0)) revert VaultAlreadyFinalized(vaultId);
        if (raidId >= _vaultRaids[vaultId].length) revert RaidNotFound(vaultId, raidId);
        if (!clearWon) revert RaidDidNotWin();

        RaidRecord storage rec = _vaultRaids[vaultId][raidId];

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(rec.won);
        FHE.checkSignatures(handles, abi.encode(clearWon), decryptionProof);

        vault.publicWinner = rec.raider;
        vault.winningRaidId = raidId;

        if (vault.status == VaultStatus.ACTIVE) {
            vault.status = VaultStatus.CRACKED_PENDING_AUDIT;
            FHE.makePubliclyDecryptable(vault.initialTrapMask);
            FHE.makePubliclyDecryptable(vault.trapMask);
            FHE.makePubliclyDecryptable(vault.coreMask);
        }

        emit VaultCrackFinalized(vaultId, raidId, rec.raider);
    }

    /// @notice Triggers expiry settlement once `block.timestamp >= vault.expiresAt`,
    ///         returning any remaining confidential pot to the vault creator and unlocking the board for audit.
    function triggerExpiryAudit(uint256 vaultId) external nonReentrant {
        if (vaultId >= vaultCount) revert VaultNotFound(vaultId);
        Vault storage vault = _vaults[vaultId];
        if (vault.status != VaultStatus.ACTIVE) revert VaultNotActive(vaultId);
        if (block.timestamp < vault.expiresAt) revert VaultNotExpired(vaultId);

        vault.status = VaultStatus.EXPIRED_PENDING_AUDIT;

        FHE.makePubliclyDecryptable(vault.initialTrapMask);
        FHE.makePubliclyDecryptable(vault.trapMask);
        FHE.makePubliclyDecryptable(vault.coreMask);

        euint64 remainingPot = vault.potBalance;
        vault.potBalance = FHE.asEuint64(uint64(0));
        FHE.allowThis(vault.potBalance);

        emit VaultExpiryAuditTriggered(vaultId, msg.sender);

        FHE.allowTransient(remainingPot, address(chip));
        chip.confidentialTransfer(vault.creator, remainingPot);
    }

    /// @notice Verifies KMS signatures over the vault's board masks and permanently records the
    ///         provably fair plaintext layout on-chain. Deduplicates handles on 0-raid expiries so
    ///         Zama KMS never receives duplicate ciphertext handles in a batch.
    function verifyVaultAudit(
        uint256 vaultId,
        uint16 clearInitialTraps,
        uint16 clearRemainingTraps,
        uint16 clearCore,
        bytes calldata decryptionProof
    ) external nonReentrant {
        if (vaultId >= vaultCount) revert VaultNotFound(vaultId);
        Vault storage vault = _vaults[vaultId];
        if (
            vault.status != VaultStatus.CRACKED_PENDING_AUDIT &&
            vault.status != VaultStatus.EXPIRED_PENDING_AUDIT
        ) {
            revert VaultNotPendingAudit(vaultId);
        }

        bytes32 hInitial = FHE.toBytes32(vault.initialTrapMask);
        bytes32 hRemaining = FHE.toBytes32(vault.trapMask);
        bytes32 hCore = FHE.toBytes32(vault.coreMask);

        if (hInitial == hRemaining) {
            if (clearInitialTraps != clearRemainingTraps) revert InvalidVaultParams();
            bytes32[] memory handles2 = new bytes32[](2);
            handles2[0] = hInitial;
            handles2[1] = hCore;
            FHE.checkSignatures(
                handles2,
                abi.encode(clearInitialTraps, clearCore),
                decryptionProof
            );
        } else {
            bytes32[] memory handles3 = new bytes32[](3);
            handles3[0] = hInitial;
            handles3[1] = hRemaining;
            handles3[2] = hCore;
            FHE.checkSignatures(
                handles3,
                abi.encode(clearInitialTraps, clearRemainingTraps, clearCore),
                decryptionProof
            );
        }

        vault.revealedInitialTraps = clearInitialTraps;
        vault.revealedRemainingTraps = clearRemainingTraps;
        vault.revealedCore = clearCore;
        vault.status = VaultStatus.AUDITED;

        emit VaultAudited(vaultId, clearInitialTraps, clearRemainingTraps, clearCore);
    }

    // -------------------------------------------------------------------------
    // View Functions (Lobby, Telemetry & Ciphertext X-Ray)
    // -------------------------------------------------------------------------

    function getVaultSummary(uint256 vaultId) external view returns (VaultSummary memory) {
        if (vaultId >= vaultCount) revert VaultNotFound(vaultId);
        Vault storage v = _vaults[vaultId];
        return VaultSummary({
            id: v.id,
            mode: v.mode,
            status: v.status,
            creator: v.creator,
            entryFee: v.entryFee,
            shieldFee: v.shieldFee,
            declaredSeedPot: v.declaredSeedPot,
            createdAt: v.createdAt,
            expiresAt: v.expiresAt,
            raidCount: v.raidCount,
            publicWinner: v.publicWinner,
            winningRaidId: v.winningRaidId,
            revealedInitialTraps: v.revealedInitialTraps,
            revealedRemainingTraps: v.revealedRemainingTraps,
            revealedCore: v.revealedCore
        });
    }

    function getVaultHandles(uint256 vaultId) external view returns (VaultHandles memory) {
        if (vaultId >= vaultCount) revert VaultNotFound(vaultId);
        Vault storage v = _vaults[vaultId];
        return VaultHandles({
            initialTrapMask: FHE.toBytes32(v.initialTrapMask),
            trapMask: FHE.toBytes32(v.trapMask),
            coreMask: FHE.toBytes32(v.coreMask),
            potBalance: FHE.toBytes32(v.potBalance),
            isCracked: FHE.toBytes32(v.isCracked),
            seedFunded: FHE.toBytes32(v.seedFunded)
        });
    }

    function getRaidRecord(
        uint256 vaultId,
        uint256 raidId
    ) external view returns (RaidRecord memory) {
        if (vaultId >= vaultCount) revert VaultNotFound(vaultId);
        if (raidId >= _vaultRaids[vaultId].length) revert RaidNotFound(vaultId, raidId);
        return _vaultRaids[vaultId][raidId];
    }

    function getRaiderVaultRaidIds(
        uint256 vaultId,
        address raider
    ) external view returns (uint256[] memory) {
        if (vaultId >= vaultCount) revert VaultNotFound(vaultId);
        return _raiderVaultRaidIds[vaultId][raider];
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _validateVaultParams(uint64 entryFee, uint64 seedPot, uint64 duration) private pure {
        if (entryFee < 2 || seedPot == 0 || duration < MIN_DURATION || duration > MAX_DURATION) {
            revert InvalidVaultParams();
        }
        // Prevent overflow when computing entryFee + shieldFee (entryFee / 2).
        if (entryFee > type(uint64).max / 2) revert InvalidVaultParams();
    }

    function _pullConfidentialFee(address from, euint64 amount) private returns (euint64) {
        FHE.allowTransient(amount, address(chip));
        return chip.confidentialTransferFrom(from, address(this), amount);
    }

    function _collectRaidFee(
        Vault storage vault,
        ebool useShield
    ) private returns (euint64 actualTransferred, ebool paidEnough) {
        uint64 shieldedFee = vault.entryFee + vault.shieldFee;
        euint64 expectedFee = FHE.select(
            useShield,
            FHE.asEuint64(shieldedFee),
            FHE.asEuint64(vault.entryFee)
        );
        actualTransferred = _pullConfidentialFee(msg.sender, expectedFee);
        paidEnough = FHE.eq(actualTransferred, expectedFee);
    }

    function _commitRaidAndPayout(
        uint256 vaultId,
        Vault storage vault,
        SimResult memory sim,
        ebool pathValid,
        euint64 actualTransferred,
        ebool vaultOpen
    ) private returns (uint256 raidId) {
        vault.trapMask = sim.updatedTraps;
        FHE.allowThis(vault.trapMask);

        euint64 updatedPot = FHE.add(vault.potBalance, actualTransferred);
        // `sim.won` is already gated by `vaultOpen` (`seedFunded && !isCracked`), so firstWin == sim.won.
        ebool firstWin = sim.won;

        vault.isCracked = FHE.or(vault.isCracked, firstWin);
        FHE.allowThis(vault.isCracked);

        // Atomically refund `actualTransferred` inside the single confidentialTransfer whenever the vault
        // was already cracked or unfunded — zero stranded fees, zero honeypot EV, zero extra transfers.
        euint64 refundIfClosed = FHE.select(
            vaultOpen,
            FHE.asEuint64(uint64(0)),
            actualTransferred
        );
        euint64 payout = FHE.select(firstWin, updatedPot, refundIfClosed);
        vault.potBalance = FHE.sub(updatedPot, payout);
        FHE.allowThis(vault.potBalance);

        // Record raid intel before external payout transfer (CEI + nonReentrant).
        raidId = _recordRaid(vaultId, msg.sender, sim, pathValid);
        vault.raidCount += 1;

        FHE.allowTransient(payout, address(chip));
        chip.confidentialTransfer(msg.sender, payout);
    }

    function _generateGenesisBoard() private returns (euint16 coreMask, euint16 trapMask) {
        coreMask = GridMath.innerCoreFromIndex2(FHE.randEuint8(4));

        euint16 t0 = GridMath.bitMaskFromIndex4(FHE.randEuint8(16));
        euint16 t1 = GridMath.bitMaskFromIndex4(FHE.randEuint8(16));
        euint16 t2 = GridMath.bitMaskFromIndex4(FHE.randEuint8(16));
        euint16 t3 = GridMath.bitMaskFromIndex4(FHE.randEuint8(16));
        euint16 t4 = GridMath.bitMaskFromIndex4(FHE.randEuint8(16));

        euint16 rawTraps = FHE.or(FHE.or(FHE.or(t0, t1), FHE.or(t2, t3)), t4);
        trapMask = FHE.and(rawTraps, FHE.not(coreMask));
    }

    function _importArchitectCore(
        externalEuint16 encCore,
        bytes calldata inputProof
    ) private returns (euint16) {
        euint16 candidateCore = FHE.fromExternal(encCore, inputProof);
        ebool coreValid = FHE.and(GridMath.isOneHot(candidateCore), GridMath.isInner(candidateCore));
        euint16 fallbackCore = GridMath.innerCoreFromIndex2(FHE.randEuint8(4));
        return FHE.select(coreValid, candidateCore, fallbackCore);
    }

    function _importArchitectTraps(
        externalEuint16[5] calldata encTraps,
        bytes calldata inputProof,
        euint16 coreMask
    ) private returns (euint16) {
        euint16[5] memory validTraps;
        euint16 zeroMask = FHE.asEuint16(uint16(0));
        for (uint256 i = 0; i < 5; i++) {
            euint16 candidate = FHE.fromExternal(encTraps[i], inputProof);
            validTraps[i] = FHE.select(GridMath.isOneHot(candidate), candidate, zeroMask);
        }
        euint16 rawTraps = FHE.or(
            FHE.or(FHE.or(validTraps[0], validTraps[1]), FHE.or(validTraps[2], validTraps[3])),
            validTraps[4]
        );
        return FHE.and(rawTraps, FHE.not(coreMask));
    }

    function _storeVault(NewVaultData memory d) private returns (uint256 vaultId) {
        vaultId = vaultCount++;

        ebool notCracked = FHE.asEbool(false);
        // Derive a fresh `allowThis`-only ciphertext handle so the creator's ERC-7984 transfer handle
        // ACL never grants decrypt or disclosure rights over `vault.potBalance` prior to Raid #0.
        euint64 sealedPot = FHE.add(d.potBalance, FHE.asEuint64(uint64(0)));

        FHE.allowThis(d.trapMask);
        FHE.allowThis(d.coreMask);
        FHE.allowThis(sealedPot);
        FHE.allowThis(notCracked);
        FHE.allowThis(d.seedFunded);
        FHE.makePubliclyDecryptable(d.seedFunded);

        Vault storage v = _vaults[vaultId];
        v.id = vaultId;
        v.mode = d.mode;
        v.status = VaultStatus.ACTIVE;
        v.creator = d.creator;
        v.entryFee = d.entryFee;
        v.shieldFee = d.entryFee / 2;
        v.declaredSeedPot = d.declaredSeedPot;
        v.createdAt = uint64(block.timestamp);
        v.expiresAt = uint64(block.timestamp) + d.duration;
        v.initialTrapMask = d.trapMask;
        v.trapMask = d.trapMask;
        v.coreMask = d.coreMask;
        v.potBalance = sealedPot;
        v.isCracked = notCracked;
        v.seedFunded = d.seedFunded;

        emit VaultCreated(
            vaultId,
            d.mode,
            d.creator,
            d.entryFee,
            v.shieldFee,
            v.expiresAt,
            FHE.toBytes32(d.trapMask),
            FHE.toBytes32(d.coreMask),
            FHE.toBytes32(sealedPot),
            FHE.toBytes32(d.seedFunded)
        );
    }

    function _validatePath(euint16[4] memory steps) private returns (ebool) {
        ebool oneHot01 = FHE.and(GridMath.isOneHot(steps[0]), GridMath.isOneHot(steps[1]));
        ebool oneHot23 = FHE.and(GridMath.isOneHot(steps[2]), GridMath.isOneHot(steps[3]));
        ebool allOneHot = FHE.and(oneHot01, oneHot23);

        ebool entryAndAdj01 = FHE.and(
            GridMath.isPerimeter(steps[0]),
            GridMath.isOrthogonallyAdjacent(steps[0], steps[1])
        );
        ebool adj12And23 = FHE.and(
            GridMath.isOrthogonallyAdjacent(steps[1], steps[2]),
            GridMath.isOrthogonallyAdjacent(steps[2], steps[3])
        );

        return FHE.and(allOneHot, FHE.and(entryAndAdj01, adj12And23));
    }

    function _simulateRaid(
        euint16[4] memory steps,
        ebool useShield,
        ebool startAlive,
        euint16 startTraps,
        euint16 coreMask
    ) private returns (SimResult memory res) {
        euint16 zero16 = FHE.asEuint16(uint16(0));
        res.alive = startAlive;
        res.shieldActive = FHE.and(startAlive, useShield);
        res.won = FHE.asEbool(false);
        res.updatedTraps = startTraps;
        res.intelTraps = zero16;
        res.intelSafe = zero16;
        res.lastTile = zero16;
        res.survivedSteps = FHE.asEuint8(uint8(0));
        res.coreMask = coreMask;
        res.zero16 = zero16;

        _advanceStep(res, steps[0], 0);
        _advanceStep(res, steps[1], 1);
        _advanceStep(res, steps[2], 2);
        _advanceStep(res, steps[3], 3);

        // Homomorphic Minesweeper-style proximity sonar: count armed orthogonal neighbor traps
        // around the raider's final reached tile (post-disarm; returns 0 if raid never started).
        res.sonarTraps = GridMath.countAdjacentBits(res.lastTile, res.updatedTraps);
    }

    function _advanceStep(SimResult memory res, euint16 stepMask, uint8 stepIdx) private {
        // Steps 0 & 1 always enter with res.won == false (step 0 is perimeter, never core).
        ebool active = stepIdx <= 1 ? res.alive : FHE.and(res.alive, FHE.not(res.won));

        ebool hitTrap = FHE.and(
            active,
            FHE.ne(FHE.and(stepMask, res.updatedTraps), uint16(0))
        );
        // Because hitTrap => active, safeStep = active && !hitTrap == active ^ hitTrap.
        ebool safeStep = FHE.xor(active, hitTrap);
        ebool fatalHit = FHE.and(hitTrap, FHE.not(res.shieldActive));

        // Reuse one select for both persistent trap disarming (XOR clears a guaranteed-set bit)
        // and personal trap intel recording.
        euint16 hitTrapBit = FHE.select(hitTrap, stepMask, res.zero16);
        res.updatedTraps = FHE.xor(res.updatedTraps, hitTrapBit);
        res.intelTraps = stepIdx == 0 ? hitTrapBit : FHE.or(res.intelTraps, hitTrapBit);

        euint16 safeBit = FHE.select(safeStep, stepMask, res.zero16);
        res.intelSafe = stepIdx == 0 ? safeBit : FHE.or(res.intelSafe, safeBit);

        // Track the final reached 1-hot tile for post-raid encrypted proximity sonar.
        res.lastTile = stepIdx == 0
            ? FHE.or(hitTrapBit, safeBit)
            : FHE.select(active, stepMask, res.lastTile);

        // Because fatalHit => active, survived = active && !fatalHit == active ^ fatalHit.
        euint8 survivedInc = FHE.asEuint8(FHE.xor(active, fatalHit));
        res.survivedSteps = stepIdx == 0 ? survivedInc : FHE.add(res.survivedSteps, survivedInc);

        if (stepIdx > 0) {
            ebool hitCore = FHE.and(safeStep, FHE.ne(FHE.and(stepMask, res.coreMask), uint16(0)));
            res.won = stepIdx == 1 ? hitCore : FHE.or(res.won, hitCore);
        }

        if (stepIdx < 3) {
            res.shieldActive = FHE.and(res.shieldActive, FHE.not(hitTrap));
            // Because fatalHit => res.alive, alive && !fatalHit == alive ^ fatalHit.
            res.alive = FHE.xor(res.alive, fatalHit);
        }
    }

    function _recordRaid(
        uint256 vaultId,
        address raider,
        SimResult memory sim,
        ebool pathValid
    ) private returns (uint256 raidId) {
        FHE.allowThis(sim.won);
        FHE.allow(sim.won, raider);
        // Only the single win boolean is made publicly decryptable so anyone can finalize a breach
        // without exposing any tile coordinates on losing raids.
        FHE.makePubliclyDecryptable(sim.won);

        FHE.allowThis(pathValid);
        FHE.allow(pathValid, raider);

        FHE.allowThis(sim.survivedSteps);
        FHE.allow(sim.survivedSteps, raider);

        FHE.allowThis(sim.intelTraps);
        FHE.allow(sim.intelTraps, raider);

        FHE.allowThis(sim.intelSafe);
        FHE.allow(sim.intelSafe, raider);

        FHE.allowThis(sim.lastTile);
        FHE.allow(sim.lastTile, raider);

        FHE.allowThis(sim.sonarTraps);
        FHE.allow(sim.sonarTraps, raider);

        raidId = _vaultRaids[vaultId].length;
        _vaultRaids[vaultId].push(
            RaidRecord({
                raidId: raidId,
                vaultId: vaultId,
                raider: raider,
                timestamp: uint64(block.timestamp),
                won: sim.won,
                pathValid: pathValid,
                survivedSteps: sim.survivedSteps,
                intelTraps: sim.intelTraps,
                intelSafe: sim.intelSafe,
                sonarTile: sim.lastTile,
                sonarTraps: sim.sonarTraps
            })
        );
        _raiderVaultRaidIds[vaultId][raider].push(raidId);

        emit RaidExecuted(
            vaultId,
            raidId,
            raider,
            FHE.toBytes32(sim.won),
            FHE.toBytes32(pathValid),
            FHE.toBytes32(sim.survivedSteps),
            FHE.toBytes32(sim.intelTraps),
            FHE.toBytes32(sim.intelSafe),
            FHE.toBytes32(sim.updatedTraps)
        );
    }
}
