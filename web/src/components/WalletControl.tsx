"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  useBalance,
  useConnect,
  useConnectors,
  useDisconnect,
  type Connector,
} from "wagmi";
import { formatEther } from "viem";
import { toast } from "sonner";
import {
  ArrowSquareOut,
  CaretDown,
  Check,
  Copy,
  QrCode,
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
import { useSepoliaWallet } from "@/hooks/useDeadfallData";
import { DeadfallMark, EthereumIcon } from "@/components/BrandAssets";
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

const SEPOLIA_FAUCET_URL = "https://cloud.google.com/application/web3/faucet/ethereum/sepolia";

export function WalletControl({
  isOperator,
  onApproveOperator,
  approvingOperator,
  modalOpen: controlledOpen,
  onModalOpenChange,
}: WalletControlProps) {
  const {
    address,
    isConnected,
    connector: activeConnector,
    wrongChain,
    switchToSepolia,
    isSwitching,
  } = useSepoliaWallet();
  const connectors = useConnectors();
  const { connectAsync, isPending: isConnecting } = useConnect();
  const { disconnect } = useDisconnect();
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

  const rankedConnectors = useMemo(() => {
    const eip6963 = connectors.filter((c) => c.id !== "injected" && c.id !== "walletConnect");
    const hasWindowEth =
      typeof window !== "undefined" && Boolean((window as { ethereum?: unknown }).ethereum);
    const genericInjected = hasWindowEth ? connectors.filter((c) => c.id === "injected") : [];
    const wc = connectors.filter((c) => c.id === "walletConnect");
    const browserWallets = eip6963.length > 0 ? eip6963 : genericInjected;
    return [...browserWallets, ...wc];
  }, [connectors]);

  async function handleSelectWallet(connector: Connector) {
    sfx.click();
    setConnectingUid(connector.uid);
    if (connector.id === "walletConnect") {
      setModalOpen(false);
    }
    try {
      await connectAsync({ connector, chainId: SEPOLIA_CHAIN_ID });
      setModalOpen(false);
      toast.success(`Connected via ${connector.name}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Wallet connection rejected.";
      if (
        !msg.toLowerCase().includes("user rejected") &&
        !msg.toLowerCase().includes("connection request reset")
      ) {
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
    toast.success("Address copied.");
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
          className="chamfer-sm inline-flex h-8 shrink-0 items-center gap-1.5 bg-[#E5A00D] px-2.5 font-display text-[11px] font-bold tracking-[0.12em] text-[#07090C] uppercase transition-[transform,background-color] duration-150 hover:bg-[#F0B429] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F1F4F8] focus-visible:ring-inset active:scale-[0.96] sm:px-3.5 sm:tracking-[0.14em]"
        >
          <span className="sm:hidden">Connect</span>
          <span className="hidden sm:inline">Connect Wallet</span>
        </button>

        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent className="max-w-md">
            <div className="p-5">
              <div className="mb-4 flex items-start gap-3 pr-8">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-[#121721] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset]">
                  <DeadfallMark className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="font-display text-base font-bold tracking-[0.08em] text-[#F1F4F8] uppercase">
                    Connect Wallet
                  </DialogTitle>
                  <DialogDescription className="mt-0.5 text-xs leading-relaxed text-[#8B95A5]">
                    Choose an EVM wallet to encrypt raid paths and sign FHE decryption permits on
                    Sepolia.
                  </DialogDescription>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {rankedConnectors.length === 0 ? (
                  <div className="rounded-[2px] bg-[#080B10] p-4 text-center shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset]">
                    <Wallet className="mx-auto mb-2 h-5 w-5 text-[#828D9F]" />
                    <p className="text-xs font-medium text-[#D5DDE8]">
                      No browser wallet extension detected.
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[#828D9F]">
                      Install MetaMask, Rabby, Rainbow, or Coinbase Wallet and reload.
                    </p>
                  </div>
                ) : (
                  rankedConnectors.map((c) => {
                    const isBusy = isConnecting && connectingUid === c.uid;
                    const isWc = c.id === "walletConnect";
                    const isDetected = !isWc && c.id !== "injected";
                    return (
                      <button
                        key={c.uid}
                        type="button"
                        disabled={isConnecting}
                        onClick={() => handleSelectWallet(c)}
                        className="group flex w-full items-center justify-between rounded-[2px] bg-[#121721] p-3 text-left shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#171E2C] hover:shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.985] disabled:opacity-50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[2px] bg-[#07090C] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset]">
                            {c.icon ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={c.icon}
                                alt={c.name}
                                className="h-5 w-5 object-contain"
                              />
                            ) : isWc ? (
                              <QrCode className="h-4 w-4 text-[#E5A00D]" />
                            ) : (
                              <Wallet className="h-4 w-4 text-[#E5A00D]" />
                            )}
                          </div>
                          <div>
                            <div className="text-sm font-medium text-[#F1F4F8]">
                              {c.name === "Injected" ? "Browser Wallet" : c.name}
                            </div>
                            <div className="font-mono text-[10px] text-[#828D9F]">
                              {isWc
                                ? "Mobile & QR via Reown"
                                : isDetected
                                  ? "EIP-6963 Extension"
                                  : "EIP-1193 Provider"}
                            </div>
                          </div>
                        </div>

                        {isBusy ? (
                          <SpinnerGap className="h-4 w-4 animate-spin text-[#E5A00D]" />
                        ) : (
                          <span className="font-mono text-[10px] font-semibold tracking-wider text-[#E5A00D] uppercase">
                            {isWc ? "QR Code" : isDetected ? "Detected" : "Connect"}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/[0.08] pt-3 font-mono text-[10px] text-[#828D9F]">
                <span>Ethereum Sepolia (11155111)</span>
                <a
                  href={SEPOLIA_FAUCET_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#C4CDD8] hover:text-[#E5A00D]"
                >
                  Sepolia ETH Faucet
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
      <button
        type="button"
        onClick={switchToSepolia}
        disabled={isSwitching}
        className="chamfer-sm inline-flex h-8 shrink-0 items-center gap-1 bg-[#E04646]/15 px-2.5 font-display text-[11px] font-bold tracking-[0.1em] text-[#F27A7A] uppercase shadow-[0_0_0_1px_rgba(224,70,70,0.45)_inset] transition-[transform,background-color] duration-150 hover:bg-[#E04646]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F27A7A] focus-visible:ring-inset active:scale-[0.97] disabled:opacity-40 sm:gap-1.5 sm:px-3"
      >
        {isSwitching ? (
          <SpinnerGap className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <WarningCircle weight="fill" className="h-3.5 w-3.5" />
        )}
        <span className="sm:hidden">{isSwitching ? "..." : "Sepolia!"}</span>
        <span className="hidden sm:inline">
          {isSwitching ? "Switching..." : "Switch to Sepolia"}
        </span>
      </button>
    );
  }

  const formattedEth = ethBalance
    ? Number(formatEther(ethBalance.value)).toFixed(3)
    : "0.000";
  const needsSepoliaGas = !ethBalance || ethBalance.value === 0n;

  return (
    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={() => sfx.click()}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[2px] bg-[#121721] px-2 font-mono text-xs text-[#F1F4F8] shadow-[0_0_0_1px_rgba(241,244,248,0.12)_inset] transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#171E2C] hover:shadow-[0_0_0_1px_rgba(229,160,13,0.4)_inset] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.97] sm:gap-2 sm:px-2.5"
        >
          <EthereumIcon className="h-3.5 w-2.5 shrink-0 text-[#B8C4F0]" />
          <span className="hidden text-[#8B95A5] tabular-nums sm:inline">
            {formattedEth} ETH
          </span>
          <span className="hidden h-3 w-px bg-white/10 sm:inline" />
          <span className="font-semibold tabular-nums sm:hidden">
            {shortHex(address ?? "", 2, 3)}
          </span>
          <span className="hidden font-semibold tabular-nums sm:inline">
            {shortHex(address ?? "", 4, 4)}
          </span>
          <CaretDown
            weight="bold"
            className={`h-3 w-3 text-[#828D9F] transition-transform duration-150 ${
              popoverOpen ? "rotate-180" : ""
            }`}
          />
        </button>
      </PopoverTrigger>

      <PopoverContent>
        <div className="p-3.5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              {activeConnector?.icon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeConnector.icon}
                  alt={activeConnector.name}
                  className="h-5 w-5 shrink-0 rounded-[2px]"
                />
              ) : (
                <Wallet className="h-4 w-4 text-[#E5A00D]" />
              )}
              <div>
                <div className="font-mono text-xs font-bold text-[#F1F4F8] tabular-nums">
                  {shortHex(address ?? "", 6, 4)}
                </div>
                <div className="font-mono text-[10px] text-[#22B573]">
                  Sepolia · {activeConnector?.name ?? "Connected"}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyAddress}
              aria-label="Copy wallet address"
              title="Copy address"
              className="relative flex h-7 w-7 items-center justify-center rounded-[2px] bg-[#141A24] text-[#B8C2D1] shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] transition-[transform,background-color] duration-150 hover:bg-[#1C2432] active:scale-[0.95]"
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
                    <Check weight="bold" className="h-3.5 w-3.5 text-[#22B573]" />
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

          <div className="mb-3 space-y-1.5 border-y border-white/[0.08] py-2.5 font-mono text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#828D9F]">Sepolia Gas</span>
              <span className="font-semibold text-[#D5DDE8] tabular-nums">
                {formattedEth} ETH
              </span>
            </div>
            {needsSepoliaGas && (
              <div className="flex items-center justify-between gap-2 rounded-[2px] bg-[#E5A00D]/10 px-2 py-1 text-[10px]">
                <span className="text-[#F5CA5C]">Need gas for Sepolia?</span>
                <a
                  href={SEPOLIA_FAUCET_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-[#E5A00D] underline underline-offset-2 hover:text-[#F0B429]"
                >
                  ETH Faucet
                  <ArrowSquareOut className="h-2.5 w-2.5" />
                </a>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[#828D9F]">ERC-7984 Operator</span>
              {isOperator ? (
                <span className="inline-flex items-center gap-1 text-[#22B573]">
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
                  className="text-[#E5A00D] underline underline-offset-2 hover:text-[#F0B429]"
                >
                  {approvingOperator ? "Approving..." : "Authorize"}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <a
              href={etherscanAddressUrl(address ?? "")}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[2px] bg-[#141A24] font-mono text-[11px] text-[#C4CDD8] shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset] transition-[background-color,color] duration-150 hover:bg-[#1C2432] hover:text-[#F1F4F8]"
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
                toast("Wallet disconnected.");
              }}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[2px] bg-[#E04646]/12 font-mono text-[11px] text-[#F27A7A] shadow-[0_0_0_1px_rgba(224,70,70,0.3)_inset] transition-[background-color,transform] duration-150 hover:bg-[#E04646]/22 active:scale-[0.97]"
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
