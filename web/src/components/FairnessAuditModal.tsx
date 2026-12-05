"use client";

import { useState } from "react";
import { usePublicClient, useWriteContract } from "wagmi";
import { useDecryptPublicValues } from "@zama-fhe/react-sdk";
import type { Hex } from "viem";
import { toast } from "sonner";
import {
  CheckCircle,
  LockOpen,
  ShieldCheck,
  Skull,
  Sparkle,
  SpinnerGap,
  Trophy,
  WarningOctagon,
} from "@phosphor-icons/react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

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
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const decryptPublic = useDecryptPublicValues();
  const refresh = useRefreshDeadfall();

  const [busy, setBusy] = useState(false);

  if (!vault) return null;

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
      toast.success("Crack finalized! Board handles unlocked for fairness verification.", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Finalize crack failed", {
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
      toast.success("Cryptographic fairness proof permanently verified on Sepolia!", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Audit verification failed", {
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
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 shadow-[0_0_0_1px_rgba(16,185,129,0.35)_inset]">
              <ShieldCheck weight="fill" className="h-4.5 w-4.5" />
            </div>
            <div>
              <DialogTitle className="font-sans text-base font-bold tracking-[-0.01em] text-white">
                Cryptographic Fairness Audit — VAULT #{String(vault.id).padStart(2, "0")}
              </DialogTitle>
              <DialogDescription className="font-mono text-[11px] text-slate-400">
                Threshold KMS reveal proven on-chain via{" "}
                <code className="text-emerald-300">FHE.checkSignatures</code>
              </DialogDescription>
            </div>
          </div>
        </div>

        <div className="p-5">
          {isAudited ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[260px_1fr]">
              {/* Verified 4x4 Truth Map */}
              <div className="aspect-square rounded-xl bg-[#080B12] p-2 shadow-[0_0_0_1px_rgba(16,185,129,0.4)_inset]">
                <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-1.5">
                  {Array.from({ length: 16 }, (_, tile) => {
                    const isCore = (vault.revealedCore & (1 << tile)) !== 0;
                    const isArmed = (vault.revealedRemainingTraps & (1 << tile)) !== 0;
                    const isDisarmed = (disarmedMask & (1 << tile)) !== 0;

                    let cls =
                      "bg-[#121825] text-slate-600 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]";
                    if (isCore)
                      cls =
                        "bg-emerald-500/20 text-emerald-300 shadow-[0_0_0_1.5px_rgba(16,185,129,0.8)_inset]";
                    else if (isArmed)
                      cls =
                        "bg-rose-500/20 text-rose-400 shadow-[0_0_0_1.5px_rgba(244,63,94,0.75)_inset]";
                    else if (isDisarmed)
                      cls =
                        "bg-amber-500/16 text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.65)_inset]";

                    return (
                      <div
                        key={tile}
                        className={`relative flex flex-col items-center justify-center rounded-[7px] ${cls}`}
                      >
                        <span className="absolute top-1 left-1.5 font-mono text-[8px] opacity-75">
                          {tileCoord(tile)}
                        </span>
                        {isCore ? (
                          <Trophy weight="fill" className="h-4 w-4" />
                        ) : isArmed ? (
                          <Skull weight="fill" className="h-4 w-4" />
                        ) : isDisarmed ? (
                          <WarningOctagon weight="duotone" className="h-4 w-4" />
                        ) : (
                          <span className="font-mono text-[8px]">SAFE</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cryptographic Proof Breakdown */}
              <div className="flex flex-col justify-between gap-3 font-mono text-xs">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 shadow-[0_0_0_1px_rgba(16,185,129,0.4)_inset]">
                    <CheckCircle weight="fill" className="h-3.5 w-3.5" />
                    KMS SIGNATURE VERIFIED ON-CHAIN
                  </div>

                  <div className="space-y-2 rounded-xl bg-[#0A0E16] p-3.5 text-[11px] tabular-nums shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Proven Core</span>
                      <span className="font-bold text-emerald-300">
                        {maskToTiles(vault.revealedCore).map(tileCoord).join(", ")} (
                        {formatMaskHex(vault.revealedCore)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Original Traps</span>
                      <span className="text-slate-200">
                        {maskToTiles(vault.revealedInitialTraps).map(tileCoord).join(", ") || "None"}{" "}
                        ({formatMaskHex(vault.revealedInitialTraps)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Disarmed in Raids</span>
                      <span className="font-semibold text-amber-300">
                        {maskToTiles(disarmedMask).map(tileCoord).join(", ") || "None"} (
                        {formatMaskHex(disarmedMask)})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Remaining Armed</span>
                      <span className="font-semibold text-rose-400">
                        {maskToTiles(vault.revealedRemainingTraps).map(tileCoord).join(", ") ||
                          "None"}{" "}
                        ({formatMaskHex(vault.revealedRemainingTraps)})
                      </span>
                    </div>
                    {vault.publicWinner !== "0x0000000000000000000000000000000000000000" && (
                      <div className="flex justify-between gap-2 border-t border-white/[0.06] pt-2">
                        <span className="text-slate-400">Cracked By</span>
                        <span className="text-emerald-300">
                          {shortHex(vault.publicWinner, 6, 4)} (Raid #{vault.winningRaidId})
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 text-[10px] text-slate-400">
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Trophy weight="fill" className="h-3 w-3" /> Core
                  </span>
                  <span className="inline-flex items-center gap-1 text-rose-400">
                    <Skull weight="fill" className="h-3 w-3" /> Armed Trap
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <WarningOctagon weight="duotone" className="h-3 w-3" /> Disarmed Trap
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div
                className={`rounded-xl p-4 ${
                  isPendingAudit
                    ? "bg-emerald-500/10 shadow-[0_0_0_1px_rgba(16,185,129,0.4)_inset]"
                    : "bg-sky-500/10 shadow-[0_0_0_1px_rgba(56,189,248,0.4)_inset]"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs font-bold">
                  <span className="text-slate-100">STEP 1 · UNLOCK BOARD</span>
                  {isPendingAudit ? (
                    <CheckCircle weight="fill" className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <LockOpen className="h-4 w-4 text-sky-400" />
                  )}
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                  {isPendingAudit
                    ? "Vault settled. Board handles are marked publicly decryptable."
                    : "Submit the KMS public decryption proof of raid.won to call finalizeCrack."}
                </p>
                {needsFinalizeCrack && (
                  <Button
                    variant="emerald"
                    size="md"
                    onClick={handleFinalizeCrack}
                    disabled={busy}
                    className="mt-3 w-full"
                  >
                    {busy ? (
                      <SpinnerGap className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkle weight="fill" className="h-3.5 w-3.5" />
                    )}
                    Finalize Crack
                  </Button>
                )}
              </div>

              <div
                className={`rounded-xl p-4 ${
                  isPendingAudit
                    ? "bg-amber-500/10 shadow-[0_0_0_1px_rgba(245,158,11,0.45)_inset]"
                    : "bg-[#0A0E16] opacity-55 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs font-bold">
                  <span className="text-slate-100">STEP 2 · VERIFY TRUTH MAP</span>
                  <ShieldCheck className="h-4 w-4 text-amber-300" />
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                  Public-decrypt [initialTrapMask, trapMask, coreMask] via Zama KMS and store proven cleartexts on-chain.
                </p>
                <Button
                  variant="amber"
                  size="md"
                  onClick={handleVerifyBoardAudit}
                  disabled={!isPendingAudit || busy}
                  className="mt-3 w-full"
                >
                  {busy ? (
                    <SpinnerGap className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck weight="bold" className="h-3.5 w-3.5" />
                  )}
                  Verify Board On-Chain
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
