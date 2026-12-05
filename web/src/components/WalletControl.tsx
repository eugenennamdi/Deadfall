"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  useAccount,
  useBalance,
  useChainId,
  useConnect,
  useConnectors,
  useDisconnect,
  useSwitchChain,
  type Connector,
} from "wagmi";
import { formatEther } from "viem";
import { toast } from "sonner";
import {
  ArrowSquareOut,
  CaretDown,
  Check,
  Copy,
  PlugsConnected,
  ShieldCheck,
  SignOut,
  SpinnerGap,
  Wallet,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  SEPOLIA_CHAIN_ID,
  etherscanAddressUrl,
  shortHex,
} from "@/lib/contracts";
import { sfx } from "@/lib/sfx";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface WalletControlProps {
  isOperator?: boolean;
  onApproveOperator?: () => void;
  approvingOperator?: boolean;
  modalOpen?: boolean;
  onModalOpenChange?: (open: boolean) => void;
}

export function WalletControl({
  isOperator,
  onApproveOperator,
  approvingOperator,
  modalOpen: controlledOpen,
  onModalOpenChange,
}: WalletControlProps) {
  const { address, isConnected, connector: activeConnector } = useAccount();
  const chainId = useChainId();
  const connectors = useConnectors();
  const { connectAsync, isPending: isConnecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();
  const { data: ethBalance } = useBalance({
    address,
    chainId: SEPOLIA_CHAIN_ID,
    query: { enabled: Boolean(isConnected && address) },
  });

  const [internalOpen, setInternalOpen] = useState(false);
  const modalOpen = controlledOpen ?? internalOpen;
  const setModalOpen = (next: boolean) => {
    setInternalOpen(next);
    onModalOpenChange?.(next);
  };
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [connectingUid, setConnectingUid] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const wrongChain = isConnected && chainId !== SEPOLIA_CHAIN_ID;

  // Deduplicate EIP-6963 discovered wallets cleanly; keep generic `injected` only when no EIP-6963 wallets exist
  const rankedConnectors = useMemo(() => {
    const eip6963 = connectors.filter((c) => c.id !== "injected");
    const genericInjected = connectors.filter((c) => c.id === "injected");
    return eip6963.length > 0 ? eip6963 : genericInjected;
  }, [connectors]);

  async function handleSelectWallet(connector: Connector) {
    sfx.click();
    setConnectingUid(connector.uid);
    try {
      await connectAsync({ connector, chainId: SEPOLIA_CHAIN_ID });
      setModalOpen(false);
      toast.success(`Connected via ${connector.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Wallet connection rejected";
      if (!msg.toLowerCase().includes("user rejected")) {
        toast.error(msg.slice(0, 110));
      }
    } finally {
      setConnectingUid(null);
    }
  }

  function handleCopyAddress() {
    if (!address || typeof navigator === "undefined") return;
    sfx.click();
    void navigator.clipboard.writeText(address);
    setCopied(true);
    toast.success("Address copied to clipboard");
    setTimeout(() => setCopied(false), 1600);
  }

  if (!isConnected) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            sfx.click();
            setModalOpen(true);
          }}
          className="chamfer-sm inline-flex h-8 items-center gap-1.5 bg-emerald-400 px-3 font-display text-[11px] font-bold tracking-[0.12em] text-slate-950 uppercase shadow-[0_0_24px_-6px_rgba(16,185,129,0.75)] transition-[transform,background-color] duration-150 hover:bg-emerald-300 active:scale-[0.96]"
        >
          <PlugsConnected weight="bold" className="h-3.5 w-3.5" />
          CONNECT
        </button>

        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent className="max-w-md">
            <div className="p-5">
              <div className="mb-4 pr-8">
                <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-400 shadow-[0_0_0_1px_rgba(16,185,129,0.28)_inset]">
                  EIP-6963 · SEPOLIA FHEVM
                </div>
                <DialogTitle className="font-sans text-lg font-bold tracking-[-0.02em] text-white">
                  Connect Operative Wallet
                </DialogTitle>
                <DialogDescription className="mt-0.5 font-mono text-xs text-slate-400">
                  Select an installed EVM wallet to encrypt raid paths and sign private FHE permits.
                </DialogDescription>
              </div>

              <div className="flex flex-col gap-2">
                {rankedConnectors.length === 0 ? (
                  <div className="rounded-xl bg-[#0B0F17] p-4 text-center shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]">
                    <Wallet className="mx-auto mb-2 h-6 w-6 text-slate-500" />
                    <p className="font-mono text-xs text-slate-300">
                      No browser wallet extension detected.
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      Install MetaMask, Rabby, Rainbow, or Coinbase Wallet and reload.
                    </p>
                  </div>
                ) : (
                  rankedConnectors.map((c) => {
                    const isBusy = isConnecting && connectingUid === c.uid;
                    const isDetected = c.id !== "injected";
                    return (
                      <button
                        key={c.uid}
                        type="button"
                        disabled={isConnecting}
                        onClick={() => handleSelectWallet(c)}
                        className="group flex w-full items-center justify-between rounded-xl bg-[#141C2B] p-3 text-left shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset,0_6px_16px_-8px_rgba(0,0,0,0.75)] transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#192336] hover:shadow-[0_0_0_1px_rgba(16,185,129,0.4)_inset,0_10px_24px_-10px_rgba(16,185,129,0.2)] active:scale-[0.98] disabled:opacity-50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#0A0E16] shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset]">
                            {c.icon ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={c.icon}
                                alt={c.name}
                                className="h-6 w-6 object-contain"
                              />
                            ) : (
                              <Wallet weight="duotone" className="h-5 w-5 text-emerald-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-sans text-sm font-semibold text-slate-100">
                              {c.name === "Injected" ? "Browser Wallet" : c.name}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {isDetected ? "EIP-6963 Detected Extension" : "Standard EIP-1193 Provider"}
                            </div>
                          </div>
                        </div>

                        {isBusy ? (
                          <SpinnerGap className="h-4 w-4 animate-spin text-emerald-400" />
                        ) : (
                          <span className="rounded-md bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                            {isDetected ? "READY" : "CONNECT"}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 font-mono text-[10px] text-slate-500">
                <span>Network: Ethereum Sepolia (11155111)</span>
                <a
                  href="https://cloud.google.com/application/web3/faucet/ethereum/sepolia"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                >
                  Need Sepolia ETH?
                  <ArrowSquareOut className="h-3 w-3" />
                </a>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  if (wrongChain) {
    return (
      <Button
        variant="crimson"
        size="md"
        onClick={() => {
          sfx.click();
          switchChain({ chainId: SEPOLIA_CHAIN_ID });
        }}
        disabled={isSwitching}
      >
        {isSwitching ? (
          <SpinnerGap className="h-4 w-4 animate-spin" />
        ) : (
          <WarningCircle weight="fill" className="h-4 w-4" />
        )}
        {isSwitching ? "Switching..." : "Switch to Sepolia"}
      </Button>
    );
  }

  const formattedEth = ethBalance
    ? Number(formatEther(ethBalance.value)).toFixed(3)
    : "0.000";

  return (
    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={() => sfx.click()}
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#131926] pl-2.5 pr-2.5 font-mono text-xs text-slate-100 shadow-[0_0_0_1px_rgba(255,255,255,0.1)_inset,0_4px_14px_-4px_rgba(0,0,0,0.7)] transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#192234] hover:shadow-[0_0_0_1px_rgba(16,185,129,0.35)_inset] active:scale-[0.97]"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </span>
          <span className="hidden text-slate-400 tabular-nums sm:inline">
            {formattedEth} ETH
          </span>
          <span className="hidden h-3 w-px bg-white/10 sm:inline" />
          <span className="font-semibold tabular-nums">{shortHex(address ?? "", 4, 4)}</span>
          <CaretDown
            weight="bold"
            className={`h-3 w-3 text-slate-400 transition-transform duration-150 ${
              popoverOpen ? "rotate-180" : ""
            }`}
          />
        </button>
      </PopoverTrigger>

      <PopoverContent>
        <div className="rounded-[10px] bg-[#111724] p-3.5 shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              {activeConnector?.icon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeConnector.icon}
                  alt={activeConnector.name}
                  className="h-5 w-5 shrink-0 rounded"
                />
              ) : (
                <Wallet weight="duotone" className="h-4 w-4 text-emerald-400" />
              )}
              <div>
                <div className="font-mono text-xs font-bold text-white tabular-nums">
                  {shortHex(address ?? "", 6, 4)}
                </div>
                <div className="font-mono text-[10px] text-emerald-400">
                  Sepolia · {activeConnector?.name ?? "Connected"}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyAddress}
              title="Copy wallet address"
              className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.04] text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] transition-[transform,background-color] duration-150 hover:bg-white/[0.1] active:scale-[0.95]"
            >
              <AnimatePresence mode="wait" initial={false}>
                {copied ? (
                  <motion.span
                    key="check"
                    initial={{ opacity: 0, scale: 0.25, filter: "blur(4px)" }}
                    animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, scale: 0.25, filter: "blur(4px)" }}
                    transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <Check weight="bold" className="h-3.5 w-3.5 text-emerald-400" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="copy"
                    initial={{ opacity: 0, scale: 0.25, filter: "blur(4px)" }}
                    animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, scale: 0.25, filter: "blur(4px)" }}
                    transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </div>

          {/* Gas & Operator Telemetry */}
          <div className="mb-3 space-y-1.5 rounded-lg bg-[#0A0E16] p-2.5 font-mono text-[11px] shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Sepolia Gas</span>
              <span className="font-semibold text-slate-200 tabular-nums">
                {formattedEth} ETH
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">ERC-7984 Operator</span>
              {isOperator ? (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <ShieldCheck weight="fill" className="h-3.5 w-3.5" />
                  Authorized
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    onApproveOperator?.();
                  }}
                  disabled={approvingOperator}
                  className="text-sky-400 underline underline-offset-2 hover:text-sky-300"
                >
                  {approvingOperator ? "Approving..." : "Authorize Now"}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <a
              href={etherscanAddressUrl(address ?? "")}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-white/[0.04] font-mono text-[11px] text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset] transition-[background-color,color] duration-150 hover:bg-white/[0.09] hover:text-white"
            >
              Etherscan
              <ArrowSquareOut className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={() => {
                sfx.click();
                disconnect();
                setPopoverOpen(false);
                toast("Wallet disconnected");
              }}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-rose-500/10 font-mono text-[11px] text-rose-300 shadow-[0_0_0_1px_rgba(244,63,94,0.28)_inset] transition-[background-color,transform] duration-150 hover:bg-rose-500/20 active:scale-[0.97]"
            >
              <SignOut weight="bold" className="h-3 w-3" />
              Disconnect
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
