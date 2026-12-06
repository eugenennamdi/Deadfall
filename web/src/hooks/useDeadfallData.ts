"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import { useConfidentialIsOperator, useConfidentialSetOperator } from "@zama-fhe/react-sdk";
import { toast } from "sonner";
import type { Address, Hex } from "viem";
import {
  CHIP_ADDRESS,
  CONTRACTS_READY,
  DEADFALL_ABI,
  DEADFALL_ADDRESS,
  DEADFALL_CHIP_ABI,
  SEPOLIA_CHAIN_ID,
  ZERO_BYTES32,
  etherscanTxUrl,
} from "@/lib/contracts";
import { sfx } from "@/lib/sfx";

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
  sonarTile: Hex;
  sonarTraps: Hex;
}

export interface VaultActivityEvent {
  kind: "created" | "raid" | "audited";
  blockNumber: bigint;
  txHash: Hex;
  actor?: Address;
  raidId?: number;
  trapHandle?: Hex;
  coreHandle?: Hex;
}

export function useVaultList() {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });

  return useQuery({
    queryKey: ["deadfall", "vaults", DEADFALL_ADDRESS],
    enabled: Boolean(publicClient && CONTRACTS_READY),
    refetchInterval: 15_000,
    queryFn: async (): Promise<VaultSummaryData[]> => {
      if (!publicClient) return [];
      const count = await publicClient.readContract({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "vaultCount",
      });

      const total = Number(count);
      if (total === 0) return [];

      const calls = Array.from({ length: total }, (_, idx) => ({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getVaultSummary" as const,
        args: [BigInt(idx)] as const,
      }));

      const results = await publicClient.multicall({ contracts: calls, allowFailure: false });

      return results.map((v) => ({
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
      }));
    },
  });
}

export function useVaultHandles(vaultId: number | null) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });

  return useQuery({
    queryKey: ["deadfall", "vaultHandles", DEADFALL_ADDRESS, vaultId],
    enabled: Boolean(publicClient && CONTRACTS_READY && vaultId !== null),
    refetchInterval: 15_000,
    queryFn: async (): Promise<VaultHandlesData | null> => {
      if (!publicClient || vaultId === null) return null;
      return publicClient.readContract({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getVaultHandles",
        args: [BigInt(vaultId)],
      });
    },
  });
}

/**
 * Fetches live Sepolia VaultCreated, RaidExecuted, and VaultAudited logs for a vault
 * so players & judges can inspect the real chronological ciphertext handle mutation chain.
 * ponytail: Bounded 45,000-block (~6.2d) lookback fits public RPC eth_getLogs limits without an indexer.
 */
export function useVaultActivity(vaultId: number | null) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });

  return useQuery({
    queryKey: ["deadfall", "vaultActivity", DEADFALL_ADDRESS, vaultId],
    enabled: Boolean(publicClient && CONTRACTS_READY && vaultId !== null),
    refetchInterval: 20_000,
    queryFn: async (): Promise<VaultActivityEvent[]> => {
      if (!publicClient || vaultId === null) return [];
      try {
        const latest = await publicClient.getBlockNumber();
        const fromBlock = latest > 45_000n ? latest - 45_000n : 0n;
        const vid = BigInt(vaultId);

        const [createdLogs, raidLogs, auditLogs] = await Promise.all([
          publicClient.getContractEvents({
            address: DEADFALL_ADDRESS,
            abi: DEADFALL_ABI,
            eventName: "VaultCreated",
            args: { vaultId: vid },
            fromBlock,
            toBlock: latest,
          }),
          publicClient.getContractEvents({
            address: DEADFALL_ADDRESS,
            abi: DEADFALL_ABI,
            eventName: "RaidExecuted",
            args: { vaultId: vid },
            fromBlock,
            toBlock: latest,
          }),
          publicClient.getContractEvents({
            address: DEADFALL_ADDRESS,
            abi: DEADFALL_ABI,
            eventName: "VaultAudited",
            args: { vaultId: vid },
            fromBlock,
            toBlock: latest,
          }),
        ]);

        const events: VaultActivityEvent[] = [
          ...createdLogs.map((l) => ({
            kind: "created" as const,
            blockNumber: l.blockNumber,
            txHash: l.transactionHash,
            actor: l.args.creator,
            trapHandle: l.args.trapMaskHandle,
            coreHandle: l.args.coreMaskHandle,
          })),
          ...raidLogs.map((l) => ({
            kind: "raid" as const,
            blockNumber: l.blockNumber,
            txHash: l.transactionHash,
            actor: l.args.raider,
            raidId: l.args.raidId !== undefined ? Number(l.args.raidId) : undefined,
            trapHandle: l.args.updatedTrapMaskHandle,
          })),
          ...auditLogs.map((l) => ({
            kind: "audited" as const,
            blockNumber: l.blockNumber,
            txHash: l.transactionHash,
          })),
        ];

        return events.sort((a, b) => (a.blockNumber === b.blockNumber ? 0 : a.blockNumber < b.blockNumber ? -1 : 1));
      } catch {
        return [];
      }
    },
  });
}

export function useMyVaultRaids(vaultId: number | null, account: Address | undefined) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });

  return useQuery({
    queryKey: ["deadfall", "myRaids", DEADFALL_ADDRESS, vaultId, account],
    enabled: Boolean(publicClient && CONTRACTS_READY && vaultId !== null && account),
    refetchInterval: 12_000,
    queryFn: async (): Promise<RaidRecordData[]> => {
      if (!publicClient || vaultId === null || !account) return [];
      const ids = await publicClient.readContract({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getRaiderVaultRaidIds",
        args: [BigInt(vaultId), account],
      });

      if (ids.length === 0) return [];

      const calls = ids.map((id) => ({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getRaidRecord" as const,
        args: [BigInt(vaultId), id] as const,
      }));
      const records = await publicClient.multicall({ contracts: calls, allowFailure: false });

      return records
        .map((r) => ({
          raidId: Number(r.raidId),
          vaultId: Number(r.vaultId),
          raider: r.raider,
          timestamp: Number(r.timestamp),
          won: r.won,
          pathValid: r.pathValid,
          survivedSteps: r.survivedSteps,
          intelTraps: r.intelTraps,
          intelSafe: r.intelSafe,
          sonarTile: r.sonarTile,
          sonarTraps: r.sonarTraps,
        }))
        .reverse(); // Newest raid first
    },
  });
}

export function useChipBalanceHandle(account: Address | undefined) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });

  return useQuery({
    queryKey: ["deadfall", "chipBalanceHandle", CHIP_ADDRESS, account],
    enabled: Boolean(publicClient && CONTRACTS_READY && account),
    refetchInterval: 15_000,
    queryFn: async (): Promise<Hex> => {
      if (!publicClient || !account) return ZERO_BYTES32;
      return publicClient.readContract({
        address: CHIP_ADDRESS,
        abi: DEADFALL_CHIP_ABI,
        functionName: "confidentialBalanceOf",
        args: [account],
      });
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

/** Shared 1-click Sepolia dCHIP faucet hook used by TopBar, BreachBoard, and ArchitectStudio. */
export function useDeadfallFaucet() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const refresh = useRefreshDeadfall();
  const [minting, setMinting] = useState(false);
  const [mintedFlash, setMintedFlash] = useState(false);

  async function claimFaucet() {
    if (!address || !publicClient || !CONTRACTS_READY || minting) return;
    sfx.click();
    setMinting(true);
    const toastId = toast.loading("Minting 500 encrypted dCHIP on Sepolia...");
    try {
      const hash = await writeContractAsync({
        address: CHIP_ADDRESS,
        abi: DEADFALL_CHIP_ABI,
        functionName: "faucet",
        chainId: SEPOLIA_CHAIN_ID,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      sfx.intelSafe();
      setMintedFlash(true);
      refresh();
      toast.success("Minted 500 confidential dCHIP.", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      setTimeout(() => setMintedFlash(false), 2400);
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 110) : "Faucet transaction failed.", {
        id: toastId,
      });
    } finally {
      setMinting(false);
    }
  }

  return { claimFaucet, minting, mintedFlash };
}

/** Shared ERC-7984 operator authorization state + helper for Deadfall.sol. */
export function useDeadfallOperator(enabled = true) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const refresh = useRefreshDeadfall();
  const ready = Boolean(enabled && isConnected && chainId === SEPOLIA_CHAIN_ID && CONTRACTS_READY && address);

  const { data: isOperator, refetch } = useConfidentialIsOperator(
    {
      address: CONTRACTS_READY ? CHIP_ADDRESS : undefined,
      spender: CONTRACTS_READY ? DEADFALL_ADDRESS : undefined,
      holder: address,
    },
    { enabled: ready },
  );

  const setOperator = useConfidentialSetOperator(CHIP_ADDRESS, {
    onSuccess: () => {
      void refetch();
      refresh();
    },
  });

  async function ensureOperator() {
    if (isOperator) return;
    const expiry = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
    await setOperator.mutateAsync({ operator: DEADFALL_ADDRESS, until: expiry });
  }

  function approveOperator() {
    const expiry = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
    setOperator.mutate(
      { operator: DEADFALL_ADDRESS, until: expiry },
      {
        onSuccess: () => {
          sfx.intelSafe();
          toast.success("Deadfall authorized as ERC-7984 operator.");
        },
        onError: (err) => toast.error(err.message.slice(0, 110)),
      },
    );
  }

  return { isOperator, approveOperator, ensureOperator, isPending: setOperator.isPending };
}

/** Hydration-safe ticking unix timestamp (seconds) for expiry timers. */
export function useNowSec(intervalMs = 15_000): number {
  const [nowSec, setNowSec] = useState(0);
  useEffect(() => {
    setNowSec(Math.floor(Date.now() / 1000));
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return nowSec;
}
