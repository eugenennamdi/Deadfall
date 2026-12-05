"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import {
  useConfidentialIsOperator,
  useConfidentialSetOperator,
  useEncrypt,
  useGrantPermit,
  useHasPermit,
  useZamaSDK,
} from "@zama-fhe/react-sdk";
import { toast } from "sonner";
import {
  ArrowCounterClockwise,
  CheckCircle,
  Clock,
  Cpu,
  Crosshair,
  Eye,
  Info,
  Lightning,
  LockKey,
  LockSimple,
  ShieldCheck,
  ShieldPlus,
  Skull,
  Sparkle,
  SpinnerGap,
  Trash,
  Trophy,
  WarningOctagon,
} from "@phosphor-icons/react";
import {
  CHIP_ADDRESS,
  DEADFALL_ABI,
  DEADFALL_ADDRESS,
  SEPOLIA_CHAIN_ID,
  etherscanTxUrl,
  formatDchip,
  isConfiguredAddress,
  shortHex,
} from "@/lib/contracts";
import {
  getValidNextTiles,
  isInnerTile,
  isOrthogonallyAdjacent,
  isPerimeterTile,
  maskToTiles,
  tileCol,
  tileCoord,
  tileRow,
  tileToBit,
  validateRaidPath,
} from "@/lib/grid";
import {
  loadVaultIntel,
  saveRaidIntel,
  type DecryptedRaidIntel,
  type VaultLocalIntel,
} from "@/lib/storage";
import { sfx } from "@/lib/sfx";
import {
  useMyVaultRaids,
  useRefreshDeadfall,
  type RaidRecordData,
  type VaultSummaryData,
} from "@/hooks/useDeadfallData";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface BreachBoardProps {
  vault: VaultSummaryData | null;
  onOpenAudit: (winningRaid?: RaidRecordData) => void;
}

type BreachPhase = 0 | 1 | 2 | 3 | 4;

const BREACH_STAGES = [
  { id: 1, title: "Encrypting 4-step vector & Aegis flag", sub: "Client-side TFHE WASM + ZK proof" },
  { id: 2, title: "Dispatching ciphertext to Sepolia", sub: "Hidden path + confidential dCHIP stake" },
  { id: 3, title: "Blind FHE coprocessor execution", sub: "6.64M HCU branchless simulation · silent disarm" },
  { id: 4, title: "Sealing personal ACL intel", sub: "FHE.allow locks tile intel to your wallet" },
] as const;

export function BreachBoard({ vault, onOpenAudit }: BreachBoardProps) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId: SEPOLIA_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const sdk = useZamaSDK();
  const encrypt = useEncrypt();
  const grantPermit = useGrantPermit();
  const refresh = useRefreshDeadfall();
  const shouldReduceMotion = useReducedMotion();

  const [steps, setSteps] = useState<number[]>([]);
  const [useShield, setUseShield] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [breachPhase, setBreachPhase] = useState<BreachPhase>(0);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);
  const [decryptingRaidId, setDecryptingRaidId] = useState<number | null>(null);
  const [triggeringExpiry, setTriggeringExpiry] = useState(false);
  const [shakeBoard, setShakeBoard] = useState(false);
  const [freshRevealTiles, setFreshRevealTiles] = useState<number[]>([]);
  const [localIntel, setLocalIntel] = useState<VaultLocalIntel>({
    safeMask: 0,
    trapMask: 0,
    raids: {},
  });

  // Spring-damped subtle 3D parallax tilt for the vault chamber (Emil: motion values, zero React re-renders)
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rotateX = useSpring(rawRotateX, { stiffness: 140, damping: 20 });
  const rotateY = useSpring(rawRotateY, { stiffness: 140, damping: 20 });

  const dragActiveRef = useRef(false);
  const contractsReady = isConfiguredAddress(CHIP_ADDRESS) && isConfiguredAddress(DEADFALL_ADDRESS);
  const wrongChain = isConnected && chainId !== SEPOLIA_CHAIN_ID;

  const { data: myRaids = [], refetch: refetchRaids } = useMyVaultRaids(
    vault ? vault.id : null,
    address,
  );

  const { data: hasPermit } = useHasPermit(
    { contractAddresses: contractsReady ? [CHIP_ADDRESS, DEADFALL_ADDRESS] : [] },
    { enabled: Boolean(isConnected && !wrongChain && contractsReady) },
  );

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

  useEffect(() => {
    setSteps([]);
    setUseShield(false);
    setLastTxHash(null);
    setFreshRevealTiles([]);
    if (vault) {
      setLocalIntel(loadVaultIntel(SEPOLIA_CHAIN_ID, DEADFALL_ADDRESS, address, vault.id));
    } else {
      setLocalIntel({ safeMask: 0, trapMask: 0, raids: {} });
    }
  }, [vault?.id, address]);

  useEffect(() => {
    const handlePointerUp = () => {
      dragActiveRef.current = false;
      setIsDragging(false);
    };
    window.addEventListener("pointerup", handlePointerUp);
    return () => window.removeEventListener("pointerup", handlePointerUp);
  }, []);

  const validNextTiles = useMemo(() => getValidNextTiles(steps), [steps]);
  const pathCheck = useMemo(() => validateRaidPath(steps), [steps]);

  const winningDecryptedRaid = useMemo(() => {
    for (const r of myRaids) {
      const dec = localIntel.raids[r.raidId];
      if (dec?.won) return r;
    }
    return undefined;
  }, [myRaids, localIntel.raids]);

  function handleBoardPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (shouldReduceMotion || e.pointerType !== "mouse" || isDragging) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rawRotateY.set(nx * 4.5);
    rawRotateX.set(-ny * 4.5);
  }

  function handleBoardPointerLeave() {
    rawRotateX.set(0);
    rawRotateY.set(0);
  }

  if (!vault) {
    return (
      <section className="flex min-h-[520px] flex-col items-center justify-center rounded-2xl bg-[#0D121C] p-8 text-center shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset]">
        <Crosshair className="mb-3 h-10 w-10 text-slate-600" />
        <h3 className="font-sans text-lg font-bold text-slate-200">Select a Target Vault</h3>
        <p className="mt-1 max-w-md font-mono text-xs text-slate-500">
          Choose an active Genesis or Architect Vault above to plot your 4-step encrypted breach vector.
        </p>
      </section>
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const isExpired = vault.status === 0 && nowSec >= vault.expiresAt;
  const isAudited = vault.status === 3;
  const isPendingAudit = vault.status === 1 || vault.status === 2;
  const canRaid = vault.status === 0 && !isExpired;
  const totalFee = vault.entryFee + (useShield ? vault.shieldFee : 0n);

  function tryAppendTile(tile: number) {
    if (!canRaid) return;
    setSteps((prev) => {
      if (prev.length === 0) {
        if (!isPerimeterTile(tile)) return prev;
        sfx.stepSelect(0);
        return [tile];
      }
      if (prev[prev.length - 1] === tile || prev.length >= 4) return prev;
      if (isOrthogonallyAdjacent(prev[prev.length - 1]!, tile)) {
        sfx.stepSelect(prev.length);
        return [...prev, tile];
      }
      return prev;
    });
  }

  function handleTilePointerDown(tile: number) {
    if (!canRaid) return;
    dragActiveRef.current = true;
    setIsDragging(true);

    setSteps((prev) => {
      if (prev.length > 0 && prev[prev.length - 1] === tile) {
        sfx.stepUndo();
        return prev.slice(0, -1);
      }
      if (prev.length === 0) {
        if (!isPerimeterTile(tile)) {
          sfx.stepUndo();
          toast.info("Entry breach must begin on a highlighted outer perimeter tile (0xF99F)");
          return prev;
        }
        sfx.stepSelect(0);
        return [tile];
      }
      if (prev.length < 4 && isOrthogonallyAdjacent(prev[prev.length - 1]!, tile)) {
        sfx.stepSelect(prev.length);
        return [...prev, tile];
      }
      if (isPerimeterTile(tile)) {
        sfx.stepSelect(0);
        return [tile];
      }
      return prev;
    });
  }

  function handleTilePointerEnter(tile: number) {
    if (!canRaid) return;
    if (dragActiveRef.current) {
      tryAppendTile(tile);
    } else if (validNextTiles.has(tile)) {
      sfx.hover();
    }
  }

  async function handleBreachVault() {
    if (!vault || !address || !publicClient || !pathCheck.valid || !contractsReady) return;
    sfx.breachLaunch();
    setLastTxHash(null);

    try {
      if (!isOperator) {
        const opToast = toast.loading("Authorizing Deadfall as ERC-7984 operator...");
        const expiry = Math.floor(Date.now() / 1000) + 365 * 24 * 3600;
        await setOperator.mutateAsync({ operator: DEADFALL_ADDRESS, until: expiry });
        toast.success("Operator authorized", { id: opToast });
      }

      setBreachPhase(1);
      const encrypted = await encrypt.mutateAsync({
        values: [
          { type: "euint16", value: tileToBit(steps[0]!) },
          { type: "euint16", value: tileToBit(steps[1]!) },
          { type: "euint16", value: tileToBit(steps[2]!) },
          { type: "euint16", value: tileToBit(steps[3]!) },
          { type: "ebool", value: useShield },
        ],
        contractAddress: DEADFALL_ADDRESS,
        userAddress: address,
      });

      setBreachPhase(2);
      const txHash = await writeContractAsync({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "raidVault",
        args: [
          BigInt(vault.id),
          [
            encrypted.encryptedValues[0]!,
            encrypted.encryptedValues[1]!,
            encrypted.encryptedValues[2]!,
            encrypted.encryptedValues[3]!,
          ],
          encrypted.encryptedValues[4]!,
          encrypted.inputProof,
        ],
        chainId: SEPOLIA_CHAIN_ID,
      });
      setLastTxHash(txHash);

      setBreachPhase(3);
      await publicClient.waitForTransactionReceipt({ hash: txHash });

      setBreachPhase(4);
      sfx.intelSafe();
      refresh();
      await refetchRaids();
      setSteps([]);
      toast.success("Raid sealed on Sepolia! Decrypt your personal intel below.", {
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(txHash), "_blank"),
        },
      });
      setTimeout(() => setBreachPhase(0), 1000);
    } catch (err) {
      setBreachPhase(0);
      toast.error(
        err instanceof Error ? err.message.slice(0, 120) : "Breach transaction failed",
      );
    }
  }

  async function handleDecryptRaid(raid: RaidRecordData) {
    if (!vault || !address) return;
    sfx.click();
    setDecryptingRaidId(raid.raidId);
    try {
      if (!hasPermit) {
        await grantPermit.mutateAsync([CHIP_ADDRESS, DEADFALL_ADDRESS]);
      }

      const decrypted = await sdk.decryption.decryptValues([
        { encryptedValue: raid.won, contractAddress: DEADFALL_ADDRESS },
        { encryptedValue: raid.pathValid, contractAddress: DEADFALL_ADDRESS },
        { encryptedValue: raid.survivedSteps, contractAddress: DEADFALL_ADDRESS },
        { encryptedValue: raid.intelTraps, contractAddress: DEADFALL_ADDRESS },
        { encryptedValue: raid.intelSafe, contractAddress: DEADFALL_ADDRESS },
      ]);

      const intelEntry: DecryptedRaidIntel = {
        raidId: raid.raidId,
        won: Boolean(decrypted[raid.won]),
        pathValid: Boolean(decrypted[raid.pathValid]),
        survivedSteps: Number(decrypted[raid.survivedSteps] ?? 0n),
        intelTraps: Number(decrypted[raid.intelTraps] ?? 0n),
        intelSafe: Number(decrypted[raid.intelSafe] ?? 0n),
        decryptedAt: Date.now(),
      };

      const updated = saveRaidIntel(
        SEPOLIA_CHAIN_ID,
        DEADFALL_ADDRESS,
        address,
        vault.id,
        intelEntry,
      );
      setLocalIntel(updated);

      const discovered = maskToTiles(intelEntry.intelSafe | intelEntry.intelTraps);
      setFreshRevealTiles(discovered);
      setTimeout(() => setFreshRevealTiles([]), 1600);

      // Tactile audio & kinetic game feedback based on decrypted outcome!
      if (intelEntry.won) {
        sfx.coreVictory();
        toast.success(`CORE BREACHED on Raid #${raid.raidId}! Confidential jackpot transferred.`);
      } else if (intelEntry.intelTraps > 0) {
        sfx.intelTrap();
        setShakeBoard(true);
        setTimeout(() => setShakeBoard(false), 380);
        toast.warning(
          `Deadfall triggered! Disarmed ${maskToTiles(intelEntry.intelTraps).map(tileCoord).join(", ")} — survived ${intelEntry.survivedSteps}/4.`,
        );
      } else if (!intelEntry.pathValid) {
        sfx.stepUndo();
        toast.error("Path rejected branchlessly on-chain.");
      } else if (intelEntry.survivedSteps === 0) {
        sfx.stepUndo();
        toast.warning("Zero progress — insufficient dCHIP balance or vault already cracked.");
      } else {
        sfx.intelSafe();
        toast.success(`Intel decrypted: ${discovered.length} safe tiles mapped.`);
      }
      refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `Coprocessor decrypt pending: ${err.message.slice(0, 110)}`
          : "Coprocessor still processing ciphertext — retry in a few seconds.",
      );
    } finally {
      setDecryptingRaidId(null);
    }
  }

  async function handleTriggerExpiry() {
    if (!vault || !publicClient) return;
    sfx.click();
    setTriggeringExpiry(true);
    const toastId = toast.loading("Settling expired vault & unlocking board handles...");
    try {
      const hash = await writeContractAsync({
        address: DEADFALL_ADDRESS,
        abi: DEADFALL_ABI,
        functionName: "triggerExpiryAudit",
        args: [BigInt(vault.id)],
        chainId: SEPOLIA_CHAIN_ID,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      sfx.intelSafe();
      toast.success("Expiry settled — ready for KMS board verification!", { id: toastId });
      refresh();
      onOpenAudit();
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 110) : "Expiry settlement failed", {
        id: toastId,
      });
    } finally {
      setTriggeringExpiry(false);
    }
  }

  const svgPoints = steps
    .map((t) => `${tileCol(t) * 100 + 50},${tileRow(t) * 100 + 50}`)
    .join(" ");

  const disarmedAuditMask = isAudited
    ? vault.revealedInitialTraps & ~vault.revealedRemainingTraps
    : 0;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(360px,1.15fr)_minmax(340px,0.85fr)]">
      {/* =====================================================================
          HERO STAGE: 4×4 TACTICAL VAULT ARENA
         ===================================================================== */}
      <section className="relative flex flex-col justify-between rounded-2xl bg-[#0B0F18] p-2 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset,0_28px_80px_-20px_rgba(0,0,0,0.9)]">
        {/* Dynamic ambient glow responding to Aegis Shield & Audit status */}
        <div
          className="pointer-events-none absolute inset-0 rounded-2xl transition-opacity duration-300"
          style={{
            background: isAudited
              ? "radial-gradient(circle at 50% 45%, rgba(16,185,129,0.12), transparent 68%)"
              : useShield
                ? "radial-gradient(circle at 50% 45%, rgba(245,158,11,0.14), transparent 68%)"
                : "radial-gradient(circle at 50% 45%, rgba(56,189,248,0.10), transparent 68%)",
          }}
        />

        <div className="relative flex h-full flex-col gap-3 rounded-[12px] bg-[#0F1522]/90 p-4">
          {/* Arena Diegetic Top Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-sans text-lg font-bold tracking-[-0.02em] text-white tabular-nums">
                VAULT #{String(vault.id).padStart(2, "0")}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${
                  vault.mode === 0
                    ? "bg-sky-500/12 text-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,0.3)_inset]"
                    : "bg-amber-500/12 text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.3)_inset]"
                }`}
              >
                <Cpu weight="bold" className="h-3 w-3" />
                {vault.mode === 0 ? "FHE RNG" : "ARCHITECT"}
              </span>
              {isAudited && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 shadow-[0_0_0_1px_rgba(16,185,129,0.4)_inset]">
                  <CheckCircle weight="fill" className="h-3 w-3" />
                  KMS VERIFIED
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-white/[0.04] px-2.5 font-mono text-[10px] font-medium text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] hover:text-slate-200"
                  >
                    <Info className="h-3.5 w-3.5 text-sky-400" />
                    HOW TO PLAY
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs space-y-1 p-3">
                  <p className="font-bold text-white">Breach Protocol:</p>
                  <p>1. Click or drag 4 adjacent tiles starting on the outer ring (0xF99F).</p>
                  <p>2. Reach the hidden Core inside the 2×2 center (B2–C3) to win the pot.</p>
                  <p>3. Triggered Deadfalls disarm silently & only your wallet can decrypt reached tiles.</p>
                </TooltipContent>
              </Tooltip>

              {(isAudited || isPendingAudit) && (
                <Button
                  variant={isAudited ? "emerald" : "amber"}
                  size="sm"
                  onClick={() => {
                    sfx.click();
                    onOpenAudit();
                  }}
                >
                  <Eye weight="bold" className="h-3.5 w-3.5" />
                  {isAudited ? "Fairness Proof" : "Verify On-Chain"}
                </Button>
              )}

              {isExpired && (
                <Button
                  variant="amber"
                  size="sm"
                  onClick={handleTriggerExpiry}
                  disabled={triggeringExpiry || !isConnected || wrongChain}
                >
                  {triggeringExpiry ? (
                    <SpinnerGap className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Clock weight="bold" className="h-3.5 w-3.5" />
                  )}
                  Settle Expiry
                </Button>
              )}
            </div>
          </div>

          {/* Winning Crack Banner */}
          <AnimatePresence>
            {vault.status === 0 && winningDecryptedRaid && (
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-500/12 p-3 shadow-[0_0_0_1px_rgba(16,185,129,0.45)_inset]"
              >
                <div className="flex items-center gap-2.5">
                  <Trophy weight="fill" className="h-5 w-5 shrink-0 text-emerald-400" />
                  <div>
                    <div className="font-mono text-xs font-bold text-emerald-300">
                      CORE BREACHED ON RAID #{winningDecryptedRaid.raidId}
                    </div>
                    <div className="font-mono text-[11px] text-emerald-200/80">
                      Finalize crack with KMS proof to unlock the verifiable 4×4 board audit.
                    </div>
                  </div>
                </div>
                <Button
                  variant="emerald"
                  size="sm"
                  onClick={() => {
                    sfx.click();
                    onOpenAudit(winningDecryptedRaid);
                  }}
                >
                  <Sparkle weight="fill" className="h-3.5 w-3.5" />
                  Finalize & Audit
                </Button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 3D Spring-Damped Interactive 4×4 Vault Chamber */}
          <div className="mx-auto flex w-full max-w-[432px] flex-1 flex-col justify-center">
            <div className="mb-2 flex items-center justify-between font-mono text-[10px] tracking-wider text-slate-400">
              <span>SECTOR GRID · CLICK OR DRAG 4 ORTHOGONAL TILES</span>
              <span
                className={`font-bold tabular-nums ${
                  steps.length === 4
                    ? useShield
                      ? "text-amber-300"
                      : "text-emerald-400"
                    : "text-sky-400"
                }`}
              >
                VECTOR {steps.length}/4 {steps.length === 4 ? "· ARMED" : ""}
              </span>
            </div>

            <div style={{ perspective: 1100 }}>
              <motion.div
                onPointerMove={handleBoardPointerMove}
                onPointerLeave={handleBoardPointerLeave}
                style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
                className={`relative aspect-square w-full select-none rounded-2xl p-2.5 transition-[box-shadow] duration-200 ${
                  shakeBoard ? "animate-trap-shake" : ""
                } ${isDragging ? "cursor-grabbing" : ""} ${
                  useShield
                    ? "bg-[#111219] shadow-[0_0_0_1px_rgba(245,158,11,0.45)_inset,0_24px_60px_-14px_rgba(245,158,11,0.28)]"
                    : isAudited
                      ? "bg-[#0B1416] shadow-[0_0_0_1px_rgba(16,185,129,0.45)_inset,0_24px_60px_-14px_rgba(16,185,129,0.25)]"
                      : "bg-[#090D16] shadow-[0_0_0_1px_rgba(255,255,255,0.1)_inset,0_24px_60px_-14px_rgba(0,0,0,0.95)]"
                }`}
              >
                {/* Inner 2x2 Core Containment Frame */}
                <div className="pointer-events-none absolute inset-[25.5%] z-10 rounded-xl border border-dashed border-emerald-400/35 shadow-[0_0_30px_-10px_rgba(16,185,129,0.25)_inset]" />

                {/* Animated Dual-Layer SVG Energy Conduit + Crisp Vector Step Nodes (never occluded by line) */}
                {steps.length > 0 && (
                  <svg
                    viewBox="0 0 400 400"
                    className="pointer-events-none absolute inset-2.5 z-20 h-[calc(100%-20px)] w-[calc(100%-20px)]"
                  >
                    {steps.length > 1 && (
                      <>
                        <polyline
                          points={svgPoints}
                          fill="none"
                          stroke={useShield ? "#F59E0B" : "#38BDF8"}
                          strokeWidth="12"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeOpacity="0.22"
                        />
                        <polyline
                          points={svgPoints}
                          fill="none"
                          stroke={useShield ? "#FBBF24" : "#38BDF8"}
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeDasharray="10 8"
                          className="animate-conduit-flow"
                        />
                      </>
                    )}
                    {Array.from(new Set(steps)).map((tile) => {
                      const cx = tileCol(tile) * 100 + 50;
                      const cy = tileRow(tile) * 100 + 50;
                      const label = steps
                        .map((t, idx) => (t === tile ? String(idx + 1) : null))
                        .filter((x): x is string => x !== null)
                        .join("/");
                      return (
                        <g key={tile}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r="19"
                            fill="#090D16"
                            stroke={useShield ? "#FBBF24" : "#38BDF8"}
                            strokeWidth="2.5"
                            strokeOpacity="0.45"
                          />
                          <circle
                            cx={cx}
                            cy={cy}
                            r="15"
                            fill={useShield ? "#FBBF24" : "#38BDF8"}
                          />
                          <text
                            x={cx}
                            y={cy + 4.5}
                            textAnchor="middle"
                            fill="#06080D"
                            fontSize={label.length > 1 ? "11" : "13"}
                            fontWeight="800"
                            fontFamily="JetBrains Mono Variable, monospace"
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}

                {/* 16 Physical Armored Vault Plates (no parent z-index so step badges float cleanly above z-20 SVG conduit) */}
                <div className="relative grid h-full w-full grid-cols-4 grid-rows-4 gap-2">
                  {Array.from({ length: 16 }, (_, tile) => {
                    const stepIndices = steps
                      .map((t, idx) => (t === tile ? idx + 1 : null))
                      .filter((x): x is number => x !== null);
                    const isInPath = stepIndices.length > 0;
                    const isNextCandidate = canRaid && validNextTiles.has(tile);
                    const inner = isInnerTile(tile);
                    const perimeter = isPerimeterTile(tile);

                    const auditCore = isAudited && (vault.revealedCore & (1 << tile)) !== 0;
                    const auditArmedTrap =
                      isAudited && (vault.revealedRemainingTraps & (1 << tile)) !== 0;
                    const auditDisarmedTrap = isAudited && (disarmedAuditMask & (1 << tile)) !== 0;

                    const intelTrap = !isAudited && (localIntel.trapMask & (1 << tile)) !== 0;
                    const intelSafe =
                      !isAudited && !intelTrap && (localIntel.safeMask & (1 << tile)) !== 0;

                    const freshIdx = freshRevealTiles.indexOf(tile);

                    let surfaceCls =
                      "bg-[#121825] fog-tile-pattern shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset,0_0_0_1px_rgba(255,255,255,0.07)_inset,0_6px_14px_-6px_rgba(0,0,0,0.9)]";

                    if (auditCore) {
                      surfaceCls =
                        "bg-emerald-500/20 shadow-[0_0_0_1.5px_rgba(16,185,129,0.8)_inset,0_0_24px_-6px_rgba(16,185,129,0.55)]";
                    } else if (auditArmedTrap) {
                      surfaceCls =
                        "bg-rose-500/20 shadow-[0_0_0_1.5px_rgba(244,63,94,0.8)_inset,0_0_20px_-6px_rgba(244,63,94,0.45)]";
                    } else if (auditDisarmedTrap) {
                      surfaceCls =
                        "bg-amber-500/14 shadow-[0_0_0_1px_rgba(245,158,11,0.55)_inset]";
                    } else if (intelTrap) {
                      surfaceCls =
                        "bg-rose-500/14 shadow-[0_0_0_1px_rgba(244,63,94,0.55)_inset,0_0_18px_-8px_rgba(244,63,94,0.5)]";
                    } else if (intelSafe) {
                      surfaceCls =
                        "bg-emerald-500/12 shadow-[0_0_0_1px_rgba(16,185,129,0.45)_inset,0_0_18px_-8px_rgba(16,185,129,0.4)]";
                    } else if (isNextCandidate) {
                      surfaceCls =
                        steps.length === 0
                          ? "bg-[#131D2D] shadow-[0_1px_0_0_rgba(56,189,248,0.18)_inset,0_0_0_1px_rgba(56,189,248,0.3)_inset] hover:bg-[#18263B] hover:shadow-[0_0_0_1.5px_rgba(56,189,248,0.7)_inset]"
                          : "bg-[#152438] shadow-[0_0_0_1.5px_rgba(56,189,248,0.55)_inset,0_0_18px_-8px_rgba(56,189,248,0.5)] hover:bg-[#1B2F48] hover:shadow-[0_0_0_1.5px_rgba(125,211,252,0.9)_inset]";
                    }

                    if (isInPath) {
                      surfaceCls = useShield
                        ? "bg-amber-500/20 shadow-[0_0_0_1.5px_rgba(251,191,36,0.95)_inset,0_0_26px_-6px_rgba(245,158,11,0.6)]"
                        : "bg-sky-500/20 shadow-[0_0_0_1.5px_rgba(56,189,248,0.95)_inset,0_0_26px_-6px_rgba(56,189,248,0.55)]";
                    }

                    return (
                      <motion.button
                        key={tile}
                        type="button"
                        disabled={!canRaid}
                        onPointerDown={() => handleTilePointerDown(tile)}
                        onPointerEnter={() => handleTilePointerEnter(tile)}
                        animate={
                          freshIdx >= 0
                            ? { scale: [0.93, 1.04, 1], opacity: [0.6, 1, 1] }
                            : undefined
                        }
                        transition={
                          freshIdx >= 0
                            ? {
                                duration: 0.32,
                                delay: freshIdx * 0.055,
                                ease: [0.23, 1, 0.32, 1],
                              }
                            : undefined
                        }
                        className={`tactical-tile-hover relative flex flex-col items-center justify-center rounded-[10px] transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${surfaceCls} ${
                          canRaid ? "cursor-pointer active:scale-[0.95]" : "cursor-default"
                        }`}
                      >
                        <span className="absolute top-1.5 left-2 font-mono text-[10px] font-semibold text-slate-500">
                          {tileCoord(tile)}
                        </span>

                        {inner && !isInPath && !auditCore && (
                          <span className="absolute top-1.5 right-1.5 font-mono text-[8px] font-bold tracking-wider text-emerald-400/65">
                            CORE
                          </span>
                        )}
                        {perimeter && steps.length === 0 && canRaid && !intelTrap && !intelSafe && (
                          <span className="absolute top-1.5 right-1.5 font-mono text-[8px] font-bold tracking-wider text-sky-400/75">
                            IN
                          </span>
                        )}

                        {isInPath ? null : auditCore ? (
                          <div className="flex flex-col items-center text-emerald-300">
                            <Trophy weight="fill" className="h-6 w-6" />
                            <span className="mt-0.5 font-mono text-[9px] font-bold tracking-wider">
                              CORE
                            </span>
                          </div>
                        ) : auditArmedTrap ? (
                          <div className="flex flex-col items-center text-rose-400">
                            <Skull weight="fill" className="h-5 w-5" />
                            <span className="mt-0.5 font-mono text-[9px] font-bold">ARMED</span>
                          </div>
                        ) : auditDisarmedTrap ? (
                          <div className="flex flex-col items-center text-amber-300">
                            <WarningOctagon weight="duotone" className="h-5 w-5" />
                            <span className="mt-0.5 font-mono text-[8px] font-bold">DISARMED</span>
                          </div>
                        ) : intelTrap ? (
                          <div className="flex flex-col items-center text-rose-400">
                            <Skull weight="duotone" className="h-5 w-5" />
                            <span className="mt-0.5 font-mono text-[8px] font-bold">DISARMED</span>
                          </div>
                        ) : intelSafe ? (
                          <div className="flex flex-col items-center text-emerald-400">
                            <CheckCircle weight="duotone" className="h-5 w-5" />
                            <span className="mt-0.5 font-mono text-[8px] font-bold">SAFE</span>
                          </div>
                        ) : (
                          <LockSimple className="h-4 w-4 text-slate-600/75" />
                        )}
                      </motion.button>
                    );
                  })}
                </div>

                {/* Cinematic 4-Stage Breach Telemetry Overlay */}
                <AnimatePresence>
                  {breachPhase > 0 && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
                      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                      className="absolute inset-0 z-40 flex flex-col justify-between overflow-hidden rounded-2xl bg-[#070B12]/96 p-5 shadow-[0_0_0_1px_rgba(56,189,248,0.45)_inset] backdrop-blur-md"
                    >
                      <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-sky-400/18 to-transparent animate-scanline" />
                      <div>
                        <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-[0.14em] text-sky-300">
                          <SpinnerGap className="h-4 w-4 animate-spin" />
                          BREACH VECTOR IN FLIGHT
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-slate-400">
                          Evaluating encrypted path inside Zama FHEVM coprocessor...
                        </p>
                      </div>

                      <ol className="my-auto flex flex-col gap-2.5">
                        {BREACH_STAGES.map((stage) => {
                          const done = breachPhase > stage.id;
                          const active = breachPhase === stage.id;
                          return (
                            <li
                              key={stage.id}
                              className={`flex items-start gap-3 rounded-xl p-2.5 transition-[background-color,box-shadow,opacity] duration-200 ${
                                done
                                  ? "bg-emerald-500/12 shadow-[0_0_0_1px_rgba(16,185,129,0.38)_inset]"
                                  : active
                                    ? "bg-sky-500/12 shadow-[0_0_0_1px_rgba(56,189,248,0.5)_inset]"
                                    : "bg-white/[0.02] opacity-40"
                              }`}
                            >
                              <div className="mt-0.5 shrink-0">
                                {done ? (
                                  <CheckCircle weight="fill" className="h-4 w-4 text-emerald-400" />
                                ) : active ? (
                                  <SpinnerGap className="h-4 w-4 animate-spin text-sky-400" />
                                ) : (
                                  <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-600 font-mono text-[9px] text-slate-500">
                                    {stage.id}
                                  </span>
                                )}
                              </div>
                              <div>
                                <div className="font-mono text-xs font-semibold text-slate-100">
                                  {stage.title}
                                </div>
                                <div className="font-mono text-[10px] text-slate-400">
                                  {stage.sub}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ol>

                      {lastTxHash && (
                        <a
                          href={etherscanTxUrl(lastTxHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-[11px] text-sky-400 underline underline-offset-2"
                        >
                          Sepolia Tx: {shortHex(lastTxHash, 8, 6)} ↗
                        </a>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            </div>
          </div>

          {/* Crisp Legend Footer */}
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 border-t border-white/[0.06] pt-3 font-mono text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-400/30 shadow-[0_0_0_1px_rgba(56,189,248,0.7)_inset]" />
              Perimeter Entry / Path
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/25 shadow-[0_0_0_1px_rgba(16,185,129,0.7)_inset]" />
              Safe Intel
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500/25 shadow-[0_0_0_1px_rgba(244,63,94,0.7)_inset]" />
              Triggered Trap (Disarmed)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#121825] shadow-[0_0_0_1px_rgba(255,255,255,0.14)_inset]" />
              Encrypted Fog
            </span>
          </div>
        </div>
      </section>

      {/* =====================================================================
          RIGHT CONSOLE: BREACH COMMAND DECK + PERSONAL ACL INTEL FEED
         ===================================================================== */}
      <div className="flex flex-col gap-4">
        {/* Loadout & Launch Card */}
        <div className="rounded-2xl bg-[#0B0F18] p-2 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset,0_20px_60px_-20px_rgba(0,0,0,0.9)]">
          <div className="rounded-[12px] bg-[#101623] p-4 shadow-[0_1px_0_0_rgba(255,255,255,0.05)_inset]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lightning weight="fill" className="h-4 w-4 text-amber-400" />
                <span className="font-mono text-xs font-bold tracking-[0.14em] text-slate-100 uppercase">
                  Breach Command Deck
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    sfx.stepUndo();
                    setSteps((s) => s.slice(0, -1));
                  }}
                  disabled={steps.length === 0 || !canRaid}
                  className="h-7 px-2 text-[10px]"
                >
                  <ArrowCounterClockwise className="h-3.5 w-3.5" />
                  Undo
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    sfx.stepUndo();
                    setSteps([]);
                  }}
                  disabled={steps.length === 0 || !canRaid}
                  className="h-7 px-2 text-[10px] hover:text-rose-300"
                >
                  <Trash className="h-3.5 w-3.5" />
                  Clear
                </Button>
              </div>
            </div>

            {/* 4-Step Vector Slots */}
            <div className="mb-3.5 grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((idx) => {
                const tile = steps[idx];
                const filled = tile !== undefined;
                return (
                  <div
                    key={idx}
                    className={`rounded-xl px-2 py-2.5 text-center font-mono transition-[background-color,box-shadow] duration-150 ${
                      filled
                        ? useShield
                          ? "bg-amber-500/14 text-amber-200 shadow-[0_0_0_1px_rgba(245,158,11,0.45)_inset]"
                          : "bg-sky-500/14 text-sky-200 shadow-[0_0_0_1px_rgba(56,189,248,0.45)_inset]"
                        : "bg-[#0A0E17] text-slate-600 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]"
                    }`}
                  >
                    <div className="text-[9px] tracking-wider uppercase text-slate-500">
                      STEP 0{idx + 1}
                    </div>
                    <div className="mt-0.5 text-base font-bold tabular-nums">
                      {filled ? tileCoord(tile) : "—"}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Tactile Aegis Shield Arming Rocker */}
            <button
              type="button"
              disabled={!canRaid}
              onClick={() => {
                const next = !useShield;
                sfx.shieldToggle(next);
                setUseShield(next);
              }}
              className={`mb-4 flex w-full items-center justify-between rounded-xl p-3 text-left transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] disabled:opacity-45 ${
                useShield
                  ? "bg-amber-500/14 shadow-[0_0_0_1.5px_rgba(245,158,11,0.6)_inset,0_10px_28px_-12px_rgba(245,158,11,0.45)]"
                  : "bg-[#0B0F18] shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] hover:bg-[#131A29]"
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ${
                    useShield
                      ? "bg-amber-400/20 text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.5)_inset]"
                      : "bg-[#161E2E] text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]"
                  }`}
                >
                  <ShieldPlus weight={useShield ? "fill" : "bold"} className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs font-bold text-slate-100">
                    AEGIS SHIELD
                    <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] text-amber-300 tabular-nums">
                      +{formatDchip(vault.shieldFee)} dCHIP
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                    Absorbs 1 Deadfall hit & disarms it · encrypted flag
                  </div>
                </div>
              </div>
              <div
                className={`flex h-5 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 ${
                  useShield ? "bg-amber-400" : "bg-slate-700"
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full bg-slate-950 shadow-sm transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                    useShield ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </div>
            </button>

            {/* Encrypted Stake Summary */}
            <div className="mb-3.5 flex items-center justify-between rounded-lg bg-[#0A0E16] px-3 py-2 font-mono text-xs tabular-nums shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
              <span className="text-slate-400">Confidential Entry Stake</span>
              <span className="font-bold text-white">
                {formatDchip(totalFee)}{" "}
                <span className="text-[10px] text-amber-400">dCHIP</span>
              </span>
            </div>

            <Button
              variant={useShield ? "amber" : "emerald"}
              size="lg"
              onClick={handleBreachVault}
              disabled={
                !canRaid ||
                !isConnected ||
                wrongChain ||
                !contractsReady ||
                !pathCheck.valid ||
                breachPhase > 0 ||
                setOperator.isPending
              }
              className="w-full"
            >
              {breachPhase > 0 || setOperator.isPending ? (
                <SpinnerGap className="h-4 w-4 animate-spin" />
              ) : (
                <Crosshair weight="bold" className="h-4 w-4" />
              )}
              {!isConnected
                ? "Connect Wallet to Breach"
                : wrongChain
                  ? "Switch to Sepolia"
                  : !canRaid
                    ? isAudited
                      ? "Vault Audited"
                      : "Vault Closed"
                    : !pathCheck.valid
                      ? pathCheck.reason
                      : !isOperator
                        ? "Approve dCHIP & Initiate Breach"
                        : "Initiate Confidential Breach"}
            </Button>
          </div>
        </div>

        {/* Personal Encrypted Raid Intel Feed */}
        <div className="flex flex-1 flex-col rounded-2xl bg-[#0B0F18] p-2 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset,0_20px_60px_-20px_rgba(0,0,0,0.9)]">
          <div className="flex flex-1 flex-col rounded-[12px] bg-[#101623] p-4 shadow-[0_1px_0_0_rgba(255,255,255,0.05)_inset]">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="font-mono text-xs font-bold tracking-[0.14em] text-slate-100 uppercase">
                  Personal Raid Intel
                </h3>
                <p className="font-mono text-[10px] text-slate-500">
                  ACL-isolated to your wallet · persisted per vault
                </p>
              </div>
              <span className="rounded-md bg-[#0A0E16] px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-400 tabular-nums shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]">
                {myRaids.length} {myRaids.length === 1 ? "RAID" : "RAIDS"}
              </span>
            </div>

            {!isConnected ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl bg-[#0A0E16] p-6 text-center shadow-[0_0_0_1px_rgba(255,255,255,0.05)_inset]">
                <LockKey className="mb-2 h-5 w-5 text-slate-600" />
                <p className="font-mono text-xs text-slate-400">
                  Connect your wallet to inspect personal raid telemetry.
                </p>
              </div>
            ) : myRaids.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl bg-[#0A0E16] p-6 text-center shadow-[0_0_0_1px_rgba(255,255,255,0.05)_inset]">
                <ShieldCheck className="mb-2 h-5 w-5 text-slate-600" />
                <p className="font-mono text-xs text-slate-300">No raids on Vault #{vault.id} yet.</p>
                <p className="mt-1 max-w-[30ch] font-mono text-[10px] text-slate-500">
                  Every raid permanently disarms traps you hit and seals your reached tiles privately to your wallet.
                </p>
              </div>
            ) : (
              <div className="flex max-h-[300px] flex-col gap-2 overflow-y-auto pr-1">
                {myRaids.map((r) => {
                  const dec = localIntel.raids[r.raidId];
                  const isDecrypting = decryptingRaidId === r.raidId;
                  const safeTiles = dec ? maskToTiles(dec.intelSafe) : [];
                  const trapTiles = dec ? maskToTiles(dec.intelTraps) : [];

                  return (
                    <div
                      key={r.raidId}
                      className="rounded-xl bg-[#0B1019] p-3 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                          <span className="font-bold text-slate-100 tabular-nums">
                            RAID #{r.raidId}
                          </span>
                          {dec ? (
                            dec.won ? (
                              <span className="rounded-md bg-emerald-500/18 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                CORE BREACHED
                              </span>
                            ) : !dec.pathValid ? (
                              <span className="rounded-md bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                INVALID PATH
                              </span>
                            ) : dec.survivedSteps === 0 && trapTiles.length === 0 ? (
                              <span className="rounded-md bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                UNPAID / ALREADY CRACKED
                              </span>
                            ) : trapTiles.length > 0 ? (
                              <span className="rounded-md bg-rose-500/18 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                                TRAP HIT · {dec.survivedSteps}/4 SURVIVED
                              </span>
                            ) : (
                              <span className="rounded-md bg-sky-500/18 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                                {dec.survivedSteps}/4 CLEAR · MISSED CORE
                              </span>
                            )
                          ) : (
                            <span className="rounded-md bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-400">
                              ENCRYPTED
                            </span>
                          )}
                        </div>

                        {!dec ? (
                          <Button
                            variant="sky"
                            size="sm"
                            onClick={() => handleDecryptRaid(r)}
                            disabled={isDecrypting}
                            className="h-7 px-2.5 text-[10px]"
                          >
                            {isDecrypting ? (
                              <SpinnerGap className="h-3 w-3 animate-spin" />
                            ) : (
                              <LockKey weight="bold" className="h-3 w-3" />
                            )}
                            {isDecrypting ? "Decrypting..." : "Decrypt Intel"}
                          </Button>
                        ) : dec.won && vault.status === 0 ? (
                          <Button
                            variant="emerald"
                            size="sm"
                            onClick={() => {
                              sfx.click();
                              onOpenAudit(r);
                            }}
                            className="h-7 px-2.5 text-[10px]"
                          >
                            Finalize Crack
                          </Button>
                        ) : null}
                      </div>

                      {dec ? (
                        <div className="mt-2 flex flex-wrap gap-3 font-mono text-[10px]">
                          <span className="text-emerald-400">
                            SAFE: {safeTiles.length > 0 ? safeTiles.map(tileCoord).join(", ") : "none"}
                          </span>
                          <span className="text-rose-400">
                            DISARMED:{" "}
                            {trapTiles.length > 0 ? trapTiles.map(tileCoord).join(", ") : "none"}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-1.5 font-mono text-[10px] text-slate-500 tabular-nums">
                          traps: {shortHex(r.intelTraps, 6, 4)} · safe: {shortHex(r.intelSafe, 6, 4)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
