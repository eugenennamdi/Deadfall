"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { ArrowClockwise, Check, Clock } from "@phosphor-icons/react";
import { DEADFALL_ADDRESS, SEPOLIA_CHAIN_ID, ZERO_ADDRESS, formatDchip } from "@/lib/contracts";
import { maskToTiles } from "@/lib/grid";
import { loadVaultIntel } from "@/lib/storage";
import { sfx } from "@/lib/sfx";
import { useNowSec, type VaultSummaryData } from "@/hooks/useDeadfallData";
import type { SimVault } from "@/lib/simEngine";

interface VaultLobbyProps {
  playMode: "sepolia" | "sim";
  vaults: VaultSummaryData[];
  simVaults: SimVault[];
  isLoading: boolean;
  selectedVaultId: number | null;
  selectedSimId: number;
  walletAddress: string | undefined;
  intelVersion: number;
  onSelectVault: (vaultId: number) => void;
  onSelectSimVault: (simId: number) => void;
  onResetSim: () => void;
}

const CODENAMES = ["CITADEL", "MERIDIAN", "BLACKBOX", "ARCHIVE"] as const;

export function getVaultCodename(id: number, mode: 0 | 1, status: number): string {
  if (status === 3 && id === 3) return "ARCHIVE";
  if (id < CODENAMES.length) return CODENAMES[id]!;
  return mode === 0
    ? `GENESIS ${String(id + 1).padStart(2, "0")}`
    : `ARCHITECT ${String(id + 1).padStart(2, "0")}`;
}

function formatRemaining(expiresAt: number, nowSec: number): string {
  if (nowSec === 0) return "";
  const diff = expiresAt - nowSec;
  if (diff <= 0) return "Expired";
  const days = Math.floor(diff / 86400);
  const hrs = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

interface VaultCardModel {
  id: number;
  selected: boolean;
  accentTone: "green" | "crimson" | "amber";
  eyebrow: string;
  title: string;
  potLabel: string;
  entryLabel: string;
  statusLabel: string;
  statusTone: "green" | "amber" | "crimson" | "muted";
  showClock?: boolean;
  showCheck?: boolean;
  raidCount: number;
  mapped: number;
  showProgress: boolean;
  footerRight: string;
  footerRightTone: "green" | "crimson" | "bright" | "muted";
  onSelect: () => void;
}

export function VaultLobby({
  playMode,
  vaults,
  simVaults,
  isLoading,
  selectedVaultId,
  selectedSimId,
  walletAddress,
  intelVersion,
  onSelectVault,
  onSelectSimVault,
  onResetSim,
}: VaultLobbyProps) {
  const [filter, setFilter] = useState<"all" | "active" | "audited">("all");
  const nowSec = useNowSec(15_000);
  void intelVersion; // Triggers re-read of localStorage intel counters after decryption

  const isLiveVault = (v: VaultSummaryData) =>
    v.status === 0 && (nowSec === 0 || v.expiresAt > nowSec);
  const showFilter = playMode === "sepolia" && vaults.length > 5;
  const visibleSepolia = showFilter
    ? vaults.filter((v) =>
        filter === "active" ? isLiveVault(v) : filter === "audited" ? !isLiveVault(v) : true,
      )
    : vaults;

  const items: VaultCardModel[] =
    playMode === "sim"
      ? simVaults.map((sv) => {
          const mapped = maskToTiles(sv.discoveredSafeMask | sv.discoveredTrapMask).length;
          return {
            id: sv.id,
            selected: sv.id === selectedSimId,
            accentTone: sv.cracked ? (sv.crackedByRival ? "crimson" : "green") : "amber",
            eyebrow: `SIM 0${sv.id + 1}`,
            title: sv.codename,
            potLabel: String(sv.potBalance),
            entryLabel: sv.cracked
              ? sv.crackedByRival
                ? "Rival Won"
                : "Paid Out"
              : `${sv.entryFee} entry`,
            statusLabel: sv.cracked ? (sv.crackedByRival ? "Rival" : "Cracked") : "Ready",
            statusTone: sv.cracked ? (sv.crackedByRival ? "crimson" : "green") : "amber",
            showCheck: sv.cracked && !sv.crackedByRival,
            raidCount: sv.raids.length,
            mapped,
            showProgress: !sv.cracked,
            footerRight: sv.cracked ? "Revealed" : `${mapped}/16 mapped`,
            footerRightTone: sv.cracked
              ? sv.crackedByRival
                ? "crimson"
                : "green"
              : mapped > 0
                ? "bright"
                : "muted",
            onSelect: () => {
              if (sv.id !== selectedSimId) sfx.click();
              onSelectSimVault(sv.id);
            },
          };
        })
      : visibleSepolia.map((v) => {
          const expired = v.status === 0 && nowSec > 0 && nowSec >= v.expiresAt;
          const intel = loadVaultIntel(SEPOLIA_CHAIN_ID, DEADFALL_ADDRESS, walletAddress, v.id);
          const mapped = maskToTiles(intel.safeMask | intel.trapMask).length;
          const potFormatted = formatDchip(v.declaredSeedPot);

          return {
            id: v.id,
            selected: v.id === selectedVaultId,
            accentTone: v.status === 3 ? "green" : "amber",
            eyebrow: `${String(v.id + 1).padStart(2, "0")} · ${v.mode === 0 ? "Genesis" : "Architect"}`,
            title: getVaultCodename(v.id, v.mode, v.status),
            potLabel: v.status === 0 && v.raidCount > 0 ? `${potFormatted}+` : potFormatted,
            entryLabel:
              v.status === 3
                ? v.publicWinner.toLowerCase() !== ZERO_ADDRESS
                  ? "Paid Out"
                  : "Refunded"
                : `${formatDchip(v.entryFee)} entry`,
            statusLabel:
              v.status === 3
                ? "Verified"
                : v.status === 1 || v.status === 2
                  ? "Audit"
                  : expired
                    ? "Exp"
                    : formatRemaining(v.expiresAt, nowSec),
            statusTone:
              v.status === 3
                ? "green"
                : v.status === 1 || v.status === 2 || expired
                  ? "amber"
                  : "muted",
            showCheck: v.status === 3,
            showClock: expired,
            raidCount: v.raidCount,
            mapped,
            showProgress: v.status !== 3,
            footerRight:
              v.status === 3
                ? "KMS Proof"
                : mapped > 0
                  ? `${mapped}/16 mapped`
                  : "Sealed",
            footerRightTone: v.status === 3 ? "green" : mapped > 0 ? "bright" : "muted",
            onSelect: () => {
              if (v.id !== selectedVaultId) sfx.click();
              onSelectVault(v.id);
            },
          };
        });

  const statusToneClass = (tone: VaultCardModel["statusTone"]) =>
    tone === "green"
      ? "text-[#22B573]"
      : tone === "crimson"
        ? "text-[#F27A7A]"
        : tone === "amber"
          ? "text-[#E5A00D]"
          : "text-[#8B95A5]";

  const accentBgClass = (tone: VaultCardModel["accentTone"]) =>
    tone === "green" ? "bg-[#22B573]" : tone === "crimson" ? "bg-[#E04646]" : "bg-[#E5A00D]";

  return (
    <>
      {/* Mobile Compact Horizontal Swipe Strip (< lg) */}
      <div aria-label="Vault selector" className="w-full lg:hidden">
        <div className="no-scrollbar flex snap-x snap-mandatory items-stretch gap-2 overflow-x-auto pb-0.5">
          {playMode === "sepolia" && isLoading
            ? Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="chamfer-sm h-[62px] min-w-[144px] shrink-0 animate-pulse bg-[#0C1017] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]"
                />
              ))
            : items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={item.selected ? "true" : undefined}
                  onClick={item.onSelect}
                  className={`chamfer-sm relative flex min-w-[148px] shrink-0 snap-start flex-col justify-between px-3 py-1.5 text-left transition-[transform,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A00D] focus-visible:ring-inset active:scale-[0.98] ${
                    item.selected
                      ? "bg-[#121721] shadow-[0_0_0_1px_rgba(229,160,13,0.55)_inset]"
                      : "bg-[#0B0E15] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset]"
                  }`}
                >
                  {item.selected && (
                    <span
                      className={`absolute inset-x-0 top-0 h-[2px] ${accentBgClass(item.accentTone)}`}
                    />
                  )}
                  <div className="flex items-center justify-between gap-2 font-mono text-[9px]">
                    <span className="text-[#8B95A5]">{item.eyebrow}</span>
                    {item.statusTone !== "muted" && (
                      <span
                        className={`font-semibold uppercase ${statusToneClass(item.statusTone)}`}
                      >
                        {item.statusLabel}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-display text-xs font-bold tracking-[0.08em] text-[#F1F4F8]">
                    {item.title}
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between font-mono text-[10px] tabular-nums">
                    <span className="font-bold text-[#E5A00D]">{item.potLabel} dCHIP</span>
                    <span className="text-[#828D9F]">
                      {item.entryLabel.replace(" entry", " in")}
                    </span>
                  </div>
                </button>
              ))}

          {playMode === "sim" && (
            <button
              type="button"
              onClick={() => {
                sfx.click();
                onResetSim();
              }}
              className="flex min-w-[84px] shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-[2px] bg-[#0C1017] px-2.5 py-2 font-mono text-[9px] font-semibold tracking-wider text-[#B8C2D1] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] active:scale-[0.97]"
            >
              <ArrowClockwise weight="bold" className="h-3.5 w-3.5 text-[#E5A00D]" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Desktop Left-Wing Vault Directory (lg:+) */}
      <aside
        aria-label="Vault directory"
        className="hidden flex-col justify-between gap-2.5 lg:flex lg:h-[calc(100dvh-84px)] lg:max-h-[780px]"
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-2">
            <h2 className="font-display text-xs font-bold tracking-[0.16em] text-[#F1F4F8] uppercase">
              {playMode === "sim" ? "Sim Vaults" : "Vaults"}
            </h2>
            <span className="font-mono text-[10px] text-[#828D9F] tabular-nums">
              {playMode === "sim" ? "Local Parity" : `${vaults.length} on Sepolia`}
            </span>
          </div>

          {showFilter && (
            <div className="grid grid-cols-3 gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset]">
              {(
                [
                  { key: "all", label: `All ${vaults.length}` },
                  { key: "active", label: `Live ${vaults.filter(isLiveVault).length}` },
                  { key: "audited", label: `Audit ${vaults.filter((v) => !isLiveVault(v)).length}` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    sfx.click();
                    setFilter(tab.key);
                  }}
                  className={`py-1 font-mono text-[10px] font-semibold tracking-wider uppercase transition-colors ${
                    filter === tab.key
                      ? "bg-[#171E2C] text-[#F1F4F8]"
                      : "text-[#828D9F] hover:text-[#D5DDE8]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
          {playMode === "sepolia" && isLoading
            ? Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="chamfer-sm h-[104px] animate-pulse bg-[#0C1017] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]"
                />
              ))
            : items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={item.selected ? "true" : undefined}
                  onClick={item.onSelect}
                  className={`chamfer-sm relative w-full overflow-hidden p-3 text-left transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A00D] focus-visible:ring-inset active:scale-[0.985] ${
                    item.selected
                      ? "bg-[#121721] shadow-[0_0_0_1px_rgba(229,160,13,0.48)_inset]"
                      : "bg-[#0B0E15] shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset] hover:bg-[#101520]"
                  }`}
                >
                  {item.selected && (
                    <motion.span
                      layoutId="sector-left-bar"
                      transition={{ type: "spring", duration: 0.28, bounce: 0.1 }}
                      className={`absolute inset-y-0 left-0 w-[2.5px] ${accentBgClass(item.accentTone)}`}
                    />
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-medium text-[#8B95A5]">
                      {item.eyebrow}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 font-mono text-[9px] font-semibold uppercase tabular-nums ${statusToneClass(
                        item.statusTone,
                      )}`}
                    >
                      {item.showCheck && <Check weight="bold" className="h-3 w-3" />}
                      {item.showClock && <Clock weight="bold" className="h-3 w-3" />}
                      {item.statusLabel}
                    </span>
                  </div>

                  <div className="mt-1 font-display text-sm font-bold tracking-[0.08em] text-[#F1F4F8]">
                    {item.title}
                  </div>

                  <div className="mt-1.5 flex items-baseline justify-between font-mono tabular-nums">
                    <div>
                      <span className="font-display text-lg font-bold text-[#E5A00D]">
                        {item.potLabel}
                      </span>
                      <span className="ml-1 text-[9px] text-[#828D9F]">dCHIP</span>
                    </div>
                    <span className="text-[10px] text-[#8B95A5]">{item.entryLabel}</span>
                  </div>

                  <div className="mt-2 flex items-center justify-between font-mono text-[9px] text-[#828D9F]">
                    <span className="tabular-nums">
                      {item.raidCount} {item.raidCount === 1 ? "raid" : "raids"}
                    </span>
                    <span
                      className={
                        item.footerRightTone === "green"
                          ? "font-semibold text-[#22B573]"
                          : item.footerRightTone === "crimson"
                            ? "font-semibold text-[#F27A7A]"
                            : item.footerRightTone === "bright"
                              ? "font-semibold text-[#D5DDE8] tabular-nums"
                              : ""
                      }
                    >
                      {item.footerRight}
                    </span>
                  </div>

                  {item.showProgress && (
                    <div className="mt-1 h-[2px] w-full bg-white/[0.06]">
                      <div
                        className="h-full bg-[#E5A00D] transition-[width] duration-300"
                        style={{ width: `${(item.mapped / 16) * 100}%` }}
                      />
                    </div>
                  )}
                </button>
              ))}
        </div>

        {playMode === "sim" && (
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onResetSim();
            }}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[2px] bg-[#0C1017] font-mono text-[11px] font-semibold tracking-[0.1em] text-[#C4CDD8] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] transition-[transform,background-color,color] duration-150 hover:bg-[#141A24] hover:text-[#F1F4F8] active:scale-[0.98]"
          >
            <ArrowClockwise weight="bold" className="h-3.5 w-3.5" />
            New Sim Boards
          </button>
        )}
      </aside>
    </>
  );
}
