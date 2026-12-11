import assert from "node:assert/strict";
import { toFunctionSelector } from "viem";
import {
  DEADFALL_ABI,
  DEADFALL_CHIP_ABI,
  MAX_UINT64,
  ZAMA_ACL_ABI,
  formatDchip,
  parseDchip,
} from "./contracts.ts";
import {
  INNER_MASK,
  PERIMETER_MASK,
  countAdjacentBits,
  getOrthogonalNeighbors,
  getRemainingCoreCandidates,
  getSonarSafeMask,
  isOrthogonallyAdjacent,
  maskToTiles,
  tilesToMask,
  validateRaidPath,
} from "./grid.ts";
import { buildSonarMap, type DecryptedRaidIntel } from "./storage.ts";
import { executeRivalSimRaid, executeSimRaid, type SimVault } from "./simEngine.ts";

// 1. Grid bitmask, bounds, orthogonal adjacency & countAdjacentBits invariants (must match GridMath.sol)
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
assert.equal(validateRaidPath([0, 1, 2, 16]).valid, false, "Out-of-bounds tile 16 rejected");
assert.equal(validateRaidPath([-1, 0, 1, 2]).valid, false, "Negative tile rejected");

// Proximity sonar neighbor counting + guaranteed-SAFE deduction lens
assert.equal(countAdjacentBits(5, tilesToMask([1, 4, 6, 9])), 4, "Center tile max 4 neighbors");
assert.equal(countAdjacentBits(3, tilesToMask([4])), 0, "Tile 4 must not wrap onto tile 3");
assert.equal(countAdjacentBits(4, tilesToMask([3])), 0, "Tile 3 must not wrap onto tile 4");
assert.equal(countAdjacentBits(0, tilesToMask([1, 4, 5])), 2, "Corner counts only orthogonal");
assert.deepEqual(getOrthogonalNeighbors(5).sort((a, b) => a - b), [1, 4, 6, 9]);
assert.equal(
  getSonarSafeMask({ 5: { count: 0, raidId: 0 }, 0: { count: 2, raidId: 1 } }),
  tilesToMask([1, 4, 6, 9]),
  "Sonar === 0 marks all 4 orthogonal neighbors SAFE",
);
assert.equal(
  getSonarSafeMask({ 0: { count: 0, raidId: 0 } }),
  tilesToMask([1, 4]),
  "Adjusted sonar dropping to 0 marks corner orthogonal neighbors SAFE",
);
assert.deepEqual(getRemainingCoreCandidates(tilesToMask([5, 6]), tilesToMask([9])), [10]);

// Out-of-order raid decryption must preserve newer sonar readings
const outOfOrderRaids: Record<number, DecryptedRaidIntel> = {
  3: {
    raidId: 3,
    won: false,
    pathValid: true,
    survivedSteps: 4,
    intelTraps: 0,
    intelSafe: tilesToMask([5]),
    sonarTile: tilesToMask([5]),
    sonarTraps: 1,
    decryptedAt: 100,
  },
  0: {
    raidId: 0,
    won: false,
    pathValid: true,
    survivedSteps: 4,
    intelTraps: 0,
    intelSafe: tilesToMask([5]),
    sonarTile: tilesToMask([5]),
    sonarTraps: 3,
    decryptedAt: 200, // Decrypted AFTER raid 3!
  },
};
assert.deepEqual(
  buildSonarMap(outOfOrderRaids)[5],
  { count: 1, raidId: 3 },
  "Older raid decrypted later must not overwrite newer sonar count",
);

// 2. dCHIP parsing & formatting edge cases (including sub-cent and negative values)
assert.equal(parseDchip("10"), 10_000_000n);
assert.equal(parseDchip("12.5"), 12_500_000n);
assert.equal(parseDchip("0.000001"), 1n);
assert.equal(parseDchip("-10"), 0n, "Negative values rejected");
assert.equal(parseDchip("1e5"), 0n, "Scientific notation rejected");
assert.equal(parseDchip("10.5.5"), 0n, "Multi-dot rejected");
assert.equal(parseDchip("99999999999999999"), 0n, "Overflow > uint64 rejected");
assert.equal(parseDchip(String(MAX_UINT64 / 1_000_000n)) > 0n, true);
assert.equal(formatDchip(10_500_000n), "10.5");
assert.equal(formatDchip(10_050_000n), "10.05");
assert.equal(formatDchip(10_005_000n), "10");
assert.equal(formatDchip(5_000n), "<0.01", "Sub-cent non-zero formats cleanly without 0.00");
assert.equal(formatDchip(-10_500_000n), "-10.5");
assert.equal(formatDchip(500_000_000n), "500");

// 3. Human-readable parseAbi integrity (matches deployed Sepolia v3 contracts + Zama ACL)
const fnNames = new Set<string>(
  [...DEADFALL_CHIP_ABI, ...DEADFALL_ABI, ...ZAMA_ACL_ABI]
    .filter((item) => item.type === "function")
    .map((item) => item.name),
);
for (const name of [
  "faucet",
  "confidentialBalanceOf",
  "isAllowedForDecryption",
  "persistAllowed",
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
assert.equal(
  toFunctionSelector("raidVault(uint256,bytes32[4],bytes32,bytes)"),
  toFunctionSelector(DEADFALL_ABI.find((x) => x.type === "function" && x.name === "raidVault")!),
);

// 4. Sim engine bit-for-bit parity with Deadfall.sol (including Proximity Sonar + Rival AI + full 64-hex handle)
const baseVault: SimVault = {
  id: 0,
  codename: "TEST",
  entryFee: 10,
  shieldFee: 5,
  potBalance: 100,
  initialTrapMask: tilesToMask([0, 4, 6, 8]),
  trapMask: tilesToMask([0, 4, 6, 8]),
  coreMask: tilesToMask([5]),
  cracked: false,
  crackedByRival: false,
  currentTrapHandle: "0x1111111111111111222222222222222233333333333333334444444444444444",
  raids: [],
  discoveredSafeMask: 0,
  discoveredTrapMask: 0,
  sonarMap: {},
};

// Invalid path rejected by executeSimRaid
assert.ok("error" in executeSimRaid(baseVault, [5, 6, 10, 9], false, 100));

// Raid A with Aegis Shield: hits trap 0 (absorbed + disarmed), hits trap 4 (fatal + disarmed),
// final tile = 4 (A2), remaining orthogonal traps around 4 = {8 (A3)} -> sonarTraps === 1!
const r1 = executeSimRaid(baseVault, [0, 4, 5, 6], true, 100);
assert.ok(!("error" in r1));
assert.equal(r1.record.won, false);
assert.equal(r1.record.survivedSteps, 1);
assert.equal(r1.record.intelTraps, tilesToMask([0, 4]));
assert.equal(r1.record.intelSafe, 0);
assert.equal(r1.record.sonarTile, tilesToMask([4]));
assert.equal(r1.record.sonarTraps, 1, "Post-disarm sonar at tile 4 counts remaining neighbor trap 8");
assert.deepEqual(r1.nextVault.sonarMap[4], { count: 1, raidId: 0 });
assert.equal(r1.nextVault.trapMask, tilesToMask([6, 8]), "Traps 0 and 4 disarmed persistently");
assert.equal(r1.nextVault.potBalance, 115);
assert.equal(r1.nextBalance, 85);
assert.match(r1.nextVault.currentTrapHandle, /^0x[0-9a-f]{64}$/);

// Rival raid rotates handle and grows pot without leaking rival intel into player's discovered masks
const rival = executeRivalSimRaid(r1.nextVault);
assert.ok(!("error" in rival));
assert.notEqual(rival.nextVault.currentTrapHandle, r1.nextVault.currentTrapHandle);
assert.equal(rival.nextVault.discoveredSafeMask, r1.nextVault.discoveredSafeMask);
assert.equal(rival.nextVault.discoveredTrapMask, r1.nextVault.discoveredTrapMask);

// Raid B without Shield on r1.nextVault: walks over disarmed 0 and 4, breaches Core at 5, halts before trap 6
const r2 = executeSimRaid(r1.nextVault, [0, 4, 5, 6], false, r1.nextBalance);
assert.ok(!("error" in r2));
assert.equal(r2.record.won, true);
assert.equal(r2.record.survivedSteps, 3);
assert.equal(r2.record.intelSafe, tilesToMask([0, 4, 5]));
assert.equal(r2.record.intelTraps, 0);
assert.equal(r2.record.sonarTile, tilesToMask([5]));
assert.equal(r2.record.sonarTraps, 1, "Neighbor trap 6 remains armed post-win");
assert.equal(r2.nextVault.trapMask, tilesToMask([6, 8]), "Trap 6 untouched post-win");
assert.equal(r2.record.payoutDchip, 125);
assert.equal(r2.nextBalance, 200);
assert.equal(r2.nextVault.cracked, true);

// Raid C on already-cracked vault fails cleanly
const r3 = executeSimRaid(r2.nextVault, [0, 4, 5, 6], false, 200);
assert.ok("error" in r3);

console.log("✓ Deadfall frontend logic, Sonar Deduction Lens, storage ordering, Rival AI & v3 ABI passed");
