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
  Hammer,
  LockKey,
  Plus,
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
  xrayOpen: boolean;
  onToggleXray: () => void;
  activeTab: "breach" | "architect";
  onSelectTab: (tab: "breach" | "architect") => void;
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
        Syncing
      </span>
    );
  }
  if (isError) {
    return <span className="font-mono text-xs text-rose-400">Retry</span>;
  }
  return (
    <span className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
      {formatDchip(balance ?? 0n, DCHIP_DECIMALS)}
      <span className="ml-1 text-[10px] font-medium text-emerald-500/80">dCHIP</span>
    </span>
  );
}

export function TopBar({
  xrayOpen,
  onToggleXray,
  activeTab,
  onSelectTab,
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
      toast.success("FHE decryption permit authorized for this session");
    },
    onError: (err) => {
      toast.error(err.message.slice(0, 110));
    },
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
    onError: (err) => {
      toast.error(err.message.slice(0, 110));
    },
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
      setTimeout(() => setMintedFlash(false), 2600);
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
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#06080D]/82 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        {/* Left: Emblem + Sliding Mode Switcher */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-400 shadow-[0_0_0_1px_rgba(16,185,129,0.35)_inset,0_0_24px_-6px_rgba(16,185,129,0.55)]">
              <Crosshair weight="bold" className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-sans text-base font-bold tracking-[0.16em] text-white">
                  DEADFALL
                </span>
                <span className="hidden rounded-md bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-emerald-400 shadow-[0_0_0_1px_rgba(16,185,129,0.25)_inset] sm:inline-block">
                  FHEVM · SEPOLIA
                </span>
              </div>
              <p className="hidden font-mono text-[10px] tracking-wider text-slate-500 md:block">
                BLIND 4×4 HEIST PROTOCOL
              </p>
            </div>
          </div>

          {/* Sliding Capsule Navigation (Emil layoutId choreography) */}
          <nav className="hidden items-center gap-1 rounded-xl bg-[#0D121C] p-1 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset] md:flex">
            {(
              [
                { id: "breach", label: "BREACH ARENA", icon: Crosshair, accent: "emerald" },
                { id: "architect", label: "ARCHITECT STUDIO", icon: Hammer, accent: "amber" },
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
                  className={`relative inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-mono text-[11px] font-semibold tracking-wider transition-colors duration-150 ${
                    active ? "text-white" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="deadfall-nav-pill"
                      transition={{ type: "spring", duration: 0.34, bounce: 0.14 }}
                      className={`absolute inset-0 rounded-lg ${
                        tab.accent === "emerald"
                          ? "bg-emerald-500/15 shadow-[0_0_0_1px_rgba(16,185,129,0.38)_inset]"
                          : "bg-amber-500/15 shadow-[0_0_0_1px_rgba(245,158,11,0.38)_inset]"
                      }`}
                    />
                  )}
                  <Icon
                    weight={active ? "fill" : "bold"}
                    className={`relative z-10 h-3.5 w-3.5 ${
                      active
                        ? tab.accent === "emerald"
                          ? "text-emerald-400"
                          : "text-amber-400"
                        : ""
                    }`}
                  />
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Bankroll Chip Stack + Audio + X-Ray + Multi-Wallet HUD */}
        <div className="flex flex-wrap items-center gap-2">
          {isConnected && !wrongChain && contractsReady && (
            <div className="flex items-center gap-1 rounded-xl bg-[#0D121C] p-1 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset]">
              {/* Balance Display or Permit Gate */}
              <div className="flex h-7 items-center gap-1.5 rounded-lg bg-[#141C2B] px-2.5">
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
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-300 transition-colors hover:text-amber-200 active:scale-[0.97] disabled:opacity-50"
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

              {/* 1-Click Faucet Chip Button */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={handleFaucet}
                    disabled={minting}
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-amber-400/15 px-2.5 font-mono text-[11px] font-bold text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.32)_inset] transition-[transform,background-color] duration-150 hover:bg-amber-400/25 active:scale-[0.96] disabled:opacity-50"
                  >
                    {minting ? (
                      <SpinnerGap className="h-3 w-3 animate-spin" />
                    ) : mintedFlash ? (
                      <Check weight="bold" className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Plus weight="bold" className="h-3 w-3" />
                    )}
                    {minting ? "Minting" : mintedFlash ? "+500" : "500"}
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  Mint 500 encrypted ERC-7984 dCHIP from the Sepolia testnet faucet
                </TooltipContent>
              </Tooltip>
            </div>
          )}

          {/* Audio SFX Mute Toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggleAudio}
                aria-label={muted ? "Unmute tactical audio" : "Mute tactical audio"}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#131926] text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset] transition-[transform,background-color,color] duration-150 hover:bg-[#1A2336] hover:text-white active:scale-[0.95]"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {muted ? (
                    <motion.span
                      key="muted"
                      initial={{ opacity: 0, scale: 0.4, filter: "blur(3px)" }}
                      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                      exit={{ opacity: 0, scale: 0.4, filter: "blur(3px)" }}
                      transition={{ duration: 0.14 }}
                    >
                      <SpeakerSlash className="h-4 w-4 text-slate-500" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="on"
                      initial={{ opacity: 0, scale: 0.4, filter: "blur(3px)" }}
                      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                      exit={{ opacity: 0, scale: 0.4, filter: "blur(3px)" }}
                      transition={{ duration: 0.14 }}
                    >
                      <SpeakerHigh weight="duotone" className="h-4 w-4 text-emerald-400" />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </TooltipTrigger>
            <TooltipContent>{muted ? "Enable tactical SFX" : "Mute tactical SFX"}</TooltipContent>
          </Tooltip>

          {/* Ciphertext X-Ray Lens Trigger */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onToggleXray();
                }}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg pl-2.5 pr-3 font-mono text-xs font-semibold transition-[transform,background-color,color,box-shadow] duration-150 active:scale-[0.97] ${
                  xrayOpen
                    ? "bg-sky-500/18 text-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,0.5)_inset,0_0_24px_-8px_rgba(56,189,248,0.65)]"
                    : "bg-[#131926] text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset] hover:bg-[#1A2336] hover:text-white"
                }`}
              >
                <Eye weight={xrayOpen ? "fill" : "bold"} className="h-4 w-4 text-sky-400" />
                X-RAY
              </button>
            </TooltipTrigger>
            <TooltipContent>
              Inspect live on-chain FHE bytes32 ciphertext handles & ACL permissions
            </TooltipContent>
          </Tooltip>

          {/* EIP-6963 Multi-Wallet HUD */}
          <WalletControl
            isOperator={isOperator}
            onApproveOperator={handleApproveOperator}
            approvingOperator={setOperator.isPending}
          />
        </div>
      </div>

      {/* Compact Mobile Mode Switcher */}
      <div className="flex items-center gap-1.5 border-t border-white/[0.06] px-4 py-2 md:hidden">
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onSelectTab("breach");
          }}
          className={`flex-1 rounded-lg py-1.5 font-mono text-[11px] font-semibold ${
            activeTab === "breach"
              ? "bg-emerald-500/15 text-emerald-300 shadow-[0_0_0_1px_rgba(16,185,129,0.35)_inset]"
              : "bg-[#111620] text-slate-400"
          }`}
        >
          BREACH ARENA
        </button>
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onSelectTab("architect");
          }}
          className={`flex-1 rounded-lg py-1.5 font-mono text-[11px] font-semibold ${
            activeTab === "architect"
              ? "bg-amber-500/15 text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.35)_inset]"
              : "bg-[#111620] text-slate-400"
          }`}
        >
          ARCHITECT STUDIO
        </button>
      </div>
    </header>
  );
}
