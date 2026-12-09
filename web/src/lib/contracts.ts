import { parseAbi, type Address, type Hex } from "viem";

export const SEPOLIA_CHAIN_ID = 11155111 as const;
export const DCHIP_DECIMALS = 6;
export const DCHIP_UNIT = 1_000_000n;
export const MAX_UINT64 = (1n << 64n) - 1n;

export const CHIP_ADDRESS = (
  process.env.NEXT_PUBLIC_CHIP_ADDRESS || "0xa16852426A742bAD68d22e30f3DC3Fe9Bd1ac11D"
) as Address;

export const DEADFALL_ADDRESS = (
  process.env.NEXT_PUBLIC_DEADFALL_ADDRESS || "0x776e87BF6d04D71CD49eceA5F34B6F98eFf44DbF"
) as Address;

/** Official Zama FHEVM Coprocessor ACL contract on Ethereum Sepolia. */
export const ZAMA_SEPOLIA_ACL_ADDRESS =
  "0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D" as Address;

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;
export const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as Hex;

export const CONTRACTS_READY =
  CHIP_ADDRESS.toLowerCase() !== ZERO_ADDRESS && DEADFALL_ADDRESS.toLowerCase() !== ZERO_ADDRESS;

export function etherscanAddressUrl(addr: string): string {
  return `https://sepolia.etherscan.io/address/${addr}`;
}

export function etherscanTxUrl(hash: string): string {
  return `https://sepolia.etherscan.io/tx/${hash}`;
}

export function formatDchip(raw: bigint | number, decimals = DCHIP_DECIMALS): string {
  const value = typeof raw === "number" ? BigInt(Math.trunc(raw)) : raw;
  const neg = value < 0n;
  const abs = neg ? -value : value;
  const sign = neg ? "-" : "";
  const divisor = 10n ** BigInt(decimals);
  const whole = abs / divisor;
  const frac = abs % divisor;
  if (frac === 0n) return `${sign}${whole.toLocaleString("en-US")}`;
  const frac2 = frac.toString().padStart(decimals, "0").slice(0, 2).replace(/0+$/, "");
  if (!frac2) return whole === 0n ? `${sign}<0.01` : `${sign}${whole.toLocaleString("en-US")}`;
  return `${sign}${whole.toLocaleString("en-US")}.${frac2}`;
}

/** Parses non-negative decimal dCHIP input safely into 6-decimal base units (returns 0n if invalid). */
export function parseDchip(input: string): bigint {
  const cleaned = input.trim();
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return 0n;
  const [wholePart, fracPart = ""] = cleaned.split(".");
  const parsed = BigInt(wholePart || "0") * DCHIP_UNIT + BigInt(fracPart.padEnd(6, "0").slice(0, 6));
  return parsed <= MAX_UINT64 ? parsed : 0n;
}

export function shortHex(hex: string, head = 6, tail = 4): string {
  if (!hex || hex.length <= head + tail + 2) return hex;
  return `${hex.slice(0, head + 2)}...${hex.slice(-tail)}`;
}

export const DEADFALL_CHIP_ABI = parseAbi([
  "function faucet() external returns (bytes32 minted)",
  "function confidentialBalanceOf(address account) external view returns (bytes32)",
]);

export const ZAMA_ACL_ABI = parseAbi([
  "function isAllowedForDecryption(bytes32 handle) external view returns (bool)",
  "function persistAllowed(bytes32 handle, address account) external view returns (bool)",
]);

export const DEADFALL_ABI = parseAbi([
  "struct VaultSummary { uint256 id; uint8 mode; uint8 status; address creator; uint64 entryFee; uint64 shieldFee; uint64 declaredSeedPot; uint64 createdAt; uint64 expiresAt; uint32 raidCount; address publicWinner; uint256 winningRaidId; uint16 revealedInitialTraps; uint16 revealedRemainingTraps; uint16 revealedCore; }",
  "struct VaultHandles { bytes32 initialTrapMask; bytes32 trapMask; bytes32 coreMask; bytes32 potBalance; bytes32 isCracked; bytes32 seedFunded; }",
  "struct RaidRecord { uint256 raidId; uint256 vaultId; address raider; uint64 timestamp; bytes32 won; bytes32 pathValid; bytes32 survivedSteps; bytes32 intelTraps; bytes32 intelSafe; bytes32 sonarTile; bytes32 sonarTraps; }",
  "error InvalidChipAddress()",
  "error InvalidVaultParams()",
  "error VaultNotFound(uint256 vaultId)",
  "error VaultNotActive(uint256 vaultId)",
  "error VaultExpired(uint256 vaultId)",
  "error VaultNotExpired(uint256 vaultId)",
  "error RaidNotFound(uint256 vaultId, uint256 raidId)",
  "error RaidDidNotWin()",
  "error VaultNotPendingAudit(uint256 vaultId)",
  "error CreatorCannotRaidArchitectVault()",
  "error VaultAlreadyFinalized(uint256 vaultId)",
  "event VaultCreated(uint256 indexed vaultId, uint8 mode, address indexed creator, uint64 entryFee, uint64 shieldFee, uint64 expiresAt, bytes32 trapMaskHandle, bytes32 coreMaskHandle, bytes32 potBalanceHandle, bytes32 seedFundedHandle)",
  "event RaidExecuted(uint256 indexed vaultId, uint256 indexed raidId, address indexed raider, bytes32 wonHandle, bytes32 pathValidHandle, bytes32 survivedStepsHandle, bytes32 intelTrapsHandle, bytes32 intelSafeHandle, bytes32 updatedTrapMaskHandle)",
  "event VaultCrackFinalized(uint256 indexed vaultId, uint256 indexed raidId, address indexed winner)",
  "event VaultExpiryAuditTriggered(uint256 indexed vaultId, address indexed triggeredBy)",
  "event VaultAudited(uint256 indexed vaultId, uint16 initialTraps, uint16 remainingTraps, uint16 coreMask)",
  "function vaultCount() external view returns (uint256)",
  "function getVaultSummary(uint256 vaultId) external view returns (VaultSummary)",
  "function getVaultHandles(uint256 vaultId) external view returns (VaultHandles)",
  "function getRaiderVaultRaidIds(uint256 vaultId, address raider) external view returns (uint256[])",
  "function getRaidRecord(uint256 vaultId, uint256 raidId) external view returns (RaidRecord)",
  "function createGenesisVault(uint64 entryFee, uint64 seedPot, uint64 duration) external returns (uint256 vaultId)",
  "function createArchitectVault(bytes32 encCore, bytes32[5] encTraps, bytes inputProof, uint64 entryFee, uint64 seedPot, uint64 duration) external returns (uint256 vaultId)",
  "function raidVault(uint256 vaultId, bytes32[4] encSteps, bytes32 encUseShield, bytes inputProof) external returns (uint256 raidId)",
  "function finalizeCrack(uint256 vaultId, uint256 raidId, bool clearWon, bytes decryptionProof) external",
  "function triggerExpiryAudit(uint256 vaultId) external",
  "function verifyVaultAudit(uint256 vaultId, uint16 clearInitialTraps, uint16 clearRemainingTraps, uint16 clearCore, bytes decryptionProof) external",
]);
