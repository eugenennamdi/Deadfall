export interface DecryptedRaidIntel {
  raidId: number;
  won: boolean;
  pathValid: boolean;
  survivedSteps: number;
  intelTraps: number;
  intelSafe: number;
  decryptedAt: number;
}

export interface VaultLocalIntel {
  safeMask: number;
  trapMask: number;
  raids: Record<number, DecryptedRaidIntel>;
}

const EMPTY_INTEL: VaultLocalIntel = {
  safeMask: 0,
  trapMask: 0,
  raids: {},
};

function storageKey(
  chainId: number,
  contractAddress: string,
  walletAddress: string,
  vaultId: number,
): string {
  return `deadfall:intel:v1:${chainId}:${contractAddress.toLowerCase()}:${walletAddress.toLowerCase()}:${vaultId}`;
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
    const parsed = JSON.parse(raw) as VaultLocalIntel;
    return {
      safeMask: parsed.safeMask ?? 0,
      trapMask: parsed.trapMask ?? 0,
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
  const next: VaultLocalIntel = {
    safeMask: existing.safeMask | raid.intelSafe,
    trapMask: existing.trapMask | raid.intelTraps,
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
