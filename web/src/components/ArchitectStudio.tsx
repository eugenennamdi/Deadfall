"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import {
  useConfidentialIsOperator,
  useConfidentialSetOperator,
  useEncrypt,
} from "@zama-fhe/react-sdk";
import { toast } from "sonner";
import {
  Cpu,
  Cube,
  Hammer,
  LockKey,
  Skull,
  SpinnerGap,
  Trophy,
} from "@phosphor-icons/react";
import {
  CHIP_ADDRESS,
  DEADFALL_ABI,
  DEADFALL_ADDRESS,
  SEPOLIA_CHAIN_ID,
  etherscanTxUrl,
  isConfiguredAddress,
  parseDchip,
} from "@/lib/contracts";
import { isInnerTile, tileCoord, tileToBit } from "@/lib/grid";
import { sfx } from "@/lib/sfx";
import { useRefreshDeadfall } from "@/hooks/useDeadfallData";
import { Button } from "@/components/ui/button";

interface ArchitectStudioProps {
  onVaultCreated: (vaultId?: number) => void;
}

const DURATION_PRESETS = [
  { label: "1 Hour", seconds: 3600 },
  { label: "24 Hours", seconds: 86400 },
  { label: "7 Days", seconds: 7 * 86400 },
  { label: "14 Days", seconds: 14 * 86400 },
] as const;

export function ArchitectStudio({ onVaultCreated }: ArchitectStudioProps) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const encrypt = useEncrypt();
  const refresh = useRefreshDeadfall();

  const [mode, setMode] = useState<"architect" | "genesis">("architect");
  const [brush, setBrush] = useState<"core" | "trap">("trap");
  const [coreTile, setCoreTile] = useState<number>(5);
  const [trapTiles, setTrapTiles] = useState<number[]>([0, 6, 9, 10, 14]);
  const [entryFeeStr, setEntryFeeStr] = useState("10");
  const [seedPotStr, setSeedPotStr] = useState("100");
  const [durationSec, setDurationSec] = useState<number>(7 * 86400);
  const [submitting, setSubmitting] = useState(false);

  const contractsReady = isConfiguredAddress(CHIP_ADDRESS) && isConfiguredAddress(DEADFALL_ADDRESS);
  const wrongChain = isConnected && chainId !== SEPOLIA_CHAIN_ID;

  const { data: isOperator, refetch: refetchOperator } = useConfidentialIsOperator(
    {
      address: contractsReady ? CHIP_ADDRESS : undefined,
      spender: contractsReady ? DEADFALL_ADDRESS : undefined,
      holder: address,
    },
    { enabled: Boolean(isConnected && !wrongChain && contractsReady && address) },
  );

  const setOperator = useConfidentialSetOperator(CHIP_ADDRESS, {
    onSuccess: () => {
      void refetchOperator();
    },
  });

  function handleTileClick(tile: number) {
    if (mode !== "architect") return;
    if (brush === "core") {
      if (!isInnerTile(tile)) {
        sfx.stepUndo();
        toast.info("Core must be placed inside the 2×2 inner sector (B2, C2, B3, C3)");
        return;
      }
      sfx.intelSafe();
      setCoreTile(tile);
      setTrapTiles((prev) => prev.filter((t) => t !== tile));
    } else {
      if (tile === coreTile) {
        sfx.stepUndo();
        toast.info("Cannot arm a Deadfall trap on top of the Core");
        return;
      }
      setTrapTiles((prev) => {
        if (prev.includes(tile)) {
          sfx.stepUndo();
          return prev.filter((t) => t !== tile);
        }
        if (prev.length >= 5) {
          sfx.stepUndo();
          toast.warning("Maximum 5 Deadfall traps per vault");
          return prev;
        }
        sfx.stepSelect(Math.min(prev.length, 3));
        return [...prev, tile];
      });
    }
  }

  async function handleDeployVault() {
    if (!address || !publicClient || !contractsReady) return;
    const entryFee = parseDchip(entryFeeStr);
    const seedPot = parseDchip(seedPotStr);
    if (entryFee <= 0n || seedPot <= 0n) {
      toast.error("Entry fee and seed pot must be greater than 0 dCHIP");
      return;
    }

    sfx.breachLaunch();
    setSubmitting(true);
    const toastId = toast.loading(
      mode === "genesis"
        ? "Spawning zero-human Genesis Vault on Sepolia..."
        : "Encrypting Core & 5 Deadfall traps in TFHE WASM...",
    );

    try {
      if (!isOperator) {
        toast.loading("Authorizing Deadfall as ERC-7984 operator...", { id: toastId });
        const expiry = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
        await setOperator.mutateAsync({ operator: DEADFALL_ADDRESS, until: expiry });
      }

      let hash: `0x${string}`;
      if (mode === "genesis") {
        toast.loading("Submitting Genesis RNG vault to Sepolia...", { id: toastId });
        hash = await writeContractAsync({
          address: DEADFALL_ADDRESS,
          abi: DEADFALL_ABI,
          functionName: "createGenesisVault",
          args: [entryFee, seedPot, BigInt(durationSec)],
          chainId: SEPOLIA_CHAIN_ID,
        });
      } else {
        const trapMasks: bigint[] = [0n, 0n, 0n, 0n, 0n];
        trapTiles.forEach((t, idx) => {
          trapMasks[idx] = tileToBit(t);
        });

        const encrypted = await encrypt.mutateAsync({
          values: [
            { type: "euint16", value: tileToBit(coreTile) },
            { type: "euint16", value: trapMasks[0]! },
            { type: "euint16", value: trapMasks[1]! },
            { type: "euint16", value: trapMasks[2]! },
            { type: "euint16", value: trapMasks[3]! },
            { type: "euint16", value: trapMasks[4]! },
          ],
          contractAddress: DEADFALL_ADDRESS,
          userAddress: address,
        });

        toast.loading("Broadcasting encrypted Architect Vault to Sepolia...", { id: toastId });
        hash = await writeContractAsync({
          address: DEADFALL_ADDRESS,
          abi: DEADFALL_ABI,
          functionName: "createArchitectVault",
          args: [
            encrypted.encryptedValues[0]!,
            [
              encrypted.encryptedValues[1]!,
              encrypted.encryptedValues[2]!,
              encrypted.encryptedValues[3]!,
              encrypted.encryptedValues[4]!,
              encrypted.encryptedValues[5]!,
            ],
            encrypted.inputProof,
            entryFee,
            seedPot,
            BigInt(durationSec),
          ],
          chainId: SEPOLIA_CHAIN_ID,
        });
      }

      toast.loading("Waiting for Sepolia confirmation...", { id: toastId });
      await publicClient.waitForTransactionReceipt({ hash });

      const total = (await publicClient.readContract({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "vaultCount",
      })) as bigint;

      sfx.coreVictory();
      refresh();
      const createdId = total > 0n ? Number(total - 1n) : undefined;
      toast.success(`Vault #${createdId ?? ""} deployed live on Sepolia!`, {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      onVaultCreated(createdId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Vault deployment failed", {
        id: toastId,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(360px,1.15fr)_minmax(340px,0.85fr)]">
      {/* Left: Armored Blueprint Matrix */}
      <section className="chamfer-md bg-[#0B0F18]/92 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset,0_28px_80px_-20px_rgba(0,0,0,0.9)]">
        <div className="flex h-full flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="chamfer-sm flex h-8 w-8 items-center justify-center bg-amber-400/18 text-amber-300 shadow-[0_0_0_1px_rgba(245,184,0,0.4)_inset]">
                <Hammer weight="bold" className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold tracking-[0.1em] text-white uppercase">
                  ARCHITECT STUDIO
                </h2>
                <p className="font-mono text-[10px] text-slate-400">
                  Craft an encrypted vault or spawn a zero-human Genesis RNG board
                </p>
              </div>
            </div>

            {/* Sliding Mode Switch */}
            <div className="chamfer-sm flex items-center gap-1 bg-[#06090F] p-1 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset]">
              {(
                [
                  { id: "architect", label: "ARCHITECT", icon: Cube },
                  { id: "genesis", label: "GENESIS RNG", icon: Cpu },
                ] as const
              ).map((m) => {
                const active = mode === m.id;
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (!active) sfx.click();
                      setMode(m.id);
                    }}
                    className={`relative inline-flex h-7 items-center gap-1.5 px-2.5 font-display text-[10px] font-bold tracking-[0.12em] uppercase transition-colors duration-150 ${
                      active ? "text-white" : "text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="studio-mode-pill"
                        transition={{ type: "spring", duration: 0.3, bounce: 0.14 }}
                        className={`chamfer-sm absolute inset-0 ${
                          m.id === "architect"
                            ? "bg-amber-400/20 shadow-[0_0_0_1px_rgba(245,184,0,0.45)_inset]"
                            : "bg-sky-400/20 shadow-[0_0_0_1px_rgba(56,189,248,0.45)_inset]"
                        }`}
                      />
                    )}
                    <Icon weight="bold" className="relative z-10 h-3 w-3" />
                    <span className="relative z-10">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-3">
            {mode === "architect" ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setBrush("core");
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-bold transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                      brush === "core"
                        ? "bg-emerald-500/18 text-emerald-300 shadow-[0_0_0_1.5px_rgba(16,185,129,0.6)_inset]"
                        : "bg-[#141C2B] text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] hover:text-slate-200"
                    }`}
                  >
                    <Trophy weight="fill" className="h-3.5 w-3.5" />
                    PLACE CORE ({tileCoord(coreTile)})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setBrush("trap");
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-bold transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                      brush === "trap"
                        ? "bg-rose-500/18 text-rose-300 shadow-[0_0_0_1.5px_rgba(244,63,94,0.6)_inset]"
                        : "bg-[#141C2B] text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] hover:text-slate-200"
                    }`}
                  >
                    <Skull weight="fill" className="h-3.5 w-3.5" />
                    ARM TRAPS ({trapTiles.length}/5)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sfx.stepUndo();
                    setTrapTiles([]);
                  }}
                  className="font-mono text-[10px] text-slate-500 underline underline-offset-2 hover:text-slate-300"
                >
                  Clear Traps
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-sky-500/10 px-3.5 py-2.5 font-mono text-[11px] text-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,0.28)_inset]">
                ON-CHAIN FHE RNG: <code className="text-sky-200">FHE.randEuint8()</code> places 1 inner Core & up to 5 traps blindly. Not even you know the layout until cracked or expired.
              </div>
            )}

            <div className="chamfer-md relative aspect-square w-full bg-[#080C14] p-2.5 shadow-[0_0_0_1px_rgba(255,255,255,0.1)_inset,0_24px_60px_-14px_rgba(0,0,0,0.95)]">
              <div className="pointer-events-none absolute inset-[25.5%] z-10 border border-dashed border-emerald-400/40" />
              <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-2">
                {Array.from({ length: 16 }, (_, tile) => {
                  const inner = isInnerTile(tile);
                  const isCore = mode === "architect" && tile === coreTile;
                  const isTrap = mode === "architect" && trapTiles.includes(tile);

                  let cls =
                    "bg-gradient-to-b from-[#151C2B] to-[#0D121D] shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset,0_0_0_1px_rgba(255,255,255,0.07)_inset] hover:from-[#1B2438]";
                  if (mode === "genesis") {
                    cls = inner
                      ? "bg-sky-500/10 shadow-[0_0_0_1px_rgba(56,189,248,0.28)_inset] armor-hatch"
                      : "bg-[#111724] shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset] armor-hatch";
                  } else if (isCore) {
                    cls =
                      "bg-gradient-to-b from-emerald-500/28 to-emerald-950/60 shadow-[0_0_0_1.5px_rgba(16,185,129,0.85)_inset,0_0_24px_-6px_rgba(16,185,129,0.5)]";
                  } else if (isTrap) {
                    cls =
                      "bg-gradient-to-b from-rose-500/24 to-rose-950/55 shadow-[0_0_0_1.5px_rgba(244,63,94,0.85)_inset,0_0_20px_-6px_rgba(244,63,94,0.45)]";
                  } else if (brush === "core" && inner) {
                    cls =
                      "bg-emerald-500/8 shadow-[0_0_0_1px_rgba(16,185,129,0.4)_inset] hover:bg-emerald-500/18";
                  }

                  return (
                    <button
                      key={tile}
                      type="button"
                      disabled={mode === "genesis"}
                      onClick={() => handleTileClick(tile)}
                      className={`chamfer-sm tactical-tile-hover relative flex flex-col items-center justify-center transition-[transform,background-color,box-shadow] duration-150 focus:outline-none ${cls} ${
                        mode === "architect" ? "cursor-pointer active:scale-[0.95]" : "cursor-default"
                      }`}
                    >
                      <span className="absolute top-1.5 left-2 font-mono text-[10px] text-slate-500">
                        {tileCoord(tile)}
                      </span>
                      {inner && (
                        <span className="absolute top-1.5 right-1.5 font-mono text-[8px] font-bold text-emerald-400/65">
                          INNER
                        </span>
                      )}
                      {mode === "genesis" ? (
                        <span className="font-mono text-xs text-sky-400/55">RNG</span>
                      ) : isCore ? (
                        <div className="flex flex-col items-center text-emerald-300">
                          <Trophy weight="fill" className="h-6 w-6" />
                          <span className="mt-0.5 font-mono text-[9px] font-bold">CORE</span>
                        </div>
                      ) : isTrap ? (
                        <div className="flex flex-col items-center text-rose-400">
                          <Skull weight="fill" className="h-5 w-5" />
                          <span className="mt-0.5 font-mono text-[9px] font-bold">TRAP</span>
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Right: Stakes & Deployment Deck */}
      <section className="chamfer-md bg-[#0B0F18]/92 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset,0_20px_60px_-20px_rgba(0,0,0,0.9)]">
        <div className="flex h-full flex-col justify-between gap-5">
          <div className="flex flex-col gap-4">
            <h3 className="font-display text-sm font-bold tracking-[0.14em] text-slate-100 uppercase">
              Vault Economics & Encryption
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] text-slate-400">Entry Fee (dCHIP)</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={entryFeeStr}
                  onChange={(e) => setEntryFeeStr(e.target.value)}
                  className="h-10 rounded-xl bg-[#0A0E16] px-3 font-mono text-sm font-bold text-white shadow-[0_0_0_1px_rgba(255,255,255,0.1)_inset] outline-none transition-[box-shadow] duration-150 focus:shadow-[0_0_0_1.5px_rgba(245,158,11,0.65)_inset] tabular-nums"
                />
                <span className="font-mono text-[10px] text-slate-500">
                  Aegis Shield auto-set to +{Number(entryFeeStr || 0) / 2} dCHIP
                </span>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] text-slate-400">Initial Seed Pot (dCHIP)</span>
                <input
                  type="number"
                  min="1"
                  step="10"
                  value={seedPotStr}
                  onChange={(e) => setSeedPotStr(e.target.value)}
                  className="h-10 rounded-xl bg-[#0A0E16] px-3 font-mono text-sm font-bold text-amber-300 shadow-[0_0_0_1px_rgba(255,255,255,0.1)_inset] outline-none transition-[box-shadow] duration-150 focus:shadow-[0_0_0_1.5px_rgba(245,158,11,0.65)_inset] tabular-nums"
                />
                <span className="font-mono text-[10px] text-slate-500">
                  Defend until expiry to reclaim pot + all raid fees
                </span>
              </label>
            </div>

            <div>
              <span className="mb-2 block font-mono text-[11px] text-slate-400">
                Vault Heist Window
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DURATION_PRESETS.map((preset) => (
                  <button
                    key={preset.seconds}
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setDurationSec(preset.seconds);
                    }}
                    className={`h-9 rounded-lg font-mono text-xs font-semibold transition-[background-color,box-shadow,color,transform] duration-150 active:scale-[0.97] ${
                      durationSec === preset.seconds
                        ? "bg-amber-400/16 text-amber-200 shadow-[0_0_0_1.5px_rgba(245,158,11,0.55)_inset]"
                        : "bg-[#0A0E16] text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset] hover:text-slate-200"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl bg-[#0A0E16] p-3.5 font-mono text-[11px] text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
              <div className="flex items-center gap-1.5 font-bold text-slate-200">
                <LockKey weight="fill" className="h-3.5 w-3.5 text-emerald-400" />
                Zero-Cheat On-Chain Enforcements
              </div>
              <p>• Core is validated inside 0x0660; invalid cores fall back to FHE RNG.</p>
              <p>• Non-1-hot trap inputs are branchlessly zeroed; core overlap is stripped.</p>
              <p>• Board handles remain strictly allowThis until cracked or expired.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDeployVault}
            disabled={!isConnected || wrongChain || !contractsReady || submitting}
            className={`chamfer-cta flex h-12 w-full items-center justify-center gap-2 font-display text-sm font-bold tracking-[0.14em] uppercase transition-[transform,background-color,opacity] duration-150 active:scale-[0.97] disabled:opacity-45 ${
              mode === "genesis"
                ? "bg-sky-400 text-slate-950 hover:bg-sky-300"
                : "bg-[#F5B800] text-slate-950 hover:bg-[#FFC926]"
            }`}
          >
            {submitting ? (
              <SpinnerGap className="h-4 w-4 animate-spin" />
            ) : mode === "genesis" ? (
              <Cpu weight="bold" className="h-4 w-4" />
            ) : (
              <LockKey weight="bold" className="h-4 w-4" />
            )}
            {!isConnected
              ? "CONNECT WALLET TO DEPLOY"
              : wrongChain
                ? "SWITCH TO SEPOLIA"
                : mode === "genesis"
                  ? "SPAWN GENESIS VAULT (RNG)"
                  : "ENCRYPT & DEPLOY VAULT"}
          </button>
        </div>
      </section>
    </div>
  );
}
