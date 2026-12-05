"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowClockwise,
  CheckCircle,
  Clock,
  Cpu,
  Cube,
  GameController,
  Hammer,
  ShieldWarning,
  UsersThree,
} from "@phosphor-icons/react";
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

const CODENAMES = ["CITADEL ENTRY", "SHADOW BANK", "BLACK-SITE ZERO", "ARCHIVE PROOF"] as const;

export function getVaultCodename(id: number, mode: 0 | 1, status: number): string {
  if (status === 3 && id === 3) return "ARCHIVE PROOF";
  if (id < CODENAMES.length) return CODENAMES[id]!;
  return mode === 0 ? `GENESIS SECTOR ${id}` : `ARCHITECT OPS ${id}`;
}

export function getThreatLevel(entryFee: bigint): 1 | 2 | 3 {
  if (entryFee >= 40_000_000n) return 3;
  if (entryFee >= 20_000_000n) return 2;
  return 1;
}

function formatRemaining(expiresAt: number, nowSec: number): string {
  const diff = expiresAt - nowSec;
  if (diff <= 0) return "EXPIRED";
  const days = Math.floor(diff / 86400);
  const hrs = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `${days}D ${hrs}H`;
  if (hrs > 0) return `${hrs}H ${mins}M`;
  return `${mins}M`;
}

function ThreatBars({ level }: { level: 1 | 2 | 3 }) {
  return (
    <span className="inline-flex items-center gap-0.5" title={`Threat Level ${level}/3`}>
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={`h-2 w-1.5 ${
            i <= level
              ? level === 3
                ? "bg-rose-500"
                : level === 2
                  ? "bg-amber-400"
                  : "bg-emerald-400"
              : "bg-white/10"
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
    <aside
      aria-label="Mission Sector Selector"
      className="flex flex-col justify-between gap-2.5 lg:h-[calc(100dvh-84px)] lg:max-h-[780px]"
    >
      {/* Top Header */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  playMode === "sim"
                    ? "bg-amber-400 shadow-[0_0_8px_rgba(245,184,0,0.9)]"
                    : "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]"
                }`}
              />
              <h2 className="font-display text-xs font-bold tracking-[0.18em] text-slate-200 uppercase">
                {playMode === "sim" ? "SIM SECTORS" : "MISSION SECTORS"}
              </h2>
            </div>
            <p className="mt-0.5 font-mono text-[10px] text-slate-500">
              {playMode === "sim"
                ? "Instant local FHE simulator"
                : `${vaults.length} verified Sepolia vaults`}
            </p>
          </div>
          <span className="font-mono text-[10px] font-bold text-slate-500 tabular-nums">
            {playMode === "sim" ? "03" : String(vaults.length).padStart(2, "0")}
          </span>
        </div>

        {/* Sepolia Filter Tabs */}
        {playMode === "sepolia" && (
          <div className="grid grid-cols-3 gap-1 bg-[#0A0E16]/80 p-0.5 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
            {(
              [
                { key: "all", label: `ALL ${vaults.length}` },
                { key: "active", label: `LIVE ${vaults.filter((v) => v.status === 0).length}` },
                { key: "audited", label: `AUDIT ${vaults.filter((v) => v.status !== 0).length}` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  sfx.click();
                  setFilter(tab.key);
                }}
                className={`py-1 font-mono text-[10px] font-bold tracking-wider transition-colors ${
                  filter === tab.key
                    ? "bg-white/[0.1] text-white"
                    : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Mission Dossiers */}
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
                className={`chamfer-sm group relative w-full overflow-hidden p-3 text-left transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] ${
                  isSelected
                    ? "bg-[#151822]/95 shadow-[0_0_0_1px_rgba(245,184,0,0.55)_inset]"
                    : "bg-[#0B0F18]/80 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset] hover:bg-[#111725]"
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="sector-left-bar"
                    transition={{ type: "spring", duration: 0.28, bounce: 0.12 }}
                    className="absolute inset-y-0 left-0 w-[3px] bg-amber-400 shadow-[0_0_14px_rgba(245,184,0,0.95)]"
                  />
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold tracking-wider text-amber-400/90">
                    SIM-0{sv.id}
                  </span>
                  <div className="flex items-center gap-2">
                    <ThreatBars level={sv.threatLevel} />
                    {sv.cracked ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold text-emerald-400">
                        <CheckCircle weight="fill" className="h-3 w-3" />
                        CRACKED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold text-amber-300">
                        <GameController weight="fill" className="h-3 w-3" />
                        READY
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-1 font-display text-sm font-bold tracking-[0.06em] text-white">
                  {sv.codename}
                </div>

                <div className="mt-2 flex items-baseline justify-between font-mono tabular-nums">
                  <div>
                    <span className="font-display text-lg font-bold text-amber-300">
                      {sv.potBalance}
                    </span>
                    <span className="ml-1 text-[9px] text-slate-500">dCHIP POT</span>
                  </div>
                  <span className="text-[10px] text-slate-400">{sv.entryFee} ENTRY</span>
                </div>

                {/* Mapped intel bar */}
                <div className="mt-2 flex items-center justify-between font-mono text-[9px] text-slate-500">
                  <span>{sv.raids.length} RAIDS</span>
                  <span className={mapped > 0 ? "text-sky-400" : ""}>{mapped}/16 MAPPED</span>
                </div>
                <div className="mt-1 h-[2px] w-full bg-white/[0.06]">
                  <div
                    className="h-full bg-sky-400 transition-[width] duration-300"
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
              className="chamfer-sm h-[108px] animate-pulse bg-[#0E1421]/80 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]"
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
                className={`chamfer-sm group relative w-full overflow-hidden p-3 text-left transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] ${
                  isSelected
                    ? "bg-[#111D24]/95 shadow-[0_0_0_1px_rgba(16,185,129,0.55)_inset]"
                    : "bg-[#0B0F18]/80 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset] hover:bg-[#111725]"
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="sector-left-bar"
                    transition={{ type: "spring", duration: 0.28, bounce: 0.12 }}
                    className={`absolute inset-y-0 left-0 w-[3px] ${
                      v.status === 3
                        ? "bg-emerald-400 shadow-[0_0_14px_rgba(16,185,129,0.95)]"
                        : "bg-emerald-400 shadow-[0_0_14px_rgba(16,185,129,0.95)]"
                    }`}
                  />
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold tracking-wider text-slate-400">
                    SEC-{String(v.id).padStart(2, "0")}
                    <span className="text-slate-600">//</span>
                    <span className={isGenesis ? "text-sky-400" : "text-amber-300"}>
                      {isGenesis ? "RNG" : "ARCH"}
                    </span>
                  </span>

                  <div className="flex items-center gap-2">
                    <ThreatBars level={threat} />
                    {v.status === 3 ? (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[9px] font-bold text-emerald-400">
                        <CheckCircle weight="fill" className="h-3 w-3" />
                        AUDITED
                      </span>
                    ) : v.status === 1 || v.status === 2 ? (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[9px] font-bold text-amber-300">
                        <ShieldWarning weight="fill" className="h-3 w-3" />
                        AUDIT
                      </span>
                    ) : expired ? (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[9px] font-bold text-amber-400">
                        <Clock weight="bold" className="h-3 w-3" />
                        EXP
                      </span>
                    ) : (
                      <span className="font-mono text-[9px] font-semibold text-emerald-400 tabular-nums">
                        {formatRemaining(v.expiresAt, nowSec)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-1 font-display text-sm font-bold tracking-[0.06em] text-white">
                  {codename}
                </div>

                <div className="mt-1.5 flex items-baseline justify-between font-mono tabular-nums">
                  <div>
                    <span className="font-display text-lg font-bold text-amber-300">
                      {formatDchip(v.declaredSeedPot)}
                    </span>
                    <span className="ml-1 text-[9px] text-slate-500">dCHIP POT</span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {formatDchip(v.entryFee)} ENTRY
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between font-mono text-[9px] text-slate-500">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <UsersThree className="h-3 w-3" />
                    {v.raidCount} {v.raidCount === 1 ? "RAID" : "RAIDS"}
                  </span>
                  {v.status === 3 ? (
                    <span className="font-semibold text-emerald-400">KMS TRUTH MAP</span>
                  ) : mapped > 0 ? (
                    <span className="font-semibold text-sky-400 tabular-nums">
                      {mapped}/16 MAPPED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      {isGenesis ? <Cpu className="h-2.5 w-2.5" /> : <Cube className="h-2.5 w-2.5" />}
                      FOG OF WAR
                    </span>
                  )}
                </div>

                {v.status !== 3 && (
                  <div className="mt-1 h-[2px] w-full bg-white/[0.06]">
                    <div
                      className="h-full bg-sky-400 transition-[width] duration-300"
                      style={{ width: `${(mapped / 16) * 100}%` }}
                    />
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Bottom Action */}
      {playMode === "sim" ? (
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onResetSim();
          }}
          className="chamfer-sm inline-flex h-10 w-full items-center justify-center gap-2 bg-[#111623] font-display text-xs font-bold tracking-[0.14em] text-amber-300 uppercase shadow-[0_0_0_1px_rgba(245,184,0,0.32)_inset] transition-[transform,background-color] duration-150 hover:bg-amber-400/15 active:scale-[0.97]"
        >
          <ArrowClockwise weight="bold" className="h-3.5 w-3.5" />
          REGENERATE SIM BOARDS
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onOpenArchitect();
          }}
          className="chamfer-sm inline-flex h-10 w-full items-center justify-center gap-2 bg-[#111623] font-display text-xs font-bold tracking-[0.14em] text-amber-300 uppercase shadow-[0_0_0_1px_rgba(245,184,0,0.35)_inset] transition-[transform,background-color] duration-150 hover:bg-amber-400/15 active:scale-[0.97]"
        >
          <Hammer weight="bold" className="h-3.5 w-3.5" />
          DEPLOY CUSTOM VAULT
        </button>
      )}
    </aside>
  );
}
