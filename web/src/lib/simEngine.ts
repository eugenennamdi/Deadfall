import { INNER_TILES, tilesToMask } from "@/lib/grid";

export interface SimStepEvent {
  stepIndex: number;
  tile: number;
  outcome: "safe" | "shield_absorbed" | "fatal_trap" | "core_breach";
}

export interface SimRaidRecord {
  raidId: number;
  timestamp: number;
  steps: number[];
  useShield: boolean;
  won: boolean;
  survivedSteps: number;
  intelTraps: number;
  intelSafe: number;
  events: SimStepEvent[];
  payoutDchip: number;
  feeDchip: number;
}

export interface SimVault {
  id: number;
  codename: string;
  threatLevel: 1 | 2 | 3;
  entryFee: number; // human dCHIP (e.g. 10)
  shieldFee: number;
  potBalance: number;
  initialTrapMask: number;
  trapMask: number; // mutates persistently across raids!
  coreMask: number;
  cracked: boolean;
  raids: SimRaidRecord[];
  discoveredSafeMask: number;
  discoveredTrapMask: number;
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
  const b0 = generateRandomBoard(4);
  const b1 = generateRandomBoard(5);
  const b2 = generateRandomBoard(5);
  return [
    {
      id: 0,
      codename: "CITADEL ENTRY",
      threatLevel: 1,
      entryFee: 10,
      shieldFee: 5,
      potBalance: 100,
      initialTrapMask: b0.trapMask,
      trapMask: b0.trapMask,
      coreMask: b0.coreMask,
      cracked: false,
      raids: [],
      discoveredSafeMask: 0,
      discoveredTrapMask: 0,
    },
    {
      id: 1,
      codename: "SHADOW BANK",
      threatLevel: 2,
      entryFee: 25,
      shieldFee: 12,
      potBalance: 250,
      initialTrapMask: b1.trapMask,
      trapMask: b1.trapMask,
      coreMask: b1.coreMask,
      cracked: false,
      raids: [],
      discoveredSafeMask: 0,
      discoveredTrapMask: 0,
    },
    {
      id: 2,
      codename: "BLACK-SITE ZERO",
      threatLevel: 3,
      entryFee: 50,
      shieldFee: 25,
      potBalance: 500,
      initialTrapMask: b2.trapMask,
      trapMask: b2.trapMask,
      coreMask: b2.coreMask,
      cracked: false,
      raids: [],
      discoveredSafeMask: 0,
      discoveredTrapMask: 0,
    },
  ];
}

/**
 * Mirrors Deadfall.sol::_simulateRaid bit-for-bit:
 * - Triggered traps disarm persistently in `trapMask`
 * - Aegis Shield absorbs 1 trap hit and continues
 * - Core hit ends raid immediately and awards the full accumulated pot
 * - Personal intel reveals ONLY tiles actually reached before death or win
 */
export function executeSimRaid(
  vault: SimVault,
  steps: number[],
  useShield: boolean,
  playerBalance: number,
): { nextVault: SimVault; nextBalance: number; record: SimRaidRecord } | { error: string } {
  if (vault.cracked) return { error: "Vault already cracked — reset or pick another sector." };
  const fee = vault.entryFee + (useShield ? vault.shieldFee : 0);
  if (playerBalance < fee) {
    return { error: `Need ${fee} dCHIP (click +500 dCHIP in the top HUD to reload).` };
  }

  let alive = true;
  let shieldActive = useShield;
  let won = false;
  let currentTraps = vault.trapMask;
  let intelTraps = 0;
  let intelSafe = 0;
  let survivedSteps = 0;
  const events: SimStepEvent[] = [];

  for (let k = 0; k < 4; k++) {
    if (!alive || won) break;
    const tile = steps[k]!;
    const bit = 1 << tile;
    const onTrap = (currentTraps & bit) !== 0;
    const onCore = (vault.coreMask & bit) !== 0;

    if (onTrap) {
      // Disarm trap permanently in board state!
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

  const potAfterFee = vault.potBalance + fee;
  const payout = won ? potAfterFee : 0;

  const record: SimRaidRecord = {
    raidId: vault.raids.length,
    timestamp: Math.floor(Date.now() / 1000),
    steps: [...steps],
    useShield,
    won,
    survivedSteps,
    intelTraps,
    intelSafe,
    events,
    payoutDchip: payout,
    feeDchip: fee,
  };

  const nextVault: SimVault = {
    ...vault,
    trapMask: currentTraps,
    potBalance: won ? 0 : potAfterFee,
    cracked: won,
    raids: [record, ...vault.raids],
    discoveredSafeMask: vault.discoveredSafeMask | intelSafe,
    discoveredTrapMask: vault.discoveredTrapMask | intelTraps,
  };

  return {
    nextVault,
    nextBalance: playerBalance - fee + payout,
    record,
  };
}
