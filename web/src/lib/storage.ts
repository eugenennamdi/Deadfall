import { maskToTiles } from "@/lib/grid";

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
  /** Maps tile index (0..15) -> most recent decrypted nearby armed trap count (0..4). */
  sonarMap: Record<number, number>;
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
  return `deadfall:intel:v2:${chainId}:${contractAddress.toLowerCase()}:${walletAddress.toLowerCase()}:${vaultId}`;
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
    return {
      safeMask: parsed.safeMask ?? 0,
      trapMask: parsed.trapMask ?? 0,
      sonarMap: parsed.sonarMap ?? {},
      raids: parsed.raids ?? {},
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
  const nextSonar = { ...existing.sonarMap };
  const pingTiles = maskToTiles(raid.sonarTile);
  if (pingTiles.length === 1) {
    nextSonar[pingTiles[0]!] = raid.sonarTraps;
  }

  const next: VaultLocalIntel = {
    safeMask: existing.safeMask | raid.intelSafe,
    trapMask: existing.trapMask | raid.intelTraps,
    sonarMap: nextSonar,
    raids: {
      ...existing.raids,
      [raid.raidId]: raid,
    },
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
