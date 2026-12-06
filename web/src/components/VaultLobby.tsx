"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowClockwise, Check, Clock, Plus } from "@phosphor-icons/react";
import { DEADFALL_ADDRESS, SEPOLIA_CHAIN_ID, formatDchip } from "@/lib/contracts";
import { maskToTiles } from "@/lib/grid";
import { loadVaultIntel } from "@/lib/storage";
import { sfx } from "@/lib/sfx";
import type { VaultSummaryData } from "@/hooks/useDeadfallData";
import type { SimVault } from "@/lib/simEngine";

interface VaultLobbyProps {
  playMode: "sepolia" | "sim";
  vaults: VaultSummaryData[];
  simVaults: SimVault[];
  isLoading: boolean;
  selectedVaultId: number | null;
  selectedSimId: number;
  walletAddress: string | undefined;
  onSelectVault: (vaultId: number) => void;
  onSelectSimVault: (simId: number) => void;
  onOpenArchitect: () => void;
  onResetSim: () => void;
}

const CODENAMES = ["CITADEL", "MERIDIAN", "BLACKBOX", "ARCHIVE"] as const;

export function getVaultCodename(id: number, mode: 0 | 1, status: number): string {
  if (status === 3 && id === 3) return "ARCHIVE";
  if (id < CODENAMES.length) return CODENAMES[id]!;
  return mode === 0 ? `GENESIS ${String(id + 1).padStart(2, "0")}` : `ARCHITECT ${String(id + 1).padStart(2, "0")}`;
}

export function getThreatLevel(entryFee: bigint): 1 | 2 | 3 {
  if (entryFee >= 40_000_000n) return 3;
  if (entryFee >= 20_000_000n) return 2;
  return 1;
}

function formatRemaining(expiresAt: number, nowSec: number): string {
  const diff = expiresAt - nowSec;
  if (diff <= 0) return "Expired";
  const days = Math.floor(diff / 86400);
  const hrs = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function ThreatBars({ level }: { level: 1 | 2 | 3 }) {
  return (
    <span className="inline-flex items-center gap-0.5" title={`Tier ${level} stakes`}>
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={`h-1.5 w-1.5 ${
            i <= level
              ? level === 3
                ? "bg-[#E04646]"
                : level === 2
                  ? "bg-[#E5A00D]"
                  : "bg-[#8B95A5]"
              : "bg-white/[0.1]"
          }`}
        />
      ))}
    </span>
  );
}

export function VaultLobby({
  playMode,
  vaults,
  simVaults,
  isLoading,
  selectedVaultId,
  selectedSimId,
  walletAddress,
  onSelectVault,
  onSelectSimVault,
  onOpenArchitect,
  onResetSim,
}: VaultLobbyProps) {
  const [filter, setFilter] = useState<"all" | "active" | "audited">("all");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 15_000);
    return () => clearInterval(id);
  }, []);

  const filteredSepolia = vaults.filter((v) => {
    if (filter === "active") return v.status === 0;
    if (filter === "audited") return v.status !== 0;
    return true;
  });

  return (
    <>
      {/* Mobile Compact Horizontal Swipe Strip (< lg) — keeps 4×4 board immediately above the fold */}
      <div aria-label="Vault selector" className="w-full lg:hidden">
        <div className="no-scrollbar flex snap-x snap-mandatory items-stretch gap-2 overflow-x-auto pb-0.5">
          {playMode === "sim" ? (
            <>
              {simVaults.map((sv) => {
                const isSelected = sv.id === selectedSimId;
                return (
                  <button
                    key={sv.id}
                    type="button"
                    onClick={() => {
                      if (!isSelected) sfx.click();
                      onSelectSimVault(sv.id);
                    }}
                    className={`chamfer-sm relative flex min-w-[146px] shrink-0 snap-start flex-col justify-between px-3 py-2 text-left transition-[transform,background-color,box-shadow] duration-150 active:scale-[0.98] ${
                      isSelected
                        ? "bg-[#121721] shadow-[0_0_0_1px_rgba(229,160,13,0.55)_inset]"
                        : "bg-[#0B0E15] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset]"
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute inset-x-0 top-0 h-[2px] bg-[#E5A00D]" />
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] font-semibold text-[#8B95A5]">
                        SIM 0{sv.id + 1}
                      </span>
                      <ThreatBars level={sv.threatLevel} />
                    </div>
                    <div className="mt-0.5 font-display text-xs font-bold tracking-[0.08em] text-[#F1F4F8]">
                      {sv.codename}
                    </div>
                    <div className="mt-1 flex items-baseline justify-between font-mono text-[10px] tabular-nums">
                      <span className="font-bold text-[#E5A00D]">{sv.potBalance} dCHIP</span>
                      <span className={sv.cracked ? "text-[#22B573]" : "text-[#6D7788]"}>
                        {sv.cracked ? "Cracked" : `${sv.entryFee} in`}
                      </span>
                    </div>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onResetSim();
                }}
                className="flex min-w-[88px] shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-[2px] bg-[#0C1017] px-2.5 py-2 font-mono text-[9px] font-semibold tracking-wider text-[#8B95A5] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] active:scale-[0.97]"
              >
                <ArrowClockwise weight="bold" className="h-3.5 w-3.5 text-[#E5A00D]" />
                Reset
              </button>
            </>
          ) : isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="chamfer-sm h-[64px] min-w-[146px] shrink-0 animate-pulse bg-[#0C1017] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]"
              />
            ))
          ) : (
            <>
              {vaults.map((v) => {
                const isSelected = v.id === selectedVaultId;
                const threat = getThreatLevel(v.entryFee);
                const codename = getVaultCodename(v.id, v.mode, v.status);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      if (!isSelected) sfx.click();
                      onSelectVault(v.id);
                    }}
                    className={`chamfer-sm relative flex min-w-[148px] shrink-0 snap-start flex-col justify-between px-3 py-2 text-left transition-[transform,background-color,box-shadow] duration-150 active:scale-[0.98] ${
                      isSelected
                        ? "bg-[#121721] shadow-[0_0_0_1px_rgba(229,160,13,0.55)_inset]"
                        : "bg-[#0B0E15] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset]"
                    }`}
                  >
                    {isSelected && (
                      <span
                        className={`absolute inset-x-0 top-0 h-[2px] ${
                          v.status === 3 ? "bg-[#22B573]" : "bg-[#E5A00D]"
                        }`}
                      />
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] font-medium text-[#7D8796]">
                        {String(v.id + 1).padStart(2, "0")} · {v.mode === 0 ? "RNG" : "Arch"}
                      </span>
                      {v.status === 3 ? (
                        <span className="font-mono text-[9px] font-semibold text-[#22B573] uppercase">
                          Verified
                        </span>
                      ) : (
                        <ThreatBars level={threat} />
                      )}
                    </div>
                    <div className="mt-0.5 font-display text-xs font-bold tracking-[0.08em] text-[#F1F4F8]">
                      {codename}
                    </div>
                    <div className="mt-1 flex items-baseline justify-between font-mono text-[10px] tabular-nums">
                      <span className="font-bold text-[#E5A00D]">
                        {formatDchip(v.declaredSeedPot)} dCHIP
                      </span>
                      <span className="text-[#6D7788]">{formatDchip(v.entryFee)} in</span>
                    </div>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenArchitect();
                }}
                className="flex min-w-[88px] shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-[2px] bg-[#0C1017] px-2.5 py-2 font-mono text-[9px] font-semibold tracking-wider text-[#8B95A5] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] active:scale-[0.97]"
              >
                <Plus weight="bold" className="h-3.5 w-3.5 text-[#E5A00D]" />
                Create
              </button>
            </>
          )}
        </div>
      </div>

      {/* Desktop Left-Wing Mission Dossiers (lg:+) */}
      <aside
        aria-label="Vault directory"
        className="hidden flex-col justify-between gap-2.5 lg:flex lg:h-[calc(100dvh-84px)] lg:max-h-[780px]"
      >
      {/* Top Directory Header */}
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-2">
          <div>
            <h2 className="font-display text-xs font-bold tracking-[0.16em] text-[#F1F4F8] uppercase">
              {playMode === "sim" ? "Sim Vaults" : "Active Vaults"}
            </h2>
            <p className="mt-0.5 font-mono text-[10px] text-[#6D7788]">
              {playMode === "sim"
                ? "Local FHE parity simulator"
                : `${vaults.length} deployed on Sepolia`}
            </p>
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#6D7788] tabular-nums">
            {playMode === "sim" ? "03" : String(vaults.length).padStart(2, "0")}
          </span>
        </div>

        {/* Minimal Hairline Filter Tabs */}
        {playMode === "sepolia" && (
          <div className="grid grid-cols-3 gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset]">
            {(
              [
                { key: "all", label: `All ${vaults.length}` },
                { key: "active", label: `Live ${vaults.filter((v) => v.status === 0).length}` },
                { key: "audited", label: `Audit ${vaults.filter((v) => v.status !== 0).length}` },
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
                    : "text-[#6D7788] hover:text-[#B8C2D1]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Vault Dossiers */}
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
        {playMode === "sim" ? (
          simVaults.map((sv) => {
            const isSelected = sv.id === selectedSimId;
            const mapped = maskToTiles(sv.discoveredSafeMask | sv.discoveredTrapMask).length;
            return (
              <button
                key={sv.id}
                type="button"
                onClick={() => {
                  if (!isSelected) sfx.click();
                  onSelectSimVault(sv.id);
                }}
                className={`chamfer-sm relative w-full overflow-hidden p-3 text-left transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.985] ${
                  isSelected
                    ? "bg-[#121721] shadow-[0_0_0_1px_rgba(229,160,13,0.48)_inset]"
                    : "bg-[#0B0E15] shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset] hover:bg-[#101520]"
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="sector-left-bar"
                    transition={{ type: "spring", duration: 0.28, bounce: 0.1 }}
                    className="absolute inset-y-0 left-0 w-[2.5px] bg-[#E5A00D]"
                  />
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold tracking-wider text-[#8B95A5]">
                    SIM 0{sv.id + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <ThreatBars level={sv.threatLevel} />
                    {sv.cracked ? (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[9px] font-semibold text-[#22B573] uppercase">
                        <Check weight="bold" className="h-3 w-3" />
                        Cracked
                      </span>
                    ) : (
                      <span className="font-mono text-[9px] font-semibold text-[#E5A00D] uppercase">
                        Ready
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-1 font-display text-sm font-bold tracking-[0.08em] text-[#F1F4F8]">
                  {sv.codename}
                </div>

                <div className="mt-1.5 flex items-baseline justify-between font-mono tabular-nums">
                  <div>
                    <span className="font-display text-lg font-bold text-[#E5A00D]">
                      {sv.potBalance}
                    </span>
                    <span className="ml-1 text-[9px] text-[#6D7788]">dCHIP</span>
                  </div>
                  <span className="text-[10px] text-[#8B95A5]">{sv.entryFee} entry</span>
                </div>

                <div className="mt-2 flex items-center justify-between font-mono text-[9px] text-[#6D7788]">
                  <span>
                    {sv.raids.length} {sv.raids.length === 1 ? "raid" : "raids"}
                  </span>
                  <span className={mapped > 0 ? "text-[#D5DDE8]" : ""}>{mapped}/16 mapped</span>
                </div>
                <div className="mt-1 h-[2px] w-full bg-white/[0.06]">
                  <div
                    className="h-full bg-[#E5A00D] transition-[width] duration-300"
                    style={{ width: `${(mapped / 16) * 100}%` }}
                  />
                </div>
              </button>
            );
          })
        ) : isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="chamfer-sm h-[104px] animate-pulse bg-[#0C1017] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]"
            />
          ))
        ) : (
          filteredSepolia.map((v) => {
            const isSelected = v.id === selectedVaultId;
            const isGenesis = v.mode === 0;
            const expired = v.status === 0 && nowSec >= v.expiresAt;
            const intel = loadVaultIntel(SEPOLIA_CHAIN_ID, DEADFALL_ADDRESS, walletAddress, v.id);
            const mapped = maskToTiles(intel.safeMask | intel.trapMask).length;
            const threat = getThreatLevel(v.entryFee);
            const codename = getVaultCodename(v.id, v.mode, v.status);

            return (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  if (!isSelected) sfx.click();
                  onSelectVault(v.id);
                }}
                className={`chamfer-sm relative w-full overflow-hidden p-3 text-left transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.985] ${
                  isSelected
                    ? "bg-[#121721] shadow-[0_0_0_1px_rgba(229,160,13,0.48)_inset]"
                    : "bg-[#0B0E15] shadow-[0_0_0_1px_rgba(241,244,248,0.07)_inset] hover:bg-[#101520]"
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="sector-left-bar"
                    transition={{ type: "spring", duration: 0.28, bounce: 0.1 }}
                    className={`absolute inset-y-0 left-0 w-[2.5px] ${
                      v.status === 3 ? "bg-[#22B573]" : "bg-[#E5A00D]"
                    }`}
                  />
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-medium text-[#7D8796]">
                    {String(v.id + 1).padStart(2, "0")} · {isGenesis ? "Genesis" : "Architect"}
                  </span>

                  <div className="flex items-center gap-2">
                    <ThreatBars level={threat} />
                    {v.status === 3 ? (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[9px] font-semibold text-[#22B573] uppercase">
                        <Check weight="bold" className="h-3 w-3" />
                        Verified
                      </span>
                    ) : v.status === 1 || v.status === 2 ? (
                      <span className="font-mono text-[9px] font-semibold text-[#E5A00D] uppercase">
                        Audit
                      </span>
                    ) : expired ? (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[9px] font-semibold text-[#E5A00D] uppercase">
                        <Clock weight="bold" className="h-3 w-3" />
                        Exp
                      </span>
                    ) : (
                      <span className="font-mono text-[9px] font-medium text-[#8B95A5] tabular-nums">
                        {formatRemaining(v.expiresAt, nowSec)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-1 font-display text-sm font-bold tracking-[0.08em] text-[#F1F4F8]">
                  {codename}
                </div>

                <div className="mt-1.5 flex items-baseline justify-between font-mono tabular-nums">
                  <div>
                    <span className="font-display text-lg font-bold text-[#E5A00D]">
                      {formatDchip(v.declaredSeedPot)}
                    </span>
                    <span className="ml-1 text-[9px] text-[#6D7788]">dCHIP</span>
                  </div>
                  <span className="text-[10px] text-[#8B95A5]">
                    {formatDchip(v.entryFee)} entry
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between font-mono text-[9px] text-[#6D7788]">
                  <span className="tabular-nums">
                    {v.raidCount} {v.raidCount === 1 ? "raid" : "raids"}
                  </span>
                  {v.status === 3 ? (
                    <span className="font-semibold text-[#22B573]">KMS Truth Map</span>
                  ) : mapped > 0 ? (
                    <span className="font-semibold text-[#D5DDE8] tabular-nums">
                      {mapped}/16 mapped
                    </span>
                  ) : (
                    <span>Sealed</span>
                  )}
                </div>

                {v.status !== 3 && (
                  <div className="mt-1 h-[2px] w-full bg-white/[0.06]">
                    <div
                      className="h-full bg-[#E5A00D] transition-[width] duration-300"
                      style={{ width: `${(mapped / 16) * 100}%` }}
                    />
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Subtle Secondary Directory Action (never competes with primary right-wing trigger) */}
      {playMode === "sim" ? (
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onResetSim();
          }}
          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[2px] bg-[#0C1017] font-mono text-[11px] font-semibold tracking-[0.1em] text-[#B8C2D1] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] transition-[transform,background-color,color] duration-150 hover:bg-[#141A24] hover:text-[#F1F4F8] active:scale-[0.98]"
        >
          <ArrowClockwise weight="bold" className="h-3.5 w-3.5" />
          Reset Sim Boards
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onOpenArchitect();
          }}
          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[2px] bg-[#0C1017] font-mono text-[11px] font-semibold tracking-[0.1em] text-[#B8C2D1] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] transition-[transform,background-color,color] duration-150 hover:bg-[#141A24] hover:text-[#F1F4F8] active:scale-[0.98]"
        >
          <Plus weight="bold" className="h-3.5 w-3.5 text-[#E5A00D]" />
          Create Custom Vault
        </button>
      )}
    </aside>
    </>
  );
}
