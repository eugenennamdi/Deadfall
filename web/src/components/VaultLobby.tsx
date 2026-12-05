"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  CheckCircle,
  Clock,
  Cpu,
  Cube,
  Flame,
  Hammer,
  ShieldWarning,
  UsersThree,
} from "@phosphor-icons/react";
import { DEADFALL_ADDRESS, SEPOLIA_CHAIN_ID, formatDchip } from "@/lib/contracts";
import { maskToTiles } from "@/lib/grid";
import { loadVaultIntel } from "@/lib/storage";
import { sfx } from "@/lib/sfx";
import type { VaultSummaryData } from "@/hooks/useDeadfallData";

interface VaultLobbyProps {
  vaults: VaultSummaryData[];
  isLoading: boolean;
  selectedVaultId: number | null;
  walletAddress: string | undefined;
  onSelectVault: (vaultId: number) => void;
  onOpenArchitect: () => void;
}

function formatRemaining(expiresAt: number, nowSec: number): string {
  const diff = expiresAt - nowSec;
  if (diff <= 0) return "EXPIRED";
  const days = Math.floor(diff / 86400);
  const hrs = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export function VaultLobby({
  vaults,
  isLoading,
  selectedVaultId,
  walletAddress,
  onSelectVault,
  onOpenArchitect,
}: VaultLobbyProps) {
  const [filter, setFilter] = useState<"all" | "active" | "audited">("all");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 15_000);
    return () => clearInterval(id);
  }, []);

  const filtered = vaults.filter((v) => {
    if (filter === "active") return v.status === 0;
    if (filter === "audited") return v.status !== 0;
    return true;
  });

  return (
    <section aria-label="Target Vault Selector" className="flex flex-col gap-3">
      {/* Compact Mission Rail Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.9)]" />
            <h2 className="font-mono text-xs font-bold tracking-[0.16em] text-slate-200 uppercase">
              Active Contracts & Vaults
            </h2>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[#0D121C] p-0.5 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]">
            {(
              [
                { key: "all", label: `All (${vaults.length})` },
                { key: "active", label: `Live (${vaults.filter((v) => v.status === 0).length})` },
                { key: "audited", label: `Audited (${vaults.filter((v) => v.status !== 0).length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  sfx.click();
                  setFilter(tab.key);
                }}
                className={`rounded-md px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider transition-colors duration-150 ${
                  filter === tab.key
                    ? "bg-[#1A2436] text-white"
                    : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            sfx.click();
            onOpenArchitect();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400/12 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.32)_inset] transition-[transform,background-color] duration-150 hover:bg-amber-400/20 active:scale-[0.97]"
        >
          <Hammer weight="bold" className="h-3.5 w-3.5" />
          Deploy Custom Vault
        </button>
      </div>

      {/* Mission Selector Cards Grid */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {isLoading
          ? Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-[108px] animate-pulse rounded-2xl bg-[#101623] shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]"
              />
            ))
          : filtered.map((v) => {
              const isSelected = v.id === selectedVaultId;
              const isGenesis = v.mode === 0;
              const expired = v.status === 0 && nowSec >= v.expiresAt;
              const intel = loadVaultIntel(SEPOLIA_CHAIN_ID, DEADFALL_ADDRESS, walletAddress, v.id);
              const mappedCount = maskToTiles(intel.safeMask | intel.trapMask).length;

              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    if (!isSelected) sfx.click();
                    onSelectVault(v.id);
                  }}
                  className={`tactical-tile-hover group relative overflow-hidden rounded-2xl p-1 text-left transition-[transform,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98] ${
                    isSelected
                      ? "bg-[#12202A] shadow-[0_0_0_1px_rgba(16,185,129,0.55)_inset,0_16px_38px_-14px_rgba(16,185,129,0.38)]"
                      : "bg-[#0D121D] shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset,0_10px_28px_-12px_rgba(0,0,0,0.85)] hover:shadow-[0_0_0_1px_rgba(255,255,255,0.18)_inset]"
                  }`}
                >
                  {/* Concentric inner plate */}
                  <div
                    className={`relative flex h-full flex-col justify-between rounded-[12px] p-3 ${
                      isSelected ? "bg-[#111B27]" : "bg-[#101623]"
                    }`}
                  >
                    {isSelected && (
                      <motion.div
                        layoutId="vault-active-edge"
                        transition={{ type: "spring", duration: 0.32, bounce: 0.14 }}
                        className="pointer-events-none absolute inset-x-3 top-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-emerald-400 to-transparent"
                      />
                    )}

                    {/* Top Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-white tabular-nums">
                          #{String(v.id).padStart(2, "0")}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider ${
                            isGenesis
                              ? "bg-sky-500/12 text-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,0.25)_inset]"
                              : "bg-amber-500/12 text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.25)_inset]"
                          }`}
                        >
                          {isGenesis ? (
                            <Cpu weight="bold" className="h-2.5 w-2.5" />
                          ) : (
                            <Cube weight="bold" className="h-2.5 w-2.5" />
                          )}
                          {isGenesis ? "FHE RNG" : "ARCHITECT"}
                        </span>
                      </div>

                      {v.status === 3 ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-emerald-400">
                          <CheckCircle weight="fill" className="h-3 w-3" />
                          AUDITED
                        </span>
                      ) : v.status === 1 || v.status === 2 ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-amber-300">
                          <ShieldWarning weight="fill" className="h-3 w-3" />
                          AUDIT
                        </span>
                      ) : expired ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-amber-400">
                          <Clock weight="bold" className="h-3 w-3" />
                          EXPIRED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-emerald-400 tabular-nums">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          {formatRemaining(v.expiresAt, nowSec)}
                        </span>
                      )}
                    </div>

                    {/* Middle Pot & Entry Telemetry */}
                    <div className="my-2 flex items-baseline justify-between font-mono tabular-nums">
                      <div>
                        <span className="text-lg font-bold text-amber-300">
                          {formatDchip(v.declaredSeedPot)}
                        </span>
                        <span className="ml-1 text-[10px] text-amber-500/80">dCHIP POT</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-200">
                          {formatDchip(v.entryFee)}
                        </span>{" "}
                        entry
                      </div>
                    </div>

                    {/* Bottom Intel / Raids Footer */}
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <UsersThree className="h-3 w-3" />
                        {v.raidCount} {v.raidCount === 1 ? "raid" : "raids"}
                      </span>

                      {v.status === 3 ? (
                        <span className="text-emerald-400/90">KMS Proof Ready</span>
                      ) : mappedCount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-sky-400 tabular-nums">
                          <Flame weight="fill" className="h-3 w-3" />
                          {mappedCount}/16 mapped
                        </span>
                      ) : (
                        <span>Fog of War</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
      </div>
    </section>
  );
}
