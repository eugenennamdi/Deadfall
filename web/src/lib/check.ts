import assert from "node:assert/strict";
import { toFunctionSelector } from "viem";
import {
  DEADFALL_ABI,
  DEADFALL_CHIP_ABI,
  MAX_UINT64,
  formatDchip,
  parseDchip,
} from "./contracts.ts";
import {
  INNER_MASK,
  PERIMETER_MASK,
  isOrthogonallyAdjacent,
  maskToTiles,
  tilesToMask,
  validateRaidPath,
} from "./grid.ts";
import { executeSimRaid, type SimVault } from "./simEngine.ts";

// 1. Grid bitmask & orthogonal path invariants (must match GridMath.sol)
assert.equal(PERIMETER_MASK | INNER_MASK, 0xffff);
assert.equal(PERIMETER_MASK & INNER_MASK, 0);
assert.deepEqual(maskToTiles(INNER_MASK), [5, 6, 9, 10]);
assert.equal(isOrthogonallyAdjacent(0, 1), true);
assert.equal(isOrthogonallyAdjacent(0, 4), true);
assert.equal(isOrthogonallyAdjacent(3, 4), false, "Row wrap 3->4 must not be adjacent");
assert.equal(isOrthogonallyAdjacent(0, 5), false, "Diagonal must not be adjacent");
assert.equal(validateRaidPath([0, 1, 5, 6]).valid, true);
assert.equal(validateRaidPath([5, 6, 10, 9]).valid, false, "Must start on perimeter");
assert.equal(validateRaidPath([0, 1, 2]).valid, false, "Must have exactly 4 steps");

// 2. dCHIP parsing & formatting edge cases
assert.equal(parseDchip("10"), 10_000_000n);
assert.equal(parseDchip("12.5"), 12_500_000n);
assert.equal(parseDchip("0.000001"), 1n);
assert.equal(parseDchip("-10"), 0n, "Negative values rejected");
assert.equal(parseDchip("1e5"), 0n, "Scientific notation rejected");
assert.equal(parseDchip("10.5.5"), 0n, "Multi-dot rejected");
assert.equal(parseDchip("99999999999999999"), 0n, "Overflow > uint64 rejected");
assert.equal(parseDchip(String(MAX_UINT64 / 1_000_000n)) > 0n, true);
assert.equal(formatDchip(10_500_000n), "10.5");
assert.equal(formatDchip(500_000_000n), "500");

// 3. Human-readable parseAbi integrity (matches deployed Sepolia contracts)
const fnNames = new Set<string>(
  [...DEADFALL_CHIP_ABI, ...DEADFALL_ABI]
    .filter((item) => item.type === "function")
    .map((item) => item.name),
);
for (const name of [
  "faucet",
  "confidentialBalanceOf",
  "vaultCount",
  "getVaultSummary",
  "getVaultHandles",
  "getRaiderVaultRaidIds",
  "getRaidRecord",
  "createGenesisVault",
  "createArchitectVault",
  "raidVault",
  "finalizeCrack",
  "triggerExpiryAudit",
  "verifyVaultAudit",
]) {
  assert.ok(fnNames.has(name), `Missing ABI function: ${name}`);
}
// Spot-check exact 4-byte selector on raidVault
assert.equal(
  toFunctionSelector("raidVault(uint256,bytes32[4],bytes32,bytes)"),
  toFunctionSelector(DEADFALL_ABI.find((x) => x.type === "function" && x.name === "raidVault")!),
);

// 4. Sim engine bit-for-bit parity with Deadfall.sol
const baseVault: SimVault = {
  id: 0,
  codename: "TEST",
  entryFee: 10,
  shieldFee: 5,
  potBalance: 100,
  initialTrapMask: tilesToMask([0, 4, 6]),
  trapMask: tilesToMask([0, 4, 6]),
  coreMask: tilesToMask([5]),
  cracked: false,
  raids: [],
  discoveredSafeMask: 0,
  discoveredTrapMask: 0,
};

// Raid A with Aegis Shield: hits trap 0 (absorbed + disarmed), hits trap 4 (fatal + disarmed), never sees tile 5 or 6
const r1 = executeSimRaid(baseVault, [0, 4, 5, 6], true, 100);
assert.ok(!("error" in r1));
assert.equal(r1.record.won, false);
assert.equal(r1.record.survivedSteps, 1);
assert.equal(r1.record.intelTraps, tilesToMask([0, 4]));
assert.equal(r1.record.intelSafe, 0);
assert.equal(r1.nextVault.trapMask, tilesToMask([6]), "Traps 0 and 4 disarmed persistently");
assert.equal(r1.nextVault.potBalance, 115);
assert.equal(r1.nextBalance, 85);

// Raid B without Shield: walks over disarmed 0 and 4, breaches Core at 5, halts before trap 6
const r2 = executeSimRaid(r1.nextVault, [0, 4, 5, 6], false, r1.nextBalance);
assert.ok(!("error" in r2));
assert.equal(r2.record.won, true);
assert.equal(r2.record.survivedSteps, 3);
assert.equal(r2.record.intelSafe, tilesToMask([0, 4, 5]));
assert.equal(r2.record.intelTraps, 0);
assert.equal(r2.nextVault.trapMask, tilesToMask([6]), "Trap 6 untouched post-win");
assert.equal(r2.record.payoutDchip, 125);
assert.equal(r2.nextBalance, 200);
assert.equal(r2.nextVault.cracked, true);

// Raid C on already-cracked vault fails cleanly
const r3 = executeSimRaid(r2.nextVault, [0, 4, 5, 6], false, 200);
assert.ok("error" in r3);

console.log("✓ Deadfall frontend logic & ABI self-check passed");
