import { maskToTiles, type SonarReading } from "./grid.ts";

export interface DecryptedRaidIntel {
  raidId: number;
  won: boolean;
  pathValid: boolean;
  survivedSteps: number;
  intelTraps: number;
  intelSafe: number;
  sonarTile: number; // 1-hot bitmask (0 if raid did not start)
  sonarTraps: number; // 0..4 armed orthogonal neighbor traps at sonarTile
  decryptedAt: number;
}

export interface VaultLocalIntel {
  safeMask: number;
  trapMask: number;
  /** Maps tile index (0..15) -> newest decrypted nearby armed trap reading (0..4) + raidId. */
  sonarMap: Record<number, SonarReading>;
  raids: Record<number, DecryptedRaidIntel>;
}

const EMPTY_INTEL: VaultLocalIntel = {
  safeMask: 0,
  trapMask: 0,
  sonarMap: {},
  raids: {},
};

function storageKey(
  chainId: number,
  contractAddress: string,
  walletAddress: string,
  vaultId: number,
): string {
  return `deadfall:intel:v3:${chainId}:${contractAddress.toLowerCase()}:${walletAddress.toLowerCase()}:${vaultId}`;
}

/**
 * Rebuilds the per-tile sonar map in ascending `raidId` order so decrypting older raids
 * out of sequence never overwrites a newer sonar reading.
 */
export function buildSonarMap(
  raids: Record<number, DecryptedRaidIntel>,
): Record<number, SonarReading> {
  const sorted = Object.values(raids).sort((a, b) => a.raidId - b.raidId);
  const sonarMap: Record<number, SonarReading> = {};
  for (const r of sorted) {
    const pingTiles = maskToTiles(r.sonarTile);
    if (pingTiles.length === 1) {
      sonarMap[pingTiles[0]!] = { count: r.sonarTraps, raidId: r.raidId };
    }
  }
  return sonarMap;
}

export function loadVaultIntel(
  chainId: number,
  contractAddress: string,
  walletAddress: string | undefined,
  vaultId: number,
): VaultLocalIntel {
  if (typeof window === "undefined" || !walletAddress) return EMPTY_INTEL;
  try {
    const raw = window.localStorage.getItem(
      storageKey(chainId, contractAddress, walletAddress, vaultId),
    );
    if (!raw) return EMPTY_INTEL;
    const parsed = JSON.parse(raw) as Partial<VaultLocalIntel>;
    const raids = parsed.raids ?? {};
    return {
      safeMask: parsed.safeMask ?? 0,
      trapMask: parsed.trapMask ?? 0,
      sonarMap: buildSonarMap(raids),
      raids,
    };
  } catch {
    return EMPTY_INTEL;
  }
}

export function saveRaidIntel(
  chainId: number,
  contractAddress: string,
  walletAddress: string,
  vaultId: number,
  raid: DecryptedRaidIntel,
): VaultLocalIntel {
  const existing = loadVaultIntel(chainId, contractAddress, walletAddress, vaultId);
  const nextRaids: Record<number, DecryptedRaidIntel> = {
    ...existing.raids,
    [raid.raidId]: raid,
  };

  const next: VaultLocalIntel = {
    safeMask: existing.safeMask | raid.intelSafe,
    trapMask: existing.trapMask | raid.intelTraps,
    sonarMap: buildSonarMap(nextRaids),
    raids: nextRaids,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        storageKey(chainId, contractAddress, walletAddress, vaultId),
        JSON.stringify(next),
      );
    } catch {
      // Ignore quota errors in private browsing
    }
  }
  return next;
}
