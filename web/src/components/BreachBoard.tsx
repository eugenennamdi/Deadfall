"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import { useEncrypt, useGrantPermit, useHasPermit, useZamaSDK } from "@zama-fhe/react-sdk";
import { toast } from "sonner";
import {
  ArrowCounterClockwise,
  ArrowRight,
  Broadcast,
  Check,
  Clock,
  Eye,
  Info,
  LockKey,
  SpinnerGap,
  Trash,
} from "@phosphor-icons/react";
import {
  CHIP_ADDRESS,
  CONTRACTS_READY,
  DEADFALL_ABI,
  DEADFALL_ADDRESS,
  SEPOLIA_CHAIN_ID,
  ZERO_BYTES32,
  etherscanTxUrl,
  formatDchip,
  shortHex,
} from "@/lib/contracts";
import {
  getRemainingCoreCandidates,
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
  useDeadfallFaucet,
  useDeadfallOperator,
  useNowSec,
  useRefreshDeadfall,
  type RaidRecordData,
  type VaultActivityEvent,
  type VaultHandlesData,
  type VaultSummaryData,
} from "@/hooks/useDeadfallData";
import { getVaultCodename } from "@/components/VaultLobby";
import {
  AegisShieldIcon,
  ClearIntelIcon,
  DchipIcon,
  DeadfallTrapIcon,
  VaultCoreIcon,
} from "@/components/BrandAssets";
import type { SimRaidRecord, SimVault } from "@/lib/simEngine";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface BreachBoardProps {
  playMode: "sepolia" | "sim";
  vault: VaultSummaryData | null;
  vaultHandles: VaultHandlesData | null | undefined;
  vaultActivity: VaultActivityEvent[];
  myRaids: RaidRecordData[];
  onRefetchRaids: () => Promise<unknown>;
  balanceHandle: string | undefined;
  simVault: SimVault;
  hasMoreOpenSimVaults: boolean;
  onExecuteSimRaid: (steps: number[], useShield: boolean) => SimRaidRecord | { error: string };
  onExecuteRivalRaid: () => SimRaidRecord | { error: string };
  onNextSimVault: () => void;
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
  tone: "core" | "amber" | "crimson" | "neutral";
}

interface SimPlaybackState {
  preSafeMask: number;
  preTrapMask: number;
  preSonarMap: Record<number, number>;
  activeTile: number | null;
  wonTile: number | null;
}

const BREACH_STAGES = [
  { id: 1, title: "Encrypting 4-step path & Aegis flag", sub: "Client-side TFHE WASM + ZK input proof" },
  { id: 2, title: "Broadcasting ciphertext to Sepolia", sub: "Hidden path + confidential ERC-7984 stake" },
  { id: 3, title: "Blind FHEVM execution + Sonar", sub: "Branchless disarm + homomorphic neighbor count" },
  { id: 4, title: "Sealing personal ACL intel", sub: "FHE.allow locks tiles & sonar to your wallet" },
] as const;

function sonarBadgeTone(count: number): string {
  if (count === 0) {
    return "bg-[#22B573]/20 text-[#22B573] shadow-[0_0_0_1px_rgba(34,181,115,0.45)_inset]";
  }
  if (count <= 2) {
    return "bg-[#E5A00D]/20 text-[#F5CA5C] shadow-[0_0_0_1px_rgba(229,160,13,0.5)_inset]";
  }
  return "bg-[#E04646]/25 text-[#F87171] shadow-[0_0_0_1px_rgba(224,70,70,0.55)_inset]";
}

export function BreachBoard({
  playMode,
  vault,
  vaultHandles,
  vaultActivity,
  myRaids,
  onRefetchRaids,
  balanceHandle,
  simVault,
  hasMoreOpenSimVaults,
  onExecuteSimRaid,
  onExecuteRivalRaid,
  onNextSimVault,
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
  const nowSec = useNowSec(15_000);

  const isSim = playMode === "sim";
  const wrongChain = isConnected && chainId !== SEPOLIA_CHAIN_ID;
  const { claimFaucet, minting: claimingFaucet } = useDeadfallFaucet();
  const operator = useDeadfallOperator(!isSim);

  const { data: hasPermit } = useHasPermit(
    { contractAddresses: CONTRACTS_READY ? [CHIP_ADDRESS, DEADFALL_ADDRESS] : [] },
    { enabled: Boolean(!isSim && isConnected && !wrongChain && CONTRACTS_READY) },
  );

  const [steps, setSteps] = useState<number[]>([]);
  const [useShield, setUseShield] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [breachPhase, setBreachPhase] = useState<BreachPhase>(0);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);
  const [decryptingRaidId, setDecryptingRaidId] = useState<number | null>(null);
  const [triggeringExpiry, setTriggeringExpiry] = useState(false);
  const [shakeBoard, setShakeBoard] = useState(false);
  const [freshRevealTiles, setFreshRevealTiles] = useState<number[]>([]);
  const [simPlayback, setSimPlayback] = useState<SimPlaybackState | null>(null);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [debriefBanner, setDebriefBanner] = useState<{
    title: string;
    sub: string;
    tone: "core" | "amber" | "crimson" | "neutral";
  } | null>(null);

  const [localIntel, setLocalIntel] = useState<VaultLocalIntel>({
    safeMask: 0,
    trapMask: 0,
    sonarMap: {},
    raids: {},
  });

  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragActiveRef = useRef(false);
  const calloutIdRef = useRef(1);

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rotateX = useSpring(rawRotateX, { stiffness: 150, damping: 24 });
  const rotateY = useSpring(rawRotateY, { stiffness: 150, damping: 24 });

  const activeTargetKey = isSim ? `sim-${simVault.id}` : `sep-${vault?.id ?? "none"}`;

  useEffect(() => {
    setSteps([]);
    setUseShield(false);
    onShieldAccentChange(false);
    setLastTxHash(null);
    setFreshRevealTiles([]);
    setDebriefBanner(null);
    setSimPlayback(null);
    if (!isSim && vault) {
      setLocalIntel(loadVaultIntel(SEPOLIA_CHAIN_ID, DEADFALL_ADDRESS, address, vault.id));
    } else {
      setLocalIntel({ safeMask: 0, trapMask: 0, sonarMap: {}, raids: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTargetKey, address]);

  useEffect(() => {
    const handlePointerEnd = () => {
      dragActiveRef.current = false;
      setIsDragging(false);
    };
    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);
    return () => {
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
    };
  }, []);

  const validNextTiles = useMemo(() => getValidNextTiles(steps), [steps]);
  const pathCheck = useMemo(() => validateRaidPath(steps), [steps]);

  const winningDecryptedRaid = useMemo(
    () => (isSim ? undefined : myRaids.find((r) => localIntel.raids[r.raidId]?.won)),
    [isSim, myRaids, localIntel.raids],
  );

  const pendingDecryptRaid = useMemo(
    () => (isSim ? undefined : myRaids.find((r) => !localIntel.raids[r.raidId])),
    [isSim, myRaids, localIntel.raids],
  );

  const isExpired = !isSim && Boolean(vault) && vault!.status === 0 && nowSec > 0 && nowSec >= vault!.expiresAt;
  const simPlaying = simPlayback !== null;
  const isAudited = isSim ? simVault.cracked && !simPlaying : Boolean(vault) && vault!.status === 3;
  const isPendingAudit = !isSim && Boolean(vault) && (vault!.status === 1 || vault!.status === 2);
  const canRaid = isSim
    ? !simVault.cracked && !simPlaying
    : Boolean(vault) && vault!.status === 0 && !isExpired && breachPhase === 0;

  // Keep latest handlers accessible for keyboard controls without re-binding on every render
  const kbRef = useRef({
    canRaid,
    steps,
    pathValid: pathCheck.valid,
    isSim,
    isConnected,
    wrongChain,
    toggleShield: () => {},
    runBreach: () => {},
    appendTile: (_tile: number) => {},
  });

  function getTileViewportCenter(tile: number): { x: number; y: number } {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
    return {
      x: rect.left + ((tileCol(tile) + 0.5) / 4) * rect.width,
      y: rect.top + ((tileRow(tile) + 0.5) / 4) * rect.height,
    };
  }

  function spawnCallout(tile: number, text: string, tone: FloatingCallout["tone"]) {
    const id = calloutIdRef.current++;
    setCallouts([{ id, tile, text, tone }]);
    setTimeout(() => {
      setCallouts((prev) => prev.filter((c) => c.id !== id));
    }, 1150);
  }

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
      if (prev.length >= 2 && prev[prev.length - 2] === tile) {
        sfx.stepUndo();
        return prev.slice(0, -1);
      }
      if (prev[prev.length - 1] === tile || prev.length >= 4) return prev;
      if (isOrthogonallyAdjacent(prev[prev.length - 1]!, tile)) {
        fireTileVfx(tile, prev.length);
        return [...prev, tile];
      }
      return prev;
    });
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

  // Keyboard tactical controls (WASD / Arrows, Space = Shield, Backspace = Undo, Esc = Clear, Enter = Breach)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          document.querySelector('[role="dialog"]'))
      ) {
        return;
      }
      const cur = kbRef.current;
      if (!cur.canRaid) return;

      if (e.key === "Backspace" && cur.steps.length > 0) {
        e.preventDefault();
        sfx.stepUndo();
        setSteps((prev) => prev.slice(0, -1));
        return;
      }
      if (e.key === "Escape" && cur.steps.length > 0) {
        e.preventDefault();
        sfx.stepUndo();
        setSteps([]);
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        cur.toggleShield();
        return;
      }
      if (e.key === "Enter" && cur.pathValid) {
        e.preventDefault();
        cur.runBreach();
        return;
      }

      const dirMap: Record<string, [number, number]> = {
        ArrowUp: [-1, 0],
        w: [-1, 0],
        W: [-1, 0],
        ArrowDown: [1, 0],
        s: [1, 0],
        S: [1, 0],
        ArrowLeft: [0, -1],
        a: [0, -1],
        A: [0, -1],
        ArrowRight: [0, 1],
        d: [0, 1],
        D: [0, 1],
      };
      const delta = dirMap[e.key];
      if (!delta) return;
      e.preventDefault();
      if (cur.steps.length === 0) {
        cur.appendTile(0); // Start at A1 on first keypress
        return;
      }
      const last = cur.steps[cur.steps.length - 1]!;
      const nr = tileRow(last) + delta[0];
      const nc = tileCol(last) + delta[1];
      if (nr >= 0 && nr < 4 && nc >= 0 && nc < 4) {
        cur.appendTile(nr * 4 + nc);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!isSim && !vault) {
    return (
      <section className="col-span-2 flex min-h-[500px] flex-col items-center justify-center gap-3">
        <div className="grid h-16 w-16 grid-cols-4 grid-rows-4 gap-1 opacity-40">
          {Array.from({ length: 16 }).map((_, i) => (
            <span
              key={i}
              className="animate-pulse bg-[#1B2230]"
              style={{ animationDelay: `${(i % 4) * 90}ms` }}
            />
          ))}
        </div>
        <p className="font-mono text-xs tracking-[0.14em] text-[#8B95A5] uppercase">
          Loading Sepolia vaults...
        </p>
      </section>
    );
  }

  const displayEntry = isSim ? String(simVault.entryFee) : formatDchip(vault!.entryFee);
  const displayShield = isSim ? String(simVault.shieldFee) : formatDchip(vault!.shieldFee);
  const rawPot = isSim ? String(simVault.potBalance) : formatDchip(vault!.declaredSeedPot);
  const displayPot = !isSim && vault!.status === 0 && vault!.raidCount > 0 ? `${rawPot}+` : rawPot;
  const displayTotalCost = isSim
    ? String(simVault.entryFee + (useShield ? simVault.shieldFee : 0))
    : formatDchip(vault!.entryFee + (useShield ? vault!.shieldFee : 0n));

  const sectorTitle = isSim
    ? `SIM 0${simVault.id + 1} · ${simVault.codename}`
    : `${String(vault!.id + 1).padStart(2, "0")} · ${getVaultCodename(vault!.id, vault!.mode, vault!.status)}`;

  const revealedCoreMask = isSim ? (isAudited ? simVault.coreMask : 0) : vault!.revealedCore;
  const revealedRemainingMask = isSim
    ? isAudited
      ? simVault.trapMask
      : 0
    : vault!.revealedRemainingTraps;
  const revealedInitialMask = isSim
    ? isAudited
      ? simVault.initialTrapMask
      : 0
    : vault!.revealedInitialTraps;
  const disarmedAuditMask = isAudited ? revealedInitialMask & ~revealedRemainingMask : 0;

  // During Sim playback, buffer masks tile-by-tile so the truth map never spoils before step playback ends!
  const activeSafeIntel = isSim
    ? simPlayback
      ? simPlayback.preSafeMask
      : simVault.discoveredSafeMask
    : localIntel.safeMask;
  const activeTrapIntel = isSim
    ? simPlayback
      ? simPlayback.preTrapMask
      : simVault.discoveredTrapMask
    : localIntel.trapMask;
  const activeSonarMap = isSim
    ? simPlayback
      ? simPlayback.preSonarMap
      : simVault.sonarMap
    : localIntel.sonarMap;

  const remainingCoreTiles = useMemo(
    () => (isAudited ? [] : getRemainingCoreCandidates(activeSafeIntel, activeTrapIntel)),
    [isAudited, activeSafeIntel, activeTrapIntel],
  );
  const coreOddsPct =
    remainingCoreTiles.length > 0 ? Math.round(100 / remainingCoreTiles.length) : 0;

  const coreZoneBadgeText = isAudited
    ? "Core Zone"
    : remainingCoreTiles.length === 1
      ? "Core Locked · 100%"
      : remainingCoreTiles.length > 0 && remainingCoreTiles.length < 4
        ? `Core · ${coreOddsPct}%`
        : "Core Zone";

  const tacticalCue = isAudited
    ? isSim
      ? simVault.crackedByRival
        ? "Rival cracked this vault · Truth map revealed"
        : "Vault cracked · Truth map revealed"
      : "KMS verified · Open KMS Proof for full audit"
    : isPendingAudit
      ? "Awaiting KMS truth-map verification"
      : isExpired
        ? "Heist window closed · Ready to settle"
        : steps.length === 0
          ? remainingCoreTiles.length === 1
            ? `Core isolated at ${tileCoord(remainingCoreTiles[0]!)} · Route in to claim!`
            : "Start on an outer edge → reach the Core Zone"
          : steps.length < 4
            ? `Path ${steps.length}/4 · Tap or drag adjacent tiles`
            : "Path 4/4 locked · Ready to breach";

  function handleBoardPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (dragActiveRef.current && canRaid) {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      const tileEl = target?.closest<HTMLElement>("[data-tile]");
      if (tileEl?.dataset.tile !== undefined) {
        const hoveredTile = Number(tileEl.dataset.tile);
        if (!Number.isNaN(hoveredTile)) tryAppendTile(hoveredTile);
      }
      return;
    }

    if (shouldReduceMotion || e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rawRotateY.set(nx * 3.5);
    rawRotateX.set(-ny * 3.5);
  }

  function handleTilePointerDown(tile: number) {
    if (!canRaid) return;
    if (steps.length > 0 && steps[steps.length - 1] === tile) {
      sfx.stepUndo();
      setSteps((prev) => prev.slice(0, -1));
      return;
    }

    dragActiveRef.current = true;
    setIsDragging(true);

    setSteps((prev) => {
      if (prev.length === 0) {
        if (!isPerimeterTile(tile)) {
          sfx.stepUndo();
          toast.info("Start on an outer edge tile.");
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
    if (dragActiveRef.current) tryAppendTile(tile);
    else if (validNextTiles.has(tile)) sfx.hover();
  }

  async function handleRunSimBreach() {
    if (!pathCheck.valid || simPlaying) return;
    const snapshotSafe = simVault.discoveredSafeMask;
    const snapshotTrap = simVault.discoveredTrapMask;
    const snapshotSonar = { ...simVault.sonarMap };

    setDebriefBanner(null);
    sfx.breachLaunch();

    const result = onExecuteSimRaid(steps, useShield);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }

    let runningSafe = snapshotSafe;
    let runningTrap = snapshotTrap;
    const runningSonar = { ...snapshotSonar };

    setSimPlayback({
      preSafeMask: runningSafe,
      preTrapMask: runningTrap,
      preSonarMap: runningSonar,
      activeTile: null,
      wonTile: null,
    });

    for (const evt of result.events) {
      const bit = 1 << evt.tile;
      if (evt.outcome === "safe" || evt.outcome === "core_breach") runningSafe |= bit;
      if (evt.outcome === "shield_absorbed" || evt.outcome === "fatal_trap") runningTrap |= bit;

      setSimPlayback({
        preSafeMask: runningSafe,
        preTrapMask: runningTrap,
        preSonarMap: { ...runningSonar },
        activeTile: evt.tile,
        wonTile: evt.outcome === "core_breach" ? evt.tile : null,
      });
      setFreshRevealTiles((prev) => [...prev, evt.tile]);
      const pt = getTileViewportCenter(evt.tile);

      if (evt.outcome === "safe") {
        sfx.intelSafe();
        emitVfxBurst("safe", pt.x, pt.y);
        spawnCallout(evt.tile, "CLEAR", "core");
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
        setTimeout(() => setShakeBoard(false), 360);
        spawnCallout(
          evt.tile,
          `DEADFALL · SONAR ${result.sonarTraps} NEARBY`,
          "crimson",
        );
      } else if (evt.outcome === "core_breach") {
        sfx.coreVictory();
        emitVfxBurst("victory", pt.x, pt.y);
        spawnCallout(evt.tile, `CORE BREACHED +${result.payoutDchip} dCHIP`, "core");
      }

      await new Promise((r) => setTimeout(r, evt.outcome === "core_breach" ? 520 : 340));
    }

    const sonarCoord = maskToTiles(result.sonarTile)[0];
    if (sonarCoord !== undefined && !result.won) {
      runningSonar[sonarCoord] = result.sonarTraps;
      setSimPlayback({
        preSafeMask: runningSafe,
        preTrapMask: runningTrap,
        preSonarMap: { ...runningSonar },
        activeTile: null,
        wonTile: null,
      });
      if (result.intelTraps === 0) {
        spawnCallout(
          sonarCoord,
          result.sonarTraps === 0
            ? `SONAR ${tileCoord(sonarCoord)}: 0 TRAPS NEARBY`
            : `SONAR ${tileCoord(sonarCoord)}: ${result.sonarTraps} ${result.sonarTraps === 1 ? "TRAP" : "TRAPS"} NEARBY`,
          result.sonarTraps === 0 ? "core" : "amber",
        );
      }
    }

    setSimPlayback(null);
    setSteps([]);

    const sonarPhrase =
      sonarCoord !== undefined
        ? result.sonarTraps === 0
          ? `Sonar at ${tileCoord(sonarCoord)} reads 0 — all orthogonal neighbors are trap-free.`
          : `Sonar at ${tileCoord(sonarCoord)} detects ${result.sonarTraps} armed ${result.sonarTraps === 1 ? "trap" : "traps"} orthogonally adjacent.`
        : "";

    if (result.won) {
      setDebriefBanner({
        title: `Core Breached · +${result.payoutDchip} dCHIP`,
        sub: "Truth map unveiled below — every armed and disarmed trap verified.",
        tone: "core",
      });
    } else if (result.intelTraps > 0) {
      const disarmedCoords = maskToTiles(result.intelTraps).map(tileCoord).join(", ");
      setDebriefBanner({
        title: `Deadfall Triggered · ${disarmedCoords} Permanently Disarmed`,
        sub: sonarPhrase || "Route safely over disarmed plates on your next breach.",
        tone: "crimson",
      });
    } else {
      setDebriefBanner({
        title: `Extracted Clean · ${result.survivedSteps}/4 Clear Tiles Mapped`,
        sub: sonarPhrase || "Sweep the remaining Core Zone plates next.",
        tone: "neutral",
      });
    }
    setTimeout(() => setFreshRevealTiles([]), 1200);
  }

  function handleRunRivalSim() {
    if (!isSim || !canRaid) return;
    sfx.shieldToggle(true);
    const res = onExecuteRivalRaid();
    if ("error" in res) {
      toast.error(res.error);
      return;
    }

    const rect = boardRef.current?.getBoundingClientRect();
    emitVfxBurst(
      res.won ? "trap" : "shield",
      rect ? rect.left + rect.width * 0.5 : undefined,
      rect ? rect.top + rect.height * 0.5 : undefined,
    );

    if (res.won) {
      sfx.intelTrap();
      setShakeBoard(true);
      setTimeout(() => setShakeBoard(false), 360);
      setDebriefBanner({
        title: `Rival Cracked ${simVault.codename} · Took ${res.payoutDchip} dCHIP`,
        sub: "Another raider reached the Core first. Truth map revealed below.",
        tone: "crimson",
      });
    } else {
      setDebriefBanner({
        title: `Rival Encrypted Raid · Pot +${res.feeDchip} dCHIP`,
        sub: `trapMask rotated ${shortHex(res.trapHandleBefore, 6, 4)} → ${shortHex(res.trapHandleAfter, 6, 4)}. Path hidden; any trap they hit is now silently disarmed.`,
        tone: "amber",
      });
    }
  }

  async function handleLiveSepoliaBreach() {
    if (!vault || !isConnected) {
      onOpenWalletModal();
      return;
    }
    if (!address || !publicClient || !pathCheck.valid || !CONTRACTS_READY) return;
    sfx.breachLaunch();
    setLastTxHash(null);

    try {
      if (!operator.isOperator) {
        const opToast = toast.loading("Authorizing Deadfall as ERC-7984 operator...");
        await operator.ensureOperator();
        toast.success("Operator authorized.", { id: opToast });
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
      await onRefetchRaids();
      setSteps([]);
      toast.success("Raid confirmed on Sepolia. Click Decrypt Intel to reveal your tiles & sonar.", {
        action: {
          label: "Etherscan",
          onClick: () => window.open(etherscanTxUrl(txHash), "_blank"),
        },
      });
      setTimeout(() => setBreachPhase(0), 950);
    } catch (err) {
      setBreachPhase(0);
      toast.error(err instanceof Error ? err.message.slice(0, 120) : "Breach transaction failed.");
    }
  }

  // Keep keyboard ref synced with latest closures
  kbRef.current = {
    canRaid,
    steps,
    pathValid: pathCheck.valid,
    isSim,
    isConnected,
    wrongChain,
    toggleShield: handleToggleShield,
    runBreach: () => {
      if (isSim) void handleRunSimBreach();
      else if (isConnected && !wrongChain) void handleLiveSepoliaBreach();
    },
    appendTile: tryAppendTile,
  };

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
        { encryptedValue: raid.sonarTile, contractAddress: DEADFALL_ADDRESS },
        { encryptedValue: raid.sonarTraps, contractAddress: DEADFALL_ADDRESS },
      ]);

      const intelEntry: DecryptedRaidIntel = {
        raidId: raid.raidId,
        won: Boolean(decrypted[raid.won]),
        pathValid: Boolean(decrypted[raid.pathValid]),
        survivedSteps: Number(decrypted[raid.survivedSteps] ?? 0n),
        intelTraps: Number(decrypted[raid.intelTraps] ?? 0n),
        intelSafe: Number(decrypted[raid.intelSafe] ?? 0n),
        sonarTile: Number(decrypted[raid.sonarTile] ?? 0n),
        sonarTraps: Number(decrypted[raid.sonarTraps] ?? 0n),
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
      const pingTile = maskToTiles(intelEntry.sonarTile)[0];
      setFreshRevealTiles([...safeList, ...trapList]);
      setTimeout(() => setFreshRevealTiles([]), 1500);

      const sonarSummary =
        pingTile !== undefined
          ? intelEntry.sonarTraps === 0
            ? `Sonar at ${tileCoord(pingTile)}: 0 nearby traps (orthogonal neighbors safe).`
            : `Sonar at ${tileCoord(pingTile)}: ${intelEntry.sonarTraps} armed ${intelEntry.sonarTraps === 1 ? "trap" : "traps"} adjacent.`
          : "";

      if (intelEntry.won) {
        sfx.coreVictory();
        const pt = safeList.length
          ? getTileViewportCenter(safeList[safeList.length - 1]!)
          : undefined;
        emitVfxBurst("victory", pt?.x, pt?.y);
        setDebriefBanner({
          title: `Core Breached on Raid #${raid.raidId} · Jackpot Transferred`,
          sub: "Submit the KMS public proof to publish the verified 4×4 board.",
          tone: "core",
        });
      } else if (trapList.length > 0) {
        sfx.intelTrap();
        setShakeBoard(true);
        setTimeout(() => setShakeBoard(false), 360);
        const pt = getTileViewportCenter(trapList[trapList.length - 1]!);
        emitVfxBurst("trap", pt.x, pt.y);
        spawnCallout(trapList[trapList.length - 1]!, `DEADFALL · SONAR ${intelEntry.sonarTraps}`, "crimson");
        setDebriefBanner({
          title: `Deadfall Triggered · ${trapList.map(tileCoord).join(", ")} Disarmed`,
          sub: sonarSummary || `Survived ${intelEntry.survivedSteps}/4 steps.`,
          tone: "crimson",
        });
      } else if (!intelEntry.pathValid) {
        sfx.stepUndo();
        toast.error("Path failed branchless validation on-chain.");
      } else if (intelEntry.survivedSteps === 0) {
        sfx.stepUndo();
        toast.warning("Zero progress. Insufficient dCHIP balance or vault already cracked.");
      } else {
        sfx.intelSafe();
        const pt = pingTile !== undefined ? getTileViewportCenter(pingTile) : undefined;
        emitVfxBurst("safe", pt?.x, pt?.y);
        if (pingTile !== undefined) {
          spawnCallout(
            pingTile,
            `SONAR ${tileCoord(pingTile)}: ${intelEntry.sonarTraps} NEARBY`,
            intelEntry.sonarTraps === 0 ? "core" : "amber",
          );
        }
        setDebriefBanner({
          title: `Intel Decrypted · ${safeList.length} Clear Tiles Mapped`,
          sub: sonarSummary || "Continue sweeping toward the Core Zone.",
          tone: "neutral",
        });
      }
      refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `Coprocessor pending: ${err.message.slice(0, 110)}`
          : "Coprocessor still computing. Retry in a few seconds.",
      );
    } finally {
      setDecryptingRaidId(null);
    }
  }

  async function handleTriggerExpiry() {
    if (!vault || !publicClient) return;
    sfx.click();
    setTriggeringExpiry(true);
    const toastId = toast.loading("Settling expiry and unlocking encrypted handles...");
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
      toast.success("Expiry settled. Ready for KMS board verification.", { id: toastId });
      refresh();
      onOpenAudit();
    } catch (err) {
      toast.error(err instanceof Error ? err.message.slice(0, 110) : "Expiry settlement failed.", {
        id: toastId,
      });
    } finally {
      setTriggeringExpiry(false);
    }
  }

  const svgPoints = steps
    .map((t) => `${tileCol(t) * 100 + 50},${tileRow(t) * 100 + 50}`)
    .join(" ");
  const activeVectorColor = useShield ? "#E5A00D" : "#E8EEF7";
  const needsInitialFaucet = !isSim && isConnected && !wrongChain && balanceHandle === ZERO_BYTES32;
  const recentOnChainRaids = vaultActivity.filter((e) => e.kind === "raid").slice(-2).reverse();

  return (
    <>
      {/* =====================================================================
          CENTER HERO STAGE — MACHINED 4×4 TUNGSTEN VAULT DOOR
         ===================================================================== */}
      <section className="relative flex flex-col items-center justify-between gap-2 py-0.5 lg:gap-2.5">
        <div className="flex w-full max-w-[468px] flex-nowrap items-center justify-between gap-2 xl:max-w-[508px]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-display text-lg font-bold tracking-[0.1em] text-[#F1F4F8] uppercase sm:text-xl xl:text-[22px]">
                {sectorTitle}
              </h1>
              {isAudited && (
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] bg-[#22B573]/14 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-[#22B573] uppercase shadow-[0_0_0_1px_rgba(34,181,115,0.38)_inset]">
                  <Check weight="bold" className="h-3 w-3" />
                  {isSim ? (simVault.crackedByRival ? "Rival Won" : "Cracked") : "KMS Verified"}
                </span>
              )}
            </div>
            <p
              className={`mt-0.5 truncate font-mono text-[10px] tracking-wider ${
                remainingCoreTiles.length === 1 && !isAudited
                  ? "font-semibold text-[#22B573]"
                  : steps.length === 4
                    ? useShield
                      ? "font-semibold text-[#E5A00D]"
                      : "font-semibold text-[#F1F4F8]"
                    : "text-[#8B95A5]"
              }`}
            >
              {tacticalCue}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  onClick={() => sfx.click()}
                  className="inline-flex h-7 items-center gap-1 rounded-[2px] bg-[#0C1017] px-2.5 font-mono text-[10px] font-medium text-[#8B95A5] shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] transition-colors hover:bg-[#141A24] hover:text-[#F1F4F8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D]"
                >
                  <Info className="h-3.5 w-3.5 text-[#8B95A5]" />
                  Rules
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-76 p-3.5 font-mono text-[11px] leading-relaxed text-[#C4CDD8]"
              >
                <p className="mb-1.5 font-display text-xs font-bold tracking-[0.12em] text-[#F1F4F8] uppercase">
                  How to Play
                </p>
                <p className="mb-1">
                  1. Tap or drag 4 connected tiles starting on any outer edge plate.
                </p>
                <p className="mb-1">
                  2. Reach the hidden Core inside the green 2×2 center zone to win the entire pot.
                </p>
                <p className="mb-1">
                  3. Hit traps disarm permanently on-chain. Your final tile stamps a{" "}
                  <span className="text-[#E5A00D]">Proximity Sonar</span> badge (`0–4` armed traps
                  touching it orthogonally).
                </p>
                <p className="mt-2 border-t border-white/[0.08] pt-1.5 text-[10px] text-[#6D7788]">
                  Keys: WASD/Arrows · Space Shield · Backspace Undo · Enter Breach
                </p>
              </PopoverContent>
            </Popover>

            {!isSim && (isAudited || isPendingAudit) && (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenAudit();
                }}
                className="chamfer-sm inline-flex h-7 items-center gap-1 bg-[#22B573] px-2.5 font-display text-[10px] font-bold tracking-[0.12em] text-[#07090C] uppercase transition-[transform,background-color] duration-150 hover:bg-[#2BC781] active:scale-[0.96]"
              >
                <Eye weight="bold" className="h-3.5 w-3.5" />
                {isAudited ? "KMS Proof" : "Verify Board"}
              </button>
            )}

            {!isSim && isExpired && (
              <button
                type="button"
                onClick={handleTriggerExpiry}
                disabled={triggeringExpiry || !isConnected || wrongChain}
                className="chamfer-sm inline-flex h-7 items-center gap-1 bg-[#E5A00D] px-2.5 font-display text-[10px] font-bold tracking-[0.12em] text-[#07090C] uppercase disabled:opacity-45"
              >
                {triggeringExpiry ? (
                  <SpinnerGap className="h-3 w-3 animate-spin" />
                ) : (
                  <Clock weight="bold" className="h-3 w-3" />
                )}
                Settle Expiry
              </button>
            )}
          </div>
        </div>

        {/* Contextual Action / Debrief Strip */}
        <AnimatePresence mode="wait">
          {!isSim && vault!.status === 0 && winningDecryptedRaid ? (
            <motion.div
              key="crack-cta"
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="flex w-full max-w-[468px] items-center justify-between gap-3 rounded-[2px] bg-[#22B573]/12 px-3 py-1.5 shadow-[0_0_0_1px_rgba(34,181,115,0.45)_inset] xl:max-w-[508px]"
            >
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-[#22B573]">
                <VaultCoreIcon className="h-4 w-4 shrink-0" />
                Core breached on Raid #{winningDecryptedRaid.raidId}
              </div>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenAudit(winningDecryptedRaid);
                }}
                className="chamfer-sm inline-flex items-center gap-1 bg-[#22B573] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[#07090C] uppercase hover:bg-[#2BC781]"
              >
                Finalize Audit
              </button>
            </motion.div>
          ) : !isSim && pendingDecryptRaid ? (
            <motion.div
              key={`decrypt-${pendingDecryptRaid.raidId}`}
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="flex w-full max-w-[468px] items-center justify-between gap-3 rounded-[2px] bg-[#E5A00D]/12 px-3 py-1.5 shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset] xl:max-w-[508px]"
            >
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-[#F5CA5C]">
                <LockKey weight="bold" className="h-3.5 w-3.5 shrink-0 text-[#E5A00D]" />
                Raid #{pendingDecryptRaid.raidId} confirmed · Sealed to your wallet
              </div>
              <button
                type="button"
                onClick={() => handleDecryptRaid(pendingDecryptRaid)}
                disabled={decryptingRaidId === pendingDecryptRaid.raidId}
                className="chamfer-sm inline-flex shrink-0 items-center gap-1 bg-[#E5A00D] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[#07090C] uppercase hover:bg-[#F0B429] disabled:opacity-50"
              >
                {decryptingRaidId === pendingDecryptRaid.raidId ? (
                  <SpinnerGap className="h-3 w-3 animate-spin" />
                ) : (
                  <LockKey weight="bold" className="h-3 w-3" />
                )}
                {decryptingRaidId === pendingDecryptRaid.raidId ? "Decrypting" : "Decrypt Intel"}
              </button>
            </motion.div>
          ) : debriefBanner ? (
            <motion.div
              key={debriefBanner.title}
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              className={`w-full max-w-[468px] rounded-[2px] px-3 py-1.5 xl:max-w-[508px] ${
                debriefBanner.tone === "core"
                  ? "bg-[#22B573]/12 shadow-[0_0_0_1px_rgba(34,181,115,0.45)_inset]"
                  : debriefBanner.tone === "amber"
                    ? "bg-[#E5A00D]/12 shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                    : debriefBanner.tone === "crimson"
                      ? "bg-[#E04646]/12 shadow-[0_0_0_1px_rgba(224,70,70,0.45)_inset]"
                      : "bg-[#121721] shadow-[0_0_0_1px_rgba(241,244,248,0.14)_inset]"
              }`}
            >
              <div
                className={`font-display text-xs font-bold tracking-[0.08em] uppercase ${
                  debriefBanner.tone === "core"
                    ? "text-[#22B573]"
                    : debriefBanner.tone === "amber"
                      ? "text-[#F5CA5C]"
                      : debriefBanner.tone === "crimson"
                        ? "text-[#F27A7A]"
                        : "text-[#F1F4F8]"
                }`}
              >
                {debriefBanner.title}
              </div>
              <div className="font-mono text-[10px] text-[#B8C2D1]">{debriefBanner.sub}</div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* PHYSICAL 4×4 MILLED TUNGSTEN VAULT CHASSIS */}
        <div className="relative w-full max-w-[462px] xl:max-w-[504px]" style={{ perspective: 1200 }}>
          {[
            "-top-1.5 -left-1.5 border-t border-l",
            "-top-1.5 -right-1.5 border-t border-r",
            "-bottom-1.5 -left-1.5 border-b border-l",
            "-bottom-1.5 -right-1.5 border-b border-r",
          ].map((pos) => (
            <span
              key={pos}
              className={`pointer-events-none absolute z-20 h-3.5 w-3.5 transition-colors duration-200 ${pos} ${
                useShield ? "border-[#E5A00D]" : "border-[#F1F4F8]/35"
              }`}
            />
          ))}

          <motion.div
            ref={boardRef}
            onPointerMove={handleBoardPointerMove}
            onPointerLeave={() => {
              rawRotateX.set(0);
              rawRotateY.set(0);
            }}
            style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
            className={`chamfer-md relative aspect-square w-full select-none p-2.5 transition-[box-shadow,background-color] duration-200 sm:p-3 ${
              shakeBoard ? "animate-trap-shake" : ""
            } ${isDragging ? "cursor-grabbing" : ""} ${
              useShield
                ? "bg-[#110F0B]/95 shadow-[0_0_0_1px_rgba(229,160,13,0.52)_inset,0_28px_80px_-18px_rgba(229,160,13,0.2)]"
                : isAudited
                  ? "bg-[#09100E]/95 shadow-[0_0_0_1px_rgba(34,181,115,0.45)_inset,0_28px_80px_-18px_rgba(34,181,115,0.16)]"
                  : "bg-[#0A0D13]/96 shadow-[0_0_0_1px_rgba(241,244,248,0.12)_inset,0_32px_90px_-18px_rgba(0,0,0,0.98)]"
            }`}
          >
            {/* Recessed 2x2 Core Zone with Live Probability Lock */}
            <div
              className={`pointer-events-none absolute inset-[25.5%] z-10 border border-dashed transition-colors duration-200 ${
                remainingCoreTiles.length === 1 && !isAudited
                  ? "border-[#22B573]/75 bg-[#22B573]/[0.05]"
                  : "border-[#22B573]/38 bg-[#22B573]/[0.018]"
              }`}
            >
              <span
                className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-[2px] bg-[#07090C]/95 px-1.5 py-0.5 font-mono text-[7.5px] font-semibold tracking-[0.14em] uppercase sm:px-2 sm:text-[8px] ${
                  remainingCoreTiles.length === 1 && !isAudited
                    ? "text-[#22B573] shadow-[0_0_0_1px_rgba(34,181,115,0.7)_inset]"
                    : "text-[#22B573]/88 shadow-[0_0_0_1px_rgba(34,181,115,0.34)_inset]"
                }`}
              >
                {coreZoneBadgeText}
              </span>
            </div>

            {/* Precision SVG Vector Conduit + Chamfered Diamond Step Badges */}
            {steps.length > 0 && (
              <svg
                viewBox="0 0 400 400"
                className="pointer-events-none absolute inset-2.5 z-20 h-[calc(100%-20px)] w-[calc(100%-20px)] sm:inset-3 sm:h-[calc(100%-24px)] sm:w-[calc(100%-24px)]"
              >
                {steps.length > 1 && (
                  <>
                    <polyline
                      points={svgPoints}
                      fill="none"
                      stroke={activeVectorColor}
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.14"
                    />
                    <polyline
                      points={svgPoints}
                      fill="none"
                      stroke={activeVectorColor}
                      strokeWidth="4"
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
                      <polygon
                        points={`${cx},${cy - 21} ${cx + 21},${cy} ${cx},${cy + 21} ${cx - 21},${cy}`}
                        fill="#07090C"
                        stroke={activeVectorColor}
                        strokeWidth="2.2"
                      />
                      <polygon
                        points={`${cx},${cy - 15} ${cx + 15},${cy} ${cx},${cy + 15} ${cx - 15},${cy}`}
                        fill={activeVectorColor}
                      />
                      <text
                        x={cx}
                        y={cy + 4.5}
                        textAnchor="middle"
                        fill="#07090C"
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

            {/* Floating Combat Callouts */}
            <div className="pointer-events-none absolute inset-3 z-30">
              <AnimatePresence>
                {callouts.map((c) => (
                  <motion.div
                    key={c.id}
                    initial={{ opacity: 0, y: 10, scale: 0.88 }}
                    animate={{ opacity: 1, y: -22, scale: 1 }}
                    exit={{ opacity: 0, y: -36, filter: "blur(3px)" }}
                    transition={{ duration: 0.42, ease: [0.23, 1, 0.32, 1] }}
                    style={{
                      left: `${((tileCol(c.tile) + 0.5) / 4) * 100}%`,
                      top: `${((tileRow(c.tile) + 0.35) / 4) * 100}%`,
                    }}
                    className={`chamfer-sm absolute -translate-x-1/2 whitespace-nowrap px-2.5 py-1 font-display text-[10px] font-bold tracking-[0.12em] uppercase shadow-xl ${
                      c.tone === "core"
                        ? "bg-[#22B573] text-[#07090C]"
                        : c.tone === "amber"
                          ? "bg-[#E5A00D] text-[#07090C]"
                          : c.tone === "crimson"
                            ? "bg-[#E04646] text-[#F1F4F8]"
                            : "bg-[#F1F4F8] text-[#07090C]"
                    }`}
                  >
                    {c.text}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {/* 16 Machined Tungsten Vault Plates */}
            <div className="relative grid h-full w-full touch-none grid-cols-4 grid-rows-4 gap-2">
              {Array.from({ length: 16 }, (_, tile) => {
                const isInPath = steps.includes(tile);
                const isNextCandidate = canRaid && validNextTiles.has(tile);
                const inner = isInnerTile(tile);
                const perimeter = isPerimeterTile(tile);

                const auditCore =
                  (isAudited && (revealedCoreMask & (1 << tile)) !== 0) ||
                  simPlayback?.wonTile === tile;
                const auditArmedTrap = isAudited && (revealedRemainingMask & (1 << tile)) !== 0;
                const auditDisarmedTrap = isAudited && (disarmedAuditMask & (1 << tile)) !== 0;

                const intelTrap = !isAudited && (activeTrapIntel & (1 << tile)) !== 0;
                const intelSafe =
                  !isAudited && !intelTrap && !auditCore && (activeSafeIntel & (1 << tile)) !== 0;
                const sonarCount = !isAudited ? activeSonarMap[tile] : undefined;
                const isCoreCandidate =
                  !isAudited &&
                  !intelTrap &&
                  !intelSafe &&
                  remainingCoreTiles.length > 0 &&
                  remainingCoreTiles.length < 4 &&
                  remainingCoreTiles.includes(tile);
                const isPlaybackHit = simPlayback?.activeTile === tile;
                const freshIdx = freshRevealTiles.indexOf(tile);

                let plateCls =
                  "bg-gradient-to-b from-[#141923] to-[#0D1119] armor-hatch shadow-[0_1px_0_0_rgba(241,244,248,0.06)_inset,0_0_0_1px_rgba(241,244,248,0.06)_inset]";

                if (auditCore) {
                  plateCls =
                    "bg-gradient-to-b from-[#22B573]/24 to-[#0B1F17] shadow-[0_0_0_1.5px_rgba(34,181,115,0.85)_inset,0_0_26px_-6px_rgba(34,181,115,0.45)]";
                } else if (auditArmedTrap) {
                  plateCls =
                    "bg-gradient-to-b from-[#E04646]/22 to-[#210D10] shadow-[0_0_0_1.5px_rgba(224,70,70,0.8)_inset]";
                } else if (auditDisarmedTrap || intelTrap) {
                  plateCls =
                    "bg-gradient-to-b from-[#E5A00D]/16 to-[#1A1409] shadow-[0_0_0_1px_rgba(229,160,13,0.52)_inset]";
                } else if (intelSafe) {
                  plateCls =
                    "bg-gradient-to-b from-[#22B573]/16 to-[#0D1A15] shadow-[0_0_0_1px_rgba(34,181,115,0.48)_inset]";
                } else if (isCoreCandidate && remainingCoreTiles.length === 1) {
                  plateCls =
                    "bg-gradient-to-b from-[#22B573]/16 to-[#0B1B15] shadow-[0_0_0_1.5px_rgba(34,181,115,0.68)_inset]";
                } else if (isNextCandidate) {
                  plateCls =
                    steps.length === 0
                      ? "bg-gradient-to-b from-[#171E2B] to-[#0F141D] shadow-[0_1px_0_0_rgba(241,244,248,0.16)_inset,0_0_0_1px_rgba(241,244,248,0.14)_inset] hover:from-[#1D2636] hover:shadow-[0_0_0_1px_rgba(229,160,13,0.55)_inset]"
                      : "bg-gradient-to-b from-[#1A2231] to-[#111722] shadow-[0_0_0_1.5px_rgba(241,244,248,0.34)_inset] hover:from-[#212B3D] hover:shadow-[0_0_0_1.5px_rgba(229,160,13,0.75)_inset]";
                }

                if (isInPath) {
                  plateCls = useShield
                    ? "bg-gradient-to-b from-[#E5A00D]/22 to-[#1B1408] shadow-[0_0_0_1.5px_rgba(229,160,13,0.9)_inset,0_0_24px_-8px_rgba(229,160,13,0.45)]"
                    : "bg-gradient-to-b from-[#F1F4F8]/14 to-[#141A24] shadow-[0_0_0_1.5px_rgba(241,244,248,0.75)_inset]";
                }

                if (isPlaybackHit) plateCls += " ring-2 ring-[#F1F4F8]/80";

                return (
                  <motion.button
                    key={tile}
                    type="button"
                    data-tile={tile}
                    disabled={!canRaid}
                    aria-label={`Tile ${tileCoord(tile)}`}
                    onPointerDown={() => handleTilePointerDown(tile)}
                    onPointerEnter={() => handleTilePointerEnter(tile)}
                    animate={
                      freshIdx >= 0
                        ? { scale: [0.93, 1.03, 1], opacity: [0.65, 1, 1] }
                        : undefined
                    }
                    transition={
                      freshIdx >= 0
                        ? { duration: 0.28, delay: freshIdx * 0.04, ease: [0.23, 1, 0.32, 1] }
                        : undefined
                    }
                    className={`chamfer-sm tactical-tile-hover relative flex flex-col items-center justify-center transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] ${plateCls} ${
                      canRaid ? "cursor-pointer active:scale-[0.95]" : "cursor-default"
                    }`}
                  >
                    <span
                      className={`absolute top-1.5 left-2 font-mono text-[10px] font-semibold ${
                        isInPath
                          ? useShield
                            ? "text-[#E5A00D]"
                            : "text-[#F1F4F8]"
                          : perimeter && steps.length === 0 && canRaid
                            ? "text-[#8B95A5]"
                            : "text-[#535D6E]"
                      }`}
                    >
                      {tileCoord(tile)}
                    </span>

                    {perimeter &&
                      steps.length === 0 &&
                      canRaid &&
                      !intelTrap &&
                      !intelSafe &&
                      sonarCount === undefined && (
                        <span className="absolute top-2 right-2 h-1 w-1 rounded-full bg-[#F1F4F8]/30" />
                      )}

                    {/* Encrypted Proximity Sonar Badge (0..4 armed orthogonal neighbor traps) */}
                    {!isInPath && sonarCount !== undefined && (
                      <span
                        title={`Proximity Sonar: ${sonarCount} armed ${sonarCount === 1 ? "trap" : "traps"} orthogonally adjacent`}
                        className={`absolute top-1.5 right-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[2px] px-1 font-mono text-[10px] font-bold tabular-nums ${sonarBadgeTone(
                          sonarCount,
                        )}`}
                      >
                        {sonarCount}
                      </span>
                    )}

                    {isInPath ? null : auditCore ? (
                      <div className="flex flex-col items-center text-[#22B573]">
                        <VaultCoreIcon className="h-7 w-7 drop-shadow-[0_0_10px_rgba(34,181,115,0.55)]" />
                        <span className="mt-1 font-display text-[9px] font-bold tracking-[0.16em]">
                          CORE
                        </span>
                      </div>
                    ) : auditArmedTrap ? (
                      <div className="flex flex-col items-center text-[#E04646]">
                        <DeadfallTrapIcon state="armed" className="h-6 w-6" />
                        <span className="mt-1 font-display text-[9px] font-bold tracking-[0.12em]">
                          DEADFALL
                        </span>
                      </div>
                    ) : auditDisarmedTrap || intelTrap ? (
                      <div className="flex flex-col items-center text-[#E5A00D]">
                        <DeadfallTrapIcon state="disarmed" className="h-6 w-6" />
                        <span className="mt-1 font-display text-[9px] font-bold tracking-[0.12em]">
                          DISARMED
                        </span>
                      </div>
                    ) : intelSafe ? (
                      <div className="flex flex-col items-center text-[#22B573]">
                        <ClearIntelIcon className="h-5 w-5" />
                        <span className="mt-1 font-display text-[9px] font-bold tracking-[0.14em]">
                          CLEAR
                        </span>
                      </div>
                    ) : isAudited ? (
                      <span className="font-mono text-[8px] font-medium tracking-[0.18em] text-[#4C5566] uppercase">
                        Clear
                      </span>
                    ) : isCoreCandidate ? (
                      <span className="font-mono text-[10px] font-bold tracking-wider text-[#22B573]/90 tabular-nums">
                        {remainingCoreTiles.length === 1 ? "LOCK" : `${coreOddsPct}%`}
                      </span>
                    ) : (
                      <span
                        className={`h-1.5 w-1.5 rotate-45 ${
                          inner
                            ? "bg-[#22B573]/30 shadow-[0_0_0_1px_rgba(34,181,115,0.28)]"
                            : "bg-[#F1F4F8]/10"
                        }`}
                      />
                    )}
                  </motion.button>
                );
              })}
            </div>

            {/* 4-Stage Sepolia Ciphertext Lock-In Overlay */}
            <AnimatePresence>
              {breachPhase > 0 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97, filter: "blur(4px)" }}
                  transition={{ duration: 0.2 }}
                  className="chamfer-md absolute inset-0 z-40 flex flex-col justify-between overflow-hidden bg-[#07090C]/96 p-5 shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset] backdrop-blur-md"
                >
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[#E5A00D]/14 to-transparent animate-scanline" />
                  <div>
                    <div className="flex items-center gap-2 font-display text-sm font-bold tracking-[0.16em] text-[#E5A00D] uppercase">
                      <SpinnerGap className="h-4 w-4 animate-spin" />
                      Encrypted Breach in Flight
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#8B95A5]">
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
                          className={`flex items-start gap-3 rounded-[2px] p-2.5 transition-[background-color,box-shadow,opacity] duration-200 ${
                            done
                              ? "bg-[#22B573]/12 shadow-[0_0_0_1px_rgba(34,181,115,0.38)_inset]"
                              : active
                                ? "bg-[#E5A00D]/12 shadow-[0_0_0_1px_rgba(229,160,13,0.45)_inset]"
                                : "bg-white/[0.02] opacity-40"
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            {done ? (
                              <Check weight="bold" className="h-4 w-4 text-[#22B573]" />
                            ) : active ? (
                              <SpinnerGap className="h-4 w-4 animate-spin text-[#E5A00D]" />
                            ) : (
                              <span className="flex h-4 w-4 items-center justify-center border border-[#3C4554] font-mono text-[9px] text-[#6D7788]">
                                {stage.id}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="font-display text-xs font-bold tracking-wider text-[#F1F4F8]">
                              {stage.title}
                            </div>
                            <div className="font-mono text-[10px] text-[#8B95A5]">{stage.sub}</div>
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
                      className="font-mono text-[11px] text-[#E5A00D] underline underline-offset-2"
                    >
                      Sepolia Tx: {shortHex(lastTxHash, 8, 6)} ↗
                    </a>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>

        {/* Context-Aware Single-Row Legend */}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono text-[10px] text-[#7D8796]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rotate-45 ${useShield ? "bg-[#E5A00D]" : "bg-[#E8EEF7]"}`}
            />
            {useShield ? "Shielded Path" : "Path (1–4)"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 bg-[#22B573]" />
            Core / Clear
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 bg-[#E5A00D]" />
            Disarmed
          </span>
          {!isAudited && (
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-[1px] bg-[#E5A00D]/20 px-1 text-[8px] font-bold text-[#F5CA5C]">
                2
              </span>
              Sonar
            </span>
          )}
          {isAudited && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 bg-[#E04646]" />
              Armed Trap
            </span>
          )}
        </div>
      </section>

      {/* =====================================================================
          RIGHT WING — TACTICAL LOADOUT & ENCRYPTED INTEL
         ===================================================================== */}
      <aside className="flex flex-col gap-2.5 lg:h-[calc(100dvh-84px)] lg:max-h-[780px]">
        <div className="chamfer-md bg-[#0C1017]/94 p-3 sm:p-3.5 shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset]">
          {/* Bounty & Entry */}
          <div className="flex items-start justify-between">
            <div>
              <div className="font-mono text-[9px] font-semibold tracking-[0.16em] text-[#7D8796] uppercase">
                Vault Bounty
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-display tabular-nums">
                <DchipIcon className="h-5 w-5 text-[#E5A00D]" />
                <span className="text-[26px] leading-none font-bold tracking-tight text-[#F1F4F8] sm:text-[28px]">
                  {displayPot}
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#E5A00D]">dCHIP</span>
              </div>
            </div>
            <div className="text-right font-mono text-[10px] tabular-nums">
              <div className="text-[#6D7788] uppercase">Entry</div>
              <div className="mt-0.5 text-sm font-semibold text-[#D5DDE8]">{displayEntry} dCHIP</div>
            </div>
          </div>

          {/* 4-Step Path Sequence */}
          <div className="mt-2.5 border-t border-white/[0.08] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-display text-[11px] font-bold tracking-[0.14em] text-[#D5DDE8] uppercase">
                Breach Path
              </span>
              <div className="flex items-center gap-2.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    sfx.stepUndo();
                    setSteps((s) => s.slice(0, -1));
                  }}
                  disabled={steps.length === 0 || !canRaid}
                  className="inline-flex items-center gap-1 text-[#7D8796] hover:text-[#F1F4F8] disabled:opacity-30"
                >
                  <ArrowCounterClockwise className="h-3 w-3" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sfx.stepUndo();
                    setSteps([]);
                  }}
                  disabled={steps.length === 0 || !canRaid}
                  className="inline-flex items-center gap-1 text-[#7D8796] hover:text-[#F27A7A] disabled:opacity-30"
                >
                  <Trash className="h-3 w-3" />
                  Clear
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
                    className={`rounded-[2px] py-1.5 text-center transition-[background-color,box-shadow] duration-150 ${
                      filled
                        ? useShield
                          ? "bg-[#E5A00D]/16 text-[#F5CA5C] shadow-[0_0_0_1px_rgba(229,160,13,0.55)_inset]"
                          : "bg-[#18202D] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(241,244,248,0.28)_inset]"
                        : "bg-[#080B10] text-[#4C5566] shadow-[0_0_0_1px_rgba(241,244,248,0.06)_inset]"
                    }`}
                  >
                    <div className="font-mono text-[8px] tracking-widest text-[#5A6577]">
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

          {/* Single-Row Tactile Aegis Shield Switch */}
          <button
            type="button"
            disabled={!canRaid}
            onClick={handleToggleShield}
            aria-pressed={useShield}
            className={`mt-2.5 flex w-full items-center justify-between gap-2.5 rounded-[2px] px-3 py-2 text-left transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.985] disabled:opacity-45 ${
              useShield
                ? "bg-[#161209] shadow-[0_0_0_1px_rgba(229,160,13,0.68)_inset]"
                : "bg-[#080B10] shadow-[0_0_0_1px_rgba(241,244,248,0.09)_inset] hover:bg-[#101520]"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <AegisShieldIcon
                armed={useShield}
                className={`h-5 w-5 shrink-0 ${useShield ? "text-[#E5A00D]" : "text-[#6D7788]"}`}
              />
              <div className="min-w-0">
                <div className="font-display text-xs font-bold tracking-[0.1em] text-[#F1F4F8] uppercase">
                  Aegis Shield
                </div>
                <div className="truncate font-mono text-[10px] text-[#7D8796]">
                  Absorbs &amp; disarms 1 trap
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span
                className={`font-mono text-xs font-bold tabular-nums ${
                  useShield ? "text-[#E5A00D]" : "text-[#7D8796]"
                }`}
              >
                +{displayShield}
              </span>
              <span
                className={`rounded-[2px] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider uppercase ${
                  useShield
                    ? "bg-[#E5A00D] text-[#07090C]"
                    : "bg-white/[0.06] text-[#6D7788]"
                }`}
              >
                {useShield ? "On" : "Off"}
              </span>
            </div>
          </button>

          {/* Total Cost + Primary Trigger (Zero Dead-End States) */}
          <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] tabular-nums">
            <span className="text-[#7D8796]">Total Stake</span>
            <span className="font-display text-sm font-bold text-[#F1F4F8]">
              {displayTotalCost} <span className="font-mono text-[10px] text-[#E5A00D]">dCHIP</span>
            </span>
          </div>

          {isSim ? (
            simVault.cracked && !simPlaying ? (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onNextSimVault();
                }}
                className="chamfer-sm mt-2 flex h-11 w-full items-center justify-center gap-2 bg-[#22B573] font-display text-xs font-bold tracking-[0.16em] text-[#07090C] uppercase shadow-[0_10px_28px_-10px_rgba(34,181,115,0.45)] transition-[transform,background-color] duration-150 hover:bg-[#2BC781] active:scale-[0.98]"
              >
                {hasMoreOpenSimVaults ? "Next Sim Sector" : "Generate Fresh Sim Boards"}
                <ArrowRight weight="bold" className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunSimBreach}
                disabled={!canRaid || !pathCheck.valid || simPlaying}
                className="chamfer-sm mt-2 flex h-11 w-full items-center justify-center gap-2 bg-[#E5A00D] font-display text-xs font-bold tracking-[0.16em] text-[#07090C] uppercase shadow-[0_10px_28px_-10px_rgba(229,160,13,0.45)] transition-[transform,background-color,opacity] duration-150 hover:bg-[#F0B429] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {simPlaying && <SpinnerGap className="h-4 w-4 animate-spin" />}
                {!pathCheck.valid ? pathCheck.reason : "Execute Sim Breach"}
              </button>
            )
          ) : isAudited ? (
            <button
              type="button"
              onClick={() => {
                sfx.click();
                onOpenAudit();
              }}
              className="chamfer-sm mt-2 flex h-11 w-full items-center justify-center gap-2 bg-[#22B573] font-display text-xs font-bold tracking-[0.16em] text-[#07090C] uppercase shadow-[0_10px_28px_-10px_rgba(34,181,115,0.45)] transition-[transform,background-color] duration-150 hover:bg-[#2BC781] active:scale-[0.98]"
            >
              <Eye weight="bold" className="h-4 w-4" />
              Inspect KMS Fairness Proof
            </button>
          ) : !isConnected ? (
            <div className="mt-2 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenWalletModal();
                }}
                className="chamfer-sm flex h-11 w-full items-center justify-center bg-[#E5A00D] font-display text-xs font-bold tracking-[0.16em] text-[#07090C] uppercase shadow-[0_10px_28px_-10px_rgba(229,160,13,0.45)] transition-[transform,background-color] duration-150 hover:bg-[#F0B429] active:scale-[0.98]"
              >
                Connect Wallet
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.shieldToggle(true);
                  onSwitchToSim();
                }}
                className="flex h-8 w-full items-center justify-center rounded-[2px] font-mono text-[10px] font-medium tracking-[0.1em] text-[#8B95A5] uppercase transition-colors hover:bg-white/[0.04] hover:text-[#F1F4F8]"
              >
                Or play zero-gas in Sim Range →
              </button>
            </div>
          ) : needsInitialFaucet && canRaid ? (
            <button
              type="button"
              onClick={() => void claimFaucet()}
              disabled={claimingFaucet}
              className="chamfer-sm mt-2 flex h-11 w-full items-center justify-center gap-2 bg-[#E5A00D] font-display text-xs font-bold tracking-[0.16em] text-[#07090C] uppercase shadow-[0_10px_28px_-10px_rgba(229,160,13,0.45)] transition-[transform,background-color,opacity] duration-150 hover:bg-[#F0B429] active:scale-[0.98] disabled:opacity-45"
            >
              {claimingFaucet && <SpinnerGap className="h-4 w-4 animate-spin" />}
              {claimingFaucet ? "Minting 500 dCHIP..." : "Claim 500 Free dCHIP"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLiveSepoliaBreach}
              disabled={
                !canRaid ||
                wrongChain ||
                !CONTRACTS_READY ||
                !pathCheck.valid ||
                breachPhase > 0 ||
                operator.isPending
              }
              className="chamfer-sm mt-2 flex h-11 w-full items-center justify-center gap-2 bg-[#E5A00D] font-display text-xs font-bold tracking-[0.16em] text-[#07090C] uppercase shadow-[0_10px_28px_-10px_rgba(229,160,13,0.45)] transition-[transform,background-color,opacity] duration-150 hover:bg-[#F0B429] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {(breachPhase > 0 || operator.isPending) && (
                <SpinnerGap className="h-4 w-4 animate-spin" />
              )}
              {wrongChain
                ? "Switch to Sepolia"
                : !canRaid
                  ? "Vault Closed"
                  : !pathCheck.valid
                    ? pathCheck.reason
                    : !operator.isOperator
                      ? "Authorize & Breach"
                      : "Initiate Breach"}
            </button>
          )}
        </div>

        {/* Bottom Right Panel: Sim Raid Log (+ Rival Raid) OR My Intel / Live Ciphertext Feed */}
        <div className="chamfer-md flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0C1017]/94 p-3.5 shadow-[0_0_0_1px_rgba(241,244,248,0.08)_inset]">
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/[0.07] pb-1.5">
            <span className="font-display text-xs font-bold tracking-[0.14em] text-[#D5DDE8] uppercase">
              {isSim
                ? "Sim Raid Log"
                : myRaids.length > 0
                  ? "My Encrypted Intel"
                  : "Encrypted State"}
            </span>
            {isSim && !simVault.cracked ? (
              <button
                type="button"
                onClick={handleRunRivalSim}
                disabled={simPlaying}
                title="Simulate an asynchronous rival raiding this same encrypted board"
                className="inline-flex h-6 items-center gap-1 rounded-[2px] bg-[#E5A00D]/14 px-2 font-mono text-[9px] font-bold tracking-wider text-[#E5A00D] uppercase shadow-[0_0_0_1px_rgba(229,160,13,0.38)_inset] transition-colors hover:bg-[#E5A00D]/24 active:scale-[0.97] disabled:opacity-40"
              >
                <Broadcast weight="bold" className="h-3 w-3" />
                Rival Raid
              </button>
            ) : (
              <span className="font-mono text-[10px] font-medium text-[#6D7788] tabular-nums">
                {isSim
                  ? `${simVault.raids.length} ${simVault.raids.length === 1 ? "raid" : "raids"}`
                  : myRaids.length > 0
                    ? `${myRaids.length} ${myRaids.length === 1 ? "raid" : "raids"}`
                    : "TFHE · Sepolia"}
              </span>
            )}
          </div>

          {isSim ? (
            simVault.raids.length === 0 ? (
              <div className="flex flex-1 flex-col justify-between gap-2 font-mono text-[11px] text-[#8B95A5]">
                <p className="leading-relaxed">
                  Plot 4 connected tiles into the Core Zone. Your last reached tile stamps a{" "}
                  <span className="text-[#E5A00D]">Sonar</span> count (`0–4` adjacent traps). Try{" "}
                  <span className="text-[#F1F4F8]">Rival Raid</span> to watch traps mutate
                  asynchronously!
                </p>
                <div className="flex justify-between border-t border-white/[0.07] pt-2 text-[10px]">
                  <span className="text-[#6D7788]">Hidden traps armed</span>
                  <span className="font-semibold text-[#E04646]">
                    {maskToTiles(simVault.trapMask).length} armed
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-1 flex-col divide-y divide-white/[0.06] overflow-y-auto pr-0.5">
                {simVault.raids.map((r) => {
                  const sonarIdx = maskToTiles(r.sonarTile)[0];
                  return (
                    <div key={r.raidId} className="py-2 first:pt-0.5">
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="font-semibold text-[#D5DDE8]">
                          Raid #{r.raidId}
                          {r.isRival && (
                            <span className="ml-1.5 rounded-[2px] bg-[#E5A00D]/16 px-1 py-0.5 text-[8px] font-bold text-[#E5A00D] uppercase">
                              Rival
                            </span>
                          )}
                        </span>
                        <span
                          className={`font-semibold ${
                            r.won
                              ? r.isRival
                                ? "text-[#F27A7A]"
                                : "text-[#22B573]"
                              : r.isRival
                                ? "text-[#E5A00D]"
                                : r.intelTraps > 0
                                  ? "text-[#F27A7A]"
                                  : "text-[#B8C2D1]"
                          }`}
                        >
                          {r.isRival
                            ? r.won
                              ? `Cracked +${r.payoutDchip}`
                              : "Encrypted"
                            : r.won
                              ? `Breached +${r.payoutDchip}`
                              : r.intelTraps > 0
                                ? `Deadfall · ${r.survivedSteps}/4`
                                : `Clear · ${r.survivedSteps}/4`}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#6D7788]">
                        {r.isRival && !isAudited ? (
                          <span>
                            Handle rotated {shortHex(r.trapHandleBefore, 4, 2)} →{" "}
                            {shortHex(r.trapHandleAfter, 4, 2)}
                          </span>
                        ) : (
                          <span>
                            {r.steps.map(tileCoord).join(" → ")}
                            {r.useShield ? " · Aegis" : ""}
                            {!r.isRival && sonarIdx !== undefined
                              ? ` · Sonar ${tileCoord(sonarIdx)}=${r.sonarTraps}`
                              : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : myRaids.length > 0 ? (
            <div className="flex flex-1 flex-col divide-y divide-white/[0.06] overflow-y-auto pr-0.5">
              {myRaids.map((r) => {
                const dec = localIntel.raids[r.raidId];
                const isDecrypting = decryptingRaidId === r.raidId;
                const safeTiles = dec ? maskToTiles(dec.intelSafe) : [];
                const trapTiles = dec ? maskToTiles(dec.intelTraps) : [];
                const pingTile = dec ? maskToTiles(dec.sonarTile)[0] : undefined;

                return (
                  <div key={r.raidId} className="py-2 first:pt-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#D5DDE8] tabular-nums">
                        Raid #{r.raidId}
                      </span>
                      {!dec ? (
                        <button
                          type="button"
                          onClick={() => handleDecryptRaid(r)}
                          disabled={isDecrypting}
                          className="chamfer-sm inline-flex items-center gap-1 bg-[#E5A00D] px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-[#07090C] uppercase hover:bg-[#F0B429] disabled:opacity-50"
                        >
                          {isDecrypting ? (
                            <SpinnerGap className="h-3 w-3 animate-spin" />
                          ) : (
                            <LockKey weight="bold" className="h-3 w-3" />
                          )}
                          {isDecrypting ? "Decrypting" : "Decrypt"}
                        </button>
                      ) : (
                        <span
                          className={`font-mono text-[10px] font-semibold ${
                            dec.won
                              ? "text-[#22B573]"
                              : trapTiles.length > 0
                                ? "text-[#F27A7A]"
                                : "text-[#B8C2D1]"
                          }`}
                        >
                          {dec.won
                            ? "Core Breached"
                            : trapTiles.length > 0
                              ? `Trap · ${dec.survivedSteps}/4`
                              : `${dec.survivedSteps}/4 Clear`}
                        </span>
                      )}
                    </div>
                    {dec ? (
                      <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[10px]">
                        <span className="text-[#22B573]">
                          Clear: {safeTiles.map(tileCoord).join(",") || "none"}
                        </span>
                        <span className="text-[#E5A00D]">
                          Disarmed: {trapTiles.map(tileCoord).join(",") || "none"}
                        </span>
                        {pingTile !== undefined && (
                          <span className="text-[#D5DDE8]">
                            Sonar {tileCoord(pingTile)}: {dec.sonarTraps}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="mt-0.5 font-mono text-[10px] text-[#6D7788]">
                        ACL handle: {shortHex(r.intelTraps, 6, 4)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-between gap-2 font-mono text-[10px]">
              <div className="divide-y divide-white/[0.06]">
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-[#6D7788]">trapMask</span>
                  <span className="text-[#D5DDE8] tabular-nums">
                    {vaultHandles ? shortHex(vaultHandles.trapMask, 8, 6) : "0x..."}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-[#6D7788]">coreMask</span>
                  <span className="text-[#D5DDE8] tabular-nums">
                    {vaultHandles ? shortHex(vaultHandles.coreMask, 8, 6) : "0x..."}
                  </span>
                </div>
                {recentOnChainRaids.map((ev) => (
                  <a
                    key={ev.txHash}
                    href={etherscanTxUrl(ev.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between py-1.5 text-[#8B95A5] hover:text-[#E5A00D]"
                  >
                    <span>
                      Raid #{ev.raidId} · {ev.actor ? shortHex(ev.actor, 4, 3) : "Raider"}
                    </span>
                    <span className="tabular-nums">
                      {ev.trapHandle ? shortHex(ev.trapHandle, 6, 4) : "tx"} ↗
                    </span>
                  </a>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onOpenXray();
                }}
                className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-[2px] bg-[#121721] font-mono text-[10px] font-semibold tracking-[0.12em] text-[#C4CDD8] uppercase shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] transition-colors hover:bg-[#18202E] hover:text-[#F1F4F8]"
              >
                <Eye weight="regular" className="h-3.5 w-3.5 text-[#E5A00D]" />
                Inspect Handles in X-Ray
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
