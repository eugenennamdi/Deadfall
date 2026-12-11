"use client";

import { useState } from "react";
import { usePublicClient, useWriteContract } from "wagmi";
import { useDecryptPublicValues } from "@zama-fhe/react-sdk";
import type { Hex } from "viem";
import { toast } from "sonner";
import {
  ArrowSquareOut,
  Check,
  LockOpen,
  MagnifyingGlass,
  ShieldCheck,
  SpinnerGap,
} from "@phosphor-icons/react";
import {
  DEADFALL_ABI,
  DEADFALL_ADDRESS,
  SEPOLIA_CHAIN_ID,
  ZERO_ADDRESS,
  etherscanTxUrl,
  shortHex,
} from "@/lib/contracts";
import { formatMaskHex, maskToTiles, tileCoord } from "@/lib/grid";
import { sfx } from "@/lib/sfx";
import {
  retryCoprocessor,
  useAwaitRefreshDeadfall,
  useSepoliaWallet,
  waitForSuccessReceipt,
  type RaidRecordData,
  type VaultActivityEvent,
  type VaultHandlesData,
  type VaultSummaryData,
} from "@/hooks/useDeadfallData";
import { DeadfallTrapIcon, VaultCoreIcon } from "@/components/BrandAssets";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

interface FairnessAuditModalProps {
  open: boolean;
  onClose: () => void;
  vault: VaultSummaryData | null;
  handles: VaultHandlesData | null | undefined;
  activity: VaultActivityEvent[];
  winningRaid?: RaidRecordData;
  onOpenWalletModal: () => void;
}

export function FairnessAuditModal({
  open,
  onClose,
  vault,
  handles,
  activity,
  winningRaid,
  onOpenWalletModal,
}: FairnessAuditModalProps) {
  const { isConnected, wrongChain, switchToSepolia, isSwitching } = useSepoliaWallet();
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const decryptPublic = useDecryptPublicValues();
  const awaitRefresh = useAwaitRefreshDeadfall();

  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [discoveredWinRaid, setDiscoveredWinRaid] = useState<RaidRecordData | null>(null);

  if (!vault) return null;

  const effectiveWinningRaid =
    winningRaid ?? (discoveredWinRaid?.vaultId === vault.id ? discoveredWinRaid : undefined);

  const isAudited = vault.status === 3;
  const isPendingAudit = vault.status === 1 || vault.status === 2;
  const hasWinner = vault.publicWinner.toLowerCase() !== ZERO_ADDRESS;
  const needsFinalizeCrack = Boolean(effectiveWinningRaid) && !hasWinner;
  const canScanForAbandonedCrack =
    !hasWinner && !effectiveWinningRaid && vault.raidCount > 0 && vault.status !== 1;

  const auditTx = activity.find((e) => e.kind === "audited")?.txHash;
  const crackTx = activity.find((e) => e.kind === "crackFinalized")?.txHash;
  const expiryTx = activity.find((e) => e.kind === "expiryTriggered")?.txHash;

  async function handleScanRaidsForCrack() {
    if (!vault || !publicClient || vault.raidCount === 0) return;
    sfx.click();
    setScanning(true);
    const toastId = toast.loading("Scanning recent raids via Zama KMS public decrypt...");
    try {
      const start = Math.max(0, vault.raidCount - 10);
      const count = vault.raidCount - start;
      const calls = Array.from({ length: count }, (_, idx) => ({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "getRaidRecord" as const,
        args: [BigInt(vault.id), BigInt(start + idx)] as const,
      }));
      const records = await publicClient.multicall({ contracts: calls, allowFailure: false });
      const wonHandles = records.map((r) => r.won);
      const res = await retryCoprocessor(
        () => decryptPublic.mutateAsync(wonHandles),
        {
          onRetry: (a, m) =>
            toast.loading(`Waiting for Sepolia KMS (${a}/${m})...`, { id: toastId }),
        },
      );

      const winnerIdx = records.findIndex((r) => Boolean(res.clearValues[r.won]));
      if (winnerIdx >= 0) {
        const r = records[winnerIdx]!;
        setDiscoveredWinRaid({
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
        });
        sfx.intelSafe();
        toast.success(`Winning Raid #${Number(r.raidId)} found! Ready to finalize.`, {
          id: toastId,
        });
      } else {
        toast.info(`Scanned ${records.length} recent raids — vault is still uncracked.`, {
          id: toastId,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Raid scan failed.", {
        id: toastId,
      });
    } finally {
      setScanning(false);
    }
  }

  async function handleFinalizeCrack() {
    if (!isConnected) {
      onOpenWalletModal();
      return;
    }
    if (wrongChain) {
      switchToSepolia();
      return;
    }
    if (!vault || !effectiveWinningRaid || !publicClient) return;
    sfx.click();
    setBusy(true);
    const toastId = toast.loading("Fetching KMS public decryption proof for raid.won...");
    try {
      const res = await retryCoprocessor(
        () => decryptPublic.mutateAsync([effectiveWinningRaid.won]),
        {
          onRetry: (a, m) =>
            toast.loading(`Waiting for Sepolia KMS proof (${a}/${m})...`, { id: toastId }),
        },
      );
      const rawVal = res.clearValues[effectiveWinningRaid.won];
      if (rawVal === undefined) throw new Error("KMS response missing raid.won handle.");
      const clearWon = Boolean(rawVal);
      if (!clearWon) throw new Error("KMS decrypted raid.won as false.");

      toast.loading("Submitting FHE.checkSignatures proof to finalizeCrack...", { id: toastId });
      const hash = await writeContractAsync({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "finalizeCrack",
        args: [
          BigInt(vault.id),
          BigInt(effectiveWinningRaid.raidId),
          clearWon,
          res.decryptionProof,
        ],
        chainId: SEPOLIA_CHAIN_ID,
      });
      await waitForSuccessReceipt(publicClient, hash);
      await awaitRefresh();
      sfx.intelSafe();
      toast.success("Crack finalized. Board handles unlocked for fairness verification.", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Finalize crack failed.", {
        id: toastId,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyBoardAudit() {
    if (!isConnected) {
      onOpenWalletModal();
      return;
    }
    if (wrongChain) {
      switchToSepolia();
      return;
    }
    if (!vault || !handles || !publicClient) return;
    sfx.click();
    setBusy(true);
    const sameTrapHandle =
      handles.initialTrapMask.toLowerCase() === handles.trapMask.toLowerCase();
    const orderedHandles: Hex[] = sameTrapHandle
      ? [handles.initialTrapMask, handles.coreMask]
      : [handles.initialTrapMask, handles.trapMask, handles.coreMask];

    const toastId = toast.loading(
      sameTrapHandle
        ? "Fetching deduplicated 2-handle KMS signatures [traps, core]..."
        : "Fetching KMS signatures for [initialTraps, remainingTraps, core]...",
    );
    try {
      const res = await retryCoprocessor(
        () => decryptPublic.mutateAsync(orderedHandles),
        {
          onRetry: (a, m) =>
            toast.loading(`Waiting for Sepolia KMS signatures (${a}/${m})...`, { id: toastId }),
        },
      );

      const rawInitial = res.clearValues[handles.initialTrapMask];
      const rawRemaining = sameTrapHandle ? rawInitial : res.clearValues[handles.trapMask];
      const rawCore = res.clearValues[handles.coreMask];
      if (rawInitial === undefined || rawRemaining === undefined || rawCore === undefined) {
        throw new Error("KMS decryption response missing one or more board handles.");
      }

      const clearInitial = Number(rawInitial);
      const clearRemaining = Number(rawRemaining);
      const clearCore = Number(rawCore);

      toast.loading("Verifying KMS threshold proof on-chain (FHE.checkSignatures)...", {
        id: toastId,
      });
      const hash = await writeContractAsync({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "verifyVaultAudit",
        args: [
          BigInt(vault.id),
          clearInitial,
          clearRemaining,
          clearCore,
          res.decryptionProof,
        ],
        chainId: SEPOLIA_CHAIN_ID,
      });
      await waitForSuccessReceipt(publicClient, hash);
      await awaitRefresh();
      sfx.coreVictory();
      toast.success("Cryptographic fairness proof permanently verified on Sepolia.", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Audit verification failed.", {
        id: toastId,
      });
    } finally {
      setBusy(false);
    }
  }

  const disarmedMask = isAudited
    ? vault.revealedInitialTraps & ~vault.revealedRemainingTraps
    : 0;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl">
        <div className="border-b border-white/[0.08] px-5 py-4 pr-12">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-[2px] bg-[#22B573]/14 text-[#22B573] shadow-[0_0_0_1px_rgba(34,181,115,0.35)_inset]">
              <ShieldCheck weight="fill" className="h-4.5 w-4.5" />
            </div>
            <div>
              <DialogTitle className="font-display text-base font-bold tracking-[0.08em] text-[#F1F4F8] uppercase">
                Fairness Audit · Vault {String(vault.id + 1).padStart(2, "0")}
              </DialogTitle>
              <DialogDescription className="font-mono text-[11px] text-[#8B95A5]">
                {vault.mode === 0 ? "Genesis On-Chain FHE RNG" : "Architect Encrypted Board"} ·
                Verified via <code className="text-[#22B573]">FHE.checkSignatures</code>
              </DialogDescription>
            </div>
          </div>
        </div>

        <div className="p-5">
          {isAudited ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[260px_1fr]">
              {/* Verified 4x4 Truth Map */}
              <div className="aspect-square rounded-[2px] bg-[#07090C] p-2 shadow-[0_0_0_1px_rgba(34,181,115,0.38)_inset]">
                <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-1.5">
                  {Array.from({ length: 16 }, (_, tile) => {
                    const isCore = (vault.revealedCore & (1 << tile)) !== 0;
                    const isArmed = (vault.revealedRemainingTraps & (1 << tile)) !== 0;
                    const isDisarmed = (disarmedMask & (1 << tile)) !== 0;

                    let cls =
                      "bg-[#10141C] text-[#7D8796] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]";
                    if (isCore)
                      cls =
                        "bg-[#22B573]/20 text-[#22B573] shadow-[0_0_0_1.5px_rgba(34,181,115,0.8)_inset]";
                    else if (isArmed)
                      cls =
                        "bg-[#E04646]/20 text-[#E04646] shadow-[0_0_0_1.5px_rgba(224,70,70,0.78)_inset]";
                    else if (isDisarmed)
                      cls =
                        "bg-[#E5A00D]/16 text-[#E5A00D] shadow-[0_0_0_1px_rgba(229,160,13,0.6)_inset]";

                    return (
                      <div
                        key={tile}
                        className={`relative flex flex-col items-center justify-center rounded-[2px] ${cls}`}
                      >
                        <span className="absolute top-1 left-1.5 font-mono text-[8px] opacity-80">
                          {tileCoord(tile)}
                        </span>
                        {isCore ? (
                          <VaultCoreIcon className="h-4.5 w-4.5" />
                        ) : isArmed ? (
                          <DeadfallTrapIcon state="armed" className="h-4.5 w-4.5" />
                        ) : isDisarmed ? (
                          <DeadfallTrapIcon state="disarmed" className="h-4.5 w-4.5" />
                        ) : (
                          <span className="font-mono text-[8px] uppercase">Clear</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cryptographic Proof Breakdown */}
              <div className="flex flex-col justify-between gap-3 font-mono text-xs">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#22B573]/14 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-[#22B573] uppercase shadow-[0_0_0_1px_rgba(34,181,115,0.38)_inset]">
                      <Check weight="bold" className="h-3.5 w-3.5" />
                      KMS Signature Verified On-Chain
                    </span>
                    <span className="rounded-[2px] bg-[#121721] px-2 py-1 text-[10px] text-[#B8C2D1] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset]">
                      {hasWinner ? "Cracked" : "Expired"}
                    </span>
                  </div>

                  <div className="divide-y divide-white/[0.06] border-y border-white/[0.08] text-[11px] tabular-nums">
                    <div className="flex justify-between gap-2 py-2">
                      <span className="text-[#8B95A5]">Proven Core</span>
                      <span className="font-semibold text-[#22B573]">
                        {maskToTiles(vault.revealedCore).map(tileCoord).join(", ")} (
                        {formatMaskHex(vault.revealedCore)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-2">
                      <span className="text-[#8B95A5]">Original Traps</span>
                      <span className="text-[#D5DDE8]">
                        {maskToTiles(vault.revealedInitialTraps).map(tileCoord).join(", ") || "None"}{" "}
                        ({formatMaskHex(vault.revealedInitialTraps)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-2">
                      <span className="text-[#8B95A5]">Disarmed in Raids</span>
                      <span className="font-semibold text-[#E5A00D]">
                        {maskToTiles(disarmedMask).map(tileCoord).join(", ") || "None"} (
                        {formatMaskHex(disarmedMask)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-2">
                      <span className="text-[#8B95A5]">Remaining Armed</span>
                      <span className="font-semibold text-[#E04646]">
                        {maskToTiles(vault.revealedRemainingTraps).map(tileCoord).join(", ") ||
                          "None"}{" "}
                        ({formatMaskHex(vault.revealedRemainingTraps)})
                      </span>
                    </div>
                    {hasWinner && (
                      <div className="flex justify-between gap-2 py-2">
                        <span className="text-[#8B95A5]">Cracked By</span>
                        <span className="text-[#22B573]">
                          {shortHex(vault.publicWinner, 6, 4)} (Raid #{vault.winningRaidId})
                        </span>
                      </div>
                    )}
                  </div>

                  {(crackTx || expiryTx || auditTx) && (
                    <div className="flex flex-wrap gap-2 text-[10px]">
                      {crackTx && (
                        <a
                          href={etherscanTxUrl(crackTx)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-[2px] bg-[#121721] px-2.5 py-1 text-[#C4CDD8] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] hover:text-[#E5A00D]"
                        >
                          finalizeCrack Tx
                          <ArrowSquareOut className="h-3 w-3" />
                        </a>
                      )}
                      {expiryTx && (
                        <a
                          href={etherscanTxUrl(expiryTx)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-[2px] bg-[#121721] px-2.5 py-1 text-[#C4CDD8] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] hover:text-[#E5A00D]"
                        >
                          triggerExpiryAudit Tx
                          <ArrowSquareOut className="h-3 w-3" />
                        </a>
                      )}
                      {auditTx && (
                        <a
                          href={etherscanTxUrl(auditTx)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-[2px] bg-[#121721] px-2.5 py-1 text-[#22B573] shadow-[0_0_0_1px_rgba(34,181,115,0.28)_inset] hover:text-[#4ADE9D]"
                        >
                          verifyVaultAudit Tx
                          <ArrowSquareOut className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-3.5 text-[10px] text-[#8B95A5]">
                  <span className="inline-flex items-center gap-1 text-[#22B573]">
                    <VaultCoreIcon className="h-3.5 w-3.5" /> Core
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#E04646]">
                    <DeadfallTrapIcon state="armed" className="h-3.5 w-3.5" /> Armed Trap
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#E5A00D]">
                    <DeadfallTrapIcon state="disarmed" className="h-3.5 w-3.5" /> Disarmed
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div
                className={`rounded-[2px] p-4 ${
                  isPendingAudit
                    ? "bg-[#22B573]/10 shadow-[0_0_0_1px_rgba(34,181,115,0.38)_inset]"
                    : "bg-[#121721] shadow-[0_0_0_1px_rgba(241,244,248,0.12)_inset]"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs font-semibold">
                  <span className="text-[#F1F4F8]">Step 1 · Unlock Board</span>
                  {isPendingAudit ? (
                    <Check weight="bold" className="h-4 w-4 text-[#22B573]" />
                  ) : (
                    <LockOpen className="h-4 w-4 text-[#E5A00D]" />
                  )}
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-[#8B95A5]">
                  {isPendingAudit
                    ? "Vault settled. Board handles are marked publicly decryptable."
                    : "Submit the KMS public decryption proof of raid.won to call finalizeCrack."}
                </p>
                {needsFinalizeCrack ? (
                  <button
                    type="button"
                    onClick={handleFinalizeCrack}
                    disabled={busy || isSwitching}
                    className="chamfer-sm mt-3 inline-flex h-9 w-full items-center justify-center gap-2 bg-[#22B573] px-4 font-display text-[11px] font-bold tracking-[0.12em] text-[#07090C] uppercase transition-[transform,background-color] duration-150 hover:bg-[#2BC781] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1F4F8] focus-visible:ring-inset active:scale-[0.97] disabled:opacity-40"
                  >
                    {(busy || isSwitching) && <SpinnerGap className="h-3.5 w-3.5 animate-spin" />}
                    {!isConnected
                      ? "Connect Wallet"
                      : wrongChain
                        ? "Switch to Sepolia"
                        : "Finalize Crack"}
                  </button>
                ) : canScanForAbandonedCrack ? (
                  <button
                    type="button"
                    onClick={handleScanRaidsForCrack}
                    disabled={scanning || busy}
                    className="chamfer-sm mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 bg-[#18202D] px-3 font-mono text-[10px] font-semibold tracking-wider text-[#F1F4F8] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.14)_inset] hover:bg-[#1F293A] disabled:opacity-40"
                  >
                    {scanning ? (
                      <SpinnerGap className="h-3.5 w-3.5 animate-spin text-[#E5A00D]" />
                    ) : (
                      <MagnifyingGlass weight="bold" className="h-3.5 w-3.5 text-[#E5A00D]" />
                    )}
                    {scanning ? "Scanning KMS..." : "Scan Raids for Crack"}
                  </button>
                ) : null}
              </div>

              <div
                className={`rounded-[2px] p-4 ${
                  isPendingAudit
                    ? "bg-[#E5A00D]/10 shadow-[0_0_0_1px_rgba(229,160,13,0.42)_inset]"
                    : "bg-[#080B10] opacity-55 shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs font-semibold">
                  <span className="text-[#F1F4F8]">Step 2 · Verify Truth Map</span>
                  <ShieldCheck className="h-4 w-4 text-[#E5A00D]" />
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-[#8B95A5]">
                  Public-decrypt [initialTrapMask, trapMask, coreMask] via Zama KMS and record
                  proven cleartexts on-chain.
                </p>
                <button
                  type="button"
                  onClick={handleVerifyBoardAudit}
                  disabled={!isPendingAudit || busy || isSwitching}
                  className="chamfer-sm mt-3 inline-flex h-9 w-full items-center justify-center gap-2 bg-[#E5A00D] px-4 font-display text-[11px] font-bold tracking-[0.12em] text-[#07090C] uppercase transition-[transform,background-color] duration-150 hover:bg-[#F0B429] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1F4F8] focus-visible:ring-inset active:scale-[0.97] disabled:opacity-40"
                >
                  {(busy || isSwitching) && <SpinnerGap className="h-3.5 w-3.5 animate-spin" />}
                  {!isConnected
                    ? "Connect Wallet"
                    : wrongChain
                      ? "Switch to Sepolia"
                      : "Verify Board On-Chain"}
                </button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
