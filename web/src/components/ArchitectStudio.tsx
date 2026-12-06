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
import { LockKey, SpinnerGap } from "@phosphor-icons/react";
import {
  CHIP_ADDRESS,
  DEADFALL_ABI,
  DEADFALL_ADDRESS,
  DEADFALL_CHIP_ABI,
  SEPOLIA_CHAIN_ID,
  etherscanTxUrl,
  isConfiguredAddress,
  parseDchip,
} from "@/lib/contracts";
import { isInnerTile, tileCoord, tileToBit } from "@/lib/grid";
import { sfx } from "@/lib/sfx";
import { useRefreshDeadfall } from "@/hooks/useDeadfallData";
import { DeadfallTrapIcon, VaultCoreIcon } from "@/components/BrandAssets";

interface ArchitectStudioProps {
  balanceHandle: string | undefined;
  onOpenWalletModal: () => void;
  onVaultCreated: (vaultId?: number) => void;
}

const DURATION_PRESETS = [
  { label: "1 Hour", seconds: 3600 },
  { label: "24 Hours", seconds: 86400 },
  { label: "7 Days", seconds: 7 * 86400 },
  { label: "14 Days", seconds: 14 * 86400 },
] as const;

export function ArchitectStudio({
  balanceHandle,
  onOpenWalletModal,
  onVaultCreated,
}: ArchitectStudioProps) {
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
  const [claimingFaucet, setClaimingFaucet] = useState(false);

  const contractsReady = isConfiguredAddress(CHIP_ADDRESS) && isConfiguredAddress(DEADFALL_ADDRESS);
  const wrongChain = isConnected && chainId !== SEPOLIA_CHAIN_ID;

  const needsInitialFaucet =
    isConnected &&
    !wrongChain &&
    balanceHandle === "0x0000000000000000000000000000000000000000000000000000000000000000";

  async function handleClaimFaucet() {
    if (!address || !publicClient || !contractsReady) return;
    sfx.click();
    setClaimingFaucet(true);
    const toastId = toast.loading("Minting 500 encrypted dCHIP on Sepolia...");
    try {
      const hash = await writeContractAsync({
        address: CHIP_ADDRESS,
        abi: DEADFALL_CHIP_ABI,
        functionName: "faucet",
        chainId: SEPOLIA_CHAIN_ID,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      sfx.intelSafe();
      refresh();
      toast.success("Minted 500 confidential dCHIP.", { id: toastId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 110) : "Faucet transaction failed.", {
        id: toastId,
      });
    } finally {
      setClaimingFaucet(false);
    }
  }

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
        toast.info("Place the Core inside the 2×2 center bay (B2, C2, B3, C3).");
        return;
      }
      sfx.intelSafe();
      setCoreTile(tile);
      setTrapTiles((prev) => prev.filter((t) => t !== tile));
    } else {
      if (tile === coreTile) {
        sfx.stepUndo();
        toast.info("Cannot place a Deadfall on the Core tile.");
        return;
      }
      setTrapTiles((prev) => {
        if (prev.includes(tile)) {
          sfx.stepUndo();
          return prev.filter((t) => t !== tile);
        }
        if (prev.length >= 5) {
          sfx.stepUndo();
          toast.warning("Maximum 5 Deadfall traps per vault.");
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
      toast.error("Entry fee and seed pot must be greater than 0 dCHIP.");
      return;
    }

    sfx.breachLaunch();
    setSubmitting(true);
    const toastId = toast.loading(
      mode === "genesis"
        ? "Deploying on-chain Genesis RNG vault on Sepolia..."
        : "Encrypting Core and Deadfall traps in TFHE WASM...",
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

        toast.loading("Broadcasting encrypted Architect vault to Sepolia...", { id: toastId });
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
      toast.success(`Vault #${createdId ?? ""} deployed on Sepolia.`, {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      onVaultCreated(createdId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Vault deployment failed.", {
        id: toastId,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(360px,1.15fr)_minmax(340px,0.85fr)]">
      {/* Left: Blueprint Matrix */}
      <section className="chamfer-md bg-[#0C1017]/94 p-5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset,0_28px_80px_-20px_rgba(0,0,0,0.9)]">
        <div className="flex h-full flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div>
              <h1 className="font-display text-lg font-bold tracking-[0.12em] text-[#F1F4F8] uppercase">
                Architect Studio
              </h1>
              <p className="mt-0.5 font-mono text-[10px] text-[#7D8796]">
                Encrypt a custom 4×4 board or deploy a blind on-chain Genesis RNG vault
              </p>
            </div>

            <div className="flex items-center rounded-[2px] bg-[#07090C] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset]">
              {(
                [
                  { id: "architect", label: "Architect" },
                  { id: "genesis", label: "Genesis RNG" },
                ] as const
              ).map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (!active) sfx.click();
                      setMode(m.id);
                    }}
                    className={`relative inline-flex h-7 items-center px-3 font-mono text-[10px] font-semibold tracking-[0.12em] uppercase transition-colors duration-150 ${
                      active ? "text-[#F1F4F8]" : "text-[#6D7788] hover:text-[#B8C2D1]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="studio-mode-pill"
                        transition={{ type: "spring", duration: 0.28, bounce: 0.1 }}
                        className="absolute inset-0 rounded-[1px] bg-[#18202D] shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                      />
                    )}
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
                    className={`inline-flex h-8 items-center gap-1.5 rounded-[2px] px-3 font-mono text-[10px] font-semibold uppercase transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                      brush === "core"
                        ? "bg-[#22B573]/16 text-[#22B573] shadow-[0_0_0_1px_rgba(34,181,115,0.55)_inset]"
                        : "bg-[#121721] text-[#8B95A5] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] hover:text-[#F1F4F8]"
                    }`}
                  >
                    <VaultCoreIcon className="h-3.5 w-3.5" />
                    Core ({tileCoord(coreTile)})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setBrush("trap");
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-[2px] px-3 font-mono text-[10px] font-semibold uppercase transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                      brush === "trap"
                        ? "bg-[#E04646]/16 text-[#F27A7A] shadow-[0_0_0_1px_rgba(224,70,70,0.55)_inset]"
                        : "bg-[#121721] text-[#8B95A5] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] hover:text-[#F1F4F8]"
                    }`}
                  >
                    <DeadfallTrapIcon state="armed" className="h-3.5 w-3.5" />
                    Traps ({trapTiles.length}/5)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sfx.stepUndo();
                    setTrapTiles([]);
                  }}
                  className="font-mono text-[10px] text-[#6D7788] underline underline-offset-2 hover:text-[#D5DDE8]"
                >
                  Clear Traps
                </button>
              </div>
            ) : (
              <div className="rounded-[2px] bg-[#121721] px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-[#B8C2D1] shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset]">
                <code className="text-[#E5A00D]">FHE.randEuint8()</code> places 1 inner Core and up
                to 5 traps blindly on-chain. No human knows the layout until cracked or expired.
              </div>
            )}

            <div className="chamfer-md relative aspect-square w-full bg-[#080B10] p-2.5 shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset]">
              <div className="pointer-events-none absolute inset-[25.5%] z-10 border border-dashed border-[#22B573]/38" />
              <div className="grid h-full w-full grid-cols-4 grid-rows-4 gap-2">
                {Array.from({ length: 16 }, (_, tile) => {
                  const inner = isInnerTile(tile);
                  const isCore = mode === "architect" && tile === coreTile;
                  const isTrap = mode === "architect" && trapTiles.includes(tile);

                  let cls =
                    "bg-gradient-to-b from-[#141923] to-[#0D1119] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset] hover:from-[#1A212E]";
                  if (mode === "genesis") {
                    cls = inner
                      ? "bg-[#121922] shadow-[0_0_0_1px_rgba(34,181,115,0.28)_inset] armor-hatch"
                      : "bg-[#0F131B] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset] armor-hatch";
                  } else if (isCore) {
                    cls =
                      "bg-gradient-to-b from-[#22B573]/24 to-[#0B1F17] shadow-[0_0_0_1.5px_rgba(34,181,115,0.85)_inset]";
                  } else if (isTrap) {
                    cls =
                      "bg-gradient-to-b from-[#E04646]/22 to-[#210D10] shadow-[0_0_0_1.5px_rgba(224,70,70,0.8)_inset]";
                  } else if (brush === "core" && inner) {
                    cls =
                      "bg-[#22B573]/8 shadow-[0_0_0_1px_rgba(34,181,115,0.35)_inset] hover:bg-[#22B573]/16";
                  }

                  return (
                    <button
                      key={tile}
                      type="button"
                      disabled={mode === "genesis"}
                      onClick={() => handleTileClick(tile)}
                      className={`chamfer-sm tactical-tile-hover relative flex flex-col items-center justify-center transition-[transform,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] ${cls} ${
                        mode === "architect" ? "cursor-pointer active:scale-[0.95]" : "cursor-default"
                      }`}
                    >
                      <span className="absolute top-1.5 left-2 font-mono text-[10px] text-[#5A6577]">
                        {tileCoord(tile)}
                      </span>
                      {mode === "genesis" ? (
                        <span className="font-mono text-[10px] tracking-wider text-[#6D7788]">
                          RNG
                        </span>
                      ) : isCore ? (
                        <div className="flex flex-col items-center text-[#22B573]">
                          <VaultCoreIcon className="h-6 w-6" />
                          <span className="mt-1 font-display text-[9px] font-bold tracking-[0.14em]">
                            CORE
                          </span>
                        </div>
                      ) : isTrap ? (
                        <div className="flex flex-col items-center text-[#E04646]">
                          <DeadfallTrapIcon state="armed" className="h-5 w-5" />
                          <span className="mt-1 font-display text-[9px] font-bold tracking-[0.12em]">
                            TRAP
                          </span>
                        </div>
                      ) : (
                        <span
                          className={`h-1.5 w-1.5 rotate-45 ${
                            inner ? "bg-[#22B573]/30" : "bg-[#F1F4F8]/10"
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Right: Stakes & Encryption Spec */}
      <section className="chamfer-md bg-[#0C1017]/94 p-5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset,0_20px_60px_-20px_rgba(0,0,0,0.9)]">
        <div className="flex h-full flex-col justify-between gap-5">
          <div className="flex flex-col gap-4">
            <h2 className="border-b border-white/[0.08] pb-3.5 font-display text-sm font-bold tracking-[0.14em] text-[#F1F4F8] uppercase">
              Vault Economics &amp; Rules
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] text-[#8B95A5]">Entry Fee (dCHIP)</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={entryFeeStr}
                  onChange={(e) => setEntryFeeStr(e.target.value)}
                  className="h-10 rounded-[2px] bg-[#080B10] px-3 font-mono text-sm font-bold text-[#F1F4F8] shadow-[0_0_0_1px_rgba(241,244,248,0.12)_inset] outline-none transition-[box-shadow] duration-150 focus:shadow-[0_0_0_1.5px_rgba(229,160,13,0.75)_inset] tabular-nums"
                />
                <span className="font-mono text-[10px] text-[#6D7788]">
                  Aegis Shield auto-set to +{Number(entryFeeStr || 0) / 2} dCHIP
                </span>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] text-[#8B95A5]">Seed Pot (dCHIP)</span>
                <input
                  type="number"
                  min="1"
                  step="10"
                  value={seedPotStr}
                  onChange={(e) => setSeedPotStr(e.target.value)}
                  className="h-10 rounded-[2px] bg-[#080B10] px-3 font-mono text-sm font-bold text-[#E5A00D] shadow-[0_0_0_1px_rgba(241,244,248,0.12)_inset] outline-none transition-[box-shadow] duration-150 focus:shadow-[0_0_0_1.5px_rgba(229,160,13,0.75)_inset] tabular-nums"
                />
                <span className="font-mono text-[10px] text-[#6D7788]">
                  Defend until expiry to reclaim pot and raid fees
                </span>
              </label>
            </div>

            <div>
              <span className="mb-2 block font-mono text-[11px] text-[#8B95A5]">
                Heist Window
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
                    className={`h-9 rounded-[2px] font-mono text-xs font-semibold transition-[background-color,box-shadow,color,transform] duration-150 active:scale-[0.97] ${
                      durationSec === preset.seconds
                        ? "bg-[#E5A00D]/16 text-[#E5A00D] shadow-[0_0_0_1px_rgba(229,160,13,0.55)_inset]"
                        : "bg-[#080B10] text-[#8B95A5] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] hover:text-[#F1F4F8]"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-white/[0.08] pt-3.5 font-mono text-[11px] text-[#8B95A5]">
              <div className="flex items-center gap-1.5 font-semibold text-[#D5DDE8]">
                <LockKey weight="fill" className="h-3.5 w-3.5 text-[#E5A00D]" />
                On-Chain Protocol Invariants
              </div>
              <p>· Core is validated inside 0x0660; invalid cores fall back to FHE RNG.</p>
              <p>· Non-1-hot trap inputs are branchlessly zeroed; core overlap is stripped.</p>
              <p>· Board handles remain strictly allowThis until cracked or expired.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isConnected) {
                sfx.click();
                onOpenWalletModal();
              } else if (needsInitialFaucet) {
                void handleClaimFaucet();
              } else {
                void handleDeployVault();
              }
            }}
            disabled={isConnected && (wrongChain || !contractsReady || submitting || claimingFaucet)}
            className="chamfer-sm flex h-11 w-full items-center justify-center gap-2 bg-[#E5A00D] font-display text-xs font-bold tracking-[0.16em] text-[#07090C] uppercase shadow-[0_10px_28px_-10px_rgba(229,160,13,0.45)] transition-[transform,background-color,opacity] duration-150 hover:bg-[#F0B429] active:scale-[0.98] disabled:opacity-40"
          >
            {(submitting || claimingFaucet) && <SpinnerGap className="h-4 w-4 animate-spin" />}
            {!isConnected
              ? "Connect Wallet"
              : wrongChain
                ? "Switch to Sepolia"
                : needsInitialFaucet
                  ? claimingFaucet
                    ? "Minting 500 dCHIP..."
                    : "Step 1 · Claim 500 Free dCHIP"
                  : mode === "genesis"
                    ? "Deploy Genesis Vault"
                    : "Encrypt & Deploy Vault"}
          </button>
        </div>
      </section>
    </div>
  );
}
