"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { useConfidentialIsOperator, useConfidentialSetOperator } from "@zama-fhe/react-sdk";
import { toast } from "sonner";
import {
  decodeEventLog,
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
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
  seedFunded: Hex;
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
  kind: "created" | "raid" | "crackFinalized" | "expiryTriggered" | "audited";
  blockNumber: bigint;
  txHash: Hex;
  actor?: Address;
  raidId?: number;
  trapHandle?: Hex;
  coreHandle?: Hex;
}

/**
 * Reliable wallet & chain hook for single-chain Wagmi configs.
 * Reads `chainId` directly from `useAccount()` (never `useChainId()`, which stays pinned to Sepolia
 * even when the connected wallet is on Mainnet or another L2).
 */
export function useSepoliaWallet() {
  const { address, isConnected, chainId, connector } = useAccount();
  const { switchChain, isPending: isSwitching } = useSwitchChain();
  const wrongChain = Boolean(isConnected && chainId !== undefined && chainId !== SEPOLIA_CHAIN_ID);

  const switchToSepolia = useCallback(() => {
    sfx.click();
    switchChain(
      { chainId: SEPOLIA_CHAIN_ID },
      {
        onError: (err) => {
          toast.error(err.message?.slice(0, 110) || "Failed to switch network to Sepolia.");
        },
      },
    );
  }, [switchChain]);

  return {
    address,
    isConnected,
    chainId,
    connector,
    wrongChain,
    switchToSepolia,
    isSwitching,
  };
}

/** Waits for receipt and throws a clear error if the transaction reverted on-chain. */
export async function waitForSuccessReceipt(
  publicClient: PublicClient,
  hash: Hex,
): Promise<TransactionReceipt> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error("Transaction reverted on-chain. Check vault status, dCHIP balance, or operator.");
  }
  return receipt;
}

function isAbortableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("user rejected") ||
    msg.includes("user denied") ||
    msg.includes("rejected the request") ||
    msg.includes("signingrejected") ||
    msg.includes("cancelled") ||
    msg.includes("canceled") ||
    msg.includes("chain") ||
    msg.includes("connector")
  );
}

/**
 * Retries transient Zama Sepolia coprocessor / KMS indexing lag (typically 8-20s after tx confirmation)
 * while immediately aborting on user signing rejection or network mismatches.
 */
export async function retryCoprocessor<T>(
  fn: () => Promise<T>,
  opts?: { attempts?: number; delayMs?: number; onRetry?: (attempt: number, max: number) => void },
): Promise<T> {
  const attempts = opts?.attempts ?? 6;
  const delayMs = opts?.delayMs ?? 3500;
  let lastErr: unknown;

  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (isAbortableError(err) || i === attempts) {
        throw err;
      }
      opts?.onRetry?.(i + 1, attempts);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

export function useVaultList(enabled = true) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });

  return useQuery({
    queryKey: ["deadfall", "vaults", DEADFALL_ADDRESS],
    enabled: Boolean(enabled && publicClient && CONTRACTS_READY),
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

export function useVaultHandles(vaultId: number | null, enabled = true) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });

  return useQuery({
    queryKey: ["deadfall", "vaultHandles", DEADFALL_ADDRESS, vaultId],
    enabled: Boolean(enabled && publicClient && CONTRACTS_READY && vaultId !== null),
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

interface BlockscoutLogItem {
  block_number: number;
  transaction_hash: Hex;
  data: Hex;
  topics: Array<Hex | null>;
}

function appendDecodedEvent(
  byVault: Record<number, VaultActivityEvent[]>,
  seen: Set<string>,
  eventName: string,
  args: Record<string, unknown>,
  blockNumber: bigint,
  txHash: Hex,
) {
  const vid = args.vaultId !== undefined ? Number(args.vaultId as bigint) : undefined;
  if (vid === undefined) return;
  const raidId = args.raidId !== undefined ? Number(args.raidId as bigint) : undefined;
  const dedupeKey = `${vid}:${eventName}:${txHash.toLowerCase()}:${raidId ?? ""}`;
  if (seen.has(dedupeKey)) return;
  seen.add(dedupeKey);

  const list = (byVault[vid] ??= []);
  if (eventName === "VaultCreated") {
    list.push({
      kind: "created",
      blockNumber,
      txHash,
      actor: args.creator as Address | undefined,
      trapHandle: args.trapMaskHandle as Hex | undefined,
      coreHandle: args.coreMaskHandle as Hex | undefined,
    });
  } else if (eventName === "RaidExecuted") {
    list.push({
      kind: "raid",
      blockNumber,
      txHash,
      actor: args.raider as Address | undefined,
      raidId,
      trapHandle: args.updatedTrapMaskHandle as Hex | undefined,
    });
  } else if (eventName === "VaultCrackFinalized") {
    list.push({
      kind: "crackFinalized",
      blockNumber,
      txHash,
      actor: args.winner as Address | undefined,
      raidId,
    });
  } else if (eventName === "VaultExpiryAuditTriggered") {
    list.push({
      kind: "expiryTriggered",
      blockNumber,
      txHash,
      actor: args.triggeredBy as Address | undefined,
    });
  } else if (eventName === "VaultAudited") {
    list.push({
      kind: "audited",
      blockNumber,
      txHash,
    });
  }
}

/**
 * Fetches permanent unpruned contract event history via Blockscout's Sepolia v2 API (decoded locally
 * with viem against DEADFALL_ABI) and merges fresh RPC logs from the latest 4,000 blocks so brand-new
 * raids appear instantaneously and historical mutation chains never expire past RPC pruning windows.
 */
export function useVaultActivity(vaultId: number | null, enabled = true) {
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });

  const query = useQuery({
    queryKey: ["deadfall", "allActivity", DEADFALL_ADDRESS],
    enabled: Boolean(enabled && publicClient && CONTRACTS_READY),
    refetchInterval: 20_000,
    queryFn: async (): Promise<Record<number, VaultActivityEvent[]>> => {
      if (!publicClient) return {};
      const byVault: Record<number, VaultActivityEvent[]> = {};
      const seen = new Set<string>();

      const [bsResult, rpcResult] = await Promise.allSettled([
        // ponytail: cap at 4 Blockscout pages (~200 logs); upgrade to indexed subgraph if volume exceeds 200 events.
        (async (): Promise<BlockscoutLogItem[]> => {
          const all: BlockscoutLogItem[] = [];
          let params: Record<string, string | number> | null = null;
          for (let page = 0; page < 4; page++) {
            const qs = params
              ? `?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`
              : "";
            const r = await fetch(
              `https://eth-sepolia.blockscout.com/api/v2/addresses/${DEADFALL_ADDRESS}/logs${qs}`,
              { headers: { Accept: "application/json" } },
            );
            if (!r.ok) break;
            const json = (await r.json()) as {
              items?: BlockscoutLogItem[];
              next_page_params?: Record<string, string | number> | null;
            };
            if (json.items?.length) all.push(...json.items);
            if (!json.next_page_params) break;
            params = json.next_page_params;
          }
          return all;
        })(),
        (async () => {
          const latest = await publicClient.getBlockNumber();
          const fromBlock = latest > 4_000n ? latest - 4_000n : 0n;
          return publicClient.getContractEvents({
            address: DEADFALL_ADDRESS,
            abi: DEADFALL_ABI,
            fromBlock,
            toBlock: latest,
          });
        })(),
      ]);

      if (bsResult.status === "fulfilled") {
        for (const item of bsResult.value) {
          const topics = item.topics.filter((t): t is Hex => Boolean(t));
          if (topics.length === 0) continue;
          try {
            const decoded = decodeEventLog({
              abi: DEADFALL_ABI,
              data: item.data,
              topics: topics as [Hex, ...Hex[]],
            });
            appendDecodedEvent(
              byVault,
              seen,
              decoded.eventName,
              (decoded.args ?? {}) as Record<string, unknown>,
              BigInt(item.block_number),
              item.transaction_hash,
            );
          } catch {
            // Skip unrelated or non-matching logs
          }
        }
      }

      if (rpcResult.status === "fulfilled") {
        for (const l of rpcResult.value) {
          appendDecodedEvent(
            byVault,
            seen,
            l.eventName,
            (l.args ?? {}) as Record<string, unknown>,
            l.blockNumber,
            l.transactionHash,
          );
        }
      }

      for (const list of Object.values(byVault)) {
        list.sort((a, b) =>
          a.blockNumber === b.blockNumber
            ? (a.raidId ?? -1) - (b.raidId ?? -1)
            : a.blockNumber < b.blockNumber
              ? -1
              : 1,
        );
      }

      return byVault;
    },
  });

  return {
    ...query,
    data: vaultId !== null ? (query.data?.[vaultId] ?? []) : [],
  };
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

function isZamaQueryKey(queryKey: readonly unknown[]): boolean {
  const head = queryKey[0];
  return typeof head === "string" && (head === "zama" || head.startsWith("zama."));
}

export function useRefreshDeadfall() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["deadfall"] });
    void queryClient.invalidateQueries({
      predicate: (q) => isZamaQueryKey(q.queryKey),
    });
  }, [queryClient]);
}

export function useAwaitRefreshDeadfall() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ["deadfall"] }),
      queryClient.invalidateQueries({ predicate: (q) => isZamaQueryKey(q.queryKey) }),
    ]);
  }, [queryClient]);
}

/** Shared 1-click Sepolia dCHIP faucet hook used by TopBar, BreachBoard, and ArchitectStudio. */
export function useDeadfallFaucet() {
  const { address, wrongChain } = useSepoliaWallet();
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const refresh = useRefreshDeadfall();
  const [minting, setMinting] = useState(false);
  const [mintedFlash, setMintedFlash] = useState(false);

  async function claimFaucet() {
    if (!address || wrongChain || !publicClient || !CONTRACTS_READY || minting) return;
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
      await waitForSuccessReceipt(publicClient, hash);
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
  const { address, isConnected, wrongChain } = useSepoliaWallet();
  const refresh = useRefreshDeadfall();
  const ready = Boolean(enabled && isConnected && !wrongChain && CONTRACTS_READY && address);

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
