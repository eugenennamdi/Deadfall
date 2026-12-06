"use client";

import { useState } from "react";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import { useDecryptPublicValues } from "@zama-fhe/react-sdk";
import type { Hex } from "viem";
import { toast } from "sonner";
import { Check, LockOpen, ShieldCheck, SpinnerGap } from "@phosphor-icons/react";
import {
  DEADFALL_ABI,
  DEADFALL_ADDRESS,
  SEPOLIA_CHAIN_ID,
  etherscanTxUrl,
  shortHex,
} from "@/lib/contracts";
import { formatMaskHex, maskToTiles, tileCoord } from "@/lib/grid";
import { sfx } from "@/lib/sfx";
import {
  useRefreshDeadfall,
  type RaidRecordData,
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
  winningRaid?: RaidRecordData;
}

export function FairnessAuditModal({
  open,
  onClose,
  vault,
  handles,
  winningRaid,
}: FairnessAuditModalProps) {
  const { isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const decryptPublic = useDecryptPublicValues();
  const refresh = useRefreshDeadfall();

  const [busy, setBusy] = useState(false);

  if (!vault) return null;

  const wrongChain = isConnected && chainId !== SEPOLIA_CHAIN_ID;
  const canWrite = isConnected && !wrongChain;

  const isAudited = vault.status === 3;
  const isPendingAudit = vault.status === 1 || vault.status === 2;
  const needsFinalizeCrack = vault.status === 0 && Boolean(winningRaid);

  async function handleFinalizeCrack() {
    if (!vault || !winningRaid || !publicClient) return;
    sfx.click();
    setBusy(true);
    const toastId = toast.loading("Fetching KMS public decryption proof for raid.won...");
    try {
      const res = await decryptPublic.mutateAsync([winningRaid.won]);
      const clearWon = Boolean(res.clearValues[winningRaid.won]);
      if (!clearWon) throw new Error("KMS decrypted raid.won as false.");

      toast.loading("Submitting FHE.checkSignatures proof to finalizeCrack...", { id: toastId });
      const hash = await writeContractAsync({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "finalizeCrack",
        args: [BigInt(vault.id), BigInt(winningRaid.raidId), clearWon, res.decryptionProof],
        chainId: SEPOLIA_CHAIN_ID,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      sfx.intelSafe();
      toast.success("Crack finalized. Board handles unlocked for fairness verification.", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Finalize crack failed.", {
        id: toastId,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyBoardAudit() {
    if (!vault || !handles || !publicClient) return;
    sfx.click();
    setBusy(true);
    const toastId = toast.loading(
      "Fetching KMS signatures for [initialTraps, remainingTraps, core]...",
    );
    try {
      const orderedHandles: Hex[] = [
        handles.initialTrapMask,
        handles.trapMask,
        handles.coreMask,
      ];
      const res = await decryptPublic.mutateAsync(orderedHandles);

      const clearInitial = Number(res.clearValues[handles.initialTrapMask] ?? 0n);
      const clearRemaining = Number(res.clearValues[handles.trapMask] ?? 0n);
      const clearCore = Number(res.clearValues[handles.coreMask] ?? 0n);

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
      await publicClient.waitForTransactionReceipt({ hash });
      sfx.coreVictory();
      toast.success("Cryptographic fairness proof permanently verified on Sepolia.", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      refresh();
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
              <DialogDescription className="font-mono text-[11px] text-[#7D8796]">
                Threshold KMS reveal verified on-chain via{" "}
                <code className="text-[#22B573]">FHE.checkSignatures</code>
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
                      "bg-[#10141C] text-[#4C5566] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]";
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
                        <span className="absolute top-1 left-1.5 font-mono text-[8px] opacity-75">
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
                  <div className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#22B573]/14 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-[#22B573] uppercase shadow-[0_0_0_1px_rgba(34,181,115,0.38)_inset]">
                    <Check weight="bold" className="h-3.5 w-3.5" />
                    KMS Signature Verified On-Chain
                  </div>

                  <div className="divide-y divide-white/[0.06] border-y border-white/[0.08] text-[11px] tabular-nums">
                    <div className="flex justify-between gap-2 py-2">
                      <span className="text-[#7D8796]">Proven Core</span>
                      <span className="font-semibold text-[#22B573]">
                        {maskToTiles(vault.revealedCore).map(tileCoord).join(", ")} (
                        {formatMaskHex(vault.revealedCore)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-2">
                      <span className="text-[#7D8796]">Original Traps</span>
                      <span className="text-[#D5DDE8]">
                        {maskToTiles(vault.revealedInitialTraps).map(tileCoord).join(", ") || "None"}{" "}
                        ({formatMaskHex(vault.revealedInitialTraps)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-2">
                      <span className="text-[#7D8796]">Disarmed in Raids</span>
                      <span className="font-semibold text-[#E5A00D]">
                        {maskToTiles(disarmedMask).map(tileCoord).join(", ") || "None"} (
                        {formatMaskHex(disarmedMask)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 py-2">
                      <span className="text-[#7D8796]">Remaining Armed</span>
                      <span className="font-semibold text-[#E04646]">
                        {maskToTiles(vault.revealedRemainingTraps).map(tileCoord).join(", ") ||
                          "None"}{" "}
                        ({formatMaskHex(vault.revealedRemainingTraps)})
                      </span>
                    </div>
                    {vault.publicWinner !== "0x0000000000000000000000000000000000000000" && (
                      <div className="flex justify-between gap-2 py-2">
                        <span className="text-[#7D8796]">Cracked By</span>
                        <span className="text-[#22B573]">
                          {shortHex(vault.publicWinner, 6, 4)} (Raid #{vault.winningRaidId})
                        </span>
                      </div>
                    )}
                  </div>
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
                {needsFinalizeCrack && (
                  <button
                    type="button"
                    onClick={handleFinalizeCrack}
                    disabled={!canWrite || busy}
                    className="chamfer-sm mt-3 inline-flex h-9 w-full items-center justify-center gap-2 bg-[#22B573] px-4 font-display text-[11px] font-bold tracking-[0.12em] text-[#07090C] uppercase transition-[transform,background-color] duration-150 hover:bg-[#2BC781] active:scale-[0.97] disabled:opacity-40"
                  >
                    {busy && <SpinnerGap className="h-3.5 w-3.5 animate-spin" />}
                    {!isConnected
                      ? "Connect Wallet"
                      : wrongChain
                        ? "Switch to Sepolia"
                        : "Finalize Crack"}
                  </button>
                )}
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
                  disabled={!isPendingAudit || !canWrite || busy}
                  className="chamfer-sm mt-3 inline-flex h-9 w-full items-center justify-center gap-2 bg-[#E5A00D] px-4 font-display text-[11px] font-bold tracking-[0.12em] text-[#07090C] uppercase transition-[transform,background-color] duration-150 hover:bg-[#F0B429] active:scale-[0.97] disabled:opacity-40"
                >
                  {busy && <SpinnerGap className="h-3.5 w-3.5 animate-spin" />}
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
