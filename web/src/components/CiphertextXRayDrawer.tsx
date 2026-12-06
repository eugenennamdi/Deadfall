"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowSquareOut, Check, Copy, Eye, X } from "@phosphor-icons/react";
import {
  CHIP_ADDRESS,
  CONTRACTS_READY,
  DEADFALL_ADDRESS,
  etherscanAddressUrl,
  etherscanTxUrl,
  shortHex,
} from "@/lib/contracts";
import { sfx } from "@/lib/sfx";
import type {
  RaidRecordData,
  VaultActivityEvent,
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
  activity: VaultActivityEvent[];
  latestRaid: RaidRecordData | undefined;
  balanceHandle: string | undefined;
}

type AclBadgeKind = "locked" | "wallet" | "public" | "verified";

function AclBadge({ kind }: { kind: AclBadgeKind }) {
  const styles: Record<AclBadgeKind, { cls: string; label: string }> = {
    locked: {
      cls: "bg-[#E5A00D]/12 text-[#E5A00D] shadow-[0_0_0_1px_rgba(229,160,13,0.34)_inset]",
      label: "Locked · Contract Only",
    },
    wallet: {
      cls: "bg-white/[0.06] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(241,244,248,0.18)_inset]",
      label: "Allowed · Your Wallet",
    },
    public: {
      cls: "bg-[#E5A00D]/16 text-[#F5CA5C] shadow-[0_0_0_1px_rgba(229,160,13,0.42)_inset]",
      label: "Publicly Decryptable",
    },
    verified: {
      cls: "bg-[#22B573]/14 text-[#22B573] shadow-[0_0_0_1px_rgba(34,181,115,0.4)_inset]",
      label: "KMS Verified",
    },
  };
  const cfg = styles[kind];
  return (
    <span
      className={`inline-block rounded-[2px] px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider uppercase ${cfg.cls}`}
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
      toast.success(`Copied ${label} bytes32 handle.`);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <div className="rounded-[2px] bg-[#080B10] p-2.5 shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset]">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <span className="font-semibold text-[#F1F4F8]">{label}</span>
          <span className="text-[10px] text-[#6D7788]">{solidityType}</span>
        </div>
        <AclBadge kind={acl} />
      </div>
      <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#8B95A5]">
        <span className="truncate tabular-nums" title={handle}>
          {shortHex(handle, 12, 8)}
        </span>
        <button
          type="button"
          onClick={copyHandle}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] bg-[#141A24] text-[#8B95A5] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] transition-[transform,background-color,color] duration-150 hover:bg-[#1C2432] hover:text-[#F1F4F8] active:scale-[0.94]"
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
                <Check weight="bold" className="h-3 w-3 text-[#22B573]" />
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
  activity,
  latestRaid,
  balanceHandle,
}: CiphertextXRayDrawerProps) {
  const [tab, setTab] = useState<"handles" | "why">("handles");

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
            <div className="flex h-8 w-8 items-center justify-center rounded-[2px] bg-[#141A24] text-[#E5A00D] shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset]">
              <Eye weight="bold" className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle className="font-display text-xs font-bold tracking-[0.14em] text-[#F1F4F8] uppercase">
                Ciphertext X-Ray
              </SheetTitle>
              <SheetDescription className="font-mono text-[10px] text-[#6D7788]">
                Live Sepolia FHEVM bytes32 handles &amp; confidentiality model
              </SheetDescription>
            </div>
          </div>
          <SheetClose asChild>
            <button
              type="button"
              onClick={() => sfx.click()}
              className="flex h-7 w-7 items-center justify-center rounded-[2px] bg-[#141A24] text-[#8B95A5] shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] transition-[transform,background-color,color] duration-150 hover:bg-[#1C2432] hover:text-[#F1F4F8] active:scale-[0.95]"
            >
              <X weight="bold" className="h-3.5 w-3.5" />
            </button>
          </SheetClose>
        </div>

        {/* Drawer Sub-Tabs */}
        <div className="grid grid-cols-2 gap-1 border-b border-white/[0.08] bg-[#080B10] px-4 py-2">
          {(
            [
              { id: "handles", label: "Live Handles" },
              { id: "why", label: "Why Only FHE?" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                sfx.click();
                setTab(t.id);
              }}
              className={`h-7 rounded-[2px] font-mono text-[10px] font-semibold tracking-wider uppercase transition-colors ${
                tab === t.id
                  ? "bg-[#18202D] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                  : "text-[#6D7788] hover:text-[#B8C2D1]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "why" ? (
          <div className="flex-1 space-y-4 overflow-y-auto p-4 font-mono text-[11px] leading-relaxed text-[#B8C2D1]">
            <div className="rounded-[2px] bg-[#080B10] p-3.5 shadow-[0_0_0_1px_rgba(229,160,13,0.28)_inset]">
              <div className="mb-1.5 font-display text-xs font-bold tracking-[0.12em] text-[#E5A00D] uppercase">
                What Etherscan Sees vs. Your Wallet
              </div>
              <div className="divide-y divide-white/[0.06] text-[10px]">
                <div className="flex justify-between gap-2 py-1.5">
                  <span className="text-[#6D7788]">Board Traps &amp; Core</span>
                  <span className="text-right text-[#F1F4F8]">
                    Zero humans (<code className="text-[#E5A00D]">allowThis</code> only)
                  </span>
                </div>
                <div className="flex justify-between gap-2 py-1.5">
                  <span className="text-[#6D7788]">Raid 4-Step Path</span>
                  <span className="text-right text-[#F1F4F8]">Encrypted calldata (never stored)</span>
                </div>
                <div className="flex justify-between gap-2 py-1.5">
                  <span className="text-[#6D7788]">Aegis Shield Flag</span>
                  <span className="text-right text-[#F1F4F8]">
                    Hidden via <code className="text-[#E5A00D]">FHE.select</code> fee
                  </span>
                </div>
                <div className="flex justify-between gap-2 py-1.5">
                  <span className="text-[#6D7788]">Reached Tiles + Sonar</span>
                  <span className="text-right text-[#22B573]">
                    Raider wallet ONLY (<code>FHE.allow</code>)
                  </span>
                </div>
                <div className="flex justify-between gap-2 py-1.5">
                  <span className="text-[#6D7788]">Pot &amp; Jackpot</span>
                  <span className="text-right text-[#22B573]">
                    Confidential ERC-7984 <code>euint64</code>
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-display text-xs font-bold tracking-[0.12em] text-[#F1F4F8] uppercase">
                Why Every Non-FHE Alternative Breaks
              </div>
              <div className="rounded-[2px] bg-[#080B10] p-3 shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset]">
                <div className="font-semibold text-[#F27A7A]">Transparent EVM</div>
                <p className="mt-0.5 text-[10px] text-[#8B95A5]">
                  Board layout, routes, shields, and pot are public — first observer cracks every
                  vault in 1 transaction.
                </p>
              </div>
              <div className="rounded-[2px] bg-[#080B10] p-3 shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset]">
                <div className="font-semibold text-[#F5CA5C]">Commit-Reveal</div>
                <p className="mt-0.5 text-[10px] text-[#8B95A5]">
                  Requires an online dealer who knows the board. Cannot silently mutate traps or
                  compute private sonar across asynchronous strangers.
                </p>
              </div>
              <div className="rounded-[2px] bg-[#080B10] p-3 shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset]">
                <div className="font-semibold text-[#F5CA5C]">ZK Proofs Alone</div>
                <p className="mt-0.5 text-[10px] text-[#8B95A5]">
                  ZK requires a prover who holds the witness. In Genesis Mode zero humans know the
                  board, and consecutive raiders mutate shared encrypted{" "}
                  <code className="text-[#D5DDE8]">trapMask</code> blindly.
                </p>
              </div>
              <div className="rounded-[2px] bg-[#22B573]/10 p-3 shadow-[0_0_0_1px_rgba(34,181,115,0.35)_inset]">
                <div className="font-semibold text-[#22B573]">Zama FHEVM (DEADFALL)</div>
                <p className="mt-0.5 text-[10px] text-[#D5DDE8]">
                  On-chain <code className="text-[#22B573]">FHE.randEuint8()</code> spawns
                  zero-human boards; branchless <code className="text-[#22B573]">euint16</code>{" "}
                  math mutates traps and computes per-raider{" "}
                  <code className="text-[#22B573]">sonarTraps</code> (0–4) privately; KMS{" "}
                  <code className="text-[#22B573]">FHE.checkSignatures</code> proves fairness after
                  the heist.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto p-4">
            {/* Vault Encrypted State */}
            <div>
              <div className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-[#8B95A5] uppercase">
                Vault #{vault ? String(vault.id + 1).padStart(2, "0") : "--"} Handles
              </div>
              {handles ? (
                <div className="space-y-1.5">
                  <HandleRow
                    label="initialTrapMask"
                    solidityType="euint16"
                    handle={handles.initialTrapMask}
                    acl={boardAcl}
                  />
                  <HandleRow
                    label="trapMask"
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
                <div className="rounded-[2px] bg-[#080B10] p-4 font-mono text-[11px] text-[#6D7788] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]">
                  Select a vault to inspect its live FHE handles.
                </div>
              )}
            </div>

            {/* Real On-Chain Ciphertext Handle Mutation Timeline */}
            {activity.length > 0 && (
              <div>
                <div className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-[#E5A00D] uppercase">
                  On-Chain trapMask Handle Mutation Chain
                </div>
                <div className="space-y-1.5">
                  {activity.map((ev, idx) => (
                    <a
                      key={`${ev.txHash}-${idx}`}
                      href={etherscanTxUrl(ev.txHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-[2px] bg-[#080B10] px-2.5 py-2 font-mono text-[10px] shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset] transition-colors hover:shadow-[0_0_0_1px_rgba(229,160,13,0.4)_inset]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#F1F4F8]">
                          {ev.kind === "created"
                            ? "Vault Spawned"
                            : ev.kind === "audited"
                              ? "KMS Proof Verified"
                              : `Raid #${ev.raidId} · ${ev.actor ? shortHex(ev.actor, 4, 3) : ""}`}
                        </div>
                        <div className="truncate text-[#8B95A5] tabular-nums">
                          {ev.trapHandle
                            ? `trapMask → ${shortHex(ev.trapHandle, 8, 6)}`
                            : `Block #${ev.blockNumber.toString()}`}
                        </div>
                      </div>
                      <ArrowSquareOut className="h-3.5 w-3.5 shrink-0 text-[#6D7788]" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* User Raid Intel + Proximity Sonar Handles */}
            <div>
              <div className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-[#8B95A5] uppercase">
                Latest Raid Intel &amp; Sonar Handles
              </div>
              {latestRaid ? (
                <div className="space-y-1.5">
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
                    label={`raid[${latestRaid.raidId}].sonarTile`}
                    solidityType="euint16"
                    handle={latestRaid.sonarTile}
                    acl="wallet"
                  />
                  <HandleRow
                    label={`raid[${latestRaid.raidId}].sonarTraps`}
                    solidityType="euint8"
                    handle={latestRaid.sonarTraps}
                    acl="wallet"
                  />
                </div>
              ) : (
                <div className="rounded-[2px] bg-[#080B10] p-4 font-mono text-[11px] text-[#6D7788] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]">
                  Execute a raid on this vault to inspect your selective{" "}
                  <code className="text-[#E5A00D]">FHE.allow</code> intel &amp; sonar handles live.
                </div>
              )}
            </div>

            {balanceHandle && (
              <div>
                <div className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-[#8B95A5] uppercase">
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
            <div className="border-t border-white/[0.08] pt-3.5">
              <div className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-[#E5A00D] uppercase">
                Measured FHEVM HCU Budget
              </div>
              <div className="space-y-1.5 font-mono text-[10px] text-[#B8C2D1] tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#6D7788]">createGenesisVault</span>
                  <span>2.18M global · 0.37M depth</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6D7788]">createArchitectVault</span>
                  <span>3.13M global · 0.38M depth</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6D7788]">raidVault (4-step + Sonar)</span>
                  <span className="font-semibold text-[#F1F4F8]">7.64M / 20M · 1.57M / 5M</span>
                </div>
              </div>
            </div>

            {/* Verified Sepolia Etherscan Links */}
            <div className="space-y-2 border-t border-white/[0.08] pt-3.5">
              <div className="font-mono text-[10px] font-semibold tracking-wider text-[#6D7788] uppercase">
                Verified Sepolia Contracts
              </div>
              {CONTRACTS_READY && (
                <>
                  <a
                    href={`${etherscanAddressUrl(DEADFALL_ADDRESS)}#code`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-[2px] bg-[#121721] px-3 py-2 font-mono text-[11px] text-[#C4CDD8] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] transition-[background-color,color] duration-150 hover:bg-[#171F2E] hover:text-[#E5A00D]"
                  >
                    <span>Deadfall.sol ({shortHex(DEADFALL_ADDRESS, 6, 4)})</span>
                    <ArrowSquareOut className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href={`${etherscanAddressUrl(CHIP_ADDRESS)}#code`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-[2px] bg-[#121721] px-3 py-2 font-mono text-[11px] text-[#C4CDD8] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] transition-[background-color,color] duration-150 hover:bg-[#171F2E] hover:text-[#E5A00D]"
                  >
                    <span>DeadfallChip.sol ({shortHex(CHIP_ADDRESS, 6, 4)})</span>
                    <ArrowSquareOut className="h-3.5 w-3.5" />
                  </a>
                </>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
