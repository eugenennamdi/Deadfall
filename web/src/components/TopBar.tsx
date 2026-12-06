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
  Eye,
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
import { DeadfallLogo, DchipIcon, EthereumIcon } from "@/components/BrandAssets";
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
      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#8B95A5]">
        <SpinnerGap className="h-3.5 w-3.5 animate-spin" />
        Sync
      </span>
    );
  }
  if (isError) {
    return <span className="font-mono text-xs text-[#E04646]">Retry</span>;
  }
  return (
    <span className="font-display text-sm font-bold tracking-wide text-[#F1F4F8] tabular-nums">
      {formatDchip(balance ?? 0n, DCHIP_DECIMALS)}
      <span className="ml-1 font-mono text-[10px] font-medium text-[#8B95A5]">dCHIP</span>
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
      toast.success("FHE decryption permit active for this session.");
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
      toast.success("Deadfall authorized as ERC-7984 operator.");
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
      toast.success("Minted 500 confidential dCHIP.", {
        id: toastId,
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(hash), "_blank"),
        },
      });
      setTimeout(() => setMintedFlash(false), 2400);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message.slice(0, 110) : "Faucet transaction failed.",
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
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#07090C]/94 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1520px] flex-nowrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
        {/* Left: Master Brand Lockup + Desktop Mode Switch */}
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="sm:hidden">
            <DeadfallLogo compact />
          </div>
          <div className="hidden sm:block">
            <DeadfallLogo subtitle="Zama FHEVM" />
          </div>

          <span className="hidden h-5 w-px bg-white/[0.09] lg:block" />

          <div
            role="group"
            aria-label="Execution environment"
            className="hidden items-center rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] lg:flex"
          >
            <button
              type="button"
              onClick={() => {
                if (playMode !== "sepolia") sfx.click();
                onSelectPlayMode("sepolia");
              }}
              className={`relative inline-flex h-7 items-center gap-1.5 px-2.5 font-mono text-[10px] font-semibold tracking-[0.12em] uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] ${
                playMode === "sepolia"
                  ? "text-[#F1F4F8]"
                  : "text-[#6D7788] hover:text-[#B8C2D1]"
              }`}
            >
              {playMode === "sepolia" && (
                <motion.span
                  layoutId="play-mode-bar"
                  transition={{ type: "spring", duration: 0.28, bounce: 0.1 }}
                  className="absolute inset-0 rounded-[1px] bg-[#18202D] shadow-[0_0_0_1px_rgba(241,244,248,0.14)_inset]"
                />
              )}
              <EthereumIcon
                className={`relative z-10 h-3.5 w-2.5 shrink-0 ${
                  playMode === "sepolia" ? "text-[#B8C4F0]" : "text-[#535D6E]"
                }`}
              />
              <span className="relative z-10">Sepolia</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (playMode !== "sim") sfx.shieldToggle(true);
                onSelectPlayMode("sim");
              }}
              className={`relative inline-flex h-7 items-center gap-1.5 px-2.5 font-mono text-[10px] font-semibold tracking-[0.12em] uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] ${
                playMode === "sim"
                  ? "text-[#E5A00D]"
                  : "text-[#6D7788] hover:text-[#B8C2D1]"
              }`}
            >
              {playMode === "sim" && (
                <motion.span
                  layoutId="play-mode-bar"
                  transition={{ type: "spring", duration: 0.28, bounce: 0.1 }}
                  className="absolute inset-0 rounded-[1px] bg-[#E5A00D]/14 shadow-[0_0_0_1px_rgba(229,160,13,0.42)_inset]"
                />
              )}
              <span className="relative z-10">Sim Range</span>
            </button>
          </div>
        </div>

        {/* Center: Clean Architectural Navigation (Single Signal Amber active rule) */}
        {playMode === "sepolia" && (
          <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
            {(
              [
                { id: "breach", label: "Breach Ops" },
                { id: "architect", label: "Architect" },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (!active) sfx.click();
                    onSelectTab(tab.id);
                  }}
                  className={`relative inline-flex h-10 items-center font-display text-xs font-bold tracking-[0.16em] uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] ${
                    active ? "text-[#F1F4F8]" : "text-[#6D7788] hover:text-[#C4CDD8]"
                  }`}
                >
                  {tab.label}
                  {active && (
                    <motion.span
                      layoutId="nav-underline"
                      transition={{ type: "spring", duration: 0.28, bounce: 0.1 }}
                      className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#E5A00D]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right: Bankroll (desktop) + Audio + X-Ray + Wallet Control */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {playMode === "sim" ? (
            <div className="hidden items-center gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(229,160,13,0.28)_inset] lg:flex">
              <div className="flex h-7 items-center gap-1.5 px-2.5">
                <DchipIcon className="h-3.5 w-3.5 text-[#E5A00D]" />
                <span className="font-display text-sm font-bold text-[#F1F4F8] tabular-nums">
                  {simBalance.toLocaleString("en-US")}
                  <span className="ml-1 font-mono text-[10px] font-medium text-[#E5A00D]">
                    SIM dCHIP
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  sfx.intelSafe();
                  onSimReload();
                }}
                className="inline-flex h-7 items-center gap-0.5 rounded-[1px] bg-[#E5A00D]/16 px-2 font-mono text-[10px] font-bold text-[#E5A00D] transition-colors hover:bg-[#E5A00D]/26 active:scale-[0.96]"
              >
                <Plus weight="bold" className="h-3 w-3" />
                500
              </button>
            </div>
          ) : (
            isConnected &&
            !wrongChain &&
            contractsReady && (
              <div className="hidden items-center gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] lg:flex">
                <div className="flex h-7 items-center gap-1.5 px-2.5">
                  <DchipIcon className="h-3.5 w-3.5 text-[#E5A00D]" />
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
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#E5A00D] hover:text-[#F0B429] disabled:opacity-50"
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
                      className="inline-flex h-7 items-center gap-1 rounded-[1px] bg-[#E5A00D]/16 px-2.5 font-mono text-[11px] font-bold text-[#E5A00D] transition-[transform,background-color] duration-150 hover:bg-[#E5A00D]/26 active:scale-[0.96] disabled:opacity-50"
                    >
                      {minting ? (
                        <SpinnerGap className="h-3 w-3 animate-spin" />
                      ) : mintedFlash ? (
                        <Check weight="bold" className="h-3 w-3 text-[#22B573]" />
                      ) : (
                        <Plus weight="bold" className="h-3 w-3" />
                      )}
                      {minting ? "Minting" : "500"}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Mint 500 confidential ERC-7984 dCHIP on Sepolia</TooltipContent>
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
                aria-label={muted ? "Unmute audio" : "Mute audio"}
                className="flex h-8 w-8 items-center justify-center rounded-[2px] bg-[#0C1017] text-[#8B95A5] shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] transition-[transform,background-color,color] duration-150 hover:bg-[#141A24] hover:text-[#F1F4F8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.95]"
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
                      <SpeakerSlash className="h-4 w-4 text-[#5A6577]" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="on"
                      initial={{ opacity: 0, scale: 0.3, filter: "blur(3px)" }}
                      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                      exit={{ opacity: 0, scale: 0.3, filter: "blur(3px)" }}
                      transition={{ duration: 0.14 }}
                    >
                      <SpeakerHigh weight="regular" className="h-4 w-4 text-[#D5DDE8]" />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </TooltipTrigger>
            <TooltipContent>{muted ? "Enable audio cues" : "Mute audio cues"}</TooltipContent>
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
                className={`inline-flex h-8 items-center gap-1 rounded-[2px] px-2 font-mono text-[10px] font-semibold tracking-[0.1em] uppercase transition-[transform,background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.96] sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
                  xrayOpen
                    ? "bg-[#E5A00D]/16 text-[#E5A00D] shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                    : "bg-[#0C1017] text-[#B8C2D1] shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] hover:bg-[#141A24] hover:text-[#F1F4F8]"
                }`}
              >
                <Eye weight={xrayOpen ? "fill" : "regular"} className="h-3.5 w-3.5" />
                X-Ray
              </button>
            </TooltipTrigger>
            <TooltipContent>Inspect live Sepolia FHEVM bytes32 handles and ACL state</TooltipContent>
          </Tooltip>

          <WalletControl
            isOperator={isOperator}
            onApproveOperator={handleApproveOperator}
            approvingOperator={setOperator.isPending}
            modalOpen={walletModalOpen}
            onModalOpenChange={onWalletModalOpenChange}
          />
        </div>
      </div>

      {/* Compact Mobile & Tablet Control Bar (2nd row, < lg only — zero tablet crowding) */}
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-3 py-1.5 lg:hidden">
        <div
          role="group"
          aria-label="Execution environment mobile"
          className="flex shrink-0 items-center rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset]"
        >
          <button
            type="button"
            onClick={() => {
              if (playMode !== "sepolia") sfx.click();
              onSelectPlayMode("sepolia");
            }}
            className={`inline-flex h-6 items-center gap-1 rounded-[1px] px-2 font-mono text-[10px] font-semibold tracking-wider uppercase ${
              playMode === "sepolia"
                ? "bg-[#18202D] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(241,244,248,0.14)_inset]"
                : "text-[#6D7788]"
            }`}
          >
            <EthereumIcon
              className={`h-3 w-2 shrink-0 ${
                playMode === "sepolia" ? "text-[#B8C4F0]" : "text-[#535D6E]"
              }`}
            />
            Sepolia
          </button>
          <button
            type="button"
            onClick={() => {
              if (playMode !== "sim") sfx.shieldToggle(true);
              onSelectPlayMode("sim");
            }}
            className={`inline-flex h-6 items-center rounded-[1px] px-2 font-mono text-[10px] font-semibold tracking-wider uppercase ${
              playMode === "sim"
                ? "bg-[#E5A00D]/14 text-[#E5A00D] shadow-[0_0_0_1px_rgba(229,160,13,0.42)_inset]"
                : "text-[#6D7788]"
            }`}
          >
            Sim
          </button>
        </div>

        {playMode === "sim" ? (
          <div className="flex items-center gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(229,160,13,0.28)_inset]">
            <div className="flex h-6 items-center gap-1 px-2">
              <DchipIcon className="h-3 w-3 text-[#E5A00D]" />
              <span className="font-display text-xs font-bold text-[#F1F4F8] tabular-nums">
                {simBalance.toLocaleString("en-US")}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                sfx.intelSafe();
                onSimReload();
              }}
              className="inline-flex h-6 items-center gap-0.5 rounded-[1px] bg-[#E5A00D]/16 px-1.5 font-mono text-[10px] font-bold text-[#E5A00D]"
            >
              <Plus weight="bold" className="h-2.5 w-2.5" />
              500
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset]">
            <button
              type="button"
              onClick={() => {
                sfx.click();
                onSelectTab("breach");
              }}
              className={`h-6 rounded-[1px] px-2.5 font-display text-[10px] font-bold tracking-[0.12em] uppercase ${
                activeTab === "breach"
                  ? "bg-[#18202D] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                  : "text-[#6D7788]"
              }`}
            >
              Breach
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                onSelectTab("architect");
              }}
              className={`h-6 rounded-[1px] px-2.5 font-display text-[10px] font-bold tracking-[0.12em] uppercase ${
                activeTab === "architect"
                  ? "bg-[#18202D] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                  : "text-[#6D7788]"
              }`}
            >
              Architect
            </button>
          </div>
        )}
      </div>

      {/* Connected Sepolia Mobile & Tablet dCHIP Bankroll Strip */}
      {playMode === "sepolia" && isConnected && !wrongChain && contractsReady && (
        <div className="flex items-center justify-between border-t border-white/[0.06] bg-[#0A0D13] px-3 py-1 lg:hidden">
          <div className="flex items-center gap-1.5">
            <DchipIcon className="h-3.5 w-3.5 text-[#E5A00D]" />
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
                className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#E5A00D]"
              >
                <LockKey weight="bold" className="h-3 w-3" />
                {grantPermit.isPending ? "Signing..." : "Decrypt dCHIP"}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleFaucet}
            disabled={minting}
            className="inline-flex h-6 items-center gap-1 rounded-[1px] bg-[#E5A00D]/16 px-2 font-mono text-[10px] font-bold text-[#E5A00D] disabled:opacity-50"
          >
            {minting ? (
              <SpinnerGap className="h-3 w-3 animate-spin" />
            ) : (
              <Plus weight="bold" className="h-2.5 w-2.5" />
            )}
            {minting ? "Minting" : "500 dCHIP"}
          </button>
        </div>
      )}
    </header>
  );
}
