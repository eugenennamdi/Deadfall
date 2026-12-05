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
  GameController,
  Info,
  Lightning,
  LockKey,
  LockSimple,
  PlugsConnected,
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
import { emitVfxBurst } from "@/lib/vfxBus";
import {
  useMyVaultRaids,
  useRefreshDeadfall,
  type RaidRecordData,
  type VaultHandlesData,
  type VaultSummaryData,
} from "@/hooks/useDeadfallData";
import { getVaultCodename } from "@/components/VaultLobby";
import type { SimRaidRecord, SimVault } from "@/lib/simEngine";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface BreachBoardProps {
  playMode: "sepolia" | "sim";
  vault: VaultSummaryData | null;
  vaultHandles: VaultHandlesData | null | undefined;
  simVault: SimVault;
  onExecuteSimRaid: (
    steps: number[],
    useShield: boolean,
  ) => SimRaidRecord | { error: string };
  onSwitchToSim: () => void;
  onOpenWalletModal: () => void;
  onOpenXray: () => void;
  onOpenAudit: (winningRaid?: RaidRecordData) => void;
  onShieldAccentChange: (armed: boolean) => void;
}

type BreachPhase = 0 | 1 | 2 | 3 | 4;

interface FloatingCallout {
  id: number;
  tile: number;
  text: string;
  tone: "emerald" | "amber" | "crimson" | "cyan";
}

const BREACH_STAGES = [
  { id: 1, title: "Encrypting 4-step vector & Aegis flag", sub: "Client-side TFHE WASM + ZK input proof" },
  { id: 2, title: "Dispatching ciphertext to Sepolia", sub: "Hidden route + confidential ERC-7984 stake" },
  { id: 3, title: "Blind FHE coprocessor execution", sub: "6.64M HCU branchless simulation · silent disarm" },
  { id: 4, title: "Sealing personal ACL intel", sub: "FHE.allow locks reached tiles to your wallet" },
] as const;

export function BreachBoard({
  playMode,
  vault,
  vaultHandles,
  simVault,
  onExecuteSimRaid,
  onSwitchToSim,
  onOpenWalletModal,
  onOpenXray,
  onOpenAudit,
  onShieldAccentChange,
}: BreachBoardProps) {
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
  const [activePlaybackTile, setActivePlaybackTile] = useState<number | null>(null);
  const [simPlaying, setSimPlaying] = useState(false);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [debriefBanner, setDebriefBanner] = useState<{
    title: string;
    sub: string;
    tone: "emerald" | "crimson" | "cyan";
  } | null>(null);

  const [localIntel, setLocalIntel] = useState<VaultLocalIntel>({
    safeMask: 0,
    trapMask: 0,
    raids: {},
  });

  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragActiveRef = useRef(false);
  const calloutIdRef = useRef(1);

  // Spring-damped subtle 3D tilt (zero React re-renders)
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rotateX = useSpring(rawRotateX, { stiffness: 150, damping: 22 });
  const rotateY = useSpring(rawRotateY, { stiffness: 150, damping: 22 });

  const contractsReady = isConfiguredAddress(CHIP_ADDRESS) && isConfiguredAddress(DEADFALL_ADDRESS);
  const wrongChain = isConnected && chainId !== SEPOLIA_CHAIN_ID;
  const isSim = playMode === "sim";

  const { data: myRaids = [], refetch: refetchRaids } = useMyVaultRaids(
    !isSim && vault ? vault.id : null,
    address,
  );

  const { data: hasPermit } = useHasPermit(
    { contractAddresses: contractsReady ? [CHIP_ADDRESS, DEADFALL_ADDRESS] : [] },
    { enabled: Boolean(!isSim && isConnected && !wrongChain && contractsReady) },
  );

  const { data: isOperator, refetch: refetchOperator } = useConfidentialIsOperator(
    {
      address: contractsReady ? CHIP_ADDRESS : undefined,
      spender: contractsReady ? DEADFALL_ADDRESS : undefined,
      holder: address,
    },
    { enabled: Boolean(!isSim && isConnected && !wrongChain && contractsReady && address) },
  );

  const setOperator = useConfidentialSetOperator(CHIP_ADDRESS, {
    onSuccess: () => void refetchOperator(),
  });

  const activeTargetKey = isSim ? `sim-${simVault.id}` : `sep-${vault?.id ?? "none"}`;

  useEffect(() => {
    setSteps([]);
    setUseShield(false);
    onShieldAccentChange(false);
    setLastTxHash(null);
    setFreshRevealTiles([]);
    setDebriefBanner(null);
    setActivePlaybackTile(null);
    if (!isSim && vault) {
      setLocalIntel(loadVaultIntel(SEPOLIA_CHAIN_ID, DEADFALL_ADDRESS, address, vault.id));
    } else {
      setLocalIntel({ safeMask: 0, trapMask: 0, raids: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTargetKey, address]);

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
    if (isSim) return undefined;
    for (const r of myRaids) {
      if (localIntel.raids[r.raidId]?.won) return r;
    }
    return undefined;
  }, [isSim, myRaids, localIntel.raids]);

  function getTileViewportCenter(tile: number): { x: number; y: number } {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
    const col = tileCol(tile);
    const row = tileRow(tile);
    return {
      x: rect.left + ((col + 0.5) / 4) * rect.width,
      y: rect.top + ((row + 0.5) / 4) * rect.height,
    };
  }

  function spawnCallout(tile: number, text: string, tone: FloatingCallout["tone"]) {
    const id = calloutIdRef.current++;
    setCallouts((prev) => [...prev.slice(-4), { id, tile, text, tone }]);
    setTimeout(() => {
      setCallouts((prev) => prev.filter((c) => c.id !== id));
    }, 1350);
  }

  function handleBoardPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (shouldReduceMotion || e.pointerType !== "mouse" || isDragging) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rawRotateY.set(nx * 4);
    rawRotateX.set(-ny * 4);
  }

  function handleBoardPointerLeave() {
    rawRotateX.set(0);
    rawRotateY.set(0);
  }

  if (!isSim && !vault) {
    return (
      <section className="col-span-2 flex min-h-[520px] flex-col items-center justify-center">
        <SpinnerGap className="mb-3 h-8 w-8 animate-spin text-emerald-400" />
        <p className="font-display text-sm font-bold tracking-[0.18em] text-slate-300 uppercase">
          SYNCHRONIZING SEPOLIA FHEVM SECTORS...
        </p>
      </section>
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const isExpired = !isSim && vault!.status === 0 && nowSec >= vault!.expiresAt;
  const isAudited = isSim ? simVault.cracked : vault!.status === 3;
  const isPendingAudit = !isSim && (vault!.status === 1 || vault!.status === 2);
  const canRaid = isSim ? !simVault.cracked && !simPlaying : vault!.status === 0 && !isExpired;

  const displayEntry = isSim ? String(simVault.entryFee) : formatDchip(vault!.entryFee);
  const displayShield = isSim ? String(simVault.shieldFee) : formatDchip(vault!.shieldFee);
  const displayPot = isSim ? String(simVault.potBalance) : formatDchip(vault!.declaredSeedPot);
  const displayTotalCost = isSim
    ? String(simVault.entryFee + (useShield ? simVault.shieldFee : 0))
    : formatDchip(vault!.entryFee + (useShield ? vault!.shieldFee : 0n));

  const sectorTitle = isSim
    ? `SIM-0${simVault.id} // ${simVault.codename}`
    : `SECTOR ${String(vault!.id).padStart(2, "0")} // ${getVaultCodename(vault!.id, vault!.mode, vault!.status)}`;

  const revealedCoreMask = isSim ? (simVault.cracked ? simVault.coreMask : 0) : vault!.revealedCore;
  const revealedRemainingMask = isSim
    ? simVault.cracked
      ? simVault.trapMask
      : 0
    : vault!.revealedRemainingTraps;
  const revealedInitialMask = isSim
    ? simVault.cracked
      ? simVault.initialTrapMask
      : 0
    : vault!.revealedInitialTraps;
  const disarmedAuditMask = isAudited ? revealedInitialMask & ~revealedRemainingMask : 0;

  const activeSafeIntel = isSim ? simVault.discoveredSafeMask : localIntel.safeMask;
  const activeTrapIntel = isSim ? simVault.discoveredTrapMask : localIntel.trapMask;

  function fireTileVfx(tile: number, nextStepIdx: number) {
    sfx.stepSelect(nextStepIdx);
    const pt = getTileViewportCenter(tile);
    emitVfxBurst(useShield ? "shield" : "tile", pt.x, pt.y);
  }

  function tryAppendTile(tile: number) {
    if (!canRaid) return;
    setSteps((prev) => {
      if (prev.length === 0) {
        if (!isPerimeterTile(tile)) return prev;
        fireTileVfx(tile, 0);
        return [tile];
      }
      if (prev[prev.length - 1] === tile || prev.length >= 4) return prev;
      if (isOrthogonallyAdjacent(prev[prev.length - 1]!, tile)) {
        fireTileVfx(tile, prev.length);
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
          toast.info("Entry must start on an outer perimeter plate (0xF99F)");
          return prev;
        }
        fireTileVfx(tile, 0);
        return [tile];
      }
      if (prev.length < 4 && isOrthogonallyAdjacent(prev[prev.length - 1]!, tile)) {
        fireTileVfx(tile, prev.length);
        return [...prev, tile];
      }
      if (isPerimeterTile(tile)) {
        fireTileVfx(tile, 0);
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

  function handleToggleShield() {
    if (!canRaid) return;
    const next = !useShield;
    sfx.shieldToggle(next);
    setUseShield(next);
    onShieldAccentChange(next);
    if (next) {
      const rect = boardRef.current?.getBoundingClientRect();
      emitVfxBurst(
        "shield",
        rect ? rect.left + rect.width * 0.5 : undefined,
        rect ? rect.top + rect.height * 0.5 : undefined,
      );
    }
  }

  async function handleRunSimBreach() {
    if (!pathCheck.valid || simPlaying) return;
    setSimPlaying(true);
    setDebriefBanner(null);
    sfx.breachLaunch();

    const result = onExecuteSimRaid(steps, useShield);
    if ("error" in result) {
      setSimPlaying(false);
      toast.error(result.error);
      return;
    }

    // Play step-by-step holographic breach choreography!
    for (const evt of result.events) {
      setActivePlaybackTile(evt.tile);
      setFreshRevealTiles((prev) => [...prev, evt.tile]);
      const pt = getTileViewportCenter(evt.tile);

      if (evt.outcome === "safe") {
        sfx.intelSafe();
        emitVfxBurst("safe", pt.x, pt.y);
        spawnCallout(evt.tile, "CLEAR", "emerald");
      } else if (evt.outcome === "shield_absorbed") {
        sfx.shieldToggle(false);
        emitVfxBurst("shield", pt.x, pt.y);
        setShakeBoard(true);
        setTimeout(() => setShakeBoard(false), 320);
        spawnCallout(evt.tile, "AEGIS ABSORBED · DISARMED", "amber");
      } else if (evt.outcome === "fatal_trap") {
        sfx.intelTrap();
        emitVfxBurst("trap", pt.x, pt.y);
        setShakeBoard(true);
        setTimeout(() => setShakeBoard(false), 380);
        spawnCallout(evt.tile, `DEADFALL · ${tileCoord(evt.tile)} DISARMED`, "crimson");
      } else if (evt.outcome === "core_breach") {
        sfx.coreVictory();
        emitVfxBurst("victory", pt.x, pt.y);
        spawnCallout(evt.tile, `CORE BREACHED +${result.payoutDchip} dCHIP`, "emerald");
      }

      await new Promise((r) => setTimeout(r, 340));
    }

    setActivePlaybackTile(null);
    setSteps([]);
    setSimPlaying(false);

    if (result.won) {
      setDebriefBanner({
        title: `CORE BREACHED // +${result.payoutDchip} dCHIP SECURED`,
        sub: "Vault truth map unlocked below — all remaining & disarmed Deadfalls revealed.",
        tone: "emerald",
      });
    } else if (result.intelTraps > 0) {
      const disarmedCoords = maskToTiles(result.intelTraps).map(tileCoord).join(", ");
      setDebriefBanner({
        title: `OPERATIVE DOWN · STEP ${result.survivedSteps + 1} // ${disarmedCoords} DISARMED`,
        sub: "Triggered Deadfalls are now permanently disarmed — re-route through them on your next breach!",
        tone: "crimson",
      });
    } else {
      setDebriefBanner({
        title: `EXTRACTED CLEAN // ${result.survivedSteps}/4 SAFE TILES MAPPED`,
        sub: "Zero traps hit, Core not on this vector — adjust your entry into the 2×2 center!",
        tone: "cyan",
      });
    }
    setTimeout(() => setFreshRevealTiles([]), 1200);
  }

  async function handleLiveSepoliaBreach() {
    if (!vault || !isConnected) {
      onOpenWalletModal();
      return;
    }
    if (!address || !publicClient || !pathCheck.valid || !contractsReady) return;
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
      toast.success("Encrypted raid confirmed on Sepolia — decrypt your intel on the right!", {
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(txHash), "_blank"),
        },
      });
      setTimeout(() => setBreachPhase(0), 950);
    } catch (err) {
      setBreachPhase(0);
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Breach transaction failed");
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

      const safeList = maskToTiles(intelEntry.intelSafe);
      const trapList = maskToTiles(intelEntry.intelTraps);
      const discovered = [...safeList, ...trapList];
      setFreshRevealTiles(discovered);
      setTimeout(() => setFreshRevealTiles([]), 1500);

      if (intelEntry.won) {
        sfx.coreVictory();
        const pt = safeList.length ? getTileViewportCenter(safeList[safeList.length - 1]!) : undefined;
        emitVfxBurst("victory", pt?.x, pt?.y);
        setDebriefBanner({
          title: `CORE BREACHED ON RAID #${raid.raidId} // JACKPOT TRANSFERRED`,
          sub: "Submit the KMS public proof to finalize the breach and publish the verified 4×4 board.",
          tone: "emerald",
        });
      } else if (trapList.length > 0) {
        sfx.intelTrap();
        setShakeBoard(true);
        setTimeout(() => setShakeBoard(false), 380);
        const pt = getTileViewportCenter(trapList[trapList.length - 1]!);
        emitVfxBurst("trap", pt.x, pt.y);
        spawnCallout(trapList[trapList.length - 1]!, "DEADFALL DISARMED", "crimson");
        setDebriefBanner({
          title: `DEADFALL TRIGGERED // ${trapList.map(tileCoord).join(", ")} DISARMED`,
          sub: `Survived ${intelEntry.survivedSteps}/4 steps. Triggered traps are permanently cleared on-chain.`,
          tone: "crimson",
        });
      } else if (!intelEntry.pathValid) {
        sfx.stepUndo();
        toast.error("Path failed branchless validation on-chain.");
      } else if (intelEntry.survivedSteps === 0) {
        sfx.stepUndo();
        toast.warning("Zero progress — insufficient dCHIP balance or vault already cracked.");
      } else {
        sfx.intelSafe();
        const pt = safeList.length ? getTileViewportCenter(safeList[0]!) : undefined;
        emitVfxBurst("safe", pt?.x, pt?.y);
        setDebriefBanner({
          title: `INTEL DECRYPTED // ${safeList.length} SAFE TILES MAPPED`,
          sub: "Plotted cleanly onto your tactical grid. Keep pressing toward the 2×2 center!",
          tone: "cyan",
        });
      }
      refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `Coprocessor pending: ${err.message.slice(0, 110)}`
          : "Coprocessor still computing — retry in a few seconds.",
      );
    } finally {
      setDecryptingRaidId(null);
    }
  }

  async function handleTriggerExpiry() {
    if (!vault || !publicClient) return;
    sfx.click();
    setTriggeringExpiry(true);
    const toastId = toast.loading("Settling expiry & unlocking encrypted board handles...");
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

  const activeVectorColor = useShield ? "#F5B800" : "#38BDF8";

  return (
    <>
      {/* =====================================================================
          CENTER HERO STAGE — PHYSICAL 4×4 VAULT DOOR FLOATING IN WORLD
         ===================================================================== */}
      <section className="relative flex flex-col items-center justify-between gap-3 py-1">
        {/* Diegetic Sector Header Strip (Zero SaaS box wrapper) */}
        <div className="flex w-full max-w-[468px] flex-nowrap items-center justify-between gap-2 xl:max-w-[508px]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-display text-lg font-bold tracking-[0.09em] text-white uppercase sm:text-xl xl:text-[22px]">
                {sectorTitle}
              </h1>
              {isAudited && (
                <span className="chamfer-sm inline-flex shrink-0 items-center gap-1 whitespace-nowrap bg-emerald-500/18 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-emerald-300 shadow-[0_0_0_1px_rgba(16,185,129,0.45)_inset]">
                  <CheckCircle weight="fill" className="h-3 w-3" />
                  {isSim ? "CRACKED" : "KMS VERIFIED"}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] tracking-wider text-slate-400">
              <span className="truncate">
                {isSim
                  ? "LOCAL FHE SIMULATOR"
                  : vault!.mode === 0
                    ? "ZERO-HUMAN FHE RNG"
                    : "ENCRYPTED ARCHITECT VAULT"}
              </span>
              <span className="text-slate-600">//</span>
              <span
                className={`shrink-0 font-bold tabular-nums ${
                  steps.length === 4
                    ? useShield
                      ? "text-amber-300"
                      : "text-emerald-400"
                    : "text-sky-400"
                }`}
              >
                VECTOR {steps.length}/4 {steps.length === 4 ? "ARMED" : ""}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="chamfer-sm inline-flex h-7 items-center gap-1 bg-[#0E1420]/90 px-2.5 font-mono text-[10px] font-semibold text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] hover:text-white"
                >
                  <Info className="h-3.5 w-3.5 text-sky-400" />
                  BRIEFING
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs space-y-1 p-3">
                <p className="font-display text-xs font-bold tracking-wider text-white uppercase">
                  Breach Rules
                </p>
                <p>1. Click or drag 4 orthogonal tiles starting on the outer ring (0xF99F).</p>
                <p>2. Reach the hidden Core in the glowing 2×2 center bay (B2–C3) to win the pot.</p>
                <p>3. Hit traps disarm silently; dying reveals only tiles you stepped on.</p>
              </TooltipContent>
            </Tooltip>

            {!isSim && (isAudited || isPendingAudit) && (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenAudit();
                }}
                className="chamfer-sm inline-flex h-7 items-center gap-1 bg-emerald-400 px-2.5 font-display text-[10px] font-bold tracking-[0.1em] text-slate-950 uppercase transition-[transform,background-color] duration-150 hover:bg-emerald-300 active:scale-[0.96]"
              >
                <Eye weight="bold" className="h-3.5 w-3.5" />
                {isAudited ? "KMS PROOF" : "VERIFY BOARD"}
              </button>
            )}

            {!isSim && isExpired && (
              <button
                type="button"
                onClick={handleTriggerExpiry}
                disabled={triggeringExpiry || !isConnected || wrongChain}
                className="chamfer-sm inline-flex h-7 items-center gap-1 bg-amber-400 px-2.5 font-display text-[10px] font-bold tracking-[0.1em] text-slate-950 uppercase disabled:opacity-45"
              >
                {triggeringExpiry ? (
                  <SpinnerGap className="h-3 w-3 animate-spin" />
                ) : (
                  <Clock weight="bold" className="h-3 w-3" />
                )}
                SETTLE EXPIRY
              </button>
            )}
          </div>
        </div>

        {/* Winning Crack / Mission Debrief Strip */}
        <AnimatePresence mode="wait">
          {!isSim && vault!.status === 0 && winningDecryptedRaid ? (
            <motion.div
              key="crack-cta"
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="chamfer-sm flex w-full max-w-[468px] items-center justify-between gap-3 bg-emerald-500/15 px-3.5 py-2 shadow-[0_0_0_1px_rgba(16,185,129,0.5)_inset] xl:max-w-[508px]"
            >
              <div className="flex items-center gap-2 font-mono text-[11px] font-bold text-emerald-300">
                <Trophy weight="fill" className="h-4 w-4 shrink-0" />
                CORE BREACHED ON RAID #{winningDecryptedRaid.raidId}
              </div>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenAudit(winningDecryptedRaid);
                }}
                className="chamfer-sm inline-flex items-center gap-1 bg-emerald-400 px-3 py-1 font-display text-[10px] font-bold tracking-wider text-slate-950 uppercase hover:bg-emerald-300"
              >
                <Sparkle weight="fill" className="h-3 w-3" />
                FINALIZE & AUDIT
              </button>
            </motion.div>
          ) : debriefBanner ? (
            <motion.div
              key={debriefBanner.title}
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              className={`chamfer-sm w-full max-w-[468px] px-3.5 py-2 xl:max-w-[508px] ${
                debriefBanner.tone === "emerald"
                  ? "bg-emerald-500/15 shadow-[0_0_0_1px_rgba(16,185,129,0.5)_inset]"
                  : debriefBanner.tone === "crimson"
                    ? "bg-rose-500/15 shadow-[0_0_0_1px_rgba(244,63,94,0.5)_inset]"
                    : "bg-sky-500/15 shadow-[0_0_0_1px_rgba(56,189,248,0.45)_inset]"
              }`}
            >
              <div
                className={`font-display text-xs font-bold tracking-[0.1em] uppercase ${
                  debriefBanner.tone === "emerald"
                    ? "text-emerald-300"
                    : debriefBanner.tone === "crimson"
                      ? "text-rose-300"
                      : "text-sky-300"
                }`}
              >
                {debriefBanner.title}
              </div>
              <div className="font-mono text-[10px] text-slate-300/85">{debriefBanner.sub}</div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* PHYSICAL 4×4 ARMORED VAULT CHASSIS */}
        <div className="relative w-full max-w-[468px] xl:max-w-[508px]" style={{ perspective: 1200 }}>
          {/* Precision 4-Corner Illuminated Targeting Reticles */}
          <span className="pointer-events-none absolute -top-2 -left-2 z-20 h-4 w-4 border-t-2 border-l-2 border-emerald-400/60" />
          <span className="pointer-events-none absolute -top-2 -right-2 z-20 h-4 w-4 border-t-2 border-r-2 border-emerald-400/60" />
          <span className="pointer-events-none absolute -bottom-2 -left-2 z-20 h-4 w-4 border-b-2 border-l-2 border-emerald-400/60" />
          <span className="pointer-events-none absolute -bottom-2 -right-2 z-20 h-4 w-4 border-b-2 border-r-2 border-emerald-400/60" />

          <motion.div
            ref={boardRef}
            onPointerMove={handleBoardPointerMove}
            onPointerLeave={handleBoardPointerLeave}
            style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
            className={`chamfer-md relative aspect-square w-full select-none p-3 transition-[box-shadow,background-color] duration-200 ${
              shakeBoard ? "animate-trap-shake" : ""
            } ${isDragging ? "cursor-grabbing" : ""} ${
              useShield
                ? "bg-[#111012]/95 shadow-[0_0_0_1.5px_rgba(245,184,0,0.6)_inset,0_28px_80px_-14px_rgba(245,184,0,0.28)]"
                : isAudited
                  ? "bg-[#091212]/95 shadow-[0_0_0_1.5px_rgba(16,185,129,0.55)_inset,0_28px_80px_-14px_rgba(16,185,129,0.24)]"
                  : "bg-[#080C14]/92 shadow-[0_0_0_1px_rgba(255,255,255,0.12)_inset,0_32px_90px_-18px_rgba(0,0,0,0.98)]"
            }`}
          >
            {/* Recessed Glowing 2x2 Core Containment Chamber (center crosshair is mathematically collision-free with all orthogonal conduits) */}
            <div className="pointer-events-none absolute inset-[25.5%] z-10 border border-dashed border-emerald-400/45 bg-emerald-500/[0.025] shadow-[0_0_40px_-12px_rgba(16,185,129,0.35)_inset]">
              <span className="chamfer-sm absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap bg-[#070B12]/95 px-2 py-0.5 font-mono text-[8px] font-bold tracking-[0.16em] text-emerald-400/85 uppercase shadow-[0_0_0_1px_rgba(16,185,129,0.38)_inset]">
                CORE · 0x0660
              </span>
            </div>

            {/* High-Voltage SVG Plasma Conduit + Chamfered Diamond Step Markers */}
            {steps.length > 0 && (
              <svg
                viewBox="0 0 400 400"
                className="pointer-events-none absolute inset-3 z-20 h-[calc(100%-24px)] w-[calc(100%-24px)]"
              >
                {steps.length > 1 && (
                  <>
                    <polyline
                      points={svgPoints}
                      fill="none"
                      stroke={activeVectorColor}
                      strokeWidth="14"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.2"
                    />
                    <polyline
                      points={svgPoints}
                      fill="none"
                      stroke={activeVectorColor}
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
                      {/* Octagonal tactical lock badge */}
                      <polygon
                        points={`${cx},${cy - 22} ${cx + 22},${cy} ${cx},${cy + 22} ${cx - 22},${cy}`}
                        fill="#06080D"
                        stroke={activeVectorColor}
                        strokeWidth="2.5"
                      />
                      <polygon
                        points={`${cx},${cy - 16} ${cx + 16},${cy} ${cx},${cy + 16} ${cx - 16},${cy}`}
                        fill={activeVectorColor}
                      />
                      <text
                        x={cx}
                        y={cy + 4.5}
                        textAnchor="middle"
                        fill="#05070B"
                        fontSize={label.length > 1 ? "10.5" : "13"}
                        fontWeight="800"
                        fontFamily="Chakra Petch, sans-serif"
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}

            {/* In-World Floating Combat Callouts */}
            <div className="pointer-events-none absolute inset-3 z-30">
              <AnimatePresence>
                {callouts.map((c) => (
                  <motion.div
                    key={c.id}
                    initial={{ opacity: 0, y: 10, scale: 0.85 }}
                    animate={{ opacity: 1, y: -22, scale: 1 }}
                    exit={{ opacity: 0, y: -38, filter: "blur(3px)" }}
                    transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
                    style={{
                      left: `${((tileCol(c.tile) + 0.5) / 4) * 100}%`,
                      top: `${((tileRow(c.tile) + 0.35) / 4) * 100}%`,
                    }}
                    className={`chamfer-sm absolute -translate-x-1/2 whitespace-nowrap px-2.5 py-1 font-display text-[11px] font-bold tracking-[0.1em] uppercase shadow-xl ${
                      c.tone === "emerald"
                        ? "bg-emerald-400 text-slate-950"
                        : c.tone === "amber"
                          ? "bg-amber-400 text-slate-950"
                          : c.tone === "crimson"
                            ? "bg-rose-500 text-white"
                            : "bg-sky-400 text-slate-950"
                    }`}
                  >
                    {c.text}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {/* 16 Chamfered Armored Vault Plates */}
            <div className="relative grid h-full w-full grid-cols-4 grid-rows-4 gap-2">
              {Array.from({ length: 16 }, (_, tile) => {
                const isInPath = steps.includes(tile);
                const isNextCandidate = canRaid && validNextTiles.has(tile);
                const inner = isInnerTile(tile);
                const perimeter = isPerimeterTile(tile);

                const auditCore = isAudited && (revealedCoreMask & (1 << tile)) !== 0;
                const auditArmedTrap = isAudited && (revealedRemainingMask & (1 << tile)) !== 0;
                const auditDisarmedTrap = isAudited && (disarmedAuditMask & (1 << tile)) !== 0;

                const intelTrap = !isAudited && (activeTrapIntel & (1 << tile)) !== 0;
                const intelSafe = !isAudited && !intelTrap && (activeSafeIntel & (1 << tile)) !== 0;
                const isPlaybackHit = activePlaybackTile === tile;
                const freshIdx = freshRevealTiles.indexOf(tile);

                let plateCls =
                  "bg-gradient-to-b from-[#151C2B] to-[#0D121D] armor-hatch shadow-[0_1px_0_0_rgba(255,255,255,0.08)_inset,0_0_0_1px_rgba(255,255,255,0.07)_inset]";

                if (auditCore) {
                  plateCls =
                    "bg-gradient-to-b from-emerald-500/28 to-emerald-950/60 shadow-[0_0_0_1.5px_rgba(16,185,129,0.9)_inset,0_0_28px_-4px_rgba(16,185,129,0.65)]";
                } else if (auditArmedTrap) {
                  plateCls =
                    "bg-gradient-to-b from-rose-500/25 to-rose-950/55 shadow-[0_0_0_1.5px_rgba(244,63,94,0.85)_inset]";
                } else if (auditDisarmedTrap) {
                  plateCls =
                    "bg-gradient-to-b from-amber-500/20 to-amber-950/40 shadow-[0_0_0_1px_rgba(245,184,0,0.6)_inset]";
                } else if (intelTrap) {
                  plateCls =
                    "bg-gradient-to-b from-rose-500/20 to-rose-950/45 shadow-[0_0_0_1.5px_rgba(244,63,94,0.65)_inset]";
                } else if (intelSafe) {
                  plateCls =
                    "bg-gradient-to-b from-emerald-500/18 to-emerald-950/35 shadow-[0_0_0_1px_rgba(16,185,129,0.55)_inset]";
                } else if (isNextCandidate) {
                  plateCls =
                    steps.length === 0
                      ? "bg-gradient-to-b from-[#162235] to-[#0E1624] shadow-[0_1px_0_0_rgba(56,189,248,0.22)_inset,0_0_0_1px_rgba(56,189,248,0.34)_inset] hover:from-[#1B2C44] hover:shadow-[0_0_0_1.5px_rgba(56,189,248,0.75)_inset]"
                      : "bg-gradient-to-b from-[#192B42] to-[#101C2E] shadow-[0_0_0_1.5px_rgba(56,189,248,0.6)_inset] hover:from-[#213856] hover:shadow-[0_0_0_1.5px_rgba(125,211,252,0.95)_inset]";
                }

                if (isInPath) {
                  plateCls = useShield
                    ? "bg-gradient-to-b from-amber-400/24 to-amber-950/45 shadow-[0_0_0_1.5px_rgba(245,184,0,0.95)_inset,0_0_26px_-6px_rgba(245,184,0,0.55)]"
                    : "bg-gradient-to-b from-sky-400/24 to-sky-950/45 shadow-[0_0_0_1.5px_rgba(56,189,248,0.95)_inset,0_0_26px_-6px_rgba(56,189,248,0.55)]";
                }

                if (isPlaybackHit) {
                  plateCls += " ring-2 ring-white/80";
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
                        ? { scale: [0.92, 1.04, 1], opacity: [0.65, 1, 1] }
                        : undefined
                    }
                    transition={
                      freshIdx >= 0
                        ? { duration: 0.3, delay: freshIdx * 0.04, ease: [0.23, 1, 0.32, 1] }
                        : undefined
                    }
                    className={`chamfer-sm tactical-tile-hover relative flex flex-col items-center justify-center transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus:outline-none ${plateCls} ${
                      canRaid ? "cursor-pointer active:scale-[0.95]" : "cursor-default"
                    }`}
                  >
                    {/* Stenciled coordinate */}
                    <span className="absolute top-1.5 left-2 font-mono text-[10px] font-bold text-slate-500">
                      {tileCoord(tile)}
                    </span>

                    {/* Corner entry / core micro stencil */}
                    {perimeter && steps.length === 0 && canRaid && !intelTrap && !intelSafe && (
                      <span className="absolute top-1.5 right-2 font-mono text-[8px] font-bold tracking-wider text-sky-400/80">
                        IN
                      </span>
                    )}
                    {!isAudited && inner && !isInPath && !auditCore && !intelTrap && !intelSafe && (
                      <span className="absolute right-1.5 bottom-1.5 font-mono text-[7px] font-bold tracking-widest text-emerald-400/60">
                        CORE?
                      </span>
                    )}

                    {/* Center Plate Emblem */}
                    {isInPath ? null : auditCore ? (
                      <div className="flex flex-col items-center text-emerald-300">
                        <Trophy weight="fill" className="h-7 w-7 drop-shadow-[0_0_12px_rgba(16,185,129,0.8)]" />
                        <span className="mt-0.5 font-display text-[10px] font-bold tracking-[0.14em]">
                          CORE
                        </span>
                      </div>
                    ) : auditArmedTrap ? (
                      <div className="flex flex-col items-center text-rose-400">
                        <Skull weight="fill" className="h-6 w-6" />
                        <span className="mt-0.5 font-display text-[9px] font-bold tracking-wider">
                          DEADFALL
                        </span>
                      </div>
                    ) : auditDisarmedTrap ? (
                      <div className="flex flex-col items-center text-amber-300">
                        <WarningOctagon weight="duotone" className="h-6 w-6" />
                        <span className="mt-0.5 font-display text-[9px] font-bold tracking-wider">
                          DISARMED
                        </span>
                      </div>
                    ) : intelTrap ? (
                      <div className="flex flex-col items-center text-rose-400">
                        <Skull weight="duotone" className="h-6 w-6" />
                        <span className="mt-0.5 font-display text-[9px] font-bold tracking-wider">
                          DISARMED
                        </span>
                      </div>
                    ) : intelSafe ? (
                      <div className="flex flex-col items-center text-emerald-400">
                        <CheckCircle weight="duotone" className="h-5 w-5" />
                        <span className="mt-0.5 font-display text-[9px] font-bold tracking-wider">
                          CLEAR
                        </span>
                      </div>
                    ) : isAudited ? (
                      <span className="font-mono text-[8px] font-bold tracking-[0.18em] text-slate-600/80">
                        CLEAR
                      </span>
                    ) : (
                      <div className="flex flex-col items-center opacity-55">
                        <LockSimple weight="bold" className="h-4 w-4 text-slate-500" />
                      </div>
                    )}
                  </motion.button>
                );
              })}
            </div>

            {/* Cinematic 4-Stage Sepolia Ciphertext Lock-In Overlay */}
            <AnimatePresence>
              {breachPhase > 0 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
                  transition={{ duration: 0.2 }}
                  className="chamfer-md absolute inset-0 z-40 flex flex-col justify-between overflow-hidden bg-[#060910]/96 p-5 shadow-[0_0_0_1.5px_rgba(56,189,248,0.5)_inset] backdrop-blur-md"
                >
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-sky-400/20 to-transparent animate-scanline" />
                  <div>
                    <div className="flex items-center gap-2 font-display text-sm font-bold tracking-[0.16em] text-sky-300 uppercase">
                      <SpinnerGap className="h-4 w-4 animate-spin" />
                      ENCRYPTED BREACH IN FLIGHT
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                      Executing blind FHEVM state transition on Sepolia...
                    </p>
                  </div>

                  <ol className="my-auto flex flex-col gap-2">
                    {BREACH_STAGES.map((stage) => {
                      const done = breachPhase > stage.id;
                      const active = breachPhase === stage.id;
                      return (
                        <li
                          key={stage.id}
                          className={`chamfer-sm flex items-start gap-3 p-2.5 transition-[background-color,box-shadow,opacity] duration-200 ${
                            done
                              ? "bg-emerald-500/14 shadow-[0_0_0_1px_rgba(16,185,129,0.4)_inset]"
                              : active
                                ? "bg-sky-500/14 shadow-[0_0_0_1px_rgba(56,189,248,0.5)_inset]"
                                : "bg-white/[0.02] opacity-40"
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            {done ? (
                              <CheckCircle weight="fill" className="h-4 w-4 text-emerald-400" />
                            ) : active ? (
                              <SpinnerGap className="h-4 w-4 animate-spin text-sky-400" />
                            ) : (
                              <span className="flex h-4 w-4 items-center justify-center border border-slate-600 font-mono text-[9px] text-slate-500">
                                {stage.id}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="font-display text-xs font-bold tracking-wider text-slate-100">
                              {stage.title}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">{stage.sub}</div>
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

        {/* Dynamic Matched Legend Strip */}
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 font-mono text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 rotate-45 ${
                useShield ? "bg-amber-400" : "bg-sky-400"
              }`}
            />
            {useShield ? "Shielded Vector (Armed)" : "Breach Vector (1→4)"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 bg-emerald-400/35 shadow-[0_0_0_1px_rgba(16,185,129,0.8)_inset]" />
            Clear Intel
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 bg-rose-500/35 shadow-[0_0_0_1px_rgba(244,63,94,0.8)_inset]" />
            Disarmed Trap
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 bg-[#151C2B] shadow-[0_0_0_1px_rgba(255,255,255,0.16)_inset]" />
            Encrypted Fog
          </span>
        </div>
      </section>

      {/* =====================================================================
          RIGHT WING — FLOATING TACTICAL LOADOUT & LIVE CIPHERTEXT TELEMETRY
         ===================================================================== */}
      <aside className="flex flex-col gap-2.5 lg:h-[calc(100dvh-84px)] lg:max-h-[780px]">
        {/* Bounty Telemetry Header */}
        <div className="chamfer-md bg-[#0B0F18]/90 p-3.5 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset]">
          <div className="flex items-start justify-between">
            <div>
              <div className="font-mono text-[9px] font-bold tracking-[0.18em] text-amber-400/80 uppercase">
                VAULT BOUNTY JACKPOT
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 font-display tabular-nums">
                <span className="text-[28px] leading-none font-bold tracking-tight text-amber-300">
                  {displayPot}
                </span>
                <span className="font-mono text-xs font-bold text-amber-500/80">dCHIP</span>
              </div>
            </div>
            <div className="text-right font-mono text-[10px] tabular-nums">
              <div className="text-slate-500 uppercase">ENTRY STAKE</div>
              <div className="mt-0.5 text-sm font-bold text-white">{displayEntry} dCHIP</div>
            </div>
          </div>

          {/* Vector Slots + Undo/Clear */}
          <div className="mt-3 border-t border-white/[0.07] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-display text-[11px] font-bold tracking-[0.14em] text-slate-200 uppercase">
                <Lightning weight="fill" className="h-3.5 w-3.5 text-amber-400" />
                BREACH VECTOR
              </span>
              <div className="flex items-center gap-2 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    sfx.stepUndo();
                    setSteps((s) => s.slice(0, -1));
                  }}
                  disabled={steps.length === 0 || !canRaid}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-white disabled:opacity-30"
                >
                  <ArrowCounterClockwise className="h-3 w-3" />
                  UNDO
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sfx.stepUndo();
                    setSteps([]);
                  }}
                  disabled={steps.length === 0 || !canRaid}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300 disabled:opacity-30"
                >
                  <Trash className="h-3 w-3" />
                  CLEAR
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[0, 1, 2, 3].map((idx) => {
                const tile = steps[idx];
                const filled = tile !== undefined;
                return (
                  <div
                    key={idx}
                    className={`chamfer-sm py-1.5 text-center transition-[background-color,box-shadow] duration-150 ${
                      filled
                        ? useShield
                          ? "bg-amber-400/18 text-amber-200 shadow-[0_0_0_1px_rgba(245,184,0,0.6)_inset]"
                          : "bg-sky-400/18 text-sky-200 shadow-[0_0_0_1px_rgba(56,189,248,0.6)_inset]"
                        : "bg-[#06090F] text-slate-600 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]"
                    }`}
                  >
                    <div className="font-mono text-[8px] tracking-widest text-slate-500">
                      0{idx + 1}
                    </div>
                    <div className="font-display text-[15px] leading-tight font-bold tabular-nums">
                      {filled ? tileCoord(tile) : "--"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* PHYSICAL AEGIS SHIELD ARMING LATCH (Military Perk Module — ZERO iOS toggle!) */}
          <button
            type="button"
            disabled={!canRaid}
            onClick={handleToggleShield}
            className={`chamfer-sm relative mt-2.5 flex w-full overflow-hidden text-left transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus:outline-none active:scale-[0.985] disabled:opacity-45 ${
              useShield
                ? "bg-[#1A1509] shadow-[0_0_0_1.5px_rgba(245,184,0,0.75)_inset,0_10px_28px_-10px_rgba(245,184,0,0.4)]"
                : "bg-[#080C14] shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset] hover:bg-[#101725]"
            }`}
          >
            {/* Glowing Left Status LED Bar */}
            <span
              className={`w-1.5 shrink-0 transition-colors duration-150 ${
                useShield
                  ? "bg-amber-400 shadow-[0_0_14px_rgba(245,184,0,0.95)]"
                  : "bg-slate-700"
              }`}
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <div
                className={`flex items-center justify-between gap-2 px-3 py-1 font-mono text-[9px] font-bold tracking-[0.12em] uppercase ${
                  useShield
                    ? "hazard-bar bg-amber-400/15 text-amber-300"
                    : "bg-white/[0.02] text-slate-500"
                }`}
              >
                <span className="truncate whitespace-nowrap">PERK // ENCRYPTED</span>
                <span className="shrink-0 whitespace-nowrap">
                  {useShield ? "● ARMED" : "○ STANDBY"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="flex items-center gap-2">
                  <ShieldPlus
                    weight={useShield ? "fill" : "duotone"}
                    className={`h-5 w-5 shrink-0 ${useShield ? "text-amber-400" : "text-slate-400"}`}
                  />
                  <div>
                    <div className="font-display text-xs font-bold tracking-[0.1em] text-white uppercase">
                      AEGIS SHIELD
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      Absorbs 1 Deadfall & disarms it
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                    useShield ? "text-amber-300" : "text-slate-400"
                  }`}
                >
                  +{displayShield}
                </span>
              </div>
            </div>
          </button>

          {/* Total Cost + CODM Slanted High-Contrast Primary Trigger */}
          <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] tabular-nums">
            <span className="text-slate-400">TOTAL DEPLOY COST</span>
            <span className="font-display text-sm font-bold text-white">
              {displayTotalCost} <span className="font-mono text-[10px] text-amber-400">dCHIP</span>
            </span>
          </div>

          {isSim ? (
            <button
              type="button"
              onClick={handleRunSimBreach}
              disabled={!canRaid || !pathCheck.valid || simPlaying}
              className={`chamfer-cta mt-2 flex h-11 w-full items-center justify-center gap-2 font-display text-sm font-bold tracking-[0.16em] uppercase transition-[transform,background-color,box-shadow,opacity] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${
                useShield
                  ? "bg-[#F5B800] text-slate-950 shadow-[0_12px_32px_-8px_rgba(245,184,0,0.65)] hover:bg-[#FFC926]"
                  : "bg-emerald-400 text-slate-950 shadow-[0_12px_32px_-8px_rgba(16,185,129,0.65)] hover:bg-emerald-300"
              }`}
            >
              {simPlaying ? (
                <SpinnerGap className="h-4 w-4 animate-spin" />
              ) : (
                <Crosshair weight="bold" className="h-4 w-4" />
              )}
              {!canRaid
                ? "SECTOR CRACKED"
                : !pathCheck.valid
                  ? pathCheck.reason
                  : "EXECUTE SIM BREACH"}
            </button>
          ) : !isConnected ? (
            <div className="mt-2 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenWalletModal();
                }}
                className="chamfer-cta flex h-11 w-full items-center justify-center gap-2 bg-emerald-400 font-display text-sm font-bold tracking-[0.16em] text-slate-950 uppercase shadow-[0_12px_32px_-8px_rgba(16,185,129,0.65)] transition-[transform,background-color] duration-150 hover:bg-emerald-300 active:scale-[0.97]"
              >
                <PlugsConnected weight="bold" className="h-4 w-4" />
                CONNECT WALLET TO BREACH
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.shieldToggle(true);
                  onSwitchToSim();
                }}
                className="chamfer-sm flex h-8 w-full items-center justify-center gap-1.5 bg-amber-400/12 font-display text-[11px] font-bold tracking-[0.14em] text-amber-300 uppercase shadow-[0_0_0_1px_rgba(245,184,0,0.32)_inset] transition-[transform,background-color] duration-150 hover:bg-amber-400/20 active:scale-[0.97]"
              >
                <GameController weight="fill" className="h-3.5 w-3.5" />
                OR TEST INSTANTLY IN SIM RANGE
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLiveSepoliaBreach}
              disabled={
                !canRaid ||
                wrongChain ||
                !contractsReady ||
                !pathCheck.valid ||
                breachPhase > 0 ||
                setOperator.isPending
              }
              className={`chamfer-cta mt-2 flex h-11 w-full items-center justify-center gap-2 font-display text-sm font-bold tracking-[0.16em] uppercase transition-[transform,background-color,box-shadow,opacity] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${
                useShield
                  ? "bg-[#F5B800] text-slate-950 shadow-[0_12px_32px_-8px_rgba(245,184,0,0.65)] hover:bg-[#FFC926]"
                  : "bg-emerald-400 text-slate-950 shadow-[0_12px_32px_-8px_rgba(16,185,129,0.65)] hover:bg-emerald-300"
              }`}
            >
              {breachPhase > 0 || setOperator.isPending ? (
                <SpinnerGap className="h-4 w-4 animate-spin" />
              ) : (
                <Crosshair weight="bold" className="h-4 w-4" />
              )}
              {wrongChain
                ? "SWITCH TO SEPOLIA"
                : !canRaid
                  ? isAudited
                    ? "VAULT AUDITED"
                    : "VAULT CLOSED"
                  : !pathCheck.valid
                    ? pathCheck.reason
                    : !isOperator
                      ? "APPROVE & BREACH VAULT"
                      : "INITIATE BREACH"}
            </button>
          )}
        </div>

        {/* Bottom Right Panel: Raid Combat Log OR Live Encrypted Target Telemetry (NEVER an empty gray box!) */}
        <div className="chamfer-md flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0B0F18]/90 p-3 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset]">
          <div className="mb-2 flex items-center justify-between border-b border-white/[0.06] pb-1.5">
            <span className="font-display text-xs font-bold tracking-[0.14em] text-slate-200 uppercase">
              {isSim
                ? "SIM COMBAT LOG"
                : myRaids.length > 0
                  ? "MY ENCRYPTED INTEL"
                  : "LIVE CIPHERTEXT LOCK"}
            </span>
            <span className="font-mono text-[10px] font-bold text-slate-500 tabular-nums">
              {isSim
                ? `${simVault.raids.length} RAIDS`
                : myRaids.length > 0
                  ? `${myRaids.length} RAIDS`
                  : "FHE-256"}
            </span>
          </div>

          {isSim ? (
            simVault.raids.length === 0 ? (
              <div className="flex flex-1 flex-col justify-between gap-2 font-mono text-[11px] text-slate-400">
                <p className="leading-relaxed">
                  Plot any 4-step path from the outer ring into the 2×2 center bay and hit{" "}
                  <span className="font-bold text-emerald-300">EXECUTE SIM BREACH</span> to test
                  mutating Deadfalls and Aegis Shield deflections live.
                </p>
                <div className="space-y-1.5 bg-[#06090F] p-2.5 text-[10px] shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">HIDDEN TRAPS ARMED</span>
                    <span className="font-bold text-rose-400">
                      {maskToTiles(simVault.trapMask).length} ARMED
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ENGINE PARITY</span>
                    <span className="text-emerald-400">100% Deadfall.sol</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
                {simVault.raids.map((r) => (
                  <div
                    key={r.raidId}
                    className="chamfer-sm bg-[#06090F] p-2.5 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]"
                  >
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="font-bold text-slate-200">RAID #{r.raidId}</span>
                      <span
                        className={`font-bold ${
                          r.won
                            ? "text-emerald-400"
                            : r.intelTraps > 0
                              ? "text-rose-400"
                              : "text-sky-400"
                        }`}
                      >
                        {r.won
                          ? `BREACHED +${r.payoutDchip}`
                          : r.intelTraps > 0
                            ? `DEADFALL · ${r.survivedSteps}/4`
                            : `CLEAR · ${r.survivedSteps}/4`}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-slate-500">
                      {r.steps.map(tileCoord).join(" → ")} {r.useShield ? "· SHIELD" : ""}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : myRaids.length > 0 ? (
            <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
              {myRaids.map((r) => {
                const dec = localIntel.raids[r.raidId];
                const isDecrypting = decryptingRaidId === r.raidId;
                const safeTiles = dec ? maskToTiles(dec.intelSafe) : [];
                const trapTiles = dec ? maskToTiles(dec.intelTraps) : [];

                return (
                  <div
                    key={r.raidId}
                    className="chamfer-sm bg-[#06090F] p-2.5 shadow-[0_0_0_1px_rgba(255,255,255,0.07)_inset]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-200 tabular-nums">
                        RAID #{r.raidId}
                      </span>
                      {!dec ? (
                        <button
                          type="button"
                          onClick={() => handleDecryptRaid(r)}
                          disabled={isDecrypting}
                          className="chamfer-sm inline-flex items-center gap-1 bg-sky-400 px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-slate-950 uppercase hover:bg-sky-300 disabled:opacity-50"
                        >
                          {isDecrypting ? (
                            <SpinnerGap className="h-3 w-3 animate-spin" />
                          ) : (
                            <LockKey weight="bold" className="h-3 w-3" />
                          )}
                          {isDecrypting ? "DECRYPT..." : "DECRYPT INTEL"}
                        </button>
                      ) : (
                        <span
                          className={`font-mono text-[10px] font-bold ${
                            dec.won
                              ? "text-emerald-400"
                              : trapTiles.length > 0
                                ? "text-rose-400"
                                : "text-sky-400"
                          }`}
                        >
                          {dec.won
                            ? "CORE BREACHED"
                            : trapTiles.length > 0
                              ? `TRAP · ${dec.survivedSteps}/4`
                              : `${dec.survivedSteps}/4 CLEAR`}
                        </span>
                      )}
                    </div>
                    {dec ? (
                      <div className="mt-1.5 flex flex-wrap gap-2.5 font-mono text-[10px]">
                        <span className="text-emerald-400">
                          SAFE: {safeTiles.map(tileCoord).join(",") || "none"}
                        </span>
                        <span className="text-rose-400">
                          DISARMED: {trapTiles.map(tileCoord).join(",") || "none"}
                        </span>
                      </div>
                    ) : (
                      <div className="mt-1 font-mono text-[10px] text-slate-500">
                        ACL handle: {shortHex(r.intelTraps, 6, 4)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* Live Ciphertext Lock Telemetry when idle/unconnected */
            <div className="flex flex-1 flex-col justify-between gap-2 font-mono text-[10px]">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between bg-[#06090F] px-2.5 py-1.5 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
                  <span className="text-slate-500">trapMask</span>
                  <span className="text-amber-300 tabular-nums">
                    {vaultHandles ? shortHex(vaultHandles.trapMask, 8, 6) : "0x..."}
                  </span>
                </div>
                <div className="flex items-center justify-between bg-[#06090F] px-2.5 py-1.5 shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]">
                  <span className="text-slate-500">coreMask</span>
                  <span className="text-emerald-300 tabular-nums">
                    {vaultHandles ? shortHex(vaultHandles.coreMask, 8, 6) : "0x..."}
                  </span>
                </div>
              </div>

              {/* HCU Load Bar */}
              <div className="bg-[#06090F] p-2 shadow-[0_0_0_1px_rgba(16,185,129,0.2)_inset]">
                <div className="mb-1 flex items-center justify-between text-[9px]">
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                    <Cpu className="h-3 w-3" />
                    RAID HCU BUDGET
                  </span>
                  <span className="text-slate-300 tabular-nums">6.64M / 20M (33%)</span>
                </div>
                <div className="h-1.5 w-full bg-white/[0.06]">
                  <div className="h-full w-[33%] bg-gradient-to-r from-emerald-500 to-sky-400" />
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenXray();
                }}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 border border-sky-400/30 bg-sky-500/10 py-1.5 font-display text-[10px] font-bold tracking-[0.14em] text-sky-300 uppercase transition-colors hover:bg-sky-500/20"
              >
                <ShieldCheck weight="bold" className="h-3.5 w-3.5" />
                INSPECT ALL HANDLES IN X-RAY
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
