import {
  INNER_TILES,
  PERIMETER_TILES,
  countAdjacentBits,
  getValidNextTiles,
  tilesToMask,
  validateRaidPath,
  type SonarReading,
} from "./grid.ts";

export interface SimStepEvent {
  stepIndex: number;
  tile: number;
  outcome: "safe" | "shield_absorbed" | "fatal_trap" | "core_breach";
}

export interface SimRaidRecord {
  raidId: number;
  timestamp: number;
  isRival?: boolean;
  steps: number[];
  useShield: boolean;
  won: boolean;
  survivedSteps: number;
  intelTraps: number;
  intelSafe: number;
  sonarTile: number; // 1-hot bitmask of final reached tile
  sonarTraps: number; // 0..4 armed neighbor traps around sonarTile
  events: SimStepEvent[];
  payoutDchip: number;
  feeDchip: number;
  trapHandleBefore: string;
  trapHandleAfter: string;
}

export interface SimVault {
  id: number;
  codename: string;
  entryFee: number; // human dCHIP (e.g. 10)
  shieldFee: number;
  potBalance: number;
  initialTrapMask: number;
  trapMask: number; // mutates persistently across all raids (player + rival)!
  coreMask: number;
  cracked: boolean;
  crackedByRival: boolean;
  currentTrapHandle: string;
  raids: SimRaidRecord[];
  discoveredSafeMask: number;
  discoveredTrapMask: number;
  sonarMap: Record<number, SonarReading>;
}

/** Generates a realistic 32-byte (64-hex) pseudo-ciphertext handle for local Sim Range display. */
function fakeCipherHandle(seed?: number): string {
  const bytes = Array.from({ length: 32 }, (_, i) => {
    const v =
      seed !== undefined
        ? ((seed * 2654435761 + (i + 1) * 40503 + i * i * 17) >>> 0) & 0xff
        : Math.floor(Math.random() * 256);
    return v.toString(16).padStart(2, "0");
  }).join("");
  return `0x${bytes}`;
}

function generateRandomBoard(trapCount = 5): { coreMask: number; trapMask: number } {
  const coreTile = INNER_TILES[Math.floor(Math.random() * INNER_TILES.length)]!;
  const coreMask = 1 << coreTile;
  const traps = new Set<number>();
  while (traps.size < trapCount) {
    const candidate = Math.floor(Math.random() * 16);
    if (candidate !== coreTile) traps.add(candidate);
  }
  return { coreMask, trapMask: tilesToMask(Array.from(traps)) };
}

export function createInitialSimVaults(): SimVault[] {
  const specs = [
    { id: 0, codename: "CITADEL", entryFee: 10, shieldFee: 5, potBalance: 100, traps: 4 },
    { id: 1, codename: "MERIDIAN", entryFee: 24, shieldFee: 12, potBalance: 250, traps: 5 },
    { id: 2, codename: "BLACKBOX", entryFee: 50, shieldFee: 25, potBalance: 500, traps: 5 },
  ] as const;

  return specs.map((s) => {
    const board = generateRandomBoard(s.traps);
    return {
      id: s.id,
      codename: s.codename,
      entryFee: s.entryFee,
      shieldFee: s.shieldFee,
      potBalance: s.potBalance,
      initialTrapMask: board.trapMask,
      trapMask: board.trapMask,
      coreMask: board.coreMask,
      cracked: false,
      crackedByRival: false,
      currentTrapHandle: fakeCipherHandle(s.id * 997 + 13),
      raids: [],
      discoveredSafeMask: 0,
      discoveredTrapMask: 0,
      sonarMap: {},
    };
  });
}

function simulateSteps(vault: SimVault, steps: number[], useShield: boolean) {
  let alive = true;
  let shieldActive = useShield;
  let won = false;
  let currentTraps = vault.trapMask;
  let intelTraps = 0;
  let intelSafe = 0;
  let survivedSteps = 0;
  let lastTileIndex = -1;
  const events: SimStepEvent[] = [];

  for (let k = 0; k < 4; k++) {
    if (!alive || won) break;
    const tile = steps[k]!;
    const bit = 1 << tile;
    lastTileIndex = tile;
    const onTrap = (currentTraps & bit) !== 0;
    const onCore = (vault.coreMask & bit) !== 0;

    if (onTrap) {
      currentTraps &= ~bit;
      intelTraps |= bit;
      if (shieldActive) {
        shieldActive = false;
        survivedSteps += 1;
        events.push({ stepIndex: k, tile, outcome: "shield_absorbed" });
      } else {
        alive = false;
        events.push({ stepIndex: k, tile, outcome: "fatal_trap" });
      }
    } else if (onCore) {
      intelSafe |= bit;
      survivedSteps += 1;
      won = true;
      events.push({ stepIndex: k, tile, outcome: "core_breach" });
    } else {
      intelSafe |= bit;
      survivedSteps += 1;
      events.push({ stepIndex: k, tile, outcome: "safe" });
    }
  }

  const sonarTile = lastTileIndex >= 0 ? 1 << lastTileIndex : 0;
  const sonarTraps = lastTileIndex >= 0 ? countAdjacentBits(lastTileIndex, currentTraps) : 0;

  return {
    won,
    currentTraps,
    intelTraps,
    intelSafe,
    survivedSteps,
    lastTileIndex,
    sonarTile,
    sonarTraps,
    events,
  };
}

/**
 * Mirrors Deadfall.sol::_simulateRaid bit-for-bit:
 * - Validates 4-step orthogonal perimeter-entry path
 * - Triggered traps disarm persistently in `trapMask`
 * - Aegis Shield absorbs 1 trap hit and continues
 * - Core hit ends raid immediately and awards the full accumulated pot
 * - Personal intel reveals ONLY reached tiles + homomorphic proximity sonar (0..4) on final tile
 */
export function executeSimRaid(
  vault: SimVault,
  steps: number[],
  useShield: boolean,
  playerBalance: number,
): { nextVault: SimVault; nextBalance: number; record: SimRaidRecord } | { error: string } {
  if (vault.cracked) return { error: "Vault already cracked — reset or pick another sector." };
  const pathCheck = validateRaidPath(steps);
  if (!pathCheck.valid) return { error: pathCheck.reason || "Invalid 4-step raid path." };

  const fee = vault.entryFee + (useShield ? vault.shieldFee : 0);
  if (playerBalance < fee) {
    return { error: `Need ${fee} dCHIP — reload +500 Sim dCHIP to continue.` };
  }

  const raidId = vault.raids.length;
  const sim = simulateSteps(vault, steps, useShield);
  const potAfterFee = vault.potBalance + fee;
  const payout = sim.won ? potAfterFee : 0;
  const nextHandle = fakeCipherHandle();

  const record: SimRaidRecord = {
    raidId,
    timestamp: Math.floor(Date.now() / 1000),
    steps: [...steps],
    useShield,
    won: sim.won,
    survivedSteps: sim.survivedSteps,
    intelTraps: sim.intelTraps,
    intelSafe: sim.intelSafe,
    sonarTile: sim.sonarTile,
    sonarTraps: sim.sonarTraps,
    events: sim.events,
    payoutDchip: payout,
    feeDchip: fee,
    trapHandleBefore: vault.currentTrapHandle,
    trapHandleAfter: nextHandle,
  };

  const nextSonarMap = { ...vault.sonarMap };
  if (sim.lastTileIndex >= 0) {
    nextSonarMap[sim.lastTileIndex] = { count: sim.sonarTraps, raidId };
  }

  const nextVault: SimVault = {
    ...vault,
    trapMask: sim.currentTraps,
    potBalance: sim.won ? 0 : potAfterFee,
    cracked: sim.won,
    currentTrapHandle: nextHandle,
    raids: [record, ...vault.raids],
    discoveredSafeMask: vault.discoveredSafeMask | sim.intelSafe,
    discoveredTrapMask: vault.discoveredTrapMask | sim.intelTraps,
    sonarMap: nextSonarMap,
  };

  return {
    nextVault,
    nextBalance: playerBalance - fee + payout,
    record,
  };
}

/**
 * Simulates an asynchronous rival wallet raiding the same encrypted vault.
 * The rival's path and intel stay hidden (matching FHE ACL isolation), while any trap the rival
 * triggers silently disarms in `vault.trapMask` and rotates the ciphertext handle!
 */
export function executeRivalSimRaid(
  vault: SimVault,
): { nextVault: SimVault; record: SimRaidRecord } | { error: string } {
  if (vault.cracked) return { error: "Vault already cracked." };

  // Build a valid random 4-step path starting on perimeter with balanced Core Zone pressure (0.42)
  const start: number = PERIMETER_TILES[Math.floor(Math.random() * PERIMETER_TILES.length)]!;
  const path: number[] = [start];
  while (path.length < 4) {
    const candidates = Array.from(getValidNextTiles(path));
    const fresh = candidates.filter((t) => !path.includes(t));
    const pool = fresh.length > 0 ? fresh : candidates;
    const innerBias = pool.filter((t) => (INNER_TILES as readonly number[]).includes(t));
    const pickFrom = innerBias.length > 0 && Math.random() < 0.42 ? innerBias : pool;
    path.push(pickFrom[Math.floor(Math.random() * pickFrom.length)]!);
  }

  const useShield = Math.random() < 0.35;
  const fee = vault.entryFee + (useShield ? vault.shieldFee : 0);
  const sim = simulateSteps(vault, path, useShield);
  const potAfterFee = vault.potBalance + fee;
  const payout = sim.won ? potAfterFee : 0;
  const nextHandle = fakeCipherHandle();

  const record: SimRaidRecord = {
    raidId: vault.raids.length,
    timestamp: Math.floor(Date.now() / 1000),
    isRival: true,
    steps: path,
    useShield,
    won: sim.won,
    survivedSteps: sim.survivedSteps,
    intelTraps: sim.intelTraps,
    intelSafe: sim.intelSafe,
    sonarTile: sim.sonarTile,
    sonarTraps: sim.sonarTraps,
    events: sim.events,
    payoutDchip: payout,
    feeDchip: fee,
    trapHandleBefore: vault.currentTrapHandle,
    trapHandleAfter: nextHandle,
  };

  // Player learns NOTHING about the rival's path or intel unless the rival cracked the vault!
  const nextVault: SimVault = {
    ...vault,
    trapMask: sim.currentTraps,
    potBalance: sim.won ? 0 : potAfterFee,
    cracked: sim.won,
    crackedByRival: sim.won,
    currentTrapHandle: nextHandle,
    raids: [record, ...vault.raids],
  };

  return { nextVault, record };
}
