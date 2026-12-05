"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import type { Address, Hex } from "viem";
import {
  CHIP_ADDRESS,
  DEADFALL_ABI,
  DEADFALL_ADDRESS,
  DEADFALL_CHIP_ABI,
  SEPOLIA_CHAIN_ID,
  isConfiguredAddress,
} from "@/lib/contracts";

export interface VaultSummaryData {
  id: number;
  mode: 0 | 1; // 0 = GENESIS, 1 = ARCHITECT
  status: 0 | 1 | 2 | 3; // 0 = ACTIVE, 1 = CRACKED_PENDING_AUDIT, 2 = EXPIRED_PENDING_AUDIT, 3 = AUDITED
  creator: Address;
  entryFee: bigint;
  shieldFee: bigint;
  declaredSeedPot: bigint;
  createdAt: number;
  expiresAt: number;
  raidCount: number;
  publicWinner: Address;
  winningRaidId: number;
  revealedInitialTraps: number;
  revealedRemainingTraps: number;
  revealedCore: number;
}

export interface VaultHandlesData {
  initialTrapMask: Hex;
  trapMask: Hex;
  coreMask: Hex;
  potBalance: Hex;
  isCracked: Hex;
  winner: Hex;
}

export interface RaidRecordData {
  raidId: number;
  vaultId: number;
  raider: Address;
  timestamp: number;
  won: Hex;
  pathValid: Hex;
  survivedSteps: Hex;
  intelTraps: Hex;
  intelSafe: Hex;
}

export function useVaultList() {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const configured = isConfiguredAddress(DEADFALL_ADDRESS);

  return useQuery({
    queryKey: ["deadfall", "vaults", DEADFALL_ADDRESS],
    enabled: Boolean(publicClient && configured),
    refetchInterval: 15_000,
    queryFn: async (): Promise<VaultSummaryData[]> => {
      if (!publicClient) return [];
      const count = (await publicClient.readContract({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "vaultCount",
      })) as bigint;

      const total = Number(count);
      if (total === 0) return [];

      const calls = Array.from({ length: total }, (_, idx) => ({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getVaultSummary" as const,
        args: [BigInt(idx)] as const,
      }));

      const results = await publicClient.multicall({ contracts: calls, allowFailure: false });

      return results.map((raw) => {
        const v = raw as {
          id: bigint;
          mode: number;
          status: number;
          creator: Address;
          entryFee: bigint;
          shieldFee: bigint;
          declaredSeedPot: bigint;
          createdAt: bigint;
          expiresAt: bigint;
          raidCount: number;
          publicWinner: Address;
          winningRaidId: bigint;
          revealedInitialTraps: number;
          revealedRemainingTraps: number;
          revealedCore: number;
        };
        return {
          id: Number(v.id),
          mode: Number(v.mode) as 0 | 1,
          status: Number(v.status) as 0 | 1 | 2 | 3,
          creator: v.creator,
          entryFee: v.entryFee,
          shieldFee: v.shieldFee,
          declaredSeedPot: v.declaredSeedPot,
          createdAt: Number(v.createdAt),
          expiresAt: Number(v.expiresAt),
          raidCount: Number(v.raidCount),
          publicWinner: v.publicWinner,
          winningRaidId: Number(v.winningRaidId),
          revealedInitialTraps: Number(v.revealedInitialTraps),
          revealedRemainingTraps: Number(v.revealedRemainingTraps),
          revealedCore: Number(v.revealedCore),
        };
      });
    },
  });
}

export function useVaultHandles(vaultId: number | null) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const configured = isConfiguredAddress(DEADFALL_ADDRESS);

  return useQuery({
    queryKey: ["deadfall", "vaultHandles", DEADFALL_ADDRESS, vaultId],
    enabled: Boolean(publicClient && configured && vaultId !== null),
    refetchInterval: 15_000,
    queryFn: async (): Promise<VaultHandlesData | null> => {
      if (!publicClient || vaultId === null) return null;
      const res = (await publicClient.readContract({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getVaultHandles",
        args: [BigInt(vaultId)],
      })) as VaultHandlesData;
      return res;
    },
  });
}

export function useMyVaultRaids(vaultId: number | null, account: Address | undefined) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const configured = isConfiguredAddress(DEADFALL_ADDRESS);

  return useQuery({
    queryKey: ["deadfall", "myRaids", DEADFALL_ADDRESS, vaultId, account],
    enabled: Boolean(publicClient && configured && vaultId !== null && account),
    refetchInterval: 12_000,
    queryFn: async (): Promise<RaidRecordData[]> => {
      if (!publicClient || vaultId === null || !account) return [];
      const ids = (await publicClient.readContract({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getRaiderVaultRaidIds",
        args: [BigInt(vaultId), account],
      })) as readonly bigint[];

      if (ids.length === 0) return [];

      const calls = ids.map((id) => ({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getRaidRecord" as const,
        args: [BigInt(vaultId), id] as const,
      }));
      const records = await publicClient.multicall({ contracts: calls, allowFailure: false });

      return records
        .map((raw) => {
          const r = raw as {
            raidId: bigint;
            vaultId: bigint;
            raider: Address;
            timestamp: bigint;
            won: Hex;
            pathValid: Hex;
            survivedSteps: Hex;
            intelTraps: Hex;
            intelSafe: Hex;
          };
          return {
            raidId: Number(r.raidId),
            vaultId: Number(r.vaultId),
            raider: r.raider,
            timestamp: Number(r.timestamp),
            won: r.won,
            pathValid: r.pathValid,
            survivedSteps: r.survivedSteps,
            intelTraps: r.intelTraps,
            intelSafe: r.intelSafe,
          };
        })
        .reverse(); // Newest raid first
    },
  });
}

export function useChipBalanceHandle(account: Address | undefined) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const configured = isConfiguredAddress(CHIP_ADDRESS);

  return useQuery({
    queryKey: ["deadfall", "chipBalanceHandle", CHIP_ADDRESS, account],
    enabled: Boolean(publicClient && configured && account),
    refetchInterval: 15_000,
    queryFn: async (): Promise<Hex> => {
      if (!publicClient || !account) return "0x0000000000000000000000000000000000000000000000000000000000000000";
      return (await publicClient.readContract({
        address: CHIP_ADDRESS,
        abi: DEADFALL_CHIP_ABI,
        functionName: "confidentialBalanceOf",
        args: [account],
      })) as Hex;
    },
  });
}

export function useRefreshDeadfall() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ["deadfall"] });
    void queryClient.invalidateQueries({ queryKey: ["zama"] });
  };
}
