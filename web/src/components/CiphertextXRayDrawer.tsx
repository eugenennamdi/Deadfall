"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import {
  ArrowSquareOut,
  Check,
  Copy,
  Cpu,
  Eye,
  LockSimple,
  ShieldCheck,
  X,
} from "@phosphor-icons/react";
import {
  CHIP_ADDRESS,
  DEADFALL_ADDRESS,
  etherscanAddressUrl,
  isConfiguredAddress,
  shortHex,
} from "@/lib/contracts";
import { sfx } from "@/lib/sfx";
import type {
  RaidRecordData,
  VaultHandlesData,
  VaultSummaryData,
} from "@/hooks/useDeadfallData";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";

interface CiphertextXRayDrawerProps {
  open: boolean;
  onClose: () => void;
  vault: VaultSummaryData | null;
  handles: VaultHandlesData | null | undefined;
  latestRaid: RaidRecordData | undefined;
  balanceHandle: string | undefined;
}

type AclBadgeKind = "locked" | "wallet" | "public" | "verified";

function AclBadge({ kind }: { kind: AclBadgeKind }) {
  const styles: Record<AclBadgeKind, { cls: string; label: string }> = {
    locked: {
      cls: "bg-amber-500/12 text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.32)_inset]",
      label: "LOCKED · ZERO HUMANS",
    },
    wallet: {
      cls: "bg-sky-500/12 text-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,0.35)_inset]",
      label: "ALLOWED · YOUR WALLET",
    },
    public: {
      cls: "bg-amber-400/15 text-amber-200 shadow-[0_0_0_1px_rgba(251,191,36,0.4)_inset]",
      label: "PUBLICLY DECRYPTABLE",
    },
    verified: {
      cls: "bg-emerald-500/15 text-emerald-300 shadow-[0_0_0_1px_rgba(16,185,129,0.45)_inset]",
      label: "KMS VERIFIED",
    },
  };
  const cfg = styles[kind];
  return (
    <span
      className={`inline-block rounded-md px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

function HandleRow({
  label,
  solidityType,
  handle,
  acl,
}: {
  label: string;
  solidityType: string;
  handle: string;
  acl: AclBadgeKind;
}) {
  const [copied, setCopied] = useState(false);

  function copyHandle() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      sfx.click();
      void navigator.clipboard.writeText(handle);
      setCopied(true);
      toast.success(`Copied ${label} bytes32 handle`);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <div className="rounded-xl bg-[#090D16] p-2.5 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <span className="font-semibold text-slate-200">{label}</span>
          <span className="text-[10px] text-slate-500">{solidityType}</span>
        </div>
        <AclBadge kind={acl} />
      </div>
      <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
        <span className="truncate tabular-nums" title={handle}>
          {shortHex(handle, 12, 8)}
        </span>
        <button
          type="button"
          onClick={copyHandle}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.04] text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] transition-[transform,background-color,color] duration-150 hover:bg-white/[0.1] hover:text-white active:scale-[0.94]"
          title="Copy full bytes32 handle"
        >
          <AnimatePresence mode="wait" initial={false}>
            {copied ? (
              <motion.span
                key="ok"
                initial={{ opacity: 0, scale: 0.25, filter: "blur(3px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.25, filter: "blur(3px)" }}
                transition={{ duration: 0.14 }}
              >
                <Check weight="bold" className="h-3 w-3 text-emerald-400" />
              </motion.span>
            ) : (
              <motion.span
                key="cp"
                initial={{ opacity: 0, scale: 0.25, filter: "blur(3px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.25, filter: "blur(3px)" }}
                transition={{ duration: 0.14 }}
              >
                <Copy className="h-3 w-3" />
              </motion.span>
            )}
          </AnimatePresence>
        </button>
      </div>
    </div>
  );
}

export function CiphertextXRayDrawer({
  open,
  onClose,
  vault,
  handles,
  latestRaid,
  balanceHandle,
}: CiphertextXRayDrawerProps) {
  const boardAcl: AclBadgeKind =
    vault?.status === 3
      ? "verified"
      : vault?.status === 1 || vault?.status === 2
        ? "public"
        : "locked";

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent>
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 shadow-[0_0_0_1px_rgba(56,189,248,0.35)_inset]">
              <Eye weight="fill" className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle className="font-mono text-xs font-bold tracking-[0.14em] text-white uppercase">
                Ciphertext X-Ray
              </SheetTitle>
              <SheetDescription className="font-mono text-[10px] text-slate-500">
                Live Sepolia FHEVM bytes32 handles & ACL state
              </SheetDescription>
            </div>
          </div>
          <SheetClose asChild>
            <button
              type="button"
              onClick={() => sfx.click()}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.04] text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] transition-[transform,background-color,color] duration-150 hover:bg-white/[0.1] hover:text-white active:scale-[0.95]"
            >
              <X weight="bold" className="h-3.5 w-3.5" />
            </button>
          </SheetClose>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {/* Vault Encrypted State */}
          <div>
            <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              <LockSimple weight="bold" className="h-3 w-3 text-amber-400" />
              Vault #{vault ? String(vault.id).padStart(2, "0") : "--"} Ciphertext Handles
            </div>
            {handles ? (
              <div className="space-y-2">
                <HandleRow
                  label="initialTrapMask"
                  solidityType="euint16"
                  handle={handles.initialTrapMask}
                  acl={boardAcl}
                />
                <HandleRow
                  label="trapMask (mutating)"
                  solidityType="euint16"
                  handle={handles.trapMask}
                  acl={boardAcl}
                />
                <HandleRow
                  label="coreMask"
                  solidityType="euint16"
                  handle={handles.coreMask}
                  acl={boardAcl}
                />
                <HandleRow
                  label="potBalance"
                  solidityType="euint64"
                  handle={handles.potBalance}
                  acl="locked"
                />
                <HandleRow
                  label="isCracked"
                  solidityType="ebool"
                  handle={handles.isCracked}
                  acl="locked"
                />
              </div>
            ) : (
              <div className="rounded-xl bg-[#090D16] p-4 font-mono text-[11px] text-slate-500 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
                Select a vault to inspect its live FHE handles.
              </div>
            )}
          </div>

          {/* User Raid Intel Handles */}
          <div>
            <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              <ShieldCheck weight="bold" className="h-3 w-3 text-sky-400" />
              Your Latest Raid Intel Handles
            </div>
            {latestRaid ? (
              <div className="space-y-2">
                <HandleRow
                  label={`raid[${latestRaid.raidId}].won`}
                  solidityType="ebool"
                  handle={latestRaid.won}
                  acl="public"
                />
                <HandleRow
                  label={`raid[${latestRaid.raidId}].intelTraps`}
                  solidityType="euint16"
                  handle={latestRaid.intelTraps}
                  acl="wallet"
                />
                <HandleRow
                  label={`raid[${latestRaid.raidId}].intelSafe`}
                  solidityType="euint16"
                  handle={latestRaid.intelSafe}
                  acl="wallet"
                />
                <HandleRow
                  label={`raid[${latestRaid.raidId}].survivedSteps`}
                  solidityType="euint8"
                  handle={latestRaid.survivedSteps}
                  acl="wallet"
                />
              </div>
            ) : (
              <div className="rounded-xl bg-[#090D16] p-4 font-mono text-[11px] text-slate-500 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
                Execute a raid on this vault to see your selective{" "}
                <code className="text-sky-300">FHE.allow</code> handles live.
              </div>
            )}
          </div>

          {balanceHandle && (
            <div>
              <div className="mb-2 font-mono text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                ERC-7984 dCHIP Balance Handle
              </div>
              <HandleRow
                label="confidentialBalanceOf"
                solidityType="euint64"
                handle={balanceHandle}
                acl="wallet"
              />
            </div>
          )}

          {/* Measured HCU Budget */}
          <div className="rounded-xl bg-emerald-500/[0.07] p-3.5 shadow-[0_0_0_1px_rgba(16,185,129,0.28)_inset]">
            <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider text-emerald-300 uppercase">
              <Cpu weight="bold" className="h-3.5 w-3.5" />
              Measured FHEVM HCU Budget
            </div>
            <div className="space-y-1.5 font-mono text-[10px] text-slate-300 tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-400">createGenesisVault</span>
                <span>2.18M global · 0.37M depth</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">createArchitectVault</span>
                <span>3.13M global · 0.38M depth</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">raidVault (4-step)</span>
                <span className="font-bold text-emerald-300">6.64M / 20M · 1.57M / 5M</span>
              </div>
            </div>
          </div>

          {/* Verified Sepolia Etherscan Links */}
          <div className="space-y-2 border-t border-white/[0.08] pt-3">
            <div className="font-mono text-[10px] font-bold tracking-wider text-slate-500 uppercase">
              Verified Sepolia Contracts
            </div>
            {isConfiguredAddress(DEADFALL_ADDRESS) && (
              <>
                <a
                  href={`${etherscanAddressUrl(DEADFALL_ADDRESS)}#code`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-xl bg-[#111725] px-3 py-2.5 font-mono text-[11px] text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] transition-[background-color,color] duration-150 hover:bg-[#172034] hover:text-sky-300"
                >
                  <span>Deadfall.sol ({shortHex(DEADFALL_ADDRESS, 6, 4)})</span>
                  <ArrowSquareOut className="h-3.5 w-3.5" />
                </a>
                <a
                  href={`${etherscanAddressUrl(CHIP_ADDRESS)}#code`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-xl bg-[#111725] px-3 py-2.5 font-mono text-[11px] text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] transition-[background-color,color] duration-150 hover:bg-[#172034] hover:text-sky-300"
                >
                  <span>DeadfallChip.sol ({shortHex(CHIP_ADDRESS, 6, 4)})</span>
                  <ArrowSquareOut className="h-3.5 w-3.5" />
                </a>
              </>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
