"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useConfidentialBalance, useGrantPermit, useHasPermit } from "@zama-fhe/react-sdk";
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
  CONTRACTS_READY,
  DEADFALL_ADDRESS,
  DCHIP_DECIMALS,
  formatDchip,
} from "@/lib/contracts";
import { sfx } from "@/lib/sfx";
import {
  useDeadfallFaucet,
  useDeadfallOperator,
  useSepoliaWallet,
} from "@/hooks/useDeadfallData";
import { DeadfallLogo, DchipIcon, EthereumIcon } from "@/components/BrandAssets";
import { WalletControl } from "@/components/WalletControl";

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

const NAV_TABS = [
  { id: "breach", label: "Breach" },
  { id: "architect", label: "Create Vault" },
] as const;

function DecryptedBalanceValue({ account }: { account: `0x${string}` }) {
  const {
    data: balance,
    isLoading,
    isError,
    refetch,
  } = useConfidentialBalance({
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
    return (
      <button
        type="button"
        onClick={() => {
          sfx.click();
          void refetch();
        }}
        className="font-mono text-xs font-semibold text-[#F27A7A] underline underline-offset-2 hover:text-[#F87171]"
      >
        Retry
      </button>
    );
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
  const { address, isConnected, wrongChain } = useSepoliaWallet();
  const { claimFaucet, minting, mintedFlash } = useDeadfallFaucet();
  const operator = useDeadfallOperator(playMode === "sepolia");

  const [muted, setMuted] = useState(false);
  useEffect(() => {
    setMuted(sfx.isMuted());
  }, []);

  const permitTargets = CONTRACTS_READY ? [CHIP_ADDRESS, DEADFALL_ADDRESS] : [];
  const showSepoliaBankroll =
    playMode === "sepolia" && isConnected && !wrongChain && CONTRACTS_READY;

  const { data: hasPermit } = useHasPermit(
    { contractAddresses: permitTargets },
    { enabled: showSepoliaBankroll },
  );
  const grantPermit = useGrantPermit({
    onSuccess: () => {
      sfx.intelSafe();
      toast.success("FHE decryption permit active for this session.");
    },
    onError: (err) => toast.error(err.message.slice(0, 110)),
  });

  function switchMode(next: "sepolia" | "sim") {
    if (playMode !== next) {
      if (next === "sim") sfx.shieldToggle(true);
      else sfx.click();
    }
    onSelectPlayMode(next);
  }

  function toggleAudio() {
    const next = !muted;
    sfx.setMuted(next);
    setMuted(next);
    if (!next) sfx.click();
  }

  const renderModeSwitch = (compact: boolean) => (
    <div
      role="group"
      aria-label={compact ? "Execution environment mobile" : "Execution environment"}
      className="flex shrink-0 items-center rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset]"
    >
      {(
        [
          { id: "sepolia", label: "Sepolia" },
          { id: "sim", label: compact ? "Sim" : "Sim Range" },
        ] as const
      ).map((opt) => {
        const active = playMode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => switchMode(opt.id)}
            className={`relative inline-flex items-center gap-1 rounded-[1px] font-mono text-[10px] font-semibold tracking-[0.12em] uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] ${
              compact ? "h-7 px-2.5" : "h-7 gap-1.5 px-2.5"
            } ${
              active
                ? opt.id === "sim"
                  ? "text-[#E5A00D]"
                  : "text-[#F1F4F8]"
                : "text-[#828D9F] hover:text-[#D5DDE8]"
            }`}
          >
            {active &&
              (compact ? (
                <span
                  className={`absolute inset-0 rounded-[1px] ${
                    opt.id === "sim"
                      ? "bg-[#E5A00D]/14 shadow-[0_0_0_1px_rgba(229,160,13,0.42)_inset]"
                      : "bg-[#18202D] shadow-[0_0_0_1px_rgba(241,244,248,0.14)_inset]"
                  }`}
                />
              ) : (
                <motion.span
                  layoutId="play-mode-bar"
                  transition={{ type: "spring", duration: 0.28, bounce: 0.1 }}
                  className={`absolute inset-0 rounded-[1px] ${
                    opt.id === "sim"
                      ? "bg-[#E5A00D]/14 shadow-[0_0_0_1px_rgba(229,160,13,0.42)_inset]"
                      : "bg-[#18202D] shadow-[0_0_0_1px_rgba(241,244,248,0.14)_inset]"
                  }`}
                />
              ))}
            {opt.id === "sepolia" && (
              <EthereumIcon
                className={`relative z-10 shrink-0 ${compact ? "h-3 w-2" : "h-3.5 w-2.5"} ${
                  active ? "text-[#B8C4F0]" : "text-[#6D7788]"
                }`}
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );

  const renderSimBankroll = (compact: boolean) => (
    <div className="flex items-center gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(229,160,13,0.28)_inset]">
      <div className={`flex items-center gap-1.5 ${compact ? "h-7 px-2" : "h-7 px-2.5"}`}>
        <DchipIcon className={compact ? "h-3 w-3 text-[#E5A00D]" : "h-3.5 w-3.5 text-[#E5A00D]"} />
        <span
          className={`font-display font-bold text-[#F1F4F8] tabular-nums ${
            compact ? "text-xs" : "text-sm"
          }`}
        >
          {simBalance.toLocaleString("en-US")}
          {!compact && (
            <span className="ml-1 font-mono text-[10px] font-medium text-[#E5A00D]">SIM dCHIP</span>
          )}
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          sfx.intelSafe();
          onSimReload();
        }}
        title="Add 500 Sim dCHIP"
        className={`inline-flex items-center gap-0.5 rounded-[1px] bg-[#E5A00D]/16 font-mono text-[10px] font-bold text-[#E5A00D] transition-colors hover:bg-[#E5A00D]/26 active:scale-[0.96] ${
          compact ? "h-7 px-2" : "h-7 px-2"
        }`}
      >
        <Plus weight="bold" className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
        500
      </button>
    </div>
  );

  const renderSepoliaBalanceContent = () => (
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
  );

  const renderFaucetButton = (compact: boolean) => (
    <button
      type="button"
      onClick={() => void claimFaucet()}
      disabled={minting}
      title="Mint 500 confidential ERC-7984 dCHIP on Sepolia"
      className={`inline-flex items-center gap-1 rounded-[1px] bg-[#E5A00D]/16 font-mono font-bold text-[#E5A00D] transition-[transform,background-color] duration-150 hover:bg-[#E5A00D]/26 active:scale-[0.96] disabled:opacity-50 ${
        compact ? "h-7 px-2 text-[10px]" : "h-7 px-2.5 text-[11px]"
      }`}
    >
      {minting ? (
        <SpinnerGap className="h-3 w-3 animate-spin" />
      ) : mintedFlash ? (
        <Check weight="bold" className="h-3 w-3 text-[#22B573]" />
      ) : (
        <Plus weight="bold" className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
      )}
      {minting ? "Minting" : compact ? "500 dCHIP" : "500"}
    </button>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#07090C]/94 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1520px] flex-nowrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
        {/* Left: Brand Lockup + Desktop Mode Switch */}
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="sm:hidden">
            <DeadfallLogo compact />
          </div>
          <div className="hidden sm:block">
            <DeadfallLogo subtitle="Zama FHEVM" />
          </div>
          <span className="hidden h-5 w-px bg-white/[0.09] lg:block" />
          <div className="hidden lg:block">{renderModeSwitch(false)}</div>
        </div>

        {/* Center: Desktop Primary Navigation */}
        {playMode === "sepolia" && (
          <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    if (!active) sfx.click();
                    onSelectTab(tab.id);
                  }}
                  className={`relative inline-flex h-10 items-center font-display text-xs font-bold tracking-[0.16em] uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] ${
                    active ? "text-[#F1F4F8]" : "text-[#828D9F] hover:text-[#D5DDE8]"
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

        {/* Right: Bankroll (desktop) + Audio + X-Ray + Wallet */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {playMode === "sim" ? (
            <div className="hidden lg:block">{renderSimBankroll(false)}</div>
          ) : (
            showSepoliaBankroll && (
              <div className="hidden items-center gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] lg:flex">
                <div className="flex h-7 items-center px-2.5">{renderSepoliaBalanceContent()}</div>
                {renderFaucetButton(false)}
              </div>
            )
          )}

          <button
            type="button"
            onClick={toggleAudio}
            aria-pressed={!muted}
            aria-label={muted ? "Unmute audio" : "Mute audio"}
            title={muted ? "Enable audio cues" : "Mute audio cues"}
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
                  <SpeakerSlash className="h-4 w-4 text-[#6D7788]" />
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

          <button
            type="button"
            aria-pressed={xrayOpen}
            onClick={() => {
              sfx.click();
              onToggleXray();
            }}
            title="Inspect FHEVM bytes32 handles, live ACL verification, and mutation chain"
            className={`inline-flex h-8 items-center gap-1 rounded-[2px] px-2 font-mono text-[10px] font-semibold tracking-[0.1em] uppercase transition-[transform,background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.96] sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
              xrayOpen
                ? "bg-[#E5A00D]/16 text-[#E5A00D] shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                : "bg-[#0C1017] text-[#C4CDD8] shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] hover:bg-[#141A24] hover:text-[#F1F4F8]"
            }`}
          >
            <Eye weight={xrayOpen ? "fill" : "regular"} className="h-3.5 w-3.5" />
            X-Ray
          </button>

          <WalletControl
            isOperator={operator.isOperator}
            onApproveOperator={operator.approveOperator}
            approvingOperator={operator.isPending}
            modalOpen={walletModalOpen}
            onModalOpenChange={onWalletModalOpenChange}
          />
        </div>
      </div>

      {/* Compact Mobile & Tablet Control Bar (< lg) */}
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-3 py-1.5 lg:hidden">
        {renderModeSwitch(true)}

        {playMode === "sim" ? (
          renderSimBankroll(true)
        ) : (
          <div className="flex items-center gap-1 rounded-[2px] bg-[#0C1017] p-0.5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset]">
            {NAV_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-current={activeTab === tab.id ? "page" : undefined}
                onClick={() => {
                  sfx.click();
                  onSelectTab(tab.id);
                }}
                className={`h-7 rounded-[1px] px-2.5 font-display text-[10px] font-bold tracking-[0.12em] uppercase ${
                  activeTab === tab.id
                    ? "bg-[#18202D] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                    : "text-[#828D9F]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Connected Sepolia Mobile & Tablet Bankroll Strip */}
      {showSepoliaBankroll && (
        <div className="flex items-center justify-between border-t border-white/[0.06] bg-[#0A0D13] px-3 py-1.5 lg:hidden">
          {renderSepoliaBalanceContent()}
          {renderFaucetButton(true)}
        </div>
      )}
    </header>
  );
}
