"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import {
  useConfidentialBalance,
  useConfidentialIsOperator,
  useConfidentialSetOperator,
  useGrantPermit,
  useHasPermit,
} from "@zama-fhe/react-sdk";
import { toast } from "sonner";
import {
  Check,
  Coin,
  Crosshair,
  Eye,
  GameController,
  Hammer,
  LockKey,
  Plus,
  Radio,
  SpeakerHigh,
  SpeakerSlash,
  SpinnerGap,
} from "@phosphor-icons/react";
import {
  CHIP_ADDRESS,
  DEADFALL_ADDRESS,
  DEADFALL_CHIP_ABI,
  DCHIP_DECIMALS,
  SEPOLIA_CHAIN_ID,
  etherscanTxUrl,
  formatDchip,
  isConfiguredAddress,
} from "@/lib/contracts";
import { sfx } from "@/lib/sfx";
import { useRefreshDeadfall } from "@/hooks/useDeadfallData";
import { WalletControl } from "@/components/WalletControl";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface TopBarProps {
  playMode: "sepolia" | "sim";
  onSelectPlayMode: (mode: "sepolia" | "sim") => void;
  simBalance: number;
  onSimReload: () => void;
  xrayOpen: boolean;
  onToggleXray: () => void;
  activeTab: "breach" | "architect";
  onSelectTab: (tab: "breach" | "architect") => void;
  walletModalOpen: boolean;
  onWalletModalOpenChange: (open: boolean) => void;
}

function DecryptedBalanceValue({ account }: { account: `0x${string}` }) {
  const { data: balance, isLoading, isError } = useConfidentialBalance({
    address: CHIP_ADDRESS,
    account,
  });

  if (isLoading) {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-amber-300">
        <SpinnerGap className="h-3.5 w-3.5 animate-spin" />
        Sync
      </span>
    );
  }
  if (isError) {
    return <span className="font-mono text-xs text-rose-400">Retry</span>;
  }
  return (
    <span className="font-display text-sm font-bold tracking-wide text-emerald-300 tabular-nums">
      {formatDchip(balance ?? 0n, DCHIP_DECIMALS)}
      <span className="ml-1 font-mono text-[10px] font-medium text-emerald-500/80">dCHIP</span>
    </span>
  );
}

export function TopBar({
  playMode,
  onSelectPlayMode,
  simBalance,
  onSimReload,
  xrayOpen,
  onToggleXray,
  activeTab,
  onSelectTab,
  walletModalOpen,
  onWalletModalOpenChange,
}: TopBarProps) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const refresh = useRefreshDeadfall();

  const [muted, setMuted] = useState(false);
  const [minting, setMinting] = useState(false);
  const [mintedFlash, setMintedFlash] = useState(false);

  useEffect(() => {
    setMuted(sfx.isMuted());
  }, []);

  const contractsReady = isConfiguredAddress(CHIP_ADDRESS) && isConfiguredAddress(DEADFALL_ADDRESS);
  const wrongChain = isConnected && chainId !== SEPOLIA_CHAIN_ID;
  const permitTargets = contractsReady ? [CHIP_ADDRESS, DEADFALL_ADDRESS] : [];

  const { data: hasPermit } = useHasPermit(
    { contractAddresses: permitTargets },
    { enabled: Boolean(isConnected && !wrongChain && contractsReady) },
  );
  const grantPermit = useGrantPermit({
    onSuccess: () => {
      sfx.intelSafe();
      toast.success("FHE decryption permit active for this session");
    },
    onError: (err) => toast.error(err.message.slice(0, 110)),
  });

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
      sfx.intelSafe();
      toast.success("Deadfall authorized as ERC-7984 operator");
      void refetchOperator();
      refresh();
    },
    onError: (err) => toast.error(err.message.slice(0, 110)),
  });

  async function handleFaucet() {
    if (!address || !publicClient || !contractsReady) return;
    sfx.click();
    setMinting(true);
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
      setMintedFlash(true);
      refresh();
      toast.success("Minted 500 confidential dCHIP", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      setTimeout(() => setMintedFlash(false), 2400);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message.slice(0, 110) : "Faucet transaction failed",
        { id: toastId },
      );
    } finally {
      setMinting(false);
    }
  }

  function handleApproveOperator() {
    const expiry = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
    setOperator.mutate({ operator: DEADFALL_ADDRESS, until: expiry });
  }

  function toggleAudio() {
    const next = !muted;
    sfx.setMuted(next);
    setMuted(next);
    if (!next) sfx.click();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#05070B]/88 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1540px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-5">
        {/* Left: Emblem + Live Sepolia / Sim Range Switch */}
        <div className="flex items-center gap-3.5">
          <div className="flex items-center gap-2.5">
            <div className="chamfer-sm flex h-9 w-9 items-center justify-center bg-gradient-to-br from-amber-400/25 to-emerald-500/20 text-amber-300 shadow-[0_0_0_1px_rgba(245,184,0,0.45)_inset]">
              <Crosshair weight="bold" className="h-4.5 w-4.5" />
            </div>
            <div className="leading-none">
              <div className="font-display text-lg font-bold tracking-[0.2em] text-white">
                DEADFALL
              </div>
              <div className="mt-0.5 font-mono text-[9px] tracking-[0.18em] text-slate-500 uppercase">
                ZAMA FHEVM // OPS
              </div>
            </div>
          </div>

          <span className="hidden h-5 w-px bg-white/[0.08] sm:block" />

          {/* Physical LIVE SEPOLIA <-> SIM RANGE Mode Selector */}
          <div className="chamfer-sm flex items-center bg-[#0C111B] p-0.5 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset]">
            <button
              type="button"
              onClick={() => {
                if (playMode !== "sepolia") sfx.click();
                onSelectPlayMode("sepolia");
              }}
              className={`relative inline-flex h-7 items-center gap-1.5 px-2.5 font-display text-[11px] font-bold tracking-[0.12em] uppercase transition-colors duration-150 ${
                playMode === "sepolia" ? "text-emerald-300" : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {playMode === "sepolia" && (
                <motion.span
                  layoutId="play-mode-bar"
                  transition={{ type: "spring", duration: 0.28, bounce: 0.12 }}
                  className="chamfer-sm absolute inset-0 bg-emerald-500/15 shadow-[0_0_0_1px_rgba(16,185,129,0.45)_inset]"
                />
              )}
              <Radio weight="fill" className="relative z-10 h-3 w-3" />
              <span className="relative z-10">LIVE SEPOLIA</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (playMode !== "sim") sfx.shieldToggle(true);
                onSelectPlayMode("sim");
              }}
              className={`relative inline-flex h-7 items-center gap-1.5 px-2.5 font-display text-[11px] font-bold tracking-[0.12em] uppercase transition-colors duration-150 ${
                playMode === "sim" ? "text-amber-300" : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {playMode === "sim" && (
                <motion.span
                  layoutId="play-mode-bar"
                  transition={{ type: "spring", duration: 0.28, bounce: 0.12 }}
                  className="chamfer-sm absolute inset-0 bg-amber-400/18 shadow-[0_0_0_1px_rgba(245,184,0,0.48)_inset]"
                />
              )}
              <GameController weight="fill" className="relative z-10 h-3 w-3" />
              <span className="relative z-10">SIM RANGE</span>
            </button>
          </div>
        </div>

        {/* Center: Clean Angled Mission / Architect Tabs (Sepolia mode) */}
        {playMode === "sepolia" && (
          <nav className="hidden items-center gap-5 md:flex">
            {(
              [
                { id: "breach", label: "BREACH OPS", icon: Crosshair },
                { id: "architect", label: "ARCHITECT STUDIO", icon: Hammer },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (!active) sfx.click();
                    onSelectTab(tab.id);
                  }}
                  className={`relative inline-flex h-10 items-center gap-1.5 font-display text-xs font-bold tracking-[0.16em] uppercase transition-colors duration-150 ${
                    active ? "text-white" : "text-slate-500 hover:text-slate-200"
                  }`}
                >
                  <Icon
                    weight={active ? "fill" : "bold"}
                    className={`h-3.5 w-3.5 ${
                      active
                        ? tab.id === "breach"
                          ? "text-emerald-400"
                          : "text-amber-400"
                        : ""
                    }`}
                  />
                  {tab.label}
                  {active && (
                    <motion.span
                      layoutId="nav-underline"
                      transition={{ type: "spring", duration: 0.3, bounce: 0.12 }}
                      className={`absolute right-0 bottom-0 left-0 h-[2px] ${
                        tab.id === "breach"
                          ? "bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.9)]"
                          : "bg-amber-400 shadow-[0_0_12px_rgba(245,184,0,0.9)]"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right: Bankroll + Audio + X-Ray + Wallet HUD */}
        <div className="flex flex-wrap items-center gap-2">
          {playMode === "sim" ? (
            <div className="chamfer-sm flex items-center gap-1 bg-[#0C111B] p-0.5 shadow-[0_0_0_1px_rgba(245,184,0,0.28)_inset]">
              <div className="flex h-7 items-center gap-1.5 px-2.5">
                <Coin weight="fill" className="h-3.5 w-3.5 text-amber-400" />
                <span className="font-display text-sm font-bold text-amber-300 tabular-nums">
                  {simBalance.toLocaleString("en-US")}
                  <span className="ml-1 font-mono text-[10px] text-amber-500/80">SIM dCHIP</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  sfx.intelSafe();
                  onSimReload();
                }}
                className="chamfer-sm inline-flex h-7 items-center gap-1 bg-amber-400/20 px-2 font-mono text-[10px] font-bold text-amber-200 transition-colors hover:bg-amber-400/30 active:scale-[0.96]"
              >
                <Plus weight="bold" className="h-3 w-3" />
                500
              </button>
            </div>
          ) : (
            isConnected &&
            !wrongChain &&
            contractsReady && (
              <div className="chamfer-sm flex items-center gap-1 bg-[#0C111B] p-0.5 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset]">
                <div className="flex h-7 items-center gap-1.5 px-2.5">
                  <Coin weight="duotone" className="h-3.5 w-3.5 text-amber-400" />
                  {hasPermit && address ? (
                    <DecryptedBalanceValue account={address} />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        sfx.click();
                        grantPermit.mutate(permitTargets);
                      }}
                      disabled={grantPermit.isPending}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-300 hover:text-amber-200 disabled:opacity-50"
                    >
                      {grantPermit.isPending ? (
                        <SpinnerGap className="h-3 w-3 animate-spin" />
                      ) : (
                        <LockKey weight="bold" className="h-3 w-3" />
                      )}
                      {grantPermit.isPending ? "Signing..." : "Decrypt dCHIP"}
                    </button>
                  )}
                </div>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={handleFaucet}
                      disabled={minting}
                      className="chamfer-sm inline-flex h-7 items-center gap-1 bg-amber-400/18 px-2.5 font-mono text-[11px] font-bold text-amber-300 transition-[transform,background-color] duration-150 hover:bg-amber-400/28 active:scale-[0.96] disabled:opacity-50"
                    >
                      {minting ? (
                        <SpinnerGap className="h-3 w-3 animate-spin" />
                      ) : mintedFlash ? (
                        <Check weight="bold" className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Plus weight="bold" className="h-3 w-3" />
                      )}
                      {minting ? "Minting" : "500"}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Mint 500 encrypted ERC-7984 dCHIP on Sepolia</TooltipContent>
                </Tooltip>
              </div>
            )
          )}

          {/* Audio Toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggleAudio}
                aria-label={muted ? "Unmute SFX" : "Mute SFX"}
                className="chamfer-sm flex h-8 w-8 items-center justify-center bg-[#0E1420] text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset] transition-[transform,background-color] duration-150 hover:bg-[#172033] active:scale-[0.95]"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {muted ? (
                    <motion.span
                      key="muted"
                      initial={{ opacity: 0, scale: 0.3, filter: "blur(3px)" }}
                      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                      exit={{ opacity: 0, scale: 0.3, filter: "blur(3px)" }}
                      transition={{ duration: 0.14 }}
                    >
                      <SpeakerSlash className="h-4 w-4 text-slate-500" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="on"
                      initial={{ opacity: 0, scale: 0.3, filter: "blur(3px)" }}
                      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                      exit={{ opacity: 0, scale: 0.3, filter: "blur(3px)" }}
                      transition={{ duration: 0.14 }}
                    >
                      <SpeakerHigh weight="duotone" className="h-4 w-4 text-emerald-400" />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </TooltipTrigger>
            <TooltipContent>{muted ? "Enable tactical audio" : "Mute tactical audio"}</TooltipContent>
          </Tooltip>

          {/* Ciphertext X-Ray */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onToggleXray();
                }}
                className={`chamfer-sm inline-flex h-8 items-center gap-1.5 px-2.5 font-display text-[11px] font-bold tracking-[0.12em] uppercase transition-[transform,background-color,color,box-shadow] duration-150 active:scale-[0.96] ${
                  xrayOpen
                    ? "bg-sky-400/20 text-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,0.55)_inset]"
                    : "bg-[#0E1420] text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset] hover:bg-[#172033] hover:text-white"
                }`}
              >
                <Eye weight={xrayOpen ? "fill" : "bold"} className="h-3.5 w-3.5 text-sky-400" />
                X-RAY
              </button>
            </TooltipTrigger>
            <TooltipContent>Inspect live on-chain FHE bytes32 handles & ACLs</TooltipContent>
          </Tooltip>

          {/* Multi-Wallet HUD */}
          <WalletControl
            isOperator={isOperator}
            onApproveOperator={handleApproveOperator}
            approvingOperator={setOperator.isPending}
            modalOpen={walletModalOpen}
            onModalOpenChange={onWalletModalOpenChange}
          />
        </div>
      </div>

      {/* Mobile Tab Row */}
      {playMode === "sepolia" && (
        <div className="flex items-center gap-1.5 border-t border-white/[0.06] px-4 py-1.5 md:hidden">
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onSelectTab("breach");
            }}
            className={`chamfer-sm flex-1 py-1.5 font-display text-[11px] font-bold tracking-wider ${
              activeTab === "breach"
                ? "bg-emerald-500/15 text-emerald-300 shadow-[0_0_0_1px_rgba(16,185,129,0.4)_inset]"
                : "bg-[#0D121D] text-slate-400"
            }`}
          >
            BREACH OPS
          </button>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onSelectTab("architect");
            }}
            className={`chamfer-sm flex-1 py-1.5 font-display text-[11px] font-bold tracking-wider ${
              activeTab === "architect"
                ? "bg-amber-400/15 text-amber-300 shadow-[0_0_0_1px_rgba(245,184,0,0.4)_inset]"
                : "bg-[#0D121D] text-slate-400"
            }`}
          >
            ARCHITECT STUDIO
          </button>
        </div>
      )}
    </header>
  );
}
